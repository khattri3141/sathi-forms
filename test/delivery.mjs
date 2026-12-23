// An order page with a second, closed section for another delivery address. Half of it filled = the shop refuses the order.
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const root = join(import.meta.dirname, '..');
const ext = mkdtempSync(join(tmpdir(), 'sathi-forms-'));
for (const f of ['src', 'data', 'icons', 'manifest.json']) cpSync(join(root, f), join(ext, f), { recursive: true });
writeFileSync(join(ext, 'manifest.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')), host_permissions: ['http://127.0.0.1/*'] }));
const server = createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(readFileSync(join(root, 'test/forms/order-with-delivery.html'))); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1200, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
ctx.setDefaultTimeout(5000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
// On install the extension opens "My details" in a blank tab. Wait for it, or it can take over the test's own tab.
for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().endsWith('/src/details.html')); i++) await new Promise((r) => setTimeout(r, 100));
await sw.evaluate(() => chrome.storage.local.set({ profile: { lastName: 'SHARMA', firstName: 'SITA', lastKana: 'シャルマ', firstKana: 'シタ', phone: '090-1234-5678', postal: '273-0005', prefecture: '千葉県', city: '船橋市', street: '本町1-2-3' } }));

let bad = 0;
const check = (what, ok, saw) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(saw)}`}`); };
const run = async (query, during) => {
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/${query}`);
  const inPage = (func, args = []) => sw.evaluate(async ([u, body, a]) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
    if (body === 'icon') return chrome.action.onClicked.dispatch(tab);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: a, func: (q) => { const el = SathiForms.panel.querySelector(q); const r = el.getBoundingClientRect(); return { text: el.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; } });
    return result;
  }, [page.url(), func, args]);
  await inPage('icon');
  await page.locator('#sathi-forms-panel').waitFor({ state: 'attached' });
  const go = await inPage('panel', ['.go']);
  await page.bringToFront();
  await page.mouse.click(go.x, go.y);
  await during?.(page);
  await page.waitForTimeout(2200);
  const boxes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('input, select')].map((e) => [e.id, e.value])));
  return { boxes, send: ['SEND_L_NAME', 'SEND_ZIP', 'SEND_ADDR1', 'SEND_ADDR2', 'SEND_TEL'].map((k) => boxes[k]), sum: (await inPage('panel', ['.sum'])).text, list: (await inPage('panel', ['.list'])).text };
};
const whole = (r) => JSON.stringify(r.send) === JSON.stringify(['SHARMASITA', '2730005', '千葉県', '船橋市本町1-2-3', '090-1234-5678']);

const [preset, own, atOnce] = [await run('?set=ZIP&nolookup&preset'), await run('?own&ownlookup&nolookup'), await run('?atonce&nolookup')];
const [all, some, both, open, confused, typed] = [await run(''), await run('?set=ADDR1&nolookup'), await run('?set=ZIP,ADDR1&nolookup'), await run('?open'), await run('?open&copies'),
  await run('?typed', async (p) => { await p.waitForTimeout(300); await p.fill('#ADDR2', ''); await p.click('#ADDR2'); await p.keyboard.type('X9'); })];
check('empty page: the delivery section keeps the block number after the slow lookup', whole(all), all.send);
check('prefecture set by the shop: the delivery section still gets it', whole(some), some.send);
check('postal code and prefecture set by the shop: both still arrive', whole(both), both.send);
check('the panel says that another section was filled too', /another section/.test(all.sum), all.sum);
check('open delivery section: left empty', open.send.every((v) => !v), open.send);
check('open delivery section: the orderer is still filled', open.boxes.ADDR2 === '船橋市本町1-2-3' && open.boxes.TEL === '090-1234-5678', open.boxes);
check('open delivery section: the panel says what it is for', /different address/.test(open.list), open.list.slice(0, 200));
check('open, but the page still copies: the block number is kept there too', whole(confused), confused.send);
check('what the person types right after Fill is not overwritten', typed.boxes.ADDR2 === 'X9', typed.boxes.ADDR2);
check('a prefecture the shop chose in advance does not stop the copy', whole(preset), preset.send);
check('an address the person typed before keeps its block number', own.boxes.ADDR2 === '船橋市宮本7-8-9', own.boxes.ADDR2);
check('an address cut short by the page at once is put back', atOnce.boxes.ADDR2 === '船橋市本町1-2-3', atOnce.boxes.ADDR2);
await ctx.close(); server.close();
process.exit(bad ? 1 : 0);
