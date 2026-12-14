// Gui email: Brevo thanh cong / loi, che do test khong bao gio gui that. `fetch` duoc gia lap, khong goi mang.
import '../integration/_db.js';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const { env } = await import('../../src/config/index.js');
const { sendEmail, sendVerificationEmail, sendPasswordResetEmail } = await import('../../src/services/email.service.js');
const realFetch = globalThis.fetch;
const saved = { nodeEnv: env.nodeEnv, apiKey: env.brevo.apiKey };

afterEach(() => {
  globalThis.fetch = realFetch;
  env.nodeEnv = saved.nodeEnv;
  env.brevo.apiKey = saved.apiKey;
});

function fakeBrevo(response) {
  const calls = [];
  env.nodeEnv = 'development';
  env.brevo.apiKey = 'khoa-gia';
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), key: init.headers['api-key'] });
    return response;
  };
  return calls;
}
const ok = { ok: true, json: async () => ({ messageId: 'm1' }) };

test('NODE_ENV=test: khong goi mang du da co khoa Brevo', async () => {
  const calls = fakeBrevo(ok);
  env.nodeEnv = 'test';
  assert.deepEqual(await sendEmail({ to: 'a@test.vn', subject: 's' }), { mocked: true, to: 'a@test.vn', subject: 's' });
  assert.equal(calls.length, 0);
});

test('Brevo: gui dung nguoi nhan; mail xac thuc / khoi phuc mat khau mang ma va thoi han', async () => {
  const calls = fakeBrevo(ok);
  await sendVerificationEmail('a@test.vn', 'MA-XAC-THUC', 'Mẹ Lan');
  await sendPasswordResetEmail('a@test.vn', 'MA-KHOI-PHUC');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body.to, [{ email: 'a@test.vn', name: 'Mẹ Lan' }]);
  assert.match(calls[0].body.textContent, /MA-XAC-THUC[\s\S]*24 giờ/);
  assert.match(calls[1].body.textContent, /MA-KHOI-PHUC[\s\S]*1 giờ/);
});

test('Brevo tu choi (sender chua xac thuc), khong co SMTP -> nem loi, khong gia vo da gui', { skip: Boolean(env.email.smtp.host && env.email.smtp.auth.user) }, async () => {
  fakeBrevo({ ok: false, status: 401, statusText: 'Unauthorized', json: async () => ({ message: 'Key not found' }) });
  await assert.rejects(sendEmail({ to: 'a@test.vn', subject: 's', text: 't' }), /Key not found/);
});
