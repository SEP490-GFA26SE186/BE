// "Trang khac nhieu so voi ban AI" (spec page-rewrite §6). Ham thuan, chi de nhac, khong chan gi.
import { wordSimilarity } from './renameGuard.js';

export const DRIFT_THRESHOLD = 0.5;

/**
 * Trang dung ngay truoc mot diem dung ma chu hien tai giong < 50% so voi CA HAI moc: ban AI goc
 * (`aiOriginalText`) va chu AI de xuat gan nhat (`aiRewriteText`). Trang khong co ban AI goc
 * (truyen tu viet / trang them tay) hoac chua co chu -> false.
 */
export function pageDrift({ aiOriginalText, aiRewriteText, contentText }, beforeCheckpoint) {
  if (!beforeCheckpoint || !aiOriginalText || !contentText) return false;
  const best = Math.max(
    wordSimilarity(aiOriginalText, contentText),
    aiRewriteText ? wordSimilarity(aiRewriteText, contentText) : 0,
  );
  return best < DRIFT_THRESHOLD;
}
