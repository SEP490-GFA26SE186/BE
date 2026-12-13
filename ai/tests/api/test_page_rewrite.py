"""POST /v1/story/rewrite-page (page-rewrite spec 5.1) and its validator."""

import json
from pathlib import Path

from app.core.validator.rewrite_rules import validate_rewrite
from app.schemas.llm import LlmRewriteOutput
from app.schemas.rewrite import PageRewriteRequest
from tests.conftest import TOKEN

H = {"X-Internal-Token": TOKEN}
URL = "/v1/story/rewrite-page"
SAMPLES = Path(__file__).resolve().parents[2] / "docs" / "samples"


def _body(**over):
    body = json.loads((SAMPLES / "page_rewrite_request.json").read_text(encoding="utf-8"))
    body.update(over)
    return body


def _req(**over) -> PageRewriteRequest:
    return PageRewriteRequest.model_validate(_body(**over))


def _codes(issues) -> list[str]:
    return [i.code for i in issues]


# ---- API ----


def test_mock_ok_returns_text(client) -> None:
    r = client.post(URL, json=_body(), headers=H)
    assert r.status_code == 200, r.text
    b = r.json()
    assert set(b) == {"request_id", "status", "text", "reason", "warnings", "usage",
                      "provider", "model", "prompt_version"}
    assert b["status"] == "ok" and "{NV1}" in b["text"] and b["reason"] is None
    assert b["prompt_version"] == "rewrite_page.v1.1"
    assert b["usage"]["attempts"] == 1


def test_mock_refuses(client) -> None:
    r = client.post(URL, json=_body(instruction="cho bé thích bắn súng __refuse"), headers=H)
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["status"] == "refused" and b["text"] is None and b["reason"]


def test_force_invalid_output_once_retries(client) -> None:
    r = client.post(URL, json=_body(__force="INVALID_OUTPUT_ONCE"), headers=H)
    assert r.status_code == 200, r.text
    assert r.json()["usage"]["attempts"] == 2


def test_force_output_invalid(client) -> None:
    r = client.post(URL, json=_body(__force="OUTPUT_INVALID"), headers=H)
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "OUTPUT_INVALID"


def test_forbidden_term_in_instruction(client) -> None:
    r = client.post(URL, json=_body(instruction="Cho Bin xin lỗi bạn"), headers=H)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "FORBIDDEN_TERM_DETECTED"


def test_target_order_unknown(client) -> None:
    r = client.post(URL, json=_body(target_order=9), headers=H)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "INVALID_INPUT"


def test_instruction_too_long(client) -> None:
    r = client.post(URL, json=_body(instruction="a" * 301), headers=H)
    assert r.status_code == 422


# ---- validator ----

_OK_TEXT = (
    "{NV2} bước tới gần và hỏi nhỏ xem mình chơi cùng được không. "
    "{NV1} đứng im, hai tay nắm chặt, mặt đỏ bừng lên. Chiếc xe vẫn nằm trên bàn."
)


def test_valid_text_has_no_issue() -> None:
    assert validate_rewrite(_req(), LlmRewriteOutput(status="ok", text=_OK_TEXT)) == []


def test_unknown_token() -> None:
    out = LlmRewriteOutput(status="ok", text=_OK_TEXT + " {NV9} cũng tới.")
    assert "REWRITE_UNKNOWN_TOKEN" in _codes(validate_rewrite(_req(), out))


def test_length_out_of_range() -> None:
    assert "REWRITE_LENGTH" in _codes(
        validate_rewrite(_req(), LlmRewriteOutput(status="ok", text="{NV1} ngồi im."))
    )
    long_text = " ".join(["{NV1} đẩy xe chạy vòng quanh bàn."] * 15)
    assert "REWRITE_LENGTH" in _codes(
        validate_rewrite(_req(), LlmRewriteOutput(status="ok", text=long_text))
    )


def test_blocked_keyword() -> None:
    out = LlmRewriteOutput(status="ok", text=_OK_TEXT + " {NV2} định đánh bạn.")
    assert "BLOCKED_KEYWORD_BLOCK" in _codes(validate_rewrite(_req(), out))


def test_emotion_spoiled_before_emotion_question() -> None:
    out = LlmRewriteOutput(status="ok", text=_OK_TEXT + " {NV1} thấy rất giận.")
    assert "REWRITE_EMOTION_SPOILED" in _codes(validate_rewrite(_req(), out))
    # Page 3 is not right before an emotion question: naming the emotion is fine there.
    assert "REWRITE_EMOTION_SPOILED" not in _codes(validate_rewrite(_req(target_order=3), out))


def test_refused_needs_reason_and_status_must_be_known() -> None:
    assert _codes(validate_rewrite(_req(), LlmRewriteOutput(status="refused"))) == [
        "REWRITE_REFUSE_NO_REASON"
    ]
    assert _codes(validate_rewrite(_req(), LlmRewriteOutput(status="maybe", text="x"))) == [
        "REWRITE_STATUS_INVALID"
    ]
    assert _codes(validate_rewrite(_req(), LlmRewriteOutput(status="ok"))) == ["REWRITE_EMPTY_TEXT"]


def test_long_sentence_is_only_a_warning() -> None:
    long_sentence = (
        "{NV2} bước tới gần bàn rồi nhẹ nhàng hỏi xem mình có thể cùng chơi chiếc xe cứu hỏa "
        "màu đỏ thật đẹp đó không. {NV1} đứng im, hai tay nắm chặt."
    )
    issues = validate_rewrite(_req(), LlmRewriteOutput(status="ok", text=long_sentence))
    assert [(i.code, i.severity.value) for i in issues] == [("REWRITE_SENTENCE_TOO_LONG", "warn")]
