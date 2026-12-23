// Turns the saved profile into the exact text one box accepts. No DOM, no network.
// Returns { value } | { missing: <profile key> } | { problem: <sentence> } | null (nothing to fill)
(() => {
  const SF = (globalThis.SathiForms ??= {});
  const C = SF.convert;

  const joined = (a, b, sep) => (a && b ? `${a}${sep}${b}` : '');

  const birthPart = (f, iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const pad = (n) => String(n).padStart(2, '0');
    if (f.type === 'date') return iso;
    const unit = /年|year|\byy/i.test(f.sub) ? 'y' : /月|month/i.test(f.sub) ? 'm' : /日|day/i.test(f.sub) ? 'd' : null;
    const names = `${f.name ?? ''} ${f.id ?? ''}`;
    const byName = /year|yyyy|nen/i.test(names) ? 'y' : /month|tsuki/i.test(names) ? 'm' : /day|hi\b/i.test(names) ? 'd' : null;
    const texts = (f.options ?? []).map((o) => o.text).join(' ');
    const e = C.era(iso);
    if (/昭和|平成|令和/.test(texts) && !/\d/.test(texts.normalize('NFKC'))) return { era: e.name };
    const eraRow = f.eraRow;
    const which = unit ?? byName ?? (f.parts === 3 ? ['y', 'm', 'd'][f.part] : null);
    // One list of years by era: 平成10年. Year 1 is written 元年.
    if (which === 'y' && /(昭和|平成|令和)\s*(\d|元)/.test(texts.normalize('NFKC')) && !texts.normalize('NFKC').includes(String(y))) return { era: `${e.name}\\s*${e.year === 1 ? '(1|元)' : e.year}` };
    if (which === 'y') return String(eraRow ? e.year : y);
    if (which === 'm') return String(m);
    if (which === 'd') return String(d);
    if (f.parts) return null;
    const sample = (f.placeholder ?? '').normalize('NFKC');
    const asked = [sample, f.label, f.hint].map((s) => (s ?? '').normalize('NFKC'));
    // DD/MM/YYYY, YYYY年MM月DD日: write the parts in the order the page shows.
    const PART = '(y{4}|m{1,2}|d{1,2})';
    const order = asked.map((s) => s.match(new RegExp(`(?<![a-z])${PART}([^a-z0-9]{0,3})${PART}([^a-z0-9]{0,3})${PART}(?![a-z])(日?)`, 'i'))).find(Boolean);
    if (order && new Set([order[1], order[3], order[5]].map((s) => s[0].toLowerCase())).size === 3) {
      const put = (s) => (/^y/i.test(s) ? String(y) : s.length === 1 ? String(/^m/i.test(s) ? m : d) : pad(/^m/i.test(s) ? m : d));
      return put(order[1]) + order[2] + put(order[3]) + order[4] + put(order[5]) + order[6];
    }
    if (/\d年\d{1,2}月\d{1,2}日/.test(sample)) return `${y}年${m}月${d}日`;
    if (/^\d{8}$/.test(sample) || f.maxLength === 8 || asked.some((s) => /8\s*(桁|digits)/i.test(s))) return `${y}${pad(m)}${pad(d)}`;
    if (/\d-\d/.test(sample)) return iso;
    return `${y}/${pad(m)}/${pad(d)}`;
  };

  const latin = (s) => /^[\x20-\x7eÀ-ɏ]+$/.test(s ?? '');
  const LATIN_NAME = { problem: 'This box wants English letters. Copy this part of your name from your passport.' };

  // The same detail for a box that wants English: given name first, address from small to big.
  const rawEnglish = (f, p) => {
    const need = (key) => (p[key] ? p[key] : { missing: key });
    const prefecture = () => (p.prefecture ? C.PREFECTURES[p.prefecture] ?? p.prefecture : { missing: 'prefecture' });
    switch (f.kind) {
      case 'fullName': return latin(p.firstName) && latin(p.lastName) ? `${p.firstName} ${p.lastName}` : need('romaji');
      case 'lastName': case 'firstName': return !p[f.kind] ? { missing: f.kind } : latin(p[f.kind]) ? p[f.kind] : LATIN_NAME;
      case 'prefecture': return prefecture();
      case 'city': return need('cityEn');
      case 'street': return need('streetEn');
      case 'building': return p.buildingEn || (p.building ? { missing: 'buildingEn' } : null);
      case 'nationality': return p.nationality ? C.countryEn(p.nationality) ?? { problem: 'Write your nationality in English yourself.' } : { missing: 'nationality' };
      case 'address': {
        for (const key of ['streetEn', 'cityEn', 'prefecture']) if (!p[key]) return { missing: key };
        if (p.building && !p.buildingEn && !f.formHas?.building) return { missing: 'buildingEn' };
        return [f.formHas?.building ? '' : p.buildingEn, p.streetEn, f.formHas?.city ? '' : p.cityEn, f.formHas?.prefecture ? '' : prefecture()].filter(Boolean).join(', ');
      }
      default: return undefined;
    }
  };

  // sita ＠ example.com in two boxes.
  const emailPart = (f, p) => {
    if (!p.email) return { missing: 'email' };
    return f.parts === 2 && /(^|\s)[@＠](\s|$)/.test(f.hint ?? '') ? p.email.split('@')[f.part] : p.email;
  };

  const raw = (f, p) => {
    if (f.english) {
      const v = rawEnglish(f, p);
      if (v !== undefined) return v;
    }
    const need = (key) => (p[key] ? p[key] : { missing: key });
    switch (f.kind) {
      case 'lastRomaji': case 'firstRomaji': { const key = f.kind.replace('Romaji', 'Name'); return !p[key] ? { missing: key } : latin(p[key]) ? p[key] : LATIN_NAME; }
      case 'lastName': case 'firstName': case 'city': case 'nationality': return need(f.kind);
      case 'email': return emailPart(f, p);
      case 'street': {
        if (!p.street) return { missing: 'street' };
        const halves = p.street.match(/^(\D+?)\s*(\d.*|[０-９].*)$/);
        if (f.half && !halves) return { problem: 'This form wants the area and the block number in separate boxes. Write them yourself.' };
        if (f.half === 'town') return halves[1];
        const street = f.half ? halves[2] : p.street;
        // 番地以降: "and everything after it", when no other box takes the building.
        return p.building && !f.formHas?.building && /以降|(番地|丁目).{0,6}(建物|マンション|アパート|ビル|部屋)/.test(`${f.label ?? ''}`) ? `${street} ${p.building}` : street;
      }
      case 'emailConfirm': return emailPart(f, p);
      case 'building': return p.building || null;
      case 'prefecture': return need('prefecture');
      case 'romaji': return need('romaji');
      case 'fullName': return joined(p.lastName, p.firstName, f.format.fullWidth ? '　' : ' ') || { missing: p.lastName ? 'firstName' : 'lastName' };
      case 'lastKana': case 'firstKana': return p[f.kind] ? kana(f, p[f.kind]) : { missing: f.kind };
      case 'fullKana': { const v = joined(p.lastKana, p.firstKana, '　'); return v ? kana(f, v) : { missing: p.lastKana ? 'firstKana' : 'lastKana' }; }
      case 'address': {
        for (const key of ['prefecture', 'city', 'street']) if (!p[key]) return { missing: key };
        const tail = p.building && !f.formHas?.building ? ` ${p.building}` : '';
        if (f.half === 'block') return p.street + tail;
        if (f.half === 'town') return `${f.formHas?.prefecture ? '' : p.prefecture}${f.formHas?.city ? '' : p.city}`;
        const rest = [f.formHas?.prefecture ? '' : p.prefecture, f.formHas?.city ? '' : p.city, p.street].join('');
        return rest + tail;
      }
      case 'postal': {
        if (!p.postal) return { missing: 'postal' };
        const parts = C.postalParts(p.postal);
        if (!parts) return { problem: 'Your saved postal code is not 7 digits. Fix it in your details.' };
        return f.parts === 2 ? parts[f.part] : parts.join(f.format.hyphen ? '-' : '');
      }
      case 'phone': {
        if (!p.phone) return { missing: 'phone' };
        const parts = C.phoneParts(p.phone);
        if (f.format.international && !f.parts) return parts ? `+81-${parts.join('-').replace(/^0/, '')}` : { problem: 'This box wants the country code: +81, then your number without the first 0.' };
        if (f.parts === 3) return parts ? parts[f.part] : { problem: 'This form splits the number into 3 boxes. Save your number with hyphens, for example 0470-12-3456.' };
        if (f.format.hyphen) return parts ? parts.join('-') : { problem: 'This box wants hyphens. Save your number with hyphens, for example 0470-12-3456.' };
        return C.digits(p.phone);
      }
      case 'birth': return p.birth ? birthPart(f, p.birth) : { missing: 'birth' };
      case 'gender': return !p.gender || f.options ? need('gender') : (f.english ? { male: 'Male', female: 'Female' } : { male: '男性', female: '女性' })[p.gender];
      default: return null;
    }
  };

  const kana = (f, s) => C[f.format.script === 'hiragana' ? 'hiragana' : f.format.script === 'halfKana' ? 'halfKana' : 'katakana'](s).replace(/　/g, f.format.halfSpace ? ' ' : '　');

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const inEnglish = (s) => (C.PREFECTURES[s] ?? s).toLowerCase().replace(/-(to|fu|ken|do)$| prefecture$/, '');

  const GENDER = { male: /^(男|male|man)/i, female: /^(女|female|woman)/i };

  // A drop-down or radio group: find the choice that means the same thing.
  const pick = (f, v) => {
    const norm = (s) => s.normalize('NFKC').trim();
    const choice = f.options.find((o) => {
      const t = norm(o.text);
      if (f.kind === 'gender') return GENDER[v]?.test(t);
      if (typeof v === 'object') return new RegExp(`^${v.era}(?!\\d)`).test(t);
      if (f.kind === 'birth') return new RegExp(`(^|\\D)0?${v}(\\D|$)`).test(t) || (MONTHS[v - 1] && t.toLowerCase().startsWith(MONTHS[v - 1]));
      if (f.kind === 'prefecture') return t === v || t === v.replace(/[都府県]$/, '') || inEnglish(t) === inEnglish(v);
      if (f.kind === 'nationality' && C.countryCode(t)) return C.countryCode(t) === C.countryCode(v);
      return t === norm(v);
    });
    return choice ? { value: choice.value, shown: norm(choice.text) } : { problem: 'None of the choices in this list matches your saved details. Pick it yourself.' };
  };

  SF.valueFor = (f, profile) => {
    if (f.neverFill || f.kind === 'unknown' || f.kind === 'company') return null;
    if (f.delivery) return { problem: 'Only for sending to a different address. Leave this whole section empty, or fill in all of it yourself.' };
    let v = raw(f, profile);
    if (v == null || v.missing || v.problem) return v;
    if (f.options) return pick(f, v);
    if (typeof v === 'object') return null;
    if (f.format.fullWidth) v = C.fullWidth(v);
    if (f.maxLength > 0 && [...v].length > f.maxLength) {
      return { problem: `Too long: this box takes ${f.maxLength} characters and yours has ${[...v].length}. Ask the company how to shorten it.` };
    }
    return { value: v, shown: v };
  };
})();
