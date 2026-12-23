// Truy van dung chung quanh hoan tien.

/**
 * Ban published ma phu huynh da duoc hoan tien (quyen doc bi thu hoi va khong con quyen doc nao khac cho
 * cung truyen). Gom ca cac phien ban cu ma phu huynh khong con quyen doc: du lieu truoc 2026-12-23 (khi duyet
 * phien ban moi con chuyen entitlement sang ban moi) co luot doc cu tro toi published story cua phien ban cu.
 * Tu 2026-12-23 cac phien ban ban song song, mua rieng: ban cu con quyen doc thi khong tinh la da hoan.
 * Bao cao EQ bo cac luot doc tren nhung truyen nay; mua lai -> co quyen doc -> tinh lai.
 * Tra ve mang storyId (rong neu khong co).
 */
export async function refundedStoryIds(db, parentId) {
  const rows = await db.$queryRaw`
    WITH RECURSIVE refunded AS (
      SELECT DISTINCT e.listing_id
      FROM entitlements e
      WHERE e.parent_id = ${parentId}::uuid AND e.revoked_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM entitlements a
          WHERE a.parent_id = e.parent_id AND a.listing_id = e.listing_id AND a.revoked_at IS NULL
        )
    ), chain AS (
      SELECT l.id, l.previous_listing_id, l.published_story_id
      FROM listings l JOIN refunded r ON r.listing_id = l.id
      UNION
      SELECT p.id, p.previous_listing_id, p.published_story_id
      FROM listings p JOIN chain c ON p.id = c.previous_listing_id
      WHERE NOT EXISTS (
        SELECT 1 FROM entitlements a
        WHERE a.parent_id = ${parentId}::uuid AND a.listing_id = p.id AND a.revoked_at IS NULL
      )
    )
    SELECT published_story_id AS "storyId" FROM chain`;
  return rows.map((r) => r.storyId);
}
