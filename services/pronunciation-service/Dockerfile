FROM python:3.11-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=5051 \
    TORCH_HOME=/app/cache/torch \
    HF_HOME=/app/cache/huggingface

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    espeak-ng \
    ffmpeg \
    libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

# torch bản CPU: bản mặc định trên PyPI cho Linux kéo theo thư viện CUDA (vài GB) mà service không dùng.
# Cài trước để requirements.txt thấy torch/torchaudio đã có và không tải lại bản CUDA.
COPY requirements.txt .
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
    "torch>=2.4.0" "torchaudio>=2.4.0" && \
    pip install --no-cache-dir -r requirements.txt

# Tải sẵn weights của Wav2Vec2 lúc build image (tránh download ~1.2GB lúc runtime)
RUN mkdir -p /app/cache/torch /app/cache/huggingface && \
    python -c "from transformers import Wav2Vec2Processor, Wav2Vec2ForCTC; \
    m='facebook/wav2vec2-lv-60-espeak-cv-ft'; \
    Wav2Vec2Processor.from_pretrained(m); \
    Wav2Vec2ForCTC.from_pretrained(m, use_safetensors=False)"

COPY . .

EXPOSE 5051

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\", \"5051\")}/health')" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-5051}"]
