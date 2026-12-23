const form = document.querySelector('form');
const said = document.querySelector('output');
const found = document.querySelector('#found');
const places = document.querySelector('#places');
const box = form.elements;

// The address for a postal code, from Japan Post's list inside the extension (data/, made by tools/postal.mjs).
const ADDRESS = ['prefecture', 'city', 'street', 'cityEn', 'streetEn'];
const digits = (s) => s.normalize('NFKC').replace(/\D/g, '');
const lookUp = async (code) => {
  const file = await fetch(chrome.runtime.getURL(`data/${code.slice(0, 2)}.json`)).then((r) => r.json(), () => null);
  const rows = file?.codes[code.slice(2)] ?? [];
  return Array.from({ length: rows.length / 3 }, (_, i) => {
    const [prefecture, city, cityEn] = file.places[rows[i * 3]];
    return { prefecture, city, cityEn, street: rows[i * 3 + 1], streetEn: rows[i * 3 + 2] };
  });
};

// 2丁目8番1号, 二丁目8-1 -> 2-8-1. Stops at anything else (a building name or room).
const KANJI = '〇一二三四五六七八九';
const number = (s) => {
  const [tens, ones] = s.includes('十') ? s.split('十') : ['〇', s];
  return (tens ? KANJI.indexOf(tens) : 1) * 10 + (ones ? KANJI.indexOf(ones) : 0);
};
const block = (s) => {
  const t = s.normalize('NFKC').replace(/(\d)\s+(?=\d)/g, '$1|').replace(/\s/g, '').replace(/号(?!の\d).*$/, '').replace(/([一二三四五六七八九十]+)(?=丁目|番|号|$)/g, (n) => number(n))
    .replace(/丁目|番地の?|番|号|の|[‐‑–—―−ー]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return t.match(/^[\d-]*/)[0].replace(/-$/, '');
};

let place = null; // the postal code's address that is in the boxes now

const say = (text, wrong) => { found.textContent = text; found.className = wrong ? 'wide need' : 'wide'; };
const text = (name) => box[name].value.trim();
// The box shows this place, perhaps with the person's block number.
const holds = (name, p) => Boolean(p?.[name]) && (name === 'street' ? text(name).startsWith(p.street) : name === 'streetEn' ? text(name).endsWith(p.streetEn) : text(name) === p[name]);
const blockToEnglish = () => {
  if (!holds('street', place) || !(holds('streetEn', place) || !text('streetEn'))) return;
  box.streetEn.value = `${block(text('street').slice(place.street.length))} ${place.streetEn}`.trim();
};
// All of the address or none of it: half an old address and half a new one is worse than an empty box.
const fits = (next) => ADDRESS.every((name) => !text(name) || !next[name] || holds(name, place) || holds(name, next));
const fill = (next, replace) => {
  const same = text('city') === next.city && holds('street', next);
  for (const name of ADDRESS) {
    const keep = replace ? name === 'street' && same : text(name) && (next[name] ? holds(name, next) : !holds(name, place));
    if (!keep) box[name].value = next[name];
  }
  place = next;
  blockToEnglish();
  say(!place.street ? 'Filled in Japanese and English. This code has no area name: add your area and block number, then press Save.'
    : 'Filled in Japanese and English. Add your block number after the area, then press Save.');
};

let asked = 0;
// how: 'open' (saved details were loaded), 'type' (careful) or 'find' (the person asked, so replace what is there)
const readPostal = async (how) => {
  const turn = ++asked;
  const code = digits(box.postal.value);
  say(''); places.parentElement.hidden = true;
  if (code.length !== 7) { if (how === 'find') say('A Japanese postal code has 7 numbers, for example 160-0023.', true); return; }
  const all = await lookUp(code);
  if (turn !== asked) return; // typed on while the list was loading
  if (how === 'open' && ADDRESS.some(text)) {
    place = all.find((p) => text('city') === p.city && holds('street', p)) ?? null;
    if (place && !text('cityEn') && !text('streetEn')) { box.cityEn.value = place.cityEn; blockToEnglish(); }
    return;
  }
  if (!all.length) { say('This postal code is not in Japan Post\'s list. Check the number, or type the address yourself.', true); return; }
  // Several places can share a code: fill what they have in common and let the person choose.
  const next = Object.fromEntries(ADDRESS.map((name) => [name, all.every((p) => p[name] === all[0][name]) ? all[0][name] : '']));
  if (how !== 'find' && !fits(next)) { say('There is already an address below. To replace it, press Find address.', true); return; }
  fill(next, how === 'find');
  if (all.length > 1) {
    say('');
    places.replaceChildren(new Option('Choose your place', ''), ...all.map((p, i) => new Option(`${next.city ? '' : p.city}${p.street || '(area not listed)'} · ${[p.streetEn, next.city ? '' : p.cityEn].filter(Boolean).join(', ')}`, i)));
    places.onchange = () => { if (places.value) { fill(all[places.value], true); box.street.focus(); } };
    places.parentElement.hidden = false;
  } else if (how === 'find') box.street.focus();
};

box.postal.addEventListener('input', () => readPostal('type'));
box.postal.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); readPostal('find'); } });
document.querySelector('#find').addEventListener('click', () => readPostal('find'));
box.street.addEventListener('input', blockToEnglish);

chrome.storage.local.get('profile').then(({ profile = {} }) => {
  for (const [key, value] of Object.entries(profile)) if (box[key]) box[key].value = value;
  readPostal('open');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const profile = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  await chrome.storage.local.set({ profile });
  said.textContent = 'Saved in this browser.';
});
form.addEventListener('input', () => { said.textContent = ''; });
