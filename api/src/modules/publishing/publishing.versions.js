// Chuoi phien ban dang ban (2026-12-23): v1 <- v2 <- v3 ... qua listings.previous_listing_id, moi phien ban la
// mot san pham rieng ban song song. Ham nhan `db` (prisma / tx), khong import service de tranh vong import.
import { diffVersions } from './lib/versionDiff.js';

/** So phien ban (1 = ban goc) theo chuoi previous_listing_id. `byId`: Map listing da nap san (tranh truy van lai). */
export async function versionNoOf(db, listing, byId = new Map()) {
  let n = 1;
  let prevId = listing.previousListingId;
  for (let i = 0; prevId && i < 50; i += 1) {
    n += 1;
    const prev = byId.get(prevId) ?? (await db.listing.findUnique({ where: { id: prevId }, select: { id: true, previousListingId: true } }));
    prevId = prev?.previousListingId ?? null;
  }
  return n;
}

/** Them `versionNo` vao tung listing (cac listing cung danh sach dung lam byId). */
export async function withVersionNo(db, rows) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return Promise.all(rows.map(async (r) => ({ ...r, versionNo: await versionNoOf(db, r, byId) })));
}

const DIFF_SELECT = {
  pages: { select: { id: true, pageOrder: true, contentText: true } },
  checkpoints: { select: { afterPageId: true, type: true, question: true, hint: true, options: { select: { optionOrder: true, text: true, isCorrect: true } } } },
};

/** So sanh noi dung hai truyen (id) -> diffVersions (ban truoc -> ban moi). */
export async function diffStories(db, prevStoryId, nextStoryId) {
  const [a, b] = await Promise.all([
    db.story.findUniqueOrThrow({ where: { id: prevStoryId }, select: DIFF_SELECT }),
    db.story.findUniqueOrThrow({ where: { id: nextStoryId }, select: DIFF_SELECT }),
  ]);
  return diffVersions(a, b);
}
