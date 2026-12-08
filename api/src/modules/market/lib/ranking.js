// Xep hang "Ban chay" tren Cho truyen. Ham thuan, khong DB.
//
// Thu tu (2026-12-08):
//   1. luot mua = mua tra tien + nhan mien phi (dung so the truyen hien thi `purchaseCount`)
//   2. diem danh gia trung binh (chua co danh gia xep sau)
//   3. so luot danh gia
//   4. moi duyet hon
// Truoc day chi xep theo purchase_count (chi luot tra tien) va khong xet danh gia.

const num = (v) => (v == null ? null : Number(v));
const time = (d) => (d ? new Date(d).getTime() : 0);

export const salesOf = (l) => (l.purchaseCount ?? 0) + (l.freeClaimCount ?? 0);

/** Comparator cho Array.sort: listing { purchaseCount, freeClaimCount, ratingAvg, ratingCount, publishedAt }. */
export function compareBestSelling(a, b) {
  const sales = salesOf(b) - salesOf(a);
  if (sales) return sales;
  const ra = num(a.ratingAvg);
  const rb = num(b.ratingAvg);
  if (ra !== rb) {
    if (ra == null) return 1;
    if (rb == null) return -1;
    return rb - ra;
  }
  const count = (b.ratingCount ?? 0) - (a.ratingCount ?? 0);
  if (count) return count;
  return time(b.publishedAt) - time(a.publishedAt);
}

/** Cot can de xep hang (select Prisma). */
export const RANKING_SELECT = { id: true, purchaseCount: true, freeClaimCount: true, ratingAvg: true, ratingCount: true, publishedAt: true };
