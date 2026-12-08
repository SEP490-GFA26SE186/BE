// Dang ban + kiem duyet (rev8). Ham thuan, khong DB.
//
// Ban dang ban (stories.kind = published) la BAN SAO cua truyen rieng:
// - Nhan vat: token {NVn} giu nguyen; character_id thay bang alias_name = ten nguoi ban dat, bo trong thi giu ten
//   nhan vat goc (2026-12-08: bo bat buoc doi ten, xem resolveAliases) — DBML story_characters:
//   (character_id IS NOT NULL) <> (alias_name IS NOT NULL).
// - Bo `situation`, `moment_summary`, `seed_event` (chuyen that cua gia dinh); giong doc sinh lai theo ten moi.
//
// Specialist chi duyet `approved` khi da xem 100% trang (DBML moderation_reviews). Checklist su pham chi
// hien tren web de Specialist tu soat, khong gui len / khong luu.
//
// Gia ban do nguoi ban tu dat (listings.price_vnd): 0 = mien phi (di qua don 0d) hoac 5.000-500.000, boi 1.000.

export const CLAIM_MINUTES = 30;

export const PRICE_MIN_VND = 5000;
export const PRICE_MAX_VND = 500000;
export const PRICE_STEP_VND = 1000;
export const PRICE_RULE_MESSAGE = 'Giá bán là 0đ (miễn phí) hoặc từ 5.000đ đến 500.000đ, làm tròn đến 1.000đ.';

/** Gia ban hop le: so nguyen, 0 (mien phi) hoac PRICE_MIN..PRICE_MAX va chia het cho PRICE_STEP. */
export const validPriceVnd = (v) =>
  Number.isInteger(v) && (v === 0 || (v >= PRICE_MIN_VND && v <= PRICE_MAX_VND && v % PRICE_STEP_VND === 0));

const ALIAS_MAX = 100;
const nfc = (s) => String(s ?? '').normalize('NFC').trim();

/**
 * Ten nhan vat trong ban dang ban (2026-12-08, nguoi dung chot): nguoi ban DOI TEN tuy chon. Bo trong -> giu
 * ten nhan vat cua truyen goc (he thong khong biet ten nhap vao la ten that hay biet danh nen khong chan).
 * @param {{ token: string, name: string|null }[]} storyCharacters name = ten nhan vat cua truyen goc
 * @param {{ token: string, aliasName?: string }[]} aliases
 * @returns {{ names: Map<string, string>, errors: { path: string, message: string }[] }} ten cuoi cung theo token
 */
export function resolveAliases(storyCharacters, aliases) {
  const byToken = new Map((aliases ?? []).map((a) => [a.token, nfc(a.aliasName)]));
  const names = new Map();
  const seen = new Set();
  const errors = [];
  for (const { token, name } of storyCharacters) {
    const path = `aliases.${token}`;
    const final = byToken.get(token) || nfc(name);
    if (!final) errors.push({ path, message: `Đặt tên cho nhân vật ${token}.` });
    else if (final.length > ALIAS_MAX) errors.push({ path, message: `Tên tối đa ${ALIAS_MAX} ký tự.` });
    else if (seen.has(final.toLocaleLowerCase('vi'))) errors.push({ path, message: 'Mỗi nhân vật một tên khác nhau.' });
    if (final) seen.add(final.toLocaleLowerCase('vi'));
    names.set(token, final);
  }
  for (const token of byToken.keys()) {
    if (!storyCharacters.some((c) => c.token === token)) errors.push({ path: `aliases.${token}`, message: 'Truyện không có nhân vật này.' });
  }
  return { names, errors };
}

/**
 * Tien do duyet: da xem bao nhieu trang.
 * @param {string[]} pageIds   trang cua ban dang ban
 * @param {string[]} viewedIds trang Specialist da xem
 */
export function reviewProgress(pageIds, viewedIds) {
  const viewed = new Set(viewedIds);
  const pagesViewed = pageIds.filter((id) => viewed.has(id)).length;
  return { pagesTotal: pageIds.length, pagesViewed, canApprove: pagesViewed === pageIds.length };
}

/** Claim con hieu luc cua nguoi khac? */
export const claimedByOther = (review, moderatorId, now = new Date()) =>
  Boolean(review.moderatorId && review.moderatorId !== moderatorId && review.claimExpiresAt && review.claimExpiresAt > now);
