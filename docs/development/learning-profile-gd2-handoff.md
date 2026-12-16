# Bàn giao: Cơ chế Hồ sơ năng lực, sau GĐ1, chuẩn bị GĐ2

Bạn tiếp tục công việc trên dự án HELIX (nền tảng học tiếng Anh, .NET 10 + React 19). Người dùng nói tiếng Việt: trả lời bằng tiếng Việt,
giữ nguyên tên code bằng tiếng Anh. **Chưa viết code ngay.** Đọc dự án theo mục 2, báo lại những gì bạn hiểu và đề xuất cho lát 2.1, rồi
chờ người dùng đồng ý.

## 1. Nơi làm việc

- Repo: `c:\Users\ASUS\OneDrive\Máy tính\Workspace\CapstoneProject\helix` (checkout chính, **không** dùng worktree trong `.claude/worktrees`).
- Nhánh `feature/de180869/personalised-learning`, HEAD `54d3cc62`. Ba commit dưới đây đi trước `origin`, **chưa push**:
  - `f2db8d8c` fix(ai): tắt thinking theo cách từng model Gemini chấp nhận (`GeminiThinking.Off`);
  - `1b23b160` feat(learning): GĐ1, lát 1.1 đến 1.6, cùng phần làm nhanh bộ ôn lỗi sai;
  - `54d3cc62` docs: tài liệu kế hoạch `docs/development/learning-profile-mechanism-plan.md`.
- Thư mục làm việc còn các thay đổi giao diện **của người dùng**, chưa commit. Không sửa, không commit, không revert những file này:
  `frontend/scripts/learning-hub.browser.mjs` (một phần), `AiPracticeHubView.tsx`, `hub/LiveMediaDiscoveryDeck.tsx`,
  `hub/QuickSelfStudyStrip.tsx`, `hub/VoyageJourneyCard.tsx`, `AiPracticePage.tsx`, `home/DailyOceanQuestMap.tsx`,
  `home/EnrolledClassesShowcase.tsx`, `home/HomeTiles.tsx`, `pages/StudentDashboardPage.tsx`, `self-study/components/StartingSet.tsx`,
  `self-study/hooks/useStartSelfStudy.ts`, `shared/i18n/locales/en.json`, `vi.json`.
  Người dùng sửa giao diện song song bằng một công cụ khác: luôn đọc lại file ngay trước khi sửa.
- Cũng chưa commit, là phần kiểm chứng GĐ1 làm sau ba commit: `backend/tools/Helix.LearningAcceptance/Program.cs` và `README.md`
  (thêm hai học sinh `review`, `listen`), cùng mục "Kiểm chứng GĐ1" và trạng thái nghiệm thu trong tài liệu kế hoạch. Hỏi người dùng
  trước khi commit chúng. File bàn giao này (`docs/development/learning-profile-gd2-handoff.md`) cũng chưa được track.

## 2. Đọc trước khi làm (bắt buộc, theo thứ tự)

1. `AGENTS.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`. Nếu đụng giao diện thì đọc thêm
   `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`.
2. Toàn bộ `docs/development/learning-profile-mechanism-plan.md`, kỹ nhất các mục 2 (chỗ hở H1–H14), 3.2–3.6, 5 (lộ trình), 6 (quyết định
   D1–D9 đã chốt) và 6.1 (danh sách chủ điểm), 7 (nghiệm thu). Đọc lướt `learning-companion-plan.md` (thiết kế sổ gốc) và `self-study-plan.md`.
3. `git log --oneline -8` và `git show --stat` của ba commit ở mục 1, rồi đọc diff của `1b23b160` để hiểu GĐ1.
4. Code (đường dẫn dưới `backend/src/Helix.Application/Features/` trừ khi ghi khác):
   - Sổ và trạng thái kỹ năng: `LearningCompanion/LearningActivity.cs`, `LearningEvidenceRecorder.cs`, `LearningEvidence.cs`
     (`EvidenceSources`, `EvidenceFinality`), `CompanionEvidencePolicy.cs`, `SkillMasteryProjector.cs`, `LearningStateWriter.cs`,
     `LearningStateReader.cs`, `CompanionSkills.cs`, `ActivityDayCalculator.cs`; entity `Helix.Domain/Entities/StudentLearningEvidence.cs`
     (`DetailTag`).
   - Lỗi sai và bộ nhớ: `AiPractice/DTOs/AiPracticeDtos.cs` (`AiRecordedMistakeItem`, `LearningMemoryPayload`),
     `AiPractice/Common/StudentAiMemoryStore.cs`, `AiPractice/Common/MistakeMastery.cs`,
     `AiPractice/Command/CompleteAiPracticeSessionCommand.cs` (`RecordMistakes`, ghép theo `GrammarRuleTag`),
     `AiPractice/Command/SendAiPracticeTurnCommand.cs` (`TrackWeakness`), `GenerateMistakeWorkoutCommand.cs`,
     `SubmitWorkoutResultsCommand.cs`, `SubmitFixItAttemptCommand.cs`, `AiPractice/Common/MinimalPairBank.cs`.
   - Nhãn ngân hàng và planner: `Helix.Domain/Entities/SelfStudyItem.cs` (`DetailLabelKey`), `SelfStudy/SelfStudyHistory.cs`
     (`WeakDetails`), `SelfStudy/Commands/StartSelfStudySessionCommand.cs`,
     `LearningCompanion/Recommendations/RecommendationPlanner.cs`, `RecommendationInputReader.cs`, `RecommendationModels.cs`,
     `LearningCompanion/DailyPlan/`, `AdaptivePlacement/PlacementEvidenceMapper.cs`.
   - Prompt: `AiPractice/Common/PracticePrompts.cs`; `Helix.Infrastructure/Services/GeminiPersonalizationService.cs`.
   - Test tương ứng trong `backend/tests/Helix.UnitTests/Features/LearningCompanion/` và `Features/AiPractice/`.
5. Sau khi đọc, báo lại người dùng:
   - tóm tắt ngắn GĐ1 đã làm gì;
   - lát 2.1 cần làm gì và bạn định làm thế nào;
   - những điểm còn mơ hồ cần người dùng quyết.

## 3. Tiến độ

**GĐ1 "Vá luồng cập nhật": xong, đã commit.** Không đổi giao diện, không migration.

| Lát | Đã làm |
|---|---|
| 1.1 | Server chấm bộ ôn lỗi sai. Bộ câu trả kèm `workoutToken` (khóa đáp án mã hóa, `IWorkoutAnswerKeyProtector`, sống 6 giờ). Trình duyệt chỉ gửi `{ questionId, optionId }`. Câu bỏ trống tính sai. Một bộ chỉ đổi lỗi một lần (`SubmittedWorkoutIds`, nhớ 20 bộ) |
| 1.2 | Cửa ghi chung `LearningActivity.RecordAsync`: thêm dòng sổ vào cùng lần lưu với hoạt động, rồi `RefreshAsync`. Ôn lỗi sai ghi một dòng mỗi kỹ năng (nguồn `Workout`); quiz nghe ghi một dòng Nghe (đúng lần đầu / tổng câu). Dưới 3 câu (`MinScoredAnswers`) thì chỉ là `Engagement` |
| 1.3 | Fix it luyện âm ghi một dòng Phát âm (`DetailTag` `sound./θ/`); Fix it câu ghi `Engagement`. Buổi nói hợp lệ ghi thêm Ngữ pháp (0,3) và Phát âm (0,6). Đại đã đồng ý |
| 1.4 | `SkillMasteryProjector.Current` chỉ giữ dòng mới nhất của mỗi bộ (`Source`, `SourceRef`, `Skill`) |
| 1.5 | Ngày học tính thêm ôn lỗi sai, Fix it, bài đố từ vựng đã xong, lật thẻ từ 60 giây trở lên. Gom trong `GetStudentAiContextQueryHandler.StudyMoments` (một câu SQL) |
| 1.6 | Bỏ nguồn `SkillDrill` và `SpeakingMistake` khỏi chính sách; dòng đã ghi trước đó vẫn tính |

**Làm nhanh bộ ôn lỗi sai** (trước đó 4,5–5,8 s, trong đó Gemini 3,3–3,8 s):
- có trạng thái kỹ năng thì lấy mức từ dòng bộ nhớ, không đọc toàn bộ ngữ cảnh AI;
- prompt ngắn hơn, bỏ `grammarRuleTag` khỏi schema;
- đo trực tiếp với dữ liệu giả: đầu ra giảm 27%, Gemini nhanh hơn khoảng 0,8 s.

**Kiểm tra đã chạy:**
- backend 6040/6040 test qua (`-c Rehearsal`);
- frontend: `typecheck` và `test:i18n` (46/46) qua;
- `Helix.LearningAcceptance --verify` (PostgreSQL 16 tạm, không đụng DB chung) có thêm học sinh `review` và `listen`, qua toàn bộ:
  khóa thiếu, bị sửa hoặc của học sinh khác bị từ chối; gửi lại cùng bộ không đổi gì; quiz nghe cho kỹ năng Nghe có điểm;
- trên bản đã commit: `test:learning-hub` qua; `test:proficiency` và `test:learning:live` hỏng do kịch bản viết trước đợt đổi giao diện
  ngày 2026-12-08, không do GĐ1 (chi tiết ở mục "Kiểm chứng GĐ1" của tài liệu kế hoạch).

**Chưa làm:**
- chưa sửa hai kịch bản giao diện hỏng nói trên;
- chưa thử trong app (người dùng cần khởi động lại API vì có thay đổi DI);
- chưa báo Đại về dòng sổ của quiz nghe, Fix it, điểm con buổi nói, và việc kỹ năng yếu nhất giờ có thể là Phát âm hoặc Nghe.

## 4. Việc tiếp theo: GĐ2 "Chủ điểm chung" (không migration)

| Lát | Việc | Người làm |
|---|---|---|
| 2.1 | `LearningTopics` trong code (giống `EvidenceSources`): mã ổn định, tên vi/en theo mục 6.1; `LearningTopics.Of(skill, rawLabel)` trả mã hoặc `*.other`. Bảng ánh xạ **tường minh** nhãn → mã cho 461 nhãn ngân hàng (`DetailLabelKey`) và các `GrammarRuleTag` Gemini cũ, có test phủ mọi nhãn đang có. Người dùng duyệt bảng ánh xạ trước khi chốt | Người dùng |
| 2.2 | Prompt rút lỗi sau buổi nói chọn mã chủ điểm trong danh sách | Đại: chỉ đề xuất, không tự sửa |
| 2.3 | Lỗi đã ghi có thêm `TopicCode`, `OccurrenceCount`, `FirstSeenAt`, `LastSeenAt`, tối đa 3 câu ví dụ. Gặp lại lỗi đã thuộc thì mở lại. `ActiveWeaknesses` tính từ lỗi chưa thuộc thay vì lưu riêng | Đại và người dùng: hỏi trước khi sửa code của Đại |
| 2.4 | `WeakTopicReader` gom tự học, placement, lỗi nói, bài ôn theo chủ điểm, công thức ưu tiên ở mục 3.6 (nửa đời 21 ngày); dòng sổ `Workout` có `DetailTag` là mã chủ điểm | Người dùng |

**Lưu ý cho lát 2.1:**
- Tìm danh sách nhãn trong repo trước: seed ngân hàng placement v3 và tự học mà `Helix.LearningAcceptance` dùng.
- Nếu cần đọc DB chung để lấy đủ 461 nhãn: hỏi người dùng trước; chỉ dùng phiên `READ ONLY`, chỉ lấy nhãn và số đếm, không đọc nội dung câu
  hay câu học sinh nói.
- Trình bảng ánh xạ dưới dạng dễ duyệt (nhãn, số câu, mã đề xuất, những nhãn rơi vào "khác").
- Nhãn mới chưa có trong bảng thì vào "khác". Một chủ điểm có thể nhận nhãn từ kỹ năng khác (ví dụ "Word forms" trong Ngữ pháp vào
  `vocab.word-forms`); dòng sổ vẫn ghi kỹ năng thật của câu.

**Sau GĐ2** (đã có trong tài liệu, chưa làm):
- GĐ3: planner v2 gợi ý `Review` / `RecurringMistake`; phiên ôn chạy trên hạ tầng tự học; D3 câu AI chưa duyệt không tính mức luyện.
- GĐ4: endpoint ảnh chụp học tập, Hub/Hồ sơ/Tổng quan đọc ảnh chụp, điểm mentor ghi sổ (D1), dọn cột cũ (D8).

**Chỗ hở đã biết, chưa sửa:**
- `acceptedAnswers` vẫn gửi xuống trình duyệt để hiện đúng/sai ngay; sẽ bịt ở lát 3.2.
- Hai lần nộp đúng cùng một bộ ôn cùng lúc có thể khiến lần sau lỗi 500 (hiếm; màn ôn chỉ gửi một lần).
- `RefreshAsync` thêm 4–5 lần đi về DB vào các endpoint nộp bài; đo ở lát 4.1.
- Bắt đầu phiên tự học trung bình 2,5 s, chậm nhất 6,7 s, do DB chứ không do AI.
- Soạn trước bộ ôn lỗi sai để học sinh gần như không phải chờ: chưa làm, người dùng chưa quyết (tốn thêm lượt gọi AI).

## 5. Quy tắc làm việc

**Commit và phân quyền**
- Làm xong thì chạy kiểm tra, **không commit** cho tới khi người dùng bảo. Commit không ghi tên Claude (không `Co-Authored-By`,
  không dòng "Generated with"). Không push nếu chưa được bảo.
- Buổi nói, roleplay, Fix it, quiz nghe và prompt rút lỗi là phần của Đại: báo phát hiện và đề xuất, hỏi người dùng trước khi sửa.
  Placement và tự học là của người dùng.

**Dữ liệu và bảo mật**
- DB Supabase dùng chung cả nhóm, session pooler chỉ 15 kết nối. Mọi SQL ghi dữ liệu, đổi schema, grant hay RLS đều phải được người dùng
  đồng ý cho từng lần. Schema chỉ đổi qua EF Core migration (GĐ2 không cần migration). Unit test không dùng DB thật.
- Không in giá trị bí mật. Script đọc `Gemini__ApiKey` và `ConnectionStrings__DefaultConnection` từ `backend/.env` mà không in ra.
  Không commit `.env`.
- Hỏi trước khi gửi dữ liệu dự án hay học sinh ra dịch vụ ngoài. Thử Gemini thì dùng dữ liệu giả.

**Kiểm tra trên máy**
- Người dùng đang chạy `dotnet watch` (API cổng 5250) và Vite (5173): không tắt. Build và test với `-c Rehearsal`, ví dụ từ `backend/`:
  `dotnet test tests/Helix.UnitTests -c Rehearsal` (mốc hiện tại 6040 test qua).
- Frontend: `npm run typecheck`, eslint các file đã sửa, `npm run test:i18n` trước mỗi commit, `npm run test:learning-hub` khi đụng Hub.

**Giao diện**
- Giữ thiết kế đã duyệt: token và primitive dùng chung, chữ tiếng Anh qua i18n en/vi, đủ 4 theme.
- Không dùng icon `Sparkles`, `Wand2`, `WandSparkles`. Không đổi font, token, dependency hay UI dùng chung nếu chưa được yêu cầu.

**Code và báo cáo**
- Test xUnit + Moq, tên `Method_Scenario_ExpectedResult`, theo mẫu test lân cận.
- Xong mỗi lát thì cập nhật dòng tương ứng ở mục 5 của tài liệu kế hoạch, kèm ngày.
- Báo trung thực: đã chạy kiểm tra gì, kết quả ra sao, chưa kiểm được gì.

## 6. Bước đầu tiên

Đọc theo mục 2, rồi gửi người dùng:
- tóm tắt những gì bạn hiểu;
- đề xuất cách làm lát 2.1: cấu trúc `LearningTopics`, nguồn lấy danh sách nhãn, dạng bảng ánh xạ để duyệt, test;
- các câu hỏi cần người dùng quyết.

Chờ người dùng nói "Bắt đầu lát 2.1" rồi mới sửa code.
