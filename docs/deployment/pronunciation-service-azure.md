# Deploy Pronunciation Service lên Azure App Service for Containers

Hướng dẫn này dùng chung hệ sinh thái Azure App Service và GitHub OIDC hiện có của `Helix` (`.github/workflows/main_helix.yml`).

## Kiến trúc & Lưu ý tài nguyên

- **Service**: Python 3.11 + FastAPI + PyTorch (CPU) + `facebook/wav2vec2-lv-60-espeak-cv-ft` (~1.2 GB weights tải sẵn lúc build Docker image) + `espeak-ng` + `ffmpeg`.
- **Port**: `5051` (`WEBSITES_PORT=5051`).
- **RAM khuyến nghị**: Tối thiểu **B2 (3.5 GB RAM, 2 vCPU)** hoặc **P1v3**. Không nên dùng `B1` (1.75 GB RAM) vì model Wav2Vec2 + PyTorch có thể bị OOM khi load hoặc xử lý audio.
- **Cold-start timeout**: Set `WEBSITES_CONTAINER_START_TIME_LIMIT=600` (giây) để App Service đủ thời gian pull image (~2.5 GB) và nạp model vào RAM.

---

## Bước 1: Tạo Web App for Containers và nối với ACR có sẵn

Bạn đã có sẵn **Azure Container Registry (ACR)**. Mở PowerShell (đã cài `az` CLI và chạy `az login`), chạy script trong repo:

```powershell
./scripts/provision-pronunciation-azure.ps1 `
  -ResourceGroup "<TEN_RESOURCE_GROUP>" `
  -AcrName "<TEN_ACR_KHONG_CO_AZURECR_IO>" `
  -WebAppName "<TEN_WEBAPP_VD_helix-pronunciation>" `
  -PlanSku "B2" `
  -BuildInitialImage `
  -LinkMainHelixApp
```

> **Giải thích cờ:**
> - `-BuildInitialImage`: dùng `az acr build` build và push image trực tiếp trên cloud (không cần cài Docker trên máy).
> - `-LinkMainHelixApp`: tự động cập nhật `PronunciationService__Enabled=true`, `PronunciationService__BaseUrl`, `PronunciationService__TimeoutSeconds=60` trên App Service `Helix`.
> - Nếu tạo Web App bằng Azure Portal thay vì script, hãy cấu hình thủ công:
>   1. **Publish**: `Container`, **OS**: `Linux`, **Pricing plan**: `B2` trở lên.
>   2. **Container**: chọn ACR của bạn (bật **Managed Identity** và gán quyền `AcrPull` trên ACR cho Web App).
>   3. **Environment variables** trên Web App mới:
>      - `WEBSITES_PORT` = `5051`
>      - `PORT` = `5051`
>      - `WEBSITES_CONTAINER_START_TIME_LIMIT` = `600`
>      - `GOP_SIGMOID_THETA` = `-1.5`
>      - `GOP_SIGMOID_K` = `1.2`
>      - `GEMINI_API_KEY` = `(tùy chọn; backend gửi include_feedback=false nên không bắt buộc)`
>      - `INTERNAL_API_KEY` = `(xem Bước 5; đặt SAU khi backend đã có PronunciationService__ApiKey)`
>   4. **Health check**: đặt path là `/health` và bật **Always On**.

---

## Bước 2: Cấu hình GitHub OIDC (Secrets)

Workflow [.github/workflows/pronunciation_service.yml](../../.github/workflows/pronunciation_service.yml) ưu tiên dùng 3 OIDC secrets riêng nếu được khai báo (nếu không sẽ fallback về 3 OIDC secrets của `main_helix.yml`):

- `AZURE_PRONUNCIATION_CLIENT_ID`
- `AZURE_PRONUNCIATION_TENANT_ID`
- `AZURE_PRONUNCIATION_SUBSCRIPTION_ID`

Đảm bảo Service Principal tương ứng có quyền trên Resource Group chứa ACR và Web App (`Contributor`, hoặc tối thiểu `AcrPush` trên ACR + `Website Contributor` trên Web App), và có Federated Credential cho `repo:<OWNER>/<REPO>:ref:refs/heads/main`.

---

## Bước 3: Khai báo GitHub Repository Variables

Trong GitHub repo **Settings -> Secrets and variables -> Actions -> Variables**, thêm:

| Variable | Giá trị ví dụ |
|---|---|
| `AZURE_ACR_NAME` | `myhelixacr` *(chỉ tên registry, không kèm `.azurecr.io`)* |
| `AZURE_PRONUNCIATION_WEBAPP_NAME` | `helix-pronunciation` |
| `AZURE_PRONUNCIATION_APP_URL` | `https://helix-pronunciation.azurewebsites.net` *(tùy chọn)* |
| `AZURE_PRONUNCIATION_DEPLOY_ENABLED` | `true` |

---

## Bước 4: Kết nối Backend `Helix` với Pronunciation Service

Nếu chưa chạy cờ `-LinkMainHelixApp`, vào Azure Portal -> App Service **`Helix`** -> **Settings -> Environment variables**, thêm:

- `PronunciationService__Enabled` = `true`
- `PronunciationService__BaseUrl` = `https://<TEN_WEBAPP>.azurewebsites.net`
- `PronunciationService__TimeoutSeconds` = `60`

Sau đó kiểm tra:
- `GET https://<TEN_WEBAPP>.azurewebsites.net/health` trả về `200 OK` với `"status": "ok"`.

---

## Bước 5: Khoá nội bộ (chỉ backend được gọi service)

Service có URL public trên `*.azurewebsites.net`. Khi biến `INTERNAL_API_KEY` được đặt, mọi request trừ `/health` phải mang header `X-Internal-Key` đúng giá trị, nếu không trả `401`. Khi chưa đặt thì service mở như cũ, nên deploy code mới không làm gián đoạn gì.

Làm **đúng thứ tự** để không có lúc backend gọi mà thiếu khoá:

1. Tạo một chuỗi ngẫu nhiên dài (ví dụ `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')` trong PowerShell).
2. App Service **`Helix`** → Environment variables: thêm `PronunciationService__ApiKey` = chuỗi đó → Apply (app restart). Lúc này backend đã gửi header, service vẫn chưa kiểm tra.
3. Web App **pronunciation** → Environment variables: thêm `INTERNAL_API_KEY` = cùng chuỗi → Apply.
4. Kiểm tra:
   - `GET https://<TEN_WEBAPP>.azurewebsites.net/health` → `200` (health check của Azure, Docker và CI không cần khoá).
   - `GET https://<TEN_WEBAPP>.azurewebsites.net/api/v1/tts/synthesize?text=Hello` → `401`.
   - `GET https://<APP_HELIX>/api/tts/synthesize?text=Hello` → file MP3 (đi qua backend, có khoá).

Script provision nhận `-InternalApiKey "<chuỗi>"` cùng `-LinkMainHelixApp` để đặt cả hai biến một lần (dùng cho service mới tạo, chưa có traffic).

**Tuỳ chọn trên Web App pronunciation:** `MAX_AUDIO_SECONDS` (mặc định `60`; tính sau khi đã cắt im lặng đầu/cuối, dài hơn thì trả `400` và lượt đó không có điểm phát âm), `MAX_UPLOAD_BYTES` (mặc định 12 MB).

**Giới hạn AI Speaking trên App Service `Helix`** (theo từng học sinh, không theo IP vì cả trường thường chung một IP NAT; áp cho lượt nói, Fix it và tạo báo cáo):
- `RateLimiting__AiSpeaking__PermitLimit` (mặc định `20` request/phút)
- `RateLimiting__AiSpeaking__DailyLimit` (mặc định `300` request/24 giờ). Bộ đếm nằm trong bộ nhớ: restart app thì đếm lại từ đầu.

**Ghim phiên bản thư viện (nên làm một lần):** `requirements.txt` đang dùng `>=`, nên mỗi lần build image có thể kéo bản mới, trong khi `calibration.json` được fit trên một bản cụ thể. Không ghim theo venv trên máy dev (Python 3.12, image dùng 3.11). Cách an toàn: Web App pronunciation → **SSH** → chạy `pip freeze`, rồi chép phiên bản của `torch`, `torchaudio`, `transformers`, `numpy`, `phonemizer`, `edge-tts` (là các bản đang chạy ổn trên Azure) vào `requirements.txt` và Dockerfile.

---

## Giọng AI Speaking (Edge TTS) chạy chung trong service này

Pronunciation Service cũng phục vụ giọng đọc cho AI Speaking (`GET /api/v1/tts/synthesize`, `POST /api/v1/tts/warmup`, thư viện `edge-tts`), thay cho `ai-voice-service` riêng trước đây (đã xoá). Frontend gọi qua backend: `/api/tts/synthesize` và `/api/tts/warmup` (backend chuyển tiếp tới `PronunciationService__BaseUrl`, stream audio về nguyên vẹn). Không cần thêm biến môi trường nào ngoài Bước 4.

- **Kiểm tra Edge TTS chạy được từ Azure** (Edge là endpoint không chính thức, có thể chặn một số IP datacenter):
  `https://<APP_HELIX>/api/tts/synthesize?text=Hello%20from%20Azure` phải trả về file MP3. Gọi thẳng service (`https://<TEN_WEBAPP>.azurewebsites.net/api/v1/tts/synthesize?...`) chỉ được khi chưa bật khoá nội bộ (Bước 5), hoặc khi gửi kèm header `X-Internal-Key`.
- **Khi Edge lỗi**: backend trả `503`, trình duyệt tự đọc bằng giọng `speechSynthesis` có sẵn và tạm dùng giọng này 60 giây trước khi thử lại giọng neural. Câu nào sau 8 giây chưa phát được cũng chuyển sang giọng trình duyệt.
- **Khi Microsoft đổi giao thức** (lỗi 403 hàng loạt): nâng `edge-tts` trong `requirements.txt` rồi deploy lại service.
- **Tuỳ chọn** trên Web App: `TTS_DEFAULT_VOICE` (mặc định `en-US-AvaNeural`; tránh các giọng Multilingual vì chậm và hay lỗi), `TTS_CACHE_MAX_FILES` (mặc định `3000` file MP3 trong `/app/cache/tts`; cache mất khi container khởi động lại, không sao).
- **Giới hạn** trên App Service `Helix`: endpoint `/api/tts/*` ẩn danh (thẻ `<audio>` không gửi được bearer token), giới hạn theo IP bằng `RateLimiting__TextToSpeech__PermitLimit` (mặc định `600` request mỗi 60 giây).
