// Builds data/NN.json (NN = first two digits of the postal code) from Japan Post's two free files.
//   node tools/postal.mjs <utf_ken_all.csv> <KEN_ALL_ROME.CSV>
// Download both from https://www.post.japanpost.jp/service/search/zipcode/download/ (Japan Post claims no copyright).
// File: { places: [[prefecture, city, city in English]], codes: { "0023": [place, area, area in English, ...] } }
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const KANA = Object.fromEntries(`ア a,イ i,ウ u,エ e,オ o,カ ka,キ ki,ク ku,ケ ke,コ ko,サ sa,シ shi,ス su,セ se,ソ so,タ ta,チ chi,ツ tsu,テ te,ト to,ナ na,ニ ni,ヌ nu,ネ ne,ノ no,ハ ha,ヒ hi,フ fu,ヘ he,ホ ho,マ ma,ミ mi,ム mu,メ me,モ mo,ヤ ya,ユ yu,ヨ yo,ラ ra,リ ri,ル ru,レ re,ロ ro,ワ wa,ヲ o,ン n,ガ ga,ギ gi,グ gu,ゲ ge,ゴ go,ザ za,ジ ji,ズ zu,ゼ ze,ゾ zo,ダ da,ヂ ji,ヅ zu,デ de,ド do,バ ba,ビ bi,ブ bu,ベ be,ボ bo,パ pa,ピ pi,プ pu,ペ pe,ポ po,ヴ vu,キャ kya,キュ kyu,キョ kyo,シャ sha,シュ shu,ショ sho,チャ cha,チュ chu,チョ cho,ニャ nya,ニュ nyu,ニョ nyo,ヒャ hya,ヒュ hyu,ヒョ hyo,ミャ mya,ミュ myu,ミョ myo,リャ rya,リュ ryu,リョ ryo,ギャ gya,ギュ gyu,ギョ gyo,ジャ ja,ジュ ju,ジョ jo,ヂャ ja,ヂュ ju,ヂョ jo,ビャ bya,ビュ byu,ビョ byo,ピャ pya,ピュ pyu,ピョ pyo,シェ she,ジェ je,チェ che,ティ ti,ディ di,デュ dyu,ファ fa,フィ fi,フェ fe,フォ fo,ウィ wi,ウェ we,ウォ wo,ヴァ va,ヴィ vi`
  .split(',').map((x) => x.split(' ')));
export const romaji = (kana) => {
  let out = '', double = false;
  const s = kana.normalize('NFKC');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'ッ') { double = true; continue; }
    if (c === 'ー') { out += out.at(-1) ?? ''; continue; }
    const two = KANA[s.slice(i, i + 2)];
    let r = two ?? KANA[c] ?? c.toLowerCase();
    if (two) i++;
    if (double) { r = r[0] + r; double = false; }
    out += r;
  }
  return out;
};

// Japan Post writes long vowels out: kyouto, chuuou. People write Kyoto, Chuo. But the same letters can be two
// sounds that only meet: 丸の内 maruno-uchi, 勝浦 katsu-ura, 下落合 shimo-ochiai. A character that starts with that
// sound, anywhere but first, means "leave it". Then Japan Post's own spelling stays: longer, never wrong.
const U_SOUNDS = [[/内/, 'uchi'], [/[浦裏占]/, 'ura'], [/[上植]/, 'ue|uwa'], [/海/, 'umi'], [/[馬午]/, 'uma'], [/梅/, 'ume'], [/[牛丑氏]/, 'ushi|uji'], [/歌/, 'uta'], [/魚/, 'uo'],
  [/[臼碓薄]/, 'usu'], [/[打内]/, 'ut'], [/[売瓜]/, 'uri'], [/畝/, 'une'], [/姥産/, 'uba|ubu'], [/[宇鵜卯兎右有羽雨得漆雲請受嬉うウ]/, 'u']];
const LONG_O = /[大太遠多狼鴻鳳巨直氷郡通十]/, STARTS_O = /[落沖荻小押奥岡尾長音鬼折乙帯丘及置桶御緒雄男織起追老親思面表重恩温隠横王応央黄おオ]/;
const shorten = (r, kanji) => {
  const later = kanji.replace(/河内|相馬|青梅/g, '＿').slice(1); // read Kochi, Soma, Ome
  const meets = U_SOUNDS.filter(([k]) => k.test(later)).map(([, sound]) => sound).join('|') || '(?!)';
  let s = r.replace(/cch/g, 'tch').replace(/((?:[kgnhbpmr]y|sh|ch|j)[ou])u/g, '$1').replace(new RegExp(`([ou])(?!${meets})u`, 'g'), '$1');
  if (!LONG_O.test(kanji)) return s;
  return STARTS_O.test(later) ? (/ooo/.test(s) ? s.replace(/ooo/g, 'oo') : /^[大太]/.test(kanji) ? s.replace(/^oo/, 'o') : s) : s.replace(/oo/g, 'o');
};
const caps = (s) => s.replace(/[a-z]+/g, (w, i) => (/\d-$/.test(s.slice(0, i)) ? w : w[0].toUpperCase() + w.slice(1)));

// 京都市 下京区 -> Shimogyo-ku, Kyoto-shi (English goes from small to big).
const SUFFIX = { shi: '市', ku: '区', gun: '郡', chou: '町', machi: '町', mura: '村', son: '村' };
const cityEnglish = (words, kanji) => {
  const parts = [];
  let left = kanji;
  if (/jima$/.test(words[0]) && words.length === 3) { // 三宅島 三宅村
    left = left.slice(left.indexOf('島') + 1);
    parts.push(caps(shorten(words.shift(), '')));
  }
  for (let i = 0; i < words.length; i += 2) {
    const end = SUFFIX[words[i + 1]];
    if (!end) return null;
    // The name may itself contain the ending (四日市市, 十日町市), so the last piece takes everything left.
    const cut = i + 2 >= words.length ? left.length : left.indexOf(end, 1) + 1;
    parts.unshift(`${caps(shorten(words[i], left.slice(0, cut - 1)))}-${shorten(words[i + 1], '')}`);
    left = left.slice(cut);
  }
  return parts.join(', ');
};
// Japan Post cuts its romaji at 35 letters. The kana reading is complete, so it supplies the rest.
const finish = (cut, full) => (full.startsWith(cut.replace(/ /g, '')) ? cut + full.slice(cut.replace(/ /g, '').length) : full);
const areaEnglish = (r, kanji) => caps(shorten(r, kanji).replace(/−/g, '-').replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1-$2').replace(/(\d-jo)(?=[a-z])/g, '$1 ').replace(/ +/g, ' ').trim());

const csv = (text) => text.split(/\r?\n/).filter(Boolean).map((l) => l.split(',').map((x) => x.replace(/^"|"$/g, '')));
const noSpace = (s) => s.replace(/[\s　]/g, '');
// Notes for the postman, not part of an address: （1～19丁目）, "not listed below", "the whole town".
const area = (s) => (/以下に掲載がない場合|の次に.*場合/.test(s) || /.+一円$/.test(s) ? '' : s.replace(/（.*$/, '').replace(/、.*$/, '').replace(/第?[０-９]+地割[〜～].*$/, ''));

export const build = (jp, ro) => {
  const roman = new Map(), romanByCity = new Map();
  for (const [code, , city, town, , cityR, townR] of ro) {
    if (!roman.has(code)) roman.set(code, []);
    const row = { city: noSpace(city), town, cityR: cityR.toLowerCase(), townR: townR.toLowerCase() };
    roman.get(code).push(row);
    romanByCity.set(row.city, [row]);
  }
  const cityWords = (code, city, kana) => {
    const full = romaji(kana);
    // By sound when the name is written differently in the two files: 須恵町, 須惠町.
    const rows = [...(roman.get(code) ?? []), ...(romanByCity.get(city) ?? [])];
    const cut = (rows.find((x) => x.city === city) ?? rows.find((x) => full.startsWith(x.cityR.replace(/ /g, ''))))?.cityR;
    return cut && (cut.length < 34 ? cut : finish(cut, full).replace(/([a-z])(chou|machi|mura|son)$/, '$1 $2')).split(' ');
  };
  const files = {}, seen = new Set(), odd = [];
  for (const [, , code, , cityKana, townKana, pref, city, townRaw] of jp) {
    const official = (roman.get(code) ?? []).find((x) => x.city === city && noSpace(x.town).slice(0, 8) === noSpace(townRaw).slice(0, 8));
    // An office tower with a code per floor: 霞が関 霞が関ビル（１階）. The tower is not the area.
    const tower = /（.*階/.test(townRaw) && official?.town.includes('　');
    const town = tower ? official.town.split('　')[0] : area(townRaw);
    const key = `${code}|${pref}|${city}|${town}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const words = cityWords(code, city, cityKana);
    const cityEn = words && cityEnglish(words, city);
    if (!cityEn) { odd.push(`${code} ${city}`); continue; }
    let townR = '';
    if (town) {
      const cut = (official?.townR ?? '').replace(/[(<].*$/, '').trim();
      const full = romaji(townKana.replace(/[（、].*$/, '').replace(/(ダイ)?[０-９]+チワリ[−－〜～-].*$/, ''));
      townR = tower ? cut.split(' ')[0] : !official ? full : official.townR.length < 35 ? cut : finish(cut, full);
    }
    const f = (files[code.slice(0, 2)] ??= { places: [], codes: {} });
    let n = f.places.findIndex((p) => p[0] === pref && p[1] === city);
    if (n < 0) n = f.places.push([pref, city, cityEn]) - 1;
    (f.codes[code.slice(2)] ??= []).push(n, town, areaEnglish(townR, town));
  }
  return { files, odd };
};

if (process.argv[1]?.endsWith('postal.mjs')) {
  const [jpFile, roFile] = process.argv.slice(2);
  const { files, odd } = build(csv(readFileSync(jpFile, 'utf8')), csv(new TextDecoder('shift_jis').decode(readFileSync(roFile))));
  const out = join(import.meta.dirname, '../data');
  rmSync(out, { recursive: true, force: true }); mkdirSync(out);
  for (const [n, f] of Object.entries(files)) writeFileSync(join(out, `${n}.json`), JSON.stringify(f));
  console.log(`${Object.values(files).reduce((a, f) => a + Object.keys(f.codes).length, 0)} postal codes in ${Object.keys(files).length} files; not understood: ${odd.length}`, odd.slice(0, 10));
}
