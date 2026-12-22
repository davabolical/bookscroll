// Shared steps for driving the app the way a reader does.

/** Opens a book file through the menu: straight from "Open book", or through "Books" once the shelf has
 *  books. Resolves when the book is set and the loading screen is gone. */
async function openBookFile(page, file, timeout = 180000){
  await page.click('#folio');
  await page.waitForSelector('#menu:not([hidden])');
  if (await page.locator('#pickMenu').count()) await page.locator('#pickMenu').setInputFiles(file);
  else {
    await page.click('[data-m=shelf]');
    await page.locator('#pickShelf').setInputFiles(file);
  }
  await page.waitForFunction(() => document.getElementById('loading').hidden, null, { timeout });
}

module.exports = { openBookFile };
