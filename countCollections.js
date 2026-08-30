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

  // Count distinct collections
  const { data, error } = await supabase.from('records').select('collection');
  if (error) {
    console.error(error.message);
    return;
  }

  const counts = {};
  for (const row of data) {
    counts[row.collection] = (counts[row.collection] || 0) + 1;
  }
  
  console.log("Collection Counts:", counts);
}

run();
