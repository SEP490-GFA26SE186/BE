-- Nho AI sua mot trang (spec page-rewrite, 2026-12-13).
ALTER TYPE "ai_request_type" ADD VALUE IF NOT EXISTS 'page_rewrite';
ALTER TYPE "ai_request_type" ADD VALUE IF NOT EXISTS 'page_rewrite_pack';

-- Chu AI de xuat gan nhat cho trang (dang token): moc thu hai khi tinh "trang lech nhieu so voi ban AI".
ALTER TABLE "story_pages" ADD COLUMN "ai_rewrite_text" TEXT;
