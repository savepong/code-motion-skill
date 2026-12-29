#!/usr/bin/env python3
"""
Self-hosted OpenAI-compatible Local TTS server for Code Motion.

Exposes:
  GET  /health           -> backend & voice status
  GET  /v1/models        -> available local TTS backends
  POST /v1/audio/speech  -> OpenAI-compatible speech synthesis (MP3 or WAV)

Auto-routing (when model == "auto"):
  - Thai text ([\u0E00-\u0E7F]) -> F5-TTS-TH (`f5-tts-th`, zero-shot Thai voice cloning)
  - English / non-Thai text:
      * If `ref_audio` is provided OR `voice` matches a recorded sample in $LOCAL_TTS_VOICES_DIR
        (e.g. `creator`, `my-voice`, `narrator` — any non-Kokoro named voice):
        -> `mlx-audio` zero-shot voice cloning (Qwen3-TTS-12Hz-1.7B-Base-8bit on Apple Silicon)
      * Otherwise (preset Kokoro voice like `af_heart` or `default`):
        -> `mlx-audio` Kokoro-82M (fast preset narration)
        with automatic fallback to F5-TTS-TH if mlx-audio is absent.

Voice cloning files (shared by Thai F5-TTS-TH & English Qwen3-TTS):
  Drop a 4-10s mono 24kHz WAV + matching transcript TXT inside:
    $LOCAL_TTS_VOICES_DIR/<voice>.wav
    $LOCAL_TTS_VOICES_DIR/<voice>.txt
  Example: default.wav + default.txt (or creator.wav + creator.txt, narrator.wav + narrator.txt).
"""

from __future__ import annotations

import asyncio
import importlib.util
import inspect
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

HOST = os.environ.get("LOCAL_TTS_HOST", "127.0.0.1")
PORT = int(os.environ.get("LOCAL_TTS_PORT", "8880"))
VOICES_DIR = Path(
    os.environ.get(
        "LOCAL_TTS_VOICES_DIR",
        str(Path.home() / ".local" / "share" / "code-motion-local-tts" / "voices"),
    )
).expanduser().resolve()
THAI_MODEL_VERSION = os.environ.get("LOCAL_TTS_THAI_MODEL", "v2")
EN_MODEL_ID = os.environ.get("LOCAL_TTS_EN_MODEL", "mlx-community/Kokoro-82M-bf16")
EN_CLONE_MODEL_ID = os.environ.get(
    "LOCAL_TTS_EN_CLONE_MODEL", "mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit"
)
EN_DEFAULT_VOICE = os.environ.get("LOCAL_TTS_EN_VOICE", "af_heart")
F5_STEPS = int(os.environ.get("LOCAL_TTS_F5_STEPS", "32"))
F5_CFG = float(os.environ.get("LOCAL_TTS_F5_CFG", "2.0"))

THAI_RE = re.compile(r"[\u0E00-\u0E7F]")
SAFE_VOICE_RE = re.compile(r"^[a-zA-Z0-9._-]+$")
SAFE_HF_REPO_RE = re.compile(r"^mlx-community/[a-zA-Z0-9._-]+$")
KOKORO_VOICE_RE = re.compile(r"^[abefhijpz][fm]_[a-z0-9_]+$", re.IGNORECASE)
ALLOW_CUSTOM_MODELS = os.environ.get("LOCAL_TTS_ALLOW_CUSTOM_MODELS", "").strip().lower() in (
    "1",
    "true",
    "yes",
)
ALLOW_ARBITRARY_REF_AUDIO = os.environ.get(
    "LOCAL_TTS_ALLOW_ARBITRARY_REF_AUDIO", ""
).strip().lower() in ("1", "true", "yes")
ALLOWED_LOCAL_HOSTS = {
    "127.0.0.1",
    "localhost",
    "[::1]",
    HOST.strip().lower(),
}

HAS_F5_THAI = importlib.util.find_spec("f5_tts_th") is not None
HAS_MLX_AUDIO = importlib.util.find_spec("mlx_audio") is not None

app = FastAPI(title="Code Motion Local TTS", version="1.0.0")


@app.middleware("http")
async def _enforce_loopback_host(request: Request, call_next: Any) -> Any:
    raw_host = (request.headers.get("host") or "").strip().lower()
    if raw_host:
        if raw_host.startswith("["):
            host_only = raw_host.split("]", 1)[0] + "]"
        else:
            host_only = raw_host.split(":", 1)[0]
        if host_only not in ALLOWED_LOCAL_HOSTS:
            return JSONResponse(status_code=403, content={"detail": "Forbidden host header."})
    return await call_next(request)
_infer_lock = asyncio.Lock()
_f5_tts_instance: Any = None
_mlx_models: dict[str, Any] = {}


class SpeechRequest(BaseModel):
    model: str = Field(default="auto")
    input: str = Field(..., min_length=1, max_length=8000)
    voice: str = Field(default="default")
    response_format: str = Field(default="mp3")
    speed: float = Field(default=1.0, ge=0.25, le=4.0)
    ref_audio: Optional[str] = Field(default=None)
    ref_text: Optional[str] = Field(default=None)


def _list_voice_stems() -> list[str]:
    if not VOICES_DIR.exists():
        return []
    seen: set[str] = set()
    stems: list[str] = []
    for p in sorted(VOICES_DIR.iterdir()):
        if p.is_file() and p.suffix.lower() in {".wav", ".mp3", ".m4a", ".flac"}:
            if p.stem not in seen:
                seen.add(p.stem)
                stems.append(p.stem)
    return stems


def _find_exact_voice_file(voice: str) -> Optional[Path]:
    cleaned = voice.strip()
    if not cleaned or not SAFE_VOICE_RE.match(cleaned) or cleaned in (".", ".."):
        return None
    for ext in (".wav", ".mp3", ".m4a", ".flac"):
        p = (VOICES_DIR / f"{cleaned}{ext}").resolve()
        if p.parent == VOICES_DIR and p.is_file():
            return p
    return None


def _is_kokoro_preset_voice(voice: str) -> bool:
    return bool(KOKORO_VOICE_RE.match(voice.strip()))


def _is_within_voices_dir(candidate: Path) -> bool:
    try:
        candidate.relative_to(VOICES_DIR)
        return True
    except ValueError:
        return False


def _resolve_reference_voice(
    voice: str, ref_audio: Optional[str], ref_text: Optional[str]
) -> tuple[Path, str]:
    if ref_audio:
        raw_path = Path(ref_audio).expanduser()
        candidate = raw_path.resolve()
        if not ALLOW_ARBITRARY_REF_AUDIO and not _is_within_voices_dir(candidate):
            raise HTTPException(
                status_code=403,
                detail=(
                    "ref_audio must reside inside LOCAL_TTS_VOICES_DIR "
                    "(or set LOCAL_TTS_ALLOW_ARBITRARY_REF_AUDIO=1 for CLI paths)."
                ),
            )
        if raw_path.is_symlink() and not ALLOW_ARBITRARY_REF_AUDIO:
            raise HTTPException(
                status_code=403,
                detail="Symbolic link ref_audio paths are not allowed.",
            )
        if not candidate.is_file() or candidate.suffix.lower() not in {".wav", ".mp3", ".m4a", ".flac"}:
            raise HTTPException(
                status_code=400,
                detail="ref_audio must be an existing .wav, .mp3, .m4a, or .flac file.",
            )
        txt = (ref_text or "").strip()
        if not txt:
            sidecar = candidate.with_suffix(".txt")
            if sidecar.is_file() and (ALLOW_ARBITRARY_REF_AUDIO or _is_within_voices_dir(sidecar.resolve())):
                txt = sidecar.read_text(encoding="utf-8").strip()
        return candidate, txt

    raw_voice = voice.strip()
    is_explicit_named = bool(raw_voice) and raw_voice != "default"
    safe_name = raw_voice if SAFE_VOICE_RE.match(raw_voice) and raw_voice not in (".", "..") and ".." not in raw_voice else "default"
    if is_explicit_named and safe_name == "default":
        raise HTTPException(status_code=400, detail=f"Invalid voice name: {raw_voice!r}")

    search_names = [safe_name] if is_explicit_named else ["default"]

    for stem in search_names:
        for ext in (".wav", ".mp3", ".m4a", ".flac"):
            p = (VOICES_DIR / f"{stem}{ext}").resolve()
            if p.parent == VOICES_DIR and p.is_file():
                txt = (ref_text or "").strip()
                if not txt:
                    sidecar = p.with_suffix(".txt")
                    if sidecar.is_file():
                        txt = sidecar.read_text(encoding="utf-8").strip()
                return p, txt

    if is_explicit_named:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Reference voice '{safe_name}' not found in {VOICES_DIR}. "
                f"Available voices: {', '.join(_list_voice_stems()) or 'none'}."
            ),
        )

    # Fall back to the first available reference audio in VOICES_DIR only when voice == "default"
    stems = _list_voice_stems()
    if stems:
        first_stem = stems[0]
        for ext in (".wav", ".mp3", ".m4a", ".flac"):
            p = (VOICES_DIR / f"{first_stem}{ext}").resolve()
            if p.parent == VOICES_DIR and p.is_file():
                sidecar = p.with_suffix(".txt")
                txt = (ref_text or "").strip() or (
                    sidecar.read_text(encoding="utf-8").strip() if sidecar.is_file() else ""
                )
                return p, txt

    raise HTTPException(
        status_code=400,
        detail=(
            f"No reference voice sample found in {VOICES_DIR}. "
            f"Record or drop a 4-8s WAV file at {VOICES_DIR / 'default.wav'} "
            f"(plus optional matching transcript at {VOICES_DIR / 'default.txt'}) "
            "or pass ref_audio in narration.json."
        ),
    )


def _patch_torchaudio_load() -> None:
    """torchaudio >=2.9 defaults torchaudio.load() to torchcodec; shim with soundfile if unavailable."""
    try:
        import numpy as np  # type: ignore
        import soundfile as sf  # type: ignore
        import torch  # type: ignore
        import torchaudio  # type: ignore

        if getattr(torchaudio, "_cm_soundfile_patched", False):
            return

        orig_load = torchaudio.load

        def _sf_load(uri: Any, *args: Any, **kwargs: Any):
            try:
                return orig_load(uri, *args, **kwargs)
            except Exception as exc:
                if "torchcodec" not in str(exc).lower():
                    raise
                data, sr = sf.read(str(uri), dtype="float32", always_2d=True)
                # soundfile returns [frames, channels]; torchaudio expects [channels, frames]
                tensor = torch.from_numpy(np.ascontiguousarray(data.T))
                return tensor, int(sr)

        torchaudio.load = _sf_load
        torchaudio._cm_soundfile_patched = True
    except Exception:
        pass


def _get_f5_thai() -> Any:
    global _f5_tts_instance
    if _f5_tts_instance is None:
        _patch_torchaudio_load()
        from f5_tts_th.tts import TTS  # type: ignore

        try:
            _f5_tts_instance = TTS(model=THAI_MODEL_VERSION)
        except Exception:
            _f5_tts_instance = TTS(model="v1")
    return _f5_tts_instance


def _get_mlx_model(model_id: str) -> Any:
    if model_id not in _mlx_models:
        from mlx_audio.tts.utils import load_model  # type: ignore

        _mlx_models[model_id] = load_model(model_id)
    return _mlx_models[model_id]


def _encode_output(wav_path: Path, fmt: str) -> tuple[bytes, str]:
    fmt_clean = fmt.lower().strip()
    if fmt_clean == "wav":
        return wav_path.read_bytes(), "audio/wav"

    mp3_path = wav_path.with_suffix(".mp3")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(wav_path),
            "-ar",
            "24000",
            "-ac",
            "1",
            "-b:a",
            "96k",
            str(mp3_path),
        ],
        check=True,
    )
    return mp3_path.read_bytes(), "audio/mpeg"


def _synth_f5_thai(req: SpeechRequest, wav_out: Path) -> None:
    import soundfile as sf  # type: ignore

    ref_path, ref_text = _resolve_reference_voice(req.voice, req.ref_audio, req.ref_text)
    tts = _get_f5_thai()
    wav = tts.infer(
        ref_audio=str(ref_path),
        ref_text=ref_text,
        gen_text=req.input.strip(),
        step=F5_STEPS,
        cfg=F5_CFG,
        speed=req.speed,
    )
    sf.write(str(wav_out), wav, 24000)


def _synth_mlx_audio(req: SpeechRequest, model_id: str, wav_out: Path) -> None:
    import numpy as np  # type: ignore
    import soundfile as sf  # type: ignore

    model = _get_mlx_model(model_id)
    voice = req.voice.strip()
    if not voice or voice == "default":
        voice = EN_DEFAULT_VOICE

    chunks: list[Any] = []
    sample_rate = getattr(model, "sample_rate", 24000) or 24000
    for result in model.generate(text=req.input.strip(), voice=voice, speed=req.speed):
        audio = getattr(result, "audio", result)
        arr = np.asarray(audio, dtype=np.float32).reshape(-1)
        if arr.size > 0:
            chunks.append(arr)
        sr = getattr(result, "sample_rate", None)
        if isinstance(sr, int) and sr > 0:
            sample_rate = sr

    if not chunks:
        raise RuntimeError(f"mlx-audio ({model_id}) returned no audio samples")
    full = np.concatenate(chunks, axis=0)
    sf.write(str(wav_out), full, sample_rate)


def _synth_mlx_clone(req: SpeechRequest, model_id: str, wav_out: Path) -> None:
    import numpy as np  # type: ignore
    import soundfile as sf  # type: ignore

    ref_path, ref_text = _resolve_reference_voice(req.voice, req.ref_audio, req.ref_text)
    model = _get_mlx_model(model_id)

    gen_sig = inspect.signature(model.generate)
    params = gen_sig.parameters
    has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values())
    gen_kwargs: dict[str, Any] = {"text": req.input.strip()}
    if "ref_audio" in params or has_var_kw:
        gen_kwargs["ref_audio"] = str(ref_path)
    if "ref_text" in params or has_var_kw:
        gen_kwargs["ref_text"] = ref_text if ref_text else None
    if "voice" in params:
        # Qwen3-TTS Base models reject unknown preset speaker names; pass None for cloning
        gen_kwargs["voice"] = None
    if "lang_code" in params:
        gen_kwargs["lang_code"] = "auto"
    if "speed" in params or has_var_kw:
        gen_kwargs["speed"] = req.speed

    chunks: list[Any] = []
    sample_rate = getattr(model, "sample_rate", 24000) or 24000
    for result in model.generate(**gen_kwargs):
        audio = getattr(result, "audio", result)
        arr = np.asarray(audio, dtype=np.float32).reshape(-1)
        if arr.size > 0:
            chunks.append(arr)
        sr = getattr(result, "sample_rate", None)
        if isinstance(sr, int) and sr > 0:
            sample_rate = sr

    if not chunks:
        raise RuntimeError(f"mlx-audio voice clone ({model_id}) returned no audio samples")
    full = np.concatenate(chunks, axis=0)
    sf.write(str(wav_out), full, sample_rate)


def _should_auto_clone_en(req: SpeechRequest) -> bool:
    if req.ref_audio:
        return True
    v = req.voice.strip()
    if not v or v == "default" or _is_kokoro_preset_voice(v):
        return False
    return _find_exact_voice_file(v) is not None


def _choose_backend(req: SpeechRequest) -> tuple[str, str]:
    m = req.model.strip()
    m_low = m.lower()
    if m_low in ("f5-tts-th", "f5-tts", "thai"):
        return "f5-thai", THAI_MODEL_VERSION
    if m_low in ("clone", "en-clone", "qwen3-tts", "qwen3-tts-clone"):
        if HAS_MLX_AUDIO:
            return "mlx-clone", EN_CLONE_MODEL_ID
        if HAS_F5_THAI:
            return "f5-thai", THAI_MODEL_VERSION
    if m_low in ("kokoro", "en-preset"):
        if HAS_MLX_AUDIO:
            return "mlx-audio", EN_MODEL_ID
    if m == EN_MODEL_ID or m == EN_CLONE_MODEL_ID:
        if HAS_MLX_AUDIO:
            if m == EN_CLONE_MODEL_ID or "base" in m_low or req.ref_audio or _should_auto_clone_en(req):
                return "mlx-clone", m
            return "mlx-audio", m
    if m_low.startswith("mlx-community/"):
        if not SAFE_HF_REPO_RE.match(m) or ".." in m:
            raise HTTPException(status_code=400, detail=f"Invalid mlx-community model ID: {m!r}")
        if HAS_MLX_AUDIO:
            if "kokoro" in m_low or "customvoice" in m_low or "voicedesign" in m_low:
                return "mlx-audio", m
            if "base" in m_low or "chatterbox" in m_low or req.ref_audio or _should_auto_clone_en(req):
                return "mlx-clone", m
            return "mlx-audio", m
    if ALLOW_CUSTOM_MODELS and ("kokoro" in m_low or "qwen3-tts" in m_low or "chatterbox" in m_low):
        if HAS_MLX_AUDIO:
            if "kokoro" in m_low or "customvoice" in m_low or "voicedesign" in m_low:
                return "mlx-audio", m
            if "base" in m_low or "chatterbox" in m_low or req.ref_audio or _should_auto_clone_en(req):
                return "mlx-clone", m
            return "mlx-audio", m
    if m_low not in ("", "auto"):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported model {m!r}. Allowed: 'auto', 'f5-tts-th', 'qwen3-tts', 'kokoro', "
                f"or a valid 'mlx-community/<repo>' model ID."
            ),
        )
    # Auto-route based on script & voice
    if THAI_RE.search(req.input):
        if HAS_F5_THAI:
            return "f5-thai", THAI_MODEL_VERSION
        if HAS_MLX_AUDIO:
            return "mlx-clone", EN_CLONE_MODEL_ID
    else:
        if HAS_MLX_AUDIO:
            if _should_auto_clone_en(req):
                return "mlx-clone", EN_CLONE_MODEL_ID
            return "mlx-audio", EN_MODEL_ID
        if HAS_F5_THAI:
            return "f5-thai", THAI_MODEL_VERSION

    raise HTTPException(
        status_code=503,
        detail=(
            "No local TTS backend installed in this Python environment. "
            "Run `bash scripts/setup-local-tts.sh` to install f5-tts-th and/or mlx-audio."
        ),
    )


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "backends": {
            "f5_thai": HAS_F5_THAI,
            "mlx_audio": HAS_MLX_AUDIO,
            "en_clone": HAS_MLX_AUDIO,
        },
        "thai_model": THAI_MODEL_VERSION,
        "en_model": EN_MODEL_ID,
        "en_clone_model": EN_CLONE_MODEL_ID,
        "voices_dir": str(VOICES_DIR),
        "voices": _list_voice_stems(),
    }


@app.get("/v1/models")
def list_models() -> dict[str, Any]:
    models: list[dict[str, str]] = [{"id": "auto", "object": "model", "owned_by": "local"}]
    if HAS_F5_THAI:
        models.append({"id": "f5-tts-th", "object": "model", "owned_by": "local"})
    if HAS_MLX_AUDIO:
        models.append({"id": "qwen3-tts", "object": "model", "owned_by": "local"})
        models.append({"id": EN_CLONE_MODEL_ID, "object": "model", "owned_by": "local"})
        models.append({"id": EN_MODEL_ID, "object": "model", "owned_by": "local"})
    return {"object": "list", "data": models}


@app.post("/v1/audio/speech")
async def create_speech(req: SpeechRequest) -> Response:
    backend, model_id = _choose_backend(req)
    async with _infer_lock:
        with tempfile.TemporaryDirectory(prefix="cm-local-tts-") as tmp:
            wav_out = Path(tmp) / "out.wav"
            try:
                if backend == "f5-thai":
                    await asyncio.to_thread(_synth_f5_thai, req, wav_out)
                elif backend == "mlx-clone":
                    await asyncio.to_thread(_synth_mlx_clone, req, model_id, wav_out)
                else:
                    await asyncio.to_thread(_synth_mlx_audio, req, model_id, wav_out)
                data, media_type = await asyncio.to_thread(
                    _encode_output, wav_out, req.response_format
                )
            except HTTPException:
                raise
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"{backend} synthesis failed: {exc}") from exc
            return Response(content=data, media_type=media_type)


if __name__ == "__main__":
    import uvicorn

    VOICES_DIR.mkdir(parents=True, exist_ok=True)
    uvicorn.run(app, host=HOST, port=PORT)
