// The panel beside the page. It lives in a closed shadow root: the site's styles can't break it and the site's
// scripts can't read the details it shows. Only a real click counts, so the site can't press Fill either.
(() => {
  const SF = globalThis.SathiForms;
  const ID = 'sathi-forms-panel';

  const CSS = `
    :host { all: initial; }
    .panel { position: fixed; top: 16px; right: 16px; width: 360px; max-height: calc(100vh - 32px); display: flex; flex-direction: column;
      background: #fff; color: #1b2430; border: 1px solid #d9dee5; border-radius: 14px; box-shadow: 0 18px 50px rgba(20, 30, 45, .22);
      font: 14px/1.45 system-ui, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif; z-index: 2147483647; overflow: hidden; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px; }
    h1 { font-size: 16px; font-weight: 700; margin: 0; }
    .x { width: 32px; height: 32px; border: 0; border-radius: 8px; background: none; font-size: 20px; line-height: 1; color: #5b6675; cursor: pointer; }
    .x:hover { background: #f0f3f6; }
    .sum { padding: 0 16px 12px; color: #5b6675; }
    .list { overflow: auto; border-top: 1px solid #e8ecf0; flex: 1; }
    .row { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid #eef1f4; background: none; padding: 11px 16px; font: inherit; color: inherit; cursor: pointer; }
    .row:hover, .row:focus-visible { background: #f5f8fb; outline: none; }
    .top { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
    .title { font-weight: 650; }
    .ja { color: #7a8594; font-size: 12px; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .text { color: #48525f; font-size: 13px; }
    .will { margin-top: 5px; font-size: 13px; color: #0b6b4f; overflow-wrap: anywhere; }
    .need { margin-top: 5px; font-size: 13px; color: #9a4b00; }
    .err { padding: 11px 16px; background: #fff3f1; border-bottom: 1px solid #f6d5cf; }
    .err b { display: block; color: #a62a17; }
    .err span { color: #7a4a42; font-size: 12px; }
    footer { padding: 12px 16px 14px; border-top: 1px solid #e8ecf0; }
    .go { width: 100%; min-height: 44px; border: 0; border-radius: 10px; background: #c8321e; color: #fff; font: 650 15px/1 inherit; font-family: inherit; cursor: pointer; }
    .go:hover { background: #ac2917; } .go:disabled { background: #c9d0d8; cursor: default; }
    .links { display: flex; justify-content: space-between; margin-top: 10px; }
    .link { border: 0; background: none; padding: 4px 0; font: inherit; font-size: 13px; color: #1d5fa8; cursor: pointer; text-decoration: underline; }
    .safe { margin: 8px 0 0; color: #5b6675; font-size: 12px; }
    button:focus-visible { outline: 2px solid #1d5fa8; outline-offset: 2px; }
  `;

  const h = (tag, cls, text, ...kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    el.append(...kids);
    return el;
  };

  const show = (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const old = el.style.outline;
    el.style.outline = '3px solid #c8321e';
    setTimeout(() => { el.style.outline = old; }, 1600);
  };

  // Chrome updated the extension while this page was open: a panel from before still shows, but can do nothing.
  document.getElementById(ID)?.remove();
  const dead = () => {
    if (chrome.runtime?.id) return false;
    SF.panel.querySelector('.sum').textContent = 'Sathi Forms was updated. Click its icon again to continue. You don\'t need to refresh the page.';
    return true;
  };

  const draw = async (note) => {
    if (SF.panel && dead()) return;
    const { profile = {} } = await chrome.storage.local.get('profile');
    const translated = SF.isTranslated();
    const fields = translated ? [] : SF.readPage();
    const errors = SF.readErrors();
    const plan = fields.map((f) => ({ f, answer: SF.valueFor(f, profile), empty: SF.isEmpty(f) }));
    const ready = plan.filter((p) => p.answer?.value != null && p.empty);

    document.getElementById(ID)?.remove();
    const host = h('div');
    host.id = ID;
    const root = host.attachShadow({ mode: 'closed' });
    SF.panel = root; // seen only by the extension's own scripts
    const list = h('div', 'list');

    // On an http page anyone on the same Wi-Fi can read what is sent.
    if (!isSecureContext) list.append(h('div', 'err', '', h('b', '', 'This page is not secure (http).'), h('span', '', 'Others on the same Wi-Fi could read what you send. Don\'t send personal details here.')));
    if (translated) list.append(h('div', 'err', '', h('b', '', 'Show the page in Japanese first.'), h('span', '', 'Chrome has translated this page, so we can\'t see how each box wants to be filled. Click the translate icon in the address bar, choose Japanese, then Check again.')));
    for (const e of errors) {
      const box = h('div', 'err', '', h('b', '', e.meaning ?? 'There is a problem here, but we do not know this message.'), h('span', '', e.message));
      list.append(box);
    }
    for (const { f, answer, empty } of plan) {
      const { title, text } = SF.explainField(f);
      const row = h('button', 'row', '', h('div', 'top', '', h('span', 'title', title), h('span', 'ja', [f.label, f.sub].filter(Boolean).join(' ') || f.placeholder)), h('div', 'text', text));
      const chosen = f.el.tagName === 'SELECT' && !empty ? f.el.selectedOptions[0].text.trim() : null;
      // A list the site set in advance (year 2000) must not pass for the person's own choice.
      if (chosen && answer?.value != null && f.el.value !== answer.value) row.append(h('div', 'need', `It is set to ${chosen}. Your details say ${answer.shown}. Change it if that is wrong.`));
      else if (!empty) row.append(h('div', 'will', 'Already filled'));
      else if (answer?.value != null) row.append(h('div', 'will', `Will write: ${answer.shown}`));
      else if (answer?.missing) row.append(h('div', 'need', `Add your ${SF.PROFILE_LABELS[answer.missing]} in My details`));
      else if (answer?.problem) row.append(h('div', 'need', answer.problem));
      row.addEventListener('click', () => show(f.el));
      list.append(row);
    }

    const go = h('button', 'go', ready.length ? `Fill ${ready.length} ${ready.length === 1 ? 'box' : 'boxes'}` : 'Nothing to fill');
    go.disabled = !ready.length;
    go.addEventListener('click', (e) => {
      if (!e.isTrusted || dead()) return;
      const still = ready.filter(({ f }) => SF.canFill(f));
      if (!still.length) { draw('The page changed. Check the list below, then press Fill again.'); return; }
      const done = `Filled ${still.length}. Check them, then send the form yourself.`;
      const filling = SF.fill(fields, new Map(still.map(({ f, answer }) => [f, answer.value])));
      draw(done);
      filling.then((copied) => { if (copied && document.getElementById(ID)) draw(`${done} The page also copied them into another section, often a delivery address. Check that before you send.`); });
    });
    const again = h('button', 'link', 'Check again');
    again.addEventListener('click', () => draw());
    const mine = h('button', 'link', 'My details');
    mine.addEventListener('click', () => dead() || chrome.runtime.sendMessage('open-details'));
    const close = h('button', 'x', '×');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => host.remove());

    const summary = note ?? (fields.length ? `${fields.length} boxes on this page${errors.length ? `, ${errors.length} with a problem` : ''}` : translated ? 'This page is translated.' : 'No form found on this page.');
    const style = h('style', '', CSS);
    root.append(style, h('section', 'panel', '',
      h('header', '', '', h('h1', '', 'This form in English'), close),
      h('div', 'sum', summary), list,
      h('footer', '', '', go, h('div', 'links', '', again, mine), h('p', 'safe', 'Your details stay in this browser. We never send the form.'))));
    document.documentElement.append(host);
  };

  // The person saved new details in the other tab: show them here at once.
  chrome.storage.onChanged.addListener((changes) => { if (changes.profile && document.getElementById(ID)) draw(); });

  SF.toggle = () => {
    const open = document.getElementById(ID);
    open ? open.remove() : draw();
  };
})();
