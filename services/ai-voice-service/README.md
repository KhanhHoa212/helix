# HELIX AI Voice Service (Edge-TTS)

Fast, low-latency, free Neural Text-to-Speech microservice for the HELIX English Learning Platform, powered by **FastAPI** and **edge-tts**.

---

## 1. Features

- **400+ Microsoft Edge Neural Voices**: Ultra-realistic voices (US, UK, AU accents) mapped directly to roleplay personas (Barista, Doctor, Job Interviewer, Travel Guide, etc.).
- **Smart File & Memory Caching**: Computes SHA-256 hash of `(voice, rate, pitch, text)` and stores generated `.mp3` files in `cache/`. Re-synthesizing identical phrases (like scenario opening prompts) returns in **0ms**!
- **FastAPI Async Streaming**: Delivers `audio/mpeg` streams directly playable in Google Chrome, Safari, Edge, and mobile browsers.
- **Cache Warm-up API**: Allows pre-generating all scenario opening prompts on server startup.

---

## 2. Quick Start

### Option A: Run with Docker (Recommended for Production & CI)
```bash
cd services/ai-voice-service
docker compose up -d
```
Container starts automatically on port `5050` with audio volume caching mounted to `./cache`.

### Option B: Windows (1-Click without Docker)
Double-click `run.bat` or run in terminal:
```cmd
cd services\ai-voice-service
run.bat
```

### Option C: Manual Python Setup
```bash
cd services/ai-voice-service
python -m venv venv

# Windows
venv\Scripts\activate
# Linux/macOS
source venv/bin/activate

pip install -r requirements.txt
python run.py
```

Service will be available at: **`http://localhost:5050`**
- Swagger Documentation: **`http://localhost:5050/docs`**
- Health Check: **`http://localhost:5050/health`**

---

## 3. API Endpoints

### 3.1 Synthesize Speech
```http
GET /api/v1/tts/synthesize?text=Hello+welcome+to+our+cafe!&voice=en-US-JennyNeural&rate=+0%
```

Response: `audio/mpeg` binary stream.

### 3.2 List Curated Voices
```http
GET /api/v1/tts/voices
```

Response:
```json
{
  "voices": [
    {
      "id": "en-US-JennyNeural",
      "name": "Jenny (US)",
      "gender": "Female",
      "locale": "en-US",
      "style": "Warm, friendly, natural",
      "roles": ["Barista", "Store Clerk", "Friendly Peer"]
    },
    ...
  ]
}
```

### 3.3 Warm-up Cache
```http
POST /api/v1/tts/warmup
Content-Type: application/json

{
  "items": [
    {
      "text": "Good morning! Welcome to Central Brew. What can I get started for you today?",
      "voice": "en-US-JennyNeural"
    }
  ]
}
```
