"""Appearance -> English before image models (core/appearance.py). No network: a fake LLM."""

import json

import pytest

from app.core.appearance import needs_translation, translate_appearances
from app.core.image_prompts import portrait_prompt
from app.errors import AiError
from app.providers.llm.base import LLMResult


class FakeLLM:
    name = "claude_code"
    model = "fake"

    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.calls = reply, error, []

    async def generate_story(self, call):
        self.calls.append(call)
        if self.error:
            raise self.error
        return LLMResult(text=self.reply, input_tokens=10, output_tokens=5, finish_reason="STOP")


def test_needs_translation_only_for_vietnamese() -> None:
    assert needs_translation("bé da đen, tóc xoăn")
    assert not needs_translation("dark brown skin, curly hair")
    assert not needs_translation("be toc xoan")  # no Vietnamese letters: sent as is


async def test_translates_only_vietnamese_texts_in_order(settings) -> None:
    llm = FakeLLM(json.dumps({"translations": ["dark brown skin, curly hair, a mole on the character's left cheek"]}))
    out = await translate_appearances(["tall man, glasses", "bé da đen, tóc xoăn, có mụn ruồi ngay bên má trái"], llm, settings)
    assert out == ["tall man, glasses", "dark brown skin, curly hair, a mole on the character's left cheek"]
    assert len(llm.calls) == 1
    prompt = llm.calls[0].contents[0].text
    assert "bé da đen" in prompt and "tall man" not in prompt  # English text is not sent


@pytest.mark.parametrize(
    "llm",
    [
        FakeLLM(error=AiError.provider_error("down")),
        FakeLLM(reply="not json"),
        FakeLLM(reply=json.dumps({"translations": []})),  # wrong count
    ],
)
async def test_any_failure_keeps_the_original_text(settings, llm) -> None:
    texts = ["bé da đen"]
    assert await translate_appearances(texts, llm, settings) == texts


async def test_mock_provider_is_never_called(settings) -> None:
    llm = FakeLLM(error=AssertionError("must not be called"))
    llm.name = "mock"
    assert await translate_appearances(["bé da đen"], llm, settings) == ["bé da đen"]


def test_portrait_prompt_is_one_figure_not_a_reference_sheet() -> None:
    prompt = portrait_prompt("dark brown skin")
    assert "reference sheet" not in prompt.lower()
    assert "exactly one character: dark brown skin" in prompt
    assert "no extra heads" in prompt
