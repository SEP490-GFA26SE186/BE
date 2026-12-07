// Luat nghiep vu cua mau cau hoi: du truong de ban hanh, dang tra loi -> kieu checkpoint, tinh diem.
import { StatusCodes } from 'http-status-codes';
import ApiError from '../../../utils/ApiError.js';

export const EMOTIONS = ['happy', 'sad', 'angry', 'scared', 'neutral'];
const ROLES = ['constructive', 'avoidant', 'impulsive'];

const blank = (v) => v == null || String(v).trim() === '';
const num = (v) => (v == null ? NaN : Number(v));

// Dem "tieng" giong ai/app/core/text_utils.py count_words: tach theo khoang trang, bo dau cau dung rieng;
// token {NVx} tinh la 1 tieng.
export const countWords = (text) =>
  String(text ?? '').split(/\s+/).filter((p) => /\{NV\d+\}/.test(p) || /[\p{L}\p{N}]/u.test(p)).length;

/** Gioi han mac dinh = limits.question_max_words cua seed (AI tu choi cau hoi dai hon). */
export const DEFAULT_QUESTION_MAX_WORDS = 15;

/** Tra ve danh sach ten truong con thieu / sai (rong = day du). */
const missingFields = (format, v, { questionMaxWords = DEFAULT_QUESTION_MAX_WORDS } = {}) => {
  const missing = [];
  // page_setup / hint_guidance khong con bat buoc: AI tu suy ra (spec family-story §4.2).
  for (const f of ['questionFrame', 'rationale']) if (blank(v[f])) missing.push(f);
  // Khung cau hoi gan nhu thanh cau hoi that cho be -> qua dai thi AI sinh loi CHECKPOINT_TEXT_TOO_LONG.
  // Cac *Desc la mo ta huong dan cho AI (khong phai chu be doc) nen khong gioi han theo option_max_words.
  const qWords = countWords(v.questionFrame);
  if (qWords > questionMaxWords) missing.push(`questionFrame (${qWords} tiếng, tối đa ${questionMaxWords})`);
  const prompts = (v.parentPrompts ?? []).filter((p) => !blank(p));
  if (prompts.length < 1 || prompts.length > 3) missing.push('parentPrompts (1-3 câu)');

  if (format === 'emotion_pick') {
    if ((v.allowedEmotions ?? []).some((e) => !EMOTIONS.includes(e))) missing.push('allowedEmotions (chỉ happy, sad, angry, scared, neutral)');
  } else if (format === 'single_correct') {
    for (const f of ['correctDesc', 'distractorDesc']) if (blank(v[f])) missing.push(f);
  } else if (format === 'role_choice') {
    for (const r of ROLES) if (blank(v[`${r}Desc`])) missing.push(`${r}Desc`);
    for (const r of ROLES) {
      const s = num(v[`${r}Score`]);
      if (Number.isNaN(s) || s < 0 || s > 1) missing.push(`${r}Score (0-1)`);
    }
    const c = num(v.constructiveScore);
    if (!Number.isNaN(c) && ROLES.slice(1).some((r) => num(v[`${r}Score`]) >= c)) missing.push('constructiveScore (phải lớn nhất)');
  }
  return missing;
};

/**
 * Gia tri dien san cho ban nhap dau tien cua mau moi (spec family-story §4.2): diem vai 1 / 0,5 / 0
 * (role_choice), cam xuc cho phep = ca 5 (emotion_pick), can cu = trang CASEL.
 */
export const draftDefaults = (format, referenceUrl) => ({
  ...(format === 'role_choice' && { constructiveScore: 1, avoidantScore: 0.5, impulsiveScore: 0 }),
  ...(format === 'emotion_pick' && { allowedEmotions: [...EMOTIONS] }),
  referenceUrl,
});

/** Nem 422 liet ke cac truong thieu neu phien ban chua du de ban hanh. `limits.questionMaxWords` tu platform_settings. */
export const assertVersionComplete = (format, version, limits) => {
  const missing = missingFields(format, version ?? {}, limits);
  if (missing.length) {
    throw new ApiError(StatusCodes.UNPROCESSABLE_ENTITY, `Chưa đủ để ban hành, thiếu hoặc sai: ${missing.join(', ')}.`, missing);
  }
};

/** emotion_pick -> emotion_other (co doi tuong) | emotion_self; single_correct -> perspective; role_choice -> problem_solving. */
export const checkpointTypeFor = (format, needsTarget) => {
  if (format === 'emotion_pick') return needsTarget ? 'emotion_other' : 'emotion_self';
  if (format === 'single_correct') return 'perspective';
  return 'problem_solving';
};

/**
 * Diem 0..1 cua mot cau tra loi. Dang tra loi lay tu `version.answerFormat`, neu khong co thi tu
 * `version.template.answerFormat`. role_choice -> diem theo vai (Decimal ep Number); dang khac -> correct ? 1 : 0.
 */
export const scoreFor = (version, { correct, role } = {}) => {
  const format = version.answerFormat ?? version.template?.answerFormat;
  if (format === 'role_choice') {
    if (!ROLES.includes(role)) throw new Error(`scoreFor: role_choice cần role hợp lệ (${ROLES.join(', ')}), nhận "${role}"`);
    return Number(version[`${role}Score`]);
  }
  return correct ? 1 : 0;
};
