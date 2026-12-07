// Goi + thanh toan (DBML plans / subscriptions / orders). Ham thuan, khong DB.
//
// 2026-12-07: bo goi thang / nam.
// - Goi credit: tra truoc mot lan qua payOS, cong `credits` vao vi; credit KHONG het han (cong don).
//   Mua goi co phi lan dau -> mo vinh vien quyen Gia dinh (users.family_unlocked_at). Khong huy / hoan goi.
// - Goi Mien phi (FREE) khong ban: `credits` = qua dang ky, tang MOT lan khi tao tai khoan (welcome:<userId>).
//   Khong con ky / tang credit hang thang; bang subscriptions chi con lich su (2026-12-07).

export const FREE_PLAN_CODE = 'FREE';
/** Han thanh toan mot don payOS (phut). */
export const ORDER_TTL_MINUTES = 15;

/** orderCode payOS: so nguyen duong <= 2^53 - 1, khong trung (unique trong DB la chot cuoi). */
export function newOrderCode(now = Date.now(), rand = Math.random()) {
  return Number(`${String(now).slice(-10)}${String(Math.floor(rand * 900) + 100)}`);
}

/**
 * Noi dung chuyen khoan payOS: "SW" + 7 so cuoi orderCode = 9 ky tu — gioi han cua tai khoan ngan
 * hang KHONG lien ket qua payOS (docs payOS). Doi soat dua vao orderCode, khong dua vao noi dung.
 */
export const payosDescription = (orderCode) => `SW${String(orderCode).slice(-7)}`;

/** BigInt -> Number cho JSON (gia VND nho hon 2^53). */
export const vnd = (v) => (v == null ? null : Number(v));

/** `kind`: 'free' = qua dang ky (khong mua), 'pack' = goi credit mua mot lan. */
export const formatPlan = (p) => ({
  id: p.id,
  code: p.code,
  name: p.name,
  kind: p.code === FREE_PLAN_CODE ? 'free' : 'pack',
  priceVnd: vnd(p.priceVnd),
  credits: p.credits,
});

export const formatOrder = (o) => ({
  id: o.id,
  status: o.status,
  totalVnd: vnd(o.totalVnd),
  payosOrderCode: o.payosOrderCode == null ? null : Number(o.payosOrderCode),
  paidAt: o.paidAt,
  expiresAt: o.expiresAt,
  createdAt: o.createdAt,
  items: (o.items ?? []).map((i) => ({
    itemType: i.itemType,
    planId: i.planId,
    listingId: i.listingId,
    unitPriceVnd: vnd(i.unitPriceVnd),
    plan: i.plan ? formatPlan(i.plan) : undefined,
    listing: i.listing ? { id: i.listing.id, title: i.listing.title } : undefined,
  })),
});
