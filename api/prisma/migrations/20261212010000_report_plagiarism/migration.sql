-- Loai bao cao moi (2026-12-12): dao truyen / sao chep truyen nguoi khac.
ALTER TYPE "report_category" ADD VALUE IF NOT EXISTS 'plagiarism' BEFORE 'technical_error';
