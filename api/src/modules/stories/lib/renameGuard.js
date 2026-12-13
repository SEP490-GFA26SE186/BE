// Chan doi ten nhan vat khi phu huynh sua chu truyen AI (2026-12-13). Ham thuan, khong DB.
// Chu da luu dang token {NVn}; AI khong dat ten rieng (prompt story.v3), nen cho nao token bi
// thay bang mot ten rieng moi / token khac la phu huynh doi ten / doi vai nhan vat.
// Cho phep: thay token bang xung ho ("be", "con"), xoa ca cau, them nguoi moi ma khong thay ai,
// dao cho hai nhan vat (so lan xuat hien moi token tren trang khong doi).

const TOKEN_RE = /\{NV\d+\}/g;

// Tu xung ho / tu chi nguoi: thay token bang cac tu nay la hop le ("be chay", "ca nha vui").
// Cung dung de bo qua chu viet hoa giua cau ("Me", "Co").
const COMMON_WORDS = new Set(
  [
    'mẹ', 'má', 'me', 'mạ', 'ba', 'bố', 'cha', 'tía', 'ông', 'bà', 'cô', 'chú', 'bác', 'dì', 'cậu',
    'mợ', 'thím', 'dượng', 'anh', 'chị', 'em', 'bé', 'con', 'cháu', 'bạn', 'thầy', 'nó', 'họ',
    'mình', 'tớ', 'tôi', 'ta', 'ai', 'người', 'ấy', 'thằng', 'cu', 'nhóc', 'cái', 'chàng', 'nàng',
    'nhà', 'cả', 'mọi', 'các', 'những', 'chúng', 'tụi', 'bọn', 'lũ', 'mấy', 'hai', 'ba', 'đứa', 'gia',
    'đình', 'lớp', 'đó', 'này', 'kia', 'ai', 'chẳng', 'không', 'cũng', 'đều',
  ].map((w) => w.normalize('NFC')),
);

const words = (text) => (text == null ? [] : String(text).normalize('NFC').split(/\s+/).filter(Boolean));
// Bo dau cau hai dau, giu ngoac nhon cua token.
const core = (w) => w.replace(/^[^\p{L}\p{N}{]+|[^\p{L}\p{N}}]+$/gu, '');
const tokensIn = (w) => w.match(TOKEN_RE) ?? [];
const isCapitalized = (w) => {
  const c = core(w);
  return c.length > 0 && /^\p{Lu}/u.test(c);
};
const endsSentence = (w) => /[.!?…:;"“”'»\-–—]$/u.test(w);

const countTokens = (ws) => {
  const m = new Map();
  for (const w of ws) for (const t of tokensIn(w)) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
};

/** Diff theo tu (LCS); tra ve cac khuc thay doi { del: [tu], insStart, insEnd } (chi so tren mang moi). */
function diffHunks(a, b) {
  const A = a.map(core);
  const B = b.map(core);
  const n = A.length;
  const m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const hunks = [];
  let cur = null;
  const flush = () => {
    if (cur) hunks.push(cur);
    cur = null;
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush();
      i++;
      j++;
    } else {
      cur ??= { del: [], insStart: j, insEnd: j };
      if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
        j++;
        cur.insEnd = j;
      } else {
        cur.del.push(a[i]);
        i++;
      }
    }
  }
  flush();
  return hunks;
}

/**
 * Tim cho doi ten nhan vat giua chu cu va chu moi cua mot trang (ca hai da token hoa).
 * Tra ve [{ token, replacement }] (replacement: ten moi hoac token nhan vat khac), rong = hop le.
 */
export function findRenamedCharacters(oldText, newText) {
  const a = words(oldText);
  const b = words(newText);
  if (!a.length || !b.length) return [];

  const before = countTokens(a);
  const after = countTokens(b);
  // Chi xet token bi giam so lan tren ca trang (dao cho -> khong giam -> khong tinh).
  const dropped = new Set([...before].filter(([t, c]) => (after.get(t) ?? 0) < c).map(([t]) => t));
  if (!dropped.size) return [];
  const gained = new Set([...after].filter(([t, c]) => (before.get(t) ?? 0) < c).map(([t]) => t));
  const oldCores = new Set(a.map(core));

  const found = new Map();
  for (const h of diffHunks(a, b)) {
    const removed = [...new Set(h.del.flatMap(tokensIn))].filter((t) => dropped.has(t));
    if (!removed.length) continue;
    const ins = b.slice(h.insStart, h.insEnd);
    if (!ins.length) continue;

    let replacement = null;
    const swapped = [...new Set(ins.flatMap(tokensIn))].find((t) => gained.has(t) && !removed.includes(t));
    // Thay dung cho token bang 1-2 chu thuong khong phai xung ho ("{NV1} chay" -> "ti chay") = doi ten.
    const delOnlyTokens = h.del.every((w) => core(w) === '' || /^\{NV\d+\}$/.test(core(w)));
    // Cho phep cum chi nguoi ("cau be", "hai dua"); con chu la ("cu ti") thi chu la la ten moi.
    const strange = ins.filter(
      (w) => core(w) && !tokensIn(w).length && !COMMON_WORDS.has(core(w).toLowerCase()) && !oldCores.has(core(w)),
    );
    const lowerRename = delOnlyTokens && ins.length <= 2 && !ins.some((w) => tokensIn(w).length) && strange.length > 0;
    if (swapped) replacement = swapped;
    else if (lowerRename) replacement = strange.map(core).join(' ');
    else {
      // Khuc thay ngan toan chu viet hoa ("Tí", "Minh Anh") = thay ten, ke ca o dau cau.
      const shortCapitalRun = ins.length <= 3 && ins.every(isCapitalized);
      const k = ins.findIndex((w, idx) => {
        const c = core(w);
        if (!isCapitalized(w) || tokensIn(w).length || oldCores.has(c)) return false;
        if (COMMON_WORDS.has(c.toLowerCase())) return false;
        const j = h.insStart + idx;
        const sentenceStart = j === 0 || endsSentence(b[j - 1]);
        return !sentenceStart || shortCapitalRun;
      });
      if (k >= 0) {
        // Lay tron cum chu viet hoa lien sau ("Minh Anh"), dung o dau cau / token.
        let end = k + 1;
        while (end < ins.length && isCapitalized(ins[end]) && !tokensIn(ins[end]).length && !endsSentence(ins[end - 1])) end++;
        replacement = ins.slice(k, end).map(core).join(' ');
      }
    }
    if (replacement) for (const t of removed) if (!found.has(t)) found.set(t, replacement);
  }
  return [...found].map(([token, replacement]) => ({ token, replacement }));
}

/** Do dai LCS theo tu (so tu chung giu thu tu), so sanh dang `core`. */
function lcsLength(a, b) {
  const A = a.map(core);
  const B = b.map(core);
  let prev = new Uint16Array(B.length + 1);
  for (let i = 1; i <= A.length; i++) {
    const cur = new Uint16Array(B.length + 1);
    for (let j = 1; j <= B.length; j++) {
      cur[j] = A[i - 1] === B[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    prev = cur;
  }
  return prev[B.length];
}

/**
 * Do giong cua `text` so voi `base` theo tu: so tu cua base con giu (LCS) / so tu base, 0..1.
 * Base rong -> 1 (khong co gi de lech).
 */
export function wordSimilarity(base, text) {
  const a = words(base);
  if (!a.length) return 1;
  return lcsLength(a, words(text)) / a.length;
}

/** Token co xuat hien trong it nhat mot doan chu khong. */
export const tokenAppears = (texts, token) => texts.some((t) => t != null && String(t).includes(token));
