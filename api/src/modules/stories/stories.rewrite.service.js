// Nho AI sua mot trang (spec page-rewrite §4): goi ai/ DONG BO, tra goi y (khong tu luu); 5 luot mien phi /
// ngay / tai khoan, het thi mua goi luot bang credit (§4.4). Chu gui AI dang token; KHONG log yeu cau / chu.
import { randomUUID } from 'node:crypto';
import { StatusCodes } from 'http-status-codes';
import { prisma } from '../../config/index.js';
import ApiError from '../../utils/ApiError.js';
import { AiServiceError, callAi as defaultCallAi } from '../../clients/aiClient.js';
import { AI_JOB } from '../../queues/ai.jobs.js';
import { findLeftoverNames, tokenizeNames } from './lib/names.js';
import { blockedErrors, keywordIssues } from './lib/keywords.js';
import { classifyFailure } from './lib/failure.js';
import { formatErrorMessage } from './lib/generationStatus.js';
import { ageRangeOf, DEFAULT_AGE_RANGE } from './lib/familySkills.js';
import { findRenamedCharacters } from './lib/renameGuard.js';
import { loadStorySettings } from './lib/storySettings.js';
import { ageOf } from '../children/lib/childFormat.js';
import { loadStoryForWrite } from './stories.access.js';
import { loadActiveKeywords, loadNameContextForStory, tokenizeOrReject } from './stories.service.js';
import { detokenizeWith, vnDayStart } from './stories.analysis.service.js';
import { consumeCredit, holdCredit } from '../wallets/creditLedger.js';
import { recordAiViolation } from '../monitoring/aiViolations.store.js';
import { aiViolationError } from '../monitoring/lib/aiViolations.js';

export const REWRITE_FREE_KEY = 'limits.page_rewrite_per_day';
export const REWRITE_PACK_SIZE_KEY = 'limits.page_rewrite_pack_size';
export const REWRITE_PACK_COST_KEY = 'ai_cost.page_rewrite_pack';
const DEFAULTS = { [REWRITE_FREE_KEY]: 5, [REWRITE_PACK_SIZE_KEY]: 5, [REWRITE_PACK_COST_KEY]: 1 };

const AI_FAILED = 'Chưa sửa được trang, ba mẹ thử lại nhé.';
const AI_BLOCKED = 'Yêu cầu có nội dung không phù hợp cho bé nên AI không sửa. Ba mẹ diễn đạt lại giúp nhé.';
const VIOLATION_TX = { timeout: 20000 };
const TOKEN_RE = /\{NV\d+\}/g;

// ---------------------------------------------------------------------------
// Han muc
// ---------------------------------------------------------------------------

async function loadQuotaSettings(db) {
  const rows = await db.platformSetting.findMany({
    where: { key: { in: Object.keys(DEFAULTS) } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const read = (key, min) => {
    const v = byKey.get(key);
    return Number.isInteger(v) && v >= min ? v : DEFAULTS[key];
  };
  return {
    freePerDay: read(REWRITE_FREE_KEY, 0),
    packSize: read(REWRITE_PACK_SIZE_KEY, 1),
    packCost: read(REWRITE_PACK_COST_KEY, 1),
  };
}

/**
 * Luot con lai hom nay (gio VN): mien phi + so goi mua hom nay x co goi - luot da dung (request
 * `page_rewrite` khong `failed`). `db` la prisma hoac tx.
 */
export async function loadRewriteQuota(db = prisma, userId, now = new Date()) {
  const since = vnDayStart(now);
  const [settings, used, packs] = await Promise.all([
    loadQuotaSettings(db),
    db.aiRequest.count({
      where: { userId, requestType: AI_JOB.PAGE_REWRITE, createdAt: { gte: since }, status: { not: 'failed' } },
    }),
    db.aiRequest.count({
      where: { userId, requestType: AI_JOB.PAGE_REWRITE_PACK, createdAt: { gte: since }, status: 'succeeded' },
    }),
  ]);
  const allowance = settings.freePerDay + packs * settings.packSize;
  return { ...settings, remaining: Math.max(0, allowance - used) };
}

// ---------------------------------------------------------------------------
// Sua trang
// ---------------------------------------------------------------------------

const STORY_SELECT = {
  length: true,
  entry: true,
  momentSummary: true,
  seedEvent: true,
  topic: {
    select: {
      title: true,
      guidance: true,
      ageMin: true,
      ageMax: true,
      subSkills: { select: { subSkill: { select: { nameVi: true, descriptionVi: true, displayOrder: true } } } },
    },
  },
  subSkills: { orderBy: { position: 'asc' }, select: { subSkill: { select: { nameVi: true, descriptionVi: true } } } },
  storyCharacters: {
    select: {
      token: true,
      isMain: true,
      aliasName: true,
      character: { select: { name: true, appearance: true, child: { select: { birthDate: true, deletedAt: true } } } },
    },
  },
  pages: { select: { id: true, pageOrder: true, contentText: true } },
  checkpoints: {
    select: {
      type: true,
      targetToken: true,
      question: true,
      answerEmotion: true,
      afterPageId: true,
      options: { orderBy: { optionOrder: 'asc' }, select: { text: true, role: true, isCorrect: true } },
    },
  },
};

const blankToNull = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const escapeRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Chu trang lam ngu canh (phu huynh KHONG go trong lan nay): ten nhan vat -> token (vd nhan vat ten "Ba"
 * ma AI viet "Ba dung so"), ten cam con sot (con khac trong nha) -> "ban nho" de chot chan ten that
 * cua ai/ khong bat nham va khong tinh vi pham cho phu huynh.
 */
function contextText(text, nameContext) {
  let out = tokenizeNames(text ?? '', nameContext.nameMap) ?? '';
  for (const term of findLeftoverNames(out, nameContext.forbiddenTerms)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`, 'gu'), 'bạn nhỏ');
  }
  return out;
}

function ageRangeOfStory(story) {
  if (story.topic?.ageMin && story.topic?.ageMax) return { ageMin: story.topic.ageMin, ageMax: story.topic.ageMax };
  const child = story.storyCharacters.find((sc) => sc.isMain)?.character?.child;
  if (child && !child.deletedAt) return ageRangeOf(ageOf(child.birthDate));
  return { ...DEFAULT_AGE_RANGE };
}

function contextOf(story) {
  const subSkills = story.subSkills.length
    ? story.subSkills.map((l) => l.subSkill)
    : (story.topic?.subSkills ?? []).map((l) => l.subSkill).sort((a, b) => a.displayOrder - b.displayOrder);
  return {
    topic_title: story.topic?.title ?? null,
    guidance: story.topic?.guidance ?? null,
    moment: story.momentSummary ?? null,
    seed_event: story.seedEvent ?? null,
    sub_skills: subSkills.map((s) => ({ name: s.nameVi, description: s.descriptionVi ?? '' })),
  };
}

/**
 * Kiem ket qua AI (lop chan phia API): sai -> AiServiceError OUTPUT_INVALID (502, khong tinh luot).
 * `ok` con phai khong doi ten / doi vai nhan vat so voi chu gui di (luat cua editor).
 */
function readAiResult(body, { tokens, forbiddenTerms, sentText }) {
  const fail = (why) => {
    throw new AiServiceError('OUTPUT_INVALID', `API tu choi ket qua sua trang: ${why}`);
  };
  const status = body?.status;
  const text = blankToNull(body?.text);
  const reason = blankToNull(body?.reason);
  if (status === 'refused') {
    if (!reason) fail('thieu reason');
    return { status, reason };
  }
  if (status !== 'ok' || !text) fail('status / text khong hop le');
  if ((text.match(TOKEN_RE) ?? []).some((t) => !tokens.has(t))) fail('token la');
  if (findLeftoverNames(text, forbiddenTerms).length) fail('con ten that');
  if (findRenamedCharacters(sentText, text).length) fail('doi ten nhan vat');
  return { status, text };
}

async function recordKeywordViolation(user, issues, now) {
  const keyword = issues.find((i) => i.severity === 'block').keyword;
  return prisma.$transaction(
    (tx) => recordAiViolation(tx, { userId: user.id, source: 'keyword', requestType: AI_JOB.PAGE_REWRITE, keyword }, { now }),
    VIOLATION_TX,
  );
}

/**
 * Sua trang `pageId` theo `instruction`. `currentText` (chu dang thay o editor, co ten that) thieu -> chu
 * da luu. Tiem `callAi` / `now` cho test. Tra ve { status, text | reason, pageRewrite }.
 */
export async function rewritePage(user, storyId, pageId, body, { callAi = defaultCallAi, now = new Date() } = {}) {
  const { aiBlockedUntil } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { aiBlockedUntil: true } });
  if (aiBlockedUntil && aiBlockedUntil > now) {
    throw ApiError.forbidden('Quyền dùng AI đang tạm khoá do nhiều lần nội dung bị chặn. Ba mẹ vẫn tự sửa truyện được.');
  }

  await loadStoryForWrite(user, storyId);
  const story = await prisma.story.findUniqueOrThrow({ where: { id: storyId }, select: STORY_SELECT });
  if (story.length === 'custom') {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Chỉ truyện do AI viết mới nhờ AI sửa được.');
  }
  const page = story.pages.find((p) => p.id === pageId);
  if (!page) throw ApiError.notFound('Không tìm thấy trang.');

  // Thay ten -> token truoc moi viec khac: ten be ngoai truyen -> 422, chua ton luot.
  const nameContext = await loadNameContextForStory(prisma, storyId);
  const instruction = tokenizeOrReject(body.instruction.trim(), nameContext, 'instruction');
  const current = blankToNull(body.currentText);
  const targetText = current ? tokenizeOrReject(current, nameContext, 'currentText') : contextText(page.contentText, nameContext);
  if (!blankToNull(targetText)) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Trang chưa có chữ để sửa. Ba mẹ viết vài câu trước nhé.');
  }

  const keywords = await loadActiveKeywords(prisma);
  const issues = keywordIssues(
    [{ path: 'instruction', text: instruction }, { path: 'currentText', text: targetText }],
    keywords,
  );
  const blocked = blockedErrors(issues);
  if (blocked.length) {
    const violation = await recordKeywordViolation(user, issues, now);
    throw aiViolationError(StatusCodes.UNPROCESSABLE_ENTITY, 'Yêu cầu có từ không phù hợp cho bé. Ba mẹ diễn đạt lại giúp nhé.', violation, blocked);
  }

  const quota = await loadRewriteQuota(prisma, user.id, now);
  if (quota.remaining <= 0) {
    throw new ApiError(StatusCodes.TOO_MANY_REQUESTS, 'Ba mẹ đã dùng hết lượt nhờ AI sửa hôm nay. Có thể mua thêm lượt hoặc thử lại vào ngày mai.');
  }

  const { limits } = await loadStorySettings(prisma);
  const pages = [...story.pages].sort((a, b) => a.pageOrder - b.pageOrder);
  const orderOf = new Map(pages.map((p) => [p.id, p.pageOrder]));
  const ageRange = ageRangeOfStory(story);
  const characters = [...story.storyCharacters].sort((a, b) => a.token.localeCompare(b.token, 'en', { numeric: true }));
  const tokenize = (text) => tokenizeNames(text ?? '', nameContext.nameMap);

  const aiRequestId = randomUUID();
  const payload = {
    request_id: aiRequestId,
    age_min: ageRange.ageMin,
    age_max: ageRange.ageMax,
    tone: 'gentle',
    context: contextOf(story),
    characters: characters.map((sc) => ({
      token: sc.token,
      description: tokenize(sc.character?.appearance),
      is_main: sc.isMain,
    })),
    pages: pages.map((p) => ({ order: p.pageOrder, text: p.id === page.id ? targetText : contextText(p.contentText, nameContext) })),
    target_order: page.pageOrder,
    checkpoints: story.checkpoints
      .filter((c) => orderOf.has(c.afterPageId))
      .map((c) => ({
        after_order: orderOf.get(c.afterPageId),
        type: c.type,
        question: c.question ?? null,
        answer_emotion: c.answerEmotion ?? null,
        target: c.targetToken ?? null,
        options: c.options.map((o) => ({ text: o.text ?? '', role: o.role ?? null, is_correct: o.isCorrect ?? null })),
      }))
      .sort((a, b) => a.after_order - b.after_order),
    instruction,
    limits: {
      page_min_words: limits.page_min_words,
      page_max_words: limits.page_max_words,
      sentence_max_words: limits.sentence_max_words,
    },
    forbidden_terms: [...nameContext.forbiddenTerms],
    blocked_keywords: keywords.map((k) => ({ keyword: k.keyword, severity: k.severity })),
  };

  await prisma.aiRequest.create({
    data: {
      id: aiRequestId,
      userId: user.id,
      requestType: AI_JOB.PAGE_REWRITE,
      storyId,
      pageId: page.id,
      status: 'processing',
      creditsCharged: 0,
      attempts: 1,
      lockedAt: now,
      idempotencyKey: `${AI_JOB.PAGE_REWRITE}:${aiRequestId}`,
    },
  });

  let result;
  let response;
  try {
    response = await callAi(AI_JOB.PAGE_REWRITE, payload);
    result = readAiResult(response, {
      tokens: new Set(characters.map((c) => c.token)),
      forbiddenTerms: nameContext.forbiddenTerms,
      sentText: targetText,
    });
  } catch (error) {
    const failure = classifyFailure(error, { attemptsMade: 0, maxAttempts: 1 });
    const { code, message } = failure;
    // Ten cam lot sang ai/ la loi cua Node (da token hoa / che truoc khi gui), khong phai vi pham cua phu huynh.
    const status = code === 'FORBIDDEN_TERM_DETECTED' ? 'failed' : failure.status;
    console.error(`[rewrite] ai_request ${aiRequestId} that bai: ${code}`);
    const violation = await prisma.$transaction(async (tx) => {
      await tx.aiRequest.update({
        where: { id: aiRequestId },
        data: { status, errorMessage: formatErrorMessage(code, message), finishedAt: new Date() },
      });
      return status === 'blocked'
        ? recordAiViolation(tx, { userId: user.id, source: 'ai_blocked', requestType: AI_JOB.PAGE_REWRITE, aiRequestId })
        : null;
    }, VIOLATION_TX);
    if (status === 'blocked') throw aiViolationError(StatusCodes.UNPROCESSABLE_ENTITY, AI_BLOCKED, violation);
    throw new ApiError(StatusCodes.BAD_GATEWAY, AI_FAILED);
  }

  const usage = response?.usage ?? {};
  await prisma.$transaction([
    prisma.aiRequest.update({
      where: { id: aiRequestId },
      data: {
        status: 'succeeded',
        finishedAt: new Date(),
        provider: String(response?.provider ?? usage.provider ?? 'mock').slice(0, 40),
        ...((response?.model ?? usage.model) && { modelName: String(response?.model ?? usage.model).slice(0, 100) }),
        ...(Number.isInteger(usage.input_tokens) && { inputTokens: usage.input_tokens }),
        ...(Number.isInteger(usage.output_tokens) && { outputTokens: usage.output_tokens }),
        ...(Number.isInteger(usage.estimated_cost_micros) && { providerCostMicros: BigInt(usage.estimated_cost_micros) }),
      },
    }),
    // Moc thu hai cho "nhac lech" (§6): phu huynh nhan goi y roi luu thi khong bi nhac lai.
    ...(result.status === 'ok'
      ? [prisma.storyPage.update({ where: { id: page.id }, data: { aiRewriteText: result.text } })]
      : []),
  ]);

  const names = characters.map((sc) => ({ token: sc.token, name: sc.character?.name ?? sc.aliasName }));
  const pageRewrite = await loadRewriteQuota(prisma, user.id, now);
  return result.status === 'ok'
    ? { status: 'ok', text: detokenizeWith(result.text, names), pageRewrite }
    : { status: 'refused', reason: detokenizeWith(result.reason, names), pageRewrite };
}

// ---------------------------------------------------------------------------
// Mua goi luot (§4.4)
// ---------------------------------------------------------------------------

/** Con luot -> 409; khong du credit -> 402 (rollback). Tra ve { pageRewrite, creditBalance }. */
export async function buyRewritePack(user, { now = new Date() } = {}) {
  return prisma.$transaction(async (tx) => {
    // Khoa vi truoc khi dem: hai lan bam dup xep hang, lan sau thay goi cua lan truoc -> 409.
    await tx.$queryRaw`SELECT user_id FROM wallets WHERE user_id = ${user.id}::uuid FOR UPDATE`;
    const quota = await loadRewriteQuota(tx, user.id, now);
    if (quota.remaining > 0) throw ApiError.conflict('Ba mẹ vẫn còn lượt nhờ AI sửa hôm nay.');

    const aiRequestId = randomUUID();
    await tx.aiRequest.create({
      data: {
        id: aiRequestId,
        userId: user.id,
        requestType: AI_JOB.PAGE_REWRITE_PACK,
        status: 'succeeded',
        creditsCharged: quota.packCost,
        attempts: 1,
        finishedAt: now,
        idempotencyKey: `${AI_JOB.PAGE_REWRITE_PACK}:${aiRequestId}`,
      },
    });
    await holdCredit(tx, { userId: user.id, amount: quota.packCost, aiRequestId });
    await consumeCredit(tx, { userId: user.id, aiRequestId });

    const wallet = await tx.wallet.findUnique({ where: { userId: user.id }, select: { creditBalance: true } });
    return { pageRewrite: await loadRewriteQuota(tx, user.id, now), creditBalance: Number(wallet?.creditBalance ?? 0) };
  });
}

export default { rewritePage, buyRewritePack, loadRewriteQuota };
