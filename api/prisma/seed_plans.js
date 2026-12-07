// =============================================================================
// Seed: goi (plans). 2026-12-07: bo goi thang / nam, chi ban goi credit mua mot lan (credit khong het han).
// FREE: khong ban, `credits` = qua dang ky (tang mot lan). Mua goi co phi lan dau -> mo quyen Gia dinh vinh vien.
// 1 truyen AI = 1-3 credit theo do dai (ai_cost.story_text.<length>).
// upsert theo code voi update: {} — chay lai KHONG ghi de gia Admin da chinh.
// =============================================================================

export const plansData = [
  { code: 'FREE', name: 'Gói Miễn phí', priceVnd: 0n, credits: 3 },
  { code: 'CREDIT_20', name: 'Gói 20 credit', priceVnd: 49000n, credits: 20 },
  { code: 'CREDIT_60', name: 'Gói 60 credit', priceVnd: 119000n, credits: 60 },
];

export async function seedPlans(prisma) {
  console.log('🌱 Seeding plans...');
  for (const plan of plansData) {
    await prisma.plan.upsert({ where: { code: plan.code }, update: {}, create: { ...plan, isActive: true } });
  }
  console.log(`✅ plans done (${plansData.length} gói).`);
}
