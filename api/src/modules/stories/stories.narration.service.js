// Giong doc ke truyen phia Node (spec TTS §5.2-5.4): dua doan di doc khi hoan tat / thu lai.
import { StatusCodes } from 'http-status-codes';
import { prisma } from '../../config/index.js';
import ApiError from '../../utils/ApiError.js';
import { withTimeout } from './lib/generationStatus.js';
import { lockForWrite } from './stories.access.js';
import { TX_OPTIONS, getDetail } from './stories.service.js';
import { failClip, hasPendingNarration, loadVoice, loadVoiceConfig, queueNarration } from './stories.narration.store.js';
import { VOICE_OPTIONS, resolveVoice, voiceSampleKey } from './lib/voices.js';
import { assetUrl } from '../../clients/assetUrl.js';
import { ENQUEUE_TIMEOUT_MS } from './stories.generation.service.js';

/** Mac dinh: import dong — import narration.queue.js mo ket noi Redis ngay, test tiem stub thay the. */
const defaultEnqueue = async (jobs) => {
  const { enqueueNarration } = await import('../../queues/narration.queue.js');
  return enqueueNarration(jobs);
};

/**
 * Trong transaction da khoa ghi: tao / dat lai clip cho doan thieu, lech hoac loi.
 * Truyen tat giong doc -> khong lam gi. Tra job de day SAU commit (job doc lai DB).
 */
export async function prepareNarration(tx, storyId) {
  const { useTts, voice } = await tx.story.findUniqueOrThrow({ where: { id: storyId }, select: { useTts: true, voice: true } });
  if (!useTts) return [];
  return queueNarration(tx, storyId, await loadVoice(tx, voice));
}

/**
 * Day job vao queue `narration`. Redis loi / treo -> danh dau cac clip do failed (ENQUEUE_FAILED)
 * de phu huynh bam thu lai; KHONG lam hong thao tac hoan tat (khong co credit nao can hoan).
 * @returns {Promise<boolean>} false = khong day duoc
 */
export async function dispatchNarration(jobs, { enqueue = defaultEnqueue, enqueueTimeoutMs = ENQUEUE_TIMEOUT_MS } = {}) {
  if (!jobs.length) return true;
  try {
    await withTimeout(enqueue(jobs), enqueueTimeoutMs, `Không đẩy được job giọng đọc sau ${enqueueTimeoutMs}ms`);
    return true;
  } catch (error) {
    console.error(`[narration] khong day duoc ${jobs.length} job:`, error);
    const message = 'Hệ thống giọng đọc đang tạm gián đoạn.';
    for (const job of jobs) await failClip(prisma, { ...job, code: 'ENQUEUE_FAILED', message });
    return false;
  }
}

/** POST /stories/:id/narration/retry — chi dua lai doan loi / thieu / lech (§5.4). */
export async function retryNarration(user, storyId, options) {
  const jobs = await prisma.$transaction(async (tx) => {
    // Doc lai doan loi khong doi noi dung -> ban dang ban (nguoi ban bam o trang Ban truyen) van duoc
    const story = await lockForWrite(tx, user, storyId, { allowListed: true });
    if (!story.reviewedAt) {
      throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Hãy bấm hoàn tất truyện trước khi tạo giọng đọc.');
    }
    if (!story.useTts) {
      throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Truyện này đang tắt giọng đọc.');
    }
    return prepareNarration(tx, storyId);
  }, TX_OPTIONS);
  const dispatched = await dispatchNarration(jobs, options);
  if (!dispatched) {
    throw new ApiError(StatusCodes.SERVICE_UNAVAILABLE, 'Hệ thống giọng đọc đang tạm gián đoạn. Vui lòng thử lại sau ít phút.');
  }
  return getDetail(prisma, storyId);
}

/**
 * PUT /stories/:id/voice { voice } — chon giong doc cua truyen rieng (ma trong lib/voices.js, null = mac dinh).
 * Truyen da hoan tat + bat giong doc -> doc lai cac doan lech giong ngay (khong tinh credit); trong luc do
 * truyen tam "chua san sang". Dang con doan cho / dang doc -> 409 (khong chong job len hang doi chung).
 * Ban dang ban khong doi o day: tao phien ban moi.
 */
export async function setVoice(user, storyId, voice, options) {
  const jobs = await prisma.$transaction(async (tx) => {
    const story = await lockForWrite(tx, user, storyId);
    if (story.kind !== 'private') throw ApiError.notFound('Không tìm thấy truyện.');
    if ((story.voice ?? null) === voice) return [];
    if (await hasPendingNarration(tx, storyId)) {
      throw ApiError.conflict('Giọng đọc đang được tạo, vui lòng đợi xong rồi đổi giọng.');
    }
    await tx.story.update({ where: { id: storyId }, data: { voice } });
    return story.reviewedAt ? prepareNarration(tx, storyId) : [];
  }, TX_OPTIONS);
  // Redis loi -> clip failed (ENQUEUE_FAILED), giong moi da luu; phu huynh bam "thu lai giong doc".
  await dispatchNarration(jobs, options);
  return getDetail(prisma, storyId);
}

/**
 * GET /stories/voices — 6 giong cho phu huynh chon, kem doan nghe thu (ui_audio_assets
 * `voice_sample.<ma>`, sinh bang scripts/seed-voice-samples.js; chua sinh -> sampleUrl null).
 * `isDefault`: giong ma truyen khong chon giong (voice null) dang doc.
 */
export async function listVoices() {
  const [config, samples] = await Promise.all([
    loadVoiceConfig(prisma),
    prisma.uiAudioAsset.findMany({
      where: { key: { in: VOICE_OPTIONS.map((v) => voiceSampleKey(v.code)) }, lang: 'vi' },
      select: { key: true, audioKey: true },
    }),
  ]);
  const sampleOf = new Map(samples.map((s) => [s.key, s.audioKey]));
  const fallback = resolveVoice(null, config);
  return VOICE_OPTIONS.map((v) => ({
    ...v,
    isDefault: config.presets[v.code] === fallback,
    sampleUrl: assetUrl(sampleOf.get(voiceSampleKey(v.code)) ?? null),
  }));
}

export default { retryNarration, setVoice, listVoices };
