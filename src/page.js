// Reads the boxes on the page and writes into them. Never submits, never reads a password.
(() => {
  const SF = (globalThis.SathiForms ??= {});

  const SKIP = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file', 'search', 'checkbox', 'range', 'color']);
  const CONTROL = 'input, select, textarea';
  // What a parcel label needs.
  const ADDRESSEE = new Set(['lastName', 'firstName', 'fullName', 'postal', 'prefecture', 'city', 'street', 'building', 'address', 'phone']);
  // Text that names one box inside a row, not the row itself.
  const SUB = /^(姓|名|氏|セイ|メイ|せい|めい|年|月|日|〒|[-‐－ー~()（）]|都道府県|市区町村|番地|建物名?|year|month|day)$/i;

  // A box the person can't see could be a trap that collects their details, so it is left out.
  const MIN = 8;
  const meet = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const tooSmall = (r) => r.right - r.left < MIN || r.bottom - r.top < MIN;
  // "10px", "50%" -> pixels. Anything else (calc) is NaN, and every comparison with NaN is false.
  const px = (s, whole) => (/^-?[\d.]+(e-?\d+)?(px|%)$/.test(s) ? parseFloat(s) * (s.endsWith('%') ? whole / 100 : 1) : NaN);

  // What clip and clip-path leave of r, a part of the box b. null = nothing, or a shape we can't work out.
  // moves = r is a box that scrolls, so its content can be brought to any place in it.
  const cut = (s, b, r, moves) => {
    const [w, h] = [b.right - b.left, b.bottom - b.top];
    const old = /^(absolute|fixed)$/.test(s.position) && s.clip.match(/^rect\((.*)\)$/);
    if (old) {
      const [t, right, bottom, l] = old[1].split(/,\s*/).map((v, i) => (v === 'auto' ? [0, w, h, 0][i] : px(v)));
      r = meet(r, { left: b.left + l, top: b.top + t, right: b.left + right, bottom: b.top + bottom });
    }
    if (s.clipPath === 'none') return r;
    const [, shape, args] = s.clipPath.match(/^(\w+)\((.*?)\)/) ?? [];
    if (shape === 'inset') {
      const [t, right = t, bottom = t, l = right] = args.split(' round ')[0].split(' ');
      return meet(r, { left: b.left + px(l, w), top: b.top + px(t, h), right: b.right - px(right, w), bottom: b.bottom - px(bottom, h) });
    }
    let inside;
    if (shape === 'polygon') {
      const p = args.replace(/^(evenodd|nonzero),\s*/, '').split(/,\s*/).map((v) => v.split(' ')).map(([x, y]) => [b.left + px(x, w), b.top + px(y, h)]);
      if (p.flat().some(Number.isNaN)) return null;
      inside = (x, y) => p.filter(([x1, y1], i) => { const [x2, y2] = p.at(i - 1); return y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1; }).length % 2 === 1;
    } else if (shape === 'circle' || shape === 'ellipse') {
      const [size, at = '50% 50%'] = args.split(/ ?at /);
      const [cx, cy] = at.split(' ').map((v, i) => px(v, [w, h][i]));
      const [rx, ry = rx] = shape === 'circle' ? [px(size, Math.hypot(w, h) / Math.SQRT2)] : size.split(' ').map((v, i) => px(v, [w, h][i]));
      inside = (x, y) => ((x - b.left - cx) / rx) ** 2 + ((y - b.top - cy) / ry) ** 2 < 1;
    } else return null;
    // The middle of the box and of its four quarters.
    const [x, y, dx, dy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2, (r.right - r.left) / 4, (r.bottom - r.top) / 4];
    return [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]][moves ? 'some' : 'every'](([i, j]) => inside(x + i * dx, y + j * dy)) ? r : null;
  };

  const visible = (el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    let r = { left, top, right, bottom }; // the part that can be seen, perhaps after scrolling
    if (tooSmall(r) || right + scrollX <= 0 || bottom + scrollY <= 0 || !el.checkVisibility()) return false;
    if (left + scrollX >= Math.max(document.documentElement.scrollWidth, innerWidth)) return false;
    let position = 'static';
    let moves = false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if ((s.visibility === 'hidden' && n === el) || Number(s.opacity) < 0.1) return false;
      if (s.display === 'contents') continue;
      const b = n.getBoundingClientRect();
      // A box placed with position: absolute is not cut by a parent it is not placed in.
      const holds = position === 'static' || position === 'relative' || position === 'sticky' || s.transform !== 'none' || (position === 'absolute' && s.position !== 'static');
      if (holds && n !== el && n !== document.body && s.display !== 'inline') {
        for (const [from, to, how, scrolled, size, room] of [['left', 'right', s.overflowX, n.scrollLeft, n.scrollWidth, n.clientWidth], ['top', 'bottom', s.overflowY, n.scrollTop, n.scrollHeight, n.clientHeight]]) {
          if (how === 'visible') continue;
          // Anything inside a scrolling box can be brought into view, except what lies before its start.
          const reach = /auto|scroll/.test(how) && size > room && r[to] + scrolled > b[from] + MIN && r[from] + scrolled < b[from] + size;
          r = { ...r, ...(reach ? { [from]: b[from], [to]: b[to] } : { [from]: Math.max(r[from], b[from]), [to]: Math.min(r[to], b[to]) }) };
          moves ||= reach;
        }
      }
      if (holds) position = s.position;
      r = cut(s, b, r, moves);
      if (!r || !(r.right - r.left >= MIN && r.bottom - r.top >= MIN)) return false;
    }
    return true;
  };
  // Round buttons are often drawn by their label, with the real one invisible.
  const shown = (el) => visible(el) || (el.type === 'radio' && el.labels?.[0] && visible(el.labels[0]));
  // What Google Forms writes on every box. The question itself is further up.
  const FILLER = /^(回答を入力|日付|Your answer|Date)$/;
  const tidy = (s) => (s ?? '').replace(/\s+/g, ' ').trim().replace(/^名前の(?=[姓名]$)/, '');

  // Text the page keeps hidden ("contact person", for companies only) must not name a box the person sees.
  const gone = (el) => getComputedStyle(el).display === 'none';

  // The text of a node without what is inside its controls (a drop-down's 47 prefectures).
  const textOf = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.data;
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('select, textarea, script, style, noscript, button') || gone(node)) return '';
    return [...node.childNodes].map(textOf).join(' ');
  };

  const textBeforeFirstControl = (box) => {
    const parts = [];
    const walk = (n) => {
      if (n.nodeType === Node.ELEMENT_NODE) {
        if (n.matches(CONTROL)) return false;
        if (n.matches('script, style, noscript, button') || gone(n)) return true;
        for (const c of n.childNodes) if (!walk(c)) return false;
        return true;
      }
      if (n.nodeType === Node.TEXT_NODE) parts.push(n.data);
      return true;
    };
    walk(box);
    return tidy(parts.join(' '));
  };

  const besideText = (el) => {
    const read = (start, step) => {
      for (let n = start; n; n = n[step]) {
        if (n.nodeType === Node.ELEMENT_NODE && (n.matches(CONTROL) || n.querySelector(CONTROL))) return '';
        const t = tidy(textOf(n));
        if (t) return t;
      }
      return '';
    };
    const before = read(el.previousSibling, 'previousSibling');
    const after = read(el.nextSibling, 'nextSibling');
    if (/^(年|月|日)/.test(after)) return after[0];
    return SUB.test(before) ? before : '';
  };

  // The headings over a box, outermost first: "緊急連絡先" over 氏名 and 電話番号 means someone else's.
  const readHeadings = () => [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading], caption, th[colspan]')].flatMap((head) => {
    const text = tidy(textOf(head));
    if (!text || head.querySelector(CONTROL) || !head.checkVisibility()) return [];
    let block = head;
    while (block.parentElement && !block.parentElement.querySelector(CONTROL)) block = block.parentElement;
    return [{ head, text, over: block.parentElement, level: Number(head.getAttribute('aria-level') ?? head.tagName.match(/^H(\d)$/)?.[1] ?? 7) }];
  });
  const sectionOf = (el, headings) => {
    const open = [];
    for (const h of headings) {
      if (!h.over?.contains(el) || !(h.head.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      while (open.length && open.at(-1).level >= h.level) open.pop();
      open.push(h);
    }
    const legends = [];
    for (let set = el.closest('fieldset'); set; set = set.parentElement?.closest('fieldset')) legends.unshift(tidy(textOf(set.querySelector(':scope > legend') ?? document.createTextNode(''))));
    return [...open.map((h) => h.text), ...legends].filter(Boolean).join('\n');
  };

  const describe = (el, rows, headings) => {
    let sub = besideText(el);
    let label = '';
    const own = tidy(el.labels?.[0] ? textOf(el.labels[0]) : el.getAttribute('aria-label')
      ?? (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    if (own && !FILLER.test(own) && el.type !== 'radio') SUB.test(own.replace(/必須|任意|[*※]/g, '').trim()) ? (sub ||= own.replace(/必須|任意|[*※]/g, '').trim()) : (label = own);

    // The row is the closest ancestor that says something before its first box.
    let row = el.parentElement;
    let rowText = '';
    for (let box = el.parentElement, i = 0; box && box !== document.body && i < 12; box = box.parentElement, i++) {
      if (box.matches('form')) break;
      const cell = box.matches('td') ? box.closest('tr')?.querySelector('th, td') : box.matches('dd') ? box.previousElementSibling : null;
      const t = cell && cell !== box ? tidy(textOf(cell)) : textBeforeFirstControl(box);
      row = box;
      if (t && ((cell && cell !== box) || !(SUB.test(t) || FILLER.test(t)))) { rowText = t; break; }
    }
    if (!rows.has(row)) rows.set(row, rows.size);

    return {
      el, sub, label: (label || rowText).slice(0, 80), hint: tidy(textOf(row)).slice(0, 200), row: rows.get(row),
      section: sectionOf(el, headings), form: el.form,
      name: el.name, id: el.id, placeholder: el.placeholder ?? '', autocomplete: el.getAttribute('autocomplete') ?? '',
      type: el.type, maxLength: el.maxLength ?? -1,
      options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, text: o.text })) : null,
    };
  };

  // Chrome's translation swaps the labels, so "half-width katakana" and the like can no longer be read reliably.
  SF.isTranslated = () => /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className);

  SF.readPage = () => {
    const rows = new Map();
    const headings = readHeadings();
    const radios = new Set();
    const found = [];
    for (const el of document.querySelectorAll(CONTROL)) {
      if (SKIP.has(el.type) || el.disabled || el.readOnly || !shown(el)) continue;
      if (el.closest('[role=search], #sathi-forms-panel')) continue;
      if (el.type !== 'radio') { found.push(describe(el, rows, headings)); continue; }
      const key = `${el.form?.id ?? ''}|${el.name}`;
      if (radios.has(key)) continue;
      radios.add(key);
      const group = [...document.querySelectorAll('input[type=radio]')].filter((r) => r.name === el.name && r.form === el.form);
      found.push({
        ...describe(el, rows, headings), sub: '', group,
        options: group.map((r) => ({ value: r.value, text: tidy(r.labels?.[0] ? textOf(r.labels[0]) : r.nextSibling?.textContent) })),
      });
    }

    const fields = SF.classify(found);
    for (const f of fields) {
      if (f.kind === 'birth') f.eraRow = fields.some((g) => g.row === f.row && g.options?.some((o) => /^(昭和|平成)$/.test(o.text.trim())));
    }
    return fields;
  };

  SF.readErrors = () => {
    const seen = new Set();
    const out = [];
    for (const el of document.querySelectorAll('[role=alert], [class*=error i], [class*=invalid i], [class*=alert i], [id*=error i]')) {
      if (el.closest('#sathi-forms-panel') || el.matches(`${CONTROL}, label`) || el.querySelector(CONTROL) || !visible(el)) continue;
      const message = tidy(textOf(el));
      if (!message || message.length > 120 || !/[ぁ-んァ-ヶ一-龠]/.test(message) || seen.has(message)) continue;
      if ([...seen].some((s) => s.includes(message))) continue;
      seen.add(message);
      out.push({ el, message, meaning: SF.explainError(message) });
    }
    return out;
  };

  // React and Vue only notice a value set through the element's own setter, followed by real events.
  // A page can turn a box into a password box at any moment.
  SF.write = (f, value) => {
    if (f.el.type !== f.type) return;
    if (f.group) {
      f.group.find((r) => r.value === value)?.click();
      return;
    }
    const proto = { INPUT: HTMLInputElement, SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[f.el.tagName].prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(f.el, value);
    for (const type of ['input', 'change', 'blur']) f.el.dispatchEvent(new Event(type, { bubbles: true }));
  };

  // Still the empty box the panel described? The person may have typed in it since, or the page changed it.
  SF.canFill = (f) => f.el.isConnected && f.el.type === f.type && !f.el.disabled && !f.el.readOnly && shown(f.el) && SF.isEmpty(f);

  // Shops keep a closed "send to another address" section and copy into it each box that changes. Boxes that were already
  // filled never arrive, and a slow postal code lookup replaces an address with only the town. Either way the shop gets
  // half an address, so tell the page about the filled boxes too, and put back what a lookup changes in the next seconds.
  // Resolves to true when the page copied something into other boxes.
  SF.fill = async (fields, answers) => {
    const delivery = new Set(fields.filter((f) => f.delivery).map((f) => f.el));
    const boxes = [...document.querySelectorAll(CONTROL)].filter((el) => !['password', 'radio', ...SKIP].includes(el.type) && (!shown(el) || delivery.has(el)));
    const values = () => boxes.map((el) => el.value);
    const atStart = new Map(boxes.map((el) => [el, SF.isEmpty({ el }) ? '' : el.value]));
    const copies = new Map(); // other box -> { from: the field it copies, value }
    const follow = (f, act) => {
      const before = values();
      act();
      boxes.forEach((el, i) => { if (el.value !== before[i]) copies.set(el, { from: f, value: el.value, was: atStart.get(el) }); });
    };
    const text = fields.filter((f) => !f.group);
    const touched = new Set();
    const onInput = (e) => { if (e.isTrusted) touched.add(e.target); };
    document.addEventListener('input', onInput, true);

    // What each box must still say after the page's own scripts are done, the address the person typed before included.
    const held = new Map(text.filter((f) => !f.delivery && ADDRESSEE.has(f.kind) && !SF.isEmpty(f)).map((f) => [f, f.el.value]));
    for (const [f, value] of answers) {
      if (!shown(f.el)) continue;
      follow(f, () => SF.write(f, value));
      if (!f.group) held.set(f, f.el.value);
    }
    // Only on a page that copies, and only when it had no other address there.
    const again = (f) => f.group || follow(f, () => SF.write(f, f.el.value));
    if (copies.size && [...copies.values()].every((c) => !c.was)) {
      for (const f of text) if (!answers.has(f) && !f.delivery && ADDRESSEE.has(f.kind) && f.el.value) again(f);
    }

    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 100));
      for (const [f, value] of held) {
        if (touched.has(f.el)) { held.delete(f); continue; }
        // Once only: a page that insists gets its way.
        if (f.kind !== 'postal' && f.el.value !== value) { held.delete(f); follow(f, () => SF.write(f, value)); }
      }
      for (const [el, c] of copies) {
        if (el.value === c.value || c.from.kind === 'postal' || touched.has(c.from.el) || touched.has(el)) continue;
        copies.delete(el);
        again(c.from);
      }
    }
    document.removeEventListener('input', onInput, true);
    return copies.size > 0;
  };

  // A choice the site made in advance is not the person's own.
  SF.isEmpty = (f) => (f.group ? !f.group.some((r) => r.checked) : f.el.tagName === 'SELECT' ? f.el.selectedIndex <= 0 || !f.el.value || f.el.selectedOptions[0].defaultSelected : !f.el.value.trim());
})();
