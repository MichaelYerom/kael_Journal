import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseAnonKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function test() {
  const userId = 'cdb3cd80-7f86-4651-9dfd-736d59d6fc43'; // From the trades table
  
  const results = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId),
    supabase.from('accounts').select('*').eq('user_id', userId).order('created_at'),
    supabase.from('playbooks').select('*').eq('user_id', userId).order('created_at'),
    supabase.from('trades').select('*').eq('user_id', userId).order('trade_date', { ascending: false }),
    supabase.from('screenshots').select('*').in(
      'trade_id',
      (await supabase.from('trades').select('id').eq('user_id', userId)).data?.map((t) => t.id) || [],
    ).order('sort_order'),
    supabase.from('records').select('*').eq('user_id', userId).eq('collection', 'entries').order('created_at', { ascending: false }),
    supabase.from('records').select('*').eq('user_id', userId).eq('collection', 'analyses').order('created_at', { ascending: false }),
    supabase.from('settings').select('*').eq('user_id', userId),
  ]);

  const names = ['profiles', 'accounts', 'playbooks', 'trades', 'screenshots', 'entries', 'analyses', 'settings'];
  results.forEach((res, i) => {
    if (res.error) {
      console.error(`Error in ${names[i]}:`, res.error);
    } else {
      console.log(`Success in ${names[i]}, rows: ${res.data?.length}`);
    }
  });
}

test();
