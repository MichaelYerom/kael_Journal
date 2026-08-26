/**
 * supabaseJournal.js
 *
 * Supabase-backed persistence layer that mirrors every function exported by
 * localJournal.js.  Analytics, journalRules, and App.jsx consume the same
 * data-shapes so the swap is transparent.
 */

import { supabase } from './supabaseClient.js';
import { normalizeReviewStatus, normalizeTags } from './analytics.js';
import { normalizeOutcome, normalizeRR, parseMoney } from './journalRules.js';

// Re-export so callers can keep importing from one place.
export { exportLocalBackup, importLocalBackup } from './localJournal.js';

const SIGNED_URL_SECONDS = 3600; // 1 hour

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function uuid() {
  return globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function numericOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeFileName(value = 'screenshot.png') {
  return String(value).replace(/[^a-z0-9._-]+/giu, '-').replace(/^-+|-+$/gu, '') || 'screenshot.png';
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+);base64,(.*)$/u.exec(dataUrl);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { blob: new Blob([bytes], { type: match[1] }), mime: match[1] };
}

// ---------------------------------------------------------------------------
// Load full store (mirrors loadLocalStore)
// ---------------------------------------------------------------------------

export async function loadSupabaseStore(userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const [
    { data: profileRows },
    { data: accountRows },
    { data: playbookRows },
    { data: tradeRows },
    { data: screenshotRows },
    { data: entryRows },
    { data: analysisRows },
    { data: settingsRows },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId),
    supabase.from('accounts').select('*').eq('user_id', userId).order('created_at'),
    supabase.from('playbooks').select('*').eq('user_id', userId).order('created_at'),
    supabase.from('trades').select('*').eq('user_id', userId).order('trade_date', { ascending: false }),
    supabase.from('screenshots').select('*').in(
      'trade_id',
      // Sub-select: get all trade IDs for this user first
      (await supabase.from('trades').select('id').eq('user_id', userId)).data?.map((t) => t.id) || [],
    ).order('sort_order'),
    supabase.from('records').select('*').eq('user_id', userId).eq('collection', 'entries').order('created_at', { ascending: false }),
    supabase.from('records').select('*').eq('user_id', userId).eq('collection', 'analyses').order('created_at', { ascending: false }),
    supabase.from('settings').select('*').eq('user_id', userId),
  ]);

  // Build a screenshot map keyed by trade_id
  const shotsByTrade = new Map();
  for (const shot of screenshotRows || []) {
    if (!shotsByTrade.has(shot.trade_id)) shotsByTrade.set(shot.trade_id, []);
    shotsByTrade.get(shot.trade_id).push(shot);
  }

  // Generate signed URLs for all screenshots in one batch
  const allShots = screenshotRows || [];
  const signedUrlMap = new Map();
  if (allShots.length) {
    const paths = allShots.map((s) => s.storage_path).filter(Boolean);
    if (paths.length) {
      const { data: signedData } = await supabase.storage
        .from('screenshots')
        .createSignedUrls(paths, SIGNED_URL_SECONDS);
      if (signedData) {
        for (const item of signedData) {
          if (item.signedUrl) signedUrlMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  // Build account name lookup
  const accountMap = new Map();
  for (const a of accountRows || []) accountMap.set(a.id, a.name);

  // Map DB trade rows → app trade objects
  const trades = (tradeRows || []).map((row) => {
    const shots = (shotsByTrade.get(row.id) || []).map((shot) => ({
      id: shot.id,
      name: shot.name || '',
      size: shot.size || 0,
      type: shot.mime_type || 'image/png',
      kind: shot.kind || 'execution',
      sortOrder: shot.sort_order,
      sort_order: shot.sort_order,
      storagePath: shot.storage_path,
      storage_path: shot.storage_path,
      url: signedUrlMap.get(shot.storage_path) || '',
      dataUrl: signedUrlMap.get(shot.storage_path) || '',
    }));
    const trade = dbTradeToApp(row, shots);
    trade.account = accountMap.get(row.account_id) || 'Personal';
    return trade;
  });

  const profile = (profileRows || [])[0] || { id: userId, display_name: 'Trader' };
  const accounts = (accountRows || []).map(dbAccountToApp);
  const playbooks = (playbookRows || []).map(dbPlaybookToApp);
  const entries = (entryRows || []).map(dbRecordToApp);
  const analyses = (analysisRows || []).map(dbRecordToApp);
  const settings = dbSettingsToApp((settingsRows || [])[0]);

  return { profile, accounts, playbooks, trades, entries, analyses, settings };
}

// ---------------------------------------------------------------------------
// Save trade (create / update) — mirrors saveLocalTrade
// ---------------------------------------------------------------------------

export async function saveSupabaseTrade(userId, store, trade) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const now = new Date().toISOString();

  // Resolve account_id from account name
  let accountId = null;
  const accountName = trade.account || 'Personal';
  const { data: accountMatch } = await supabase
    .from('accounts')
    .select('id')
    .eq('user_id', userId)
    .eq('name', accountName)
    .limit(1);
  if (accountMatch?.length) accountId = accountMatch[0].id;

  const outcome = normalizeOutcome(trade);
  const pnlNum = numericOrNull(parseMoney(trade.pnl));
  const rrNum = numericOrNull(normalizeRR(trade.rr));
  const reviewStatus = trade.reviewStatus || (trade.reviewed ? 'reviewed' : 'needs_review');

  const tradeId = trade.id || uuid();
  const isExisting = Boolean(trade.id);

  // Check if this trade already exists in DB
  let exists = false;
  if (isExisting) {
    const { data: check } = await supabase.from('trades').select('id').eq('id', tradeId).eq('user_id', userId).limit(1);
    exists = Boolean(check?.length);
  }

  const row = {
    id: tradeId,
    user_id: userId,
    account_id: accountId,
    playbook_id: trade.playbookId || null,
    title: trade.title || `${trade.asset || 'Trade'} ${trade.direction || ''} - ${trade.date || ''} - ${outcome}`.trim(),
    asset: trade.asset || '',
    direction: trade.direction || null,
    outcome: outcome || null,
    pnl: pnlNum,
    pnl_raw: String(trade.pnl ?? ''),
    rr: rrNum,
    rr_raw: String(trade.rr ?? ''),
    rating: trade.rating || '',
    strategy: trade.strategy || '',
    session: trade.session || '',
    emotion: trade.emotion || '',
    trade_date: trade.date || null,
    entry_time: trade.entryTime || trade.entry_time || '',
    exit_time: trade.exitTime || trade.exit_time || '',
    setup_tags: normalizeTags(trade.setupTags || trade.setup_tags),
    mistake_tags: normalizeTags(trade.mistakeTags || trade.mistake_tags),
    tags: normalizeTags(trade.tags),
    setup_name: trade.setupName || trade.setup_name || '',
    entry_reason: trade.entryReason || trade.entry_reason || '',
    exit_reason: trade.exitReason || trade.exit_reason || '',
    planned_target: trade.plannedTarget || trade.planned_target || '',
    planned_stop: trade.plannedStop || trade.planned_stop || '',
    actual_exit: trade.actualExit || trade.actual_exit || '',
    followed_plan_score: numericOrNull(trade.followedPlanScore ?? trade.followed_plan_score),
    lesson: trade.lesson || '',
    notes: trade.note || '',
    review_status: reviewStatus,
    sections: trade.sections || {},
    answers: trade.answers || {},
    playbook_name: trade.playbookName || trade.playbook_name || '',
    primary_screenshot_id: null, // Set after screenshots are saved
    notion_page_id: trade.notionPageId || trade.notion_page_id || null,
    notion_url: trade.notionUrl || trade.notion_url || null,
    imported_from: trade.importedFrom || trade.imported_from || null,
    updated_at: now,
  };

  if (!exists) {
    row.created_at = trade.createdAt || now;
  }

  const { error: tradeError } = exists
    ? await supabase.from('trades').update(row).eq('id', tradeId).eq('user_id', userId)
    : await supabase.from('trades').insert(row);

  if (tradeError) throw new Error(tradeError.message);

  // Handle screenshots
  const screenshots = (trade.screenshots || []).slice(0, 10);
  await syncScreenshots(userId, tradeId, screenshots);

  // Update primary_screenshot_id
  const primaryId = choosePrimaryScreenshotId(screenshots, trade.primaryScreenshotId);
  if (primaryId) {
    await supabase.from('trades').update({ primary_screenshot_id: primaryId }).eq('id', tradeId).eq('user_id', userId);
  }

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Screenshot sync — upload new, keep existing, delete removed
// ---------------------------------------------------------------------------

async function syncScreenshots(userId, tradeId, screenshots) {
  // Get current screenshots from DB
  const { data: existing } = await supabase
    .from('screenshots')
    .select('id, storage_path')
    .eq('trade_id', tradeId);

  const existingIds = new Set((existing || []).map((s) => s.id));
  const incomingIds = new Set(screenshots.map((s) => s.id).filter(Boolean));

  // Delete removed screenshots
  const toDelete = (existing || []).filter((s) => !incomingIds.has(s.id));
  for (const shot of toDelete) {
    if (shot.storage_path) {
      await supabase.storage.from('screenshots').remove([shot.storage_path]);
    }
    await supabase.from('screenshots').delete().eq('id', shot.id);
  }

  // Upsert screenshots
  for (let i = 0; i < screenshots.length; i++) {
    const shot = screenshots[i];
    const shotId = shot.id || uuid();

    if (existingIds.has(shotId)) {
      // Update metadata only (sort_order, kind)
      await supabase.from('screenshots').update({
        kind: shot.kind || 'execution',
        sort_order: i,
      }).eq('id', shotId);
    } else {
      // New screenshot — upload if it has a data URL
      let storagePath = shot.storagePath || shot.storage_path || '';

      if (shot.dataUrl && !storagePath) {
        const converted = dataUrlToBlob(shot.dataUrl);
        if (converted) {
          const fileName = safeFileName(shot.name || `${shotId}.${mimeExt(converted.mime)}`);
          storagePath = `${userId}/${tradeId}/${String(i).padStart(2, '0')}-${fileName}`;

          const { error: uploadError } = await supabase.storage
            .from('screenshots')
            .upload(storagePath, converted.blob, {
              contentType: converted.mime,
              upsert: true,
            });

          if (uploadError) {
            console.error('[supabase] Screenshot upload failed:', uploadError.message);
            continue;
          }
        }
      }

      if (!storagePath) continue;

      await supabase.from('screenshots').insert({
        id: shotId,
        trade_id: tradeId,
        storage_path: storagePath,
        kind: shot.kind || 'execution',
        sort_order: i,
        name: shot.name || '',
        mime_type: shot.type || 'image/png',
        size: shot.size || 0,
      });
    }
  }
}

function mimeExt(mime = '') {
  if (/webp/iu.test(mime)) return 'webp';
  if (/jpe?g/iu.test(mime)) return 'jpg';
  return 'png';
}

function choosePrimaryScreenshotId(screenshots = [], primaryId = '') {
  if (screenshots.some((s) => s.id === primaryId)) return primaryId;
  return screenshots.find((s) => s.kind !== 'news')?.id || screenshots[0]?.id || null;
}

// ---------------------------------------------------------------------------
// Delete trade — mirrors deleteLocalTrade
// ---------------------------------------------------------------------------

export async function deleteSupabaseTrade(userId, store, tradeId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  // Delete screenshots from storage
  const { data: shots } = await supabase
    .from('screenshots')
    .select('storage_path')
    .eq('trade_id', tradeId);

  const paths = (shots || []).map((s) => s.storage_path).filter(Boolean);
  if (paths.length) {
    await supabase.storage.from('screenshots').remove(paths);
  }

  // Cascade will delete screenshot rows. Delete the trade.
  const { error } = await supabase.from('trades').delete().eq('id', tradeId).eq('user_id', userId);
  if (error) throw new Error(error.message);

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Save accounts — mirrors saveLocalAccounts
// ---------------------------------------------------------------------------

export async function saveSupabaseAccounts(userId, store, accounts = []) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const valid = accounts.filter((a) => String(a.name || '').trim());

  // Get existing accounts
  const { data: existing } = await supabase.from('accounts').select('id').eq('user_id', userId);
  const existingIds = new Set((existing || []).map((a) => a.id));

  // Upsert each account
  for (const account of valid) {
    const row = {
      id: account.id || uuid(),
      user_id: userId,
      name: account.name,
      starting_balance: Number(account.startingBalance ?? account.starting_balance ?? 0),
    };

    if (existingIds.has(row.id)) {
      await supabase.from('accounts').update({
        name: row.name,
        starting_balance: row.starting_balance,
      }).eq('id', row.id).eq('user_id', userId);
    } else {
      await supabase.from('accounts').insert(row);
    }
  }

  // Delete accounts that are no longer in the list
  const keepIds = new Set(valid.map((a) => a.id).filter(Boolean));
  const toRemove = (existing || []).filter((a) => !keepIds.has(a.id));
  for (const account of toRemove) {
    await supabase.from('accounts').delete().eq('id', account.id).eq('user_id', userId);
  }

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Save playbooks — mirrors saveLocalPlaybooks
// ---------------------------------------------------------------------------

export async function saveSupabasePlaybooks(userId, store, playbooks = []) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const valid = playbooks.filter((p) => String(p.name || '').trim());

  const { data: existing } = await supabase.from('playbooks').select('id').eq('user_id', userId);
  const existingIds = new Set((existing || []).map((p) => p.id));

  for (const pb of valid) {
    const row = {
      id: pb.id || uuid(),
      user_id: userId,
      name: pb.name,
      market: pb.market || '',
      session: pb.session || '',
      setup_rules: pb.setupRules || pb.setup_rules || [],
      entry_checklist: pb.entryChecklist || pb.entry_checklist || [],
      invalidation_rules: pb.invalidationRules || pb.invalidation_rules || [],
      management_rules: pb.managementRules || pb.management_rules || [],
      mistake_warnings: pb.mistakeWarnings || pb.mistake_warnings || [],
      example_notes: pb.exampleNotes || pb.example_notes || '',
      updated_at: new Date().toISOString(),
    };

    if (existingIds.has(row.id)) {
      const { id: _id, user_id: _uid, ...updates } = row;
      await supabase.from('playbooks').update(updates).eq('id', row.id).eq('user_id', userId);
    } else {
      await supabase.from('playbooks').insert(row);
    }
  }

  // Delete removed playbooks
  const keepIds = new Set(valid.map((p) => p.id).filter(Boolean));
  const toRemove = (existing || []).filter((p) => !keepIds.has(p.id));
  for (const pb of toRemove) {
    await supabase.from('playbooks').delete().eq('id', pb.id).eq('user_id', userId);
  }

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Save settings — mirrors saveLocalSettings
// ---------------------------------------------------------------------------

export async function saveSupabaseSettings(userId, store, settings = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data: existing } = await supabase.from('settings').select('user_id').eq('user_id', userId).limit(1);

  const row = {
    user_id: userId,
    app_name: settings.appName || settings.app_name || 'My Trading Journal',
    trading_rules: settings.tradingRules || settings.trading_rules || [],
    updated_at: new Date().toISOString(),
  };

  if (existing?.length) {
    const { user_id: _uid, ...updates } = row;
    await supabase.from('settings').update(updates).eq('user_id', userId);
  } else {
    await supabase.from('settings').insert(row);
  }

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Save item (entries / analyses) — mirrors saveLocalItem
// ---------------------------------------------------------------------------

export async function saveSupabaseItem(userId, store, collection, item) {
  if (!['entries', 'analyses'].includes(collection)) throw new Error(`Unsupported collection: ${collection}`);
  if (!supabase) throw new Error('Supabase is not configured.');

  const itemId = item.id || uuid();
  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from('records')
    .select('id')
    .eq('id', itemId)
    .eq('user_id', userId)
    .limit(1);

  const row = {
    id: itemId,
    user_id: userId,
    collection,
    data: {
      ...item,
      id: itemId,
      createdAt: item.createdAt || now,
      updatedAt: now,
    },
    updated_at: now,
  };

  if (existing?.length) {
    const { id: _id, user_id: _uid, ...updates } = row;
    await supabase.from('records').update(updates).eq('id', itemId).eq('user_id', userId);
  } else {
    row.created_at = item.createdAt || now;
    await supabase.from('records').insert(row);
  }

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Clear all user data — mirrors clearLocalStore
// ---------------------------------------------------------------------------

export async function clearSupabaseStore(userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  // Delete screenshots from storage
  const { data: trades } = await supabase.from('trades').select('id').eq('user_id', userId);
  for (const trade of trades || []) {
    const { data: shots } = await supabase.from('screenshots').select('storage_path').eq('trade_id', trade.id);
    const paths = (shots || []).map((s) => s.storage_path).filter(Boolean);
    if (paths.length) await supabase.storage.from('screenshots').remove(paths);
  }

  // Delete all rows (cascades handle screenshots table)
  await supabase.from('trades').delete().eq('user_id', userId);
  await supabase.from('records').delete().eq('user_id', userId);
  await supabase.from('playbooks').delete().eq('user_id', userId);

  // Reset accounts to default
  await supabase.from('accounts').delete().eq('user_id', userId);
  await supabase.from('accounts').insert({ user_id: userId, name: 'Personal', starting_balance: 0 });

  // Reset settings
  await supabase.from('settings').update({
    app_name: 'My Trading Journal',
    trading_rules: [],
    updated_at: new Date().toISOString(),
  }).eq('user_id', userId);

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// Migration: import local store into Supabase
// ---------------------------------------------------------------------------

export async function migrateLocalToSupabase(userId, localStore, onProgress) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const report = (step, detail) => onProgress?.({ step, detail });
  const accounts = localStore.accounts || [];
  const playbooks = localStore.playbooks || [];
  const trades = localStore.trades || [];
  const entries = localStore.entries || [];
  const analyses = localStore.analyses || [];
  const settings = localStore.settings || {};

  const total = accounts.length + playbooks.length + trades.length + entries.length + analyses.length + 1;
  let done = 0;

  // 1. Accounts
  report('accounts', `Migrating ${accounts.length} accounts...`);
  for (const account of accounts) {
    await supabase.from('accounts').upsert({
      id: account.id || uuid(),
      user_id: userId,
      name: account.name || 'Personal',
      starting_balance: Number(account.startingBalance || 0),
    }, { onConflict: 'id' });
    done += 1;
    report('accounts', `${done}/${total}`);
  }

  // 2. Playbooks
  report('playbooks', `Migrating ${playbooks.length} playbooks...`);
  for (const pb of playbooks) {
    await supabase.from('playbooks').upsert({
      id: pb.id || uuid(),
      user_id: userId,
      name: pb.name || 'Untitled',
      market: pb.market || '',
      session: pb.session || '',
      setup_rules: pb.setupRules || [],
      entry_checklist: pb.entryChecklist || [],
      invalidation_rules: pb.invalidationRules || [],
      management_rules: pb.managementRules || [],
      mistake_warnings: pb.mistakeWarnings || [],
      example_notes: pb.exampleNotes || '',
      updated_at: pb.updatedAt || new Date().toISOString(),
    }, { onConflict: 'id' });
    done += 1;
    report('playbooks', `${done}/${total}`);
  }

  // 3. Trades + screenshots
  report('trades', `Migrating ${trades.length} trades...`);
  for (const trade of trades) {
    await saveSupabaseTrade(userId, null, trade);
    done += 1;
    report('trades', `${done}/${total}`);
  }

  // 4. Entries
  report('entries', `Migrating ${entries.length} daily entries...`);
  for (const entry of entries) {
    await supabase.from('records').upsert({
      id: entry.id || uuid(),
      user_id: userId,
      collection: 'entries',
      data: entry,
      created_at: entry.createdAt || new Date().toISOString(),
      updated_at: entry.updatedAt || new Date().toISOString(),
    }, { onConflict: 'id' });
    done += 1;
    report('entries', `${done}/${total}`);
  }

  // 5. Analyses
  report('analyses', `Migrating ${analyses.length} analyses...`);
  for (const item of analyses) {
    await supabase.from('records').upsert({
      id: item.id || uuid(),
      user_id: userId,
      collection: 'analyses',
      data: item,
      created_at: item.createdAt || new Date().toISOString(),
      updated_at: item.updatedAt || new Date().toISOString(),
    }, { onConflict: 'id' });
    done += 1;
    report('analyses', `${done}/${total}`);
  }

  // 6. Settings
  report('settings', 'Migrating settings...');
  await saveSupabaseSettings(userId, null, settings);
  done += 1;
  report('done', `Migration complete: ${done}/${total}`);

  return loadSupabaseStore(userId);
}

// ---------------------------------------------------------------------------
// DB row → App object converters
// ---------------------------------------------------------------------------

function dbTradeToApp(row, screenshots = []) {
  return {
    id: row.id,
    title: row.title || '',
    date: row.trade_date || '',
    asset: row.asset || '',
    account: '', // Resolved from account_id in loadSupabaseStore
    direction: row.direction || '',
    outcome: row.outcome || '',
    pnl: row.pnl_raw || String(row.pnl ?? ''),
    pnlValue: Number(row.pnl) || 0,
    rr: row.rr_raw || String(row.rr ?? ''),
    rating: row.rating || '',
    strategy: row.strategy || '',
    session: row.session || '',
    emotion: row.emotion || '',
    entryTime: row.entry_time || '',
    exitTime: row.exit_time || '',
    playbookId: row.playbook_id || '',
    playbookName: row.playbook_name || '',
    setupName: row.setup_name || '',
    entryReason: row.entry_reason || '',
    exitReason: row.exit_reason || '',
    plannedTarget: row.planned_target || '',
    plannedStop: row.planned_stop || '',
    actualExit: row.actual_exit || '',
    followedPlanScore: row.followed_plan_score != null ? String(row.followed_plan_score) : '',
    lesson: row.lesson || '',
    setupTags: row.setup_tags || [],
    mistakeTags: row.mistake_tags || [],
    tags: row.tags || [],
    note: row.notes || '',
    reviewStatus: row.review_status || 'needs_review',
    reviewed: row.review_status === 'reviewed',
    sections: row.sections || {},
    answers: row.answers || {},
    screenshots,
    primaryScreenshotId: row.primary_screenshot_id || '',
    notionPageId: row.notion_page_id || '',
    notionUrl: row.notion_url || '',
    importedFrom: row.imported_from || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

function dbAccountToApp(row) {
  return {
    id: row.id,
    name: row.name || 'Personal',
    startingBalance: Number(row.starting_balance || 0),
  };
}

function dbPlaybookToApp(row) {
  return {
    id: row.id,
    name: row.name || '',
    market: row.market || '',
    session: row.session || '',
    setupRules: row.setup_rules || [],
    entryChecklist: row.entry_checklist || [],
    invalidationRules: row.invalidation_rules || [],
    managementRules: row.management_rules || [],
    mistakeWarnings: row.mistake_warnings || [],
    exampleNotes: row.example_notes || '',
    updatedAt: row.updated_at || '',
  };
}

function dbRecordToApp(row) {
  const data = row.data || {};
  return {
    ...data,
    id: row.id,
    createdAt: data.createdAt || row.created_at || '',
    updatedAt: data.updatedAt || row.updated_at || '',
  };
}

function dbSettingsToApp(row) {
  if (!row) return { appName: 'My Trading Journal', tradingRules: [], createdAt: '', updatedAt: '' };
  return {
    appName: row.app_name || 'My Trading Journal',
    tradingRules: row.trading_rules || [],
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}
