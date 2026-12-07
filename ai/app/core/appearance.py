"""Appearance texts -> English before they reach an image model.

Parents write appearance in Vietnamese; FLUX's text encoder mostly reads English, so Vietnamese
details get lost (2026-12-08: "da đen" came out as light skin). One short LLM call translates
every description of a request. Best effort: any failure (provider error, timeout, bad JSON,
wrong count) falls back to the original text and the image is still drawn. Never logs the text.
"""

import asyncio
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from string import Template

from pydantic import BaseModel, ValidationError

from app.config import Settings
from app.errors import AiError
from app.providers.llm.base import LLMProvider, StoryLLMCall, Turn

logger = logging.getLogger(__name__)

_PROMPT_FILE = Path(__file__).resolve().parents[1] / "prompts" / "appearance_en.v1.md"
_TIMEOUT_SECONDS = 45
_MAX_OUTPUT_TOKENS = 2000
# Letters that only appear in Vietnamese (plus the d-bar): a text without them is already
# English (or bare ASCII) and is sent as is, without a call.
_VI_CHARS = set("ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ")


class LlmAppearanceOutput(BaseModel):
    translations: list[str]


@dataclass(frozen=True)
class AppearanceFrame:
    """`StoryLLMCall.frame` for this call: real providers ignore the frame; carries no `__force`."""

    count: int
    force_: None = None


def _template() -> Template:
    body = _PROMPT_FILE.read_text(encoding="utf-8").split("---", 2)[-1]
    return Template(body.lstrip("\n"))


def needs_translation(text: str) -> bool:
    return any(c in _VI_CHARS for c in text.lower())


async def translate_appearances(texts: list[str], llm: LLMProvider, settings: Settings) -> list[str]:
    """Same length and order as `texts`; untouched when nothing is Vietnamese or the call fails."""
    todo = [i for i, t in enumerate(texts) if t and needs_translation(t)]
    if not todo or llm.name == "mock":
        return list(texts)
    items = json.dumps([texts[i] for i in todo], ensure_ascii=False)
    call = StoryLLMCall(
        frame=AppearanceFrame(count=len(todo)),  # type: ignore[arg-type]
        contents=[Turn(role="user", text=_template().substitute(items=items))],
        response_schema=LlmAppearanceOutput,
        max_output_tokens=_MAX_OUTPUT_TOKENS + settings.llm_thinking_budget,
        temperature=None,
    )
    try:
        result = await asyncio.wait_for(llm.generate_story(call), timeout=_TIMEOUT_SECONDS)
        out = LlmAppearanceOutput.model_validate_json(result.text).translations
    except (AiError, TimeoutError, ValidationError) as error:
        logger.warning("appearance translation failed (%s), using the original text", type(error).__name__)
        return list(texts)
    if len(out) != len(todo) or not all(s.strip() for s in out):
        logger.warning("appearance translation returned %d of %d texts, using the original text", len(out), len(todo))
        return list(texts)
    translated = list(texts)
    for i, text in zip(todo, out):
        translated[i] = text.strip()
    logger.info("appearance translated: texts=%d tokens=%d/%d", len(todo), result.input_tokens, result.output_tokens)
    return translated
