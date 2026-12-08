import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_CODES,
  VOICE_PRESETS,
  isVoiceCode,
  resolveVoice,
  voicePresets,
  voiceSampleKey,
} from '../../src/modules/stories/lib/voices.js';

test('6 ma giong, moi ma co preset mac dinh', () => {
  assert.equal(VOICE_CODES.length, 6);
  for (const code of VOICE_CODES) assert.ok(VOICE_PRESETS[code], code);
  assert.ok(isVoiceCode('central_male'));
  assert.ok(!isVoiceCode('Kim Thanh'));
  assert.equal(voiceSampleKey('southern_male'), 'voice_sample.southern_male');
});

test('voicePresets: setting de len mac dinh, bo ma la / gia tri rong', () => {
  const p = voicePresets({ central_male: ' Quang Sơn 2 ', northern_male: '  ', bogus: 'X' });
  assert.equal(p.central_male, 'Quang Sơn 2');
  assert.equal(p.northern_male, VOICE_PRESETS.northern_male);
  assert.equal(p.bogus, undefined);
  assert.deepEqual(voicePresets(null), VOICE_PRESETS);
  assert.deepEqual(voicePresets(['x']), VOICE_PRESETS);
});

test('resolveVoice: ma hop le -> preset; null / ma la -> mac dinh; thieu cau hinh -> rong', () => {
  const cfg = { defaultVoice: ' Kim Thanh ', presets: VOICE_PRESETS };
  assert.equal(resolveVoice('central_female', cfg), 'Ngọc Trân');
  assert.equal(resolveVoice(null, cfg), 'Kim Thanh');
  assert.equal(resolveVoice('old_value', cfg), 'Kim Thanh');
  assert.equal(resolveVoice(null, { defaultVoice: undefined, presets: VOICE_PRESETS }), '');
});
