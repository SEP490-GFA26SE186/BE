-- Goi theo thang / nam -> goi credit mua mot lan (nguoi dung chot 2026-12-07).
-- - plans: `credits` = so credit cong vao vi khi mua (goi FREE: so credit tang moi thang).
-- - Quyen Gia dinh (3 be, 20 nhan vat, dang ban) mo vinh vien khi mua goi co phi lan dau: users.family_unlocked_at.
-- - Credit khong het han; ky Mien phi hang thang van chay (subscriptions), cong don.

-- 1. Cot moi
ALTER TABLE "users" ADD COLUMN "family_unlocked_at" TIMESTAMPTZ;

-- 2. Mo quyen Gia dinh cho ai da tung dung goi co quyen ban (truoc khi bo cot can_sell):
--    don goi da tra (con hieu luc) hoac dong subscriptions cua goi do (seed / demo tao thang).
UPDATE "users" u
SET "family_unlocked_at" = x.first_at
FROM (
  SELECT o."buyer_id" AS user_id, min(o."paid_at") AS first_at
  FROM "orders" o
  JOIN "order_items" i ON i."order_id" = o."id"
  JOIN "plans" p ON p."id" = i."plan_id"
  WHERE o."status" = 'paid' AND i."item_type" = 'plan' AND i."status" = 'active' AND p."can_sell"
  GROUP BY o."buyer_id"
  UNION ALL
  SELECT s."parent_id", min(s."period_start")
  FROM "subscriptions" s
  JOIN "plans" p ON p."id" = s."plan_id"
  WHERE p."can_sell" AND s."status" <> 'cancelled'
  GROUP BY s."parent_id"
) x
WHERE u."id" = x.user_id
  AND (u."family_unlocked_at" IS NULL OR u."family_unlocked_at" > x.first_at);

-- 3. Ky goi tra phi dang chay -> chuyen sang goi FREE (giu lich cap credit; credit da co giu nguyen).
UPDATE "subscriptions"
SET "plan_id" = (SELECT "id" FROM "plans" WHERE "code" = 'FREE')
WHERE "status" = 'active'
  AND "plan_id" <> (SELECT "id" FROM "plans" WHERE "code" = 'FREE');

-- 4. Bang plans
ALTER TABLE "plans" RENAME COLUMN "credits_per_month" TO "credits";
ALTER TABLE "plans" DROP COLUMN "duration_months";
ALTER TABLE "plans" DROP COLUMN "max_children";
ALTER TABLE "plans" DROP COLUMN "max_characters";
ALTER TABLE "plans" DROP COLUMN "can_sell";
ALTER TABLE "plans" ADD CONSTRAINT "plans_credits_check" CHECK ("credits" >= 0);

-- 5. Goi cu ngung ban (giu dong: order_items / subscriptions cu tro toi); them hai goi credit.
UPDATE "plans" SET "is_active" = false WHERE "code" IN ('FAMILY_MONTH', 'FAMILY_YEAR');
INSERT INTO "plans" ("id", "code", "name", "price_vnd", "credits", "is_active") VALUES
  (gen_random_uuid(), 'CREDIT_20', 'Gói 20 credit', 49000, 20, true),
  (gen_random_uuid(), 'CREDIT_60', 'Gói 60 credit', 119000, 60, true)
ON CONFLICT ("code") DO NOTHING;
