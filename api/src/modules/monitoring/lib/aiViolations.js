// Vi pham khi dung AI (2026-12-07): dem so lan noi dung phu huynh bi chan trong cua so thoi gian,
// du nguong -> tu tam khoa quyen dung AI. Ham thuan; ghi DB o aiViolations.store.js.
import ApiError from '../../../utils/ApiError.js';

const HOUR_MS = 3_600_000;

/** Mac dinh khi platform_settings chua co khoa (nhom chot 2026-12-07: 5 lan / 24 gio -> khoa 1 ngay). */
export const AI_VIOLATION_DEFAULTS = { limit: 5, windowHours: 24, blockDays: 1 };

const SETTING_KEYS = {
  limit: 'moderation.ai_violation_limit',
  windowHours: 'moderation.ai_violation_window_hours',
  blockDays: 'moderation.ai_block_days',
};
export const AI_VIOLATION_SETTING_KEYS = Object.values(SETTING_KEYS);

/** rows: [{ key, value }] -> cau hinh; thieu / khong phai so nguyen duong -> mac dinh. */
export function parseAiViolationSettings(rows = []) {
  const map = new Map(rows.map((r) => [r.key, Number(r.value)]));
  return Object.fromEntries(
    Object.entries(SETTING_KEYS).map(([name, key]) => {
      const v = map.get(key);
      return [name, Number.isInteger(v) && v > 0 ? v : AI_VIOLATION_DEFAULTS[name]];
    }),
  );
}

/**
 * Moc bat dau dem: muon hon trong hai moc (dau cua so, lan dem lai gan nhat). Dem lai khi tu khoa hoac
 * Specialist khoa / mo khoa -> mo khoa som khong bi khoa lai ngay vi cac lan vi pham cu.
 */
export const windowStart = (now, windowHours, resetAt) => {
  const start = new Date(now.getTime() - windowHours * HOUR_MS);
  return resetAt && resetAt > start ? resetAt : start;
};

/** So lan con lai truoc khi bi khoa; `reached` = lan nay cham nguong. */
export const violationStatus = (count, limit) => ({ count, limit, remaining: Math.max(0, limit - count), reached: count >= limit });

const fmtTime = (d) => d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/**
 * Cau bao cho phu huynh sau mot lan vi pham. `v`: { count, limit, remaining, windowHours, blockDays, blockedUntil }.
 * `reason`: cau mo dau (vi sao bi chan).
 */
export function violationMessage(reason, v) {
  if (v.blockedUntil) {
    return `${reason} Nội dung đã bị chặn ${v.count} lần trong ${v.windowHours} giờ nên quyền dùng AI tạm khoá đến ${fmtTime(v.blockedUntil)}. Ba mẹ vẫn tự viết truyện được.`;
  }
  return `${reason} Đây là lần thứ ${v.count}/${v.limit} trong ${v.windowHours} giờ; thêm ${v.remaining} lần nữa quyền dùng AI sẽ tạm khoá ${v.blockDays} ngày.`;
}

/** Dang tra ve cho client (`details.aiViolation`). */
export const formatAiViolation = (v) =>
  v && { count: v.count, limit: v.limit, remaining: v.remaining, windowHours: v.windowHours, blockDays: v.blockDays, blockedUntil: v.blockedUntil ?? null };

/** ApiError kem so lan vi pham: message noi ro lan thu may / da bi khoa; `details.aiViolation` cho Web. */
export function aiViolationError(statusCode, reason, violation, errors = []) {
  const err = new ApiError(statusCode, violation ? violationMessage(reason, violation) : reason, errors);
  if (violation) err.details = { aiViolation: formatAiViolation(violation) };
  return err;
}
