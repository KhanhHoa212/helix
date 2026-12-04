# Kế hoạch Nâng cấp Giao diện & Trải nghiệm Học tập Học sinh (Learning Hub & Hồ sơ năng lực)

> **Ngày lập:** 2026-12-04  
> **Nhánh làm việc:** `feature/de180869/personalised-learning`  
> **Phạm vi:** Nâng cấp trực quan hóa, phân cấp hành động (CTA hierarchy), nhịp học tập (engagement/momentum) và trải nghiệm người dùng cho 2 màn hình lõi của học sinh:
> - **Learning Hub** (`/student/learning`)
> - **Hồ sơ năng lực** (`/student/proficiency`)
>
> **Tài liệu liên quan:**
> - [`docs/development/student-learning-flow-plan.md`](./student-learning-flow-plan.md) — Kiến trúc luồng Pha 1–3 và Kế hoạch học hằng ngày (`daily_study_plans`)
> - [`docs/development/self-study-test-plan.md`](./self-study-test-plan.md) — Quy chuẩn kiểm thử tự học & tối ưu tốc độ DB
> - [`docs/development/frontend/frontend.md`](./frontend/frontend.md) — Kiến trúc frontend & quy chuẩn styling

---

## 0. Tóm tắt chẩn đoán & nguyên nhân gốc rễ

Qua đánh giá trực tiếp 5 ảnh chụp màn hình hiện tại (cổng `5173`) kết hợp đối chiếu mã nguồn, tồn tại **2 nhóm vấn đề tách biệt** cần xử lý theo đúng thứ tự:

### 0.1. Vì sao học sinh hiện CHƯA thấy "Kế hoạch hôm nay" trên Learning Hub?
- Mã nguồn **Pha 3** (`daily_study_plans`, migration `20261203194221_AddDailyStudyPlans`, `DailyPlanMission`, `DailyGoalPicker`, `PlanStation`, `useDailyPlan`) **đã được cài đặt trong working tree**, chưa commit và **chưa áp dụng migration lên cơ sở dữ liệu chung (Supabase)**.
- Khi bảng `daily_study_plans` chưa tồn tại, server trả fallback an toàn (`HasDailyPlanSchemaAsync = false`) nên `DailyPlanMission` và `DailyGoalPicker` tự ẩn; Learning Hub chỉ hiện thẻ **1 gợi ý đơn lẻ** (`GỢI Ý TIẾP THEO`).
- **Kết luận:** Cần tách bạch rõ **Chặng A** (xác nhận log tốc độ, chạy kiểm thử, commit sạch Pha 3 và xin phê duyệt áp dụng migration để *kích hoạt* Kế hoạch hôm nay) với **Chặng B** (nâng cấp giao diện & độ sinh động `UI-1` → `UI-6`).

### 0.2. Chẩn đoán 6 điểm nghẽn UI/UX hiện tại (so chuẩn EdTech: Duolingo, Busuu, ELSA, Khan Academy)

| # | Vấn đề trên giao diện hiện tại | Vị trí mã nguồn | Ảnh hưởng tới học sinh |
|---|---|---|---|
| 1 | **Xung đột nút chính (Competing Primary CTAs):** Cột phải có nút `Làm lại bài kiểm tra` màu xanh đặc toàn chiều rộng, nặng thị giác hơn cả nút `→ Bắt đầu` của thẻ Hero bên trái. | `StudentProficiencyCard.tsx` (`<PlacementRetakePanel availability={availability} />` đang dùng mặc định `buttonVariant="primary"`) | Học sinh bị kéo sự chú ý sang thi lại thay vì bắt đầu bài luyện hôm nay. |
| 2 | **Hero đơn điệu & tách rời linh vật:** `DolphinMascot` bị đặt rời ở góc phải tiêu đề trang; tiêu đề gợi ý ghép chuỗi thô có **hai dấu hai chấm** (`Luyện Từ vựng: Word forms: nouns`); chưa có thanh tiến độ trực quan và nhãn ước lượng thời gian. | `AiPracticeHubView.tsx`, `DailyPlanMission.tsx` | Thiếu cảm giác "người bạn đồng hành giao nhiệm vụ hôm nay", tạo cảm giác phần mềm hành chính khô cứng. |
| 3 | **Hộp trắng lồng hộp trắng & thiếu sắc thái kỹ năng:** Khối `Tự học` là thẻ trắng lớn bao 3 thẻ trắng giống hệt nhau (cùng nền icon `bg-brand-50`); bộ chọn `5 \| 10 \| 15 \| 20` không có nhãn chữ `Số câu:`; nhãn ghép `Trình độ A2 · Đang luyện B1` bị chật; chưa có thanh tiến độ cửa sổ mức (`levelProgress`) trên thẻ; 3 thẻ `Nói / Nghe / Game` bị đẩy tụt xuống dưới màn hình đầu tiên (below the fold). | `HubSelfStudySection.tsx` | Khó phân biệt nhanh kỹ năng bằng mắt, dễ nhầm `10` là 10 phút, chưa thấy mình cách mức tiếp theo bao xa. |
| 4 | **Trạng thái trống lạnh ở thẻ `Mục tiêu của bạn`:** Khi học sinh chưa chọn kỹ năng/mục tiêu, thẻ hiện hai dòng chữ xám trống trải (`Chưa chọn kỹ năng nào.` / `Chưa có mục tiêu.`). | `LearningGoalsCard.tsx` | Không khuyến khích học sinh thiết lập mục tiêu học tập. |
| 5 | **Ma trận kỹ năng thiên về báo cáo kỹ thuật & thiếu thanh tiến độ tự luyện:** Khối `Tiến độ tự luyện · Đang luyện B1` chỉ hiện 1 dòng text khô không có thanh tiến độ; `SkillBasisPanel` (`Căn cứ đánh giá`: `2/2`, `8/11`, `3/7`) đang mở mặc định (`defaultOpen`) làm trang rất dài và nặng kỹ thuật; 4 kỹ năng chưa đo (`Nghe`, `Nói`, `Viết`, `Phát âm`) hiển thị phẳng như bị khóa cứng. | `SkillMatrixWorkspace.tsx` | Học sinh dễ rối giữa trình độ đã đo (`A2`) và mức đang luyện (`B1`), choáng ngợp bởi bảng số liệu. |
| 6 | **Nhịp thị giác Hero trang Hồ sơ năng lực:** Trên màn hình Hồ sơ năng lực, đường mốc CEFR, dải `Bước luyện tiếp theo` và dòng `Làm lại bài kiểm tra` có độ tương phản thị giác gần ngang nhau. | `ProficiencyProfilePage.tsx` | Cần phân tầng rõ hơn: Mức hiện tại → Bước luyện tiếp theo (điểm nhấn chính) → Thi lại (hành động phụ, trừ khi đã chạm trần). |

---

## 1. Nguyên tắc thiết kế & Ràng buộc bất biến

Mọi thay đổi trong kế hoạch này **bắt buộc** tuân thủ:

1. **Không sửa Backend, không đổi Database, không thêm thư viện UI mới:** Toàn bộ dữ liệu cần dùng (`levelProgress`, `minutes`, `detailTag`, `measuredLevel`, `practiceLevel`, `DailyPlan`, `weeklyActiveDays`) **đã có sẵn** trong API response hiện tại (`SelfStudyOverview`, `DailyPlan`, `AdaptiveAvailability`, `StudentLearningContext`).
2. **Giữ nguyên Design System của HELIX:**
   - Giữ token màu trong `frontend/src/index.css`, phông `Inter` (`--app-font`), góc bo chuẩn Bento (`rounded-[22px]`, `rounded-2xl`), và bộ component gốc `@/components/ui` (`Button`, `Badge`, `Modal`).
   - Màu sắc kỹ năng dùng đúng bảng màu Tailwind có sẵn trong `SkillMatrixWorkspace.tsx` (`indigo` cho Ngữ pháp, `emerald` cho Từ vựng, `sky` cho Đọc hiểu) — **tuyệt đối không** dùng neon chói, gradient tím đại trà, hay phá vỡ sự đồng bộ với thanh điều hướng & nền lưới xanh nhạt của HELIX.
3. **Tuyệt đối trung thực với quy tắc nghiệp vụ (không bịa tiến độ):**
   - Mọi thanh tiến độ tự luyện chỉ được tính trực tiếp từ `SelfStudyLevelProgress` server trả về:
     - Đang gom câu (`answered < window`): `answered / window` (ví dụ `12 / 20 câu đã tính`)
     - Đã đủ cửa sổ, cần đúng thêm (`answered >= window && correct < neededCorrect`): `correct / neededCorrect` (ví dụ `9 / 16 câu đúng cần đạt`)
     - Đã đủ đúng, cần thêm bài (`sessions < minSessions`): `sessions / minSessions`
     - Đã chạm trần hoặc đạt đỉnh (`readyForPlacementRetake` / `cappedByPlacement` / `nextLevel === null`): hiện trạng thái hoàn thành/mở khóa, không vẽ thanh giả hướng tới mức không tồn tại.
   - Không ẩn bớt bất kỳ kỹ năng ưu tiên nào học sinh đã chọn trong `LearningGoalsCard`.
   - Không chạm vào luồng Speaking/Roleplay, thuật toán Placement, luồng sinh câu hỏi AI, hay các file `TemporaryDeepSeekBridge*`.
4. **Bảo toàn 100% hợp đồng kiểm thử (`data-*`) và song ngữ EN/VI:**
   - Mọi thuộc tính `data-*` đang được dùng bởi `learning-hub.browser.mjs`, `self-study.browser.mjs`, `proficiency.browser.mjs` phải giữ nguyên tên và ngữ nghĩa.
   - Mọi khóa chữ mới thêm vào `frontend/src/locales/vi.json` và `frontend/src/locales/en.json` phải đối xứng 100% (`npm run test:i18n` xanh hoàn toàn).

---

## 2. Lộ trình triển khai hai chặng (An toàn với Working Tree hiện tại)

Do nhánh hiện đang có ~50 file chưa commit của Pha 3 và đợt tối ưu tốc độ DB, nên tách thành **2 chặng độc lập** để lịch sử git sạch, dễ review và tránh trộn lỗi:

### Chặng A — Hoàn tất & Chốt nền tảng Pha 3 (theo danh mục bàn giao)
1. **Xác nhận số đo `db 7 cmd`:** Người dùng mở cổng `5173`, bắt đầu 1 bài tự học mới (trên bản build `Helix.Application.dll` sau 13:52), kiểm tra file log mới nhất `backend/src/Helix.API/Logs/log-*.txt` xác nhận `POST /api/student/self-study/sessions ... (db 7 ...)` và điền số đo thật vào `student-learning-flow-plan.md` mục 3.1 + `self-study-test-plan.md` mục 11.
2. **Chạy trọn bộ kiểm thử trước commit:**
   - `dotnet test backend/tests/Helix.UnitTests -c Rehearsal`
   - Native acceptance (`--self-study`, `--self-study-ai`, `--native` trên cụm PostgreSQL tạm `127.0.0.1:55439`)
   - Frontend: `npm run typecheck`, `npm run lint`, `npm run test:i18n`, `npm run test:learning-hub`, `npm run test:self-study`, `npm run test:proficiency`
3. **Commit theo nhóm (chỉ khi người dùng đồng ý):**
   - `(a)` Pha 3 backend + migration `AddDailyStudyPlans`
   - `(b)` Pha 3 frontend (`DailyPlanMission`, `DailyGoalPicker`, `PlanStation`, `useDailyPlan`, locales)
   - `(c)` Tối ưu tốc độ backend (trả lời câu, bắt đầu bài, gộp `ServableDraftsAsync`, cache/warmer)
   - `(d)` Màn hình chờ `StartingSet` + script kiểm thử browser
   - `(e)` Tài liệu (`student-learning-flow-plan.md`, `self-study-test-plan.md`)
   - *(Giữ ngoài commit: `TemporaryDeepSeekBridge.cs`, `TemporaryDeepSeekBridgeTests.cs`, cấu hình DeepSeek trong `AiTextProviderRegistration.cs`)*
4. **Áp dụng migration `20261203194221_AddDailyStudyPlans` (chỉ khi người dùng phê duyệt rõ ràng):** Kích hoạt bảng `daily_study_plans` để **Kế hoạch hôm nay** và **Mục tiêu 5/10/15 phút/ngày** hiển thị thật trên Learning Hub và Hồ sơ năng lực.

### Chặng B — Gói Nâng cấp Giao diện & Trải nghiệm Học tập (`UI-1` → `UI-6`)
Triển khai thuần Frontend, chia thành **2 đợt nhỏ** dễ nghiệm thu bằng ảnh chụp màn hình ở cả 3 kích thước (`390px`, `1024px`, `1440px`):
- **Đợt B1 (Learning Hub — `UI-1`, `UI-2`, `UI-3`):** Giải quyết xung đột CTA, nâng cấp Hero + linh vật + Kế hoạch hôm nay, làm mới khối Tự học theo màu kỹ năng & thanh tiến độ mức.
- **Đợt B2 (Hồ sơ năng lực — `UI-4`, `UI-5`, `UI-6`):** Làm ấm trạng thái trống `Mục tiêu của bạn`, thêm thanh tiến độ tự luyện & thu gọn `Căn cứ đánh giá` trong Ma trận 7 kỹ năng, tinh chỉnh nhịp Hero Hồ sơ năng lực.

---

## 3. Chi tiết đặc tả Đợt B1 — Nâng cấp Learning Hub (`/student/learning`)

### `UI-1` — Khôi phục trật tự hành động (Giải quyết xung đột 2 nút chính)
- **Tệp chỉnh sửa:** `frontend/src/features/student/placement/components/StudentProficiencyCard.tsx`
- **Thay đổi cụ thể:**
  1. Ở trạng thái `hasAttempt` (học sinh đã có kết quả xếp lớp, không trong bài thi dở), truyền `buttonVariant="outline"` cho `<PlacementRetakePanel availability={availability} buttonVariant="outline" />`.
  2. Ngoại lệ có chủ đích: Giữ `buttonVariant="primary"` **chỉ khi** học sinh chưa từng kiểm tra (`!hasAttempt`), có bài đang làm dở (`resumeAttemptId`), hoặc server gợi ý `topPlan?.reason === "PracticeCeilingReached"` (học sinh đã luyện vượt mức trần và sẵn sàng thi lại — trường hợp này có thể truyền prop `promoteRetake?: boolean` từ `AiPracticeHubView` sang `StudentProficiencyCard`).
  3. Tinh chỉnh hộp mức hiện tại trong cột phải gọn gàng hơn: giữ đường viền mảnh, làm nổi badge CEFR (`Mức B1`) với nền nhẹ `bg-sky-50/70 border-sky-100`, 3 thẻ kỹ năng (`Ngữ pháp`, `Từ vựng`, `Đọc hiểu`) dùng đúng màu icon định danh (`indigo` / `emerald` / `sky`) để đồng bộ mắt với cột trái.
- **Kết quả kỳ vọng:** Trên toàn màn hình Learning Hub ở trạng thái bình thường chỉ còn **duy nhất 1 nút xanh đặc chính** là nút bắt đầu bài luyện ở thẻ Hero bên trái.

### `UI-2` — Nâng cấp Thẻ Nhiệm vụ Hôm nay (Hero Mission Card & Linh vật đồng hành)
- **Tệp chỉnh sửa:**
  - `frontend/src/features/student/ai-practice/components/AiPracticeHubView.tsx`
  - `frontend/src/features/student/self-study/components/DailyPlanMission.tsx`
- **Thay đổi cụ thể:**
  1. **Đưa `DolphinMascot` vào bên trong Thẻ Nhiệm vụ Hero:**
     - Bỏ `DolphinMascot` đứng rời ở góc phải `<header>` trên cùng (giữ `<header>` gọn 1 hàng: tiêu đề `Learning Hub` + mô tả ngắn + viên thuốc trình độ `Mức B1`, giúp thu hồi ~32–40px chiều cao màn hình đầu tiên).
     - Đặt `DolphinMascot` (`size={56}`, ẩn trên màn hình quá nhỏ `hidden sm:flex`) ở bên trái nội dung Hero, có **biểu cảm động theo trạng thái thực tế**:
       - Chưa làm bước nào hôm nay / gợi ý bình thường: `mood="happy"`
       - Đã hoàn thành ≥ 1 bước trong Kế hoạch hôm nay (`plan.doneCount > 0 && !plan.completed`): `mood="excited"`
       - Đã hoàn thành toàn bộ Kế hoạch hôm nay (`plan.completed`): `mood="proud"` (hoặc `mood="excited"` + huy hiệu `Hoàn thành` màu `emerald`)
       - Cần thi lại vì chạm trần hoặc chưa xếp lớp: `mood="thinking"` / `mood="curious"` (kiểm tra đúng union type `mood` của `DolphinMascot` trước khi code).
  2. **Sửa lỗi tiêu đề "hai dấu hai chấm" & thêm nhãn thời lượng:**
     - Thay vì ghép `Luyện Từ vựng: Word forms: nouns` thành 1 dòng `h2` dài:
       - `h2` chỉ hiển thị ngắn gọn, giàu động lực: **`Luyện Từ vựng`** (hoặc `Hoàn thành kế hoạch hôm nay!` khi xong).
       - Nếu có `detailTag` (`Word forms: nouns`), hiển thị ngay dưới/cạnh tiêu đề bằng một **chủ đề pill** tinh gọn (`border-sky-200/80 bg-white/90 text-sky-900`, có icon `Target` hoặc `Tag` `12px`).
       - Nếu có `minutes` (từ `topPlan.minutes` hoặc `step.minutes` / `plan.dailyGoalMinutes`), hiển thị huy hiệu thời gian ngắn gọn (`~5 phút` hoặc `Mục tiêu 15 phút`) cạnh nhãn `KẾ HOẠCH HÔM NAY` / `GỢI Ý TIẾP THEO`.
  3. **Nâng cấp `DailyPlanMission` thành lộ trình chặng trực quan (Connected Stepper + Progress Bar):**
     - Thêm **thanh tiến độ ngang 6px** (`rounded-full bg-sky-100` → thanh điền `bg-brand-600` hoặc `bg-emerald-500` khi 100%) thể hiện `plan.doneCount / plan.steps.length`.
     - Hiển thị các bước kế hoạch dạng **chuỗi chặng đánh số có mũi tên/vạch nối nhẹ** (`1. Từ vựng ✓` ── `2. Ngữ pháp (Đang mở)` ── `3. Đọc hiểu`), trong đó bước hiện tại có nền `bg-brand-50 border-brand-300 text-brand-900` nổi bật hơn các bước chờ.
     - Cho phép bấm trực tiếp vào **bước hiện tại** trên stepper (hoặc nút CTA lớn `→ Bắt đầu` / `→ Tiếp tục bước 2`) để mở ngay bài luyện.
     - Giữ `DailyGoalPicker compact` gọn gàng dưới nút CTA để học sinh đổi nhanh `5 / 10 / 15 phút`.
  4. **Làm ấm dải `Tuần này` (Weekly Streak Strip):**
     - Đổi icon `Flame` từ `text-brand-600` sang **`text-amber-500`** khi `activeDays.size > 0` (tạo điểm nhấn ấm áp giống chuỗi học tập EdTech mà vẫn hài hòa với nền xanh HELIX).
     - Khi `activeDays.size >= 5`, thanh `Mục tiêu tuần` chuyển sang màu `bg-emerald-500` kèm nhãn hoàn thành.
     - Nút CTA chính trong Hero có kích thước chắc tay (`min-h-11 px-6 rounded-xl`), hiệu ứng nâng nhẹ khi hover và giữ rõ trạng thái loading khi `selfStudy.isStarting`.

### `UI-3` — Làm mới Khối Tự học (Bỏ hộp trắng lồng hộp trắng, thêm màu kỹ năng & thanh tiến độ mức)
- **Tệp chỉnh sửa:** `frontend/src/features/student/self-study/components/HubSelfStudySection.tsx`
- **Thay đổi cụ thể:**
  1. **Giảm cảm giác "hộp trắng trong hộp trắng" & kéo khối phía dưới lên gần màn hình đầu tiên:**
     - Thu gọn khoảng đệm và viền của khung bao ngoài `HubSelfStudySection` (hoặc dùng bề mặt nhẹ `bg-white/75 backdrop-blur-xs border-[var(--blue-100)] p-4 sm:p-5`) để 3 thẻ kỹ năng nổi bật rõ là các đơn vị tương tác chính, đồng thời tiết kiệm ~40–56px chiều cao giúp dãy thẻ `Nói / Nghe hiểu / Game từ vựng` ló lên rõ ràng ngay trong vùng nhìn đầu tiên ở `1440×900`.
  2. **Thêm nhãn chữ rõ ràng cho bộ chọn số câu:**
     - Hiển thị nhãn **`Số câu:`** (`text-xs font-semibold text-ink-muted`) ngay bên trái cụm radio `5 | 10 | 15 | 20`, tránh nhầm lẫn với số phút.
  3. **Định danh màu sắc tinh tế cho từng kỹ năng (dùng đúng bảng màu hiện có của `SkillMatrixWorkspace`):**
     - **Ngữ pháp (`Grammar`):** icon `bg-indigo-50 text-indigo-600`, điểm nhấn viền hover `hover:border-indigo-300`, thanh tiến độ `bg-indigo-500`.
     - **Từ vựng (`Vocabulary`):** icon `bg-emerald-50 text-emerald-600`, điểm nhấn viền hover `hover:border-emerald-300`, thanh tiến độ `bg-emerald-500`.
     - **Đọc hiểu (`Reading`):** icon `bg-sky-50 text-sky-600`, điểm nhấn viền hover `hover:border-sky-300`, thanh tiến độ `bg-sky-500`.
     - Thẻ đang được gợi ý (`suggested === true`): giữ nền nhấn nhẹ `bg-gradient-to-b from-sky-50/60 to-white border-brand-400 ring-1 ring-brand-500/25` kèm huy hiệu `Gợi ý` (icon `Sparkles` `11px`) để tách bạch ngay từ ánh nhìn đầu tiên.
  4. **Tách gọn nhãn trình độ để không bị chật hàng trên:**
     - Hàng trên của mỗi thẻ chỉ đặt: **Icon kỹ năng** (trái) + **Huy hiệu gọn `Đang luyện B1`** (hoặc `Gợi ý` + `B1`, tối đa 2 pill ngắn).
     - Khi `state.measuredLevel && state.measuredLevel !== state.practiceLevel`, hiển thị 1 dòng phụ gọn ngay dưới tên kỹ năng: `Trình độ đo: A2` (`text-[11px] font-medium text-ink-muted`), vừa đúng quy tắc phân biệt 3 khái niệm mức (tổng thể / đo được / đang luyện), vừa hết lỗi vỡ/chật badge.
  5. **Thêm thanh tiến độ mức tự luyện 4px trên mỗi thẻ kỹ năng (tính từ `state.levelProgress`):**
     - Chỉ hiển thị khi `state.available && state.levelProgress`:
       - Nếu `readyForPlacementRetake`: hiển thị dòng nhấn ngắn màu `amber-700` (`Đã sẵn sàng thi nâng mức`) + thanh đầy 100% màu `amber-500`.
       - Nếu `cappedByPlacement` hoặc `!nextLevel`: hiển thị nhãn gọn (`Đã ở trần mức luyện` / `Đã ở mức cao nhất`) + thanh đầy 100% màu `emerald-500`.
       - Nếu `answered < window`: hiển thị thanh `answered / window` + chú thích ngắn (`12/20 câu · mức B1`).
       - Nếu `answered >= window && correct < neededCorrect`: hiển thị thanh `correct / neededCorrect` + chú thích ngắn (`Đúng 9/16 · lên B2`).
       - Nếu `sessions < minSessions`: hiển thị thanh `sessions / minSessions` + chú thích ngắn (`Cần thêm 1 bài · lên B2`).
     - *(Tách hàm helper thuần `computeLevelProgressVisual(progress)` trong `self-study/levelProgressVisual.ts` để dùng chung giữa `HubSelfStudySection` và `SkillMatrixWorkspace`, bảo đảm thống nhất 100% giữa hai trang!)*

---

## 4. Chi tiết đặc tả Đợt B2 — Nâng cấp Hồ sơ năng lực (`/student/proficiency`)

### `UI-4` — Làm ấm trạng thái trống & nâng độ trực quan cho `LearningGoalsCard`
- **Tệp chỉnh sửa:** `frontend/src/features/student/proficiency/components/LearningGoalsCard.tsx`
- **Thay đổi cụ thể:**
  1. Khi học sinh **chưa chọn cả kỹ năng ưu tiên lẫn mục tiêu học tập** (`chosenAreas.length === 0 && savedGoalEntries.length === 0`), thay vì hai khối chữ xám rời rạc:
     - Hiển thị một **thẻ mời thiết lập gọn** (`rounded-xl border border-dashed border-brand-200 bg-sky-50/45 p-4 text-center space-y-2.5`) với icon `Target` / `Sparkles`, một câu giải thích ngắn lợi ích (*"Chọn kỹ năng và mục tiêu để HELIX ưu tiên bài luyện phù hợp nhất cho bạn"*), và nút **`Thiết lập mục tiêu`** (`Button variant="outline" size="sm"`) mở ngay chế độ chỉnh sửa (`setDraft(saved)`).
  2. Khi học sinh **đã chọn một trong hai** (ví dụ có kỹ năng nhưng chưa có mục tiêu, hoặc ngược lại): giữ nguyên danh sách đã chọn đầy đủ (**không bao giờ ẩn bớt kỹ năng học sinh chọn**) và chỉ thu gọn phần còn trống thành nút liên kết nhẹ `+ Thêm mục tiêu` / `+ Chọn kỹ năng`.
  3. Giữ nguyên `<DailyGoalPicker className="border-t border-slate-100 pt-3" />` ở chân thẻ (sẽ tự hiện ngay khi bảng `daily_study_plans` được bật).

### `UI-5` — Nâng cấp Ma trận 7 kỹ năng (`SkillMatrixWorkspace`)
- **Tệp chỉnh sửa:** `frontend/src/features/student/proficiency/components/SkillMatrixWorkspace.tsx`
- **Thay đổi cụ thể:**
  1. **Nâng cấp thẻ `Tiến độ tự luyện` với thanh tiến độ trực quan dùng chung `computeLevelProgressVisual`:**
     - Phân tách rõ rệt hai lớp thông tin:
       - **Lớp 1 (Trình độ đã đo qua bài xếp lớp):** `SkillLevelTrack` (`Bậc 3/7 (A2)` → `Đích kế tiếp: B1`) với nhãn rõ `Trình độ đo được`.
       - **Lớp 2 (Tiến độ tự luyện độc lập):** Thẻ `Tiến độ tự luyện · Đang luyện B1` nâng cấp gồm: tiêu đề + huy hiệu mức đang luyện + **thanh tiến độ 6px có phân đoạn/tỉ lệ rõ** (tính chuẩn từ `levelProgress` server trả về) + câu giải thích chuẩn từ `levelProgressText(...)`.
       - Khi `levelProgress.readyForPlacementRetake === true`: đổi viền thẻ sang `border-amber-200 bg-amber-50/60` kèm gợi ý thi lại để mở trần mức mới.
  2. **Thu gọn mặc định bảng số liệu kỹ thuật `Căn cứ đánh giá`:**
     - Đổi `<SkillBasisPanel basis={activeBasis} currentLevel={activeRow.level} defaultOpen />` (dòng 591) thành **`defaultOpen={false}`**.
     - Khi đóng, tiêu đề nút mở rộng hiển thị tóm tắt ngắn 1 dòng (ví dụ: `Căn cứ đánh giá · Bấm để xem chi tiết từng mức`) để học sinh hoặc giáo viên vẫn mở xem `2/2`, `8/11`, `3/7` chỉ với 1 chạm, đồng thời giảm ~30% chiều cao cuộn và độ khô khan mặc định.
  3. **Tạo cảm giác "Sẵn sàng mở khóa" cho 4 kỹ năng chưa đo ở cột trái:**
     - Thay vì chữ `Chưa đo` xám mờ giống mục bị vô hiệu hóa, giữ trạng thái dễ đọc hơn với icon khóa mở/tia sáng nhẹ khi hover (`hover:bg-sky-50/60`) và đường viền nét đứt mảnh (`border-dashed`) ở khu vực danh sách `CHƯA ĐO`, giúp người học thấy đây là kỹ năng có thể khám phá và mở khóa.

### `UI-6` — Tinh chỉnh phân tầng thị giác Hero trang Hồ sơ năng lực
- **Tệp chỉnh sửa:** `frontend/src/features/student/proficiency/pages/ProficiencyProfilePage.tsx`
- **Thay đổi cụ thể:**
  1. **Tăng độ nổi bật cho khối `Bước luyện tiếp theo`:** Dùng nền nhạt ấm/xanh thương hiệu (`bg-gradient-to-r from-sky-50/90 to-white border-brand-200/80`) với icon kỹ năng tương ứng ở bên trái và nút chính `→ Luyện Từ vựng ngay` ở bên phải, tạo sự tách bạch rõ ràng với thanh `Làm lại bài kiểm tra` (dạng phụ, nền trong suốt, chữ nhỏ hơn ở dưới).
  2. Giữ nguyên quy tắc nghiệp vụ đã thống nhất ở Pha 1: khi `practiceCeilingReached && retakeReady`, khối `Làm lại bài kiểm tra` tự động trở thành hành động chính (`buttonVariant="primary"`), còn trong thời gian chờ 5 ngày thì hiện rõ ngày/giờ được thi lại.
  3. Giảm nhẹ khoảng cách dọc giữa Hero, Nhận xét tổng quan AI và Ma trận 7 kỹ năng (`space-y-6` → `space-y-5`) để trang liền mạch hơn khi cuộn.

---

## 5. Danh mục Khóa Song ngữ (i18n) & Hợp đồng `data-*`

### 5.1. Khóa i18n dự kiến bổ sung (đối xứng 100% `vi.json` & `en.json`)
- `selfStudy:size.shortLabel`: `"Số câu:"` / `"Questions:"`
- `selfStudy:hub.measuredShort`: `"Trình độ đo: {{level}}"` / `"Measured: {{level}}"`
- `selfStudy:hub.minutesEstimate`: `"~{{minutes}} phút"` / `"~{{minutes}} min"`
- `selfStudy:hub.progressCollecting`: `"{{answered}}/{{window}} câu · mức {{level}}"` / `"{{answered}}/{{window}} Qs · {{level}}"`
- `selfStudy:hub.progressNeedCorrect`: `"Đúng {{correct}}/{{needed}} · lên {{next}}"` / `"{{correct}}/{{needed}} right · to {{next}}"`
- `selfStudy:hub.progressNeedSession`: `"{{sessions}}/{{minSessions}} bài · lên {{next}}"` / `"{{sessions}}/{{minSessions}} sets · to {{next}}"`
- `selfStudy:hub.progressCeiling`: `"Đã chạm trần mức luyện"` / `"At practice ceiling"`
- `selfStudy:hub.progressReadyRetake`: `"Sẵn sàng thi nâng mức"` / `"Ready to retake"`
- `selfStudy:hub.progressTop`: `"Đã ở mức cao nhất"` / `"At top level"`
- `assessments:adaptive.profile.goals.emptyTitle`: `"Cá nhân hóa lộ trình học của bạn"` / `"Personalize your learning path"`
- `assessments:adaptive.profile.goals.emptyBody`: `"Chọn kỹ năng muốn ưu tiên và mục tiêu học tập để HELIX gợi ý bài luyện phù hợp hơn."` / `"Pick your focus skills and goals so HELIX can prioritize the right practice for you."`
- `assessments:adaptive.profile.goals.setupAction`: `"Thiết lập mục tiêu"` / `"Set up goals"`
- `assessments:adaptive.profile.basisCollapsedHint`: `"Xem chi tiết số câu theo từng mức"` / `"View question breakdown by level"`

### 5.2. Hợp đồng `data-*` bắt buộc bảo toàn (không được xóa/đổi tên)
- **Learning Hub:** `data-hub-context`, `data-daily-plan`, `data-daily-plan-done`, `data-plan-step`, `data-plan-step-done`, `data-daily-goal`, `data-daily-goal-option`, `data-hub-self-study`, `data-hub-session-size`, `data-hub-skill`, `data-suggested`, `data-hub-mistakes`, `data-view-proficiency`, `data-view-latest-report`, `data-retake-state`.
- **Hồ sơ năng lực:** `data-proficiency-hero`, `data-learning-goals`, `data-skill-card`, `data-skill-state`, `data-retake-state`, `data-daily-goal`, `data-daily-goal-option`.

---

## 6. Kế hoạch Kiểm thử & Tiêu chí Nghiệm thu

Sau mỗi đợt triển khai (`B1`, `B2`), chạy đầy đủ các bước kiểm chứng:

1. **Kiểm tra tĩnh & song ngữ:**
   - `cd frontend && npm run typecheck`
   - `cd frontend && npm run lint`
   - `cd frontend && npm run test:i18n`
   - `cd frontend && npm run build`
2. **Kiểm tra hành vi trình duyệt (Playwright):**
   - `cd frontend && npm run test:learning-hub`
   - `cd frontend && npm run test:self-study`
   - `cd frontend && npm run test:proficiency`
3. **Nghiệm thu thị giác (Visual QA trên 3 khung hình `1440×900`, `1024×768`, `390×844`):**
   - [ ] Learning Hub ở trạng thái bình thường chỉ có **1 nút xanh đặc chính** trên toàn vùng nhìn đầu tiên.
   - [ ] Tiêu đề gợi ý không còn chuỗi ghép hai dấu hai chấm (`: ... :`); `detailTag` hiển thị thành pill riêng gọn gàng.
   - [ ] Bộ chọn số câu có nhãn `Số câu:` rõ ràng, không xuống dòng vỡ khung ở mobile `390px`.
   - [ ] 3 thẻ `Ngữ pháp / Từ vựng / Đọc hiểu` phân biệt rõ bằng màu icon & thanh tiến độ mức; 3 thẻ `Nói / Nghe hiểu / Game từ vựng` hiện rõ phần đầu ngay trên vùng nhìn đầu tiên desktop `1440×900`.
   - [ ] Trang Hồ sơ năng lực: `LearningGoalsCard` không còn khoảng trắng trống lạnh khi chưa có mục tiêu; `SkillBasisPanel` mặc định thu gọn và mở ra mượt khi bấm; khối `Tiến độ tự luyện` có thanh tiến độ khớp 100% dữ liệu server.
   - [ ] Kiểm tra cả 2 ngôn ngữ **Tiếng Việt** và **Tiếng Anh** không tràn chữ, không cắt mất chữ, không có key thô.
   - [ ] Cả trạng thái **có** và **chưa có** `daily_study_plans` đều hiển thị đẹp, không lỗi layout.

---

## 7. Danh sách tệp dự kiến thay đổi (Chặng B)

| Hạng mục | Tệp | Loại thay đổi |
|---|---|---|
| Helper chung | `frontend/src/features/student/self-study/levelProgressVisual.ts` | Mới (hàm thuần tính % & nhãn từ `SelfStudyLevelProgress`) |
| `UI-1` | `frontend/src/features/student/placement/components/StudentProficiencyCard.tsx` | Sửa (hạ cấp nút thi lại sang `outline`, màu icon kỹ năng) |
| `UI-2` | `frontend/src/features/student/ai-practice/components/AiPracticeHubView.tsx` | Sửa (đưa `DolphinMascot` vào Hero, tách `detailTag` pill, streak ấm) |
| `UI-2` | `frontend/src/features/student/self-study/components/DailyPlanMission.tsx` | Sửa (stepper nối bước, thanh tiến độ ngày, `detailTag` pill, time badge) |
| `UI-3` | `frontend/src/features/student/self-study/components/HubSelfStudySection.tsx` | Sửa (bỏ hộp lồng nặng, nhãn `Số câu:`, màu kỹ năng, thanh tiến độ mức) |
| `UI-4` | `frontend/src/features/student/proficiency/components/LearningGoalsCard.tsx` | Sửa (thẻ mời thiết lập khi trống, giữ đủ kỹ năng khi đã chọn) |
| `UI-5` | `frontend/src/features/student/proficiency/components/SkillMatrixWorkspace.tsx` | Sửa (thanh tiến độ tự luyện, `defaultOpen={false}` cho `SkillBasisPanel`, thẻ chưa đo) |
| `UI-6` | `frontend/src/features/student/proficiency/pages/ProficiencyProfilePage.tsx` | Sửa (nhấn mạnh `Bước luyện tiếp theo`, tinh chỉnh khoảng cách dọc) |
| i18n | `frontend/src/locales/vi.json`, `frontend/src/locales/en.json` | Sửa (bổ sung khóa đối xứng EN/VI) |

