// Trang thai cong khai cua truyen rieng (danh sach "Sang tac truyen"). Ham thuan, khong DB.
//
// Truyen rieng luon la cua gia dinh; "cong khai" = co ban sao (stories.kind = published, source_story_id)
// dang ban tren Cho truyen. Moi lan dang / phien ban moi la mot listing rieng.
//
// state:
//   public    — co listing `published` (dang ban)
//   suspended — khong co ban dang ban, co listing `suspended` (tam go de kiem duyet)
//   pending   — dang cho duyet (`submitted | in_review | changes_requested`)
//   private   — chua tung gui duyet, hoac chi con listing `rejected | archived`
// publishedAt: lan dau duoc duyet len Cho truyen (som nhat trong cac listing da co `published_at`); null = chua.

const PENDING = new Set(['submitted', 'in_review', 'changes_requested']);

/** listings: [{ status, publishedAt }] cua moi ban sao. */
export function publicationOf(listings = []) {
  const rows = listings.filter(Boolean);
  const has = (pred) => rows.some(pred);
  const state = has((l) => l.status === 'published')
    ? 'public'
    : has((l) => l.status === 'suspended')
      ? 'suspended'
      : has((l) => PENDING.has(l.status))
        ? 'pending'
        : 'private';
  const dates = rows.map((l) => l.publishedAt).filter(Boolean).map((d) => new Date(d));
  const publishedAt = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
  return { state, publishedAt };
}

/** Include Prisma: listing cua moi ban sao chua xoa. */
export const PUBLICATION_INCLUDE = {
  copies: {
    where: { kind: 'published', deletedAt: null },
    select: { listing: { select: { status: true, publishedAt: true } } },
  },
};
