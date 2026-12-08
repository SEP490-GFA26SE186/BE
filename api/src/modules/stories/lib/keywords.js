// Tu khoa bi chan (blocked_keywords, Specialist quan ly) cho chu KHONG do AI viet: truyen tu viet, ten truyen,
// loi ke va chu phu huynh sua sau khi AI viet (nguoi dung chot 2026-10-18: `block` chan han, `warn` canh bao).
// Khop nguyen tieng (chu / so khong dinh lien hai dau), khong phan biet hoa thuong, giu dau, NFC hai phia.
// Chong lach (2026-12-08): bo ky tu vo hinh; giua cac tieng cho phep khoang trang / dau cau / ky hieu hoac
// dinh lien ("ma-túy", "matúy"); tu khoa lap dinh nhau van khop ("ma túyma túy"); tu khoa nhieu tieng
// co dau con khop ban go khong dau ("ma tuy"); chu cai tach roi ("m a t ú y", "m.a.t.u.ý") duoc gop lai truoc khi khop. Chat hon validator ai/ (contains_phrase) — chi lam phia API.
// Ham thuan.

// NFC + mot kieu dat dau thanh cho oa / oe / uy ("tuý" = "túy", "hoà" = "hòa")
const nfc = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/([oOuU])([aAeEyY])([\u0300\u0301\u0303\u0309\u0323])/g, '$1$3$2')
    .normalize('NFC');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
// Zero-width, soft hyphen, word joiner, BOM: chen vao giua chu de lach bo loc
const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;
const SEP = '[\\s\\p{P}\\p{S}]*';
// Chuoi >= 2 chu cai DON (moi chu dung mot minh) cach nhau boi khoang trang / dau cau: "m a t ú y" -> gop thanh "matúy"
const SPACED_LETTERS = /(?<![\p{L}\p{N}])\p{L}(?:[\s\p{P}\p{S}]+\p{L}(?![\p{L}\p{N}]))+/gu;
const SEPS = /[\s\p{P}\p{S}]+/gu;

/** Chuan hoa chu truoc khi khop: bo ky tu vo hinh, gop chu cai tach roi, mot kieu dat dau. */
export const prepareText = (text) =>
  nfc(
    String(text ?? '')
      .normalize('NFC')
      .replace(INVISIBLE, '')
      .replace(SPACED_LETTERS, (m) => m.replace(SEPS, '')),
  );

const stripMarks = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFC');

const cache = new Map();
/** Regex cho mot tu khoa (cache theo chuoi tu khoa). null = tu khoa rong. */
function phraseRegex(phrase) {
  const needle = nfc(phrase).trim().toLocaleLowerCase('vi');
  if (!needle) return null;
  if (cache.has(needle)) return cache.get(needle);
  const syllables = needle.split(/\s+/);
  const body = (parts) => parts.map(escape).join(SEP);
  const variants = [body(syllables)];
  const plain = syllables.map(stripMarks);
  // Ban khong dau chi cho tu khoa nhieu tieng: "dam" (đâm) mot tieng de nham voi chu go khong dau khac
  if (syllables.length > 1 && plain.join(' ') !== syllables.join(' ')) variants.push(body(plain));
  const one = `(?:${variants.join('|')})`;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${one}(?:${SEP}${one})*(?![\\p{L}\\p{N}])`, 'iu');
  cache.set(needle, re);
  return re;
}

export function containsPhrase(text, phrase, { prepared = false } = {}) {
  const re = phraseRegex(phrase);
  if (!text || !re) return false;
  return re.test(prepared ? text : prepareText(text));
}

/** Moi doan chu cua truyen kem duong dan (dung dang editor Web to do: pages.<id> / checkpoints.<id>). */
export function storyTextTargets(story) {
  const out = [];
  for (const p of story.pages ?? []) out.push({ path: `pages.${p.id}`, text: p.contentText });
  for (const c of story.checkpoints ?? []) {
    const parts = [c.question, c.hint, ...(c.options ?? []).flatMap((o) => [o.text, o.feedback])];
    out.push({ path: `checkpoints.${c.id}`, text: parts.filter(Boolean).join('\n') });
  }
  return out.filter((t) => t.text);
}

/**
 * @param {{ path: string, text: string }[]} targets
 * @param {{ keyword: string, severity: 'block' | 'warn' }[]} keywords tu khoa dang dung
 * @returns {{ path: string, keyword: string, severity: string }[]} moi (doan, tu khoa) mot lan
 */
export function keywordIssues(targets, keywords) {
  const out = [];
  for (const { path, text } of targets) {
    const prepared = prepareText(text);
    for (const { keyword, severity } of keywords) {
      if (containsPhrase(prepared, keyword, { prepared: true })) out.push({ path, keyword, severity });
    }
  }
  return out;
}

/** Loi 422 cho cac tu `block` — message tieng Viet, dung `path` de Web to dung o. */
export const blockedErrors = (issues) =>
  issues
    .filter((i) => i.severity === 'block')
    .map((i) => ({ path: i.path, message: `Có từ không phù hợp cho bé: “${i.keyword}”. Hãy diễn đạt khác.` }));
