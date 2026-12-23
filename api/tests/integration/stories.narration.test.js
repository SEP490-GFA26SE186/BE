import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createChild, createCharacter, getSeededTopic, startServer } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let topic;
let editor;
let narration;
let store;

before(async () => {
  if (skip) return;
  api = await startServer();
  topic = await getSeededTopic();
  editor = (await import('../../src/modules/stories/stories.editor.service.js')).default;
  narration = await import('../../src/modules/stories/stories.narration.service.js');
  store = await import('../../src/modules/stories/stories.narration.store.js');
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

/** Truyen tu viet 4 trang da co chu, nhan vat Bin (gan con Bin) + Mít. */
async function setup({ useTts = true, voice, preferredVoice } = {}) {
  const { user, token } = await createParent();
  const childBin = await createChild(user.id, 'Bin');
  if (preferredVoice) await prisma.childProfile.update({ where: { id: childBin.id }, data: { preferredVoice } });
  const bin = await createCharacter(user.id, 'Bin', { childId: childBin.id });
  const mit = await createCharacter(user.id, 'Mít');
  const res = await api.request('POST', '/stories', {
    token,
    body: {
      topicId: topic.id,
      length: 'custom',
      title: 'Bin và Mít',
      useTts,
      ...(voice !== undefined && { voice }),
      characters: [
        { characterId: bin.id, isMain: true },
        { characterId: mit.id, isMain: false },
      ],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const story = res.body.data.story;
  for (const p of story.pages) {
    await prisma.storyPage.update({
      where: { id: p.id },
      data: { contentText: `{NV1} chơi với {NV2} ở trang ${p.pageOrder}.` },
    });
  }
  return { user, token, story };
}

/** enqueue gia: ghi lai job, khong cham Redis. */
const recorder = () => {
  const batches = [];
  return { batches, enqueue: async (jobs) => batches.push(jobs) };
};

/** Gia lap worker doc xong mot clip (dung ham store that). */
async function finishClip({ clipId, round }) {
  assert.ok(await store.markClipGenerating(prisma, { clipId, round, attempt: 1 }));
  const input = await store.loadClipInput(prisma, clipId);
  assert.ok(input, 'clip phai con khop chu');
  assert.ok(!input.text.includes('{NV'), 'chu gui TTS da thay ten that');
  return store.persistClip(prisma, {
    clipId,
    round,
    fingerprint: input.clip.fingerprint,
    kind: input.kind,
    targetId: input.targetId,
    audioKey: `stories/${input.storyId}/audio/${clipId}-r${round}-1.mp3`,
    durationSeconds: 3.2,
  });
}

test('hoan tat: dua 4 trang di doc, tien do pending, chua san sang; hoan tat lai khong sinh trung', { skip }, async () => {
  const { user, story } = await setup();
  const q = recorder();
  const detail = await editor.reviewStory(user, story.id, { enqueue: q.enqueue });

  assert.equal(q.batches.length, 1);
  assert.equal(q.batches[0].length, 4);
  assert.deepEqual(detail.narration, {
    enabled: true, total: 4, ready: 0, pending: 4, failed: 0, missing: 0, complete: false,
  });
  assert.deepEqual(detail.readiness, { ready: false, reason: 'narration_incomplete' });

  const again = await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  assert.equal(q.batches.length, 1, 'clip dang cho khop van tay -> khong day job moi');
  assert.equal(again.narration.pending, 4);
});

test('doc xong moi doan -> du audio, key ghi vao cot audio_key cua trang, san sang cho tre', { skip }, async () => {
  const { user, token, story } = await setup();
  const q = recorder();
  await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  for (const job of q.batches[0]) assert.equal(await finishClip(job), true);

  const res = await api.request('GET', `/stories/${story.id}`, { token });
  const d = res.body.data.story;
  assert.equal(d.narration.ready, 4);
  assert.deepEqual(d.readiness, { ready: true, reason: null });
  assert.ok(d.pages.every((p) => p.audioKey?.endsWith('.mp3') && p.audioStatus === 'ready'));
});

test('sua chu sau khi hoan tat: mat san sang; hoan tat lai chi doc lai DUNG doan do (luot 2)', { skip }, async () => {
  const { user, token, story } = await setup();
  const q = recorder();
  await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  for (const job of q.batches[0]) await finishClip(job);

  const page = [...story.pages].sort((a, b) => a.pageOrder - b.pageOrder)[1];
  const put = await api.request('PUT', `/stories/${story.id}/pages/${page.id}`, {
    token,
    body: { contentText: 'Bin hết giận rồi.' },
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const edited = put.body.data.story;
  assert.equal(edited.readiness.ready, false);
  assert.equal(edited.narration.missing, 1);

  // Job cu cua doan nay (neu con trong queue) khong duoc doc ban cu.
  const clip = await prisma.narrationClip.findFirst({ where: { storyId: story.id, segment: `page:${page.id}` } });
  assert.equal(await store.loadClipInput(prisma, clip.id), null);

  await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  assert.equal(q.batches.length, 2);
  assert.deepEqual(q.batches[1], [{ clipId: clip.id, round: 2 }]);
  await finishClip(q.batches[1][0]);
  const done = await api.request('GET', `/stories/${story.id}`, { token });
  assert.equal(done.body.data.story.readiness.ready, true);
});

test('Redis loi luc hoan tat: van hoan tat, clip failed; thu lai chi dua doan loi (luot 2)', { skip }, async () => {
  const { user, token, story } = await setup();
  const detail = await editor.reviewStory(user, story.id, {
    enqueue: async () => {
      throw new Error('redis down');
    },
  });
  assert.ok(detail.reviewedAt);
  assert.equal(detail.narration.failed, 4);
  const rows = await prisma.narrationClip.findMany({ where: { storyId: story.id } });
  assert.ok(rows.every((r) => r.status === 'failed' && r.errorCode === 'ENQUEUE_FAILED'));

  const q = recorder();
  const retried = await narration.retryNarration(user, story.id, { enqueue: q.enqueue });
  assert.equal(q.batches[0].length, 4);
  assert.ok(q.batches[0].every((j) => j.round === 2));
  assert.equal(retried.narration.pending, 4);

  // Khong con doan loi / thieu -> khong day job nao (khong cham Redis), van 202.
  const http = await api.request('POST', `/stories/${story.id}/narration/retry`, { token });
  assert.equal(http.status, 202, JSON.stringify(http.body));
});

test('ban da dang ban: thu lai giong doc loi van duoc (khong doi noi dung), sua chu thi 409', { skip }, async () => {
  const { user, token, story } = await setup();
  await editor.reviewStory(user, story.id, {
    enqueue: async () => {
      throw new Error('redis down');
    },
  });
  // Bien truyen thanh ban da dang ban (published + gan listing) nhu sau createListing
  await prisma.sellerProfile.create({ data: { userId: user.id, displayName: 'Nhà Bin', status: 'approved' } });
  // CHECK stories_published_source_check: published phai co source -> tro ve chinh no (chi de thoa rang buoc)
  await prisma.story.update({ where: { id: story.id }, data: { kind: 'published', sourceStoryId: story.id } });
  await prisma.listing.create({
    data: { sellerId: user.id, publishedStoryId: story.id, title: 'Bin và Mít', priceVnd: 0n, status: 'published' },
  });

  const q = recorder();
  const retried = await narration.retryNarration(user, story.id, { enqueue: q.enqueue });
  assert.equal(q.batches[0].length, 4);
  assert.equal(retried.narration.pending, 4);

  const page = story.pages[0];
  const put = await api.request('PUT', `/stories/${story.id}/pages/${page.id}`, { token, body: { contentText: 'Bin đổi chữ.' } });
  assert.equal(put.status, 409, JSON.stringify(put.body));
});

test('thu lai giong doc khi chua hoan tat -> 422', { skip }, async () => {
  const { token, story } = await setup();
  const res = await api.request('POST', `/stories/${story.id}/narration/retry`, { token });
  assert.equal(res.status, 422);
});

test('tat giong doc: hoan tat khong tao clip, san sang ngay', { skip }, async () => {
  const { user, story } = await setup({ useTts: false });
  const q = recorder();
  const detail = await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  assert.equal(q.batches.length, 0);
  assert.equal(await prisma.narrationClip.count({ where: { storyId: story.id } }), 0);
  assert.deepEqual(detail.readiness, { ready: true, reason: null });
});

test('phien ban moi dung lai audio ban truoc: doan chu giong het chep clip ready + key, chi doc lai doan da sua', { skip }, async () => {
  const from = await setup();
  const q = recorder();
  await editor.reviewStory(from.user, from.story.id, { enqueue: q.enqueue });
  for (const job of q.batches[0]) await finishClip(job);

  const to = await setup(); // cung ten nhan vat -> cung chu sau khi thay ten
  const pages = [...to.story.pages].sort((a, b) => a.pageOrder - b.pageOrder);
  await prisma.storyPage.update({ where: { id: pages[2].id }, data: { contentText: 'Trang này đã sửa.' } });

  const voice = await store.loadVoice(prisma);
  const jobs = await prisma.$transaction(async (tx) => {
    assert.equal(await store.reuseNarration(tx, to.story.id, from.story.id, voice), 3);
    return narration.prepareNarration(tx, to.story.id);
  });
  assert.equal(jobs.length, 1, 'chi doan da sua phai doc lai');
  const rows = await prisma.storyPage.findMany({ where: { storyId: to.story.id }, orderBy: { pageOrder: 'asc' } });
  const fromKeys = new Set((await prisma.storyPage.findMany({ where: { storyId: from.story.id } })).map((p) => p.audioKey));
  assert.ok(rows.filter((_, i) => i !== 2).every((p) => p.audioStatus === 'ready' && fromKeys.has(p.audioKey)));
  assert.equal(rows[2].audioKey, null);
});

test('giong khi tao truyen: gui voice -> dung; khong gui -> giong goi y cua be la nhan vat chinh', { skip }, async () => {
  const chosen = await setup({ voice: 'northern_male', preferredVoice: 'central_female' });
  assert.equal(chosen.story.voice, 'northern_male');
  const fromChild = await setup({ preferredVoice: 'central_female' });
  assert.equal(fromChild.story.voice, 'central_female');
  const none = await setup();
  assert.equal(none.story.voice, null);
});

test('doi giong sau khi doc xong: doc lai ca truyen bang preset moi, tam chua san sang; dang doc -> 409', { skip }, async () => {
  const { user, token, story } = await setup();
  const q = recorder();
  await editor.reviewStory(user, story.id, { enqueue: q.enqueue });
  for (const job of q.batches[0]) await finishClip(job);

  const res = await api.request('PUT', `/stories/${story.id}/voice`, { token, body: { voice: 'bogus' } });
  assert.equal(res.status, 400);

  const changed = await narration.setVoice(user, story.id, 'central_male', { enqueue: q.enqueue });
  assert.equal(changed.voice, 'central_male');
  assert.equal(changed.readiness.ready, false);
  assert.equal(q.batches[1].length, 4, 'doc lai moi doan');
  const input = await store.loadClipInput(prisma, q.batches[1][0].clipId);
  assert.equal(input.voice, 'Quang Sơn');

  // Gui dung giong dang dung -> khong lam gi, ke ca khi dang doc.
  await narration.setVoice(user, story.id, 'central_male', { enqueue: q.enqueue });
  assert.equal(q.batches.length, 2);
  await assert.rejects(() => narration.setVoice(user, story.id, 'northern_female', { enqueue: q.enqueue }), { statusCode: 409 });

  for (const job of q.batches[1]) await finishClip(job);
  const detail = await api.request('GET', `/stories/${story.id}`, { token });
  assert.equal(detail.body.data.story.readiness.ready, true);
});

test('doi giong truoc khi hoan tat: chi luu, khong dua di doc', { skip }, async () => {
  const { user, story } = await setup();
  const q = recorder();
  const detail = await narration.setVoice(user, story.id, 'southern_male', { enqueue: q.enqueue });
  assert.equal(detail.voice, 'southern_male');
  assert.equal(q.batches.length, 0);
});
