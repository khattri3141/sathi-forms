// Read-only look at real pages: prints what each box is taken for. Types nothing, sends nothing.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT);
const code = ['convert', 'classify', 'values', 'explain', 'page'].map((f) => readFileSync(join(import.meta.dirname, '../src', `${f}.js`), 'utf8')).join('\n');
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ locale: 'ja-JP' });
const out = await Promise.all(process.argv.slice(2).map(async (url) => {
  const page = await ctx.newPage();
  try {
    const r = await page.goto(url, { timeout: 8000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    const rows = await page.evaluate(`${code}; SathiForms.readPage().map((f) => [f.kind, f.parts ? (f.part + 1) + '/' + f.parts : '', f.format.script ?? '', f.sub, f.label.slice(0, 40), f.name || f.id].join(' | '))`);
    return `== ${r.status()} ${page.url()} (${rows.length})\n${rows.slice(0, 40).map((x) => '   ' + x).join('\n')}`;
  } catch (e) { return `== FAILED ${url}: ${e.message.split('\n')[0]}`; }
}));
console.log(out.join('\n'));
await browser.close();
