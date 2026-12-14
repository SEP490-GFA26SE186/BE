// Thu vien Specialist: am thanh giao dien, thong ke, 5 nang luc CASEL, tu khoa chan (danh sach / nhieu tu / sua / xoa).
import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createUser, startServer } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let specialist;
let parent;
const tag = `it_${Date.now()}`;

before(async () => {
  if (skip) return;
  api = await startServer();
  specialist = await createUser({ role: 'specialist' });
  parent = await createParent();
});

after(async () => {
  if (!skip) {
    await prisma.uiAudioAsset.deleteMany({ where: { key: { startsWith: tag } } });
    await prisma.blockedKeyword.deleteMany({ where: { keyword: { startsWith: tag } } });
  }
  if (api) await api.close();
  await prisma.$disconnect();
});

const call = (method, path, body, token = specialist.token) => api.request(method, path, { token, body });

test('am thanh giao dien: them, tim theo khoa, sua, xoa; trung khoa + ngon ngu -> 409', { skip }, async () => {
  const body = { key: `${tag}_chao`, textContent: 'Chào con', audioKey: 'ui/chao.mp3' };
  const created = await call('POST', '/ui-audio-assets', body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { id } = created.body.data;
  assert.equal(created.body.data.lang, 'vi');
  assert.equal((await call('POST', '/ui-audio-assets', body)).status, 409);
  const second = (await call('POST', '/ui-audio-assets', { ...body, key: `${tag}_tam_biet` })).body.data;
  assert.equal((await call('PUT', `/ui-audio-assets/${second.id}`, { key: body.key })).status, 409, 'doi sang khoa da co');

  const byKey = await api.request('GET', `/ui-audio-assets/by-key/${body.key}`);
  assert.equal(byKey.body.data.id, id);
  assert.equal((await api.request('GET', `/ui-audio-assets/by-key/${body.key}?lang=en`)).status, 404);
  const list = (await api.request('GET', `/ui-audio-assets?search=${tag}&limit=1`)).body.data;
  assert.deepEqual([list.total, list.totalPages, list.assets.length], [2, 2, 1]);

  assert.equal((await call('PUT', `/ui-audio-assets/${id}`, { textContent: 'Chào bé' })).status, 200);
  assert.equal((await api.request('GET', `/ui-audio-assets/${id}`)).body.data.textContent, 'Chào bé');
  assert.equal((await call('DELETE', `/ui-audio-assets/${id}`)).status, 200);
  assert.equal((await api.request('GET', `/ui-audio-assets/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/ui-audio-assets/${id}`)).status, 404);
  assert.equal((await call('PUT', `/ui-audio-assets/${id}`, { textContent: 'x' })).status, 404);
});

test('am thanh giao dien + thong ke: phu huynh -> 403, khong dang nhap -> 401', { skip }, async () => {
  const body = { key: `${tag}_hack`, textContent: 'x', audioKey: 'x' };
  assert.equal((await call('POST', '/ui-audio-assets', body, parent.token)).status, 403);
  assert.equal((await api.request('POST', '/ui-audio-assets', { body })).status, 401);
  assert.equal((await call('GET', '/content-library/stats', undefined, parent.token)).status, 403);
  const stats = await call('GET', '/content-library/stats');
  assert.equal(stats.status, 200);
  const { total, active, inactive } = stats.body.data.blockedKeywords;
  assert.equal(total, active + inactive);
});

test('nang luc CASEL: du 5 theo thu tu; tra theo id va theo ma; ma la -> 404 (khong 500)', { skip }, async () => {
  const { skills } = (await api.request('GET', '/eq-skills')).body.data;
  assert.deepEqual(skills.map((s) => s.caselCode), [
    'self_awareness', 'self_management', 'social_awareness', 'relationship_skills', 'responsible_decision_making',
  ]);
  const byId = (await api.request('GET', `/eq-skills/${skills[0].id}`)).body.data.skill;
  const byCode = (await api.request('GET', '/eq-skills/self_awareness')).body.data.skill;
  assert.deepEqual(byId, byCode);
  assert.ok(Array.isArray(byId.topics));
  assert.equal((await api.request('GET', '/eq-skills/khong_co')).status, 404);
  assert.equal((await api.request('GET', `/eq-skills/${crypto.randomUUID()}`)).status, 404);
  const found = (await api.request('GET', `/eq-skills?search=${encodeURIComponent('self-management')}`)).body.data.skills;
  assert.ok(found.some((s) => s.caselCode === 'self_management'));
});

test('tu khoa chan: them nhieu tu bo trung, tim theo muc do, tat / bat lai, xoa', { skip }, async () => {
  const bulk = await call('POST', '/moderation/keywords/bulk', { keywords: [`${tag} Một`, `${tag} một`, `${tag} hai`], severity: 'warn' });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
  assert.equal(bulk.body.data.count, 2, 'khac hoa thuong la mot tu');
  const search = async (q = '') => (await call('GET', `/moderation/keywords?search=${tag}${q}`)).body.data.keywords;
  const rows = await search();
  assert.deepEqual(rows.map((k) => k.keyword), [`${tag} hai`, `${tag} một`]);
  assert.equal((await search('&severity=block')).length, 0);

  const off = await call('PUT', `/moderation/keywords/${rows[0].id}`, { isActive: false });
  assert.equal(off.body.data.keyword.isActive, false);
  await call('POST', '/moderation/keywords/bulk', { keywords: [rows[0].keyword], severity: 'block' });
  const again = (await search('&severity=block'))[0];
  assert.deepEqual([again.id, again.isActive], [rows[0].id, true], 'them lai -> bat lai, khong tao dong moi');

  assert.equal((await call('DELETE', `/moderation/keywords/${again.id}`)).status, 200);
  assert.equal((await call('DELETE', `/moderation/keywords/${again.id}`)).status, 404);
  assert.equal((await call('PUT', `/moderation/keywords/${again.id}`, { isActive: true })).status, 404);
});
