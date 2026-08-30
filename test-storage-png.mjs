import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const email = 'mykelyrm@gmail.com';
const password = 'REAL@potato12';

async function testStorage() {
  const supabase = createClient(supabaseUrl, supabaseKey);

  // Authenticate
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (authError) {
    console.error('Auth error:', authError);
    return;
  }
  const userId = authData.user.id;
  console.log('Authenticated as:', userId);

  // Upload test file (PNG)
  const testPath = `${userId}/test-trade-id/00-test.png`;
  // create a dummy 1px png
  const dummyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('screenshots')
    .upload(testPath, dummyPng, { contentType: 'image/png', upsert: true });

  if (uploadError) {
    console.error('Upload error:', uploadError);
  } else {
    console.log('Upload success:', uploadData);
    
    // Check if it exists
    const { data: listData, error: listError } = await supabase.storage
      .from('screenshots')
      .list(`${userId}/test-trade-id`);
      
    if (listError) console.error('List files error:', listError);
    else console.log('List files success:', listData.map(f => f.name));
    
    // Delete test file
    await supabase.storage.from('screenshots').remove([testPath]);
  }
}

testStorage();
