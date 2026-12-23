// A form that is already open must follow what the person does elsewhere, without refreshing the page.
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
const server = createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end('<!doctype html><html lang="ja"><meta charset="utf-8"><title>t</title><form><p><label for="a">都道府県</label><input id="a"></p><p><label for="b">市区町村</label><input id="b"></p></form></html>'); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1200, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
ctx.setDefaultTimeout(5000);
let sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
// On install the extension opens "My details" in a blank tab. Wait for it, or it can take over the test's own tab.
for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().endsWith('/src/details.html')); i++) await new Promise((r) => setTimeout(r, 100));
const id = new URL(sw.url()).host;
const form = await ctx.newPage();
await form.goto(`http://127.0.0.1:${server.address().port}/`);
const icon = async () => { await sw.evaluate(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('http://127')); await chrome.action.onClicked.dispatch(tab); }); await form.waitForTimeout(500); };
const panel = () => sw.evaluate(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('http://127')); const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => (document.getElementById('sathi-forms-panel') ? globalThis.SathiForms?.panel?.textContent : '') ?? '' }); return result; });
let bad = 0;
const check = (what, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

await icon();
check('with nothing saved the panel asks for the address', /Add your/.test(await panel()));
const details = await ctx.newPage();
await details.goto(`chrome-extension://${id}/src/details.html`);
await details.locator('[name=postal]').pressSequentially('160-0023'); await details.waitForTimeout(300);
await details.locator('form > button').click(); await details.waitForTimeout(500);
check('after Save, the panel on the open form shows the new address', /Will write: 新宿区/.test(await panel()));
await sw.evaluate(async () => { const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.startsWith('http://127')); await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { SathiForms.toggle(); } }); });
await details.fill('[name=email]', 'sita@example.com'); await details.locator('form > button').click(); await details.waitForTimeout(400);
check('a closed panel stays closed', !(await panel()));

// Chrome updates extensions while pages are open. The old scripts in the page stop working.
await icon();
const manager = await ctx.newPage(); await manager.goto('chrome://extensions');
await manager.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })); // or Chrome switches it off
await manager.evaluate((x) => chrome.developerPrivate.reload(x, { failQuietly: true }), id); // the reload arrow on that page
await new Promise((r) => setTimeout(r, 1500));
// Playwright loses sight of the restarted background script, so the same file runs in one of the extension's own pages.
sw = await ctx.newPage(); await sw.goto(`chrome-extension://${id}/src/details.html`);
await sw.addScriptTag({ url: 'background.js' });
await form.bringToFront();
for (let y = 840; y > 250; y -= 12) await form.mouse.click(1000, y); // over the old Fill button, short of the rows
check('the panel from before the update writes nothing', !(await form.inputValue('#b')));
if (process.env.SHOTS) await form.screenshot({ path: join(process.env.SHOTS, 'after-update.png') });
await icon(); const seen = await panel();
check('the icon still works on an open form after the extension was updated', /新宿区/.test(seen));
await form.bringToFront();
for (let y = 840; y > 20 && !(await form.inputValue('#b')); y -= 12) await form.mouse.click(1000, y);
check('and still fills it', (await form.inputValue('#b')) === '新宿区');
await ctx.close(); server.close();
process.exit(bad ? 1 : 0);
