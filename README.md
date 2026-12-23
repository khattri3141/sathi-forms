# Sathi Forms

Chrome extension: click the icon on any Japanese web form. It explains each box in English, fills in your saved details the way the box wants them, and explains the red error messages. It never sends the form.

- **Private by design:** details stay in `chrome.storage.local`. No server, no network requests. `activeTab` means it only sees a page after you click the icon.
- **Never filled:** passwords, PINs, My Number, bank account, card and residence card boxes.
- **Other people's boxes stay empty:** emergency contact, guarantor, parent, past workplace.
- **The web page can't look in:** the panel is a closed shadow root, only a real click fills, and boxes hidden from the person are skipped (`test/security.mjs`). It warns on http pages and refuses pages translated by Chrome.
- **Not encrypted:** Chrome keeps the details as plain text in the browser profile on this computer. Never add a box for My Number, card or residence card numbers.
- **Postal code fills the address** in "My details", in Japanese and in English letters, and the block number typed in Japanese is copied into the English address. The list of all postal codes is inside the extension, so the code is never sent anywhere.
- **English forms** get English details (given name first, English address).
- **Unsure means empty:** a box it doesn't recognise is left alone.

## Try it
Chrome → `chrome://extensions` → Developer mode → Load unpacked → this folder. Fill in "My details", open a form, click the icon.

## Code (plain JavaScript, no build step, no dependencies)
| File | Job |
|---|---|
| `src/convert.js` | kana, width, phone, postal code, Japanese eras |
| `src/classify.js` | what a box asks for, and in which format |
| `src/values.js` | the exact text for one box |
| `src/explain.js` | English explanations of boxes and errors |
| `src/page.js` | reads and writes the page |
| `src/panel.js` | the panel |
| `src/details.js` | "My details", postal code to address |
| `data/*.json` | every postal code with its address, made by `tools/postal.mjs` |

## Postal codes
From Japan Post's free files (Japan Post claims no copyright on them). To update, download `utf_ken_all.zip` and `KEN_ALL_ROME.zip` from https://www.post.japanpost.jp/service/search/zipcode/download/, unzip, then `node tools/postal.mjs <utf_ken_all.csv> <KEN_ALL_ROME.CSV>`.

## Tests
- `npm test`: rules.
- `PLAYWRIGHT=<path to playwright-core> npm run e2e`: the real extension in Chromium on `test/forms/*.html`. `SHOTS=<folder>` saves screenshots.
- `PLAYWRIGHT=... node test/details.mjs`: postal code to address in "My details".
- `PLAYWRIGHT=... node test/no-refresh.mjs`: an open form follows new details and an extension update without a page refresh.
- `PLAYWRIGHT=... node test/security.mjs`: a hostile page tries to read the details.
- `PLAYWRIGHT=... node test/real-pages.mjs <url>...`: shows how live pages are read. Types and sends nothing.
