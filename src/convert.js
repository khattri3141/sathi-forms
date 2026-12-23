// Text and number conversions Japanese forms ask for. No DOM, no network.
(() => {
  const SF = (globalThis.SathiForms ??= {});

  const HALF_KANA = {
    ガ: 'ｶﾞ', ギ: 'ｷﾞ', グ: 'ｸﾞ', ゲ: 'ｹﾞ', ゴ: 'ｺﾞ', ザ: 'ｻﾞ', ジ: 'ｼﾞ', ズ: 'ｽﾞ', ゼ: 'ｾﾞ', ゾ: 'ｿﾞ',
    ダ: 'ﾀﾞ', ヂ: 'ﾁﾞ', ヅ: 'ﾂﾞ', デ: 'ﾃﾞ', ド: 'ﾄﾞ', バ: 'ﾊﾞ', ビ: 'ﾋﾞ', ブ: 'ﾌﾞ', ベ: 'ﾍﾞ', ボ: 'ﾎﾞ',
    パ: 'ﾊﾟ', ピ: 'ﾋﾟ', プ: 'ﾌﾟ', ペ: 'ﾍﾟ', ポ: 'ﾎﾟ', ヴ: 'ｳﾞ',
    ア: 'ｱ', イ: 'ｲ', ウ: 'ｳ', エ: 'ｴ', オ: 'ｵ', カ: 'ｶ', キ: 'ｷ', ク: 'ｸ', ケ: 'ｹ', コ: 'ｺ',
    サ: 'ｻ', シ: 'ｼ', ス: 'ｽ', セ: 'ｾ', ソ: 'ｿ', タ: 'ﾀ', チ: 'ﾁ', ツ: 'ﾂ', テ: 'ﾃ', ト: 'ﾄ',
    ナ: 'ﾅ', ニ: 'ﾆ', ヌ: 'ﾇ', ネ: 'ﾈ', ノ: 'ﾉ', ハ: 'ﾊ', ヒ: 'ﾋ', フ: 'ﾌ', ヘ: 'ﾍ', ホ: 'ﾎ',
    マ: 'ﾏ', ミ: 'ﾐ', ム: 'ﾑ', メ: 'ﾒ', モ: 'ﾓ', ヤ: 'ﾔ', ユ: 'ﾕ', ヨ: 'ﾖ', ラ: 'ﾗ', リ: 'ﾘ',
    ル: 'ﾙ', レ: 'ﾚ', ロ: 'ﾛ', ワ: 'ﾜ', ヲ: 'ｦ', ン: 'ﾝ', ァ: 'ｧ', ィ: 'ｨ', ゥ: 'ｩ', ェ: 'ｪ',
    ォ: 'ｫ', ッ: 'ｯ', ャ: 'ｬ', ュ: 'ｭ', ョ: 'ｮ', ー: 'ｰ', '・': '･', '　': ' ',
  };

  // NFKC turns half-width kana into full-width kana, but also the full-width space into a normal one,
  // which forms that want 全角 reject.
  const katakana = (s) =>
    s.normalize('NFKC').replace(/ /g, '　').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const hiragana = (s) => katakana(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const halfKana = (s) => [...katakana(s)].map((c) => HALF_KANA[c] ?? c).join('');
  const halfWidth = (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ');
  const fullWidth = (s) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '　');

  const digits = (s) => halfWidth(s).replace(/\D/g, '');

  const postalParts = (s) => {
    const d = digits(s);
    return d.length === 7 ? [d.slice(0, 3), d.slice(3)] : null;
  };

  // Only the prefixes whose split is certain. Area codes elsewhere are 2 to 5 digits long, so a landline
  // is split only where the person typed the hyphens.
  const phoneParts = (s) => {
    const typed = halfWidth(s).split(/[-‐ー−\s()]+/).filter(Boolean);
    if (typed.length === 3 && typed.every((p) => /^\d+$/.test(p))) return typed;
    const d = digits(s);
    if (/^0[5789]0\d{8}$/.test(d)) return [d.slice(0, 3), d.slice(3, 7), d.slice(7)];
    if (/^0[36]\d{8}$/.test(d)) return [d.slice(0, 2), d.slice(2, 6), d.slice(6)];
    return null;
  };

  const ERAS = [
    { name: '令和', letter: 'R', from: '2019-05-01' },
    { name: '平成', letter: 'H', from: '1989-01-08' },
    { name: '昭和', letter: 'S', from: '1926-12-25' },
    { name: '大正', letter: 'T', from: '1912-07-30' },
  ];
  // iso = YYYY-MM-DD. Comparing the strings compares the dates.
  const era = (iso) => {
    const e = ERAS.find((x) => iso >= x.from);
    return e ? { name: e.name, letter: e.letter, year: Number(iso.slice(0, 4)) - Number(e.from.slice(0, 4)) + 1 } : null;
  };

  const PREFECTURES = Object.fromEntries(`北海道 Hokkaido,青森県 Aomori,岩手県 Iwate,宮城県 Miyagi,秋田県 Akita,山形県 Yamagata,福島県 Fukushima,茨城県 Ibaraki,栃木県 Tochigi,群馬県 Gunma,埼玉県 Saitama,千葉県 Chiba,東京都 Tokyo,神奈川県 Kanagawa,新潟県 Niigata,富山県 Toyama,石川県 Ishikawa,福井県 Fukui,山梨県 Yamanashi,長野県 Nagano,岐阜県 Gifu,静岡県 Shizuoka,愛知県 Aichi,三重県 Mie,滋賀県 Shiga,京都府 Kyoto,大阪府 Osaka,兵庫県 Hyogo,奈良県 Nara,和歌山県 Wakayama,鳥取県 Tottori,島根県 Shimane,岡山県 Okayama,広島県 Hiroshima,山口県 Yamaguchi,徳島県 Tokushima,香川県 Kagawa,愛媛県 Ehime,高知県 Kochi,福岡県 Fukuoka,佐賀県 Saga,長崎県 Nagasaki,熊本県 Kumamoto,大分県 Oita,宮崎県 Miyazaki,鹿児島県 Kagoshima,沖縄県 Okinawa`
    .split(',').map((x) => x.split(' ')));

  // The browser already knows every country in both languages: ネパール, Nepal -> NP.
  const names = Object.fromEntries(['ja', 'en'].map((l) => [l, new Intl.DisplayNames([l], { type: 'region', fallback: 'none' })]));
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const codes = letters.flatMap((a) => letters.map((b) => a + b)).filter((c) => names.en.of(c));
  const countryCode = (s) => {
    const want = s.normalize('NFKC').trim().toLowerCase();
    return codes.find((c) => names.ja.of(c) === want || names.en.of(c).toLowerCase() === want) ?? null;
  };
  const countryEn = (s) => { const c = countryCode(s); return c ? names.en.of(c) : null; };

  SF.convert = { PREFECTURES, countryCode, countryEn, katakana, hiragana, halfKana, halfWidth, fullWidth, digits, postalParts, phoneParts, era };
})();
