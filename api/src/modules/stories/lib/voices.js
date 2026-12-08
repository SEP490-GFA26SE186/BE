// Giong doc theo truyen (2026-12-08): 6 giong 3 mien x nam/nu. Ham thuan, khong DB.
//
// Truyen luu MA giong (`stories.voice`, vd `southern_female`); ten preset VieNeu gui cho ai/ lay qua
// bang doi chieu (platform_settings `tts.voices`, thieu thi dung VOICE_PRESETS). Truyen chua chon
// (voice null) dung giong mac dinh `tts.voice` — giu nguyen van tay audio cua truyen cu.
// Van tay clip tinh theo TEN preset (lib/narration.js): doi ma giong / doi bang doi chieu deu lam
// truyen phai doc lai.

export const VOICE_OPTIONS = [
  { code: 'northern_female', region: 'north', gender: 'female', label: 'Giọng miền Bắc · Nữ' },
  { code: 'northern_male', region: 'north', gender: 'male', label: 'Giọng miền Bắc · Nam' },
  { code: 'central_female', region: 'central', gender: 'female', label: 'Giọng miền Trung · Nữ' },
  { code: 'central_male', region: 'central', gender: 'male', label: 'Giọng miền Trung · Nam' },
  { code: 'southern_female', region: 'south', gender: 'female', label: 'Giọng miền Nam · Nữ' },
  { code: 'southern_male', region: 'south', gender: 'male', label: 'Giọng miền Nam · Nam' },
];

export const VOICE_CODES = VOICE_OPTIONS.map((v) => v.code);

/** Preset VieNeu v3 Turbo mac dinh cho tung ma (uu tien phong cach ke chuyen; mien Trung chi co "tu nhien"). */
export const VOICE_PRESETS = {
  northern_female: 'Ngọc Linh',
  northern_male: 'Thiện Minh',
  central_female: 'Ngọc Trân',
  central_male: 'Quang Sơn',
  southern_female: 'Kim Thanh',
  southern_male: 'Đức Trí',
};

/** Key ui_audio_assets cua doan nghe thu moi giong (scripts/seed-voice-samples.js). */
export const voiceSampleKey = (code) => `voice_sample.${code}`;

export const isVoiceCode = (code) => VOICE_CODES.includes(code);

const clean = (s) => (typeof s === 'string' ? s.trim() : '');

/**
 * Bang doi chieu ma -> preset: gia tri trong setting `tts.voices` (chi nhan ma hop le, chuoi khac rong)
 * de len VOICE_PRESETS.
 */
export function voicePresets(setting) {
  const out = { ...VOICE_PRESETS };
  if (setting && typeof setting === 'object' && !Array.isArray(setting)) {
    for (const code of VOICE_CODES) if (clean(setting[code])) out[code] = clean(setting[code]);
  }
  return out;
}

/**
 * Ten preset gui cho ai/ cua mot truyen. Ma null / khong hop le -> giong mac dinh. '' = thieu cau hinh
 * (nguoi goi quyet: trang chi tiet bao thieu audio, luc dua di doc thi 500).
 */
export function resolveVoice(code, { defaultVoice, presets }) {
  if (isVoiceCode(code)) return presets[code];
  return clean(defaultVoice);
}
