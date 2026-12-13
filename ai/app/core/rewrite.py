"""Page rewrite orchestrator (page-rewrite spec 5.1): guard -> prompt -> call -> parse ->
validate, with at most one internal retry carrying the issue list (same shape as
`analyze_story`). WARN issues are accepted and returned in `warnings`.
"""

import logging
import math
import time
from dataclasses import dataclass

from pydantic import ValidationError

from app.config import Settings
from app.core.guards import assert_no_forbidden_terms
from app.core.prompt import (
    REWRITE_PROMPT_VERSION,
    render_rewrite_prompt,
    render_rewrite_retry_turn,
)
from app.core.story import request_max_output_tokens, retry_text_cap
from app.core.usage import UsageAccumulator
from app.core.validator import Issue, Severity
from app.core.validator.rewrite_rules import validate_rewrite
from app.errors import AiError
from app.providers.llm.base import LLMProvider, LLMResult, StoryLLMCall, Turn
from app.schemas.common import Usage
from app.schemas.llm import LlmRewriteOutput
from app.schemas.rewrite import PageRewriteRequest, PageRewriteResponse

logger = logging.getLogger(__name__)

_TOKEN_SAFETY_FACTOR = 1.3
# Words outside the page text: the reason and the JSON keys.
_OVERHEAD_WORDS = 80

# Vietnamese on purpose: retry prompt / returned to Node (spec 7.2).
_TRUNCATED_DETAIL = "JSON bị cắt giữa chừng vì quá dài; viết gọn hơn, trả lại TOÀN BỘ JSON."
_SCHEMA_INVALID_DETAIL = (
    "Kết quả không phải JSON hợp lệ theo schema đã yêu cầu; trả lại TOÀN BỘ JSON đúng schema."
)
_OUTPUT_INVALID_MESSAGE = "Output sửa trang của AI không hợp lệ."


def estimate_rewrite_max_output_tokens(req: PageRewriteRequest, settings: Settings) -> int:
    words = req.limits.page_max_words + _OVERHEAD_WORDS
    return math.ceil(round(words * settings.tokens_per_word * _TOKEN_SAFETY_FACTOR, 6))


def _guard_request(req: PageRewriteRequest) -> None:
    # Fields the parent typed: the instruction, the page texts (they may have been edited by
    # hand) and the character descriptions.
    texts: dict[str, str | None] = {"instruction": req.instruction}
    for page in req.pages:
        texts[f"pages[{page.order}].text"] = page.text
    for i, character in enumerate(req.characters, start=1):
        texts[f"characters[{i}].description"] = character.description
    assert_no_forbidden_terms(texts, req.forbidden_terms)


def _blank_to_none(value: str | None) -> str | None:
    return value.strip() if value is not None and value.strip() else None


@dataclass(frozen=True)
class _Attempt:
    raw: str
    output: LlmRewriteOutput | None
    issues: list[Issue]

    @property
    def blocking(self) -> list[Issue]:
        return [i for i in self.issues if i.severity is not Severity.WARN]

    @property
    def codes(self) -> list[str]:
        return [issue.code for issue in self.issues]


def _parse_issue(code: str, detail: str) -> Issue:
    return Issue(code=code, target_id=None, detail=detail, severity=Severity.RETRY)


def _check(req: PageRewriteRequest, result: LLMResult) -> _Attempt:
    if result.finish_reason == "MAX_TOKENS":
        return _Attempt(result.text, None, [_parse_issue("OUTPUT_TRUNCATED", _TRUNCATED_DETAIL)])
    try:
        output = LlmRewriteOutput.model_validate_json(result.text)
    except ValidationError:
        issue = _parse_issue("OUTPUT_SCHEMA_INVALID", _SCHEMA_INVALID_DETAIL)
        return _Attempt(result.text, None, [issue])
    output = output.model_copy(update={
        "status": output.status.strip().lower(),
        "text": _blank_to_none(output.text),
        "reason": _blank_to_none(output.reason),
    })
    return _Attempt(result.text, output, validate_rewrite(req, output))


def _retry_contents(prompt: str, first: _Attempt) -> list[Turn]:
    fix_up = render_rewrite_retry_turn(first.issues)
    if not first.raw.strip():
        return [Turn(role="user", text=f"{prompt}\n\n{fix_up}")]
    return [
        Turn(role="user", text=prompt),
        Turn(role="model", text=first.raw),
        Turn(role="user", text=fix_up),
    ]


async def rewrite_page(
    req: PageRewriteRequest, llm: LLMProvider, settings: Settings
) -> PageRewriteResponse:
    """Attempt 1 without blocking issues -> accept; else retry once with the issue list; still
    blocking -> OUTPUT_INVALID. Usage sums every call."""
    started = time.monotonic()
    _guard_request(req)  # before any LLM call
    prompt = render_rewrite_prompt(req)
    text_cap = estimate_rewrite_max_output_tokens(req, settings)
    acc = UsageAccumulator()
    attempts: list[_Attempt] = []

    def elapsed_ms() -> int:
        return int((time.monotonic() - started) * 1000)

    def usage() -> Usage:
        return acc.to_usage(llm.name, llm.model, elapsed_ms(), settings)

    def log(outcome: str) -> None:
        # ids, counts, codes and tokens only - never the instruction or the page text.
        logger.info(
            "rewrite %s %s: pages=%d target=%d attempts=%d codes=%s tokens=%d/%d latency_ms=%d",
            req.request_id, outcome, len(req.pages), req.target_order, acc.attempts,
            [a.codes for a in attempts], acc.input_tokens, acc.output_tokens, elapsed_ms(),
        )

    async def run(contents: list[Turn], cap: int, temperature: float | None) -> _Attempt:
        call = StoryLLMCall(
            frame=req,
            contents=contents,
            response_schema=LlmRewriteOutput,
            max_output_tokens=request_max_output_tokens(cap, settings),
            temperature=temperature,
        )
        acc.start_call()
        try:
            result = await llm.generate_story(call)
        except AiError as error:
            if error.call_tokens is not None:
                acc.add_response(*error.call_tokens)
            if acc.has_response:
                error.usage = usage()
            log(f"failed {error.code}")
            raise
        acc.add_response(result.input_tokens, result.output_tokens)
        attempt = _check(req, result)
        attempts.append(attempt)
        return attempt

    accepted = await run([Turn(role="user", text=prompt)], text_cap, settings.llm_temperature)
    if accepted.blocking:
        truncated = "OUTPUT_TRUNCATED" in accepted.codes
        accepted = await run(
            _retry_contents(prompt, accepted),
            retry_text_cap(text_cap, settings) if truncated else text_cap,
            settings.llm_retry_temperature,
        )
    if accepted.blocking or accepted.output is None:
        log("output invalid")
        raise AiError.output_invalid(_OUTPUT_INVALID_MESSAGE, usage=usage())

    out = accepted.output
    final_usage = usage()
    log(out.status)
    refused = out.status == "refused"
    return PageRewriteResponse(
        request_id=req.request_id,
        status="refused" if refused else "ok",
        text=None if refused else out.text,
        reason=out.reason if refused else None,
        warnings=[i.detail for i in accepted.issues if i.severity is Severity.WARN],
        usage=final_usage,
        provider=final_usage.provider,
        model=final_usage.model,
        prompt_version=REWRITE_PROMPT_VERSION,
    )
