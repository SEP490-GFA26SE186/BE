/**
 * Hang so cua queue `ai` — KHONG co side effect.
 *
 * Tach rieng khoi ai.queue.js vi file do khoi tao Queue (va qua do mo ket noi
 * Redis) ngay luc import. Neu de hang so o day thi aiClient.js va test co the
 * doc ten job ma khong can Redis chay.
 */
export const AI_QUEUE_NAME = 'ai';
// Giong doc chay queue rieng, concurrency 1 (spec TTS §5.3) — xem narration.queue.js.
export const NARRATION_QUEUE_NAME = 'narration';

// Ten job = loai noi dung can sinh (khop enum `ai_request_type` trong DBML),
// va cung la key de worker chon endpoint tuong ung o ai/. Doi chuoi nay la
// doi contract — xem docs/contracts/ai-service.md.
export const AI_JOB = {
  STORY_TEXT: 'story_text',
  CHARACTER_PORTRAIT: 'character_portrait',
  SCENE_IMAGE: 'scene_image',
  NARRATION: 'narration',
  // Phan tich loi ke "Ke chuyen nha minh": goi DONG BO tu API (khong qua queue), khong tru credit.
  STORY_ANALYSIS: 'story_analysis',
  // Nho AI sua mot trang: goi DONG BO tu API; 5 luot mien phi / ngay roi mua goi luot (spec page-rewrite).
  PAGE_REWRITE: 'page_rewrite',
  // Khong phai loi goi AI: dong ai_requests ghi lan mua goi luot (credit hold + consume).
  PAGE_REWRITE_PACK: 'page_rewrite_pack',
};
