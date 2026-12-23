# Sathi Forms

Chrome extension: click the icon on any Japanese web form. It explains each box in English, fills in your saved details the way the box wants them, and explains the red error messages. It never sends the form.

- **Private by design:** details stay in `chrome.storage.local`. No server, no network requests. `activeTab` means it only sees a page after you click the icon.
- **Never filled:** passwords, PINs, My Number, residence card, card and bank account boxes, including the name on the card or account.
- **Other people's boxes stay empty:** emergency contact, guarantor, parent, past workplace.
- **The web page can't look in:** the panel is a closed shadow root, only a real click fills, and boxes hidden in the usual ways (off the page, see-through, cut off) are skipped (`test/security.mjs`). It can't catch every trick, so read the list in the panel before you press Fill. It warns on http pages and refuses pages translated by Chrome.
- **Privacy policy:** see `PRIVACY.md`.
- **Not encrypted:** Chrome keeps the details as plain text in the browser profile on this computer. Never add a box for My Number, card or residence card numbers.
- **Postal code fills the address** in "My details", in Japanese and in English letters, and the block number typed in Japanese is copied into the English address. The list of all postal codes is inside the extension, so the code is never sent anywhere.
- **English forms** get English details (given name first, English address).
- **Unsure means empty:** a box it doesn't recognise is left alone.

## Install (Chrome on a computer)
It is not in the Chrome Web Store yet.
1. On this page: green **Code** button → **Download ZIP**. Unzip it and keep the folder.
2. Open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and choose the unzipped folder (the one with `manifest.json` in it).
3. Fill in "My details", which opens by itself.
4. Open a Japanese form and click the Sathi Forms icon (behind the puzzle piece). Read the list, press Fill, check every box, then send the form yourself.

## Found a form it gets wrong?
Open an issue with the link and the label of the box. Please don't post screenshots with your own details in them.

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

## Licence
MIT, see `LICENSE`. The postal code data comes from Japan Post, which claims no copyright on it.
