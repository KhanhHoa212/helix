# Thống nhất luồng học của học sinh: Trung tâm học tập, Tự học, Kết quả và Hồ sơ năng lực

Viết ngày 2026-12-04, đối chiếu với code hiện tại trên nhánh làm việc (gồm cả các thay đổi chưa commit của Tự học GĐ2/GĐ4 và Hồ sơ năng lực PP1–PP6).
Liên kết tài liệu liên quan:
- [self-study-plan.md](self-study-plan.md)
- [self-study-stage2-plan.md](self-study-stage2-plan.md)
- [self-study-improvements-plan.md](self-study-improvements-plan.md)
- [self-study-test-plan.md](self-study-test-plan.md)
- [proficiency-profile-plan.md](proficiency-profile-plan.md)

Trạng thái (cập nhật 2026-12-08): **Cả 3 pha (`UF1`–`UF9`) đã triển khai, đã commit và đã vào `develop`.** Pha 2: `3b89d30f`. Pha 3 và đợt tối ưu tốc độ: `d807491b` → `13254c59`, vào `develop` qua PR #183. Migration `20261203194221_AddDailyStudyPlans` đã áp lên DB chung ngày 2026-12-04 (xem [student-hub-proficiency-ui-plan.md](student-hub-proficiency-ui-plan.md), Chặng A). Từ 2026-12-08 cả luồng có bài kiểm tra chạy thật trên backend và PostgreSQL thật, cả API lẫn trình duyệt (mục 3.2).
- **Pha 1 & Pha 2:** không cần migration.
- **Pha 3 (Kế hoạch hôm nay):** cần 1 migration cho bảng `daily_study_plans`. Mục tiêu phút/ngày nằm trong bảng này, **không** thêm cột `daily_goal_minutes` vào `learning_profiles` như bản kế hoạch đầu (lý do ở mục Pha 3).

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

### Pha 2 — Tối ưu Trung tâm học tập: 1 chạm vào câu hỏi đầu tiên ✅ *(Triển khai 2026-12-04, chỉ frontend, commit `3b89d30f`)*
- **UF5 (Frontend):** `HubSelfStudySection.tsx` (mới) gắn vào `AiPracticeHubView`: một thẻ cho mỗi kỹ năng (Ngữ pháp · Từ vựng · Đọc hiểu) kèm mức đang luyện, bộ chọn số câu `5/10/15/20` (dùng chung `useSessionSize`, nhớ trên máy), thẻ kỹ năng mà gợi ý đầu tiên của server nêu được đánh dấu "Gợi ý", và hai đường dẫn nhỏ (ôn lỗi sai khi có, lịch sử và lựa chọn khác).
  - Bấm thẻ gọi `POST /api/student/self-study/sessions` rồi mở thẳng `/student/self-study?session=ID` (hook mới `useStartSelfStudy`, có toast khi bộ câu có "notice"). Kỹ năng đang có bài mở dở thì thẻ đi tiếp bài đó (`openSessionId`) thay vì bắt đầu lại, vì bắt đầu lại sẽ kết thúc bài cũ.
  - Nút chính của Hub (bước đầu tiên của planner) cũng bắt đầu thẳng bài luyện, kèm `detailLabel` và `reason`; bước xếp lớp vẫn đi tới Hồ sơ năng lực.
  - Khi server chưa giữ được phiên tự học (`sessionsReady = false`) hoặc chưa tải xong, Hub giữ thẻ "Tự học" cũ dẫn tới `/student/self-study`; khi khối mới hiện, thẻ cũ bị bỏ và ba thẻ còn lại (Luyện nói, Nghe, Trò chơi) chia một hàng ba. Không đụng luồng Luyện nói; `AiPracticeHubView.tsx` chỉ sửa phần thẻ tự học, nút chính và độ rộng thẻ.
- **UF6 (Frontend):** `SelfStudyHome.tsx` thành trang Lịch sử & Tự chọn: bỏ thẻ "Gợi ý hôm nay" (đã có ở Hub), giữ chọn số câu, ba thẻ kỹ năng, combo, ôn lỗi sai và lịch sử. `CompanionRail` bỏ dải lịch tuần ở chế độ trang chủ (Hub đã có), giữ chuỗi ngày, số bài đã xong, độ chính xác và mức đang luyện. Địa chỉ `/student/self-study` và mọi tham số (`session`, `then`, `prev`, `review`, `fromSessionId`, `skill`) giữ nguyên.
- **Cập nhật 2026-12-12: đã bỏ trang `SelfStudyHome`** (kế hoạch và kết quả: `self-study-home-removal-plan.md`). Hub là nơi duy nhất chọn bài tự học. `HubSelfStudySection.tsx` (UF5) cũng đã xóa vì không còn chỗ dùng; khối tự học của Hub là `hub/QuickSelfStudyStrip.tsx`. `/student/self-study` chỉ còn màn làm bài (`starting`, `session`, `review`). Địa chỉ không có màn nào thì về Hub, `?skill=` thì Hub tô sáng dòng kỹ năng đó. Lịch sử là ngăn kéo trên Hub (`?history=1`), chỉ tải khi mở. Hub gọi `leave-open?keepRecent=true` một lần khi mở: bài bỏ dở dưới 6 giờ được giữ cho nút "Làm tiếp".

Kiểm tra (2026-12-04): `typecheck`, `lint`, `test:i18n` (46/46), `test:quality`, `test:proficiency`, `test:routes` EXIT=0; `test:self-study` 14 PASS và `test:learning-hub` 20 PASS. Kịch bản `self-study.browser.mjs` đã đổi theo UF6 (home không còn gợi ý và tuần, bắt đầu bằng thẻ kỹ năng) và `learning-hub.browser.mjs` có bước mới cho UF5 (đánh dấu "Gợi ý", thẻ Đọc hiểu bị khóa, bấm thẻ gửi `{skill, questionCount}`, nút chính gửi thêm `reason`, hai link nhỏ, không còn thẻ "Tự học" cũ).

Chưa phủ: ~~chỉ kiểm với API giả lập, chưa chạy với backend thật~~ (đã có bài chạy thật, mục 3.2); nhánh "đi tiếp bài đang mở dở" của thẻ và nhánh Hub khi `sessionsReady = false` ở giao diện hẹp chưa có kịch bản riêng (nhánh sau đã có ở bước thẻ "Tự học" cũ); ~~`ProficiencyProfilePage` vẫn tự bắt đầu bài bằng mutation riêng~~ (2026-12-09: dùng chung `useStartSelfStudy` với Hub, mở màn luyện ngay và hiện thông báo của bộ câu như Hub); `Time-to-first-question` mới đo trên máy cục bộ (mục 3.2), chưa đo trên DB chung.

### Pha 3 — Kế hoạch hôm nay & Trạm chuyển tiếp liền mạch ✅ *(Triển khai 2026-12-04, commit `d807491b` và `ce4c1f41`, migration đã áp lên DB chung ngày 2026-12-04)*

**Quyết định lệch so với kế hoạch đầu: không thêm cột `daily_goal_minutes` vào `learning_profiles`.** Thêm một thuộc tính vào entity `LearningProfile` làm mọi truy vấn đọc bảng này hỏng ngay khi API mới chạy trên DB chưa migrate (bảng được đọc ở Hub, Hồ sơ năng lực và cập nhật hồ sơ). Thay vào đó mục tiêu nằm trong `daily_study_plans.goal_minutes`, và mục tiêu của ngày mới lấy từ kế hoạch gần nhất. Nhờ vậy mã mới chạy được trước khi áp migration: handler hỏi `HasDailyPlanSchemaAsync` (`to_regclass`), bảng chưa có thì trả `ready = false` và giao diện không hiện kế hoạch.

- **UF7 (Backend):**
  - Entity `DailyStudyPlan` + `DailyStudyPlanConfiguration` + migration `20261203194221_AddDailyStudyPlans`: bảng `daily_study_plans` (`student_id`, `plan_date` ngày giờ VN, `goal_minutes` ∈ {5,10,15}, `steps_json` jsonb là mảng, `created_at`, `updated_at`), unique `(student_id, plan_date)`, khóa ngoại `RESTRICT` như `self_study_sessions`.
  - `DailyPlanner` (hàm thuần, `Features/LearningCompanion/DailyPlan`): mỗi bước khoảng 5 phút nên mục tiêu 5/10/15 cho 1/2/3 bước. Bước lấy từ gợi ý luyện tập của `RecommendationPlanner` (theo thứ tự), rồi tới các kỹ năng còn học được (kỹ năng chạm trần xếp cuối), cuối cùng mới lặp lại một kỹ năng. Bài xếp lớp không phải một bước (Hub đặt nó lên trước kế hoạch).
  - **Ổn định trong ngày:** lần đọc đầu của ngày lưu các bước (qua `ExecuteSelfStudyAsync`, khóa advisory theo học sinh nên hai tab không tạo hai kế hoạch); các lần đọc sau chỉ đọc 1 câu lệnh kế hoạch cộng 1 câu lệnh các bài đã xong, không gọi planner. Đổi mục tiêu giữa ngày giữ nguyên các bước đang có rồi thêm hoặc bỏ ở cuối.
  - **Hoàn thành không lưu mà suy ra:** một bước xong khi có bài `Completed` của kỹ năng đó kết thúc trong ngày VN hôm nay với số câu đã trả lời ≥ `min(MinScoredAnswers = 3, số câu)`. Mỗi bài chỉ trả cho một bước, nên kỹ năng xuất hiện hai lần cần hai bài.
  - API: `GET /api/student/self-study/daily-plan` và `PUT /api/student/self-study/daily-goal` (`{ minutes }`, validator chỉ nhận 5, 10, 15).
  - Không đụng trần AI `12 job/ngày` (kế hoạch không gọi AI).
- **UF8 (Frontend):** `DailyPlanMission` trong thẻ nhiệm vụ của Hub: `1/2 hôm nay`, các bước dạng chip (đã xong có dấu tích), một nút `Học tiếp` bắt đầu thẳng bước kế tiếp (một chạm), và khi xong hết thì "Bạn đã hoàn thành kế hoạch hôm nay!" kèm nút `Luyện thêm`. Kế hoạch nhường chỗ cho thẻ cũ khi bước đầu của planner là bài xếp lớp, hoặc khi server chưa có kế hoạch. `DailyGoalPicker` (5/10/15 phút) đặt trong thẻ nhiệm vụ và ở cuối `LearningGoalsCard` (chỉ hiện khi server có kế hoạch).
- **UF9 (Frontend):** `PlanStation` trên `SessionResult` cho bài vừa kết thúc **hôm nay** (không áp dụng cho bài cũ mở từ lịch sử, bài ôn lỗi, hay bài trong combo): tiến độ, nút chính `Bước tiếp theo: <kỹ năng>`, nút `Xem N câu sai trước` (mở danh sách câu sai và cuộn tới đó), và khi xong hết thì màn "Hoàn thành hôm nay!" kèm `Về Trung tâm học tập`. Bài không sai câu nào thì danh sách câu hỏi được thu gọn (có nút mở lại). Các nút cũ (làm lại, kỹ năng khác, combo) vẫn còn nhưng nhường vai trò nút chính cho trạm. Kế hoạch được đọc lại sau mỗi bài kết thúc (`["self-study","daily-plan"]`).

Kiểm tra (2026-12-04):
- Backend: `dotnet test` (Rehearsal) 4702/4702 đạt (32 test mới trong `DailyPlanTests`: luật chọn bước theo mục tiêu, bước hoàn thành, đổi mục tiêu giữa ngày, ổn định trong ngày, ngày mới giữ mục tiêu, không lẫn học sinh khác, thiếu bảng thì không hiện). `migrations has-pending-model-changes`: không còn thay đổi.
- Migration: tạo script SQL của riêng `AddDailyStudyPlans` và chạy trên cụm PostgreSQL tạm (127.0.0.1:55439, không phải DB chung) với bảng `users` giả: unique theo ngày, `goal_minutes` ngoài {5,10,15}, `steps_json` không phải mảng và khóa ngoại đều bị từ chối đúng. Chưa chạy `dotnet ef database update` trên DB chung.
- Frontend: `typecheck`, `lint`, `test:i18n` (46/46), `test:quality`, `test:routes` EXIT=0; `test:learning-hub` 21 PASS (thêm bước kế hoạch: nửa chừng, mục tiêu, xong hết, nhường cho bài xếp lớp và cho server cũ), `test:self-study` 15 PASS (thêm bước trạm: bước tiếp theo, câu sai trước, gập câu hỏi, xong hết, bài của ngày khác, server không có kế hoạch), `test:proficiency` 13 PASS (thêm bước 8b: ô mục tiêu chỉ hiện khi server có kế hoạch).

**Việc cần làm trước khi dùng trên server thật (đã xong ngày 2026-12-04):**
1. Áp migration `AddDailyStudyPlans` lên DB chung (theo công thức đã dùng cho các lần trước: sao lưu, một transaction có kiểm tra). Trước đó giao diện không hiện kế hoạch và không lỗi; sau đó kế hoạch xuất hiện ở lần đọc đầu của mỗi ngày.
2. Báo bạn cùng làm Speaking về các thay đổi trong `AiPracticeHubView.tsx` (thẻ nhiệm vụ của Hub giờ có thể là kế hoạch).

**Chưa phủ / lưu ý:**
- ~~Chỉ kiểm bằng API giả lập và test đơn vị; chưa chạy backend thật với bảng mới qua trình duyệt~~ (đã có bài chạy thật, mục 3.2). Native `--self-study` chưa có thước đo cho 1 câu lệnh ghi của lần đọc đầu ngày (các lần sau không ghi).
- Kế hoạch tính theo ngày giờ VN (UTC+7) như chuỗi ngày học; bài kết thúc trước khi mở Hub lần đầu trong ngày vẫn được tính là đã xong bước.
- Mục "Bước tiếp theo" dùng lý do và nhãn chi tiết đã lưu từ lúc tạo kế hoạch, nên có thể khác gợi ý hiện tại của planner (cố ý, để kế hoạch không đổi giữa ngày).
- Khi một lần đọc kế hoạch thất bại sau khi đã có dữ liệu, giao diện giữ kế hoạch cũ thay vì ẩn.
- Chưa đo các chỉ số ở mục 4 (cần dữ liệu thật).


### 3.1 Tốc độ luồng học sinh ✅ *(đo và tối ưu 2026-12-04, commit `038abafe` và `b2b6d7aa`)*

**Cách đo.** Công cụ `backend/tools/Helix.CatalogAcceptance` (`--self-study`, `--native`) chạy handler thật trên cụm PostgreSQL tạm (không phải DB chung) và đếm "lần đi về" = câu lệnh + BEGIN + COMMIT, rồi cộng độ trễ giả lập 85 ms mỗi lần. Số lần đi về là thước ổn định (không phụ thuộc máy); thời gian chỉ là ước lượng, lần gọi đầu tiên của một tiến trình còn bị JIT làm chậm.

| Đường đi | Trước | Sau | Thời gian ước lượng sau |
|---|---|---|---|
| Bắt đầu bài tự học | 14 | **7** (7 câu lệnh, một lần ghi) | ≈ 0,6–0,7 giây |
| Trả lời một câu | 7 | **3** (3 câu lệnh) | ≈ 0,26 giây |
| Trả lời câu cuối (kết thúc bài, cập nhật mức) | 13 | **13** (thêm 1 lần đọc để biết đây là câu cuối) | ≈ 1,4 giây |
| "Hôm nay làm gì" (`recommendations`) | 6 | **6** | ≈ 0,7–0,9 giây |
| Kế hoạch hôm nay, lần đọc đầu của ngày | 13 | **9** | ≈ 1,0 giây |
| Kế hoạch hôm nay, các lần sau | 3 | **3** | ≈ 0,3 giây |
| Đổi mục tiêu ngày | 13 | **9** | ≈ 1,1–1,2 giây |
| Xếp lớp v3: bắt đầu / mỗi câu / câu cuối | 22 / 6 / 23 | không đổi | ≈ 1,9 / 0,6 / 2 giây |

**Đã làm:**
- Danh sách `SkillArea` (hầu như không đổi) đọc qua `SelfStudyBankCache` (60 giây trong tiến trình) cho bắt đầu bài, planner, bằng chứng năng lực: bớt 1 lần mỗi nơi.
- Bắt đầu bài: đọc đầu vào tính mức (`SelfStudyHistory.LevelInputAsync`) trước, chỉ tìm bài đang mở khi `OpenSessions` có kỹ năng đó; gộp "câu đã gặp" và chi tiết câu yếu vào một truy vấn (`SeenWithDetailsAsync`); bài đang mở bị bỏ đi thì không tính lại đầu vào.
- `ReportedAmongReviewAsync` gộp hai truy vấn "câu bị báo lỗi" ở bắt đầu bài và trả lời câu.
- Kế hoạch ngày: lần đầu của ngày chỉ đọc snapshot planner một lần rồi 1 `INSERT` (đua hai tab thì đọc lại kế hoạch của tab kia); đổi mục tiêu cập nhật tại chỗ thay vì xóa rồi tạo.
- Hub: truy vấn `recommendations` và `daily-plan` không còn chờ `context` (không còn thác nước), nên Hub sẵn sàng sau lần đọc chậm nhất chứ không phải tổng các lần.
- Công cụ native có ngân sách: kịch bản fail nếu bắt đầu bài > 12 lần, trả lời > 6, câu cuối > 12, đọc kế hoạch lần đầu > 9, lần sau > 3, nên tối ưu không bị mất lặng lẽ.

**Đợt tối ưu thứ hai (2026-12-04, sau khi đo trên DB chung):**
- **Trả lời một câu 6 → 3 lần đi về:** câu không phải câu cuối không còn transaction và khóa; kiểm tra tài khoản, đọc phiên, rồi ghi bằng một câu lệnh SQL chỉ chạy khi phiên còn đúng như lúc đọc (`updated_at`) và câu chưa trả lời. Thua đua với tab khác thì làm lại theo đường có khóa như cũ. Câu cuối vẫn đi đường có khóa.
- **Bắt đầu bài 12 → 7 lần đi về:** (1) kiểm tra "câu còn dùng được" gộp vào lần đọc nội dung câu hỏi (`SnapshotsWithUsabilityAsync`); (2) bắt đầu thông thường (kỹ năng không có bài mở) không dùng khóa và transaction mà ghi cả phiên lẫn các câu bằng một câu lệnh (`InsertSelfStudySessionAsync`, một lần đi về, tất cả hoặc không gì cả). Quy tắc "một bài mở mỗi kỹ năng" của DB chặn hai lần bấm cùng lúc; lần bấm thua chạy lại theo đường có khóa, tìm thấy bài vừa tạo và trả đúng bài đó. Bắt đầu một kỹ năng đang có bài mở (phải kết thúc bài cũ trước) vẫn nằm trong khóa vì đó là hai lần ghi phải cùng thành công.
- **Câu AI nháp (khi `SelfStudyAi__Enabled=true`) 3 → 1 câu lệnh:** đo trên DB chung cho thấy đọc câu nháp chiếm khoảng 0,8 giây trong một lần bắt đầu bài (816 ms trong 2,1 giây). `ServableDraftsAsync` giờ lấy mỗi câu nháp cùng lựa chọn, vân tay các bản ghi kiểm tra đã qua và nhãn kiến thức trong một truy vấn; vẫn đọc tươi mỗi lần, không cache, nên báo cáo, chỉnh sửa hay duyệt vẫn dừng việc phát câu ngay. Công cụ native AI kiểm lại các quy tắc đó trên PostgreSQL thật và kiểm đúng 1 câu lệnh. Khi AI bật, một lần bắt đầu bài tốn thêm khoảng 1 câu lệnh so với khi tắt.
- **Cache ngân hàng câu hỏi tự làm mới ngầm:** quá 60 giây người đến đầu tiên nhận ngay danh sách cũ (tối đa 10 phút) trong khi server làm mới trong scope riêng.
- **Giao diện:** bấm thẻ kỹ năng ở Hub chuyển ngay sang màn "Đang chuẩn bị…" (khung câu hỏi), rồi tự thay bằng bài khi server trả lời; lỗi thì có nút thử lại.
- **Không đổi:** kiểm tra tài khoản ở mỗi request (1 lần đi về) vì nó thu hồi ngay token khi đăng xuất, đổi mật khẩu hoặc vô hiệu hóa; nếu muốn giảm nữa thì phải chấp nhận độ trễ thu hồi vài giây (quyết định bảo mật, chưa làm).
- **Kiểm chứng dữ liệu:** công cụ native ghi một phiên với văn bản "khó" (dấu nháy, gạch chéo ngược, tiếng Việt, emoji, JSON trong chuỗi, giá trị null, câu ôn tập, bài đọc) rồi đọc lại từng cột và so với thực thể; hai phiên mở cùng kỹ năng bị từ chối và không để lại câu mồ côi; một câu bị bảng từ chối (vị trí 0, họ câu không tồn tại) không để lại phiên nào; tám lần bấm đồng thời chỉ ra một phiên.

**Mục tiêu mới (thay `< 5 giây`):** từ lúc bấm thẻ tới câu đầu: p50 ≤ 1,5 giây, p95 ≤ 2,5 giây ở phía server (≈ 2,5 giây p50 tính cả mạng và dựng giao diện); Hub sẵn sàng ≈ 6 lần đi về (p50 ≤ 0,8 giây); trả lời một câu p50 ≤ 0,7 giây.

**Sàn hiện tại và việc còn có thể làm:**
- **Số đo thật trên DB chung (log `db N cmd` của API người dùng, 2026-12-04):**

| Đường đi | Trước đợt hai | Sau (đã đo trên DB chung, 14:20–14:22) |
|---|---|---|
| Trả lời một câu | 0,44 giây, 6 câu lệnh | **0,25–0,54 giây, 3 câu lệnh** (`db 248–529 ms`) |
| Bắt đầu bài (AI bật) | 1,5–1,7 giây, 9–10 câu lệnh (có lần 4,4–5,3 giây do DB chậm) | **Đã xác nhận 7 câu lệnh** (`db 7 cmd`, `1,07–1,19 giây` thời gian DB; tổng 2,68 s lần đầu do biên dịch truy vấn EF có `MultipleCollectionIncludeWarning`, 6,70 s lần hai khi máy đang chạy test song song) |
| Trả lời câu cuối / nộp bài | 1,06–1,37 giây | **1,98–2,31 giây, 12–13 câu lệnh** (`db 1,30–1,65 giây`) |

  Bản gộp câu AI nháp (9 → 7 câu lệnh) **đã được xác nhận trên DB chung** (`log-20261204_004.txt`, 14:20–14:21, hai phiên 91 và 92 đều ghi đúng `db 7 cmd`, `open 7 0 ms`, thời gian DB 1,07–1,19 giây). Lưu ý lần biên dịch truy vấn đầu có cảnh báo EF `MultipleCollectionIncludeWarning` (chủ đích dùng một câu lệnh để giảm 2 vòng DB).
- Bắt đầu bài còn khoảng 7 lần đi về theo công cụ native. "Tạo bài ngay khi mở Hub" không làm; thay vào đó giao diện chuyển ngay sang màn "Đang chuẩn bị…" khi bấm thẻ. Những chỗ còn có thể giảm nữa: trả lời câu cuối (13 lần đi về, ≈ 1,4 giây), kiểm tra tài khoản ở mỗi request (quyết định bảo mật, xem trên) và gộp ba lần đọc đầu bài (bộ nhớ, tổng quan, lịch sử; rủi ro cao hơn). Chưa làm các mục này. Còn khoảng 0,44 giây ở bước "ngân hàng/câu nháp" của bắt đầu bài chưa rõ nguyên nhân (không phải thời gian DB).
- Xếp lớp v3 là ứng viên kế tiếp (bắt đầu 22, câu cuối 23 lần đi về); đây là luồng của bạn nên chưa đụng vào, ngân sách hiện tại (bắt đầu ≤ 26, trung bình ≤ 8, nhỏ nhất ≤ 6) vẫn giữ.
- Số liệu trên là của máy cục bộ cộng độ trễ giả lập. Cần đo lại bằng log `db N cmd` trên DB chung sau khi áp migration (mục 11 của `self-study-test-plan.md`).


### 3.2 Kiểm tra chạy thật trên backend và PostgreSQL thật ✅ *(2026-12-08)*

Trước đây Hub, Hồ sơ năng lực và Kế hoạch hôm nay chỉ được kiểm bằng API giả lập. Bộ mới gồm hai phần, đều opt-in và không chạy trong `dotnet test`:

- **`backend/tools/Helix.LearningAcceptance`** (`--verify` hoặc `--serve`): tạo DB tạm `helix_learning_verify_*`, migrate, nạp ngân hàng xếp lớp v3 và ngân hàng tự học nhỏ, rồi chạy controller thật qua HTTP với JWT thật. Bốn học sinh: chưa làm bài xếp lớp, đang làm dở, đã xếp lớp, đã xếp lớp và dùng AI tự học. Kiểm: gợi ý đầu tiên, bài đang làm dở cho đúng attempt, mức và ngày thi lại, kế hoạch hôm nay ổn định qua hai lần đọc và bắt đầu cùng kỹ năng với Hub, và worker AI tự học thật (người viết và người chấm được thay bằng bản viết sẵn, không gọi Gemini) ghi câu nháp mà bài sau phát ra với nguồn `AiDraft`. Xong thì xóa DB tạm. Cách chạy: README trong thư mục công cụ.
- **`frontend/scripts/learning-live.browser.mjs`** (`npm run test:learning:live`, cần host `--serve` và Vite trỏ vào cổng 4256): đăng nhập thật, không chặn API. Kiểm trên màn hình rằng Hub, Kế hoạch hôm nay, Hồ sơ năng lực và màn tự học khớp nhau cho từng học sinh; bước kế hoạch tự đánh dấu xong sau một bài (kể cả sau khi tải lại trang); kế hoạch báo xong khi đủ bước; Hub vừa màn hình 390 px; mọi câu AI đều có nhãn "chưa duyệt".

Kết quả ngày 2026-12-08 (máy làm việc, PostgreSQL cục bộ): API và trình duyệt đều đạt. Thời gian từ lúc bấm ở Hub tới câu hỏi đầu: 433 ms (bước 1 của kế hoạch), 344 ms (bước 2), 301 ms (thẻ Từ vựng). Đây là số cục bộ, chưa tính độ trễ của DB chung (mỗi lần đi về ≈ 85–120 ms, bắt đầu bài 7 lần đi về theo mục 3.1).

Điều bài chạy thật cho thấy:
- Hồ sơ năng lực không hiện nút làm tiếp cho bài xếp lớp đầu tiên đang dở (chỉ Hub có). Đúng thiết kế hiện tại vì Hồ sơ chỉ hiện điều khiển thi lại khi đã có kết quả, nhưng có thể cân nhắc thêm.
- Khi ngân hàng đã duyệt mỏng, một bài 5 câu có thể có 4 câu AI chưa duyệt (câu đã duyệt được phát trước, câu nháp lấp phần còn lại). Đúng quy tắc của phương án A trong [self-study-improvements-plan.md](self-study-improvements-plan.md) mục 6, nhưng nên biết khi AI đang bật.
- Bộ `--native` của `Helix.CatalogAcceptance` hỏng từ 2026-12-04 do cột `users.nav_layout` (bước xếp lớp v3 tạo tài khoản qua model mới trên schema cũ); đã sửa bằng cách tạo tài khoản bằng SQL, chạy lại toàn bộ đạt.

---

## 4. Chỉ số đo hiệu quả sau triển khai
1. **Time-to-first-question:** từ lúc bấm một thẻ kỹ năng ở `/student/learning` tới lúc câu hỏi đầu hiện ra. Mục tiêu cũ `< 5 giây` quá rộng nên bỏ; thay bằng mục tiêu đo được theo **số lần đi về DB** (mỗi lần ≈ 85–120 ms với Supabase từ xa), xem mục 3.1: bắt đầu bài ≤ 12 lần (p50 ≤ 1,5 giây, p95 ≤ 2,5 giây), Hub sẵn sàng ≤ 6 lần đọc. Chỉ số này đo từ log API (`self_study_sessions.created_at` và thời gian xử lý), không đo bằng đồng hồ của trình duyệt.
2. **Sessions per active student-day:** số bài `Completed` trung bình mỗi ngày học sinh vào học.
3. **Daily plan completion rate (Pha 3):** tỉ lệ hoàn thành trọn vẹn `daily_study_plans` sau khi bắt đầu bước 1.
4. **Ceiling retake conversion:** tỉ lệ học sinh làm lại bài xếp lớp khi đạt `ReadyForPlacementRetake` và hết 5 ngày chờ.

