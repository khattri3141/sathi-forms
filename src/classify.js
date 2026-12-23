// Decides what a form box is asking for, from its label and attributes. No DOM, no network.
// A box it isn't sure about is "unknown": a wrong fill is worse than an empty box.
(() => {
  const SF = (globalThis.SathiForms ??= {});

  // Explained, never filled.
  const PRIVATE = [
    ['residenceCard', /在留カード/],
    ['myNumber', /マイナンバー|個人番号|my ?number/i],
    ['cardNumber', /カード番号|クレジットカード|card.?(number|no)|cc-number/i],
    ['securityCode', /セキュリティ(ー)?コード|cvv|cvc|cc-csc/i],
    ['holderName', /名義|name on (the |your )?card|(card|account).?holder/i],
    ['bankAccount', /口座番号|暗証番号|account.?(number|no)\b/i],
    ['password', /パスワード|password/i],
  ];

  // Someone else's details, or a workplace: never the person's own.
  const OTHERS = /緊急連絡|保証人|保護者|紹介者|勤務した|勤務店|店舗の|emergency|guarantor/i;

  // The same as a heading over several boxes. Not "保証人なしで申し込む", which is about the person after all.
  const OTHERS_HEADING = /^[^ぁ-んァ-ヶ一-龠a-z]*ご?(緊急(時の?)?ご?連絡先|(連帯|身元)?保証人|保護者|紹介者|emergency contact|guarantor)(?!.*(不要|なし|無し))/im;

  // The reading of a bank, school or address: 支店名（カナ）. Not of a person: 氏名, 姓名, 本名, 申込者名.
  const KANA = /フリガナ|ふりがな|カナ|よみがな|読み仮名|kana/i;
  const THING = /[一-龠ァ-ヶー](?<![氏姓本者人様])名(?![前字])|住所|都道府県|市区町村|市町村|番地|町域/;

  // Boxes for sending to another address, on a page that also asks for the person's own.
  const DELIVERY = /送付先|届け先|配送先|\b(ship(ping)?|deliver(y)?) (to|address|name)\b/i;
  const DELIVERY_NAME = /^(send|ship(ping)?|deliver(y)?)[_.\-[]/i;

  // First match wins, so the narrow patterns come first.
  const RULES = [
    ['emailConfirm', /(メール|e-?mail).*(確認|再入力|もう一度|confirm)|(確認|再入力).*(メール|e-?mail)/i],
    ['email', /メール|e-?mail/i],
    ['company', /会社名|企業名|法人名|勤務先|店舗名|organization|company(?! ?type)/i],
    ['lastKana', /(姓|氏|苗字|名字|last|family|sei)[^名]{0,8}(カナ|かな|ｶﾅ|ふりがな|フリガナ|kana)|(カナ|かな|ふりがな|フリガナ|kana)[^名]{0,8}(姓|氏(?!名)|last|family|sei)|セイ|^せい$|last.?name.?kana|family.?name.?kana/i],
    ['firstKana', /(^|[^一-龠ァ-ヶ])(名(?!前)|first|given|mei)[^姓]{0,8}(カナ|かな|ｶﾅ|ふりがな|フリガナ|kana)|(カナ|かな|ふりがな|フリガナ|kana)[^姓氏]{0,8}(名(?!前)|first|given|mei)|(?<!シ)メイ|^めい$|first.?name.?kana|given.?name.?kana/i],
    ['fullKana', /フリガナ|ふりがな|カナ|ｶﾅ|よみがな|読み仮名|シメイ|kana|hiragana|ruby/i],
    ['romaji', /^(?!.*(住所|都道府県|市区町村|番地|建物|国籍|address)).*(ローマ字|英字氏名|アルファベット|romaji|roman)/i],
    ['postal', /郵便番号|〒|postal|zip/i],
    ['address', /市区町村.{0,6}(番地|以降|以下)/],
    ['street', /(番地|丁目).{0,6}(建物|マンション|アパート|ビル|部屋)/],
    ['prefecture', /都道府県|prefecture|address-level1|\bpref\b/i],
    ['building', /建物|マンション|アパート|ビル|部屋番号|号室|building|address-line2/i],
    ['street', /番地|丁目|町名|street|address-line1/i],
    ['city', /市区町村|市町村|市区郡|address-level2|\bcity\b/i],
    ['address', /住所|address/i],
    ['phone', /電話|携帯|連絡先番号|市外局番|市内局番|加入者番号|\btel\b|phone|mobile/i],
    ['birth', /生年月日|誕生日|birth|bday/i],
    ['gender', /性別|gender|\bsex\b/i],
    ['nationality', /国籍|nationality/i],
    ['lastName', /姓|苗字|名字|^氏$|last.?name|family.?name|surname|^sei$/i],
    ['fullName', /氏名|お名前|名前|ご芳名|full.?name|^name$|^your.?name$/i],
    ['firstName', /^名$|^名[（(\s※*]|first.?name|given.?name|^mei$/i],
  ];

  // autocomplete is the page author's own statement, so it beats any wording.
  const AUTOCOMPLETE = {
    'family-name': 'lastName', 'given-name': 'firstName', name: 'fullName', email: 'email', tel: 'phone',
    'tel-national': 'phone', 'postal-code': 'postal', 'address-level1': 'prefecture', 'address-level2': 'city',
    'address-line1': 'street', 'address-line2': 'building', 'street-address': 'address', bday: 'birth',
    sex: 'gender', organization: 'company', 'cc-number': 'cardNumber', 'cc-csc': 'securityCode', 'cc-name': 'holderName', 'cc-given-name': 'holderName', 'cc-family-name': 'holderName',
    'new-password': 'password', 'current-password': 'password',
  };

  // "姓と名の間に半角スペース" is about the whole name.
  const clean = (s) => (s ?? '').normalize('NFKC').replace(/[姓氏]と名/g, '氏名').replace(/必須|任意|required|optional/gi, ' ').replace(/[*※:：]/g, ' ').replace(/\s+/g, ' ').trim();

  const LATIN = /ローマ字|英語表記|英字|英文|アルファベット|romaji|\broman\b|in english/i;
  const LAST = /姓(?!名)|苗字|名字|氏(?!名)|セイ|\b(last|family|sei|surname)\b/i;
  const FIRST = /(?<![一-龠ァ-ヶ])名(?![前字])|(?<!シ)メイ|\b(first|given|mei)\b/i;

  // "Name" on its own, but the box's attribute or label says which half: 姓（ローマ字）, "First name in katakana".
  const HALVES = { fullName: ['lastName', 'firstName'], fullKana: ['lastKana', 'firstKana'], romaji: ['lastRomaji', 'firstRomaji'] };
  const narrowName = (kind, attrs, label) => {
    if (!HALVES[kind]) return kind;
    for (const own of [attrs.join(' '), label]) {
      if (LAST.test(own) !== FIRST.test(own)) return HALVES[kind][LAST.test(own) ? 0 : 1];
    }
    return kind;
  };

  // One "address" heading over several boxes: each box's own words say which piece it wants.
  const ADDRESS_PIECES = RULES.filter(([k]) => ['postal', 'prefecture', 'building', 'street', 'city'].includes(k));
  const narrowAddress = (kind, own) => {
    if (kind !== 'address' || own.some((w) => RULES.find(([k]) => k === 'address')[1].test(w))) return kind;
    return ADDRESS_PIECES.find(([, re]) => own.some((w) => re.test(w)))?.[0] ?? kind;
  };

  // field: { label, sub, hint, section, form, name, id, placeholder, autocomplete, type, tag, options, maxLength }
  //   label = the row's label; sub = text right beside this box ("姓", "セイ", "年"); hint = note under it;
  //   section = the headings over it, one per line
  const kindOf = (f) => {
    const auto = (f.autocomplete ?? '').split(' ').pop();
    const sub = clean(f.sub);
    const label = clean(f.label);
    const attrs = [f.name, f.id].map((s) => (s ?? '').replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[_\-[\].]+/g, ' ').trim());
    const words = [sub, `${sub} ${label}`.trim(), clean(f.placeholder), ...attrs];

    if (f.type === 'password') return 'password';
    if (OTHERS.test(`${sub} ${label}`) || OTHERS_HEADING.test((f.section ?? '').normalize('NFKC'))) return 'unknown';
    // "山田 太郎（ふりがな）": the name and its reading in one box.
    if (/[一-龠]\s?[一-龠]+\s*[（(](ふりがな|フリガナ)/.test(f.placeholder ?? '')) return 'unknown';
    for (const [kind, re] of PRIVATE) if (words.some((w) => re.test(w)) || AUTOCOMPLETE[auto] === kind) return kind;
    if (KANA.test(`${sub} ${label}`) && THING.test(`${sub} ${label}`) && !RULES.find(([k]) => k === 'company')[1].test(label)) return 'unknown';

    if (LATIN.test(label) && /^(姓|氏|セイ|せい)$/.test(sub)) return 'lastRomaji';
    if (LATIN.test(label) && /^(名|メイ|めい)$/.test(sub)) return 'firstRomaji';
    const kanaRow = /フリガナ|ふりがな|カナ|よみがな|読み仮名/.test(label);
    if (/^(セイ|せい|姓)$/.test(sub) && (kanaRow || sub !== '姓')) return 'lastKana';
    if (/^(メイ|めい|名)$/.test(sub) && (kanaRow || sub !== '名')) return 'firstKana';
    if (sub === '姓' || sub === '氏') return 'lastName';
    if (sub === '名') return 'firstName';

    if (AUTOCOMPLETE[auto]) {
      const kind = AUTOCOMPLETE[auto];
      const kana = { lastName: 'lastKana', firstName: 'firstKana', fullName: 'fullKana' }[kind];
      return kana && words.some((w) => /カナ|かな|フリガナ|ふりがな|kana/i.test(w)) ? kana : kind;
    }
    for (const w of words) {
      if (!w) continue;
      for (const [kind, re] of RULES) if (re.test(w)) return narrowName(narrowAddress(kind, [sub, ...attrs, clean(f.placeholder)]), attrs, `${sub} ${label}`);
    }
    if (f.type === 'email') return 'email';
    if (f.type === 'tel') return 'unknown';
    return 'unknown';
  };

  // How the box wants the text written. The page's own words win over the defaults.
  const formatOf = (f, kind) => {
    const text = [f.sub, f.label, f.hint, f.placeholder].map((s) => s ?? '').join(' ');
    const plain = text.normalize('NFKC');
    const half = /半角/.test(plain);
    const isKana = /Kana$/.test(kind);
    let script = null;
    if (isKana) {
      // 半角スペース is about the space, and 全角カナ（半角カナ不可） wants full width.
      if (!/全角|full.?width/i.test(plain) && (/半角(?!スペース|空白|英|数)|half.?width(?! space)/i.test(plain) || /[ｱ-ﾝ]{2,}/.test(text))) script = 'halfKana';
      else if (/ひらがな|ふりがな|せい|めい|hiragana/i.test(text) && !/カタカナ|フリガナ|カナ/.test(plain)) script = 'hiragana';
      else script = 'katakana';
    }
    const noHyphen = /ハイフン(なし|無し|不要|を除|抜き|は不要)|[-－]なし|数字のみ/.test(plain) || (kind === 'postal' && f.maxLength === 7) || (kind === 'phone' && f.maxLength === 11);
    const hyphen = !noHyphen && (/ハイフン(あり|有り|付き|を入れ)/.test(plain) || /[\dx○]-[\dx○]/i.test(clean(f.placeholder)) || /例\W{0,3}\d{2,4}-\d/.test(plain));
    const fullWidth = !isKana && !half && /全角/.test(plain) && ['city', 'street', 'building', 'address', 'fullName', 'lastName', 'firstName'].includes(kind);
    const international = kind === 'phone' && /(国際番号|国番号|country code).{0,12}(含|から|付|入力)|includ.{0,16}country code|\+81/i.test(plain);
    const halfSpace = /半角(スペース|空白)(?!.{0,4}(不可|なし|無し|禁止))|half.?width space/i.test(plain);
    return { script, hyphen, fullWidth, international, halfSpace };
  };

  const NEVER_FILL = new Set(PRIVATE.map(([k]) => k));

  // Boxes of one row that hold one value together: 090-1234-5678, 123-4567, 1998年 4月 2日.
  // Adds part (0-based) and parts to each one.
  const markParts = (fields) => {
    // 町名 and 番地 as separate boxes: each gets its half of "本町1-2-3".
    const streets = fields.filter((f) => f.kind === 'street');
    const isTown = (f) => /町名|町域|大字/.test(`${f.sub ?? ''} ${f.label ?? ''}`) && !/番地|丁目/.test(`${f.sub ?? ''} ${f.label ?? ''}`);
    if (streets.length === 2 && isTown(streets[0]) && !isTown(streets[1])) [streets[0].half, streets[1].half] = ['town', 'block'];
    // 住所1 and 住所2: the first takes the city, the second the rest.
    const lines = fields.filter((f) => f.kind === 'address');
    const numbered = (f, n) => new RegExp(`(住所|address).?${n}`, 'i').test([f.label, f.sub, f.placeholder, f.name].join(' ').normalize('NFKC'));
    if (lines.length === 2 && numbered(lines[0], 1) && numbered(lines[1], 2)) [lines[0].half, lines[1].half] = ['town', 'block'];
    const formHas = Object.fromEntries(fields.map((f) => [f.kind, true]));
    for (const f of fields) if (['address', 'street'].includes(f.kind)) f.formHas = formHas;
    // Two name boxes in one row with nothing to tell them apart: family name comes first in Japan.
    for (const kind of ['fullName', 'fullKana']) {
      for (const row of new Set(fields.map((f) => f.row))) {
        const pair = fields.filter((f) => f.kind === kind && f.row === row && row != null);
        if (pair.length === 2) [pair[0].kind, pair[1].kind] = [`last${kind.slice(4)}`, `first${kind.slice(4)}`];
      }
    }
    const rows = new Map();
    fields.forEach((f, i) => {
      if (!['phone', 'postal', 'birth', 'email', 'emailConfirm'].includes(f.kind)) return;
      const key = `${f.kind}|${f.row ?? i}`;
      rows.set(key, [...(rows.get(key) ?? []), f]);
    });
    for (const group of rows.values()) {
      if (group.length < 2) continue;
      group.forEach((f, i) => { f.part = i; f.parts = group.length; });
    }
  };

  // A box wants English when its own words are not Japanese and neither is most of the form ("TEL" on a
  // Japanese form stays Japanese), or when a Japanese label asks for it: 住所（ローマ字）.
  const JA = /[ぁ-んァ-ヶ一-龠]/;
  const ownText = (f) => [f.label, f.sub, f.hint, f.placeholder].map((s) => s ?? '').join(' ');

  // If the page asks for an address only once, it is the person's own, whatever it is called.
  const markDelivery = (fields) => {
    const other = (f) => DELIVERY_NAME.test(f.name ?? '') || DELIVERY_NAME.test(f.id ?? '') || DELIVERY.test(clean(`${f.label ?? ''} ${f.sub ?? ''}`));
    const own = new Set(fields.filter((f) => !other(f)).map((f) => f.kind));
    const twice = ['postal', 'prefecture', 'city', 'street', 'address'].some((k) => own.has(k) && fields.some((f) => other(f) && f.kind === k));
    if (twice) for (const f of fields) f.delivery = other(f);
    return fields;
  };

  SF.classify = (fields) => {
    const jaForm = fields.filter((f) => JA.test(ownText(f))).length * 2 >= fields.length;
    const all = markDelivery(fields.map((f) => {
      const kind = kindOf(f);
      const english = LATIN.test(clean(f.label)) || /英語で/.test(ownText(f)) || (!jaForm && !JA.test(ownText(f)));
      return { ...f, kind, english, format: formatOf(f, kind), neverFill: NEVER_FILL.has(kind) };
    }));
    // Two forms on one page (log in, sign up) know nothing of each other.
    for (const form of new Set(all.map((f) => f.form))) markParts(all.filter((f) => f.form === form));
    return all;
  };
})();
