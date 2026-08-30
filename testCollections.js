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

const supabase = createClient(env['VITE_SUPABASE_URL'], env['VITE_SUPABASE_ANON_KEY']);

async function run() {
  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
    email: 'mykelyrm@gmail.com',
    password: 'REAL@potato12'
  });
  
  if (authErr) {
    console.error("Auth failed:", authErr.message);
    return;
  }
  const userId = authData.user.id;

  const collections = ['entries', 'analyses', 'goals', 'backtest_sessions'];
  console.log("--- Collection Verification ---");
  for (const c of collections) {
    const id = crypto.randomUUID();
    const { error } = await supabase.from('records').insert({
      id,
      user_id: userId,
      collection: c,
      data: { test: true }
    });
    
    if (error) {
      console.log(`${c}: FAIL - ${error.message}`);
    } else {
      console.log(`${c}: PASS`);
      await supabase.from('records').delete().eq('id', id);
    }
  }
}

run();
