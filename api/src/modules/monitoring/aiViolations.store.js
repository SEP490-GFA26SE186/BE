// Ghi vi pham khi dung AI + tu khoa quyen dung AI khi du nguong (2026-12-07). Ham nhan `tx` de chay trong
// transaction cua noi goi (finalize luot AI bi chan, chan tu khoa truoc khi goi AI).
import {
  AI_VIOLATION_SETTING_KEYS,
  parseAiViolationSettings,
  violationStatus,
  windowStart,
} from './lib/aiViolations.js';

const DAY_MS = 86_400_000;

export const loadAiViolationSettings = async (db) =>
  parseAiViolationSettings(await db.platformSetting.findMany({ where: { key: { in: AI_VIOLATION_SETTING_KEYS } }, select: { key: true, value: true } }));

/**
 * Ghi mot vi pham roi danh gia nguong. Khoa dong users (FOR UPDATE) de nhieu request song song dem lan luot,
 * khong ai lot qua nguong. `aiRequestId` (source ai_blocked) unique -> goi lai khong ghi trung (tra null).
 * Du nguong va chua bi khoa -> dat ai_blocked_until, dem lai tu bay gio, ghi nhat ky `ai.auto_block`
 * (actor = chinh phu huynh: khong co nguoi bam).
 * @returns {Promise<null | { count, limit, remaining, windowHours, blockDays, blockedUntil: Date|null, autoBlocked: boolean }>}
 */
export async function recordAiViolation(tx, { userId, source, requestType, aiRequestId = null, keyword = null }, { now = new Date() } = {}) {
  const [user] = await tx.$queryRaw`
    SELECT ai_blocked_until AS "aiBlockedUntil", ai_violations_reset_at AS "resetAt"
    FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  if (!user) return null;

  const { count: inserted } = await tx.aiViolation.createMany({
    data: [{ userId, source, requestType, aiRequestId, keyword: keyword ? String(keyword).slice(0, 100) : null, createdAt: now }],
    skipDuplicates: true,
  });
  if (inserted === 0) return null;

  const settings = await loadAiViolationSettings(tx);
  const count = await tx.aiViolation.count({
    where: { userId, createdAt: { gt: windowStart(now, settings.windowHours, user.resetAt), lte: now } },
  });
  const status = violationStatus(count, settings.limit);
  const alreadyBlocked = user.aiBlockedUntil && user.aiBlockedUntil > now;
  let blockedUntil = alreadyBlocked ? user.aiBlockedUntil : null;
  let autoBlocked = false;

  if (status.reached && !alreadyBlocked) {
    blockedUntil = new Date(now.getTime() + settings.blockDays * DAY_MS);
    autoBlocked = true;
    await tx.user.update({ where: { id: userId }, data: { aiBlockedUntil: blockedUntil, aiViolationsResetAt: now } });
    await tx.adminAuditLog.create({
      data: {
        actorId: userId,
        action: 'ai.auto_block',
        targetType: 'user',
        targetId: userId,
        beforeState: { aiBlockedUntil: user.aiBlockedUntil },
        afterState: { aiBlockedUntil: blockedUntil, violations: count, limit: settings.limit, windowHours: settings.windowHours, lastSource: source, keyword },
      },
    });
  }

  return {
    count,
    limit: settings.limit,
    remaining: status.remaining,
    windowHours: settings.windowHours,
    blockDays: settings.blockDays,
    blockedUntil,
    autoBlocked,
  };
}

/** Trang thai hien tai (khong ghi gi) — de man trang thai sinh truyen bao so lan con lai. */
export async function currentAiViolationStatus(db, userId, { now = new Date() } = {}) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { aiBlockedUntil: true, aiViolationsResetAt: true } });
  if (!user) return null;
  const settings = await loadAiViolationSettings(db);
  const count = await db.aiViolation.count({
    where: { userId, createdAt: { gt: windowStart(now, settings.windowHours, user.aiViolationsResetAt), lte: now } },
  });
  const { remaining } = violationStatus(count, settings.limit);
  return {
    count,
    limit: settings.limit,
    remaining,
    windowHours: settings.windowHours,
    blockDays: settings.blockDays,
    blockedUntil: user.aiBlockedUntil && user.aiBlockedUntil > now ? user.aiBlockedUntil : null,
  };
}
