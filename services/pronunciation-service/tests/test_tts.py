import os
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.routers import tts as tts_router  # noqa: E402
from app.services import tts_service as tts_module  # noqa: E402


class FakeCommunicate:
    """Stands in for edge_tts.Communicate; `fail` makes the stream raise before any audio."""

    calls = 0
    fail = False

    def __init__(self, text, voice, rate, pitch):
        FakeCommunicate.calls += 1
        self.text = text

    async def stream(self):
        if FakeCommunicate.fail:
            raise RuntimeError("403 Invalid response status")
        yield {"type": "WordBoundary", "offset": 0}
        yield {"type": "audio", "data": b"ID3-"}
        yield {"type": "audio", "data": self.text.encode()}

    async def save(self, path):
        with open(path, "wb") as f:
            async for chunk in self.stream():
                if chunk["type"] == "audio":
                    f.write(chunk["data"])


@pytest.fixture
def client(tmp_path, monkeypatch):
    FakeCommunicate.calls = 0
    FakeCommunicate.fail = False
    monkeypatch.setattr(tts_module.edge_tts, "Communicate", FakeCommunicate)
    monkeypatch.setattr(tts_router, "tts_service", tts_module.TtsService(cache_dir=tmp_path, max_files=0))
    app = FastAPI()
    app.include_router(tts_router.router)
    return TestClient(app)


def test_streams_audio_then_serves_it_from_cache(client):
    first = client.get("/api/v1/tts/synthesize", params={"text": "Hello there", "voice": "en-US-AvaMultilingualNeural"})
    assert first.status_code == 200
    assert first.headers["content-type"] == "audio/mpeg"
    assert first.content == b"ID3-Hello there"

    second = client.get("/api/v1/tts/synthesize", params={"text": "Hello there", "voice": "en-US-AvaMultilingualNeural"})
    assert second.status_code == 200
    assert second.content == b"ID3-Hello there"
    assert FakeCommunicate.calls == 1  # the second request never reached edge-tts


def test_synthesis_failure_returns_502_and_caches_nothing(client, tmp_path):
    FakeCommunicate.fail = True
    response = client.get("/api/v1/tts/synthesize", params={"text": "Hello"})
    assert response.status_code == 502
    assert list(tmp_path.iterdir()) == []


def test_blank_text_is_rejected(client):
    assert client.get("/api/v1/tts/synthesize", params={"text": "   "}).status_code == 400


def test_warmup_caches_each_item_and_limits_the_batch(client, tmp_path):
    ok = client.post("/api/v1/tts/warmup", json={"items": [{"text": "One second..."}, {"text": "Let me think..."}]})
    assert ok.status_code == 200
    assert [r["status"] for r in ok.json()["results"]] == ["cached", "cached"]
    assert len(list(tmp_path.glob("*.mp3"))) == 2

    too_many = client.post("/api/v1/tts/warmup", json={"items": [{"text": f"phrase {i}"} for i in range(21)]})
    assert too_many.status_code == 422


def test_cache_prune_keeps_only_the_newest_files(tmp_path, monkeypatch):
    monkeypatch.setattr(tts_module, "_PRUNE_EVERY", 1)
    service = tts_module.TtsService(cache_dir=tmp_path, max_files=2)
    for i in range(4):
        path = tmp_path / f"{i}.mp3"
        path.write_bytes(b"x")
        os.utime(path, (1_000_000 + i, 1_000_000 + i))  # distinct ages, oldest first
        service._stored(path)
    assert sorted(p.name for p in tmp_path.glob("*.mp3")) == ["2.mp3", "3.mp3"]
