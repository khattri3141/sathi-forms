// Plain-English explanations of boxes and error messages. No DOM, no network.
(() => {
  const SF = (globalThis.SathiForms ??= {});

  const KIND = {
    lastName: ['Family name', 'As written on your residence card.'],
    firstName: ['Given name', 'As written on your residence card. Middle names usually go here too.'],
    fullName: ['Full name', 'Family name first, then given name.'],
    lastKana: ['Family name, reading', 'How your family name sounds, in Japanese letters.'],
    firstKana: ['Given name, reading', 'How your given name sounds, in Japanese letters.'],
    fullKana: ['Full name, reading', 'How your name sounds, in Japanese letters. Family name first.'],
    romaji: ['Name in English letters', 'Copy it from your passport or residence card.'],
    lastRomaji: ['Family name in English letters', 'Copy it from your passport or residence card.'],
    firstRomaji: ['Given name in English letters', 'Copy it from your passport or residence card.'],
    email: ['Email address', ''],
    emailConfirm: ['Email address again', 'Type the same address a second time.'],
    phone: ['Phone number', ''],
    postal: ['Postal code', '7 digits.'],
    prefecture: ['Prefecture', 'For example 東京都 (Tokyo) or 埼玉県 (Saitama).'],
    city: ['City or ward', 'For example 新宿区.'],
    street: ['Area and block number', 'The part after the city, for example 西新宿2-8-1.'],
    building: ['Building name and room number', 'Leave it empty if you live in a house.'],
    address: ['Address', 'Prefecture, city, area, block number, then building and room.'],
    birth: ['Date of birth', ''],
    gender: ['Gender', ''],
    nationality: ['Nationality', ''],
    company: ['Company name', 'Your employer, or the company you write for. Leave it empty if it is optional and you write as a private person.'],
    myNumber: ['My Number (12 digits)', 'Private. Only your employer, tax, pension, insurance and similar offices should ask. We never fill this.'],
    cardNumber: ['Credit card number', 'We never fill this.'],
    securityCode: ['Card security code', 'The short number on the card. We never fill this.'],
    residenceCard: ['Residence card (在留カード)', 'About your residence card. Check who is asking. We never fill this.'],
    bankAccount: ['Bank account number or PIN', 'We never fill this.'],
    holderName: ['Name on the card or bank account', 'We never fill this.'],
    password: ['Password', 'We never fill or read this.'],
    unknown: ['Not sure', 'We do not recognise this box, so we leave it alone.'],
  };

  // Boxes that want English read differently.
  const KIND_EN = {
    fullName: ['Full name', 'Given name first, then family name.'],
    prefecture: ['Prefecture', 'For example Tokyo or Saitama.'],
    city: ['City or ward', 'For example Shinjuku-ku.'],
    street: ['Block number and area', 'For example 2-8-1 Nishi-Shinjuku.'],
    address: ['Address', 'Building and room, block number, area, city, then prefecture.'],
  };

  const SCRIPT = {
    katakana: 'Full-width katakana (カタカナ).',
    hiragana: 'Hiragana (ひらがな).',
    halfKana: 'Half-width katakana (ｶﾀｶﾅ).',
  };

  SF.explainField = (f) => {
    const [title, text] = (f.english && KIND_EN[f.kind]) || KIND[f.kind];
    const how = [];
    if (f.format.script) how.push(SCRIPT[f.format.script]);
    if (f.format.fullWidth) how.push('Full-width characters (全角).');
    if (f.kind === 'phone' || f.kind === 'postal') {
      if (f.parts) how.push(`Split over ${f.parts} boxes.`);
      else how.push(f.format.hyphen ? 'With hyphens.' : 'Numbers only, no hyphen.');
    }
    return { title, text: [text, ...how].filter(Boolean).join(' ') };
  };

  // The first pattern that matches explains the message.
  const ERRORS = [
    [/全角(カタカナ|カナ)/, 'Write this in full-width katakana (カタカナ), not half-width (ｶﾀｶﾅ) or English letters.'],
    [/半角(カタカナ|カナ)/, 'Write this in half-width katakana (ｶﾀｶﾅ).'],
    [/ひらがな/, 'Write this in hiragana (ひらがな).'],
    [/カタカナ|カナで/, 'Write this in katakana.'],
    [/半角(英数|数字)/, 'Use normal half-width letters and numbers (123), not wide ones (１２３).'],
    [/全角/, 'Use full-width characters (ＡＢＣ, １２３).'],
    [/ハイフン(なし|無し|を除|抜き|は不要)/, 'Take out the hyphens: 09012345678.'],
    [/ハイフン/, 'Put the hyphens in: 090-1234-5678.'],
    [/(メール|パスワード).*一致/, 'The two boxes are not the same. Type it again in both.'],
    [/一致しません|一致していません/, 'Two boxes that should match are different.'],
    [/(\d+)\s*文字以内/, (m) => `Too long. Use ${m[1]} characters or fewer.`],
    [/(\d+)\s*文字以上/, (m) => `Too short. Use at least ${m[1]} characters.`],
    [/(\d+)\s*桁/, (m) => `This needs exactly ${m[1]} digits.`],
    [/既に(登録|使用)|すでに(登録|使用)/, 'This is already registered. Try logging in instead.'],
    [/同意/, 'Tick the box to agree to the terms before you continue.'],
    [/選択して/, 'You have not chosen an option here.'],
    [/必須|入力してください|未入力|入力されていません/, 'This box is empty. You have to fill it in.'],
    [/正しく|正しい|形式|不正|無効/, 'The format is wrong. Check for wide characters, spaces or missing digits.'],
    [/有効期限|タイムアウト|セッション/, 'The page timed out. You have to start again.'],
  ];

  SF.explainError = (message) => {
    const text = message.normalize('NFKC');
    for (const [re, say] of ERRORS) {
      const m = text.match(re);
      if (m) return typeof say === 'function' ? say(m) : say;
    }
    return null;
  };

  SF.PROFILE_LABELS = {
    lastName: 'family name', firstName: 'given name', lastKana: 'family name in katakana', firstKana: 'given name in katakana',
    romaji: 'name in English letters', email: 'email', phone: 'phone number', postal: 'postal code', prefecture: 'prefecture',
    city: 'city or ward', street: 'area and block number', cityEn: 'city or ward in English letters', streetEn: 'area and block number in English letters', buildingEn: 'building in English letters',
    birth: 'date of birth', gender: 'gender', nationality: 'nationality',
  };
})();
