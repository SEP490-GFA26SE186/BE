// Doc / ghi narration_clips (spec TTS §5.2-5.4). `db` la prisma hoac transaction client.
// Khong tinh credit (nguoi dung chot 2026-10-17): khong dung ai_requests, khong giu / hoan credit.
import ApiError from '../../utils/ApiError.js';
import { SEGMENT_TARGETS, childReadiness, fingerprintOf, narrationSegments, planNarration } from './lib/narration.js';
import { resolveVoice, voicePresets } from './lib/voices.js';
import { BLOCKED_LISTING_STATUSES } from '../monitoring/lib/monitoring.js';

/** Giong mac dinh (ten preset VieNeu) cho truyen chua chon giong. */
export const VOICE_KEY = 'tts.voice';
/** Bang doi chieu ma giong -> preset (lib/voices.js), de len VOICE_PRESETS. */
export const VOICES_KEY = 'tts.voices';

/** Chu du de liet ke doan doc: trang, diem dung + phuong an, ten nhan vat. */
export const NARRATION_STORY_INCLUDE = {
  pages: { select: { id: true, pageOrder: true, contentText: true } },
  checkpoints: {
    select: {
      id: true,
      afterPageId: true,
      question: true,
      hint: true,
      options: { select: { id: true, optionOrder: true, text: true, feedback: true } },
    },
  },
  storyCharacters: { include: { character: { select: { name: true } } } },
};

/**
 * "San sang cho tre" cua mot truyen (spec TTS §5.5) — ham kiem dung chung cho cong chan o giá sach
 * va luc be bat dau doc. null = khong co truyen.
 * @returns {Promise<{ story, ready, reason, narration } | null>}
 */
export async function loadReadiness(db, storyId) {
  const story = await db.story.findFirst({
    where: { id: storyId, deletedAt: null },
    include: { ...NARRATION_STORY_INCLUDE, narrationClips: { select: { segment: true, fingerprint: true, status: true } } },
  });
  if (!story) return null;
  const voice = resolveVoice(story.voice, await loadVoiceConfig(db));
  const readiness = childReadiness(story, story.narrationClips, voice);
  // Ban dang ban dang tam go / da go han (luong 7) -> be tam khong doc duoc, ke ca ban da mua.
  if (readiness.ready && story.kind === 'published') {
    const listing = await db.listing.findUnique({ where: { publishedStoryId: story.id }, select: { status: true } });
    if (BLOCKED_LISTING_STATUSES.includes(listing?.status)) return { story, ...readiness, ready: false, reason: 'taken_down' };
  }
  return { story, ...readiness };
}

/** Cau bao tieng Viet khi truyen chua san sang (422) — FE hien nguyen van. */
export function notReadyMessage({ reason, narration }) {
  if (reason === 'not_reviewed') return 'Truyện chưa được ba mẹ bấm hoàn tất.';
  if (reason === 'taken_down') return 'Truyện đang tạm gỡ để kiểm duyệt viên xem lại nội dung.';
  const left = narration.total - narration.ready;
  return narration.pending > 0
    ? `Giọng đọc đang được tạo (còn ${left}/${narration.total} đoạn). Vui lòng chờ ít phút.`
    : `Giọng đọc còn thiếu ${left}/${narration.total} đoạn. Hãy bấm hoàn tất lại hoặc thử lại giọng đọc.`;
}

/** Cau hinh giong: { defaultVoice, presets }. Khong nem loi (trang chi tiet / cong san sang dung). */
export async function loadVoiceConfig(db) {
  const rows = await db.platformSetting.findMany({ where: { key: { in: [VOICE_KEY, VOICES_KEY] } }, select: { key: true, value: true } });
  const valueOf = (key) => rows.find((r) => r.key === key)?.value;
  return { defaultVoice: valueOf(VOICE_KEY), presets: voicePresets(valueOf(VOICES_KEY)) };
}

/**
 * Ten preset gui cho ai/ cua truyen co ma giong `code` (stories.voice; null = mac dinh). Giong do Node
 * quyet (§5.2), luon gui tuong minh. Thieu cau hinh -> loi 500.
 */
export async function loadVoice(db, code = null) {
  const voice = resolveVoice(code, await loadVoiceConfig(db));
  if (!voice) throw ApiError.internal(`Thiếu cấu hình ${VOICE_KEY} trong platform_settings (chạy lại seed).`);
  return voice;
}

/** Truyen con doan dang cho / dang doc (doi giong luc nay se chong job). */
export async function hasPendingNarration(db, storyId) {
  const n = await db.narrationClip.count({ where: { storyId, status: { in: ['queued', 'generating'] } } });
  return n > 0;
}

/**
 * Dua cac doan thieu / lech / loi di doc (trong transaction cua nguoi goi, truyen da khoa ghi).
 * Clip cua doan da xoa bi xoa theo. Tra ve job can day vao queue SAU khi transaction commit.
 * @returns {Promise<{ clipId: string, round: number }[]>}
 */
export async function queueNarration(tx, storyId, voice) {
  const story = await tx.story.findUniqueOrThrow({ where: { id: storyId }, include: NARRATION_STORY_INCLUDE });
  const clips = await tx.narrationClip.findMany({
    where: { storyId },
    select: { id: true, segment: true, fingerprint: true, status: true, round: true },
  });
  const { toQueue, staleClipIds } = planNarration(narrationSegments(story), clips, voice);
  if (staleClipIds.length) await tx.narrationClip.deleteMany({ where: { id: { in: staleClipIds } } });

  const roundOf = new Map(clips.map((c) => [c.id, c.round]));
  const jobs = [];
  for (const seg of toQueue) {
    const reset = {
      fingerprint: seg.fingerprint,
      status: 'queued',
      attempts: 0,
      audioKey: null,
      durationSeconds: null,
      errorCode: null,
      errorMessage: null,
    };
    const clip = seg.clipId
      ? await tx.narrationClip.update({
          where: { id: seg.clipId },
          data: { ...reset, round: roundOf.get(seg.clipId) + 1 },
          select: { id: true, round: true },
        })
      : await tx.narrationClip.create({
          data: { storyId, segment: seg.segment, ...reset },
          select: { id: true, round: true },
        });
    jobs.push({ clipId: clip.id, round: clip.round });
  }
  return jobs;
}

/**
 * Phien ban moi cua ban dang ban dung lai audio cua ban truoc (`fromStoryId`): doan nao cung van tay (giong + chu
 * da thay ten chung giong het) thi chep clip `ready` + key, chi doan da sua moi phai doc lai. Goi TRUOC
 * queueNarration, trong cung transaction. File audio dung chung giua hai ban — khong co cho nao xoa file.
 * Truyen dich da co clip cho doan do (vd ban nhap da bam Hoan tat -> clip dang cho / da doc): ghi de len clip do
 * va tang `round` (job cu dang chay se tu bo qua), khong tao trung (unique story_id + segment).
 * @returns {Promise<number>} so doan dung lai
 */
export async function reuseNarration(tx, storyId, fromStoryId, voice) {
  const ready = await tx.narrationClip.findMany({
    where: { storyId: fromStoryId, status: 'ready', audioKey: { not: null } },
    select: { fingerprint: true, audioKey: true, durationSeconds: true },
  });
  if (!ready.length) return 0;
  const byFingerprint = new Map(ready.map((c) => [c.fingerprint, c]));
  const story = await tx.story.findUniqueOrThrow({ where: { id: storyId }, include: NARRATION_STORY_INCLUDE });
  const reused = [];
  for (const seg of narrationSegments(story)) {
    const fingerprint = fingerprintOf(seg.text, voice);
    const from = byFingerprint.get(fingerprint);
    if (from) reused.push({ seg, fingerprint, from });
  }
  if (!reused.length) return 0;
  const existing = await tx.narrationClip.findMany({
    where: { storyId },
    select: { id: true, segment: true, fingerprint: true, status: true, round: true },
  });
  const bySegment = new Map(existing.map((c) => [c.segment, c]));
  const fresh = [];
  for (const { seg, fingerprint, from } of reused) {
    const cur = bySegment.get(seg.segment);
    const ready = { fingerprint, status: 'ready', audioKey: from.audioKey, durationSeconds: from.durationSeconds, errorCode: null, errorMessage: null };
    if (!cur) fresh.push({ storyId, segment: seg.segment, ...ready });
    else if (cur.status !== 'ready' || cur.fingerprint !== fingerprint) {
      await tx.narrationClip.update({ where: { id: cur.id }, data: { ...ready, round: cur.round + 1 } });
    }
  }
  if (fresh.length) await tx.narrationClip.createMany({ data: fresh });
  for (const { seg, from } of reused) {
    const { model, column } = SEGMENT_TARGETS[seg.kind];
    await tx[model].update({ where: { id: seg.targetId }, data: { [column]: from.audioKey, ...(seg.kind === 'page' && { audioStatus: 'ready' }) } });
  }
  return reused.length;
}

/** Job bat dau (hoac thu lai) mot luot. false = clip da sang luot khac / da xong -> bo qua job. */
export async function markClipGenerating(db, { clipId, round, attempt }) {
  const { count } = await db.narrationClip.updateMany({
    where: { id: clipId, round, status: { in: ['queued', 'generating'] } },
    data: { status: 'generating', attempts: attempt },
  });
  return count === 1;
}

/**
 * Doan can doc cua clip, tinh lai tu chu HIEN TAI. null = chu / giong da doi sau khi dua di doc
 * (luot moi se lo) -> job cu khong doc ban cu.
 */
export async function loadClipInput(db, clipId) {
  const clip = await db.narrationClip.findUnique({ where: { id: clipId } });
  if (!clip) return null;
  const story = await db.story.findUnique({ where: { id: clip.storyId }, include: NARRATION_STORY_INCLUDE });
  if (!story) return null;
  const voice = await loadVoice(db, story.voice);
  const seg = narrationSegments(story).find((s) => s.segment === clip.segment);
  if (!seg || fingerprintOf(seg.text, voice) !== clip.fingerprint) return null;
  return { clip, storyId: clip.storyId, kind: seg.kind, targetId: seg.targetId, text: seg.text, voice };
}

/**
 * Ghi ket qua: clip -> ready + key, va key vao cot *_audio_key cua trang / diem dung / phuong an.
 * Chi ghi khi clip van o dung luot + van tay (khong de job cu de len luot moi).
 * @returns {Promise<boolean>}
 */
export async function persistClip(db, { clipId, round, fingerprint, kind, targetId, audioKey, durationSeconds }) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.narrationClip.updateMany({
      where: { id: clipId, round, fingerprint, status: 'generating' },
      data: { status: 'ready', audioKey, durationSeconds, errorCode: null, errorMessage: null },
    });
    if (count !== 1) return false;
    const { model, column } = SEGMENT_TARGETS[kind];
    const data = { [column]: audioKey, ...(kind === 'page' && { audioStatus: 'ready' }) };
    await tx[model].update({ where: { id: targetId }, data });
    return true;
  });
}

/** Het luot thu / loi khong thu lai duoc -> failed (phu huynh bam "thu lai giong doc"). */
export async function failClip(db, { clipId, round, code, message }) {
  await db.narrationClip.updateMany({
    where: { id: clipId, round, status: { in: ['queued', 'generating'] } },
    data: { status: 'failed', errorCode: code?.slice(0, 40) ?? null, errorMessage: message?.slice(0, 500) ?? null },
  });
}
