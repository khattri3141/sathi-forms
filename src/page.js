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
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < MIN || r.height < MIN || r.right + scrollX <= 0 || r.bottom + scrollY <= 0) return false;
    if (r.left + scrollX >= Math.max(document.documentElement.scrollWidth, innerWidth)) return false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' && n === el) return false;
      if (Number(s.opacity) < 0.1 || /^(inset\((5\d|[6-9]\d|100)(\.\d+)?%|circle\(0)/.test(s.clipPath) || /^rect\((0|1)px,? (0|1)px,? (0|1)px,? (0|1)px\)$/.test(s.clip)) return false;
      const b = n.getBoundingClientRect();
      if (s.overflow !== 'visible' && s.display !== 'contents' && s.display !== 'inline' && (b.width < MIN || b.height < MIN)) return false;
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

  const describe = (el, rows) => {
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
      name: el.name, id: el.id, placeholder: el.placeholder ?? '', autocomplete: el.getAttribute('autocomplete') ?? '',
      type: el.type, maxLength: el.maxLength ?? -1,
      options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, text: o.text })) : null,
    };
  };

  // Chrome's translation swaps the labels, so "half-width katakana" and the like can no longer be read reliably.
  SF.isTranslated = () => /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className);

  SF.readPage = () => {
    const rows = new Map();
    const radios = new Set();
    const found = [];
    for (const el of document.querySelectorAll(CONTROL)) {
      if (SKIP.has(el.type) || el.disabled || el.readOnly || !shown(el)) continue;
      if (el.closest('[role=search], #sathi-forms-panel')) continue;
      if (el.type !== 'radio') { found.push(describe(el, rows)); continue; }
      const key = `${el.form?.id ?? ''}|${el.name}`;
      if (radios.has(key)) continue;
      radios.add(key);
      const group = [...document.querySelectorAll('input[type=radio]')].filter((r) => r.name === el.name && r.form === el.form);
      found.push({
        ...describe(el, rows), sub: '', group,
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
  SF.write = (f, value) => {
    if (f.group) {
      f.group.find((r) => r.value === value)?.click();
      return;
    }
    const proto = { INPUT: HTMLInputElement, SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[f.el.tagName].prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(f.el, value);
    for (const type of ['input', 'change', 'blur']) f.el.dispatchEvent(new Event(type, { bubbles: true }));
  };

  // Shops keep a closed "send to another address" section and copy into it each box that changes. Boxes that were already
  // filled never arrive, and a slow postal code lookup replaces an address with only the town. Either way the shop gets
  // half an address, so tell the page about the filled boxes too, and put back what a lookup changes in the next seconds.
  // Resolves to true when the page copied something into other boxes.
  SF.fill = async (fields, answers) => {
    const delivery = new Set(fields.filter((f) => f.delivery).map((f) => f.el));
    const boxes = [...document.querySelectorAll(CONTROL)].filter((el) => !['password', 'radio', ...SKIP].includes(el.type) && (!shown(el) || delivery.has(el)));
    const values = () => boxes.map((el) => el.value);
    const copies = new Map(); // other box -> { from: the field it copies, value }
    const follow = (f, act) => {
      const before = values();
      act();
      boxes.forEach((el, i) => { if (el.value !== before[i]) copies.set(el, { from: f, value: el.value, was: copies.get(el)?.was ?? before[i] }); });
    };
    const text = fields.filter((f) => !f.group);
    const touched = new Set();
    const onInput = (e) => { if (e.isTrusted) touched.add(e.target); };
    document.addEventListener('input', onInput, true);

    for (const [f, value] of answers) follow(f, () => SF.write(f, value));
    // Only on a page that copies, and only when it had no other address there.
    const again = (f) => follow(f, () => SF.write(f, f.el.value));
    if (copies.size && [...copies.values()].every((c) => !c.was)) {
      for (const f of text) if (!answers.has(f) && !f.delivery && ADDRESSEE.has(f.kind) && f.el.value) again(f);
    }

    const held = new Map([...answers.keys()].filter((f) => !f.group).map((f) => [f, f.el.value]));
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
