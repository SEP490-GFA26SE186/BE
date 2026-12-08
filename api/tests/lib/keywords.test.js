import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedErrors, containsPhrase, keywordIssues, storyTextTargets } from '../../src/modules/stories/lib/keywords.js';

test('containsPhrase: nguyen tieng, khong phan biet hoa thuong, giu dau, NFC (khop validator ai/)', () => {
  assert.equal(containsPhrase('Hai bạn đánh nhau ở sân.', 'đánh nhau'), true);
  assert.equal(containsPhrase('Đánh nhau là không tốt.', 'đánh nhau'), true, 'dau cau viet hoa');
  assert.equal(containsPhrase('Bé đánh nhẹ vào trống.', 'đánh nhau'), false);
  assert.equal(containsPhrase('Ngủ ngon nhé.', 'ngu'), false, 'giu dau: ngủ khac ngu');
  assert.equal(containsPhrase('Đồ ngu!', 'ngu'), true);
  assert.equal(containsPhrase('bạn nguyên', 'ngu'), false, 'khong khop giua tieng');
  assert.equal(containsPhrase('Đa\u0301nh nhau', 'đánh nhau'), true, 'NFC: dau to hop');
});

test('containsPhrase chong lach: dinh lap lai, dinh lien, dau cau / ky tu vo hinh giua tieng, khong dau, kieu dat dau', () => {
  assert.equal(containsPhrase('ma túyma túyma túy', 'ma túy'), true, 'lap lai dinh nhau');
  assert.equal(containsPhrase('MA TÚYMA TÚY', 'ma túy'), true);
  assert.equal(containsPhrase('matúy', 'ma túy'), true, 'bo khoang trang');
  assert.equal(containsPhrase('ma-túy', 'ma túy'), true);
  assert.equal(containsPhrase('ma  .  túy', 'ma túy'), true);
  assert.equal(containsPhrase('ma​túy', 'ma túy'), true, 'zero-width');
  assert.equal(containsPhrase('ma tuy', 'ma túy'), true, 'go khong dau (tu khoa nhieu tieng)');
  assert.equal(containsPhrase('ma tuý', 'ma túy'), true, 'kieu dat dau cu / moi');
  assert.equal(containsPhrase('ngungungu', 'ngu'), true);
  assert.equal(containsPhrase('m a t ú y', 'ma túy'), true, 'chu cai tach roi');
  assert.equal(containsPhrase('M.A.T.U.Ý', 'ma túy'), true, 'tach bang dau cham + dau o chu khac');
  assert.equal(containsPhrase('m a túy', 'ma túy'), true);
  assert.equal(containsPhrase('đ á n h n h a u', 'đánh nhau'), true);
  assert.equal(containsPhrase('Bé ở a b c với mẹ', 'ma túy'), false);
  // khong khop nham
  assert.equal(containsPhrase('mà tùy bạn', 'ma túy'), false, 'dau khac');
  assert.equal(containsPhrase('ma túyx', 'ma túy'), false, 'dinh chu khac phia sau');
  assert.equal(containsPhrase('toi dam me', 'đâm'), false, 'tu khoa mot tieng khong khop ban khong dau');
  assert.equal(containsPhrase('bạn nguyên', 'ngu'), false);
});

test('keywordIssues: mot doan chua 2 tu khoa -> 2 muc cung path, theo thu tu danh sach tu khoa', () => {
  const kws = [{ keyword: 'ngu', severity: 'warn' }, { keyword: 'đánh nhau', severity: 'block' }];
  assert.deepEqual(keywordIssues([{ path: 'pages.p1', text: 'Đồ ngu, đừng đánh nhau!' }], kws), [
    { path: 'pages.p1', keyword: 'ngu', severity: 'warn' },
    { path: 'pages.p1', keyword: 'đánh nhau', severity: 'block' },
  ]);
});

test('keywordIssues + blockedErrors: chi `block` thanh loi 422, `warn` giu lam canh bao', () => {
  const story = {
    pages: [{ id: 'p1', contentText: '{NV1} và bạn đánh nhau.' }, { id: 'p2', contentText: 'Đồ ngu!' }],
    checkpoints: [{ id: 'k1', question: 'Vì sao?', hint: null, options: [{ text: 'Đánh nhau tiếp', feedback: null }] }],
  };
  const kws = [{ keyword: 'đánh nhau', severity: 'block' }, { keyword: 'ngu', severity: 'warn' }];
  const issues = keywordIssues(storyTextTargets(story), kws);
  assert.deepEqual(issues.map((i) => [i.path, i.severity]), [['pages.p1', 'block'], ['pages.p2', 'warn'], ['checkpoints.k1', 'block']]);
  const errs = blockedErrors(issues);
  assert.deepEqual(errs.map((e) => e.path), ['pages.p1', 'checkpoints.k1']);
  assert.match(errs[0].message, /đánh nhau/);
});
