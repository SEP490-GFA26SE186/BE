// Cap nhat phien ban truyen dang ban (2026-12-23). Moi phien ban la MOT SAN PHAM RIENG, ban song song voi cac ban
// truoc: duyet ban moi khong dong ban cu, khong chuyen quyen doc / danh gia / luot mua (nguoi da mua ban cu giu ban
// cu, muon ban moi thi mua rieng). Chuoi v1 <- v2 <- v3 ... qua previous_listing_id, luon thang: chi cap nhat tu ban
// moi nhat con hieu luc.
//
// Noi dung phien ban moi soan tren BAN NHAP rieng, khong dung toi truyen cua nha (con dang doc) va ban dang ban
// (nguoi mua dang doc): ban nhap = story `published`, chua gan listing, source_story_id = truyen cua ban dang ban
// (published_story_id). Nop duyet -> gan listing moi vao chinh ban nhap, source_story_id tra ve truyen rieng goc.
// Ten truyen giu nguyen qua cac phien ban; ten nhan vat doi duoc.
import { StatusCodes } from 'http-status-codes';
import { prisma } from '../../config/index.js';
import ApiError from '../../utils/ApiError.js';
import { findReviewGaps } from '../stories/lib/editorRules.js';
import { dispatchNarration, prepareNarration } from '../stories/stories.narration.service.js';
import { loadVoice, reuseNarration } from '../stories/stories.narration.store.js';
import { assertTextsAllowed, getDetail } from '../stories/stories.service.js';
import { coverImageKey } from '../stories/lib/cover.js';
import { resolveAliases } from './lib/publish.js';
import { diffStories, versionNoOf } from './publishing.versions.js';
import {
  ACTIVE_LISTING, COPY_SOURCE_INCLUDE, LISTING_INCLUDE, assertCanList, copyStoryContent, formatListing, unprocessable, withNarration,
} from './publishing.service.js';

const TX = { timeout: 30000 };
const CHANGEABLE_BASE = ['changes_requested', 'rejected']; // ban bi tra ve -> soan lai tu noi dung cua no

/** Listing dang ban cua nguoi ban, phai la ban moi nhat con hieu luc trong chuoi. */
async function loadLatestLive(user, listingId) {
  const live = await prisma.listing.findFirst({
    where: { id: listingId, sellerId: user.id },
    include: { publishedStory: { select: { id: true, sourceStoryId: true, useTts: true, voice: true } } },
  });
  if (!live) throw ApiError.notFound('Không tìm thấy truyện đang bán.');
  if (live.status !== 'published') throw new ApiError(StatusCodes.CONFLICT, 'Chỉ cập nhật phiên bản cho truyện đang bán.');
  const newer = await prisma.listing.findFirst({ where: { previousListingId: live.id, status: { in: ACTIVE_LISTING } }, select: { status: true } });
  if (newer) {
    throw new ApiError(
      StatusCodes.CONFLICT,
      newer.status === 'published' || newer.status === 'suspended'
        ? 'Truyện đã có phiên bản mới hơn — hãy cập nhật từ phiên bản mới nhất.'
        : 'Truyện này đang có một phiên bản mới chờ duyệt.',
    );
  }
  return live;
}

const findDraft = (db, user, live) =>
  db.story.findFirst({
    where: { ownerId: user.id, kind: 'published', sourceStoryId: live.publishedStoryId, deletedAt: null, listing: { is: null } },
    orderBy: { createdAt: 'desc' },
  });

/** Ban bi tra ve (cung chuoi, ngay sau ban dang ban) gan nhat — de goi y soan lai tu no. */
const latestReturned = (live) =>
  prisma.listing.findFirst({
    where: { previousListingId: live.id, status: { in: CHANGEABLE_BASE } },
    orderBy: { submittedAt: 'desc' },
    include: { moderationReviews: { where: { decidedAt: { not: null } }, orderBy: { decidedAt: 'desc' }, take: 1 } },
  });

async function draftState(user, live) {
  const draft = await findDraft(prisma, user, live);
  const versionNo = await versionNoOf(prisma, live);
  const returned = await latestReturned(live);
  return {
    live: {
      id: live.id,
      title: live.title,
      description: live.description,
      priceVnd: Number(live.priceVnd),
      versionNo,
      purchaseCount: live.purchaseCount + live.freeClaimCount,
      publishedStoryId: live.publishedStoryId,
    },
    nextVersionNo: versionNo + 1,
    returnedVersion: returned
      ? {
        listingId: returned.id,
        status: returned.status,
        comment: returned.moderationReviews[0]?.comment ?? null,
        // Gia / mo ta lan gui truoc: Web dien san khi soan lai (khong lay cua ban dang ban)
        priceVnd: Number(returned.priceVnd),
        description: returned.description,
      }
      : null,
    draft: draft ? await getDetail(prisma, draft.id) : null,
    diff: draft ? await diffStories(prisma, live.publishedStoryId, draft.id) : null,
  };
}

/** GET /listings/:listingId/draft — trang thai cap nhat phien ban: ban dang ban, ban nhap (neu co) + so sanh. */
export async function getVersionDraft(user, listingId) {
  return draftState(user, await loadLatestLive(user, listingId));
}

/**
 * POST /listings/:listingId/draft { fromListingId? } — tao ban nhap tu ban dang ban (mac dinh) hoac tu ban vua bi tra
 * ve (yeu cau sua / tu choi, cung chuoi) de sua tiep. Da co ban nhap -> tra lai ban nhap do.
 */
export async function createVersionDraft(user, listingId, { fromListingId } = {}) {
  const live = await loadLatestLive(user, listingId);
  if (await findDraft(prisma, user, live)) return draftState(user, live);
  let fromStoryId = live.publishedStoryId;
  if (fromListingId) {
    const from = await prisma.listing.findFirst({
      where: { id: fromListingId, sellerId: user.id, previousListingId: live.id, status: { in: CHANGEABLE_BASE } },
      select: { publishedStoryId: true },
    });
    if (!from) throw unprocessable('Chỉ soạn lại từ phiên bản vừa bị yêu cầu sửa / từ chối của truyện này.');
    fromStoryId = from.publishedStoryId;
  }
  const source = await prisma.story.findUniqueOrThrow({ where: { id: fromStoryId }, include: COPY_SOURCE_INCLUDE });
  await prisma.$transaction(async (tx) => {
    const draft = await tx.story.create({
      data: {
        ownerId: user.id,
        kind: 'published',
        sourceStoryId: live.publishedStoryId,
        topicId: source.topicId,
        length: source.length,
        title: live.title,
        entry: source.entry,
        scored: source.scored,
        useAiImage: source.useAiImage,
        useTts: source.useTts,
        voice: source.voice,
        status: 'ready',
        reviewedAt: null, // sua xong phai bam Hoan tat lai
        storyCharacters: { create: source.storyCharacters.map((c) => ({ token: c.token, aliasName: c.aliasName, isMain: c.isMain })) },
      },
    });
    await copyStoryContent(tx, source, draft.id);
    // Chep san audio cua ban nguon: bam Hoan tat ban nhap chi con doc lai doan da sua
    if (source.useTts) await reuseNarration(tx, draft.id, source.id, await loadVoice(tx, source.voice));
  }, TX);
  return draftState(user, live);
}

/** DELETE /listings/:listingId/draft — bo ban nhap (xoa mem). */
export async function discardVersionDraft(user, listingId) {
  const live = await loadLatestLive(user, listingId);
  const draft = await findDraft(prisma, user, live);
  if (!draft) throw ApiError.notFound('Chưa có bản nháp phiên bản mới.');
  await prisma.story.update({ where: { id: draft.id }, data: { deletedAt: new Date() } });
  return draftState(user, live);
}

/**
 * POST /listings/:listingId/versions { title?, description?, priceVnd, aliases? } — nop ban nhap thanh phien ban moi.
 * Ten truyen giu nguyen (khac -> 422); can ban nhap da Hoan tat, khong con cho trong, va khac ban dang ban.
 * Giong doc: dung lai audio cua ban dang ban o doan chu khong doi, chi doc lai doan da sua.
 */
export async function createListingVersion(user, listingId, body, narrationOptions) {
  const live = await loadLatestLive(user, listingId);
  if (body.title !== undefined && body.title.trim() !== live.title) {
    throw unprocessable('Cập nhật phiên bản phải giữ nguyên tên truyện. Muốn đổi tên, hãy đăng thành truyện mới.', [
      { path: 'listing.title', message: 'Giữ nguyên tên truyện của phiên bản trước' },
    ]);
  }
  await assertCanList(user, body.priceVnd);
  const found = await findDraft(prisma, user, live);
  if (!found) throw unprocessable('Hãy tạo và sửa bản nháp phiên bản mới trước khi gửi duyệt.');
  const draft = await prisma.story.findUniqueOrThrow({ where: { id: found.id }, include: COPY_SOURCE_INCLUDE });
  if (!draft.reviewedAt) throw unprocessable('Hãy bấm hoàn tất bản nháp trước khi gửi duyệt.');
  const gaps = findReviewGaps({ pages: draft.pages, checkpoints: draft.checkpoints });
  if (gaps.length) throw unprocessable('Bản nháp còn chỗ chưa viết xong.', gaps);
  const diff = await diffStories(prisma, live.publishedStoryId, draft.id);
  if (!diff.summary.changed) throw unprocessable('Nội dung giống hệt phiên bản đang bán — hãy sửa trước khi gửi duyệt.');

  const { names: aliasOf, errors } = resolveAliases(draft.storyCharacters.map((c) => ({ token: c.token, name: c.aliasName })), body.aliases);
  if (errors.length) throw unprocessable('Tên nhân vật chưa hợp lệ.', errors);
  await assertTextsAllowed(prisma, [
    { path: 'listing.description', text: body.description },
    ...[...aliasOf].map(([token, name]) => ({ path: `aliases.${token}`, text: name })),
  ]);

  const { listing, jobs } = await prisma.$transaction(async (tx) => {
    for (const c of draft.storyCharacters) {
      await tx.storyCharacter.update({ where: { storyId_token: { storyId: draft.id, token: c.token } }, data: { aliasName: aliasOf.get(c.token) } });
    }
    // Het la ban nhap: tro ve truyen rieng goc nhu moi ban dang ban.
    await tx.story.update({ where: { id: draft.id }, data: { sourceStoryId: live.publishedStory.sourceStoryId, title: live.title } });
    const created = await tx.listing.create({
      data: {
        sellerId: user.id,
        publishedStoryId: draft.id,
        title: live.title,
        description: body.description?.trim() || null,
        coverImageKey: coverImageKey(draft),
        priceVnd: BigInt(body.priceVnd),
        status: 'submitted',
        hasAiContent: live.hasAiContent || draft.aiRequests.length > 0,
        previousListingId: live.id,
      },
    });
    await tx.moderationReview.create({ data: { listingId: created.id, reviewType: 'submission' } });
    if (draft.useTts) await reuseNarration(tx, draft.id, live.publishedStoryId, await loadVoice(tx, draft.voice));
    return {
      listing: await tx.listing.findUniqueOrThrow({ where: { id: created.id }, include: LISTING_INCLUDE }),
      jobs: await prepareNarration(tx, draft.id),
    };
  }, TX);
  await dispatchNarration(jobs, narrationOptions);
  return { listing: await withNarration(formatListing({ ...listing, versionNo: await versionNoOf(prisma, listing) })) };
}
