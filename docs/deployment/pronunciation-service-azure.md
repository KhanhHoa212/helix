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
