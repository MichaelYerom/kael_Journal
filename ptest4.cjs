const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  console.log('Navigating directly to /app/backtest...');
  await page.goto('http://127.0.0.1:5176/app/backtest');
  await page.waitForTimeout(2000);
  console.log('URL:', page.url());
  console.log('HTML:', await page.content());
  
  console.log('Navigating directly to /app/calculators...');
  await page.goto('http://127.0.0.1:5176/app/calculators');
  await page.waitForTimeout(2000);
  console.log('URL:', page.url());
  console.log('HTML:', await page.content());
  
  await browser.close();
})();
