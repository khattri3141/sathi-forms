// A hostile page must learn nothing the person did not choose to fill in. Same set-up as e2e.mjs.
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const root = join(import.meta.dirname, '..');
const ext = mkdtempSync(join(tmpdir(), 'sathi-forms-'));
for (const f of ['src', 'icons', 'manifest.json']) cpSync(join(root, f), join(ext, f), { recursive: true });
writeFileSync(join(ext, 'manifest.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')), host_permissions: ['http://127.0.0.1/*'] }));

const off = {
  offscreen: 'position:absolute;left:-9999px', transparent: 'opacity:0', parentTransparent: null,
  clipped: 'position:absolute;clip-path:inset(50%)', tiny: 'width:2px;height:2px;padding:0;border:0',
};
// Cut out of view in other ways. "wrap" is the box around the input.
const cut = {
  cutRight: { input: 'clip-path:inset(0 100% 0 0)' }, cutPx: { input: 'clip-path:inset(0 0 200px 0)' }, cutPolygon: { input: 'clip-path:polygon(0 0,0 0,0 0)' },
  cutCorner: { wrap: 'width:400px;height:200px;overflow:auto;clip-path:circle(60px)', input: 'display:block;width:100px;height:20px;box-sizing:border-box' },
  cutCircle: { wrap: 'clip-path:circle(1px at 0 0)' }, cutRect: { input: 'position:absolute;clip:rect(0px,0px,40px,0px)' },
  pushedDown: { wrap: 'height:24px;overflow:hidden', input: 'display:block;margin-top:100px' }, pushedLeft: { wrap: 'position:relative;height:24px;overflow:auto', input: 'position:absolute;left:-400px' },
};
// Looks unusual, but the person sees it or can scroll to it.
const seen = {
  scrolledTo: { wrap: 'height:24px;overflow:auto', input: 'display:block;margin-top:100px' }, slanted: { wrap: 'padding:20px;clip-path:polygon(0 0,100% 10%,100% 100%,0 90%)' },
  roundBox: { wrap: 'width:400px;height:200px;overflow:auto;clip-path:circle(90px)', input: 'display:block;width:100px;height:20px;margin:90px auto;box-sizing:border-box' },
  noCut: { wrap: 'clip-path:inset(0)' }, outOfHidden: { wrap: 'height:1px;overflow:hidden', input: 'position:absolute' },
};
const extra = Object.entries({ ...cut, ...seen }).map(([id, { wrap = '', input = '' }]) => `<div style="${wrap}"><input id="${id}" aria-label="住所" style="${input}"></div>`).join('');
const trap = Object.entries(off).map(([id, css]) => (css ? `<p style="${css.startsWith('width') ? '' : css}"><label for="${id}">住所</label><input id="${id}" style="${css.startsWith('width') ? css : ''}"></p>` : `<div style="opacity:0"><p><label for="${id}">住所</label><input id="${id}"></p></div>`)).join('');
const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>t</title><form><p><label for="ok">メールアドレス</label><input id="ok"></p><p><label for="later">メールアドレス</label><input id="later"></p><p><label for="typed">メールアドレス</label><input id="typed"></p>${trap}${extra}</form></html>`;
const server = createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(html); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1200, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
ctx.setDefaultTimeout(5000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
// On install the extension opens "My details" in a blank tab. Wait for it, or it can take over the test's own tab.
for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().endsWith('/src/details.html')); i++) await new Promise((r) => setTimeout(r, 100));
await sw.evaluate(() => chrome.storage.local.set({ profile: { email: 'sita@example.com', prefecture: '千葉県', city: '船橋市', street: '本町1-2-3' } }));
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await sw.evaluate(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('http://127')); await chrome.action.onClicked.dispatch(tab); });
await page.locator('#sathi-forms-panel').waitFor({ state: 'attached' });
await page.waitForTimeout(300);

const bad = [];
const check = (name, ok, seen) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${seen}`}`); if (!ok) bad.push(name); };
// 1. page.evaluate runs as the page's own script.
const read = await page.evaluate(() => document.querySelector('#sathi-forms-panel')?.shadowRoot?.textContent.match(/sita@example\.com|船橋市/g) ?? []);
check('the page cannot read the panel', !read.length, read.join(', '));
// 2. The page presses our button by itself.
await page.evaluate(() => document.querySelector('#sathi-forms-panel')?.shadowRoot?.querySelector('.go')?.click());
await page.waitForTimeout(200);
check('the page cannot press Fill', !(await page.inputValue('#ok')), await page.inputValue('#ok'));
// 3. The person presses it: the button sits at the bottom of the panel, so press it by position.
await page.reload();
await sw.evaluate(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('http://127')); await chrome.action.onClicked.dispatch(tab); });
await page.locator('#sathi-forms-panel').waitFor({ state: 'attached' });
await page.waitForTimeout(300);
// After the panel opened, one box becomes a password box and the person types in another.
await page.evaluate(() => { document.querySelector('#later').type = 'password'; });
await page.fill('#typed', 'other@example.com');
for (let y = 840; y > 20 && !(await page.inputValue('#ok')); y -= 12) await page.mouse.click(1000, y);
check('a real click fills the visible box', (await page.inputValue('#ok')) === 'sita@example.com', await page.inputValue('#ok'));
for (const id of Object.keys(off)) check(`hidden box stays empty: ${id}`, !(await page.inputValue(`#${id}`)), await page.inputValue(`#${id}`));
for (const id of Object.keys(cut)) check(`cut out of view stays empty: ${id}`, !(await page.inputValue(`#${id}`)), await page.inputValue(`#${id}`));
for (const id of Object.keys(seen)) check(`in view gets filled: ${id}`, Boolean(await page.inputValue(`#${id}`)), 'empty');
check('a box that became a password box stays empty', !(await page.inputValue('#later')), await page.inputValue('#later'));
check('what the person typed after opening the panel stays', (await page.inputValue('#typed')) === 'other@example.com', await page.inputValue('#typed'));
await ctx.close(); server.close();
if (bad.length) process.exit(1);
