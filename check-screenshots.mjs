import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const email = 'mykelyrm@gmail.com';
const password = 'REAL@potato12';

async function checkScreenshots() {
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: authData } = await supabase.auth.signInWithPassword({ email, password });
  const userId = authData.user.id;

  const { data, error } = await supabase.from('screenshots').select('*');
  if (error) console.error('Error fetching screenshots:', error);
  else console.log(`Found ${data.length} screenshots in public.screenshots`);
  console.log(data);
}

checkScreenshots();
