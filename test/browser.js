// Launches Chromium from the local Playwright cache (any installed build), so the tests don't need a download.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

function findChrome(){
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const builds = fs.existsSync(cache) ? fs.readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const b of builds){
    const app = path.join(cache, b, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
    if (fs.existsSync(app)) return app;
  }
  return undefined;   // fall back to Playwright's own
}

/** Starts a headless Chromium. */
exports.launch = () => chromium.launch({ executablePath: findChrome() });

/** Starts a headless Chromium with an on-disk profile at `dir`, which service workers, install checks and
 *  storage need to behave as they do for a person. Resolves with the browser context. */
exports.launchPersistent = (dir, options = {}) => chromium.launchPersistentContext(dir, { executablePath: findChrome(), ...options });
