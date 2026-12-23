// Runs the real extension in Chromium against the sample forms. PLAYWRIGHT = path to a playwright-core folder.
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const root = join(import.meta.dirname, '..');
const shots = process.env.SHOTS;

// A click on the toolbar icon can't be automated, so the test copy gets access to the local page instead.
const ext = mkdtempSync(join(tmpdir(), 'sathi-forms-'));
for (const f of ['src', 'data', 'icons', 'manifest.json']) cpSync(join(root, f), join(ext, f), { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
writeFileSync(join(ext, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['http://127.0.0.1/*'] }));

const server = createServer((q, s) => { if (!q.url.endsWith('.html')) { s.statusCode = 404; s.end(); return; } s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(readFileSync(join(root, 'test/forms', q.url.slice(1)))); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1200, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
ctx.setDefaultTimeout(5000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
// On install the extension opens "My details" in a blank tab. Wait for it, or it can take over the test's own tab.
for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().endsWith('/src/details.html')); i++) await new Promise((r) => setTimeout(r, 100));
const id = new URL(sw.url()).host;

const details = await ctx.newPage();
await details.goto(`chrome-extension://${id}/src/details.html`);
const me = { lastName: 'SHARMA', firstName: 'SITA DEVI', lastKana: 'シャルマ', firstKana: 'シタデヴィ', romaji: 'SITA DEVI SHARMA', email: 'sita@example.com', phone: '090-1234-5678', postal: '273-0005', prefecture: '千葉県', city: '船橋市', street: '本町1-2-3', building: 'サンハイツ201', cityEn: 'Funabashi-shi', streetEn: '1-2-3 Honcho', buildingEn: '201 Sun Heights', birth: '1998-04-02', nationality: 'ネパール' };
for (const [k, v] of Object.entries(me)) if (await details.locator(`[name=${k}]`).count()) await details.fill(`[name=${k}]`, v); else console.log(`  no box for ${k} in My details`);
await details.selectOption('[name=gender]', 'female');
await details.click('form > button');
await details.waitForFunction(() => document.querySelector('output').textContent.includes('Saved'));
if (shots) await details.screenshot({ path: join(shots, 'details.png'), fullPage: true });

const click = (url) => sw.evaluate(async (u) => {
  const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
  await chrome.action.onClicked.dispatch(tab);
}, url);

let right = 0, total = 0, written = 0, wanted = 0, wrongErrors = 0;
const filled = {};
for (const file of readdirSync(join(root, 'test/forms'))) {
  const page = await ctx.newPage();
  await page.goto(`${base}/${file}`);
  await click(page.url());
  await page.locator('#sathi-forms-panel').waitFor({ state: 'attached' });
  if (shots) await page.screenshot({ path: join(shots, file.replace('.html', '-1.png')) });
  // The panel's code runs in the extension's own world, so read its verdict there.
  const got = await sw.evaluate(async (u) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => SathiForms.readPage().map((f) => ({ want: f.el.dataset.expect, got: f.kind, name: f.name || f.id })) });
    return result;
  }, page.url());
  for (const r of got) { total++; if (r.want === r.got) right++; else console.log(`  WRONG ${file} ${r.name}: want ${r.want}, got ${r.got}`); }
  const inPanel = (what) => sw.evaluate(async ([u, w]) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [w], func: (q) => { const el = SathiForms.panel.querySelector(q); const r = el.getBoundingClientRect(); return { text: el.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; } });
    return result;
  }, [page.url(), what]);
  // data-error marks the real error messages: no more and no fewer may be shown.
  const errors = await sw.evaluate(async (u) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url === u);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => SathiForms.panel.querySelectorAll('.err').length });
    return result;
  }, page.url());
  const real = await page.locator('[data-error]').count();
  if (errors !== real) { console.log(`  ERRORS ${file}: ${real} real, ${errors} shown`); wrongErrors++; }
  const go = await inPanel('.go');
  await page.bringToFront();
  await page.mouse.click(go.x, go.y);
  await page.waitForTimeout(200);
  assert.match((await inPanel('.sum')).text, /^Filled/, file);
  filled[file] = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('input, select, textarea')].filter((e) => e.type !== 'radio' || e.checked).map((e) => [e.name || e.id, e.tagName === 'SELECT' ? e.selectedOptions[0].text : e.value])));
  // data-want = the exact text the box must hold afterwards.
  for (const r of await page.evaluate(() => [...document.querySelectorAll('[data-want]')].map((e) => ({ name: e.name || e.id, want: e.dataset.want, got: e.tagName === 'SELECT' && e.value ? e.selectedOptions[0].text : e.value })))) {
    wanted++; if (r.want === r.got) written++; else console.log(`  WROTE ${file} ${r.name}: want "${r.want}", got "${r.got}"`);
  }
  assert.equal(await page.evaluate(() => window.submitted), undefined, `${file} was submitted`);
  if (shots) await page.screenshot({ path: join(shots, file.replace('.html', '-2.png')) });
}
console.log(`recognised ${right}/${total}, written exactly ${written}/${wanted}`);
if (process.env.VERBOSE) console.log(JSON.stringify(filled, null, 1));
await ctx.close(); server.close();
if (right < total || written < wanted || wrongErrors) process.exit(1);
