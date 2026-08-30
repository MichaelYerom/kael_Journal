import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function testDelete() {
  console.log('Logging in...');
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: 'mykelyrm@gmail.com',
    password: 'REAL@potato12'
  });

  if (authError) {
    console.error('Login failed:', authError.message);
    return;
  }

  const userId = authData.user.id;
  console.log('Logged in as', userId);

  // 1. Create a dummy record
  const dummyId = crypto.randomUUID();
  console.log('Creating dummy daily entry...', dummyId);
  
  const { error: insertError } = await supabase.from('records').insert({
    id: dummyId,
    user_id: userId,
    collection: 'entries',
    data: {
      text: 'Test Daily Entry',
      date: new Date().toISOString().slice(0, 10),
      title: 'Test',
    },
    updated_at: new Date().toISOString()
  });

  if (insertError) {
    console.error('Insert failed:', insertError.message);
    return;
  }
  console.log('Insert successful.');

  // 2. Fetch records to verify
  const { data: records } = await supabase.from('records').select('id, text').eq('id', dummyId);
  console.log('Fetched record:', records);

  // 3. Delete the dummy record
  console.log('Deleting dummy record...');
  const { error: deleteError } = await supabase.from('records').delete().eq('id', dummyId).eq('user_id', userId);

  if (deleteError) {
    console.error('Delete failed:', deleteError.message);
    return;
  }
  console.log('Delete successful.');

  // 4. Verify deletion
  const { data: afterDelete } = await supabase.from('records').select('id').eq('id', dummyId);
  console.log('Records after delete:', afterDelete);
}

testDelete();
