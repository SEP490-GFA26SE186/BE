// So sanh noi dung hai phien ban truyen (2026-12-23): ban moi so voi ban ngay truoc. Ham thuan, khong DB.
// Trang ghep theo day con chung dai nhat (LCS) tren chu trang: trang trung chu = giu nguyen; giua hai moc trung,
// trang con lai ghep cap theo thu tu = da sua; thua ben moi = trang moi; thua ben cu = trang bi bo.

const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Chu ky diem dung sau mot trang (cau hoi + lua chon) de biet diem dung co doi khong. */
const checkpointSig = (cp) =>
  cp ? [cp.type, norm(cp.question), norm(cp.hint), ...(cp.options ?? []).map((o) => `${o.optionOrder}:${norm(o.text)}:${o.isCorrect ? 1 : 0}`)].join('|') : '';

function lcsPairs(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i += 1;
    else j += 1;
  }
  return pairs;
}

/**
 * @param {{pages: {id, pageOrder, contentText}[], checkpoints?: {afterPageId, type, question, hint, options}[]}} prev
 * @param {{pages: {id, pageOrder, contentText}[], checkpoints?: ...}} next
 * @returns {{ pages: {status: 'unchanged'|'edited'|'added'|'removed', pageId, pageOrder, previousPageId, previousPageOrder,
 *   previousText, checkpointChanged}[], summary: {edited, added, removed, unchanged, changed: boolean} }}
 *   pages theo thu tu ban moi; trang bi bo chen vao dung cho cua no.
 */
export function diffVersions(prev, next) {
  const order = (xs) => [...xs].sort((x, y) => x.pageOrder - y.pageOrder);
  const a = order(prev.pages);
  const b = order(next.pages);
  const cpA = new Map((prev.checkpoints ?? []).map((c) => [c.afterPageId, checkpointSig(c)]));
  const cpB = new Map((next.checkpoints ?? []).map((c) => [c.afterPageId, checkpointSig(c)]));
  const pairs = lcsPairs(a.map((p) => norm(p.contentText)), b.map((p) => norm(p.contentText)));

  const out = [];
  const emit = (status, oldP, newP) =>
    out.push({
      status,
      pageId: newP?.id ?? null,
      pageOrder: newP?.pageOrder ?? null,
      previousPageId: oldP?.id ?? null,
      previousPageOrder: oldP?.pageOrder ?? null,
      previousText: oldP?.contentText ?? null,
      checkpointChanged: Boolean(oldP && newP) && (cpA.get(oldP.id) ?? '') !== (cpB.get(newP.id) ?? ''),
    });
  // Giua hai moc trung: ghep cap = da sua, thua = them / bo.
  const flushGap = (ai, aEnd, bi, bEnd) => {
    while (ai < aEnd && bi < bEnd) emit('edited', a[ai++], b[bi++]);
    while (ai < aEnd) emit('removed', a[ai++], null);
    while (bi < bEnd) emit('added', null, b[bi++]);
  };
  let ai = 0;
  let bi = 0;
  for (const [i, j] of pairs) {
    flushGap(ai, i, bi, j);
    emit('unchanged', a[i], b[j]);
    ai = i + 1;
    bi = j + 1;
  }
  flushGap(ai, a.length, bi, b.length);
  // Trang giu nguyen chu nhung diem dung sau no doi -> tinh la da sua.
  for (const p of out) if (p.status === 'unchanged' && p.checkpointChanged) p.status = 'edited';

  const count = (s) => out.filter((p) => p.status === s).length;
  const summary = { edited: count('edited'), added: count('added'), removed: count('removed'), unchanged: count('unchanged') };
  summary.changed = summary.edited + summary.added + summary.removed > 0;
  return { pages: out, summary };
}
