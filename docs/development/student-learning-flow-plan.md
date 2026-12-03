# Thống nhất luồng học của học sinh: Trung tâm học tập, Tự học, Kết quả và Hồ sơ năng lực

Viết ngày 2026-12-04, đối chiếu với code hiện tại trên nhánh làm việc (gồm cả các thay đổi chưa commit của Tự học GĐ2/GĐ4 và Hồ sơ năng lực PP1–PP6).
Liên kết tài liệu liên quan:
- [self-study-plan.md](self-study-plan.md)
- [self-study-stage2-plan.md](self-study-stage2-plan.md)
- [self-study-improvements-plan.md](self-study-improvements-plan.md)
- [self-study-test-plan.md](self-study-test-plan.md)
- [proficiency-profile-plan.md](proficiency-profile-plan.md)

Trạng thái: **Pha 1 (`UF1`–`UF4`) đã triển khai và commit (2026-12-04, đã sửa sau review cùng ngày). Pha 2 (`UF5`–`UF6`) đã triển khai ngày 2026-12-04, chưa commit. Pha 3 (`UF7`–`UF9`) chưa triển khai**.
- **Pha 1 & Pha 2:** không cần migration.
- **Pha 3 (Kế hoạch hôm nay):** cần 1 migration nhỏ cho bảng `daily_study_plans` và cột `daily_goal_minutes` trên `learning_profiles`.

---

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu
1. **Giúp học sinh luôn biết "nên làm gì tiếp theo"** với một nguồn quyết định duy nhất (`RecommendationPlanner`) xuyên suốt cả 4 màn hình: **Trung tâm học tập (`/student/learning`)**, **Hồ sơ năng lực (`/student/proficiency`)**, **Tự học (`/student/self-study`)** và **Màn kết quả**.
2. **Rút ngắn đường vào câu hỏi đầu tiên** từ Trung tâm học tập xuống **1 lần bấm**, bỏ cảm giác "hai trang chủ lồng nhau" và bỏ lặp thông tin.
3. **Giữ mạch làm bài liên tục**: có điểm bắt đầu và điểm hoàn thành rõ ràng trong ngày (*Kế hoạch hôm nay*), chuyển giữa các bài mượt mà nhưng vẫn bảo đảm học sinh xem được câu sai trước khi qua bài mới.
4. **Biến Hồ sơ năng lực từ trang báo cáo tĩnh thành bản đồ hành động**: phân biệt rạch ròi 3 khái niệm mức, nối thẳng từng kỹ năng sang bài luyện, và tự động ưu tiên thi lại xếp lớp khi học sinh đã luyện chạm trần `±2` mức.

### 1.2 Ranh giới phạm vi (không đụng)
- **Không sửa luồng Luyện nói / Roleplay AI**: chỉ đọc `ActiveWeaknesses` và `OpenMistakeCount` sẵn có cho bước *Ôn lỗi luyện nói*.
- **Không sửa luồng Nghe hiểu YouTube và Game từ vựng / Hồ cá heo**.
- **Giữ nguyên hợp đồng địa chỉ `/student/self-study`**: mọi tham số `?session=ID`, `?session=ID&then=SKILL`, `?session=ID&prev=ID`, `?review=1`, `?fromSessionId=ID`, `?skill=SKILL` giữ tương thích ngược 100%.
- **Không tắt các ràng buộc an toàn dữ liệu**: giữ trigger bảo vệ kho câu hỏi, giới hạn AI (`MaxJobsPerStudentPerDay = 12`), và không lưu tiến độ nghiệp vụ vào `localStorage`.

---

## 2. Thiết kế quy tắc & kiến trúc tổng thể

### 2.1 Chuẩn hóa 3 khái niệm mức & trần luyện tập `±2`
- **Trình độ chung** (`availability.currentLevel` / `placementLevel`): trung bình các kỹ năng đã đo (`Trình độ chung: PreA1`).
- **Trình độ từng kỹ năng** (`context.skillLevels[skill]`): trình độ đo được (`Trình độ PreA1`).
- **Mức đang luyện** (`SelfStudyLevels.Standing`): mức bài tập tự học hiện tại (`Đang luyện A2`, dao động trong `±LevelReach = ±2` quanh mức đo được).
- Quy tắc lên mức (`SelfStudyPolicy`): cửa sổ `20` câu được tính gần nhất ở mức hiện tại; lên mức khi đúng `≥ 16/20` từ `≥ 2` bài; xuống mức khi đúng `≤ 8/20`.
- Phân biệt rõ hai cờ từ `SelfStudyLevels.Standing`:
  - `CappedByPlacement`: `next >= ceiling && ceiling < C2`.
  - `ReadyForPlacementRetake`: `CappedByPlacement && moved == 0 && metUpBar` (`≥ 16/20` từ `≥ 2` bài ngay ở mức trần).
- Thời gian chờ thi lại xếp lớp (`AdaptivePlacement:RetakeCooldownDays`): mặc định **`5` ngày** (có thể đặt `0` trong `backend/.env` khi test cục bộ).

### 2.2 Một bộ não gợi ý duy nhất (`RecommendationPlanner`)
- Thứ tự ưu tiên tất định:
  1. `PlacementInProgress` → 2. `PlacementNeeded` → 3. `PracticeCeilingReached` (khi `ReadyForPlacementRetake` và hết cooldown 5 ngày) → 4. `WeakestSkill` (ưu tiên kỹ năng chưa chạm trần) → 5. `LowestLevel` → 6. `SkillIdle` (trong `TargetSkills`) → 7. `PlacementRecheck` / `PlacementStale` → 8. `FirstSteps` / `KeepSharp`.
- Kết quả số 1 của `RecommendationPlanner` được bơm vào `FACTS.systemRecommendedFocus` của `ProficiencySummaryPrompt` (`proficiency-summary-v3`) để nhận xét AI và nút bấm chính trên Hồ sơ năng lực luôn khớp 100%.

### 2.3 Xử lý 4 trạng thái đặc biệt
1. **Chưa xếp lớp / đang làm dở bài xếp lớp:** ưu tiên bài xếp lớp làm bước đầu tiên.
2. **Kho hết câu mới (`ReviewOnlyQuestions = 5`):** giữ cảnh báo bài ôn 5 câu không tính lên mức.
3. **AI đang tắt (`!SelfStudyAiPolicy.Enabled`):** `StudentRecommendationsDto.AiEnabled = false`, bỏ qua bước AI soạn lỗi nói trong kế hoạch ngày; tự học dùng 100% kho đã duyệt.
4. **Đang chờ thi lại (5 ngày):** hiển thị rõ ngày mở lại (`RetakeAvailableAt`), planner chuyển sang kỹ năng chưa chạm trần.

---

## 3. Lộ trình 3 pha & trạng thái triển khai

### Pha 1 — Thống nhất dữ liệu mức, Planner, Hồ sơ năng lực & Màn kết quả ✅ *(Triển khai 2026-12-04, đã sửa sau review cùng ngày)*
- **UF1 (Backend):** Thêm `MeasuredLevel`, `CappedByPlacement`, `ReadyForPlacementRetake` vào `LevelStanding` / `SelfStudyLevelProgressDto`; cấu hình `AdaptivePlacement:RetakeCooldownDays` mặc định `5` ngày (`AdaptivePlacementPolicy.RuntimeCooldown`).
- **UF2 (Backend):** Thêm nhánh `PracticeCeilingReached` vào `RecommendationPlanner`, trả `RetakeAvailableAt`, `AiEnabled`, `MeasuredLevel`, `LevelProgress` từ `GetStudentRecommendationsQuery`, và bơm `systemRecommendedFocus` vào `ProficiencyEvidence` + `ProficiencySummaryPrompt` (`proficiency-summary-v3`).
- **UF3 (Frontend):** Chuẩn hóa 3 khái niệm mức (`Trình độ chung`, `Trình độ X`, `Đang luyện Y`), hiển thị câu trần luyện tập (`levelAtCeiling`, `levelReadyForRetake`) đúng từ server, bước chuyển mức `PreA1 → A1` trên Hero, câu khen `phinPerfect` cho điểm 100%, và nút gợi ý kế tiếp trên `SessionResult` đồng bộ theo planner.
- **UF4 (Frontend):** Nâng cấp `ProficiencyProfilePage` (nút Hero thích ứng 4 tình huống, breadcrumb `Về Trung tâm học tập`), `SkillMatrixWorkspace` (hiển thị `Trình độ · Đang luyện`, tiến độ tự luyện từ server, bấm luyện trực tiếp), `LearningGoalsCard` (giữ đủ 100% kỹ năng học sinh chọn, chỉ highlight kỹ năng ưu tiên hôm nay), và `AiPracticeHubView` (đồng bộ gợi ý từ `RecommendationPlanner` + tách nhận xét giảng viên thành thẻ riêng).

#### Sửa sau review Pha 1 (2026-12-04)
Bản review chỉ ra mục tiêu "một nguồn gợi ý duy nhất" chưa đạt trọn vẹn. Đã sửa:
1. **Một hàm đọc đầu vào chung.** `RecommendationInputReader.ReadSnapshotAsync` đọc đầu vào planner, đọc `SelfStudyHistory.OverviewAsync` đúng một lần, tính mức đang luyện từng kỹ năng, lấy `CeilingReadySkills` rồi gọi `RecommendationPlanner.Plan`. `GetStudentRecommendationsQuery` (Hub) và `ProficiencyEvidenceReader` (Hồ sơ năng lực) cùng gọi nó, nên cùng dữ liệu thì cùng `items[0]`. Hồ sơ năng lực trước đó tự dựng đầu vào (cả 3 kỹ năng đều "học được", không có điểm kiến thức yếu, không có bài xếp lớp đang làm dở, thời gian chờ cố định 5 ngày). Hai handler Hồ sơ năng lực nhận thêm `RuntimeCooldown` và `SelfStudyBankCache` qua tham số constructor tùy chọn, nên `AdaptivePlacement:RetakeCooldownDays` có hiệu lực ở đó.
2. **"Bắt đầu" không chọn kỹ năng** (`StartSelfStudySessionCommand.SuggestedAsync`) dùng cùng hàm, nên mở đúng kỹ năng của gợi ý luyện tập đầu tiên đang hiện (kể cả thời gian chờ thi lại và kỹ năng đã chạm trần). Chi phí: thêm một câu lệnh DB (đọc các bài tự học) **chỉ khi không chọn kỹ năng**; khi có chọn kỹ năng đường chạy không đổi (native `--self-study` vẫn đo `start 12 statements`).
3. **Dấu vân tay nhận xét AI.** `ProficiencyEvidence.Fingerprint` chỉ còn `Kind` + `Skill` của `RecommendedFocus`; `Reason` và `DetailTopic` vẫn vào prompt (`FACTS.systemRecommendedFocus`) nhưng không làm bản tóm tắt thành `Stale`. Giữ `proficiency-summary-v3` vì định dạng output không đổi.
4. **Màn kết quả khi đang chờ thi lại.** `SessionResult` hiện "Bạn đã luyện vượt mức. Có thể làm lại bài kiểm tra từ <ngày giờ>" (`selfStudy:result.retakeWaiting`) khi đã đạt mức chạm trần nhưng `retakeAvailableAt` còn hiệu lực; hết thời gian chờ thì hiện nút thi lại như cũ.
5. **Hồ sơ năng lực không lặp ghi chú "đang xác nhận mức".** UF4 đã truyền `holding` vào `PlacementRetakePanel` nên ghi chú hiện hai lần (Hero và panel); đã bỏ truyền để khớp lại ca kiểm thử `test:proficiency` có sẵn.

Kiểm thử bổ sung: `RecommendationAgreementTests` (Hub, Hồ sơ năng lực và Start cho cùng một học sinh: bài xếp lớp đang làm dở, kỹ năng hết kho, chạm trần có/không chờ thi lại, `RetakeCooldownDays = 0`), test dấu vân tay trong `ProficiencyEvidenceTests`, ca "chờ thi lại" trong `self-study.browser.mjs` và 5 tình huống của nút chính trong `proficiency.browser.mjs`.

Kết quả kiểm tra (2026-12-04): `dotnet test` (Rehearsal) 4670/4670 đạt; native `--self-study` và `--native` EXIT=0, `start 12 statements`, `what to do today: 6 statements, 0 transactions (budget 10)` (không đổi so với trước sửa); `typecheck`, `lint`, `test:i18n` (46/46), `test:quality`, `test:self-study`, `test:proficiency`, `test:routes` đều đạt.

Chưa phủ: nút chính của Hồ sơ năng lực chỉ được kiểm bằng API giả lập, chưa có bài kiểm tra với backend thật qua trình duyệt; số câu lệnh DB của trang Hồ sơ năng lực (đọc đầu vào planner thêm 4–5 câu lệnh, `SkillAreas` đọc hai lần) chưa có ngưỡng đo trong bộ native.

### Pha 2 — Tối ưu Trung tâm học tập: 1 chạm vào câu hỏi đầu tiên ✅ *(Triển khai 2026-12-04, chỉ frontend, chưa commit)*
- **UF5 (Frontend):** `HubSelfStudySection.tsx` (mới) gắn vào `AiPracticeHubView`: một thẻ cho mỗi kỹ năng (Ngữ pháp · Từ vựng · Đọc hiểu) kèm mức đang luyện, bộ chọn số câu `5/10/15/20` (dùng chung `useSessionSize`, nhớ trên máy), thẻ kỹ năng mà gợi ý đầu tiên của server nêu được đánh dấu "Gợi ý", và hai đường dẫn nhỏ (ôn lỗi sai khi có, lịch sử và lựa chọn khác).
  - Bấm thẻ gọi `POST /api/student/self-study/sessions` rồi mở thẳng `/student/self-study?session=ID` (hook mới `useStartSelfStudy`, có toast khi bộ câu có "notice"). Kỹ năng đang có bài mở dở thì thẻ đi tiếp bài đó (`openSessionId`) thay vì bắt đầu lại, vì bắt đầu lại sẽ kết thúc bài cũ.
  - Nút chính của Hub (bước đầu tiên của planner) cũng bắt đầu thẳng bài luyện, kèm `detailLabel` và `reason`; bước xếp lớp vẫn đi tới Hồ sơ năng lực.
  - Khi server chưa giữ được phiên tự học (`sessionsReady = false`) hoặc chưa tải xong, Hub giữ thẻ "Tự học" cũ dẫn tới `/student/self-study`; khi khối mới hiện, thẻ cũ bị bỏ và ba thẻ còn lại (Luyện nói, Nghe, Trò chơi) chia một hàng ba. Không đụng luồng Luyện nói; `AiPracticeHubView.tsx` chỉ sửa phần thẻ tự học, nút chính và độ rộng thẻ.
- **UF6 (Frontend):** `SelfStudyHome.tsx` thành trang Lịch sử & Tự chọn: bỏ thẻ "Gợi ý hôm nay" (đã có ở Hub), giữ chọn số câu, ba thẻ kỹ năng, combo, ôn lỗi sai và lịch sử. `CompanionRail` bỏ dải lịch tuần ở chế độ trang chủ (Hub đã có), giữ chuỗi ngày, số bài đã xong, độ chính xác và mức đang luyện. Địa chỉ `/student/self-study` và mọi tham số (`session`, `then`, `prev`, `review`, `fromSessionId`, `skill`) giữ nguyên.

Kiểm tra (2026-12-04): `typecheck`, `lint`, `test:i18n` (46/46), `test:quality`, `test:proficiency`, `test:routes` EXIT=0; `test:self-study` 14 PASS và `test:learning-hub` 20 PASS. Kịch bản `self-study.browser.mjs` đã đổi theo UF6 (home không còn gợi ý và tuần, bắt đầu bằng thẻ kỹ năng) và `learning-hub.browser.mjs` có bước mới cho UF5 (đánh dấu "Gợi ý", thẻ Đọc hiểu bị khóa, bấm thẻ gửi `{skill, questionCount}`, nút chính gửi thêm `reason`, hai link nhỏ, không còn thẻ "Tự học" cũ).

Chưa phủ: chỉ kiểm với API giả lập, chưa chạy với backend thật; nhánh "đi tiếp bài đang mở dở" của thẻ và nhánh Hub khi `sessionsReady = false` ở giao diện hẹp chưa có kịch bản riêng (nhánh sau đã có ở bước thẻ "Tự học" cũ); `ProficiencyProfilePage` vẫn tự bắt đầu bài bằng mutation riêng, chưa dùng `useStartSelfStudy`; chưa đo `Time-to-first-question` thật.

### Pha 3 — Kế hoạch hôm nay & Trạm chuyển tiếp liền mạch *(Chưa triển khai, 1 migration nhỏ)*
- **UF7 (Backend):** Thêm `daily_goal_minutes` (`5 | 10 | 15`, mặc định `10`) vào `learning_profiles` và bảng nhẹ `daily_study_plans` (`student_id`, `plan_date`, `goal_minutes`, `steps_json`) ổn định trong ngày giờ VN, an toàn với trần `12 AI jobs/ngày`, tính hoàn thành bước khi `Completed` đủ câu / đủ `MinScoredAnswers`.
- **UF8 (Frontend):** Hero `Kế hoạch hôm nay` trên Hub (`1/3 hôm nay`, 1 nút `Học tiếp`) + chọn mục tiêu phút/ngày trong `LearningGoalsCard`.
- **UF9 (Frontend):** Chế độ Trạm chuyển tiếp gọn trên `SessionResult` (giữ mở nhanh câu sai khi `mistakes > 0`, thu gọn khi đúng 100%, nút chính `Sang bước tiếp theo →` và màn `Hoàn thành hôm nay!`).

---

## 4. Chỉ số đo hiệu quả sau triển khai
1. **Time-to-first-question:** từ lúc mở `/student/learning` tới `self_study_sessions.created_at` (mục tiêu: 1 lần bấm, `< 5 giây`).
2. **Sessions per active student-day:** số bài `Completed` trung bình mỗi ngày học sinh vào học.
3. **Daily plan completion rate (Pha 3):** tỉ lệ hoàn thành trọn vẹn `daily_study_plans` sau khi bắt đầu bước 1.
4. **Ceiling retake conversion:** tỉ lệ học sinh làm lại bài xếp lớp khi đạt `ReadyForPlacementRetake` và hết 5 ngày chờ.

