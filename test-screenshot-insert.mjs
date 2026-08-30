import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://yuxlzixkxpvkoyklqmzi.supabase.co';
const supabaseKey = 'sb_publishable_sPO0uyJ6bzcTkSWA3wsboQ_j66atTOS';
const email = 'mykelyrm@gmail.com';
const password = 'REAL@potato12';

async function testScreenshotInsert() {
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password });
  if (authError) {
    console.error('Auth error:', authError);
    return;
  }
  const userId = authData.user.id;

  const { data: trades, error: tradesError } = await supabase.from('trades').select('id, title').eq('user_id', userId);
  
  if (tradesError) {
    console.error('Trades error:', tradesError);
    return;
  }
  
  if (!trades || trades.length === 0) {
    console.log('No trades found for user. Creating a test trade...');
    const tradeId = '00000000-0000-0000-0000-000000000001';
    await supabase.from('trades').insert({
        id: tradeId,
        user_id: userId,
        trade_date: '2023-10-10',
        asset: 'MNQ',
        direction: 'Long',
        account_id: (await supabase.from('accounts').select('id').eq('user_id', userId).single()).data.id
    });
    trades.push({ id: tradeId });
  }

  const tradeId = trades[0].id;
  console.log('Using trade ID:', tradeId);

  const dummyShotId = '00000000-0000-0000-0000-000000000002';
  const { data: insertData, error: insertError } = await supabase.from('screenshots').insert({
    id: dummyShotId,
    trade_id: tradeId,
    storage_path: `${userId}/${tradeId}/00-dummy.png`,
    kind: 'execution',
    sort_order: 0,
    name: 'dummy.png',
    mime_type: 'image/png',
    size: 1024
  });

  if (insertError) {
    console.error('Insert screenshot error:', insertError);
  } else {
    console.log('Insert screenshot success!');
    // cleanup
    await supabase.from('screenshots').delete().eq('id', dummyShotId);
  }
}

testScreenshotInsert();
