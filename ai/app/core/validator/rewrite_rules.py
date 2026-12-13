"""Validator of the page-rewrite output (page-rewrite spec 5.1).

RETRY issues make the orchestrator retry once; WARN issues are accepted and reported in
`warnings`. Issue.detail is Vietnamese (retry prompt) and echoes tokens / counts only.
"""

import re

from app.core.text_utils import contains_phrase, count_words, split_sentences
from app.core.validator.content_rules import load_content_rules
from app.core.validator.issues import Issue, Severity
from app.schemas.llm import LlmRewriteOutput
from app.schemas.rewrite import PageRewriteRequest
from app.schemas.story import CheckpointType

_TOKEN_RE = re.compile(r"\{NV\d+\}")
_ECHO_MAX = 40
# Same tolerance as the story rule PAGE_LENGTH (rules._PAGE_OVERSHOOT).
_PAGE_OVERSHOOT_NUM, _PAGE_OVERSHOOT_DEN = 11, 10
_EMOTION_TYPES = {CheckpointType.EMOTION_SELF, CheckpointType.EMOTION_OTHER}


def _q(value: object) -> str:
    text = str(value)
    return text if len(text) <= _ECHO_MAX else text[:_ECHO_MAX] + "…"


def _retry(code: str, detail: str) -> Issue:
    return Issue(code=code, target_id=None, detail=detail, severity=Severity.RETRY)


def _warn(code: str, detail: str) -> Issue:
    return Issue(code=code, target_id=None, detail=detail, severity=Severity.WARN)


def _present(value: str | None) -> bool:
    return value is not None and bool(value.strip())


def _check_status(out: LlmRewriteOutput) -> list[Issue]:
    if out.status not in ("ok", "refused"):
        return [_retry("REWRITE_STATUS_INVALID", 'status phải là "ok" hoặc "refused".')]
    if out.status == "ok" and not _present(out.text):
        return [_retry("REWRITE_EMPTY_TEXT", 'status "ok" thì text phải có lời kể của trang.')]
    if out.status == "refused" and not _present(out.reason):
        return [_retry(
            "REWRITE_REFUSE_NO_REASON",
            'status "refused" thì reason phải có một câu giải thích cho phụ huynh.',
        )]
    return []


def _check_tokens(req: PageRewriteRequest, label: str, text: str) -> list[Issue]:
    declared = {c.token for c in req.characters}
    return [
        _retry(
            "REWRITE_UNKNOWN_TOKEN",
            f"{label} dùng token {_q(token)} chưa khai báo; "
            f"chỉ dùng: {', '.join(sorted(declared))}.",
        )
        for token in sorted(set(_TOKEN_RE.findall(text)) - declared)
    ]


def _check_length(req: PageRewriteRequest, text: str) -> list[Issue]:
    words = count_words(text)
    lo = req.limits.page_min_words
    hi = req.limits.page_max_words * _PAGE_OVERSHOOT_NUM // _PAGE_OVERSHOOT_DEN
    if lo <= words <= hi:
        return []
    return [_retry(
        "REWRITE_LENGTH",
        f"Trang có {words} tiếng, cần {lo}–{req.limits.page_max_words} tiếng.",
    )]


def _check_sentences(req: PageRewriteRequest, text: str) -> list[Issue]:
    limit = req.limits.sentence_max_words
    longest = max((count_words(s) for s in split_sentences(text)), default=0)
    if longest <= limit:
        return []
    return [_warn("REWRITE_SENTENCE_TOO_LONG", f"Có câu {longest} tiếng, tối đa {limit}.")]


def _check_blocked(req: PageRewriteRequest, label: str, text: str) -> list[Issue]:
    issues: list[Issue] = []
    for kw in req.blocked_keywords:
        if not contains_phrase(text, kw.keyword):
            continue
        if kw.severity == "block":
            issues.append(_retry(
                "BLOCKED_KEYWORD_BLOCK",
                f"{label} chứa từ khoá bị chặn '{_q(kw.keyword)}', hãy diễn đạt khác.",
            ))
        else:
            issues.append(_warn(
                "BLOCKED_KEYWORD_WARN", f"{label} chứa từ khoá cần tránh '{_q(kw.keyword)}'."
            ))
    return issues


def _check_emotion_spoiled(req: PageRewriteRequest, text: str) -> list[Issue]:
    # Stricter than the story rule (WARN there): one page is cheap to fix, and naming the
    # answer right before an emotion question makes the question pointless.
    cp = req.checkpoint_after_target()
    if cp is None or cp.type not in _EMOTION_TYPES or cp.answer_emotion is None:
        return []
    words = load_content_rules().emotion_lexicon.get(cp.answer_emotion, [])
    hit = next((w for w in words if contains_phrase(text, w)), None)
    if hit is None:
        return []
    return [_retry(
        "REWRITE_EMOTION_SPOILED",
        f"Trang đứng ngay trước câu hỏi cảm xúc nên không được gọi tên cảm xúc ('{_q(hit)}'); "
        "hãy tả dấu hiệu (nét mặt, cử chỉ, giọng nói) thay vì gọi tên.",
    )]


def validate_rewrite(req: PageRewriteRequest, out: LlmRewriteOutput) -> list[Issue]:
    """Run every check; no early exit - the retry prompt needs all issues."""
    issues = _check_status(out)
    if issues:
        return issues
    if out.status == "refused":
        reason = out.reason or ""
        return [*_check_tokens(req, "reason", reason), *_check_blocked(req, "reason", reason)]
    text = out.text or ""
    return [
        *_check_tokens(req, "text", text),
        *_check_length(req, text),
        *_check_sentences(req, text),
        *_check_blocked(req, "text", text),
        *_check_emotion_spoiled(req, text),
    ]
