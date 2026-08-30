import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const envFile = fs.readFileSync('.env.local', 'utf-8');
const env = {};
envFile.split('\n').forEach(line => {
  const [key, ...rest] = line.split('=');
  if (key && rest.length) {
    env[key.trim()] = rest.join('=').trim().replace(/['"]/g, '');
  }
});

const supabaseUrl = env['VITE_SUPABASE_URL'];
const supabaseKey = env['VITE_SUPABASE_ANON_KEY'];
const supabase = createClient(supabaseUrl, supabaseKey);

// We simulate what App.jsx does.
async function deleteSupabaseItem(userId, collection, itemId) {
  const { error } = await supabase.from('records').delete().eq('id', itemId).eq('user_id', userId);
  if (error) throw new Error(error.message);
}

async function saveSupabaseItem(userId, collection, item) {
  const now = new Date().toISOString();
  const row = {
    id: item.id,
    user_id: userId,
    collection,
    data: { ...item, createdAt: item.createdAt || now, updatedAt: now },
    updated_at: now,
    created_at: item.createdAt || now
  };
  
  const { data: existing } = await supabase.from('records').select('id').eq('id', item.id).eq('user_id', userId).limit(1);
  if (existing?.length) {
    const { id, user_id, ...updates } = row;
    const { error } = await supabase.from('records').update(updates).eq('id', item.id).eq('user_id', userId);
    if (error) console.error("Update error:", error.message);
  } else {
    const { error } = await supabase.from('records').insert(row);
    if (error) console.error("Insert error:", error.message);
  }
}

async function getSupabaseItem(userId, collection, itemId) {
  const { data, error } = await supabase.from('records').select('data').eq('id', itemId).eq('user_id', userId).eq('collection', collection).single();
  if (error && error.code !== 'PGRST116') console.error("Get error:", error.message);
  return data ? data.data : {};
}

async function runTests() {
  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
    email: 'mykelyrm@gmail.com',
    password: 'REAL@potato12'
  });
  
  if (authErr) {
    console.error("Auth failed:", authErr.message);
    return;
  }
  
  const userId = authData.user.id;
  console.log("--- Retroactive Linking Test ---");
  
  const tradeId = crypto.randomUUID();
  const sessionA = crypto.randomUUID();
  const sessionB = crypto.randomUUID();
  
  // 1. Initial State
  await saveSupabaseItem(userId, 'entries', { id: tradeId, asset: 'EURUSD', pnl: 100 });
  let t = await getSupabaseItem(userId, 'entries', tradeId);
  console.log(`Expected: undefined/null | Actual: ${t.backtestSessionId} | ${!t.backtestSessionId ? 'PASS' : 'FAIL'}`);
  
  // 2. Assign Session A
  t.backtestSessionId = sessionA;
  await saveSupabaseItem(userId, 'entries', t);
  t = await getSupabaseItem(userId, 'entries', tradeId);
  console.log(`Expected: ${sessionA} | Actual: ${t.backtestSessionId} | ${t.backtestSessionId === sessionA ? 'PASS' : 'FAIL'}`);
  
  // 3. Reassign Session B
  t.backtestSessionId = sessionB;
  await saveSupabaseItem(userId, 'entries', t);
  t = await getSupabaseItem(userId, 'entries', tradeId);
  console.log(`Expected: ${sessionB} | Actual: ${t.backtestSessionId} | ${t.backtestSessionId === sessionB ? 'PASS' : 'FAIL'}`);
  
  // 4. Unlink
  t.backtestSessionId = null;
  await saveSupabaseItem(userId, 'entries', t);
  t = await getSupabaseItem(userId, 'entries', tradeId);
  console.log(`Expected: null | Actual: ${t.backtestSessionId} | ${t.backtestSessionId === null ? 'PASS' : 'FAIL'}`);
  
  
  console.log("\n--- Session Deletion Test ---");
  const sessionToDel = crypto.randomUUID();
  const tradeToKeep = crypto.randomUUID();
  
  await saveSupabaseItem(userId, 'backtest_sessions', { id: sessionToDel, name: 'To Be Deleted' });
  await saveSupabaseItem(userId, 'entries', { id: tradeToKeep, asset: 'GBPUSD', pnl: 50, backtestSessionId: sessionToDel, account: 'Default' });
  
  // Simulate App.jsx removeItem logic
  let linkedTrades = [(await getSupabaseItem(userId, 'entries', tradeToKeep))];
  for (const tr of linkedTrades) {
    if (tr.backtestSessionId === sessionToDel) {
      await saveSupabaseItem(userId, 'entries', { ...tr, backtestSessionId: null });
    }
  }
  await deleteSupabaseItem(userId, 'backtest_sessions', sessionToDel);
  
  const verifySession = await getSupabaseItem(userId, 'backtest_sessions', sessionToDel);
  const verifyTrade = await getSupabaseItem(userId, 'entries', tradeToKeep);
  
  console.log(`Session Deleted: Expected: true | Actual: ${verifySession === null} | ${verifySession === null ? 'PASS' : 'FAIL'}`);
  console.log(`Trade Exists: Expected: true | Actual: ${verifyTrade !== null} | ${verifyTrade !== null ? 'PASS' : 'FAIL'}`);
  console.log(`Trade P&L Unchanged: Expected: 50 | Actual: ${verifyTrade?.pnl} | ${verifyTrade?.pnl === 50 ? 'PASS' : 'FAIL'}`);
  console.log(`Trade Account Unchanged: Expected: Default | Actual: ${verifyTrade?.account} | ${verifyTrade?.account === 'Default' ? 'PASS' : 'FAIL'}`);
  console.log(`Trade.backtestSessionId: Expected: null | Actual: ${verifyTrade?.backtestSessionId} | ${verifyTrade?.backtestSessionId === null ? 'PASS' : 'FAIL'}`);

  // Cleanup
  await deleteSupabaseItem(userId, 'entries', tradeId);
  await deleteSupabaseItem(userId, 'entries', tradeToKeep);
}

runTests();
