/**
 * Bo sung qua dang ky (FREE.credits, tang mot lan) cho phu huynh chua tung duoc cap credit nao (vd tao
 * tai khoan bang tay / loi luc dang ky). Mac dinh chi in ra (dry run), them --apply moi ghi DB.
 *
 *   node scripts/backfill-free-subscriptions.js           # xem ai se duoc bo sung
 *   node scripts/backfill-free-subscriptions.js --apply   # ghi that
 *
 * Trong Docker:
 *   docker compose exec api node scripts/backfill-free-subscriptions.js --apply
 *
 * Chay lai nhieu lan van an toan: grantWelcomeCredit bo qua tai khoan da co credit_grant, key welcome:<userId>
 * idempotent. (Ten file giu tu thoi goi Mien phi hang thang, truoc 2026-12-07.)
 */
import prisma from '../src/config/prisma.js';
import { FREE_PLAN_CODE } from '../src/modules/billing/lib/billing.js';
import { grantWelcomeCredit } from '../src/modules/billing/billing.store.js';

const apply = process.argv.includes('--apply');

const freePlan = await prisma.plan.findUnique({ where: { code: FREE_PLAN_CODE } });
if (!freePlan) {
  console.error(`Khong co goi ${FREE_PLAN_CODE} (chay lai seed). Dung lai.`);
  process.exit(1);
}

const parents = await prisma.user.findMany({
  where: { role: 'parent', deletedAt: null, walletLedgerEntries: { none: { walletType: 'credit', entryType: 'credit_grant' } } },
  select: { id: true, username: true, email: true },
  orderBy: { createdAt: 'asc' },
});

console.log(`Qua dang ky: ${freePlan.credits} credit`);
console.log(`Phu huynh chua tung duoc cap credit: ${parents.length}`);

let done = 0;
let failed = 0;
for (const parent of parents) {
  if (!apply) {
    console.log(`  [dry-run] ${parent.username} <${parent.email}>`);
    continue;
  }
  try {
    await prisma.$transaction((tx) => grantWelcomeCredit(tx, parent.id), { timeout: 20000 });
    done += 1;
    console.log(`  ok   ${parent.username}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL ${parent.username}: ${err.message}`);
  }
}

console.log(apply ? `Xong: ${done} thanh cong, ${failed} loi` : 'Dry run, chua ghi gi. Them --apply de ghi that.');

await prisma.$disconnect();
process.exit(failed > 0 ? 1 : 0);
