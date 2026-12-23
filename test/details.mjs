// My details in the real extension: typing a postal code fills the address in Japanese and in English letters.
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const root = join(import.meta.dirname, '..');
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 900, height: 1100 }, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`] });
ctx.setDefaultTimeout(5000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
const url = `chrome-extension://${new URL(sw.url()).host}/src/details.html`;
// The extension opens this page itself when installed; a second one opened at the same moment would be interrupted.
const page = ctx.pages().find((p) => p.url() === url) ?? await ctx.waitForEvent('page', { predicate: (p) => p.url().startsWith('chrome-extension://'), timeout: 3000 }).catch(() => ctx.newPage());
await page.waitForLoadState();
const asked = [];
page.on('request', (r) => { if (!r.url().startsWith('chrome-extension://')) asked.push(r.url()); });
await page.goto(url);

let bad = 0;
const check = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`); };
const type = async (name, text) => { const b = page.locator(`[name=${name}]`); await b.fill(''); await b.pressSequentially(text); await page.waitForTimeout(250); };
const now = () => page.evaluate(() => ['prefecture', 'city', 'street', 'cityEn', 'streetEn'].map((n) => document.querySelector(`[name=${n}]`).value));
const fresh = async () => { await page.evaluate(() => chrome.storage.local.clear()); await page.reload(); };
const note = () => page.evaluate(() => document.querySelector('#found')?.textContent ?? '');

await type('postal', '160-0023');
check('postal code fills Japanese and English', await now(), ['東京都', '新宿区', '西新宿', 'Shinjuku-ku', 'Nishishinjuku']);
await type('street', '西新宿2-8-1');
check('block number typed once goes into English too', await now(), ['東京都', '新宿区', '西新宿2-8-1', 'Shinjuku-ku', '2-8-1 Nishishinjuku']);
await type('street', '西新宿２丁目８番１号');
check('２丁目８番１号 becomes 2-8-1 in English', (await now())[4], '2-8-1 Nishishinjuku');
for (const [typed, want] of [['二丁目8-1', '2-8-1'], ['十丁目1', '10-1'], ['十二丁目3番4号', '12-3-4'], ['二十三丁目5', '23-5'], ['2-8-1 サンハイツ', '2-8-1']]) {
  await type('street', `西新宿${typed}`);
  check(`${typed} in English`, (await now())[4], `${want} Nishishinjuku`);
}
for (const [typed, want] of [['三丁目九番二号', '3-9-2'], ['2-8-1 301', '2-8-1'], ['2丁目8番1号 301号室', '2-8-1'], ['2丁目 8番 1号', '2-8-1'], ['サンハイツ', '']]) {
  await type('street', '西新宿2-8-1'); await page.fill('[name=street]', `西新宿${typed}`); await page.waitForTimeout(100);
  check(`pasting ${typed} never keeps the old number in English`, (await now())[4], `${want} Nishishinjuku`.trim());
}
await type('street', '西新宿2-8-1');
if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'details-postal.png'), fullPage: true });
await page.click('form > button'); await page.reload(); await page.waitForTimeout(250);
check('saved address comes back unchanged', await now(), ['東京都', '新宿区', '西新宿2-8-1', 'Shinjuku-ku', '2-8-1 Nishishinjuku']);
await type('postal', '6008216');
check('a new postal code replaces the old address', await now(), ['京都府', '京都市下京区', '東塩小路町', 'Shimogyo-ku, Kyoto-shi', 'Higashishiokojicho']);

await fresh();
await type('postal', '２７３−０００５');
check('full-width numbers work', (await now()).slice(0, 2), ['千葉県', '船橋市']);

await fresh();
await type('street', '本町1-2-3'); await type('streetEn', '1-2-3 Honcho'); await type('postal', '160-0023');
check('typing a code never changes or mixes an address that is already there', await now(), ['', '', '本町1-2-3', '', '1-2-3 Honcho']);
check('and says how to replace it', /find address/i.test(await note()), true);
await page.click('#find', { timeout: 1000 }).catch(() => {}); await page.waitForTimeout(250);
check('Find address replaces the whole address', await now(), ['東京都', '新宿区', '西新宿', 'Shinjuku-ku', 'Nishishinjuku']);

await page.evaluate(() => chrome.storage.local.set({ profile: { postal: '273-0002', prefecture: '千葉県', city: '船橋市', street: '本町1-2-3' } }));
await page.reload(); await page.waitForTimeout(250);
check('opening never adds English for a different area', await now(), ['千葉県', '船橋市', '本町1-2-3', '', '']);
await type('postal', '160-0023'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
check('Enter in the postal box finds the address too', await now(), ['東京都', '新宿区', '西新宿', 'Shinjuku-ku', 'Nishishinjuku']);
check('and does not save yet', await page.evaluate(async () => (await chrome.storage.local.get('profile')).profile.city), '船橋市');

await fresh();
await type('postal', '160-0023'); await type('street', '西新宿2-8-1'); await page.click('#find', { timeout: 1000 }).catch(() => {}); await page.waitForTimeout(250);
check('Find address keeps the block number when the area is the same', await now(), ['東京都', '新宿区', '西新宿2-8-1', 'Shinjuku-ku', '2-8-1 Nishishinjuku']);
await type('postal', '160-00'); await page.click('#find', { timeout: 1000 }).catch(() => {}); await page.waitForTimeout(100);
check('Find address with too few numbers says so', /7 numbers/.test(await note()), true);

await page.evaluate(() => chrome.storage.local.set({ profile: { postal: '1600023', prefecture: '東京都', city: '新宿区', street: '西新宿2-8-1' } }));
await page.reload(); await page.waitForTimeout(250);
check('details saved before this feature get their English address', await now(), ['東京都', '新宿区', '西新宿2-8-1', 'Shinjuku-ku', '2-8-1 Nishishinjuku']);

await fresh();
await type('postal', '100-0000');
check('"not listed" is never written as an area', await now(), ['東京都', '千代田区', '', 'Chiyoda-ku', '']);

await fresh();
await type('postal', '498-0000');
check('a code shared by two cities fills nothing until one is chosen', await now(), ['', '', '', '', '']);
const choices = await page.locator('#places option').allTextContents().catch(() => []);
check('and offers both', choices.length, 3);
if (choices.length === 3) { await page.selectOption('#places', { index: 2 }); check('choosing one fills it', await now(), ['三重県', '桑名郡木曽岬町', '', 'Kisosaki-cho, Kuwana-gun', '']); }

await fresh();
await type('postal', '999-9999');
check('unknown code: boxes stay empty', await now(), ['', '', '', '', '']);
check('unknown code: says so', /not in/i.test(await note()), true);
check('nothing was asked over the internet', asked, []);
await ctx.close();
process.exit(bad ? 1 : 0);
