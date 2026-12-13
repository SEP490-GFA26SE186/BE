# Nhờ AI sửa một trang — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phụ huynh bấm "Nhờ AI sửa trang này", gõ yêu cầu, AI viết lại đúng một trang truyện AI (hoặc từ chối yêu cầu lạc đề); 5 lượt miễn phí/ngày, sau đó mua gói 5 lượt = 1 credit; nhắc nhẹ trang trước điểm dừng lệch nhiều so với bản AI.

**Architecture:** `ai/` thêm `POST /v1/story/rewrite-page` theo đúng khuôn `analyze` (guard → prompt → structured output → validator → retry 1 lần). `api/` gọi đồng bộ qua `aiClient` (job `page_rewrite`), đếm lượt bằng `ai_requests`, mua gói bằng một `ai_requests` `page_rewrite_pack` + hold/consume credit. Web đổ chữ gợi ý vào ô soạn thảo, phụ huynh tự Lưu.

**Tech Stack:** Python 3.12 FastAPI Pydantic v2 pytest · Node 22 Express 5 Prisma 6 Zod node:test · React + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-13-ai-page-rewrite-design.md`

## Global Constraints

- Chữ gửi AI luôn dạng token `{NVx}`; không gửi tên thật; log chỉ id / mã / số đếm.
- Message lỗi cho người dùng tiếng Việt; comment code JS tiếng Việt không dấu, Python tiếng Anh.
- `limits.page_rewrite_per_day` = 5, `limits.page_rewrite_pack_size` = 5, `ai_cost.page_rewrite_pack` = 1.
- Ngày tính theo giờ VN (0h UTC+7).
- Đổi API → cập nhật swagger cùng lần; DBML + schema.prisma + migration `ALTER TYPE ... ADD VALUE IF NOT EXISTS`.
- Không chạy `migrate dev`; migration viết tay.
- Chỉ truyện `length <> 'custom'`.

## Review Focus

1. Yêu cầu chứa tên bé ngoài truyện / từ khoá chặn → 422 trước khi tạo `ai_requests` (không mất lượt) — test ở Task 4.
2. AI trả chữ có tên mới / đổi tên nhân vật → 502, không tính lượt — test ở Task 4 (callAi giả trả chữ đổi tên).
3. Bấm đúp "Mua thêm" → chỉ trừ 1 credit (409 lần 2) — test ở Task 5.
4. Hết lượt nhưng vẫn gọi rewrite → 429 kèm `pageRewrite` — test ở Task 4.
5. Trang trống (contentText null, không gửi currentText) → 422 "Trang chưa có chữ để sửa" — test ở Task 4.

---

### Task 1: `ai/` endpoint rewrite-page

**Files:**
- Create: `ai/app/schemas/rewrite.py`, `ai/app/core/rewrite.py`, `ai/app/core/validator/rewrite_rules.py`, `ai/app/prompts/rewrite_page.v1.md`, `ai/docs/samples/page_rewrite_request.json`, `ai/tests/api/test_page_rewrite.py`
- Modify: `ai/app/schemas/llm.py` (thêm `LlmRewriteOutput`), `ai/app/core/prompt.py` (load + `render_rewrite_prompt`, `render_rewrite_retry_turn`), `ai/app/api/v1/story.py`, `ai/app/providers/llm/base.py` (frame union), `ai/app/providers/llm/mock.py` (`build_valid_rewrite`), `ai/docs/05-api-contract.md`

**Interfaces — Produces (contract với Node):**
- Request `PageRewriteRequest(ForceableRequest)`: `request_id: str`, `age_min/age_max: PositiveInt`, `tone: Literal["gentle","playful"]`, `context: RewriteContext{ topic_title: str|None, guidance: str|None, moment: str|None, seed_event: str|None, sub_skills: list[SubSkillIn] }`, `characters: list[CharacterIn]` (đúng 1 is_main), `pages: list[RewritePage{order:int>0, text:str}]` (order duy nhất), `target_order: int` (phải có trong pages, text trang đích có thể rỗng? — không: min_length 1), `checkpoints: list[RewriteCheckpoint{ after_order:int, type: CheckpointType, question: str|None, answer_emotion: Emotion|None, target: Token|None, options: list[RewriteOption{text:str, role: ProblemSolvingRole|None, is_correct: bool|None}] }]`, `instruction: str (1..300)`, `limits: RewriteLimits{ page_min_words, page_max_words, sentence_max_words }` (PositiveInt, không default), `forbidden_terms: list[str]`, `blocked_keywords: list[BlockedKeyword]`.
- Response `PageRewriteResponse`: `request_id, status: Literal["ok","refused"], text: str|None, reason: str|None, warnings: list[str], usage: Usage, provider: str, model: str|None, prompt_version: str`.
- LLM output `LlmRewriteOutput{ status: str, text: str|None=None, reason: str|None=None }`.

- [ ] **Step 1: Test API** `ai/tests/api/test_page_rewrite.py` theo mẫu `test_story_analyze.py`:
  - `test_mock_ok_returns_text`: 200, `status == "ok"`, `text` chứa `{NV1}`, `usage.attempts == 1`, keys đúng như Response.
  - `test_refuse_force`: body `instruction` chứa `"__refuse"` → mock trả refused, `status == "refused"`, `reason` khác rỗng, `text is None`.
  - `test_force_invalid_output_once_retries` → attempts 2; `test_force_output_invalid` → 502 `OUTPUT_INVALID`.
  - `test_forbidden_term_in_instruction` → 422 `FORBIDDEN_TERM_DETECTED` (instruction chứa một `forbidden_terms`).
  - `test_target_order_unknown` → 422 `INVALID_INPUT`.
- [ ] **Step 2: Unit validator** trong cùng file: `validate_rewrite` trả issue `REWRITE_UNKNOWN_TOKEN` khi text có `{NV9}`; `REWRITE_LENGTH` khi < min hoặc > max×1.1; `BLOCKED_KEYWORD_BLOCK`; `REWRITE_EMOTION_SPOILED` khi trang đích có checkpoint `after_order == target_order` loại emotion_* và text chứa từ `emotion_lexicon[answer_emotion]`; `REWRITE_REFUSE_NO_REASON` khi refused mà reason rỗng; `REWRITE_STATUS_INVALID` khi status ngoài ok/refused; `REWRITE_EMPTY_TEXT` khi ok mà text rỗng. Câu dài hơn `sentence_max_words` chỉ là WARN (vào `warnings`).
- [ ] **Step 3: Chạy** `cd ai && python -m pytest tests/api/test_page_rewrite.py -q` → FAIL (chưa có module).
- [ ] **Step 4: Cài đặt** schema / validator / prompt / core `rewrite_page(req, llm, settings) -> PageRewriteResponse` (chép cấu trúc `analyze_story`: `_guard_request` quét `instruction` + `pages[].text` + `characters[].description` bằng `assert_no_forbidden_terms`; cap token = (page_max_words + 80) × tokens_per_word × 1.3); route `POST /v1/story/rewrite-page` với dependency chặn `__force`; mock: refused khi instruction chứa `"__refuse"`, còn lại trả text = chữ trang đích hiện tại (đủ độ dài) bỏ từ khoá block.
- [ ] **Step 5: Chạy** cả bộ `python -m pytest -q` → PASS; `ruff check app tests` sạch.
- [ ] **Step 6:** cập nhật `ai/docs/05-api-contract.md` + sample request.

### Task 2: `api/` dữ liệu, cài đặt, client

**Files:**
- Create: `api/prisma/migrations/20261213010000_page_rewrite/migration.sql`
- Modify: `api/prisma/schema.prisma`, `docs/db/schema_rev8.dbml`, `api/prisma/seed_platform_settings.js`, `api/src/modules/admin/lib/settingsRegistry.js`, `api/src/queues/ai.jobs.js` (`PAGE_REWRITE: 'page_rewrite'`, `PAGE_REWRITE_PACK: 'page_rewrite_pack'`), `api/src/clients/aiClient.js` (JOB_CONFIG `page_rewrite` → `/v1/story/rewrite-page`, 60_000), `api/src/config/env.js` (`AI_TIMEOUT_MS_PAGE_REWRITE`), `docs/contracts/ai-service.md`

- [ ] **Step 1:** migration: `ALTER TYPE "ai_request_type" ADD VALUE IF NOT EXISTS 'page_rewrite'; ... 'page_rewrite_pack'; ALTER TABLE "story_pages" ADD COLUMN "ai_rewrite_text" TEXT;` + Prisma field `aiRewriteText String? @map("ai_rewrite_text")`.
- [ ] **Step 2:** `npx prisma migrate deploy` + `npm run db:generate` trên DB test; `node --check`; load app OK.

### Task 3: Nhắc lệch (`drift`) + `aiOriginalText` trong chi tiết truyện

**Files:** Create `api/src/modules/stories/lib/drift.js`, `api/tests/lib/drift.test.js`; Modify `api/src/modules/stories/lib/renameGuard.js` (export `wordSimilarity(base, text): number` = LCS từ / số từ base, base rỗng → 1), `lib/storyFormat.js` (page thêm `aiOriginalText`, `drift`).

**Interfaces — Produces:** `pageDrift({ aiOriginalText, aiRewriteText, contentText }, beforeCheckpoint: boolean): boolean` — true khi beforeCheckpoint && aiOriginalText && contentText && max(sim(orig), sim(rewrite)) < 0.5.

- [ ] Test: không trước điểm dừng → false; chữ giống bản gốc → false; khác hẳn → true; khác bản gốc nhưng giống `aiRewriteText` → false; contentText null → false.
- [ ] Cài, chạy `node --test tests/lib/drift.test.js tests/lib/renameGuard.test.js` → PASS.

### Task 4: `POST /stories/:id/pages/:pageId/rewrite` + `GET /stories/page-rewrite/quota`

**Files:** Create `api/src/modules/stories/stories.rewrite.service.js`, `api/tests/integration/stories.rewrite.test.js`; Modify `stories.routes.js`, `stories.controller.js`, `stories.validation.js`, `src/docs/paths/stories.paths.js`.

**Interfaces — Produces:**
- `loadRewriteQuota(db, userId, now) -> { freePerDay, packSize, packCost, remaining }` (export, Task 5 dùng).
- `rewritePage(user, storyId, pageId, { instruction, currentText }, { callAi, now }) -> { status:'ok', text, pageRewrite } | { status:'refused', reason, pageRewrite }`.
- Route `/page-rewrite/quota` khai báo **trước** `/:id`, `authorize('parent')`.

- [ ] Test (callAi tiêm qua tham số service, gọi service trực tiếp như test analysis; HTTP chỉ cho validation/quota):
  - ok → `text` đã thay tên thật ("Bin"), `ai_requests` `page_rewrite` succeeded, `story_pages.ai_rewrite_text` = text token, `remaining` 4.
  - refused → status refused, reason detokenize, request succeeded, `remaining` 4.
  - AI trả chữ đổi tên ("Tí" thay `{NV1}`) → ApiError 502, request failed, `remaining` vẫn 5.
  - instruction chứa "Na" (con ngoài truyện) → 422, không có `ai_requests`.
  - truyện custom → 422; đã dùng 5 lượt (tạo sẵn 5 request succeeded hôm nay) → 429 kèm `errors`/data `pageRewrite`.
  - trang trống không currentText → 422.
  - payload gửi AI: `checkpoints[].options` có `is_correct`, `target_order` đúng, `pages[target].text` = currentText đã token hoá.
- [ ] Cài theo khuôn `stories.analysis.service.js` (aiBlockedUntil, keyword violation, classifyFailure, cập nhật usage); dữ liệu ngữ cảnh lấy như `stories.generation.store.js` (topic/family, appearance, tuổi). Swagger 2 endpoint.
- [ ] `node --test tests/integration/stories.rewrite.test.js` với env DB test → PASS.

### Task 5: `POST /stories/page-rewrite/packs`

**Files:** Modify `stories.rewrite.service.js` (`buyRewritePack(user, { now }) -> { pageRewrite, creditBalance }`), routes/controller, swagger; test trong `stories.rewrite.test.js`.

- [ ] Test: còn lượt → 409; hết lượt + đủ credit → 201, ví -1, `remaining` 5, ledger có `credit_hold` -1 và `credit_consume`; gọi lần 2 ngay → 409; không đủ credit → 402, không tạo request.
- [ ] Cài: transaction, `SELECT ... FROM wallets WHERE user_id = ... FOR UPDATE` trước khi đếm; `holdCredit` + `consumeCredit` (creditLedger).
- [ ] Chạy test → PASS; `npm test` toàn bộ → PASS.

### Task 6: Web

**Files:** Modify `Web/src/services/storyService.js` (`rewritePage`, `getRewriteQuota`, `buyRewritePack`), `Web/src/hooks/useStudio.js` (`useRewriteQuota`, `useRewritePage`, `useBuyRewritePack`; mua xong invalidate quota + ví), `Web/src/components/parent/studio/PageEditor.jsx` (nút + khung yêu cầu + khôi phục bản AI + dòng nhắc drift), `Web/src/pages/parent/studio/StoryEditorPage.jsx` (truyền quota / `isAi`; xác nhận Hoàn tất khi còn trang drift).

- [ ] Cài; `npx eslint src --quiet`, `npx vitest run`, `npm run build` → sạch.
- [ ] Kiểm tay trên local (provider mock của `ai/` nếu có, hoặc thật): gợi ý đổ vào ô, từ chối hiện lý do, hết lượt hiện nút mua.
