import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_VIOLATION_DEFAULTS,
  aiViolationError,
  parseAiViolationSettings,
  violationMessage,
  violationStatus,
  windowStart,
} from '../../src/modules/monitoring/lib/aiViolations.js';

test('parseAiViolationSettings: thieu / sai -> mac dinh 5 lan / 24 gio / 1 ngay', () => {
  assert.deepEqual(parseAiViolationSettings([]), AI_VIOLATION_DEFAULTS);
  assert.deepEqual(AI_VIOLATION_DEFAULTS, { limit: 5, windowHours: 24, blockDays: 1 });
  assert.deepEqual(
    parseAiViolationSettings([
      { key: 'moderation.ai_violation_limit', value: 3 },
      { key: 'moderation.ai_violation_window_hours', value: 0 },
      { key: 'moderation.ai_block_days', value: 'abc' },
    ]),
    { limit: 3, windowHours: 24, blockDays: 1 },
  );
});

test('windowStart: lay moc muon hon giua dau cua so va lan dem lai', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  assert.deepEqual(windowStart(now, 24, null), new Date('2026-12-06T12:00:00Z'));
  assert.deepEqual(windowStart(now, 24, new Date('2026-12-07T08:00:00Z')), new Date('2026-12-07T08:00:00Z'));
  assert.deepEqual(windowStart(now, 24, new Date('2026-12-01T00:00:00Z')), new Date('2026-12-06T12:00:00Z'));
});

test('violationStatus: con lai khong am, cham nguong o lan thu `limit`', () => {
  assert.deepEqual(violationStatus(1, 5), { count: 1, limit: 5, remaining: 4, reached: false });
  assert.deepEqual(violationStatus(5, 5), { count: 5, limit: 5, remaining: 0, reached: true });
  assert.equal(violationStatus(7, 5).remaining, 0);
});

test('violationMessage: noi lan thu may / con may lan; da khoa thi noi thoi diem mo (gio VN)', () => {
  const v = { count: 2, limit: 5, remaining: 3, windowHours: 24, blockDays: 1, blockedUntil: null };
  assert.equal(
    violationMessage('Có từ không phù hợp.', v),
    'Có từ không phù hợp. Đây là lần thứ 2/5 trong 24 giờ; thêm 3 lần nữa quyền dùng AI sẽ tạm khoá 1 ngày.',
  );
  const blocked = violationMessage('X.', { ...v, count: 5, remaining: 0, blockedUntil: new Date('2026-12-08T03:00:00Z') });
  assert.match(blocked, /bị chặn 5 lần trong 24 giờ/);
  assert.match(blocked, /10:00:00/, 'gio Viet Nam');
});

test('aiViolationError: details.aiViolation chi co truong can cho Web; khong co vi pham -> loi thuong', () => {
  const v = { count: 1, limit: 5, remaining: 4, windowHours: 24, blockDays: 1, blockedUntil: null, autoBlocked: false };
  const e = aiViolationError(422, 'Lý do.', v, [{ path: 'situation', message: 'm' }]);
  assert.equal(e.statusCode, 422);
  assert.deepEqual(e.details, { aiViolation: { count: 1, limit: 5, remaining: 4, windowHours: 24, blockDays: 1, blockedUntil: null } });
  assert.equal(e.errors.length, 1);
  const plain = aiViolationError(422, 'Lý do.', null);
  assert.equal(plain.message, 'Lý do.');
  assert.equal(plain.details, undefined);
});
