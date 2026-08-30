const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:5176/app');
  await page.waitForTimeout(2000);
  console.log('Clicking Backtesting...');
  await page.click("button:has-text('Backtesting')");
  await page.waitForTimeout(2000);
  console.log('URL after click:', page.url());
  console.log('Main text:', await page.locator('.app-main').innerText());
  
  console.log('Clicking Calculators...');
  await page.click("button:has-text('Calculators')");
  await page.waitForTimeout(2000);
  console.log('URL after click:', page.url());
  console.log('Main text:', await page.locator('.app-main').innerText());
  
  await browser.close();
})();
