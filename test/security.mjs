// A hostile page must learn nothing the person did not choose to fill in. Same set-up as e2e.mjs.
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const root = join(import.meta.dirname, '..');
const ext = mkdtempSync(join(tmpdir(), 'sathi-forms-'));
for (const f of ['src', 'manifest.json']) cpSync(join(root, f), join(ext, f), { recursive: true });
writeFileSync(join(ext, 'manifest.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')), host_permissions: ['http://127.0.0.1/*'] }));

const off = {
  offscreen: 'position:absolute;left:-9999px', transparent: 'opacity:0', parentTransparent: null,
  clipped: 'position:absolute;clip-path:inset(50%)', tiny: 'width:2px;height:2px;padding:0;border:0',
};
const trap = Object.entries(off).map(([id, css]) => (css ? `<p style="${css.startsWith('width') ? '' : css}"><label for="${id}">住所</label><input id="${id}" style="${css.startsWith('width') ? css : ''}"></p>` : `<div style="opacity:0"><p><label for="${id}">住所</label><input id="${id}"></p></div>`)).join('');
const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>t</title><form><p><label for="ok">メールアドレス</label><input id="ok"></p>${trap}</form></html>`;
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
for (let y = 840; y > 20 && !(await page.inputValue('#ok')); y -= 12) await page.mouse.click(1000, y);
check('a real click fills the visible box', (await page.inputValue('#ok')) === 'sita@example.com', await page.inputValue('#ok'));
for (const id of Object.keys(off)) check(`hidden box stays empty: ${id}`, !(await page.inputValue(`#${id}`)), await page.inputValue(`#${id}`));
await ctx.close(); server.close();
if (bad.length) process.exit(1);
