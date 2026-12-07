// GET /subscriptions/me (2026-12-07: goi credit). Ham thuan, khong DB.
// Hang tai khoan + gioi han (lib/access.js), so du credit, muc dang dung. Khong con tang credit hang thang.

/**
 * `access`: ket qua accessFor. `creditBalance`: so du vi (BigInt | number | null).
 * `usage`: { childrenCount, charactersCount }.
 */
export function formatMySubscription({ access, creditBalance, usage }) {
  return {
    tier: access.tier,
    familyUnlockedAt: access.familyUnlockedAt,
    creditBalance: Number(creditBalance ?? 0),
    limits: { maxChildren: access.maxChildren, maxCharacters: access.maxCharacters, canSell: access.canSell },
    usage,
  };
}
