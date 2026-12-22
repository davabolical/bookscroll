# Bookscroll

A phone ebook reader that sets an EPUB or PDF as full-screen book pages you swipe through, one at a time.
Two themes (Storybook and Plain) in light and dark, five typefaces, charts and tables kept from PDFs,
front and back matter left out, and a shelf of books kept on the device. Nothing is uploaded: books are
read in the browser and stored in IndexedDB.

## Layout

- `index.html` is the whole app and the single source. It also runs as a claude.ai artifact.
- `scripts/build.js` turns it into the installable app in `dist/`: libraries and fonts from `vendor/`,
  the manifest and icons from `pwa/`, a service worker, and a strict Content Security Policy.
- `scripts/vendor.js` downloads JSZip, pdf.js and the fonts into `vendor/`, pinned by SHA-256 in
  `vendor/lock.json`. `scripts/icons.js` draws the icons into `pwa/icons/`.

## Working on it

```sh
npm ci
npm test            # code checks, the reader suite on the source and on dist/, and the installed-app suite
npm run test:real   # downloads a Project Gutenberg EPUB and an arXiv paper and checks them
npm run build && npm run serve   # the installable app at http://127.0.0.1:8080/
```

Pushing to `main` runs `npm test` on GitHub Actions and deploys `dist/` to GitHub Pages if it passes.
