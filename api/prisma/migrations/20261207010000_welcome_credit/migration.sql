-- 2026-12-07: bo tang credit Mien phi hang thang. Goi FREE chi con la qua dang ky (tang mot lan,
-- ledger key welcome:<userId>, code billing.store.grantWelcomeCredit). Credit da cap giu nguyen.
-- Dong moi ky dang chay de khong con gi "dang hoat dong"; bang subscriptions chi con lich su.
UPDATE "subscriptions" SET "status" = 'expired' WHERE "status" = 'active';
