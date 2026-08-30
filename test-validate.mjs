import { validateTrade } from './src/journalRules.js';

const trade = {
  date: '2023-10-10',
  asset: 'MNQ',
  direction: 'Long',
};

const result = validateTrade(trade, []);
console.log('Errors:', result.errors);
console.log('Reminders:', result.reminders);
