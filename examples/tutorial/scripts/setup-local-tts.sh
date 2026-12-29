#!/usr/bin/env bash
# Set up a 100% free, unlimited Self-Hosted Local TTS server for Code Motion:
#   - Thai / voice cloning: F5-TTS-TH (`f5-tts-th`, VIZINTZOR/F5-TTS-TH-V2)
#   - English / multilingual: `mlx-audio` (Kokoro-82M / Qwen3-TTS on Apple Silicon MLX)
# Exposes an OpenAI-compatible POST /v1/audio/speech endpoint on 127.0.0.1:8880.
#
# Usage:
#   bash scripts/setup-local-tts.sh                 # install venv + backends into ~/.local/share/code-motion-local-tts
#   bash scripts/setup-local-tts.sh --start         # install if needed, then start server on :8880
#   bash scripts/setup-local-tts.sh --check         # verify environment & running status without installing
#   bash scripts/setup-local-tts.sh --backend thai  # install only Thai (f5-tts-th)
#   bash scripts/setup-local-tts.sh --backend en    # install only English (mlx-audio)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${LOCAL_TTS_DIR:-$HOME/.local/share/code-motion-local-tts}"
VOICES_DIR="${LOCAL_TTS_VOICES_DIR:-$INSTALL_DIR/voices}"
PORT="${LOCAL_TTS_PORT:-8880}"
MODE="install"
BACKEND="all"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --start) MODE="start"; shift ;;
    --check) MODE="check"; shift ;;
    --backend) BACKEND="${2:-all}"; shift 2 ;;
    -h|--help)
      sed -n '2,13p' "$0"
      exit 0
      ;;
    *) shift ;;
  esac
done

IS_APPLE_SILICON=0
if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" ]]; then
  IS_APPLE_SILICON=1
fi

echo "==> Code Motion Self-Hosted Local TTS Setup (${INSTALL_DIR})"

if [[ "$(uname -s)" == "Darwin" ]]; then
  CHIP="$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo 'Apple Mac')"
  MEM_BYTES="$(sysctl -n hw.memsize 2>/dev/null || echo 0)"
  MEM_GB="$((MEM_BYTES / 1024 / 1024 / 1024))"
  echo "    Machine: ${CHIP} (${MEM_GB} GB unified memory)"
fi

if [[ "$MODE" == "check" ]]; then
  command -v uv >/dev/null && echo "    uv: $(uv --version)" || echo "    uv: NOT INSTALLED (will install via https://astral.sh/uv)"
  command -v ffmpeg >/dev/null && echo "    ffmpeg: OK" || echo "    ffmpeg: MISSING (install via brew install ffmpeg)"
  [[ -d "$INSTALL_DIR/.venv" ]] && echo "    venv: present at $INSTALL_DIR/.venv" || echo "    venv: not created yet"
  if [[ -d "$VOICES_DIR" ]]; then
    VOICE_COUNT="$(find "$VOICES_DIR" -maxdepth 1 -type f \( -name '*.wav' -o -name '*.mp3' \) 2>/dev/null | wc -l | tr -d ' ')"
    echo "    voices dir: ${VOICES_DIR} (${VOICE_COUNT} reference sample(s))"
  else
    echo "    voices dir: not created yet (${VOICES_DIR})"
  fi
  if curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
    echo "    api: RUNNING on http://127.0.0.1:${PORT}"
    curl -sf "http://127.0.0.1:${PORT}/health"
    echo ""
  else
    echo "    api: stopped (port ${PORT})"
  fi
  exit 0
fi

# 1. Ensure uv is installed (manages Python 3.11 cleanly without touching system Python)
if ! command -v uv >/dev/null 2>&1; then
  echo "==> Installing uv..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
fi

mkdir -p "$INSTALL_DIR" "$VOICES_DIR"
cp "$SCRIPT_DIR/local-tts-server.py" "$INSTALL_DIR/local-tts-server.py"

# Create voices README if missing
if [[ ! -f "$VOICES_DIR/README.txt" ]]; then
  cat > "$VOICES_DIR/README.txt" <<'EOF'
Drop clean 4-8 second reference voice clips here for zero-shot Thai voice cloning (F5-TTS-TH):
  default.wav  + default.txt   (used automatically when no speaker voice matches)
  narrator.wav + narrator.txt  (used when narration.json beat has speaker: "narrator")
  ghost.wav    + ghost.txt     (used when narration.json beat has speaker: "ghost")

Recommended audio format:
  ffmpeg -i input.mp3 -ac 1 -ar 24000 default.wav
Put the exact spoken Thai transcript of default.wav inside default.txt (single line, UTF-8).
EOF
fi

# 2. Create Python 3.11 venv if missing
if [[ ! -d "$INSTALL_DIR/.venv" ]]; then
  echo "==> Creating Python 3.11 virtual environment..."
  uv venv --python 3.11 "$INSTALL_DIR/.venv"
fi

# 3. Install core server + selected TTS backends
echo "==> Installing FastAPI/Uvicorn server dependencies..."
uv pip install --python "$INSTALL_DIR/.venv/bin/python" fastapi uvicorn soundfile numpy

if [[ "$BACKEND" == "all" || "$BACKEND" == "thai" ]]; then
  echo "==> Installing Thai TTS backend (f5-tts-th)..."
  uv pip install --python "$INSTALL_DIR/.venv/bin/python" f5-tts-th
fi

if [[ "$BACKEND" == "all" || "$BACKEND" == "en" ]]; then
  if [[ "$IS_APPLE_SILICON" -eq 1 ]]; then
    echo "==> Installing Apple Silicon MLX English/Multilingual backend (mlx-audio + misaki)..."
    uv pip install --python "$INSTALL_DIR/.venv/bin/python" mlx-audio "misaki[en]" num2words \
      "https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"
  else
    echo "    (Skipping mlx-audio on non-Apple Silicon machine; f5-tts-th handles synthesis.)"
  fi
fi

if [[ "$MODE" == "start" ]]; then
  echo "==> Starting Code Motion Local TTS on http://127.0.0.1:${PORT} ..."
  echo "    Voices dir: ${VOICES_DIR}"
  echo "    (First synthesis downloads open model weights from Hugging Face into your local cache.)"
  export PYTORCH_ENABLE_MPS_FALLBACK=1
  export LOCAL_TTS_HOST="127.0.0.1"
  export LOCAL_TTS_PORT="${PORT}"
  export LOCAL_TTS_VOICES_DIR="${VOICES_DIR}"
  exec "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/local-tts-server.py"
fi

cat <<EOF

Code Motion Self-Hosted Local TTS is ready!

1. (For Thai voice cloning) Drop a 4-8s Thai sample into:
   ${VOICES_DIR}/default.wav
   ${VOICES_DIR}/default.txt  (exact transcript of default.wav)

2. Start the local server (leave running in a terminal):
   bun run tts:local
   # or: bash scripts/setup-local-tts.sh --start

3. Add to examples/tutorial/.env (keeps OpenAI Cloud completely separate):
   LOCAL_TTS_URL=http://127.0.0.1:${PORT}/v1
   TTS_FALLBACK_CHAIN=local,paxa,gcp,edge

4. Generate unlimited \$0 voiceovers:
   bun run voiceover <video-id> --engine local
   bun run voiceover-beats <video-id> --engine local
EOF
