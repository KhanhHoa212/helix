# Bàn giao: Cơ chế Hồ sơ năng lực, sau GĐ4 (4.1–4.3 và các sửa ngày 13/12)

Bạn tiếp tục công việc trên dự án HELIX (nền tảng học tiếng Anh, .NET 10 + React 19). Người dùng nói tiếng Việt: trả lời bằng tiếng
Việt, giữ nguyên tên code bằng tiếng Anh. **Chưa viết code ngay.** Đọc dự án theo mục 2, báo lại những gì bạn hiểu theo mục 7, hỏi
các việc đang chờ quyết ở mục 4 (việc 1 trước), rồi chờ người dùng đồng ý.

## 1. Nơi làm việc

- Repo: `c:\Users\ASUS\OneDrive\Máy tính\Workspace\CapstoneProject\helix`. Làm thẳng trên checkout chính, **không** tạo worktree.
- Nhánh `feature/de180869/personalised-learning`. **Cập nhật tối 2026-12-13: toàn bộ GĐ4 đã commit thành 8 commit và đã push
  cả nhánh** (`origin` `35d1d93b` → `420959a1`, 22 commit): `5b1ae398` sửa tách câu hỏi, `21605d63` H8/H10, `dc7aadff` tăng tốc tự
  học, `5d00c452` 4.1, `7ce8bcf4` 4.3 (cả migration), `8e17fda4` 4.2, `e8f25331` lộ trình/Hub/Hồ sơ theo kế hoạch ngày, `420959a1`
  docs và AGENTS.md "18 AI features". Mỗi commit đã build và chạy unit test riêng (worktree tạm, đã xóa). Chưa có PR, chưa merge vào
  main (web thật vẫn chạy main). `docs/architecture/current-state.md` vẫn ghi 17 tính năng AI. Bảng nhóm dưới đây giữ lại để tra.
- (Trước khi commit) Toàn bộ GĐ4 và các sửa sau đó chưa commit (kiểm 2026-12-13): 99 file đã theo dõi bị sửa hoặc xóa (+1835/−796
  dòng) và 24 mục mới chưa theo dõi. Nội dung theo nhóm (dùng khi chia commit):

  | Nhóm | File chính |
  |---|---|
  | H8, H10: ẩn Writing khỏi Hồ sơ, ngừng đọc `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` | backend: `StudentLevelWording.cs`, `PracticePrompts.cs`, `ListeningLevel.cs`, `GenerateMistakeWorkoutCommand.cs`, `AiPracticeDtos.cs`, `GetStudentAiContextQuery.cs`, `GeminiPersonalizationService.cs`, `GetClassStudentProficiencyQuery.cs`; frontend: `ai-practice/types/index.ts`, `AiContextPopover.tsx`, `StudentProficiencyCard.tsx`, `HomeTiles.tsx`, `LearningGoalsCard.tsx` (Writing), `proficiencyModel.ts`, `ProficiencyProfilePage.tsx`, `ai-practice/utils/studentLevel.ts` (đã xóa); và test liên quan |
  | 4.1 Ảnh chụp học tập | mới: `Features/LearningCompanion/Snapshot/GetLearningSnapshotQuery.cs`, `Helix.API/Controllers/StudentLearningSnapshotController.cs`, `AdaptivePlacement/PlacementAvailabilityReader.cs`, `PlacementLiveSetupCache.cs`; sửa: `CurrentLevels.cs`, `SpeakingProgression.cs`, `GetStudentRecommendationsQuery.cs`, `RecommendationPlanner.cs`, `DailyPlanQueries.cs`, `WeakTopicReader.cs`, `AdaptivePlacementHandlers.cs`; test mới `LearningSnapshotTests.cs`, `PlacementLiveSetupCacheTests.cs` |
  | 4.2 Ba màn đọc ảnh chụp | mới: `frontend/src/features/student/learning-snapshot/` (`learningSnapshotApi.ts`, `types.ts`, `useLearningSnapshot.ts`), `ai-practice/components/hub/FixMistakesCard.tsx` (ô "Sửa lỗi của bạn"), `frontend/scripts/learning-snapshot-mock.mjs`; sửa: `AiPracticeHubView.tsx`, `AiPracticePage.tsx`, `StudentDashboardPage.tsx`, `ProficiencyProfilePage.tsx`, `useDailyPlan.ts`, `DailyGoalPicker.tsx`, `useNotificationHub.ts` (làm mới khóa ảnh chụp khi có thông báo), các script `*.browser.mjs` |
  | 4.3 Bài lớp vào sổ theo chủ điểm | mới: `Features/LearningCompanion/ClassExercises/` (`ClassExerciseEvidence.cs`, `ClassExerciseTopics.cs`, `TagExerciseTopicsCommand.cs`), `Contracts/Services/IExerciseTopicTagger.cs`, `Domain/Entities/ExerciseQuestionTopic.cs`, `ExerciseQuestionTopicConfiguration.cs`, migration `20261212212131_AddExerciseQuestionTopics`, `Services/ExerciseTopicTaggingWorker.cs`, `Services/GeminiExerciseTopicTagger.cs`; sửa: `ReturnGradeCommandHandler.cs`, `LearningEvidence.cs`, `CompanionEvidencePolicy.cs` (nguồn `ClassExercise` thay `MentorGrade`), `AiFeature.cs`, `AiFeatureCatalog.cs`, `AiTextProviderRegistration.cs`, `WorkerHeartbeat.cs`, `ApplicationDbContext.cs`, `IApplicationDbContext.cs`, model snapshot, hai `DependencyInjection.cs`; test mới `ClassExerciseTopicTests.cs`; trang giám sát và báo cáo AI (`systemMonitoringApi.ts`, `WorkerAndAiHealth.tsx`, `aiReports.ts`, `aiFeatures.ts`) |
  | Chuỗi i18n đã duyệt | `en.json`, `vi.json`: tên việc nền gắn chủ điểm, dòng báo cáo AI `exercise-topic-tagging`, ô "Sửa lỗi của bạn" (2 chuỗi) |
  | Sửa tách câu hỏi từ file | `Services/ExerciseExtractionParts.cs` (chữ `C` đứng riêng không còn là số La Mã), `Services/NumberedExerciseSource.cs` (nhận tiêu đề "Grammar: Level A1"); test `ExerciseExtractionPartsTests.cs`, `CatalogExtractionPartsTests.cs`, `NumberedExerciseSourceTests.cs` |
  | Lộ trình hôm nay và kế hoạch ngày | `DailyPlanModels.cs` (`PracticedToday`, lượt trả thứ hai của `Done`), `DailyPlanQueries.cs`, `GetStudentAiContextQuery.cs` (`StudyMoments` chỉ đếm cuộc gọi `Completed`), `self-study/types.ts`, `StudentDashboardPage.tsx`, `home/DailyOceanQuestMap.tsx`, `hub/VoyageJourneyCard.tsx` (không đổi môn ở bước ôn); test `DailyPlanTests.cs`, `GetStudentAiContextQueryHandlerTests.cs`, `learning-hub.browser.mjs`. Thêm chiều 13/12: ô "Bước luyện tiếp theo" của `ProficiencyProfilePage.tsx` đi theo bước kế tiếp của kế hoạch (`NextStepAction`), mục 6c trong `proficiency.browser.mjs` |
  | Tăng tốc bắt đầu bộ tự học | `SelfStudy/Ai/SelfStudyAiData.cs`, `SelfStudyBankCache.cs`, `SelfStudy/Ai/SelfStudyAiTrigger.cs`, `Commands/StartSelfStudySessionCommand.cs`, `tools/Helix.CatalogAcceptance/NativeSelfStudyAiAcceptance.cs` |
  | Docs | `docs/development/learning-profile-mechanism-plan.md` (sửa), `docs/development/learning-profile-gd4-plan.md` (mới, kế hoạch và nhật ký GĐ4) |
| Test, tool, script đi kèm (mỗi file theo nhóm của code nó kiểm, xem diff để xếp) | `tests/Helix.UnitTests/`: `API/DeploymentConfigurationTests.cs`; `Features/AiPractice/` `FreeChatTests.cs`, `GenerateMistakeWorkoutCommandTests.cs`, `GetStudentAiContextPlacementLevelTests.cs`, `ListeningQuizTests.cs`, `PracticePromptSoundLineTests.cs`, `PronunciationSessionStatsTests.cs`, `SendAiPracticeTurnCommandHandlerTests.cs`, `StudentAiContextCacheTests.cs`, `StudentAiMemoryStoreTests.cs`; `Features/AiReports/AiReportOverviewTests.cs`; `Features/DictationPractice/GenerateAiPracticeQuestCommandHandlerTests.cs`; `Features/LearningCompanion/` `CompanionPolicyAndSkillsTests.cs`, `LearningEvidenceRecorderTests.cs`, `LearningStateReaderTests.cs`, `LearningStateRebuilderTests.cs`, `LearningStateWriterTests.cs`, `RecommendationPlannerTests.cs`, `SkillMasteryProjectorTests.cs`; `Features/SelfStudy/SelfStudyFixture.cs`; `Services/` `AiUsage/AiFeatureCatalogTests.cs`, `GeminiPersonalizationServiceTests.cs`, `GeminiPracticeSetGuardTests.cs`, `PracticePromptGoldenTests.cs`, `PracticePromptScenarios.cs`. Tool: `Helix.CatalogAcceptance/` `NativeAdaptivePlacementAcceptance.cs`, `NativeAdaptivePlacementV3Acceptance.cs`, `NativeSelfStudyAcceptance.cs`; `Helix.LearningAcceptance/Program.cs` (kịch bản bài lớp). Script `frontend/scripts/`: `home-long-labels.browser.mjs`, `learning-live.browser.mjs`, `proficiency-model.unit.test.mjs`, `proficiency.browser.mjs`, `self-study.browser.mjs` |

  Bảng được đối chiếu với diff bằng từ khóa (2026-12-13). Nhiều file thuộc hơn một nhóm (ví dụ `StudentDashboardPage.tsx`,
  `ProficiencyProfilePage.tsx`, `en.json`): khi chia commit phải xem `diff` từng file, tách bằng patch nếu cần, và kiểm mỗi commit build
  được khi đứng riêng. Bảng **không** thay cho việc đọc diff.
- **Không phải của phiên này:** `frontend/src/features/student/self-study/components/SelfStudyHome.tsx` (chưa theo dõi) là người dùng
  đang sửa song song bằng công cụ khác; `typecheck` và `test:student` còn lỗi/cảnh báo chỉ trong file này. Không sửa, không commit
  nếu người dùng chưa bảo. Người dùng hay sửa giao diện song song, nên file giao diện nào có thay đổi không khớp nhóm nào ở trên thì
  hỏi trước khi gộp vào commit.
- Các file bàn giao (`learning-profile-gd2-handoff.md`, `-gd3-handoff.md`, `-gd4-handoff.md`, `-slice-3.2-handoff.md` và file này)
  cố ý để ngoài git.
- Xuống dòng lẫn lộn: khoảng 53 file đã sửa là CRLF (phần lớn backend, và `en.json`), số còn lại LF (`vi.json` là LF). Giữ nguyên kiểu
  của từng file. Chạy git với `-c core.autocrlf=true -c core.fileMode=false` thì `status` và `diff` mới sạch.

## 2. Đọc trước khi làm (bắt buộc, theo thứ tự)

1. `AGENTS.md`, `CLAUDE.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`. Đụng giao diện thì đọc thêm
   `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`.
2. `docs/development/learning-profile-gd4-plan.md`: toàn bộ. Quan trọng nhất: mục 2 (các lát), "Rà soát cuối GĐ4", "Migration trên DB
   chung", "Sửa sau khi thử trên app", "Thời gian chờ của tự học", mục 3–5.
3. `docs/development/learning-profile-mechanism-plan.md`: mục 5 (bảng GĐ3, GĐ4), mục 6 (D1–D9), mục 7 (nghiệm thu).
4. `git -c core.autocrlf=true -c core.fileMode=false status` và `diff` của các nhóm ở mục 1.
5. Bộ đo lần đi về DB: `backend/tools/Helix.CatalogAcceptance/README.md`; tool nghiệm thu `backend/tools/Helix.LearningAcceptance`.

## 3. Tiến độ

**GĐ1, GĐ2: đã push. GĐ3 (3.1–3.3): đã commit, chưa push. 3.4 bỏ.**

**GĐ4 "Ảnh chụp và giao diện":**

| Lát | Trạng thái |
|---|---|
| 4.1 `GET /api/student/learning-snapshot` | Xong, chưa commit. 8 lần đi về DB (lần đầu trong ngày 9), so với 13 của bốn request cũ; đọc song song trên tối đa 3 kết nối |
| 4.2 Hub, Tổng quan, Hồ sơ đọc chung khóa `["learning-snapshot"]` | Xong, chưa commit. Hub có ô "Sửa lỗi của bạn" (chủ điểm cần ôn theo ưu tiên; có lỗi nói thì mở bài ôn, chỉ sai ở câu hỏi thì mở tự học theo chủ điểm) |
| 4.3 Bài lớp vào sổ | Xong, chưa commit. Việc nền gắn chủ điểm cho từng câu khi bài mới xuất bản (một lần gọi Gemini mỗi bài, bảng `exercise_question_topics`, băm nội dung để câu bị sửa thì gắn lại). Trả bài mới ghi sổ: chỉ câu máy chấm có nhãn; điểm tổng của mentor không vào sổ; bài cũ không gắn lại (người dùng chốt). Migration **đã chạy trên DB chung** 2026-12-13 (có bật RLS, thu quyền `anon`/`authenticated`/`service_role`) |
| 4.4 Xóa 3 cột cũ | Chờ mọi nhánh gộp vào main. Phần "ngừng đọc" đã làm (H10) |
| 4.5 Planner chọn bước giao tiếp | Chờ Đại đồng ý |

**Sửa ngày 13/12 sau khi người dùng thử app (đều chưa commit):**
- **Mentor thêm câu hỏi từ file bị lỗi 409 `EXERCISE_AI_INVALID_OUTPUT`:** file dài được chia phần tại tiêu đề mục, và quy tắc số La Mã
  coi dòng phương án `C. ...` là tiêu đề nên cắt đôi câu hỏi. Đã sửa ở `ExerciseExtractionParts`; luồng nhập tài liệu vào ngân hàng câu
  hỏi (placement, tự học) dùng chung hàm nên cũng hết lỗi. `NumberedExerciseSource` nhận "Grammar: Level A1", nên file có dòng đáp án
  được đọc chính xác không cần AI (`Placement.docx` của người dùng: 10/10 câu).
- **Bản đồ "Lộ trình hôm nay" đánh dấu Luyện nói AI xong khi chưa nói:** kế hoạch trả thêm `practicedToday` (chỉ hoạt động thật trong
  ngày, cùng câu SQL của kế hoạch). Bản đồ dựng lại theo kế hoạch ngày (người dùng duyệt): chặng chính là các bước kế hoạch, cùng thứ tự
  và số "x/y" như Hub; "Làm ngay" là bước đầu chưa xong; Săn từ vựng, Góc chơi, Cho cá ăn (và Nói/Nghe khi mục tiêu không có) ở dưới
  nhãn "Luyện thêm", không tính tiến độ. Bước ôn ghi "Ôn lỗi sai · {chủ điểm}". Không có kế hoạch thì giữ 6 chặng cũ.
- **Làm bước sau trước:** mỗi bước tính xong bằng hoạt động của chính nó, theo bất kỳ thứ tự nào.
- **Đổi môn trên Hub không được tính:** `DailyPlanner.Done` có lượt thứ hai, bước Luyện/Khởi động còn mở được trả bằng bộ tự học của kỹ
  năng khác; bước ôn chỉ trả bằng ôn đúng chủ điểm, nên Hub bỏ nút đổi môn ở bước ôn.
- **Chuỗi ngày học tính cả cuộc gọi mở rồi tắt:** nay chỉ cuộc gọi `Completed`, theo ngày `CompletedAt`.
- **Thời gian chờ của tự học (người dùng chọn cách 1 và 2):**
  - Đo trước khi sửa, API dev nối DB chung, khoảng 100 ms mỗi lần đi về DB: bắt đầu ~2,0 s (p90 4,4 s), kiểm tra một câu ~0,5 s,
    sang câu tức thì, câu cuối ~1,4 s, xem kết quả tức thì. Giao diện chỉ thêm 10–70 ms mỗi bước.
  - Cách 1: câu đọc nháp AI không chở nội dung. `ServableDraftsAsync` đọc danh sách mới mỗi lần nhưng chỉ lấy id, mức, chủ điểm, vân
    tay cổng duyệt và dấu "đã lưu lúc" của câu và phương án. Vân tay nội dung từng nháp được nhớ trong `SelfStudyBankCache.DraftContent`
    (`SelfStudyDraftContent`, khóa `SelfStudyDraftMark`); nội dung chỉ đọc lại khi nháp mới hoặc dấu đổi. Trên DB chung: 120–145 ms,
    19 kB, so với 540–590 ms, ~296 kB trước đó.
  - Cách 2: `CellStateAsync` (bước quyết định AI khi bộ thiếu câu mới) đọc 1 câu lệnh thay vì 4, neo trên dòng `users` của học sinh.
  - Ước tính bắt đầu thường còn ~1,5 s trên máy dev. Chưa đo bản Azure.

**Kiểm tra đã chạy (trạng thái cuối, 2026-12-13):**
- Backend `dotnet test tests/Helix.UnitTests -c Rehearsal`: **6281/6281**.
- `Helix.CatalogAcceptance --native` đầy đủ trên PostgreSQL 17 tạm: **26 PASS**. `--self-study-ai` có thêm 3 kiểm tra (đọc lại không đổi
  gì: 1 câu lệnh, không đọc nội dung; đổi một phương án: dừng phục vụ, đổi lại: phục vụ lại; quyết định AI: 1 câu lệnh, khớp từng giá
  trị với SQL). Đã phá thử từng phần, test báo đỏ đúng chỗ.
- Frontend: `test:learning-hub` 22/22 (có 5 kịch bản bản đồ mới), `lint`, `test:i18n` 46/46, `test:self-study` 15, `test:routes`,
  `vite build`, `test:student` 0 lỗi. `typecheck` chỉ lỗi trong `SelfStudyHome.tsx` của người dùng.
- Chạy ở lượt rà soát GĐ4 (trước các sửa ngày 13/12, chưa chạy lại): `Helix.LearningAcceptance --verify` (gồm kịch bản bài lớp),
  `test:learning:live`, `test:proficiency`.
- Đỏ từ trước, không liên quan: `test:quality` (icon `Sparkles` trong `exercises/AiExplanationBulkBar.tsx` và
  `QuestionAiExplanationPanel.tsx`).
- Ảnh chụp bản đồ mới đã xem ở light, paper, dusk và mobile; ảnh lagoon đã chụp nhưng chưa mở xem.

**Chưa kiểm:** chưa thử trên app thật với các sửa ngày 13/12 (người dùng phải khởi động lại API); chưa thấy việc nền gắn chủ điểm chạy
với bài thật (chưa có bài nào xuất bản sau khi chạy migration).

**Hợp nhất chuỗi ngày học (tối 13/12, commit `ccd36208`, đã push, chưa PR).** Người dùng nhận phần chuỗi của hồ cá và duyệt đề xuất: cả app chỉ còn một "Chuỗi
ngày học".
- Trước đó có hai số cùng nhãn "Chuỗi N ngày": Tổng quan/Hub/tự học đếm ngày học thật, còn hồ cá đếm ngày mở web (`PondLoginReward`
  gọi check-in khi vào web). Nhãn "Cho cá ăn: N ngày" ở thẻ hồ cá trên Tổng quan thật ra là chuỗi đăng nhập. Chuỗi ngày học còn bị cắt
  ở khoảng 32 ngày vì chỉ đọc 31 ngày.
- `StudyStreakReader` (mới): đọc ngày học 31 ngày; nếu chuỗi chạm đầu cửa sổ thì đọc lại xa hơn (×4 mỗi lần, tối đa 1098 ngày). AI
  context, snapshot và hồ cá cùng dùng. `ActivityDayCalculator.StreakStart` mới.
- Hồ cá trả thưởng theo ngày học: mỗi ngày học (giờ VN) một dòng `dolphin_login_days` với chuỗi ngày đó đạt được; xu theo ngày trong
  tuần 7 ngày, rương ngày 7 và mốc 3/7/14/30 giữ nguyên. Ngày học trang chưa kịp thấy được ghi bù tối đa 7 ngày, không bao giờ trước
  dòng đã ghi gần nhất. Bỏ đường lùi về `LastCheckInDate` cũ. `PondCatalog.CheckIn` thay bằng `StudyDayCoins`.
- Check-in: đường nhanh không khóa (đọc ngày học, các dòng 7 ngày gần và chưa trả, số dư) khi không có gì để ghi; chỉ khóa hồ cá khi có
  ngày cần ghi hoặc xu cần trả. Trả thêm `StudiedToday`. Trang hỏi mỗi phút và sau khi đổi trang (cách nhau ít nhất 15 s) cho tới khi
  hôm nay là ngày học thì dừng.
- `DolphinDto.CheckInStreak` giữ tên nhưng nay là chuỗi ngày học (`PondStateReader.ReadAsync` thêm 1 lần đi về DB); `CheckedInToday` là
  "hôm nay đã học". Tuần 7 ô đặt "hôm nay" theo việc đã học hôm nay chưa.
- Tổng quan: trạm "Cho cá ăn" luôn ghi `pondDefaultHint`; thẻ hồ cá bỏ "Cho cá ăn: N ngày".
- Chữ (người dùng duyệt cả 8): `earn.checkin`, `earn.checkinBodyShort`, `earn.streakTitle`, `earn.streakStart`, `collection.streak`,
  `sources.checkin`, `dailyQuest.pondDefaultHint` chuyển từ "đăng nhập/điểm danh/giữ chuỗi" sang ngày học; xóa `pondStreakShort`,
  `pondStreakHint`. Các key không còn dùng `earn.checkinBody`, `earn.streakNote`, `loginReward` vẫn nói "đăng nhập", chưa đụng.
- Bài test hồ cá viết lại theo luật mới (không học thì không thưởng, không khóa; ghi bù; giới hạn ghi bù). Test claim nay chỉ cấm đọc
  điểm và điểm danh, vì bài nộp tính là ngày học.
- `Helix.PondAcceptance` đã sửa (tạo ngày học cho học sinh trước check-in, thêm kiểm "vào web không học thì 0 xu", cho học sinh của bài
  test trình duyệt live một ngày học) và **đã chạy** (người dùng duyệt tối 13/12): **156/156** kiểm API/DB qua với cài đặt gốc,
  schema tạm `helix_pond_verify_*` luôn được xóa, schema chung và lịch sử migration không đổi (kiểm read-only sau cùng: 0 schema sót).
  - Tool hỏng từ trước, đã sửa: (1) `CREATE INDEX CONCURRENTLY` (từ b03e1f72) không chạy được trong transaction dựng schema tạm, nay bỏ
    chữ `CONCURRENTLY` trên schema rỗng; (2) dải migration theo ngày kéo theo migration nhánh khác (`is_extended` đã có trong model),
    nay chỉ sinh đúng 7 migration hồ cá/từ vựng theo id.
  - **Bắt được lỗi thật của thay đổi này:** `StudyStreakReader.DaysAsync(…, DateOnly)` truyền `DateTimeOffset` +07:00 cho Npgsql, nên mọi
    lần đọc trạng thái hồ cá của học sinh đã có cá trả 500. Đã sửa (`ToUniversalTime()` ở `EndOfDay`, `DaysAsync`, `CompleteAsync`) và
    thêm `StudyStreakReaderTests.EndOfDay_IsTheLastSecondOfTheVietnamDay_InUtc`.
  - Hai lần chạy đỏ vì pool 2 kết nối của tool chờ quá 15 s (6 claim / 5 lệnh cho ăn đồng thời) lúc DB chung chậm; chạy lại với
    thời gian chờ 45 s thì 5 lệnh cho ăn xong trong 3,8 s, 6 claim ~8,6 s, nên là nghẽn tạm của DB chung, không phải kẹt khóa. Tool giữ
    nguyên 2 kết nối/15 s.
  - Trình duyệt (Vite tạm :5178 → fixture :5258): `pond-change` 5/5, `pond-live` 6/6 (đóng fixture). `pond-rewards` qua toàn bộ phần
    thưởng ngày học (thưởng 15 xu khi chưa nuôi, tải lại không cộng trùng, nhận nuôi chuyển xu đúng một lần, tab Kiếm xu có chữ mới); đã
    sửa script cập nhật token sau khi đăng xuất/đăng nhập lại (logout tăng `SecurityVersion` từ 17/11). Đoạn cuối của nó vẫn đỏ có sẵn:
    chờ `.corner-phin` trên dashboard, đã thay bằng GlobalPhinDock ở 902830ce (08/12). `pond-feeding-live` không nằm trong thứ tự README
    (cần cá chưa cho ăn, chạy sau `pond-change` thì cá đã nặng 5444 g), chưa chạy riêng.
- Chỗ hở chuyển tiếp: web `main` trên Azure vẫn ghi dòng theo luật đăng nhập vào `dolphin_login_days` của DB chung cho tới khi merge;
  khóa bảng chặn trả hai lần.
- Kiểm tra đã chạy: backend **6286/6286** (sau bản sửa UTC); `Helix.PondAcceptance` chạy qua như trên; `tsc` chỉ lỗi trong `SelfStudyHome.tsx` của người dùng;
  eslint các file đã sửa sạch; `test:i18n` 46/46; script trình duyệt qua: `pond-earn` (ảnh tab Kiếm xu có chữ mới, tuần 7/7),
  `pond-ranking-page`, `learning-hub`, `proficiency`, `vocab-game`. Đỏ **có sẵn ở HEAD** (đã chạy lại trên worktree HEAD, đỏ cùng
  chỗ): `pond-interactions`, `pond-instant-actions`, `pond-layout`, `pond-shop`, `pond-wardrobe`, `pond-upgrade`, `home-long-labels`,
  `voyage-progress`, `exercise-ai-import`; `test:pond` đỏ 1 vì `pondMotion.ts` không còn trong repo. Prettier báo 3 file đã lệch định
  dạng từ trước (không phải dòng mới).
- Đã commit `ccd36208 feat(streak)` (37 file: backend, test, tool, frontend, chữ, script), không gồm `SelfStudyHome.tsx` và các file
  handoff. Đã push lên nhánh, chưa PR.

## 4. Việc đang chờ người dùng quyết

1. **Commit phần chưa commit thế nào, có push không.** Đề xuất chia theo các nhóm ở mục 1, theo thứ tự: H8/H10 → 4.1 → 4.2 → 4.3 (cả
   migration) → chuỗi i18n và ô "Sửa lỗi của bạn" → sửa tách câu hỏi → lộ trình và kế hoạch ngày → tăng tốc tự học → docs. Mỗi commit
   phải build được khi đứng riêng (kiểm bằng worktree tạm hoặc build sau từng commit), không ghi tên Claude. Trước khi commit:
   `test:i18n`, và hỏi về thay đổi không khớp nhóm nào (có thể là của người dùng).
2. **PR và merge vào main.** Web thật vẫn có lỗi trắng trang React #130; bản sửa chỉ nằm trên nhánh này.
3. **Lựa chọn đầu của bài ôn lỗi sai nhớ trong RAM của API (3.2):** khởi động lại API thì mất, nhiều bản API thì hỏng. Giữ vậy hay lưu
   DB (migration)? Nên quyết trước khi merge.
4. **Câu cuối của bộ tự học (~1,4 s, 13 lần đi về):** có thể cập nhật trạng thái kỹ năng sau khi đã trả kết quả. Đổi thứ tự ghi dữ liệu
   nên mới chỉ ghi nhận, chưa đề xuất làm.
5. Cảnh báo nhãn rơi vào "khác" trên màn soạn câu hỏi (cần chuỗi i18n mới). Chưa quyết từ GĐ2.
6. Báo NeikEl04 về 4.3 (gắn chủ điểm và ghi sổ khi trả bài) và sửa tách câu hỏi; hỏi Đại về 4.5 và việc một cuộc gọi chỉ một lượt nói
   đã là `Completed` (đủ tính xong bước nói). Đây là việc người dùng làm, nhắc lại khi phù hợp.

## 5. Việc tiếp theo

- Chờ quyết định ở mục 4. Nếu người dùng bảo commit: làm theo việc 1, rồi báo lại danh sách commit và kết quả build từng commit.
- Nhắc người dùng khởi động lại API dev để dùng bản mới, rồi tải lại `Placement.docx` (hoặc thử lại bản nháp bài 439) và thử lộ trình,
  tự học trên app.
- 4.4 sau khi mọi nhánh gộp vào main: xóa cột bằng migration theo quy trình `RetainedMigrationHistory`, chạy thử trên bản khôi phục
  trước, xin duyệt trước khi chạy trên DB chung.
- 4.5 sau khi Đại đồng ý.

**Chỗ hở đã biết, chưa sửa:**
- Nhiều bản API cùng bật việc nền gắn chủ điểm có thể cùng gắn một bài: một bản lỗi khóa duy nhất, tốn thêm một lần gọi Gemini, không sai
  dữ liệu.
- Câu đọc hiểu đôi khi được Gemini trả `none`: câu đó không tính, không bị gán sai.
- Lần bắt đầu đầu tiên sau khi bật API vẫn đọc nội dung mọi nháp AI một lần (khoảng 0,5 s trên DB chung).
- `DraftContent` dựa vào việc màn sửa câu của coordinator luôn lưu `UpdatedAt` mới và thay phương án mới (đã kiểm: chỉ
  `SaveCatalogQuestionHandler` sửa nội dung câu nháp, không có SQL thô nào). Ai thêm đường sửa nội dung câu khác phải giữ điều này.
- web main gặp kế hoạch có bước ôn sẽ hiện chữ thô `reasons.RecurringMistake`; hai lần nộp đúng cùng một bộ ôn cùng lúc có thể khiến lần
  sau lỗi 500 (hiếm); tool `backend/tools/Helix.SelfStudyAiGate` còn prompt riêng chưa theo v6;
  `WorkerHeartbeatTests.AiFeedbackWorker_ReportsEachSubmission_WhileItsQueueIsStillFull` thỉnh thoảng quá thời gian khi chạy cả bộ.

## 6. Quy tắc làm việc

**Commit và phân quyền**
- Làm xong thì chạy kiểm tra, **không commit** cho tới khi người dùng bảo. Commit không ghi tên Claude (không `Co-Authored-By`, không
  dòng "Generated with"). Không push nếu chưa được bảo. Làm thẳng trên nhánh, không dùng worktree.
- Buổi nói, roleplay, Fix it, quiz nghe và prompt rút lỗi là phần của Đại: báo phát hiện và đề xuất, hỏi người dùng trước khi sửa. Trò
  chơi là của bạn phụ trách trò chơi. Placement, tự học, bài ôn lỗi sai, planner, sổ và ảnh chụp là của người dùng.
- `home/DailyOceanQuestMap.tsx` là file người dùng thiết kế: lần sửa vừa rồi đã được duyệt, lần sau hỏi trước.
- Không thêm chuỗi i18n mới khi chưa được duyệt từng chuỗi. Giữ thiết kế đã duyệt, 4 theme (light, paper, dusk, lagoon), font Inter,
  token màu; không dùng icon `Sparkles`, `Wand2`, `WandSparkles`.

**Dữ liệu và bảo mật**
- DB Supabase dùng chung cả nhóm và web thật, session pooler chỉ 15 kết nối. Mọi SQL ghi dữ liệu, đổi schema, grant hay RLS phải được
  người dùng đồng ý cho từng lần, theo quy trình: sao lưu, chạy thử trên bản khôi phục ở cụm tạm, chạy thật trong một giao dịch có kiểm
  tra trước và sau. Đọc DB chỉ bằng phiên `READ ONLY`, chỉ lấy tên và số đếm, không đọc nội dung câu hay câu học sinh nói. Schema chỉ đổi
  qua EF Core migration. Unit test không dùng DB thật.
- Không in giá trị bí mật. Script đọc `ConnectionStrings__DefaultConnection` (và `Gemini__ApiKey` nếu cần) từ `backend/.env` mà không in
  ra. Không commit `.env`. Bản sao lưu DB chung ở `C:\Users\ASUS\helix-db-backups\` chứa dữ liệu thật: bản khôi phục để thử phải xóa
  ngay sau khi dùng.
- Hỏi trước khi gửi dữ liệu dự án hay học sinh ra dịch vụ ngoài. Thử Gemini riêng thì dùng dữ liệu giả.

**Kiểm tra trên máy**
- Người dùng chạy API (cổng 5250) và Vite (5173): không tắt, không tự khởi động lại. Đổi backend xong thì nhờ người dùng chạy lại API.
- Build và test với `-c Rehearsal`, ví dụ từ `backend/`: `dotnet test tests/Helix.UnitTests -c Rehearsal` (mốc hiện tại 6281 test qua).
  Test đỏ thì chỉ chạy lại test đỏ trong lúc sửa. Viết test trước, thấy đỏ rồi mới viết code; phá thử để chắc test bắt được lỗi.
- Cụm PostgreSQL 17 tạm cho bộ đo: `127.0.0.1:55439`, user `catalog_test`, dữ liệu ở `%TEMP%\helix-catalog-v2-native\data`. Bật bằng
  PowerShell `Start-Process pg_ctl ... start` (không `-Wait`), tắt bằng `pg_ctl -m fast -w stop`. Chạy
  `dotnet run --project backend/tools/Helix.CatalogAcceptance -c Rehearsal -- --native` (hơn 10 phút, chạy nền); chạy riêng phần tự học AI
  bằng `-- --self-study-ai`. Xong thì tắt cụm.
- `Helix.LearningAcceptance --verify` chạy trên cụm tạm qua file env riêng truyền bằng `HELIX_ACCEPTANCE_ENV`; không trỏ vào DB chung.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test:i18n` trước mỗi commit; `npm run test:learning-hub` khi đụng Hub hoặc
  Tổng quan; `test:self-study` khi đụng tự học. Prettier: chỉ sửa dòng mình viết (vài file của người dùng đang lệch prettier). Người
  dùng sửa giao diện song song: luôn đọc lại file ngay trước khi sửa.

## 7. Báo lại người dùng sau khi đọc

Ngắn gọn, tiếng Việt:
1. Trạng thái nhánh: số commit chưa push, số file chưa commit theo nhóm, migration đã chạy trên DB chung.
2. GĐ4 đã làm gì cho học sinh và mentor, kèm số đo (ảnh chụp 8 lần đi về; tự học bắt đầu ~1,5 s ước tính).
3. Những gì chưa kiểm (app thật, `LearningAcceptance` sau sửa 13/12, ảnh lagoon).
4. Hỏi việc 1 ở mục 4 (commit thế nào, có push không), rồi các việc còn lại theo thứ tự.
