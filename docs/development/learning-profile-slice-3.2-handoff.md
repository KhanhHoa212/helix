# Bàn giao: Cơ chế Hồ sơ năng lực, sau lát 3.1, chuẩn bị lát 3.2

Bạn tiếp tục công việc trên dự án HELIX (nền tảng học tiếng Anh, .NET 10 + React 19). Người dùng nói tiếng Việt: trả lời bằng tiếng Việt,
giữ nguyên tên code bằng tiếng Anh. **Chưa viết code ngay.** Đọc dự án theo mục 2, báo lại những gì bạn hiểu, hỏi các việc đang chờ
quyết ở mục 4 (việc 1 trước), đề xuất cách làm lát 3.2, rồi chờ người dùng đồng ý.

## 1. Nơi làm việc

- Repo: `c:\Users\ASUS\OneDrive\Máy tính\Workspace\CapstoneProject\helix` (checkout chính, **không** dùng worktree trong `.claude/worktrees`).
- Nhánh `feature/de180869/personalised-learning`, HEAD `35d1d93b`, **đã push** ngày 2026-12-12. Chưa có PR, chưa merge vào main (web
  thật vẫn chạy main). Mười commit của GĐ1 và GĐ2 (từ `f2db8d8c` đến `35d1d93b`) được liệt kê trong
  `docs/development/learning-profile-gd3-handoff.md`, mục 1.
- **Lát 3.1 đã làm xong, đã thử trên app, chưa commit (2026-12-12).** Người dùng nói "chưa" commit. Các file của 3.1:
  - Backend, chỉ 3.1 sửa (dưới `backend/src/Helix.Application/Features/` trừ khi ghi khác):
    `LearningCompanion/Recommendations/RecommendationModels.cs`, `RecommendationPlanner.cs`, `RecommendationInputReader.cs`,
    `GetStudentRecommendationsQuery.cs`, `LearningCompanion/WeakTopicReader.cs`, `LearningCompanion/DailyPlan/DailyPlanModels.cs`,
    `DailyPlanQueries.cs`, `SelfStudy/SelfStudyHistory.cs`, `SelfStudy/Commands/StartSelfStudySessionCommand.cs`,
    `AiPractice/Command/GenerateMistakeWorkoutCommand.cs`, `backend/src/Helix.API/Controllers/StudentAiPracticeController.cs`.
    Test: `RecommendationPlannerTests.cs`, `RecommendationQueryTests.cs`, `DailyPlanTests.cs`, `SelfStudySessionTests.cs`,
    `GenerateMistakeWorkoutCommandTests.cs`.
  - Frontend, chỉ 3.1 sửa (dưới `frontend/src/features/student/`): `self-study/types.ts`, `self-study/reviewTopic.ts` (file mới,
    chưa track), `self-study/pages/SelfStudyPage.tsx`, `self-study/components/MistakeReview.tsx`, `self-study/hooks/useMistakeWorkout.ts`,
    `ai-practice/api/aiPracticeApi.ts`, `proficiency/pages/ProficiencyProfilePage.tsx`.
  - Frontend **lẫn** với phần người dùng đang sửa dở, khi commit phải tách bằng `git add -p`. Phần của 3.1 trong từng file:
    - `ai-practice/components/AiPracticeHubView.tsx`: import từ `reviewTopic`; nhánh `topPlan.kind === "Review"` trong `nextStep`;
      `onStartSelfStudyStep` nhận `target` và mở bài ôn khi `target === "mistake-review"`.
    - `ai-practice/components/hub/VoyageJourneyCard.tsx`: import từ `reviewTopic`; prop `target` trong `onStartSelfStudyStep`; trong nhánh
      tự học của `resolvedStep`: `detailText`, `mistakeReview`, tiêu đề, lý do (thêm `topic`), nút và `target` khi bấm; dòng
      `ctaSelfStudy` bị ngắt thành 3 dòng cho prettier.
    - `pages/StudentDashboardPage.tsx`: import; đầu `openSelfStudyStop` mở bài ôn khi bước đầu là bước ôn.
    - `self-study/components/SessionResult.tsx`: import; `onStartStep` của `PlanStation` mở bài ôn.
    - `frontend/scripts/learning-hub.browser.mjs`: biến `planReview`, nhánh `Review` trong `dailyPlanBody`, cảnh "A topic said wrong
      again and again is today's written step…".
    - `shared/i18n/locales/en.json`, `vi.json`: `selfStudy.reasons.RecurringMistake` và khối `selfStudy.reviewCounts` (`speaking_one`,
      `speaking_other`, `quiz`). `en.json` trong working copy đang là CRLF (git chuẩn hóa về LF khi commit).
  - Docs: `docs/development/learning-profile-mechanism-plan.md` (dòng 3.1 ở mục 5 và "Ghi chú lát 3.1"), chưa commit.
- **Các thay đổi khác trong `frontend/` là của người dùng**, chưa commit. Không sửa ngoài phạm vi được duyệt, không commit, không
  revert: `hub/HubHeaderStrip.tsx`, `hub/LiveMediaDiscoveryDeck.tsx`, `hub/QuickSelfStudyStrip.tsx`, `ai-practice/pages/AiPracticePage.tsx`,
  `home/DailyOceanQuestMap.tsx`, `home/EnrolledClassesShowcase.tsx`, `home/HomeTiles.tsx`, `self-study/components/PlanStation.tsx`,
  `StartingSet.tsx`, `self-study/hooks/useStartSelfStudy.ts`, và phần không thuộc 3.1 trong các file "lẫn" ở trên. Người dùng sửa giao
  diện song song bằng một công cụ khác: luôn đọc lại file ngay trước khi sửa.
- File bàn giao `learning-profile-gd2-handoff.md`, `learning-profile-gd3-handoff.md` và file này cố ý để ngoài git (người dùng chọn).

## 2. Đọc trước khi làm (bắt buộc, theo thứ tự)

1. `AGENTS.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`. Đụng giao diện thì đọc thêm
   `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`.
2. `docs/development/learning-profile-mechanism-plan.md`: mục 3.6 (bộ đọc điểm yếu), 3.7 (planner v2), 3.8 (soạn và lấy câu hỏi),
   mục 5 (bảng GĐ3 và "Ghi chú lát 3.1"), mục 6 (D3, D4, D5, D7), mục 7 (nghiệm thu).
3. `git status` và `git diff` của các file 3.1 ở mục 1 (nếu git trong Linux không bật `core.autocrlf`, dùng
   `git -c core.autocrlf=true diff`).
4. Code cho lát 3.2 (bài ôn lỗi sai và hạ tầng tự học):
   - Bài ôn hiện tại: `AiPractice/Command/GenerateMistakeWorkoutCommand.cs` (soạn bộ câu bằng Gemini, nhận `Topic`),
     `SubmitWorkoutResultsCommand.cs` (chấm khi nộp, ghi sổ, `SubmittedWorkoutIds`), `IWorkoutAnswerKeyProtector` và chỗ cài đặt,
     `AiPractice/DTOs` (bộ câu `AiMistakeWorkoutDto`, có `acceptedAnswers` và `explanation`).
   - Màn ôn: `frontend/src/features/student/self-study/components/MistakeReview.tsx`, `hooks/useMistakeWorkout.ts`.
   - Hạ tầng tự học: `SelfStudy/Commands/StartSelfStudySessionCommand.cs`, lệnh trả lời từng câu trong `SelfStudy/Commands/`,
     `SelfStudy/SelfStudySnapshots.cs`, `SelfStudyViews.cs`, `SelfStudyPolicy.cs` (`SelfStudySources`, `SelfStudyReasons`), cấu hình
     bảng trong `Helix.Infrastructure/Persistence/Configurations/SelfStudyConfigurations.cs`; màn `PracticeStage`, `QuestionChoices`.
5. Sau khi đọc, báo lại người dùng: tóm tắt lát 3.1, các việc chờ quyết ở mục 4, cách làm lát 3.2 bạn đề xuất, điểm còn mơ hồ.

## 3. Tiến độ

**GĐ1 "Vá luồng cập nhật" và GĐ2 "Chủ điểm chung": xong, đã commit và push** (xem `learning-profile-gd3-handoff.md`, mục 3).

**Lát 3.1 "Gợi ý ôn theo chủ điểm": xong, chưa commit.** Người dùng chốt (2026-12-12):
- điểm ôn lỗi sai giữ như GĐ2 (dòng kỹ năng mang điểm, dòng chủ điểm chỉ ghi số câu đúng, sai);
- nơi mở tùy nguồn lỗi: chủ điểm có lỗi nói chưa thuộc thì mở bài ôn lỗi sai (lỗi của chủ điểm lên trước), chỉ yếu ở tự học hoặc
  placement thì mở phiên tự học của kỹ năng, ưu tiên mọi nhãn ngân hàng của chủ điểm;
- gợi ý ôn đứng đầu là bước viết của kế hoạch hôm nay (D4); chấp nhận web main hiện chữ thô `reasons.RecurringMistake`;
- làm cả backend và giao diện, kèm chuỗi i18n mới;
- sau khi thử app: bước ôn mở bài ôn lỗi sai chỉ xong khi bài ôn hôm nay hỏi về đúng chủ điểm đó.

| Phần | Đã làm |
|---|---|
| Planner | `RecommendationKind.Review`, `RecommendationReason.RecurringMistake`, `ReviewTargets` ("mistake-review", "self-study"), `RecommendationTopic` (mã, tên en/vi, số lần nói sai 30 ngày, số câu, số câu sai, lần gần nhất, nơi mở). Luật 2c trong `RecommendationPlanner.Review`: sau "làm lại placement khi chạm trần", trước "kỹ năng yếu nhất"; chủ điểm "cần ôn" có ưu tiên cao nhất, bỏ `.other` và âm; mở tự học chỉ khi kỹ năng đủ câu. 5 phút (`RecommendationPolicy.ReviewMinutes`) |
| Đọc dữ liệu | `RecommendationInputReader` lấy thêm kỳ placement có điểm gần nhất trong câu đầu, rồi một câu `UNION ALL` (`WeakTopicReader.AnswersAsync`) đọc dòng chủ điểm của ôn lỗi sai, câu tự học có nhãn và câu placement có nhãn; phần sổ đứng đầu để cột JSON và mã chủ điểm có kiểu cho các phần kia. `WeakTopicReader.ReadAsync` dùng cùng câu. `SelfStudyHistory.DetailAnswersAsync` / `WeakDetailsOf` tách ra để dùng lại |
| API gợi ý | `RecommendationDto` thêm `Topic`; `Target` là "placement", "self-study" hoặc "mistake-review" |
| Kế hoạch hôm nay | `DailyPlanStep` thêm `Target`; `DailyPlanStepDto` thêm `Target`, `TopicNameEn`, `TopicNameVi`. `Build` nhận bước ôn mở bài ôn lỗi sai cả khi kỹ năng không đủ câu tự học; bước lặp để đủ mục tiêu là bài luyện thường. `Done`: bước ôn mở bài ôn chỉ xong bằng dòng chủ điểm cùng mã của bài ôn hôm nay; bước ôn mở tự học xong bằng một bộ tự học của kỹ năng; bài ôn không trả cho bước khác. Dòng chủ điểm đọc chung câu `UNION ALL` các bài đã xong (phần sổ đứng đầu) |
| Bài ôn lỗi sai | `GenerateMistakeWorkoutCommand.Topic` (tối đa 64 ký tự): lỗi của chủ điểm lên trước. `POST workout/mistakes` nhận `topic` |
| Tự học | `StartSelfStudySessionCommand`: `detailLabel` là mã chủ điểm của đúng kỹ năng thì `weakKeys` = mọi nhãn ngân hàng thuộc chủ điểm (`LearningTopics.Of`), cả nhánh câu lẻ và nhánh bài đọc; phiên nhớ nhãn đầu tiên có trong bộ câu làm trọng tâm. Phiên thường (không chọn trọng tâm) vẫn không ghi trọng tâm |
| Giao diện | Hub (thẻ gợi ý khi chưa có kế hoạch), thẻ kế hoạch hôm nay, Tổng quan, Hồ sơ, màn kết quả tự học: hiện tên chủ điểm thay cho mã, lý do mới và số liệu, bước mở bài ôn đi tới `/student/self-study?review=1&topic=…`. `SelfStudyPage` đọc `topic`, `MistakeReview` và `useMistakeWorkout` gửi nó |

**Thử trên app (2026-12-12, student1, id 27, trình duyệt trong app):**
- gợi ý đầu là `Review` cho "Câu hỏi và câu trả lời ngắn" (`grammar.questions`): nói sai 4 lần trong 30 ngày, 5 câu sai 1, mở bài ôn;
- mở bài ôn với chủ điểm: 2 câu đầu của bộ 5 câu là lỗi của chủ điểm ("question-word-order", "asking-price");
- người dùng duyệt xóa kế hoạch 12/12 của student1 trên DB chung (một dòng, một giao dịch có kiểm tra `student_id = 27` là chủ buổi
  543 và đúng 1 dòng bị xóa). Kế hoạch lập lại: Ôn `grammar.questions` → Nói → Nghe; thẻ đúng cả tiếng Anh và tiếng Việt; nút mở đúng
  địa chỉ bài ôn. Bước ôn hiện "xong" vì bài ôn sáng nay (từ buổi 543) có hỏi chủ điểm này;
- câu SQL mới của kế hoạch chạy trên DB chung (trả 200). Không nộp bài ôn nào trong lần thử này.

**Lỗi tìm thấy khi làm và đã sửa:**
- "Hôm nay học gì" từng lên 7 lần đi về DB (ngân sách 6), sửa bằng câu `UNION ALL` ở trên;
- phiên tự học thường bị ghi trọng tâm từ điểm yếu: sửa, thêm test `Start_WithoutAFocus_PutsTheWeakPointsFirst_ButNamesNone`;
- bước ôn được tính xong bởi bất kỳ bài ôn nào có kỹ năng đó: đổi sang luật theo chủ điểm (người dùng chốt).

**Kiểm tra đã chạy:**
- backend 6216/6217 (`-c Rehearsal`). Test hỏng là `WorkerHeartbeatTests.AiFeedbackWorker_ReportsEachSubmission_WhileItsQueueIsStillFull`
  (quá thời gian chờ khi chạy cả bộ), chạy riêng qua 3/3, không liên quan 3.1. Lần chạy cả bộ trước đó qua 6216/6216;
- thử phá code: 6 luật mới của planner, tự học, bài ôn, kế hoạch và 2 luật "xong" theo chủ điểm, test đều bắt được;
- `Helix.CatalogAcceptance --native` qua trên PostgreSQL 17 tạm: "hôm nay học gì" 6 lần đi về (ngân sách 6), gợi ý 6 câu lệnh
  (ngân sách 10), đọc kế hoạch lần đầu 9 (9), đổi mục tiêu 9 (9). Đo trước khi đổi luật "xong" theo chủ điểm; luật đó không thêm câu
  lệnh (đọc chung câu đã có) nhưng chưa đo lại;
- `Helix.LearningAcceptance --verify` qua trên cùng cụm tạm (câu `UNION ALL` đọc đủ ba nguồn). Cụm tạm đã dừng và xóa;
- frontend: `typecheck`, `npm run lint` (toàn bộ), `test:i18n` 46/46, `test:learning-hub` 18 PASS.

**Chưa kiểm:**
- trường hợp bước ôn "chưa xong" trên app thật (cần nộp thêm bài ôn); unit test có kiểm;
- câu `UNION ALL` của kế hoạch khi có bước ôn chưa nằm trong tool nghiệm thu nào (chỉ chạy thật trên DB chung qua lần thử app);
- 4 theme của thẻ bước ôn (khung trình duyệt trong app quá nhỏ để chụp; `test:learning-hub` không chụp cảnh bước ôn).

## 4. Việc đang chờ người dùng quyết

1. **Commit lát 3.1 thế nào, có push không.** Đề xuất chia: (a) planner và đọc chủ điểm một câu SQL; (b) kế hoạch hôm nay nhận và tính
   bước ôn; (c) bài ôn theo chủ điểm và tự học theo chủ điểm; (d) giao diện và i18n (tách bằng `git add -p` khỏi phần người dùng);
   (e) docs. Mỗi commit phải build được khi đứng riêng. Không ghi tên Claude.
2. Nhãn thẻ của bước ôn mở bài ôn lỗi sai vẫn là "Step 1 · Self-study" ("Chặng 1 · Tự học"). Muốn ghi "Ôn" cần thêm một chuỗi i18n
   (ví dụ `studentHome:hub.voyage.kindReview`).
3. Màn ôn lỗi sai chưa nói chủ điểm nào được đưa lên trước (địa chỉ chỉ có mã). Cần tên chủ điểm từ API và một chuỗi i18n.
4. Thẻ gợi ý `Review` trên Hub chỉ hiện khi hôm nay chưa có kế hoạch. Chủ điểm "cần ôn" phát sinh giữa ngày chỉ vào kế hoạch ngày mai
   (kế hoạch giữ nguyên cả ngày). Hồ sơ và Tổng quan chỉ lấy gợi ý mở tự học. Giữ vậy, hay hiện thêm ở ô "Sửa lỗi của bạn" (GĐ4)?
5. Cảnh báo nhãn rơi vào "khác" trên màn soạn câu hỏi (cần chuỗi i18n mới). Chưa quyết từ GĐ2.
6. `errorElement` cho router, để lỗi hiện thông báo kèm nút tải lại thay vì màn hình trắng (cần chuỗi i18n mới). Chưa quyết từ GĐ2.
7. Về lâu dài: DB riêng cho dev, để dữ liệu kiểu mới của nhánh không lọt sang web thật. Việc của cả nhóm.

## 5. Việc tiếp theo: lát 3.2 "Phiên ôn" (D5)

| Lát | Việc | Người làm |
|---|---|---|
| 3.2 | Bài ôn lỗi sai chạy trên hạ tầng tự học (D5); nếu chưa kịp thì giữ endpoint cũ nhưng không gửi đáp án xuống trình duyệt | Người dùng |
| 3.3 | Phần còn lại: phiên tự học thường và nháp AI nhắm theo chủ điểm (`weakKeys` từ `WeakTopicReader`, không chỉ từ nhãn yếu). Phiên mở từ bước ôn đã nhắm theo chủ điểm ở 3.1 | Người dùng |
| 3.4 | Áp D3: câu AI chưa duyệt không tính cho mức luyện | Người dùng |

**Hai hướng cho 3.2, đề xuất và hỏi người dùng trước:**
- **A. Chạy trên hạ tầng tự học.** Bộ câu Gemini soạn từ lỗi được lưu thành một phiên (câu lưu ảnh chụp như câu tự học), chấm từng câu
  trên server như tự học, đáp án và lời giải chỉ trả sau khi trả lời, dùng lại `PracticeStage` / `QuestionChoices`. Kiểm xem bảng tự học
  có ràng buộc `Source` / `Skill` / số câu nào cần migration không; dòng sổ và cập nhật lỗi (`MistakeMastery.RecordResult`) giữ như
  `SubmitWorkoutResultsCommand`. Lớn hơn, nhưng bịt chỗ hở và hợp nhất hai màn.
- **B. Giữ endpoint cũ.** Bỏ `acceptedAnswers`, `explanation` khỏi bộ câu gửi xuống; thêm bước chấm từng câu bằng `workoutToken` (hoặc
  chỉ hiện đúng, sai khi nộp cả bộ). Nhỏ hơn, nhưng vẫn hai màn và hai cách chấm.

**Lưu ý cho 3.2:**
- Lần thử app cho thấy bộ câu vẫn trả `acceptedAnswers` và `explanation` xuống trình duyệt (chỗ hở đã biết từ GĐ1).
- `topic` của bài ôn (3.1) và ôn từ một buổi (`fromSessionId`) phải còn chạy; kế hoạch hôm nay tính bước ôn xong bằng dòng chủ điểm của
  bài ôn trong sổ (`Workout`, `DetailTag` = mã chủ điểm, `Engagement`), nên đổi cách ghi sổ thì phải giữ dòng đó.
- Mỗi bộ ôn tốn một lượt gọi Gemini (khoảng 3–4 s). Chưa quyết việc soạn trước.
- **DB dùng chung với web thật.** Kiểu dữ liệu mới (nguồn phiên, lý do, loại bước) đều tới được main. Kiểm main đọc có an toàn không
  và báo người dùng trước khi lưu.

**Chỗ hở đã biết, chưa sửa:**
- web main gặp kế hoạch có bước ôn sẽ hiện chữ thô `reasons.RecurringMistake`, bỏ qua `Target` và mở bước đó như bộ tự học thường
  (người dùng chấp nhận). Kế hoạch 12/12 của student1 đang có bước ôn;
- hai lần nộp đúng cùng một bộ ôn cùng lúc có thể khiến lần sau lỗi 500 (hiếm);
- `RefreshAsync` thêm 4–5 lần đi về DB vào các endpoint nộp bài; đo ở lát 4.1;
- bắt đầu phiên tự học trung bình 2,5 s, chậm nhất 6,7 s, do DB;
- bản main ghi bộ nhớ thì làm mất `SeenAt`; lỗi chưa có mốc tính gần đúng như cũ;
- tool `backend/tools/Helix.SelfStudyAiGate` còn prompt riêng dùng `EXISTING_LABELS`, chưa cập nhật theo v5;
- `WorkerHeartbeatTests.AiFeedbackWorker_ReportsEachSubmission_WhileItsQueueIsStillFull` thỉnh thoảng quá thời gian khi chạy cả bộ;
- còn sót (không có quyền xóa): `backend/TestResults/learning-topics/`, file rỗng
  `backend/tools/Helix.LearningAcceptance/obj/helix-backend-transfer.tar.gz`.

## 6. Quy tắc làm việc

**Commit và phân quyền**
- Làm xong thì chạy kiểm tra, **không commit** cho tới khi người dùng bảo. Commit không ghi tên Claude (không `Co-Authored-By`,
  không dòng "Generated with"). Không push nếu chưa được bảo.
- Buổi nói, roleplay, Fix it, quiz nghe và prompt rút lỗi là phần của Đại: báo phát hiện và đề xuất, hỏi người dùng trước khi sửa.
  Placement, tự học, bài ôn lỗi sai, planner và sổ là của người dùng.

**Dữ liệu và bảo mật**
- DB Supabase dùng chung cả nhóm và web thật, session pooler chỉ 15 kết nối. Mọi SQL ghi dữ liệu, đổi schema, grant hay RLS đều phải
  được người dùng đồng ý cho từng lần, chạy trong một giao dịch có kiểm tra số dòng. Đọc DB thì hỏi trước, dùng phiên `READ ONLY`, chỉ
  lấy tên và số đếm, không đọc nội dung câu hay câu học sinh nói. Schema chỉ đổi qua EF Core migration. Unit test không dùng DB thật.
- Không in giá trị bí mật. Script đọc `ConnectionStrings__DefaultConnection` (và `Gemini__ApiKey` nếu cần) từ `backend/.env` mà không
  in ra. Không commit `.env`.
- Hỏi trước khi gửi dữ liệu dự án hay học sinh ra dịch vụ ngoài. Thử Gemini riêng thì dùng dữ liệu giả.

**Kiểm tra trên máy**
- Người dùng chạy API (cổng 5250) và Vite (5173) ngoài app: không tắt, không tự khởi động lại. Đổi backend xong thì nhờ người dùng chạy
  lại API, rồi kiểm `Get-Process Helix.API` (giờ bật) so với giờ ghi `backend/src/Helix.API/bin/Debug/net10.0/Helix.Application.dll`.
- Build và test với `-c Rehearsal`, ví dụ từ `backend/`: `dotnet test tests/Helix.UnitTests -c Rehearsal` (mốc hiện tại 6216 test qua).
- Ngân sách lần đi về DB: dựng cụm PostgreSQL 17 tạm theo `backend/tools/Helix.CatalogAcceptance/README.md` (cổng 55439, user
  `catalog_test`, `Start-Process pg_ctl … -PassThru`, không `-Wait`), chạy
  `dotnet run --project backend/tools/Helix.CatalogAcceptance -c Rehearsal -- --native` (hơn 10 phút, chạy nền). Nếu chế độ tự động
  chặn việc dựng cụm tạm thì báo người dùng, đừng lách.
- `Helix.LearningAcceptance --verify` chạy được trên cùng cụm: file env riêng trong thư mục tạm chỉ có
  `ConnectionStrings__DefaultConnection=Host=127.0.0.1;Port=55439;Username=catalog_test;Database=postgres`, truyền qua
  `HELIX_ACCEPTANCE_ENV`; không trỏ vào DB chung. Xong thì `pg_ctl -m fast -w stop` và xóa thư mục cụm.
- Thử trên app: trình duyệt trong app, đang đăng nhập student1 (id 27). Gọi API bằng client của app:
  `(await import('/src/shared/api/client.ts')).default.get(...)`; id học sinh lấy từ `getAccessToken()` (chỉ đọc claim, không in token).
  Nộp bài hay bắt đầu phiên là ghi vào DB chung: nói trước với người dùng.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test:i18n` trước mỗi commit, `npm run test:learning-hub` khi đụng Hub.
  Prettier: chỉ sửa dòng mình viết; vài file đang lệch prettier do phần người dùng sửa.

**Giao diện**
- Giữ thiết kế đã duyệt: token và primitive dùng chung, chữ tiếng Anh qua i18n en/vi, đủ 4 theme.
- Không dùng icon `Sparkles`, `Wand2`, `WandSparkles`. Không đổi font, token, dependency hay UI dùng chung nếu chưa được yêu cầu.
- Không thêm chuỗi i18n mới khi người dùng chưa đồng ý cho từng việc (chuỗi của 3.1 đã được duyệt).

**Code và báo cáo**
- Viết test trước (TDD), xUnit + Moq, tên `Method_Scenario_ExpectedResult`, theo mẫu test lân cận. Thử phá code để chắc test bắt được.
- Câu SQL gộp bằng `Concat` (UNION ALL): đặt phần có cột riêng (jsonb, varchar dài) lên đầu, phần khác dùng `(T?)null`. Unit test chạy
  trong bộ nhớ nên không bắt được lỗi dịch SQL: kiểm trên PostgreSQL thật (tool nghiệm thu hoặc lần thử app).
- Giữ kiểu xuống dòng của từng file: phần lớn file trên máy là CRLF, một số là LF.
- Xong mỗi lát thì cập nhật dòng tương ứng ở mục 5 của tài liệu kế hoạch, kèm ngày, và ghi chú lát.
- Báo trung thực: đã chạy kiểm tra gì, kết quả ra sao, chưa kiểm được gì. Giải thích quyết định bằng lời dễ hiểu, có ví dụ.

## 7. Bước đầu tiên

Đọc theo mục 2, rồi gửi người dùng:
- tóm tắt ngắn lát 3.1 đã làm gì và đã thử thế nào;
- hỏi việc 1 ở mục 4 (commit 3.1, chia nhóm, có push không), rồi các việc 2–4;
- đề xuất hướng cho lát 3.2 (A hay B ở mục 5), kèm lý do, ảnh hưởng tới màn ôn, có cần migration không, test và cách đo;
- các câu hỏi cần người dùng quyết.

Chờ người dùng đồng ý rồi mới sửa code hay commit.
