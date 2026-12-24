// Vi pham khi dung AI (2026-12-07): moi lan noi dung bi chan (tu khoa / AI chan) ghi ai_violations;
// du nguong (mac dinh 5 lan / 24 gio) -> tu khoa quyen dung AI 1 ngay.
import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma, createParent, createUser, createChild, createCharacter, startServer } from './_fixtures.js';
import { analyzeStory } from '../../src/modules/stories/stories.analysis.service.js';
import { finalizeFailure } from '../../src/modules/stories/stories.generation.store.js';
import { finalizeImageFailure } from '../../src/modules/stories/stories.images.store.js';
import { listAiFlags, setAiBlock } from '../../src/modules/monitoring/monitoring.service.js';

const skip = !hasTestDb;
let api;
let keyword;
let specialist;

// Tu khoa rieng cho file nay: cac file test chay song song tren cung DB, tu khoa that se lam hong test khac.
before(async () => {
  if (skip) return;
  api = await startServer();
  keyword = `xqzv${Date.now().toString(36)}`;
  specialist = await createUser({ role: 'specialist' });
  await prisma.blockedKeyword.create({ data: { keyword, severity: 'block', isActive: true, createdBy: specialist.user.id } });
});

after(async () => {
  if (keyword) await prisma.blockedKeyword.deleteMany({ where: { keyword } });
  if (api) await api.close();
  await prisma.$disconnect();
});

async function parent() {
  const { user, token } = await createParent();
  const child = await createChild(user.id, 'Bin');
  const bin = await createCharacter(user.id, 'Bin', { childId: child.id });
  return { user, token, body: { situation: `Bin nói từ ${keyword} với bạn.`, characters: [{ characterId: bin.id, isMain: true }], length: 'short' } };
}

const noAi = async () => {
  throw new Error('khong duoc goi AI khi da chan tu khoa');
};

async function analyzeError(p, opts = {}) {
  try {
    await analyzeStory(p.user, p.body, { callAi: noAi, ...opts });
  } catch (e) {
    return e;
  }
  assert.fail('phai bi chan');
}

const violationsOf = (userId) => prisma.aiViolation.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });

test('tu khoa chan: moi lan bam la mot vi pham, bao lan thu may / con may lan; lan 5 tu khoa AI 1 ngay', { skip }, async () => {
  const p = await parent();
  const now = new Date();
  for (let i = 1; i <= 4; i += 1) {
    const e = await analyzeError(p, { now: new Date(now.getTime() + i * 1000) });
    assert.equal(e.statusCode, 422);
    assert.deepEqual(
      [e.details.aiViolation.count, e.details.aiViolation.remaining, e.details.aiViolation.blockedUntil],
      [i, 5 - i, null],
    );
    assert.match(e.message, new RegExp(`lần thứ ${i}/5 trong 24 giờ`));
    assert.equal(e.errors[0].path, 'situation', 'van chi ra cho co tu bi chan');
  }
  const fifth = await analyzeError(p, { now: new Date(now.getTime() + 5000) });
  assert.equal(fifth.statusCode, 422);
  assert.ok(fifth.details.aiViolation.blockedUntil);
  assert.match(fifth.message, /tạm khoá đến/);

  const u = await prisma.user.findUnique({ where: { id: p.user.id } });
  assert.equal(u.aiBlockedUntil.getTime(), now.getTime() + 5000 + 86_400_000, 'khoa 1 ngay tu lan thu 5');
  const rows = await violationsOf(p.user.id);
  assert.deepEqual(rows.map((r) => [r.source, r.requestType, r.keyword]), Array(5).fill(['keyword', 'story_analysis', keyword]));
  const log = await prisma.adminAuditLog.findFirst({ where: { action: 'ai.auto_block', targetId: p.user.id } });
  assert.equal(log.afterState.violations, 5);

  // Da khoa: bi chan o cong (403), khong ghi them vi pham.
  const sixth = await analyzeError(p, { now: new Date(now.getTime() + 6000) });
  assert.equal(sixth.statusCode, 403);
  assert.equal((await violationsOf(p.user.id)).length, 5);
});

test('qua HTTP: 422 kem details.aiViolation cho Web', { skip }, async () => {
  const p = await parent();
  const res = await api.request('POST', '/stories/analyze', { token: p.token, body: p.body });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.deepEqual(res.body.details.aiViolation, { count: 1, limit: 5, remaining: 4, windowHours: 24, blockDays: 1, blockedUntil: null });
});

test('POST /stories/check-text: loi ke chua tu chan -> 422 + ghi vi pham; ten truyen -> 422 khong ghi; chu sach -> 200; thieu truong -> 400', { skip }, async () => {
  const p = await parent();
  const check = (body) => api.request('POST', '/stories/check-text', { token: p.token, body });

  const title = await check({ title: `Bin thấy ${keyword} ở nhà` });
  assert.equal(title.status, 422, JSON.stringify(title.body));
  assert.equal(title.body.errors[0].path, 'title');
  assert.ok(title.body.errors[0].message.includes(keyword));
  assert.equal((await violationsOf(p.user.id)).length, 0, 'ten truyen khong gui AI -> khong tinh vi pham');

  const situation = await check({ situation: `Bin thấy ${keyword} ở nhà` });
  assert.equal(situation.status, 422, JSON.stringify(situation.body));
  assert.equal(situation.body.errors[0].path, 'situation');
  assert.ok(situation.body.errors[0].message.includes(keyword));
  assert.equal(situation.body.details.aiViolation.count, 1);
  assert.match(situation.body.message, /lần thứ 1\//);
  const v = await violationsOf(p.user.id);
  assert.deepEqual(v.map((x) => [x.source, x.keyword, x.requestType]), [['keyword', keyword, 'story_analysis']]);

  assert.equal((await check({ situation: 'Bin xếp lego với mẹ.', title: 'Tháp lego' })).status, 200);
  assert.equal((await violationsOf(p.user.id)).length, 1);
  assert.equal((await check({})).status, 400);
});

test('spam loi ke chua tu chan o buoc Ke chuyen (check-text) -> len Canh bao AI; lan 5 tu khoa AI', { skip }, async () => {
  const p = await parent();
  const check = () => api.request('POST', '/stories/check-text', { token: p.token, body: { situation: p.body.situation } });
  await check();
  await check();
  const { flags } = await listAiFlags({ days: 7, min: 2 });
  const flag = flags.find((f) => f.userId === p.user.id);
  assert.ok(flag, 'phu huynh phai hien tren Canh bao AI');
  assert.equal(flag.violations, 2);
  for (let i = 0; i < 3; i += 1) await check();
  const user = await prisma.user.findUnique({ where: { id: p.user.id }, select: { aiBlockedUntil: true } });
  assert.ok(user.aiBlockedUntil > new Date(), 'du 5 lan -> tu khoa AI');
});

test('vi pham ngoai 24 gio khong tinh; Specialist mo khoa som -> dem lai tu dau', { skip }, async () => {
  const p = await parent();
  const t0 = new Date();
  const old = new Date(t0.getTime() - 25 * 3_600_000);
  await prisma.aiViolation.createMany({
    data: Array.from({ length: 4 }, () => ({ userId: p.user.id, source: 'keyword', requestType: 'story_analysis', keyword, createdAt: old })),
  });
  assert.equal((await analyzeError(p, { now: t0 })).details.aiViolation.count, 1, 'lan cu hon 24 gio khong tinh');

  for (let i = 2; i <= 5; i += 1) await analyzeError(p, { now: new Date(t0.getTime() + i * 1000) });
  assert.ok((await prisma.user.findUnique({ where: { id: p.user.id } })).aiBlockedUntil);

  await setAiBlock(specialist.user, p.user.id, { days: 0 }, { now: new Date(t0.getTime() + 10_000) });
  const after = await analyzeError(p, { now: new Date(t0.getTime() + 11_000) });
  assert.equal(after.statusCode, 422);
  assert.deepEqual([after.details.aiViolation.count, after.details.aiViolation.blockedUntil], [1, null], 'mo khoa -> dem lai, khong bi khoa lai ngay');
});

async function aiRequest(userId, requestType) {
  return prisma.aiRequest.create({
    data: { userId, requestType, status: 'processing', idempotencyKey: `test:${randomUUID()}` },
  });
}

test('AI chan noi dung (chu / tranh) cung la vi pham; finalize lai khong ghi trung; loi thuong khong tinh', { skip }, async () => {
  const { user } = await createParent();
  const a = await aiRequest(user.id, 'story_text');
  const args = { aiRequestId: a.id, status: 'blocked', code: 'SAFETY_BLOCKED', message: 'x' };
  assert.equal(await finalizeFailure(prisma, args), true);
  assert.equal(await finalizeFailure(prisma, args), false);

  const failed = await aiRequest(user.id, 'story_text');
  await finalizeFailure(prisma, { aiRequestId: failed.id, status: 'failed', code: 'TIMEOUT', message: 'x' });

  const img = await aiRequest(user.id, 'scene_image');
  await finalizeImageFailure(prisma, { aiRequestId: img.id, status: 'blocked', code: 'SAFETY_BLOCKED', message: 'x' });

  const rows = await violationsOf(user.id);
  assert.deepEqual(rows.map((r) => [r.source, r.requestType, r.aiRequestId]), [
    ['ai_blocked', 'story_text', a.id],
    ['ai_blocked', 'scene_image', img.id],
  ]);

  for (let i = 0; i < 3; i += 1) {
    const r = await aiRequest(user.id, 'story_text');
    await finalizeFailure(prisma, { aiRequestId: r.id, status: 'blocked', code: 'FORBIDDEN_TERM_DETECTED', message: 'x' });
  }
  const u = await prisma.user.findUnique({ where: { id: user.id } });
  assert.ok(u.aiBlockedUntil > new Date(), 'lan AI chan thu 5 -> tu khoa');
});

test('Canh bao dung AI cho Specialist: thay ca vi pham tu khoa (khong co ai_request)', { skip }, async () => {
  const p = await parent();
  await analyzeError(p);
  await analyzeError(p);
  const { flags } = await listAiFlags({ days: 7, min: 2 });
  const flag = flags.find((f) => f.userId === p.user.id);
  assert.equal(flag.violations, 2);
  assert.equal(flag.blocked, 0, 'khong tao ai_requests cho lan chan tu khoa');
  assert.deepEqual([flag.lastViolation.source, flag.lastViolation.keyword], ['keyword', keyword]);
});
