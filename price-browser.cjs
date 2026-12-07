const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");

(async () => {
  const bytes = fs.readFileSync(process.argv[2]).toString("base64");
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    await page.goto(process.env.ROOM_TEST_URL || "http://127.0.0.1:5174");
    const products = await page.evaluate(async base64 => {
      const { parsePriceXlsx } = await import("/src/engine/priceEngine.js");
      const file = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]);
      return parsePriceXlsx(file);
    }, bytes);
    assert.ok(products.length > 2000);
    assert.equal(products.find(product => product.codigo === "ALCESC40X40")?.precio, 2141.42);
    console.log(`${products.length} productos; ALCESC40X40: 2141.42`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
