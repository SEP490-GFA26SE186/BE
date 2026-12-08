/**
 * Doc san doan nghe thu cho 6 giong (stories/lib/voices.js), luu vao ui_audio_assets key
 * `voice_sample.<ma>` — GET /stories/voices tra kem sampleUrl. Goi thang ai/ (TTS), nen phai chay o noi
 * co AI_SERVICE_URL + INTERNAL_TOKEN — container worker:
 *
 *   docker compose exec worker node scripts/seed-voice-samples.js          # chi doc giong moi / da doi preset
 *   docker compose exec worker node scripts/seed-voice-samples.js --force  # doc lai tat ca
 *
 * Khong tinh credit. Doi preset cua mot ma (platform_settings tts.voices) roi chay lai.
 */
import crypto from 'node:crypto';
import { prisma } from '../src/config/index.js';
import { callAi } from '../src/clients/aiClient.js';
import { AI_JOB } from '../src/queues/ai.jobs.js';
import { loadVoice } from '../src/modules/stories/stories.narration.store.js';
import { VOICE_CODES, voiceSampleKey } from '../src/modules/stories/lib/voices.js';

export const SAMPLE_TEXT =
  'Ngày xửa ngày xưa, có một bạn nhỏ rất thích nghe kể chuyện. Mình cùng đọc truyện nhé!';

async function main() {
  const force = process.argv.includes('--force');
  const keys = VOICE_CODES.map(voiceSampleKey);
  const existing = new Map(
    (await prisma.uiAudioAsset.findMany({ where: { key: { in: keys }, lang: 'vi' } })).map((r) => [r.key, r]),
  );
  let done = 0;
  for (const code of VOICE_CODES) {
    const key = voiceSampleKey(code);
    const voice = await loadVoice(prisma, code);
    // textContent ghi kem preset: doi preset cua ma -> doc lai.
    const textContent = `[${voice}] ${SAMPLE_TEXT}`;
    if (!force && existing.get(key)?.textContent === textContent) continue;
    const tag = crypto.createHash('sha256').update(`${voice}\n${SAMPLE_TEXT}`).digest('hex').slice(0, 12);
    const res = await callAi(AI_JOB.NARRATION, {
      request_id: `${key.replace(/[^A-Za-z0-9_-]/g, '_')}-${tag}`,
      storage_prefix: 'ui-audio/vi',
      text: SAMPLE_TEXT,
      voice_id: voice,
    });
    await prisma.uiAudioAsset.upsert({
      where: { key_lang: { key, lang: 'vi' } },
      create: { key, lang: 'vi', textContent, audioKey: res.audio_key },
      update: { textContent, audioKey: res.audio_key },
    });
    done += 1;
    console.log(`✓ ${key} = ${voice} (${res.duration_seconds}s)`);
  }
  console.log(`voice samples: doc ${done}, giu nguyen ${VOICE_CODES.length - done}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
