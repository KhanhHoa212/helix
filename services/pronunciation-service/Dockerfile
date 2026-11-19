FROM python:3.11-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    TORCH_HOME=/app/cache/torch \
    HF_HOME=/app/cache/huggingface

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ffmpeg \
    libsndfile1 \
    espeak-ng \
    && rm -rf /var/lib/apt/lists/*

# torch bản CPU: bản mặc định trên PyPI cho Linux kéo theo thư viện CUDA (vài GB) mà service không dùng.
# Cài trước để requirements.txt thấy torch/torchaudio đã có và không tải lại bản CUDA.
COPY requirements.txt .
RUN pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt

# Tải sẵn weights của Wav2Vec2 lúc build image (tránh download 1.2GB lúc runtime)
RUN python -c "from transformers import Wav2Vec2Processor, Wav2Vec2ForCTC; \
    m='facebook/wav2vec2-lv-60-espeak-cv-ft'; \
    Wav2Vec2Processor.from_pretrained(m); \
    Wav2Vec2ForCTC.from_pretrained(m)"

COPY . .

EXPOSE 5051

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "5051"]
