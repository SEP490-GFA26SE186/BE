"""Request/response of POST /v1/story/rewrite-page (page-rewrite spec 5.1, 2026-12-13).

The parent asks the AI to rewrite ONE page of an AI story. Every text arrives already
tokenised (`{NVx}`); the AI keeps the characters, the plot and the checkpoint after the page
answerable, or refuses the instruction with a one-sentence reason.
"""

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import ForceableRequest, StrictModel, Usage
from app.schemas.story import (
    BlockedKeyword,
    CharacterIn,
    CheckpointType,
    Emotion,
    PositiveInt,
    ProblemSolvingRole,
    SubSkillIn,
    Token,
)

INSTRUCTION_MAX_CHARS = 300


class RewriteContext(StrictModel):
    """What the story is about: topic stories send title + guidance, family stories send the
    tokenised moment / seed event (never the raw situation)."""

    topic_title: str | None = None
    guidance: str | None = None
    moment: str | None = None
    seed_event: str | None = None
    sub_skills: list[SubSkillIn] = []  # noqa: RUF012 - pydantic copies field defaults


class RewritePage(StrictModel):
    order: PositiveInt
    text: str


class RewriteOption(StrictModel):
    text: str
    role: ProblemSolvingRole | None = None
    is_correct: bool | None = None


class RewriteCheckpoint(StrictModel):
    after_order: PositiveInt
    type: CheckpointType
    question: str | None = None
    answer_emotion: Emotion | None = None
    target: Token | None = None
    options: list[RewriteOption] = []  # noqa: RUF012 - pydantic copies field defaults


class RewriteLimits(StrictModel):
    """No defaults on purpose: the caller sends every number (CLAUDE.md)."""

    page_min_words: PositiveInt
    page_max_words: PositiveInt
    sentence_max_words: PositiveInt


class PageRewriteRequest(ForceableRequest):
    request_id: str
    age_min: PositiveInt
    age_max: PositiveInt
    tone: Literal["gentle", "playful"] = "gentle"
    context: RewriteContext
    characters: list[CharacterIn] = Field(min_length=1)
    pages: list[RewritePage] = Field(min_length=1)
    target_order: PositiveInt
    checkpoints: list[RewriteCheckpoint] = []  # noqa: RUF012 - pydantic copies field defaults
    instruction: str = Field(min_length=1, max_length=INSTRUCTION_MAX_CHARS)
    limits: RewriteLimits
    forbidden_terms: list[str]
    blocked_keywords: list[BlockedKeyword]

    @model_validator(mode="after")
    def _check_references(self) -> "PageRewriteRequest":
        # Messages are Vietnamese (returned to Node, spec 7.2) and name numbers / tokens only.
        errors: list[str] = []
        tokens = [c.token for c in self.characters]
        if len(set(tokens)) != len(tokens):
            errors.append("token nhân vật bị trùng")
        mains = sum(1 for c in self.characters if c.is_main)
        if mains != 1:
            errors.append(f"cần đúng một nhân vật is_main, đang có {mains}")
        if self.age_min > self.age_max:
            errors.append("cần age_min <= age_max")
        if self.limits.page_min_words > self.limits.page_max_words:
            errors.append("cần page_min_words <= page_max_words")
        orders = [p.order for p in self.pages]
        if len(set(orders)) != len(orders):
            errors.append("số thứ tự trang bị trùng")
        if self.target_order not in orders:
            errors.append(f"target_order {self.target_order} không có trong pages")
        for cp in self.checkpoints:
            if cp.after_order not in orders:
                errors.append(f"điểm dừng sau trang {cp.after_order} không có trong pages")
        if errors:
            raise ValueError("; ".join(errors))
        return self

    def target_text(self) -> str:
        return next(p.text for p in self.pages if p.order == self.target_order)

    def checkpoint_after_target(self) -> RewriteCheckpoint | None:
        return next((c for c in self.checkpoints if c.after_order == self.target_order), None)


class PageRewriteResponse(BaseModel):
    request_id: str
    status: Literal["ok", "refused"]
    text: str | None
    reason: str | None
    warnings: list[str]  # Vietnamese details of WARN issues (logs / review only)
    usage: Usage
    provider: str
    model: str | None
    prompt_version: str
