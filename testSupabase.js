import { createClient } from '@supabase/supabase-js';
import { saveSupabaseItem, loadSupabaseStore, deleteSupabaseItem } from './src/supabaseJournal.js';
import dotenv from 'dotenv';
dotenv.config();

// We need to polyfill window and localstorage to load supabaseJournal.js in node if it requires it,
// but it's easier to just use the raw supabase client to verify.
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
    email: 'mykelyrm@gmail.com',
    password: 'REAL@potato12'
  });
  
  if (authErr) {
    console.error("Auth failed:", authErr.message);
    return;
  }
  
  const userId = authData.user.id;
  const testSessionId = "test-session-12345";
  
  const payload = {
    id: testSessionId,
    name: 'Auto Test Session',
    account: 'default'
  };
  
  // 1. Save
  const now = new Date().toISOString();
  const row = {
    id: testSessionId,
    user_id: userId,
    collection: 'backtest_sessions',
    data: { ...payload, createdAt: now, updatedAt: now },
    updated_at: now,
    created_at: now
  };
  
  const { error: insertErr } = await supabase.from('records').upsert(row);
  if (insertErr) {
    console.error("Save failed:", insertErr.message);
    return;
  }
  console.log("1. Save successful.");
  
  // 2. Load
  const { data: loadData, error: loadErr } = await supabase.from('records').select('*').eq('user_id', userId).eq('collection', 'backtest_sessions').eq('id', testSessionId);
  if (loadErr) {
    console.error("Load failed:", loadErr.message);
    return;
  }
  
  if (loadData.length > 0 && loadData[0].data.name === 'Auto Test Session') {
    console.log("2. Reload successful. Found session: " + loadData[0].data.name);
  } else {
    console.error("Reload failed. Session not found.");
  }
  
  // 3. Delete
  const { error: delErr } = await supabase.from('records').delete().eq('id', testSessionId).eq('user_id', userId);
  if (delErr) {
    console.error("Delete failed:", delErr.message);
    return;
  }
  console.log("3. Delete successful.");
}

test();
