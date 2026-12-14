// Dang ky, dang nhap, phien (refresh / logout), Kid PIN, xac thuc email qua HTTP that (UC tai khoan).
import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { prisma, createParent, startServer } from './_fixtures.js';

const skip = !hasTestDb;
const PASSWORD = 'MatKhau123';
let api;
let tokens;

before(async () => {
  if (skip) return;
  api = await startServer();
  tokens = await import('../../src/modules/auth/token.service.js');
  await (await import('../../prisma/seed_plans.js')).seedPlans(prisma);
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

const post = (path, body, token) => api.request('POST', path, { token, body });
const newAccount = () => {
  const tag = crypto.randomBytes(5).toString('hex');
  return { username: `dk_${tag}`, email: `DK_${tag}@Test.Storyweaver.local`, password: PASSWORD, fullName: 'Mẹ Lan' };
};
async function register() {
  const body = newAccount();
  const res = await post('/auth/register', body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { body, user: res.body.data.user, ...res.body.data.tokens };
}

test('dang ky: tao phu huynh + vi co credit qua tang ghi so cai dung mot dong; email luu chu thuong', { skip }, async () => {
  const { body, user } = await register();
  assert.equal(user.role, 'parent');
  assert.equal(user.email, body.email.toLowerCase());
  assert.equal(user.passwordHash, undefined, 'khong lo hash');
  const free = await prisma.plan.findUnique({ where: { code: 'FREE' } });
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  const ledger = await prisma.walletLedger.findMany({ where: { userId: user.id } });
  assert.equal(wallet.creditBalance, free.credits);
  assert.deepEqual(ledger.map((r) => [r.idempotencyKey, Number(r.amount)]), [[`welcome:${user.id}`, free.credits]]);
});

test('dang ky: trung email (khac hoa thuong) / trung ten dang nhap -> 409', { skip }, async () => {
  const { body } = await register();
  const sameEmail = await post('/auth/register', { ...newAccount(), email: body.email.toUpperCase() });
  assert.equal(sameEmail.status, 409);
  assert.match(sameEmail.body.message, /Email này đã được đăng ký/);
  const sameName = await post('/auth/register', { ...newAccount(), username: body.username });
  assert.equal(sameName.status, 409);
  assert.match(sameName.body.message, /Tên đăng nhập đã có người dùng/);
});

test('dang ky (bien): username 2 ky tu / mat khau 7 ky tu / email sai -> 400; mat khau dung 8 ky tu -> 201', { skip }, async () => {
  const ok = newAccount();
  for (const bad of [{ username: 'ab' }, { username: 'co dau cach' }, { password: '1234567' }, { email: 'khong-phai-email' }]) {
    assert.equal((await post('/auth/register', { ...ok, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await post('/auth/register', { ...ok, password: '12345678' })).status, 201);
});

test('dang ky: khong tu nhan role admin / specialist qua body', { skip }, async () => {
  const res = await post('/auth/register', { ...newAccount(), role: 'admin' });
  assert.equal(res.status, 201);
  assert.equal((await prisma.user.findUnique({ where: { id: res.body.data.user.id } })).role, 'parent');
});

test('dang nhap: bang email hoac username; sai mat khau va tai khoan khong ton tai tra cung mot loi 401', { skip }, async () => {
  const { body } = await register();
  for (const id of [body.email, body.username]) {
    const r = await post('/auth/login', { emailOrUsername: id, password: PASSWORD });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.user.hasKidPin, false);
  }
  const wrong = await post('/auth/login', { emailOrUsername: body.email, password: 'sai-mat-khau' });
  const ghost = await post('/auth/login', { emailOrUsername: 'khong_co_that', password: 'sai-mat-khau' });
  assert.deepEqual([wrong.status, ghost.status], [401, 401]);
  assert.equal(wrong.body.message, ghost.body.message);
  assert.equal((await post('/auth/login', { password: PASSWORD })).status, 400, 'thieu email / username');
});

test('tai khoan bi khoa: dung mat khau -> 403, sai mat khau -> 401 (khong lo trang thai); refresh token cu -> 401', { skip }, async () => {
  const { body, user, refreshToken } = await register();
  await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
  assert.equal((await post('/auth/login', { emailOrUsername: body.email, password: PASSWORD })).status, 403);
  assert.equal((await post('/auth/login', { emailOrUsername: body.email, password: 'sai-mat-khau' })).status, 401);
  assert.equal((await post('/auth/refresh-tokens', { refreshToken })).status, 401);
});

test('phien: refresh xoay token (token cu dung lai -> 401); dang xuat -> token moi het dung', { skip }, async () => {
  const { refreshToken, user } = await register();
  const first = await post('/auth/refresh-tokens', { refreshToken });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const next = first.body.data.tokens;
  assert.notEqual(next.refreshToken, refreshToken);
  assert.equal((await api.request('GET', '/auth/me', { token: next.accessToken })).body.data.user.id, user.id);
  assert.equal((await post('/auth/refresh-tokens', { refreshToken })).status, 401);
  assert.equal((await post('/auth/logout', { refreshToken: next.refreshToken })).status, 200);
  assert.equal((await post('/auth/refresh-tokens', { refreshToken: next.refreshToken })).status, 401);
});

test('phien: refresh token het han -> 401', { skip }, async () => {
  const { refreshToken, user } = await register();
  await prisma.authToken.updateMany({ where: { userId: user.id, type: 'refresh' }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await post('/auth/refresh-tokens', { refreshToken })).status, 401);
});

test('GET /auth/me: khong token / token rac -> 401; co token -> khong lo hash PIN', { skip }, async () => {
  assert.equal((await api.request('GET', '/auth/me')).status, 401);
  assert.equal((await api.request('GET', '/auth/me', { token: 'rac' })).status, 401);
  const { accessToken } = await register();
  await post('/auth/kid-pin/set', { pin: '1234' }, accessToken);
  const me = (await api.request('GET', '/auth/me', { token: accessToken })).body.data.user;
  assert.equal(me.hasKidPin, true);
  assert.equal(me.kidExitPinHash, undefined);
});

test('Kid PIN: dat lan dau (bien 3 / 4 / 6 / 7 so), dat lai -> 400; doi can PIN cu hoac mat khau dung', { skip }, async () => {
  const { accessToken: token } = await register();
  const change = (body) => api.request('PUT', '/auth/kid-pin/change', { token, body });
  assert.equal((await change({ currentPin: '1234', newPin: '5678' })).status, 400, 'chua dat PIN');
  for (const pin of ['123', '1234567', '12a4']) assert.equal((await post('/auth/kid-pin/set', { pin }, token)).status, 400, pin);
  assert.equal((await post('/auth/kid-pin/set', { pin: '1234' }, token)).status, 200);
  assert.equal((await post('/auth/kid-pin/set', { pin: '9999' }, token)).status, 400, 'da co PIN');
  assert.equal((await change({ newPin: '5678' })).status, 400, 'thieu PIN cu / mat khau');
  assert.equal((await change({ currentPin: '0000', newPin: '5678' })).status, 400);
  assert.equal((await change({ password: 'sai-mat-khau', newPin: '5678' })).status, 400);
  assert.equal((await change({ currentPin: '1234', newPin: '567890' })).status, 200);
  assert.equal((await change({ password: PASSWORD, newPin: '4321' })).status, 200);
});

test('xac thuc email: ma dung mot lan; ma cua nguoi khac / sai / het han -> 400; da xac thuc -> khong gui lai', { skip }, async () => {
  const a = await createParent();
  const b = await createParent();
  await prisma.user.updateMany({ where: { id: { in: [a.user.id, b.user.id] } }, data: { emailVerifiedAt: null } });
  const verify = (f, token) => post('/auth/verify-email', { token }, f.token);
  const raw = await tokens.generateEmailVerificationToken(a.user.id);
  assert.equal((await verify(b, raw)).status, 400, 'ma cua tai khoan khac');
  assert.equal((await verify(a, 'ma-bay-ba')).status, 400);
  assert.equal((await verify(a, raw)).status, 200);
  assert.ok((await prisma.user.findUnique({ where: { id: a.user.id } })).emailVerifiedAt);
  assert.equal((await verify(a, raw)).status, 400, 'dung lai ma');
  assert.equal((await post('/auth/send-verification-email', undefined, a.token)).status, 400, 'da xac thuc');

  const old = await tokens.generateEmailVerificationToken(b.user.id);
  await prisma.authToken.updateMany({ where: { userId: b.user.id, type: 'email_verify' }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await verify(b, old);
  assert.equal(expired.status, 400);
  assert.match(expired.body.message, /hết hạn/);
  assert.equal((await prisma.user.findUnique({ where: { id: b.user.id } })).emailVerifiedAt, null);
});

test('gui lai ma xac thuc: trong 60 giay -> 429 kem retryAfterSeconds; sau 60 giay -> 200, ma cu het dung', { skip }, async () => {
  const f = await createParent();
  await prisma.user.update({ where: { id: f.user.id }, data: { emailVerifiedAt: null } });
  const send = () => post('/auth/send-verification-email', undefined, f.token);
  const oldCode = await tokens.generateEmailVerificationToken(f.user.id);
  const early = await send();
  assert.equal(early.status, 429);
  assert.match(early.body.message, /Vui lòng đợi \d+ giây/);
  await prisma.authToken.updateMany({ where: { userId: f.user.id, type: 'email_verify' }, data: { createdAt: new Date(Date.now() - 61_000) } });
  assert.equal((await send()).status, 200);
  assert.equal((await post('/auth/verify-email', { token: oldCode }, f.token)).status, 400);
});
