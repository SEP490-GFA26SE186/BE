-- Giong doc theo truyen (2026-12-08): ma giong (3 mien x nam/nu, xem stories/lib/voices.js).
-- NULL = giong mac dinh platform_settings tts.voice (truyen cu giu nguyen audio).
ALTER TABLE "stories" ADD COLUMN "voice" VARCHAR(30);

-- child_profiles.preferred_voice: chi con nhan 6 ma moi (giong goi y khi tao truyen cho be); gia tri cu khac -> NULL.
UPDATE "child_profiles" SET "preferred_voice" = NULL
WHERE "preferred_voice" IS NOT NULL
  AND "preferred_voice" NOT IN ('northern_female', 'northern_male', 'central_female', 'central_male', 'southern_female', 'southern_male');
