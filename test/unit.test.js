import assert from 'node:assert/strict';
import { test } from 'node:test';
await import('../src/convert.js'); await import('../src/classify.js'); await import('../src/values.js'); await import('../src/explain.js');
const { convert: C, classify, valueFor, explainError } = globalThis.SathiForms;

const p = { lastName: 'SHARMA', firstName: 'SITA DEVI', lastKana: 'シャルマ', firstKana: 'シタ デヴィ', phone: '090-1234-5678', postal: '273-0005', birth: '1998-04-02', prefecture: '千葉県', city: '船橋市', street: '本町1-2-3', gender: 'female' };
const one = (f, profile = p) => valueFor(classify([{ options: null, maxLength: -1, ...f }])[0], profile);

test('kana scripts', () => {
  assert.equal(C.katakana('しゃるま ｼｬﾙﾏ'), 'シャルマ　シャルマ');
  assert.equal(C.hiragana('シャルマー'), 'しゃるまー');
  assert.equal(C.halfKana('デヴィ　シャルマ'), 'ﾃﾞｳﾞｨ ｼｬﾙﾏ');
  assert.equal(C.fullWidth('本町1-2'), '本町１－２');
});
test('eras change on their real first day', () => {
  assert.deepEqual(C.era('2019-04-30'), { name: '平成', letter: 'H', year: 31 });
  assert.deepEqual(C.era('2019-05-01'), { name: '令和', letter: 'R', year: 1 });
  assert.deepEqual(C.era('1989-01-07'), { name: '昭和', letter: 'S', year: 64 });
  assert.equal(C.era('1900-01-01'), null);
});
test('a landline without hyphens is not guessed', () => {
  assert.deepEqual(C.phoneParts('09012345678'), ['090', '1234', '5678']);
  assert.deepEqual(C.phoneParts('0312345678'), ['03', '1234', '5678']);
  assert.deepEqual(C.phoneParts('0470-12-3456'), ['0470', '12', '3456']);
  assert.equal(C.phoneParts('0470123456'), null);
});
test('format follows the words on the page', () => {
  assert.equal(one({ label: '電話番号（ハイフンなし）' }).value, '09012345678');
  assert.equal(one({ label: '電話番号', placeholder: '090-1234-5678' }).value, '090-1234-5678');
  assert.equal(one({ label: 'フリガナ（半角カナ）' }).value, 'ｼｬﾙﾏ ｼﾀ ﾃﾞｳﾞｨ');
  assert.equal(one({ label: 'ふりがな' }).value, 'しゃるま　した　でゔぃ');
  assert.equal(one({ label: '郵便番号', maxLength: 7 }).value, '2730005');
});
test('a name that does not fit is reported, not cut', () => {
  assert.match(one({ label: '氏名', maxLength: 10 }).problem, /takes 10 characters and yours has 16/);
});
test('private boxes are never filled', () => {
  for (const label of ['マイナンバー', 'カード番号', 'セキュリティコード', '口座番号', '在留カード番号', '暗証番号']) assert.equal(one({ label }), null, label);
  assert.equal(one({ label: '電話番号', type: 'password' }), null);
});
test('missing details are named', () => assert.deepEqual(one({ label: '国籍' }), { missing: 'nationality' }));
test('one address heading over several boxes (seen on monozukuri-mirai.mhlw.go.jp)', () => {
  const kinds = ['郵便番号', '都道府県', '市区町村', '丁目番地', '建物名他'].map((name) => classify([{ label: 'ご住所 ＊', sub: '', name, id: '', options: null, maxLength: -1 }])[0].kind);
  assert.deepEqual(kinds, ['postal', 'prefecture', 'city', 'street', 'building']);
  assert.equal(classify([{ label: 'ご住所', name: 'address', options: null, maxLength: -1 }])[0].kind, 'address');
});
test('error messages', () => {
  assert.match(explainError('全角カタカナで入力してください'), /full-width katakana/);
  assert.match(explainError('電話番号は必須です'), /empty/);
  assert.match(explainError('20文字以内で入力してください'), /20 characters or fewer/);
  assert.match(explainError('ハイフンなしで入力してください'), /Take out the hyphens/);
  assert.equal(explainError('お問い合わせありがとうございます'), null);
});
const en = { ...p, romaji: 'SITA DEVI SHARMA', building: 'サンハイツ201', nationality: 'ネパール', cityEn: 'Funabashi-shi', streetEn: '1-2-3 Honcho', buildingEn: '201 Sun Heights' };
test('a form in English gets English details', () => {
  assert.equal(one({ label: 'Home address' }, en).value, '201 Sun Heights, 1-2-3 Honcho, Funabashi-shi, Chiba');
  assert.deepEqual(one({ label: 'City' }), { missing: 'cityEn' });
  assert.equal(one({ label: 'Full name' }, { ...en, lastName: '王', firstName: '小明', romaji: 'WANG XIAOMING' }).value, 'WANG XIAOMING');
  assert.match(one({ label: 'Last name' }, { ...en, lastName: '王' }).problem, /English letters/);
});
test('an English word on a Japanese form does not switch it to English', () => {
  const [, , , address] = classify(['氏名', '電話番号', '生年月日', 'Address'].map((label) => ({ label, options: null, maxLength: -1 })));
  assert.equal(valueFor(address, en).value, '千葉県船橋市本町1-2-3 サンハイツ201');
});
test('a Japanese form can ask for an English address', () => {
  assert.equal(one({ label: '住所（ローマ字）' }, en).value, '201 Sun Heights, 1-2-3 Honcho, Funabashi-shi, Chiba');
  assert.equal(one({ label: '市区町村（英語表記）' }, en).value, 'Funabashi-shi');
});
test('half of a name, never the whole name twice', () => {
  const kind = (f) => classify([{ options: null, maxLength: -1, ...f }])[0].kind;
  for (const [label, want] of [['姓（ローマ字）', 'lastRomaji'], ['ローマ字（名）', 'firstRomaji'], ['お名前（ローマ字）', 'romaji'], ['氏名（ローマ字）', 'romaji'], ['姓名（ローマ字）', 'romaji'],
    ['First name in katakana', 'firstKana'], ['Family name (katakana)', 'lastKana'], ['Name in katakana', 'fullKana'], ['Last name, first name in katakana', 'fullKana']]) assert.equal(kind({ label }), want, label);
  assert.equal(kind({ label: '氏名（ローマ字）', sub: 'セイ' }), 'lastRomaji');
});
test('which width the reading of a name needs', () => {
  const script = (label) => classify([{ label, options: null, maxLength: -1 }])[0].format.script;
  for (const [label, want] of [['フリガナ（半角）', 'halfKana'], ['フリガナ ※全角カナ（半角カナ不可）', 'katakana'], ['フリガナ（姓と名の間に半角スペース）', 'katakana'],
    ['Name in katakana (half-width)', 'halfKana'], ['Name in full-width katakana', 'katakana'], ['Name in hiragana', 'hiragana']]) assert.equal(script(label), want, label);
});
test('birthday in the order the page shows', () => {
  for (const [f, want] of [[{ placeholder: 'DD/MM/YYYY' }, '02/04/1998'], [{ placeholder: 'MM/DD/YYYY' }, '04/02/1998'], [{ placeholder: 'YYYY-MM-DD' }, '1998-04-02'], [{ placeholder: 'YYYY年MM月DD日' }, '1998年04月02日'],
    [{ placeholder: '1990年1月1日' }, '1998年4月2日'], [{ label: '生年月日（半角数字8桁）' }, '19980402'], [{ placeholder: '1990/01/01' }, '1998/04/02'], [{}, '1998/04/02']]) assert.equal(one({ label: '生年月日', ...f }).value, want, want);
});
test('a list of years by era', () => {
  const list = (texts, birth) => { const f = classify([0, 1, 2].map((i) => ({ label: '生年月日', row: 1, maxLength: -1, options: i ? null : texts.map((text) => ({ text, value: text })) })))[0]; return valueFor(f, { ...p, birth }).value; };
  assert.equal(list(['平成1年', '平成10年', '平成11年'], '1998-04-02'), '平成10年');
  assert.equal(list(['平成31年', '令和元年', '令和2年'], '2019-06-01'), '令和元年');
  assert.equal(list(['昭和63年', '平成元年', '平成10年'], '1989-02-01'), '平成元年');
});
test('gender typed as a word', () => {
  assert.equal(one({ label: '性別', type: 'text' }).value, '女性');
  assert.equal(one({ label: 'Gender', type: 'text' }).value, 'Female');
});
test('town and block number in separate boxes', () => {
  const [town, block] = classify(['町名', '番地'].map((label) => ({ label, options: null, maxLength: -1 })));
  assert.deepEqual([valueFor(town, p).value, valueFor(block, p).value], ['本町', '1-2-3']);
  assert.match(valueFor(town, { ...p, street: '本町' }).problem, /yourself/);
  assert.equal(one({ label: '町名・番地' }).value, '本町1-2-3');
});
test('block number and building in one box', () => {
  assert.equal(one({ label: '番地・建物名' }, en).value, '本町1-2-3 サンハイツ201');
  assert.equal(one({ label: '建物名・部屋番号' }, en).value, 'サンハイツ201');
});
test('the name on a card or a bank account is never filled', () => {
  for (const label of ['カード名義', 'カード名義（カナ）', 'カード名義人', '口座名義（カナ）', '口座名義人', 'Name on card', 'Cardholder name', 'Account holder name']) assert.equal(one({ label }, en), null, label);
  assert.equal(one({ label: 'お名前', autocomplete: 'cc-name' }), null);
});
test('the reading of something else is not the reading of a name', () => {
  for (const label of ['銀行名（カナ）', '支店名（カナ）', '学校名（フリガナ）', '建物名（カナ）', '住所（フリガナ）', '市区町村（カナ）', '会社名（フリガナ）']) assert.equal(one({ label }, en), null, label);
  for (const [label, want] of [['お名前（フリガナ）', 'シャルマ　シタ　デヴィ'], ['名（カナ）', 'シタ　デヴィ'], ['姓（カナ）', 'シャルマ'], ['姓名（カナ）', 'シャルマ　シタ　デヴィ'], ['氏名カナ', 'シャルマ　シタ　デヴィ']]) assert.equal(one({ label }).value, want, label);
});
test('a heading about someone else covers the boxes under it', () => {
  for (const section of ['緊急連絡先', '■ 緊急連絡先', '連帯保証人', '保護者の方', 'ご紹介者情報', 'Emergency contact']) assert.equal(one({ label: '氏名', section }), null, section);
  for (const section of ['保証人なしで申し込む', 'お客様情報', '緊急連絡先は不要です', '']) assert.equal(one({ label: '氏名', section }).value, 'SHARMA SITA DEVI', section);
});
test('two forms on one page do not share their address boxes', () => {
  const [a, b] = [{}, {}];
  const [whole] = classify([['住所', a], ['都道府県', b], ['市区町村', b], ['建物名', b]].map(([label, form]) => ({ label, form, options: null, maxLength: -1 })));
  assert.equal(valueFor(whole, en).value, '千葉県船橋市本町1-2-3 サンハイツ201');
});
test('address_city under one address heading is only the city', () => {
  assert.equal(one({ label: '住所', name: 'address_city', placeholder: '市区町村' }).value, '船橋市');
  assert.equal(one({ label: '住所', name: 'address1', placeholder: '市区町村・番地' }).value, '千葉県船橋市本町1-2-3');
});
test('a half-width space between the names when the page asks for it', () => {
  assert.equal(one({ label: 'フリガナ（姓と名の間に半角スペース）' }).value, 'シャルマ シタ デヴィ');
  assert.equal(one({ label: 'フリガナ（全角、半角スペース不可）' }).value, 'シャルマ　シタ　デヴィ');
  assert.equal(one({ label: 'お名前（姓と名の間に半角スペース）' }).value, 'SHARMA SITA DEVI');
});
