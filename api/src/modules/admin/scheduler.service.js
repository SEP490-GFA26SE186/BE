// Admin chay tay mot luot cron (cung 3 ham voi src/worker.js) — demo / van hanh.
// Tua thoi gian (advanceDays > 0, chi khi SCHEDULER_TIME_TRAVEL=true): chay nhu the gio la now + N ngay
// cho don qua han + mo khoa doanh thu. Khong sua ngay thang trong DB; ledger ghi gio that.
import { prisma, env } from '../../config/index.js';
import ApiError from '../../utils/ApiError.js';
import { runBillingCycle } from '../billing/billing.store.js';
import { releaseDueEarnings } from '../wallets/earningLedger.js';
import { scheduleRandomAudits } from '../monitoring/monitoring.service.js';

const DAY_MS = 86_400_000;
export const MAX_ADVANCE_DAYS = 30;

export function schedulerInfo() {
  return { timeTravelEnabled: env.schedulerTimeTravel, maxAdvanceDays: MAX_ADVANCE_DAYS };
}

export async function runSchedulerNow(admin, { forceAudit = false, advanceDays = 0 } = {}, { now = new Date() } = {}) {
  if (advanceDays > 0 && !env.schedulerTimeTravel) {
    throw ApiError.forbidden('Máy chủ chưa bật tua thời gian (SCHEDULER_TIME_TRAVEL).');
  }
  const simulatedNow = new Date(now.getTime() + advanceDays * DAY_MS);
  const { ordersExpired } = await runBillingCycle(prisma, simulatedNow);
  const earningsReleased = await releaseDueEarnings(prisma, simulatedNow);
  // Kiem tra ngau nhien dung gio that: luot kiem tra ghi createdAt = now, gio tuong lai se lam lech lich tuan
  // cua cron that. Muon bo lich tuan thi dung forceAudit.
  const { created: auditsCreated } = await scheduleRandomAudits(prisma, { now, force: forceAudit });
  const result = { ranAt: now, simulatedNow, advanceDays, ordersExpired, earningsReleased, auditsCreated, auditForced: forceAudit };
  await prisma.adminAuditLog.create({ data: { actorId: admin.id, action: 'scheduler.run', targetType: 'scheduler', afterState: result } });
  return result;
}

export default { schedulerInfo, runSchedulerNow };
