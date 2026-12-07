-- Vi pham khi dung AI (2026-12-07): moi lan noi dung phu huynh bi chan (BE chan tu khoa / AI chan) ghi mot
-- dong; du nguong trong cua so thoi gian -> tu dat users.ai_blocked_until. Chi ghi them.

-- CreateEnum
CREATE TYPE "ai_violation_source" AS ENUM ('keyword', 'ai_blocked');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "ai_violations_reset_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "ai_violations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "source" "ai_violation_source" NOT NULL,
    "request_type" "ai_request_type" NOT NULL,
    "ai_request_id" UUID,
    "keyword" VARCHAR(100),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_violations_pkey" PRIMARY KEY ("id"),
    -- Viet tay: vi pham tu khoa phai ghi tu da khop
    CONSTRAINT "ai_violations_keyword_check" CHECK ("source" <> 'keyword' OR "keyword" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_violations_ai_request_id_key" ON "ai_violations"("ai_request_id");

-- CreateIndex
CREATE INDEX "ai_violations_user_id_created_at_idx" ON "ai_violations"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "ai_violations" ADD CONSTRAINT "ai_violations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_violations" ADD CONSTRAINT "ai_violations_ai_request_id_fkey" FOREIGN KEY ("ai_request_id") REFERENCES "ai_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
