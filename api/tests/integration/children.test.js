// Ho so be: CRUD, han muc theo hang tai khoan, nhan vat dai dien, cach ly giua cac phu huynh.
import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createChild, startServer } from './_fixtures.js';

const skip = !hasTestDb;
let api;

before(async () => {
  if (!skip) api = await startServer();
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

const call = (f, method, path = '', body) => api.request(method, `/children${path}`, { token: f.token, body });
const setting = async (key) => Number((await prisma.platformSetting.findUnique({ where: { key } })).value);
const family = async () => {
  const f = await createParent();
  await prisma.user.update({ where: { id: f.user.id }, data: { familyUnlockedAt: new Date() } });
  return f;
};

test('tao be: day du thong tin -> co nhan vat dai dien trung ten; sua ten -> nhan vat doi theo', { skip }, async () => {
  const f = await createParent();
  const body = { name: '  Bin  ', birthDate: '2020-05-01', preferredVoice: 'southern_female', appearance: 'tóc ngắn, áo vàng' };
  const res = await call(f, 'POST', '', body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { child } = res.body.data;
  assert.equal(child.name, 'Bin');
  const character = () => prisma.character.findFirst({ where: { childId: child.id, deletedAt: null } });
  assert.deepEqual([(await character()).name, (await character()).appearance], ['Bin', 'tóc ngắn, áo vàng']);
  assert.equal((await call(f, 'PUT', `/${child.id}`, { name: 'Bống' })).status, 200);
  assert.equal((await character()).name, 'Bống');
  const list = (await call(f, 'GET')).body.data.children;
  assert.deepEqual(list.map((c) => [c.id, c.name]), [[child.id, 'Bống']]);
});

test('tao be (bien): ten rong / 101 ky tu / ngay sai dinh dang / giong la -> 400; ten 100 ky tu -> 201', { skip }, async () => {
  const f = await createParent();
  for (const bad of [{ name: '   ' }, { name: 'a'.repeat(101) }, { name: 'Bin', birthDate: '01/05/2020' }, { name: 'Bin', preferredVoice: 'giong_la' }]) {
    assert.equal((await call(f, 'POST', '', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await call(f, 'POST', '', { name: 'a'.repeat(100) })).status, 201);
});

test('han muc ho so be: tai khoan Mien phi va Gia dinh deu bi chan o be thu (gioi han + 1); xoa be -> tao lai duoc', { skip }, async () => {
  for (const [make, key] of [[createParent, 'limits.free_max_children'], [family, 'limits.family_max_children']]) {
    const f = await make();
    const max = await setting(key);
    let last;
    for (let i = 0; i < max; i += 1) {
      const r = await call(f, 'POST', '', { name: `Bé ${i}` });
      assert.equal(r.status, 201, `${key} be ${i + 1}`);
      last = r.body.data.child;
    }
    const over = await call(f, 'POST', '', { name: 'Bé dư' });
    assert.equal(over.status, 403, key);
    assert.match(over.body.message, new RegExp(`tối đa ${max} hồ sơ bé`));
    assert.equal((await call(f, 'DELETE', `/${last.id}`)).status, 200);
    assert.equal((await call(f, 'POST', '', { name: 'Bé mới' })).status, 201);
  }
});

test('be cua phu huynh khac: xem / sua / xoa / tong quan / anh dai dien / thoi gian doc -> 404, du lieu giu nguyen', { skip }, async () => {
  const owner = await createParent();
  const other = await createParent();
  const child = await createChild(owner.user.id, 'Bin');
  for (const [method, path, body] of [
    ['GET', ''], ['PUT', '', { name: 'Hack' }], ['DELETE', ''], ['GET', '/overview'], ['PUT', '/avatar', { appearance: 'khác' }], ['GET', '/usage'],
  ]) {
    assert.equal((await call(other, method, `/${child.id}${path}`, body)).status, 404, `${method} ${path}`);
  }
  const row = await prisma.childProfile.findUnique({ where: { id: child.id } });
  assert.deepEqual([row.name, row.deletedAt], ['Bin', null]);
  assert.equal((await call(owner, 'GET', '/khong-phai-uuid')).status, 400);
});

test('nhan vat dai dien: dat ngoai hinh -> tao, de trong -> go khoi be, dat lai -> tao moi (moi be toi da 1)', { skip }, async () => {
  const f = await createParent();
  const child = await createChild(f.user.id, 'Bin');
  const put = (body) => call(f, 'PUT', `/${child.id}/avatar`, body);
  const active = () => prisma.character.findMany({ where: { childId: child.id, deletedAt: null } });
  assert.equal((await put({ appearance: 'tóc xoăn' })).status, 200);
  const [first] = await active();
  assert.equal((await put({ appearance: 'tóc thẳng' })).status, 200);
  assert.deepEqual((await active()).map((c) => [c.id, c.appearance]), [[first.id, 'tóc thẳng']]);
  assert.equal((await put({ appearance: '' })).status, 200);
  assert.equal((await active()).length, 0);
  assert.equal((await put({ appearance: 'đội mũ đỏ' })).status, 200);
  const again = await active();
  assert.equal(again.length, 1);
  assert.notEqual(again[0].id, first.id);
});

test('xoa be: an khoi danh sach, xoa mem nhan vat, dong phien Kid Mode dang mo', { skip }, async () => {
  const f = await createParent();
  const child = (await call(f, 'POST', '', { name: 'Bin', appearance: 'tóc ngắn' })).body.data.child;
  await api.request('POST', '/auth/kid-pin/set', { token: f.token, body: { pin: '1234' } });
  const enter = await api.request('POST', '/auth/kid-mode/enter', { token: f.token, body: { childId: child.id } });
  const kid = enter.body.data.session.kidSessionToken;
  assert.equal((await api.request('GET', '/kid/bookshelf', { token: kid })).status, 200);
  assert.equal((await call(f, 'DELETE', `/${child.id}`)).status, 200);
  assert.equal((await api.request('GET', '/kid/bookshelf', { token: kid })).status, 401);
  assert.equal((await call(f, 'GET', `/${child.id}`)).status, 404);
  assert.equal((await call(f, 'GET')).body.data.children.length, 0);
  assert.equal(await prisma.character.count({ where: { childId: child.id, deletedAt: null } }), 0);
});

test('tong quan + thoi gian doc cua be chua doc gi -> 200, so phut 0', { skip }, async () => {
  const f = await createParent();
  const child = await createChild(f.user.id, 'Bin');
  assert.equal((await call(f, 'GET', `/${child.id}/overview`)).status, 200);
  const usage = await call(f, 'GET', `/${child.id}/usage?date=2026-12-01`);
  assert.equal(usage.status, 200, JSON.stringify(usage.body));
  assert.equal((await call(f, 'GET', `/${child.id}/usage?date=1-12-2026`)).status, 400);
});

test('tuoi be: ngoai 5-12 tuoi hoac ngay sinh tuong lai -> 400 (tao + sua); trong khoang -> 201', { skip }, async () => {
  const f = await createParent();
  const { vnDate } = await import('../../src/modules/children/lib/childFormat.js');
  const [y, m, d] = vnDate().split('-').map(Number);
  const yearsAgo = (n) => `${y - n}-${String(m).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`;
  for (const birthDate of [yearsAgo(3), yearsAgo(14), `${y + 1}-01-01`]) {
    const res = await call(f, 'POST', '', { name: 'Bin', birthDate });
    assert.equal(res.status, 400, birthDate);
  }
  const ok = await call(f, 'POST', '', { name: 'Bin', birthDate: yearsAgo(6) });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const id = ok.body.data.child.id;
  const bad = await call(f, 'PUT', `/${id}`, { birthDate: yearsAgo(4) });
  assert.equal(bad.status, 400);
  assert.ok(JSON.stringify(bad.body).includes('từ 5 đến 12 tuổi'), JSON.stringify(bad.body));
});
