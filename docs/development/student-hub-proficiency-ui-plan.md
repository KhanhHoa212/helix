# Kế hoạch Nâng cấp Giao diện & Trải nghiệm Học tập Học sinh (Learning Hub & Hồ sơ năng lực)

> **Ngày lập:** 2026-12-04  
> **Cập nhật lần cuối:** 2026-12-08 (trạng thái thật: B1 và B2-v2 đã commit; thêm bài kiểm tra chạy thật trên backend thật)  
> **Nhánh làm việc:** `feature/de180869/personalised-learning`  
> **Phạm vi:** Nâng cấp trực quan hóa, phân cấp hành động (CTA hierarchy), nhịp học tập (engagement/momentum) và mật độ thông tin hợp lý cho 2 màn hình lõi của học sinh:
> - **Learning Hub** (`/student/learning`)
> - **Hồ sơ năng lực** (`/student/proficiency`)
>
> **Tài liệu liên quan:**
> - [`docs/development/student-learning-flow-plan.md`](./student-learning-flow-plan.md) — Kiến trúc luồng Pha 1–3 và Kế hoạch học hằng ngày (`daily_study_plans`)
> - [`docs/development/self-study-test-plan.md`](./self-study-test-plan.md) — Quy chuẩn kiểm thử tự học & tối ưu tốc độ DB
> - [`docs/development/frontend/frontend.md`](./frontend/frontend.md) — Kiến trúc frontend & quy chuẩn styling

---

## 0. Trạng thái hiện tại & Tổng hợp chẩn đoán

### 0.1. Trạng thái tiến độ
- **Chặng A (Hoàn tất nền tảng Pha 3 & tối ưu DB):** **ĐÃ XONG** — đã xác nhận `db 7 cmd` trên DB chung (`log-20261204_004.txt`), qua toàn bộ kiểm thử (`4712/4712` unit tests, `--self-study`, `--self-study-ai`, `--native`, frontend static & Playwright), đã commit (`d807491b` → `13254c59`, vào `develop` qua PR #183) và đã áp migration `20261203194221_AddDailyStudyPlans` để bật **Kế hoạch hôm nay** cùng mục tiêu **5 / 10 / 15 phút/ngày**.
- **Chặng B — Đợt B1 (Learning Hub — Ocean Brand Hero & thẻ trực quan):** **ĐÃ TRIỂN KHAI VÀ COMMIT** (`45f5a1c9`; lúc triển khai đã qua `typecheck`, `lint`, `test:i18n`, `test:quality`, `build`, `test:learning-hub`, `test:self-study`):
  - Ocean Hero đại dương HELIX với `ProgressRing` ôm cá heo **Phin**, Stepping-Stone Path bấm thẳng vào bước kế tiếp, nút nhấn vật lý 3D trắng và `DailyGoalPicker tone="ocean"`.
  - 3 thẻ Tự học pastel có độ nổi đáy (`indigo` Ngữ pháp, `emerald` Từ vựng, `sky` Đọc hiểu), nhãn `Số câu:`, tách `Trình độ đo` khỏi `Đang luyện`, thanh tiến độ mức theo `SelfStudyLevelProgress`, và 3 cổng `Nói / Nghe / Game` sắc nét trong khung nhìn đầu tiên.
  - Thẻ cột phải `StudentProficiencyCard`: vòng tròn CEFR `ProgressRing`, thanh 7 nấc CEFR rời (`PreA1 → C2`), phân cấp rõ nút **`Xem hồ sơ năng lực →`** với khung **`Làm lại bài kiểm tra`** đặt gọn ở chân thẻ.
- **Chặng B — Đợt B2-v2 (Hồ sơ năng lực — Kiến trúc 3 tầng dung hòa, `PR-1` → `PR-6`):** **ĐÃ TRIỂN KHAI VÀ COMMIT** (`86a9d2bc`) — thay thế bản nháp `UI-4` → `UI-6` trước đó bằng thiết kế gọn hóa theo 3 tầng (giảm từ ~4 màn hình xuống ~1,4–1,6 màn hình, giữ 100% thông tin đánh giá).
- **Kiểm tra chạy thật (2026-12-08):** Hub và Hồ sơ năng lực đã được kiểm trên backend và PostgreSQL thật qua trình duyệt, không còn chỉ dựa vào API giả lập: `backend/tools/Helix.LearningAcceptance` (`--serve`) cùng `npm run test:learning:live`. Đạt cho học sinh chưa xếp lớp, đang làm dở bài xếp lớp và đã xếp lớp; Hub, Kế hoạch hôm nay và Hồ sơ năng lực cùng chỉ một kỹ năng. Chi tiết ở mục 3.2 của [student-learning-flow-plan.md](student-learning-flow-plan.md).

### 0.2. Chẩn đoán thực tế trên 4 ảnh chụp trang Hồ sơ năng lực (`/student/proficiency`, tài khoản `PreA1`)

| Vấn đề | Biểu hiện trên ảnh thực tế | Nguyên nhân gốc |
|---|---|---|
| **Lặp thông tin ngang tầng** | `"PreA1"` lặp ~8 lần ở màn hình đầu (vòng tròn, tiêu đề, đường mốc CEFR 130 px, nhãn radar, từng kỹ năng); `"Đọc hiểu là kỹ năng yếu nhất"` lặp 4 lần giữa Hero, Nhận xét AI và Ma trận. | Dải `Lộ trình CEFR 1/7` trùng hoàn toàn với vòng `PreA1 · 1/7`; các khối độc lập cùng nhắc lại một kết luận. |
| **Hai khối "bước tiếp theo" cạnh tranh** | Dải `Bước luyện tiếp theo` ở Hero và 3 thẻ `Bước tiếp theo` (kèm 3 link `Luyện tập →`) trong khối Nhận xét AI cùng hiện mở. | Không phân tách giữa **1 hành động chính từ Planner** và **lời khuyên đọc thêm từ AI**. |
| **Cài đặt ít dùng chiếm 1/3 màn hình đầu** | Thẻ `Mục tiêu của bạn` chiếm cả cột phải (`lg:col-span-4`) cạnh Hero, còn nửa dưới bị hụt trống do Hero quá cao (~720 px). | Gộp cấu hình học tập tĩnh với khu vực tổng quan năng lực. |
| **Radar bị trống với học sinh mới (`PreA1`, 3/7 kỹ năng)** | Đa giác Radar chỉ là 1 chấm nhỏ ở tâm giữa hộp lớn chiếm gần nửa chiều ngang Ocean Hero. | Radar phát huy mạnh khi xem so sánh tổng thể ở lớp chi tiết hoặc khi đã đo ≥ 4–5 kỹ năng; không nên chiếm cố định ~430 px chiều cao Hero. |
| **Quá nhiều chữ mở sẵn ở lớp ngoài** | Đoạn AI ~90 từ + trích dẫn + 3 hộp lời khuyên chiếm trọn màn hình thứ 2; bảng `Các bài kiểm tra (12)` chiếm trọn màn hình thứ 4; 4 kỹ năng chưa đo lặp 4 dòng hệt nhau; trong Ma trận, `Mục tiêu tiếp theo` bị đẩy xuống dưới 2 đoạn chữ dài. | Thiếu phân tầng **Progressive Disclosure** (hiện thẳng những gì để hành động ngay, thu gọn 1 chạm phần phân tích sâu & tra cứu). |

---

## 1. Nguyên tắc thiết kế & Ràng buộc bất biến

Mọi thay đổi trong kế hoạch này **bắt buộc** tuân thủ:

1. **Thuần Frontend — 0 sửa Backend, 0 đổi Database, 0 thêm thư viện UI mới:** Toàn bộ dữ liệu (`levelProgress`, `minutes`, `detailTag`, `measuredLevel`, `practiceLevel`, `DailyPlan`, `weeklyActiveDays`, `ProficiencySummary`, `history`) **đã có sẵn** trong các API hiện tại.
2. **Giữ nguyên Design System HELIX & phong cách Nổi khối đại dương:**
   - Giữ token màu trong `frontend/src/index.css`, phông `Inter` (`--app-font`), góc bo chuẩn Bento, bảng màu kỹ năng nhất quán (`indigo` Ngữ pháp, `emerald` Từ vựng, `sky` Đọc hiểu, `amber` Nghe, `rose` Nói, `purple` Viết, `teal` Phát âm).
   - Không biến trang học sinh thành thanh toolbar phẳng khô cứng kiểu công cụ quản trị: giữ điểm neo thị giác **Ocean Hero đại dương HELIX** (`from-[#082e4f] via-[#0c4a7a] to-[#0369a1]`), vòng `ProgressRing`, và độ nổi xúc giác vừa đủ.
3. **100% đúng nghiệp vụ & quy tắc sản phẩm HELIX:**
   - **Phân biệt rõ 3 khái niệm mức:** *Trình độ chung* (`PreA1`) · *Trình độ đo được từng kỹ năng* (`Ngữ pháp PreA1`) · *Mức đang tự luyện* (`Đang luyện A1/A2`) — tuyệt đối không gộp phẳng làm mất dấu tiến bộ tự luyện.
   - **Một nguồn gợi ý hành động duy nhất:** Nút chính và các bước tiếp theo ở Tầng hành động chỉ lấy từ **`DailyPlan` / `RecommendationPlanner` của server** — **không** trộn 3 thẻ lời khuyên của AI vào khối hành động chính, và **không** gắn phân số `X/Y` rời rạc từ bảng căn cứ làm lý do hành động.
   - **Không đánh đồng mục tiêu ngày với thời lượng 1 bài:** `5 | 10 | 15 phút` là **mục tiêu mỗi ngày (`DailyPlan.goalMinutes`)** (tổng 1–3 bước); 1 bài lẻ chỉ khoảng ~5 phút. Không viết kiểu `Luyện Đọc hiểu · 15 phút`.
   - **4 kỹ năng chưa đo trỏ đúng lối luyện riêng:** Bài xếp lớp hiện tại **chỉ đo 3 kỹ năng (Ngữ pháp, Từ vựng, Đọc hiểu)**, không đo Nghe / Nói / Viết / Phát âm. Không được gom 4 kỹ năng chưa đo kèm lời kêu gọi sai `"Làm bài kiểm tra"`; mỗi chip kỹ năng chưa đo vẫn mở đúng hướng dẫn mở khóa & lối luyện tương ứng (Nghe → Listening YouTube, Nói/Phát âm → AI Speaking, Viết → Bài tập trên lớp).
   - **Thanh tiến độ tự luyện 100% theo dữ liệu server (`computeLevelProgressVisual`):** Chỉ tính từ `SelfStudyLevelProgress` (`answered/window`, `correct/neededCorrect`, `sessions/minSessions`, trần/đỉnh), không bịa số.
   - **Không ẩn bớt kỹ năng ưu tiên học sinh đã chọn** trong `LearningGoalsCard`; không đụng vào Speaking/Roleplay, thuật toán Placement, AI sinh câu hỏi, hay cầu nối DeepSeek tạm thời (đã gỡ ngày 2026-12-09).
4. **Song ngữ EN/VI & kiểm thử minh bạch:**
   - Mọi khóa chữ mới trong `frontend/src/shared/i18n/locales/en.json` và `frontend/src/shared/i18n/locales/vi.json` phải đối xứng 100% (`npm run test:i18n` xanh).
   - Khi thay đổi cấu trúc hiển thị mặc định (ví dụ đưa `LearningGoalsCard` vào Drawer, thu gọn Nhận xét AI, thu gọn bảng Lịch sử), **cập nhật rõ ràng các ca kiểm thử tương ứng** trong `frontend/scripts/proficiency.browser.mjs` và bảo toàn toàn bộ hợp đồng `data-*` cốt lõi.

---

## 2. Đợt B1 — Learning Hub (`/student/learning`) *(Đã hoàn thành trên working tree)*

| Hạng mục | Tệp | Kết quả đã triển khai |
|---|---|---|
| Helper & Ring | `self-study/levelProgressVisual.ts`, `self-study/components/ProgressRing.tsx` | Tính thanh tiến độ chuẩn server; vòng tròn tiến độ SVG mượt, tôn trọng `prefers-reduced-motion`. |
| `UI-1` | `placement/components/StudentProficiencyCard.tsx` | Vòng CEFR `ProgressRing` kèm tên bậc; 7 nấc CEFR rời (`PreA1 → C2`) theo màu kỹ năng; nút **`Xem hồ sơ năng lực →`** nền xanh thương hiệu nhạt nổi bật; khung `Làm lại bài kiểm tra` đặt gọn ở chân thẻ (chỉ lên `primary` khi chưa thi, có bài dở, hoặc chạm trần sẵn sàng thi lại). |
| `UI-2` | `ai-practice/components/AiPracticeHubView.tsx`, `self-study/components/DailyPlanMission.tsx`, `self-study/components/DailyGoalPicker.tsx` | Ocean Hero đại dương HELIX với `ProgressRing` ôm cá heo **Phin**, tách `detailTag` thành pill riêng, Stepping-Stone Path bấm thẳng mở bài, nút nhấn vật lý 3D trắng, `DailyGoalPicker tone="ocean"`, dải chuỗi tuần rực sáng ở chân Hero; 3 thẻ `Nói / Nghe / Game` nền pastel sắc nét. |
| `UI-3` | `self-study/components/HubSelfStudySection.tsx` | Bỏ hộp trắng nặng, thêm nhãn `Số câu:`, thẻ pastel có độ nổi đáy `3px` theo màu kỹ năng, tách gọn `Đang luyện` + `Trình độ đo`, thanh tiến độ mức theo `levelProgress`. |

---

## 3. Đợt B2-v2 — Tái thiết kế Hồ sơ năng lực (`/student/proficiency`) theo Kiến trúc 3 Tầng Dung Hòa

### 3.1. Phân chia 3 tầng thông tin (không xóa dữ liệu, chỉ xếp lại lớp hiển thị)

- **Hiện thẳng (lớp ngoài, gọn trong ~1,4–1,6 màn hình):**
  - Mức tổng thể + vị trí 7 chấm CEFR mini + đích kế tiếp + chip độ tin cậy (`Dựa trên N bài ⓘ`).
  - **Một khối hành động học tiếp theo duy nhất** (từ `DailyPlan` / `RecommendationPlanner`) + mục tiêu số phút/ngày (`5 | 10 | 15 phút`) + liên kết phụ thi lại (chỉ lên nút chính khi chạm trần & hết 5 ngày chờ).
  - Câu tiêu đề tóm tắt 1 dòng của nhận xét AI (`headline`) + chip `Thế mạnh / Ưu tiên`.
  - Ma trận 7 kỹ năng gọn (3 kỹ năng đã đo giữ rõ `Trình độ → Đang luyện`, 4 kỹ năng chưa đo dạng 4 chip gọn 2×2; bên phải ưu tiên **Thanh bậc → Tiến độ tự luyện → Mục tiêu tiếp theo → tóm gọn Làm được / Cần sửa**).
- **Lớp chi tiết mở 1 chạm (thu gọn mặc định):**
  - **Mục tiêu học tập & Kỹ năng ưu tiên** → Ngăn trượt (Drawer) mở từ chip **`Mục tiêu ✎`** trên Ocean Hero.
  - **Bản đồ Radar 7 kỹ năng** → Nút gạt **`[Chi tiết 7 kỹ năng | Bản đồ Radar]`** ngay góc Ma trận 7 kỹ năng.
  - **Giải thích mức tổng thể CEFR & độ tin cậy** → Popover từ chip **`Dựa trên N bài ⓘ`**.
  - **Phân tích AI đầy đủ** (đoạn ~90 từ, trích dẫn động viên, 3 thẻ phương pháp học, thông số 30 ngày) → Nút **`Xem nhận xét đầy đủ ▾`** trên dải tóm tắt AI.
  - **Chi tiết câu dài ở `Bạn làm được / Cần cải thiện`** → Cắt gọn tối đa 2–3 dòng kèm **`Xem thêm`** khi dài.
  - **Căn cứ đánh giá theo từng band CEFR (`2/2`, `8/11`, `3/7`)** → `SkillBasisPanel` thu gọn mặc định (`defaultOpen={false}`).
  - **Lịch sử kiểm tra (`Các bài kiểm tra của bạn (12)`)** → Thanh tóm tắt 1 dòng mở bảng phân trang đầy đủ.

### 3.2. Wireframe vùng nhìn đầu tiên (`1440×900`)

```text
┌─────────────────────────────────────────────────────────────────────────────────────┐
│ (PreA1)  Mức PreA1 · Khởi động        │  HỌC TIẾP THEO · Kế hoạch hôm nay (0/3)     │
│   1/7    ●─○─○─○─○─○─○  Đích: A1      │  Đọc hiểu — kỹ năng yếu nhất của bạn        │
│          [12 bài ⓘ]  [Mục tiêu ✎]     │  [ → Luyện Đọc hiểu ngay ]   5 | 10 | 15p   │
│                                       │  Sau đó: Ngữ pháp · Từ vựng   ↻ Thi lại     │
└─────────────────────────────────────────────────────────────────────────────────────┘
  ✦ Nhận xét AI: "Bạn đang ở mức PreA1 đồng đều, ưu tiên Đọc hiểu..."   [Xem đầy đủ ▾]

  Ma trận 7 kỹ năng · Đã đo 3/7                              [ Chi tiết | Bản đồ Radar ]
┌───────────────────────────┬─────────────────────────────────────────────────────────┐
│ ĐÃ ĐÁNH GIÁ (3)           │ Ngữ pháp  [PreA1] · Đúng tiến độ        [Luyện ngay →]  │
│ • Ngữ pháp   PreA1 → A1   │ ▓▓▓▓▓▓▓▓▓░░░░░░░░░░  Đang luyện A1 · 9/20 câu lên A2    │
│ • Từ vựng    PreA1 → A2   │ ⚑ Mục tiêu: Làm chủ thì hiện tại đơn & đại từ...        │
│ • Đọc hiểu   PreA1        │ ✓ Làm được (2–3 dòng...) | ✎ Cần sửa (2–3 dòng...)      │
│ ───────────────────────── │ ▸ Căn cứ đánh giá · Xem chi tiết theo từng mức          │
│ CHƯA ĐO (4)               │                                                         │
│ [🎧 Nghe]  [🎤 Nói]       │                                                         │
│ [✏️ Viết]  [🔊 Phát âm]   │                                                         │
└───────────────────────────┴─────────────────────────────────────────────────────────┘
  ▸ Các bài kiểm tra của bạn (12) · Gần nhất 01/12/2026 — Mức PreA1        [Xem bảng ▾]
```

*Tổng chiều cao vùng Hero + dải AI ≈ **290–320 px** (giảm mạnh so với ~720 px + ~520 px trước đó), giúp ở `1440×900` hiển thị ngay phần lớn Ma trận 7 kỹ năng mà không cần cuộn.*

### 3.3. Chi tiết từng hạng mục (`PR-1` → `PR-6`)

#### `PR-1` — Nén gọn Ocean Hero hợp nhất Tầng 1 + Tầng 2 (`ProficiencyProfilePage.tsx`)
- Mở rộng Hero ra trọn **12 cột (`lg:col-span-12`)** sau khi chuyển `Mục tiêu của bạn` sang ngăn trượt (Drawer).
- **Nửa trái Ocean Hero (`lg:col-span-6`):**
  - Vòng **`ProgressRing` (`size={72}`)** hiển thị `PreA1` + `1/7`, cạnh tiêu đề `Mức PreA1 · Khởi động` và dải **7 chấm CEFR mini inline** (`●─○─○─○─○─○─○`) kèm badge `Đích: A1` (xóa hoàn toàn dải ngang `Lộ trình CEFR 1/7` 130 px lặp bên dưới!).
  - Dải chip hành động nhỏ:
    - Chip **`Dựa trên {{count}} bài ⓘ`** (mở popover giải thích mức tổng thể = trung bình kỹ năng đã đo, ngày bài gần nhất, số kỹ năng đã đo, và ghi chú giữ mức `holding` nếu có).
    - Chip **`Mục tiêu ✎`** (hiển thị số kỹ năng ưu tiên đang chọn, ví dụ `Mục tiêu (5) ✎`; bấm vào mở Drawer `LearningGoalsCard`).
  - Trường hợp chưa đo (`!level`): giữ Phin + thông điệp mời làm bài xếp lớp + nút trắng nổi `Đến Trung tâm học tập`.
- **Nửa phải Ocean Hero (`lg:col-span-6` — Thẻ kính mờ `HỌC TIẾP THEO`):**
  - Nguồn dữ liệu duy nhất: `useDailyPlan()` + `overview.items[0]` (`RecommendationPlanner`).
  - **Trạng thái bình thường:**
    - Nhãn trạng thái: `KẾ HOẠCH HÔM NAY · X/Y bước` (nếu có `DailyPlan`) hoặc `BƯỚC LUYỆN TIẾP THEO`.
    - Tiêu đề ngắn gọn (`Luyện Đọc hiểu`) + 1 dòng lý do chuẩn từ server (`selfStudy:reasons.*`, không tự ghép phân số `8/11`).
    - **1 nút nhấn vật lý 3D trắng duy nhất (`→ Luyện Đọc hiểu ngay`)** + **`DailyGoalPicker compact tone="ocean"`** (`5 | 10 | 15 phút`) nằm cùng khu vực (vì mục tiêu phút điều khiển trực tiếp số bước kế hoạch ngày).
    - Các bước tiếp theo từ `DailyPlan.steps` (nếu có) hiển thị dưới dạng chip phụ gọn (`Sau đó: Ngữ pháp · Từ vựng`).
    - Liên kết phụ **`Làm lại bài kiểm tra`** đặt gọn ở góc phải (khi đang trong 5 ngày chờ, hiện rõ ngày mở thi lại `Thi lại từ dd/MM`).
  - **Trạng thái đặc biệt (chạm trần mức luyện & hết 5 ngày chờ, hoặc có bài xếp lớp đang làm dở):**
    - Thẻ kính mờ tự đổi sang `PlacementRetakePanel` với nút chính nổi bật **`Làm lại bài kiểm tra để mở mức cao hơn`** / **`Làm tiếp bài kiểm tra`** (giữ trọn quy tắc nghiệp vụ Pha 1).

#### `PR-2` — Chuyển `LearningGoalsCard` sang Ngăn trượt (Drawer) (`LearningGoalsCard.tsx`, `ProficiencyProfilePage.tsx`)
- Khi bấm chip **`Mục tiêu ✎`** trên Ocean Hero, mở ngăn trượt bên phải (slide-over drawer dùng overlay sạch, đóng bằng `Esc` / nút `×` / bấm nền, giữ focus accessibility).
- Bên trong Drawer giữ nguyên toàn bộ tính năng của `LearningGoalsCard`:
  - Trạng thái trống ấm áp (thẻ mời thiết lập) hoặc danh sách đầy đủ **100% kỹ năng ưu tiên học sinh đã chọn** (highlight `Ưu tiên hôm nay`, không bao giờ cắt bớt) + danh sách mục tiêu học tập + chế độ sửa/lưu.
  - Vì `DailyGoalPicker` đã được đặt trực tiếp vào Tầng 2 trên Ocean Hero (nơi học sinh nhìn thấy ngay), trong Drawer không cần lặp lại bộ chọn phút (hoặc chỉ giữ đồng bộ 1 nơi duy nhất để tránh 2 `data-daily-goal` trùng nhau).

#### `PR-3` — Thu gọn mặc định `ProficiencySummaryCard` thành Tóm tắt AI 1 dòng (`ProficiencySummaryCard.tsx`)
- **Mặc định thu gọn:** Một dải thẻ trắng gọn (~56–64 px) hiển thị:
  - Icon `Sparkles` + nhãn ngắn `Nhận xét AI` + **1 câu `headline`** nổi bật (hoặc trạng thái `Đang viết nhận xét…` / fallback picks khi AI lỗi kèm nút thử lại).
  - Chip nhỏ `Thế mạnh` / `Ưu tiên` (nếu có) + nút **`Xem đầy đủ ▾`** (`aria-expanded`).
- **Khi bấm mở:** Bung mượt toàn bộ nội dung hiện có:
  - Đoạn văn phân tích tổng quan, khung câu động viên, **3 thẻ gợi ý phương pháp học** (giữ link `Luyện tập →` nhỏ dạng phụ, không tranh nút chính Hero), và dòng chân trang `Dựa trên X bài kiểm tra và Y lượt luyện tập trong 30 ngày qua`.

#### `PR-4` — Tối ưu `SkillMatrixWorkspace` & Nút gạt `Bản đồ Radar` (`SkillMatrixWorkspace.tsx`, `SkillAssessment.tsx`, `SkillRadarChart.tsx`)
- **Thanh tiêu đề Ma trận 7 kỹ năng:** Thêm cụm nút gạt nhỏ kiểu segmented control bên phải: **`[Chi tiết | Bản đồ Radar]`**:
  - Chế độ mặc định **`Chi tiết`**: hiển thị giao diện trái-phải 7 kỹ năng.
  - Chế độ **`Bản đồ Radar`**: hiển thị `SkillRadarChart` (`tone="light"`) kích thước thoải mái kèm tóm tắt nhanh 7 kỹ năng bên cạnh; bấm vào bất kỳ đỉnh kỹ năng nào trên Radar sẽ tự chuyển về chế độ `Chi tiết` và mở đúng kỹ năng đó!
- **Cột trái Ma trận:**
  - Nhóm **`ĐÃ ĐÁNH GIÁ`**: giữ gọn 1 hàng tên + badge CEFR + verdict + thanh bậc mini; rút gọn dòng phụ về 1 nhãn ngắn (`Đo PreA1 → Luyện A1`, chỉ hiện mũi tên khi `practiceLevel !== measuredLevel`, khi trùng mức chỉ ghi `Đang luyện PreA1`).
  - Nhóm **`CHƯA ĐO (4)`**: gom 4 dòng dọc lặp hệt nhau thành **lưới chip gọn 2×2** (`[🎧 Nghe]`, `[🎤 Nói]`, `[✏️ Viết]`, `[🔊 Phát âm]`) đặt gọn trên phần `Độ phủ hồ sơ kỹ năng 3/7`. Bấm từng chip vẫn giữ `data-skill-card` và `data-skill-state="unmeasured"` và mở đúng bảng hướng dẫn mở khóa & lối luyện riêng của kỹ năng đó (Listening / Speaking / Courses — **không dẫn sai sang bài xếp lớp**).
- **Cột phải Ma trận (đảo thứ tự ưu tiên hành động):**
  1. Tiêu đề kỹ năng + badge mức + nút `Luyện ngay →`.
  2. `SkillLevelTrack` (thanh bậc CEFR 7 đoạn) + thẻ **`Tiến độ tự luyện`** (có thanh tiến độ 6px chuẩn server `computeLevelProgressVisual`).
  3. **`Mục tiêu tiếp theo`** (1 câu hành động cụ thể — **đưa lên ngay dưới Tiến độ tự luyện** để học sinh thấy ngay phải học cái gì!).
  4. Hai cột **`Bạn làm được`** / **`Cần cải thiện`**: mặc định hiển thị gọn `line-clamp-3` kèm nút nhỏ **`Xem thêm / Thu gọn`** khi nội dung dài (hoặc giữ 1 nút mở rộng chung gọn nhẹ).
  5. **`Căn cứ đánh giá`** (`SkillBasisPanel`): giữ thu gọn mặc định `defaultOpen={false}` với gợi ý `Xem chi tiết theo từng mức`.

#### `PR-5` — Thu gọn mặc định `Các bài kiểm tra của bạn (N)` (`ProficiencyProfilePage.tsx`)
- Khi có ít nhất 1 bài kiểm tra, mặc định hiển thị **1 thanh tóm tắt gọn (`button` `aria-expanded`)**:
  - Trái: `Các bài kiểm tra của bạn (12)` · `Gần nhất: 01/12/2026 — Mức PreA1 (4/27 điểm)`.
  - Phải: nút **`Xem danh sách ▾`**.
- Khi bấm mở: hiển thị trọn vẹn bảng lịch sử + nút `Xem thêm 5 bài nữa` + phân trang `Pagination` (10 mục/trang) như hiện tại. (Khi học sinh chưa có bài kiểm tra nào, hiển thị 1 dòng ngắn gọn không cần mở rộng.)

#### `PR-6` — Khóa i18n EN/VI & Cập nhật kiểm thử `proficiency.browser.mjs`
- **Khóa i18n bổ sung (đối xứng 100% tại `frontend/src/shared/i18n/locales/en.json` và `vi.json`):**
  - `assessments:adaptive.profile.trustChip`: `"Based on {{count}} tests"` / `"Dựa trên {{count}} bài"` (kèm dạng `_one` / `_other` cho tiếng Anh)
  - `assessments:adaptive.profile.goalsChip`: `"Goals"` / `"Mục tiêu"`
  - `assessments:adaptive.profile.goalsChipCount`: `"Goals ({{count}})"` / `"Mục tiêu ({{count}})"`
  - `assessments:adaptive.profile.nextTargetShort`: `"Next: {{level}}"` / `"Đích: {{level}}"`
  - `assessments:adaptive.profile.planThenLabel`: `"Up next:"` / `"Sau đó:"`
  - `assessments:adaptive.profile.summary.expand`: `"Read full review"` / `"Xem nhận xét đầy đủ"`
  - `assessments:adaptive.profile.summary.collapse`: `"Hide details"` / `"Thu gọn"`
  - `assessments:adaptive.profile.matrixViewDetails`: `"Details"` / `"Chi tiết"`
  - `assessments:adaptive.profile.matrixViewRadar`: `"7-skill map"` / `"Bản đồ Radar"`
  - `assessments:adaptive.profile.review.readMore`: `"Show more"` / `"Xem thêm"`
  - `assessments:adaptive.profile.review.readLess`: `"Show less"` / `"Thu gọn"`
  - `assessments:adaptive.profile.historyToggleOpen`: `"View history"` / `"Xem bảng"`
  - `assessments:adaptive.profile.historyToggleClose`: `"Hide history"` / `"Thu gọn"`
  - `assessments:adaptive.profile.historyLatestCompact`: `"Latest: {{date}} · {{result}}"` / `"Gần nhất: {{date}} · {{result}}"`
- **Cập nhật bắt buộc trong `frontend/scripts/proficiency.browser.mjs`:**
  1. Ca kiểm tra `DailyGoalPicker`: đổi selector từ `[data-learning-goals] [data-daily-goal]` sang `[data-proficiency-page] [data-daily-goal]` (vì bộ chọn mục tiêu ngày nằm ngay trên Tầng 2 Hero).
  2. Ca kiểm tra sửa mục tiêu học tập (`LearningGoalsCard`): bấm mở chip `[data-goals-trigger]` trước khi tương tác `[data-learning-goals]` trong Drawer.
  3. Ca kiểm tra `ProficiencySummaryCard`: xác nhận `headline` hiển thị ngay ở trạng thái thu gọn, bấm mở để kiểm tra đoạn văn + 3 bước tiếp theo.
  4. Ca kiểm tra lịch sử bài kiểm tra: bấm mở thanh `[data-history-toggle]` trước khi kiểm tra phân trang 12 bài.
  5. Bổ sung kiểm tra nút gạt `[Chi tiết | Bản đồ Radar]` và bấm đỉnh Radar chuyển đúng sang kỹ năng tương ứng.

---

## 4. Hợp đồng `data-*` & Kế hoạch Kiểm thử

### 4.1. Hợp đồng `data-*` bảo toàn & bổ sung
- **Learning Hub (giữ nguyên 100%):** `data-hub-context`, `data-daily-plan`, `data-daily-plan-done`, `data-plan-step`, `data-plan-step-done`, `data-daily-goal`, `data-daily-goal-option`, `data-hub-self-study`, `data-hub-session-size`, `data-hub-skill`, `data-suggested`, `data-hub-mistakes`, `data-view-proficiency`, `data-view-latest-report`, `data-retake-state`.
- **Hồ sơ năng lực (giữ nguyên + thêm trigger rõ ràng):** `data-proficiency-page`, `data-current-level`, `data-level-holding`, `data-goals-trigger`, `data-learning-goals`, `data-daily-goal`, `data-daily-goal-option`, `data-retake-state`, `data-skill-card`, `data-skill-state`, `data-skill-detail`, `data-skill-verdict`, `data-skill-radar`, `data-other-skills`, `data-history-toggle`.

### 4.2. Bộ kiểm chứng bắt buộc sau khi triển khai Đợt B2-v2
1. **Kiểm tra tĩnh & song ngữ:**
   - `cd frontend && npm run typecheck`
   - `cd frontend && npm run lint`
   - `cd frontend && npm run test:i18n`
   - `cd frontend && npm run test:quality`
   - `cd frontend && npm run build`
2. **Kiểm tra hành vi trình duyệt (Playwright):**
   - `cd frontend && npm run test:learning-hub`
   - `cd frontend && npm run test:self-study`
   - `cd frontend && npm run test:proficiency`
3. **Nghiệm thu thị giác trên 3 kích thước (`1440×900`, `1024×768`, `390×844`):**
   - [ ] Vùng Hero + dải Tóm tắt AI ở Hồ sơ năng lực cao ~290–320 px; ở `1440×900` thấy rõ phần lớn Ma trận 7 kỹ năng ngay màn hình đầu tiên.
   - [ ] Toàn trang chỉ có **1 nút hành động chính duy nhất** (`Luyện {kỹ năng} ngay`, hoặc `Làm lại bài kiểm tra` khi chạm trần và hết 5 ngày chờ).
   - [ ] Không còn lặp `"PreA1"` quá đà; vẫn phân biệt rõ 3 mức (`Mức chung PreA1` · `Đo PreA1` · `Đang luyện A1/A2`).
   - [ ] Drawer `Mục tiêu ✎`, Popover `Dựa trên N bài ⓘ`, `Xem nhận xét đầy đủ ▾`, gạt `Bản đồ Radar`, `Căn cứ đánh giá`, và `Các bài kiểm tra (12)` đều đóng/mở mượt bằng chuột và bàn phím (`Esc`), không tràn ngang trên mobile `390px` ở cả Tiếng Việt và Tiếng Anh.

---

## 5. Danh sách tệp thay đổi cho Đợt B2-v2

| Hạng mục | Tệp | Loại thay đổi |
|---|---|---|
| `PR-1`, `PR-5` | `frontend/src/features/student/proficiency/pages/ProficiencyProfilePage.tsx` | Sửa (Ocean Hero 12 cột hợp nhất Tầng 1+2, popover độ tin cậy, Drawer mục tiêu, lịch sử kiểm tra thu gọn 1 dòng) |
| `PR-2` | `frontend/src/features/student/proficiency/components/LearningGoalsCard.tsx` | Sửa (hỗ trợ render gọn trong Drawer, ẩn trùng `DailyGoalPicker` khi đã đặt ở Hero) |
| `PR-3` | `frontend/src/features/student/proficiency/components/ProficiencySummaryCard.tsx` | Sửa (mặc định thu gọn còn 1 dòng `headline` + chip, bấm mở toàn bộ phân tích & 3 lời khuyên) |
| `PR-4` | `frontend/src/features/student/proficiency/components/SkillMatrixWorkspace.tsx` | Sửa (nút gạt `Chi tiết \| Bản đồ Radar`, 4 kỹ năng chưa đo dạng lưới chip 2×2, đảo `Mục tiêu tiếp theo` lên trên) |
| `PR-4` | `frontend/src/features/student/proficiency/components/SkillAssessment.tsx` | Sửa (thu gọn gọn 2–3 dòng kèm `Xem thêm` cho `Bạn làm được / Cần cải thiện`) |
| `PR-6` | `frontend/src/shared/i18n/locales/en.json`, `frontend/src/shared/i18n/locales/vi.json` | Sửa (bổ sung khóa đối xứng EN/VI) |
| `PR-6` | `frontend/scripts/proficiency.browser.mjs` | Sửa (cập nhật tương tác Drawer mục tiêu, Tóm tắt AI thu gọn, Radar toggle, Lịch sử thu gọn) |
