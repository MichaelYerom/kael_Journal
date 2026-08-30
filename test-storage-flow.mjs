import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const email = 'mykelyrm@gmail.com';
const password = 'REAL@potato12';

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  if (!mimeMatch || !base64) return null;
  const mime = mimeMatch[1];
  const binary = atob(base64);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([array], { type: mime }), mime };
}

async function testStorageAppFlow() {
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
  const tradeId = 'test-trade-123';
  
  const dummyDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const converted = dataUrlToBlob(dummyDataUrl);
  const storagePath = `${userId}/${tradeId}/00-test-flow.png`;
  
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('screenshots')
    .upload(storagePath, converted.blob, { contentType: converted.mime, upsert: true });

  if (uploadError) {
    console.error('Upload error:', uploadError);
  } else {
    console.log('Upload success:', uploadData);
    
    // Test signed URL generation exactly as App does
    const { data: signedData, error: signedError } = await supabase.storage
        .from('screenshots')
        .createSignedUrls([storagePath], 60 * 60 * 24 * 7);
        
    if (signedError) {
       console.error('Signed URL Error:', signedError);
    } else {
       console.log('Signed URL Success:', signedData);
    }
  }
}

testStorageAppFlow();
