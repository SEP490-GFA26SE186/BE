// Doc quyen tai khoan (hang Mien phi / Gia dinh + gioi han). `db`: prisma hoac transaction client.
import { LIMIT_KEYS, accessFor, parseLimits } from './lib/access.js';

export async function loadLimits(db) {
  const rows = await db.platformSetting.findMany({ where: { key: { in: Object.values(LIMIT_KEYS) } }, select: { key: true, value: true } });
  return parseLimits(rows);
}

/** { tier, familyUnlockedAt, maxChildren, maxCharacters, canSell } cua `userId`. */
export async function loadAccess(db, userId) {
  const [user, limits] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { familyUnlockedAt: true } }),
    loadLimits(db),
  ]);
  return accessFor(user?.familyUnlockedAt ?? null, limits);
}
