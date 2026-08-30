import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseAnonKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function test() {
  const userId = 'cdb3cd80-7f86-4651-9dfd-736d59d6fc43';

  // Sub-select test
  const tradesRes = await supabase.from('trades').select('id').eq('user_id', userId);
  const tradeIds = tradesRes.data?.map(t => t.id) || [];
  console.log("tradeIds:", tradeIds);

  const res = await supabase.from('screenshots').select('*').in('trade_id', tradeIds).order('sort_order');
  console.log("Screenshots res:", res);
  
  const tradesQueryRes = await supabase.from('trades').select('*').eq('user_id', userId).order('trade_date', { ascending: false });
  console.log("Trades query res:", tradesQueryRes);
}

test();
