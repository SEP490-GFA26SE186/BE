// Cho truyen (rev8 luong 4): xem truyen dang ban, mua qua payOS (0d -> nhan ngay), truyen da mua.
// Nguoi mua dung ban dang ban nguyen trang (DBML): quyen doc = entitlement, khong sao chep truyen.
import { StatusCodes } from 'http-status-codes';
import { prisma } from '../../config/index.js';
import ApiError from '../../utils/ApiError.js';
import { checkoutOrder } from '../billing/billing.service.js';
import { loadMarketSettings } from '../billing/billing.store.js';
import { COVER_SELECT, formatCover } from '../stories/lib/cover.js';
import { RANKING_SELECT, compareBestSelling } from './lib/ranking.js';
import { withVersionNo } from '../publishing/publishing.versions.js';

const vnd = (v) => (v == null ? null : Number(v));
// best_selling khong co o day: xep bang compareBestSelling (luot mua + mien phi, danh gia) — xem rankedPage.
const SORTS = {
  newest: [{ publishedAt: 'desc' }],
  rating: [{ ratingAvg: { sort: 'desc', nulls: 'last' } }, { ratingCount: 'desc' }],
  price_asc: [{ priceVnd: 'asc' }, { publishedAt: 'desc' }],
};

const LISTING_INCLUDE = {
  seller: { select: { userId: true, displayName: true, ratingAvg: true, totalSales: true } },
  publishedStory: {
    select: {
      id: true, entry: true, length: true, useTts: true, ...COVER_SELECT,
      topic: { select: { title: true, ageMin: true, ageMax: true, skill: { select: { caselCode: true } } } },
      // Ke chuyen nha minh: khong co topic, ky nang chinh o story_sub_skills (position 1)
      subSkills: { where: { position: 1 }, select: { subSkill: { select: { nameVi: true, skill: { select: { caselCode: true } } } } } },
      _count: { select: { pages: true, checkpoints: true } },
    },
  },
};

const primarySkillOf = (story) => story.subSkills?.[0]?.subSkill ?? null;

const formatCard = (l, owned = false) => ({
  id: l.id,
  title: l.title,
  description: l.description,
  // topic_id tuy chon voi truyen tu viet (custom)
  topic: l.publishedStory.topic
    ? {
        title: l.publishedStory.topic.title,
        competency: l.publishedStory.topic.skill.caselCode,
        ageMin: l.publishedStory.topic.ageMin,
        ageMax: l.publishedStory.topic.ageMax,
      }
    : null,
  entry: l.publishedStory.entry,
  // Ky nang chinh cua truyen Ke chuyen nha minh (null voi chuyen mau / tu viet)
  primarySkill: primarySkillOf(l.publishedStory)
    ? { name: primarySkillOf(l.publishedStory).nameVi, competency: primarySkillOf(l.publishedStory).skill.caselCode }
    : null,
  // Nang luc CASEL (badge + loc), cung quy tac voi tu sach
  competency: l.publishedStory.topic?.skill.caselCode ?? primarySkillOf(l.publishedStory)?.skill.caselCode ?? null,
  // Anh bia: listings.cover_image_key (chot luc dang ban), khong co thi theo bia cua ban dang ban.
  cover: formatCover(l.publishedStory, { imageKey: l.coverImageKey }),
  totalPages: l.publishedStory._count.pages,
  checkpointCount: l.publishedStory._count.checkpoints,
  priceVnd: vnd(l.priceVnd), // 0 = mien phi
  seller: { id: l.seller.userId, displayName: l.seller.displayName, ratingAvg: l.seller.ratingAvg == null ? null : Number(l.seller.ratingAvg), totalSales: l.seller.totalSales },
  purchaseCount: l.purchaseCount + l.freeClaimCount,
  ratingAvg: l.ratingAvg == null ? 0 : Number(l.ratingAvg),
  ratingCount: l.ratingCount,
  hasAiContent: l.hasAiContent,
  hasNarration: l.publishedStory.useTts,
  publishedAt: l.publishedAt,
  // Phien ban (ban song song): 1 = ban goc; previousListingId = phien ban truoc.
  versionNo: l.versionNo ?? 1,
  previousListingId: l.previousListingId ?? null,
  publishedStoryId: l.publishedStory.id,
  owned,
});

// Dang ban duoc: listing published VA nguoi ban con hoat dong (3 canh cao -> tai khoan ban bi khoa, an het).
const SELLABLE = { status: 'published', seller: { status: 'approved' } };

async function ownedListingIds(userId, listingIds) {
  if (!userId || !listingIds.length) return new Set();
  const rows = await prisma.entitlement.findMany({ where: { parentId: userId, listingId: { in: listingIds }, revokedAt: null }, select: { listingId: true } });
  return new Set(rows.map((r) => r.listingId));
}

/**
 * "Ban chay": Prisma khong xep duoc theo tong hai cot + nhieu tieu chi -> lay cot xep hang cua moi truyen
 * khop dieu kien (Cho truyen co vai tram truyen), xep bang compareBestSelling, roi nap day du dung trang can.
 * @returns {Promise<[number, object[]]>} [total, rows da xep]
 */
async function rankedPage(where, { skip = 0, take }) {
  const all = await prisma.listing.findMany({ where, select: RANKING_SELECT });
  const ids = all.sort(compareBestSelling).slice(skip, skip + take).map((l) => l.id);
  const rows = await prisma.listing.findMany({ where: { id: { in: ids } }, include: LISTING_INCLUDE });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return [all.length, ids.map((id) => byId.get(id)).filter(Boolean)];
}

/** GET /market/listings — chi truyen `published`. */
export async function listListings(user, { search, competency = 'all', age = 'all', priceMin, priceMax, narration = 'all', sort = 'best_selling', page = 1, limit = 8 }) {
  const keyword = search?.trim();
  const where = {
    ...SELLABLE,
    ...((priceMin !== undefined || priceMax !== undefined) && {
      priceVnd: { ...(priceMin !== undefined && { gte: BigInt(priceMin) }), ...(priceMax !== undefined && { lte: BigInt(priceMax) }) },
    }),
    publishedStory: {
      ...(narration !== 'all' && { useTts: narration === 'with' }),
      AND: [
        // Nang luc: theo chuyen mau, hoac (khong co chuyen mau) theo ky nang chinh — cung quy tac voi tu sach
        ...(competency !== 'all'
          ? [{
              OR: [
                { topic: { skill: { caselCode: competency } } },
                { topicId: null, subSkills: { some: { position: 1, subSkill: { skill: { caselCode: competency } } } } },
              ],
            }]
          : []),
        // Do tuoi chi co o chuyen mau
        ...(age !== 'all' ? [{ topic: { ageMin: { lte: Number(age) }, ageMax: { gte: Number(age) } } }] : []),
      ],
    },
    ...(keyword && {
      OR: [
        { title: { contains: keyword, mode: 'insensitive' } },
        { description: { contains: keyword, mode: 'insensitive' } },
        { seller: { displayName: { contains: keyword, mode: 'insensitive' } } },
        { publishedStory: { topic: { title: { contains: keyword, mode: 'insensitive' } } } },
      ],
    }),
  };
  const [total, rows] = SORTS[sort]
    ? await Promise.all([
        prisma.listing.count({ where }),
        prisma.listing.findMany({ where, orderBy: SORTS[sort], skip: (page - 1) * limit, take: limit, include: LISTING_INCLUDE }),
      ])
    : await rankedPage(where, { skip: (page - 1) * limit, take: limit });
  const owned = await ownedListingIds(user?.id, rows.map((r) => r.id));
  return {
    items: (await withVersionNo(prisma, rows)).map((r) => formatCard(r, owned.has(r.id))),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

/** GET /market/listings/:id — chi tiet + trang dau xem truoc (ten chung). */
export async function getListing(user, listingId) {
  const l = await prisma.listing.findFirst({ where: { id: listingId, ...SELLABLE }, include: LISTING_INCLUDE });
  if (!l) throw ApiError.notFound('Không tìm thấy truyện đang bán.');
  const [owned, first, characters, report] = await Promise.all([
    ownedListingIds(user?.id, [l.id]),
    prisma.storyPage.findFirst({ where: { storyId: l.publishedStoryId }, orderBy: { pageOrder: 'asc' }, select: { contentText: true } }),
    prisma.storyCharacter.findMany({ where: { storyId: l.publishedStoryId }, select: { token: true, aliasName: true } }),
    // Bao cao cua chinh phu huynh (moi nguoi mot lan / truyen) -> Web giu trang thai "Da bao cao" khi tai lai
    user?.id
      ? prisma.contentReport.findFirst({ where: { reporterId: user.id, listingId: l.id }, select: { category: true, status: true, createdAt: true } })
      : null,
  ]);
  const names = new Map(characters.map((c) => [c.token, c.aliasName]));
  const preview = first?.contentText?.replace(/\{NV\d+\}/g, (t) => names.get(t) ?? t) ?? null;
  const [withNo] = await withVersionNo(prisma, [l]);
  // Phien ban moi nhat dang ban cua cung chuoi (khac ban nay) -> Web chi sang; ban truoc dang ban -> lien ket nguoc.
  const versions = await versionLinks(l);
  return { listing: { ...formatCard(withNo, owned.has(l.id)), preview, isMine: l.sellerId === user?.id, myReport: report ?? null, ...versions } };
}

/**
 * Lien ket phien ban cho trang chi tiet: latestVersion = phien ban moi nhat dang ban trong chuoi (null neu chinh la
 * ban nay), previousVersion = phien ban ngay truoc neu con dang ban. Chuoi luon thang (createListingVersion).
 */
async function versionLinks(l) {
  let latest = null;
  let cur = l.id;
  for (let i = 0; i < 50; i += 1) {
    const next = await prisma.listing.findFirst({ where: { previousListingId: cur, ...SELLABLE }, select: { id: true, title: true, previousListingId: true } });
    if (!next) break;
    latest = next;
    cur = next.id;
  }
  const prev = l.previousListingId
    ? await prisma.listing.findFirst({ where: { id: l.previousListingId, ...SELLABLE }, select: { id: true, title: true, previousListingId: true } })
    : null;
  const [latestNo, prevNo] = await Promise.all([
    latest ? withVersionNo(prisma, [latest]).then(([x]) => x.versionNo) : null,
    prev ? withVersionNo(prisma, [prev]).then(([x]) => x.versionNo) : null,
  ]);
  return {
    latestVersion: latest ? { id: latest.id, versionNo: latestNo } : null,
    previousVersion: prev ? { id: prev.id, versionNo: prevNo } : null,
  };
}

/** GET /market/owned — truyen phu huynh da co quyen doc (de dua len gia sach cua be). */
export async function listOwned(user) {
  const rows = await prisma.entitlement.findMany({
    where: { parentId: user.id, revokedAt: null },
    orderBy: { grantedAt: 'desc' },
    include: { listing: { include: LISTING_INCLUDE } },
  });
  const listings = await withVersionNo(prisma, rows.map((e) => e.listing));
  return rows.map((e, i) => ({ ...formatCard(listings[i], true), grantedAt: e.grantedAt }));
}

/**
 * POST /payments/listings/checkout { listingId } -> { order, checkoutUrl }.
 * Gia + ti le nguoi ban nhan duoc CHOT vao order_item luc dat (SNAPSHOT, DBML order_items).
 */
export async function checkoutListing(user, listingId) {
  const l = await prisma.listing.findFirst({ where: { id: listingId, ...SELLABLE } });
  if (!l) throw ApiError.notFound('Không tìm thấy truyện đang bán.');
  if (l.sellerId === user.id) throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, 'Đây là truyện của ba mẹ, không cần mua.');
  if ((await ownedListingIds(user.id, [l.id])).size) throw new ApiError(StatusCodes.CONFLICT, 'Ba mẹ đã có truyện này.');
  const { sellerShareRate } = await loadMarketSettings(prisma);
  const price = l.priceVnd; // gia nguoi ban dat, chot vao order_item
  const sellerAmount = BigInt(Math.floor(Number(price) * sellerShareRate));
  return checkoutOrder(user, {
    price,
    itemName: l.title,
    item: { itemType: 'listing', listingId: l.id, unitPriceVnd: price, sellerShareRate, sellerAmountVnd: sellerAmount },
    returnPath: '/parent/marketplace/result',
  });
}

/**
 * GET /market/sellers/:sellerId — ho so cong khai nguoi ban (phieu dang ky: "public seller profile showing
 * total sales and average rating") + cac truyen dang ban. Chi nguoi ban dang hoat dong (approved).
 */
export async function getSellerProfile(user, sellerId) {
  const seller = await prisma.sellerProfile.findFirst({
    where: { userId: sellerId, status: 'approved' },
    select: { userId: true, displayName: true, bio: true, expertise: true, totalSales: true, ratingAvg: true, createdAt: true },
  });
  if (!seller) throw ApiError.notFound('Không tìm thấy người bán.');
  const [, rows] = await rankedPage({ sellerId, ...SELLABLE }, { take: 60 });
  const owned = await ownedListingIds(user?.id, rows.map((r) => r.id));
  const ratingCount = rows.reduce((n, r) => n + r.ratingCount, 0);
  return {
    seller: {
      id: seller.userId,
      displayName: seller.displayName,
      bio: seller.bio,
      expertise: seller.expertise,
      totalSales: seller.totalSales,
      ratingAvg: seller.ratingAvg == null ? null : Number(seller.ratingAvg),
      ratingCount,
      listingCount: rows.length,
      sellingSince: seller.createdAt,
    },
    items: (await withVersionNo(prisma, rows)).map((r) => formatCard(r, owned.has(r.id))),
  };
}

export default { listListings, getListing, listOwned, checkoutListing, getSellerProfile };
