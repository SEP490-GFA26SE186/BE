import time
from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.appearance import translate_appearances
from app.core.guards import assert_no_forbidden_terms
from app.deps import (
    InternalAuth,
    SettingsDep,
    get_image_provider,
    get_llm_provider,
    get_storage_dep,
    reject_force_unless_mock,
)
from app.providers.image.base import ImageProvider
from app.providers.image.cloudflare import image_format
from app.providers.llm.base import LLMProvider
from app.schemas.common import Usage
from app.schemas.images import PortraitRequest, PortraitResponse, SceneRequest, SceneResponse
from app.storage import Storage, build_key

router = APIRouter(prefix="/v1/images", tags=["images"], dependencies=[InternalAuth])

StorageDep = Annotated[Storage, Depends(get_storage_dep)]
ImageDep = Annotated[ImageProvider, Depends(get_image_provider)]
LLMDep = Annotated[LLMProvider, Depends(get_llm_provider)]


def _usage(provider: ImageProvider, units: int, started: float) -> Usage:
    return Usage(
        provider=provider.name,
        model=provider.model,
        units=units,
        latency_ms=int((time.monotonic() - started) * 1000),
    )


@router.post("/portrait")
async def portrait(
    req: PortraitRequest, provider: ImageDep, storage: StorageDep, llm: LLMDep, settings: SettingsDep
) -> PortraitResponse:
    started = time.monotonic()
    reject_force_unless_mock(req.force_, provider.name)
    assert_no_forbidden_terms({"description": req.description}, req.forbidden_terms)
    # After the name guard: the translation call only ever sees text that passed it.
    [description] = await translate_appearances([req.description], llm, settings)
    req = req.model_copy(update={"description": description})
    images = await provider.generate_portraits(req)
    keys = []
    for n, data in enumerate(images, start=1):
        ext, content_type = image_format(data)
        keys.append(await storage.upload(build_key(req.storage_prefix, req.request_id, n, ext), data, content_type))
    return PortraitResponse(
        request_id=req.request_id,
        portrait_keys=keys,
        usage=_usage(provider, len(images), started),
    )


@router.post("/scene")
async def scene(
    req: SceneRequest, provider: ImageDep, storage: StorageDep, llm: LLMDep, settings: SettingsDep
) -> SceneResponse:
    started = time.monotonic()
    reject_force_unless_mock(req.force_, provider.name)
    texts = {"scene_description": req.scene_description}
    for i, character in enumerate(req.characters, start=1):
        texts[f"characters[{i}].description"] = character.description
    assert_no_forbidden_terms(texts, req.forbidden_terms)
    # Scene description is already English (written by the story LLM); appearances are the parent's.
    english = await translate_appearances([c.description for c in req.characters], llm, settings)
    req = req.model_copy(update={
        "characters": [c.model_copy(update={"description": d}) for c, d in zip(req.characters, english)]
    })
    references = [
        await storage.download(c.portrait_key) for c in req.characters if c.portrait_key
    ]
    data = await provider.generate_scene(req, references)
    ext, content_type = image_format(data)
    key = await storage.upload(build_key(req.storage_prefix, req.request_id, 1, ext), data, content_type)
    return SceneResponse(
        request_id=req.request_id,
        image_key=key,
        # A model without reference support only got the appearance text (docs/06: must be truthful)
        reference_used=bool(references) and getattr(provider, "accepts_references", True),
        usage=_usage(provider, 1, started),
    )
