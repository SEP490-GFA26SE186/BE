// Nho AI sua mot trang (spec page-rewrite §4): service goi voi AI stub; quota / mua goi qua HTTP + service.
import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  prisma,
  createParent,
  createChild,
  createCharacter,
  createWallet,
  createFixedSlotTopic,
  retireTopic,
  startServer,
} from './_fixtures.js';
import { buyRewritePack, rewritePage } from '../../src/modules/stories/stories.rewrite.service.js';

const skip = !hasTestDb;
let api;
let topic;

before(async () => {
  if (skip) return;
  api = await startServer();
  topic = await createFixedSlotTopic();
});

after(async () => {
  if (topic) await retireTopic(topic);
  if (api) await api.close();
  await prisma.$disconnect();
});

/** Phu huynh + Bin (gan con Bin) + Mit; con Na KHONG la nhan vat. */
async function family() {
  const { user, token } = await createParent();
  const childBin = await createChild(user.id, 'Bin');
  await createChild(user.id, 'Na');
  const bin = await createCharacter(user.id, 'Bin', { childId: childBin.id });
  const mit = await createCharacter(user.id, 'Mít');
  return { user, token, bin, mit };
}

async function createStory(f, length = 'medium') {
  const res = await api.request('POST', '/stories', {
    token: f.token,
    body: {
      topicId: topic.id,
      length,
      title: 'Bin và Mít',
      characters: [
        { characterId: f.bin.id, isMain: true },
        { characterId: f.mit.id, isMain: false },
      ],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.story;
}

const PAGE_TEXT = '{NV1} chạy ra sân chơi. {NV2} gọi với theo.';

/** Truyen co chu o moi trang; tra ve trang dung ngay truoc diem dung dau tien. */
async function storyWithText(f) {
  const story = await createStory(f);
  for (const p of story.pages) {
    await prisma.storyPage.update({ where: { id: p.id }, data: { contentText: PAGE_TEXT, aiOriginalText: PAGE_TEXT, origin: 'ai' } });
  }
  const cp = story.checkpoints[0];
  return { story, page: story.pages.find((p) => p.id === cp.afterPageId) };
}

const stubAi = (result) => {
  const calls = [];
  const callAi = async (job, payload) => {
    calls.push({ job, payload });
    return { usage: { input_tokens: 10, output_tokens: 5 }, provider: 'mock', model: 'mock-1', warnings: [], ...result(payload) };
  };
  return { calls, callAi };
};

const requestsOf = (userId, requestType) => prisma.aiRequest.findMany({ where: { userId, requestType } });

test('rewrite ok: tra chu ten that, ghi ai_rewrite_text, tru 1 luot; payload du ngu canh', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const { calls, callAi } = stubAi(() => ({ status: 'ok', text: '{NV1} chạy thật chậm ra sân. {NV2} đi theo sau.' }));

  const res = await rewritePage(f.user, story.id, page.id, { instruction: 'Cho Bin chạy chậm hơn' }, { callAi });
  assert.equal(res.status, 'ok');
  assert.equal(res.text, 'Bin chạy thật chậm ra sân. Mít đi theo sau.');
  assert.equal(res.pageRewrite.remaining, 4);

  const p = calls[0].payload;
  assert.equal(calls[0].job, 'page_rewrite');
  assert.equal(p.instruction, 'Cho {NV1} chạy chậm hơn');
  assert.equal(p.target_order, page.pageOrder);
  assert.equal(p.pages.find((x) => x.order === page.pageOrder).text, PAGE_TEXT);
  assert.ok(p.checkpoints.some((c) => c.after_order === page.pageOrder));
  assert.ok(p.forbidden_terms.includes('Na'));

  const [req] = await requestsOf(f.user.id, 'page_rewrite');
  assert.equal(req.status, 'succeeded');
  assert.equal(req.pageId, page.id);
  const row = await prisma.storyPage.findUnique({ where: { id: page.id } });
  assert.equal(row.aiRewriteText, '{NV1} chạy thật chậm ra sân. {NV2} đi theo sau.');
  assert.equal(row.contentText, PAGE_TEXT, 'goi y khong tu luu');
});

test('rewrite dung currentText (chu chua luu) lam trang dich', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const { calls, callAi } = stubAi(() => ({ status: 'ok', text: '{NV1} ngồi xuống ghế đá.' }));
  await rewritePage(f.user, story.id, page.id, { instruction: 'ngắn lại', currentText: 'Bin ngồi trên ghế đá ngoài sân.' }, { callAi });
  assert.equal(calls[0].payload.pages.find((x) => x.order === page.pageOrder).text, '{NV1} ngồi trên ghế đá ngoài sân.');
});

test('rewrite: trang ngu canh con ten that -> token hoa / che truoc khi gui; ai/ bao ten cam -> 502, khong ghi vi pham', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const other = story.pages.find((p) => p.id !== page.id);
  // AI tung viet ten nhan vat nguyen van ("Bin"), va ten con khac trong nha ("Na") lot vao chu.
  await prisma.storyPage.update({ where: { id: other.id }, data: { contentText: 'Bin rủ Na ra sân chơi.' } });

  const { calls, callAi } = stubAi(() => ({ status: 'ok', text: PAGE_TEXT }));
  await rewritePage(f.user, story.id, page.id, { instruction: 'ngắn lại' }, { callAi });
  assert.equal(calls[0].payload.pages.find((x) => x.order === other.pageOrder).text, '{NV1} rủ bạn nhỏ ra sân chơi.');

  const leak = async () => {
    const { AiServiceError } = await import('../../src/clients/aiClient.js');
    throw new AiServiceError('FORBIDDEN_TERM_DETECTED', 'x');
  };
  await assert.rejects(rewritePage(f.user, story.id, page.id, { instruction: 'ngắn lại' }, { callAi: leak }), (e) => e.statusCode === 502);
  assert.equal(await prisma.aiViolation.count({ where: { userId: f.user.id } }), 0);
});

test('rewrite refused: tra ly do (ten that), van tinh luot', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const { callAi } = stubAi(() => ({ status: 'refused', reason: 'Yêu cầu đưa chuyện của {NV1} ra khỏi tình huống.' }));
  const res = await rewritePage(f.user, story.id, page.id, { instruction: 'cho bé học lập trình' }, { callAi });
  assert.deepEqual([res.status, res.reason], ['refused', 'Yêu cầu đưa chuyện của Bin ra khỏi tình huống.']);
  assert.equal(res.pageRewrite.remaining, 4);
});

test('rewrite: AI doi ten nhan vat -> 502, request failed, khong tinh luot', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const { callAi } = stubAi(() => ({ status: 'ok', text: 'Tí chạy ra sân chơi. {NV2} gọi với theo.' }));
  await assert.rejects(rewritePage(f.user, story.id, page.id, { instruction: 'đổi tên' }, { callAi }), (e) => e.statusCode === 502);
  const [req] = await requestsOf(f.user.id, 'page_rewrite');
  assert.equal(req.status, 'failed');
  const quota = await api.request('GET', '/stories/page-rewrite/quota', { token: f.token });
  assert.equal(quota.status, 200);
  assert.equal(quota.body.data.pageRewrite.remaining, 5);
});

test('rewrite: yeu cau co ten be ngoai truyen -> 422, khong tao ai_requests', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  const { calls, callAi } = stubAi(() => ({ status: 'ok', text: PAGE_TEXT }));
  await assert.rejects(rewritePage(f.user, story.id, page.id, { instruction: 'Cho Na vào chơi cùng' }, { callAi }), (e) => e.statusCode === 422);
  assert.equal(calls.length, 0);
  assert.equal((await requestsOf(f.user.id, 'page_rewrite')).length, 0);
});

test('rewrite: truyen tu viet -> 422; trang trong -> 422', { skip }, async () => {
  const f = await family();
  const { callAi } = stubAi(() => ({ status: 'ok', text: PAGE_TEXT }));
  const custom = await createStory(f, 'custom');
  await assert.rejects(rewritePage(f.user, custom.id, custom.pages[0].id, { instruction: 'x' }, { callAi }), (e) => e.statusCode === 422);
  const empty = await createStory(f);
  await assert.rejects(
    rewritePage(f.user, empty.id, empty.pages[0].id, { instruction: 'x' }, { callAi }),
    (e) => e.statusCode === 422 && /chưa có chữ/.test(e.message),
  );
});

test('rewrite: het luot -> 429; HTTP validation yeu cau rong -> 400', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  for (let i = 0; i < 5; i++) {
    await prisma.aiRequest.create({
      data: { userId: f.user.id, requestType: 'page_rewrite', status: 'succeeded', idempotencyKey: `page_rewrite:test-${f.user.id}-${i}` },
    });
  }
  const { callAi } = stubAi(() => ({ status: 'ok', text: PAGE_TEXT }));
  await assert.rejects(rewritePage(f.user, story.id, page.id, { instruction: 'x' }, { callAi }), (e) => e.statusCode === 429);

  const res = await api.request('POST', `/stories/${story.id}/pages/${page.id}/rewrite`, { token: f.token, body: { instruction: '  ' } });
  assert.equal(res.status, 400);
});

test('mua goi: con luot -> 409; het luot -> tru 1 credit, them 5 luot; bam lai -> 409; het credit -> 402', { skip }, async () => {
  const f = await family();
  await createWallet(f.user.id, 1);
  await assert.rejects(buyRewritePack(f.user), (e) => e.statusCode === 409);

  for (let i = 0; i < 5; i++) {
    await prisma.aiRequest.create({
      data: { userId: f.user.id, requestType: 'page_rewrite', status: 'succeeded', idempotencyKey: `page_rewrite:pack-${f.user.id}-${i}` },
    });
  }
  const res = await api.request('POST', '/stories/page-rewrite/packs', { token: f.token });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.creditBalance, 0);
  assert.equal(res.body.data.pageRewrite.remaining, 5);
  const [pack] = await requestsOf(f.user.id, 'page_rewrite_pack');
  assert.equal(pack.creditsCharged, 1);
  const ledger = await prisma.walletLedger.findMany({ where: { refId: pack.id }, orderBy: { id: 'asc' } });
  assert.deepEqual(ledger.map((l) => [l.entryType, Number(l.amount)]), [['credit_hold', -1], ['credit_consume', 0]]);

  await assert.rejects(buyRewritePack(f.user), (e) => e.statusCode === 409);

  for (let i = 0; i < 5; i++) {
    await prisma.aiRequest.create({
      data: { userId: f.user.id, requestType: 'page_rewrite', status: 'succeeded', idempotencyKey: `page_rewrite:pack2-${f.user.id}-${i}` },
    });
  }
  await assert.rejects(buyRewritePack(f.user), (e) => e.statusCode === 402);
  assert.equal((await requestsOf(f.user.id, 'page_rewrite_pack')).length, 1);
});

test('chi tiet truyen: trang truoc diem dung lech nhieu -> drift, kem aiOriginalText', { skip }, async () => {
  const f = await family();
  const { story, page } = await storyWithText(f);
  await prisma.storyPage.update({
    where: { id: page.id },
    data: { contentText: '{NV1} ngồi trước máy tính học lập trình một trò chơi thật hay suốt buổi.' },
  });
  const res = await api.request('GET', `/stories/${story.id}`, { token: f.token });
  const pages = res.body.data.story.pages;
  const target = pages.find((p) => p.id === page.id);
  assert.equal(target.drift, true);
  assert.equal(target.aiOriginalText, PAGE_TEXT);
  assert.ok(pages.filter((p) => p.id !== page.id).every((p) => p.drift === false));
});
