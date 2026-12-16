# Bàn giao: Cơ chế Hồ sơ năng lực, sau GĐ2, chuẩn bị GĐ3

Bạn tiếp tục công việc trên dự án HELIX (nền tảng học tiếng Anh, .NET 10 + React 19). Người dùng nói tiếng Việt: trả lời bằng tiếng Việt,
giữ nguyên tên code bằng tiếng Anh. **Chưa viết code ngay.** Đọc dự án theo mục 2, báo lại những gì bạn hiểu, hỏi các việc đang chờ
quyết ở mục 4, đề xuất cách làm lát 3.1, rồi chờ người dùng đồng ý.

## 1. Nơi làm việc

- Repo: `c:\Users\ASUS\OneDrive\Máy tính\Workspace\CapstoneProject\helix` (checkout chính, **không** dùng worktree trong `.claude/worktrees`).
- Nhánh `feature/de180869/personalised-learning`, HEAD `35d1d93b`, **đã push** lên `origin` ngày 2026-12-12. Chưa có PR, chưa merge
  vào main (web thật vẫn chạy main). Mười commit của GĐ1 và GĐ2:
  - `f2db8d8c` fix(ai): tắt thinking theo cách từng model Gemini chấp nhận (`GeminiThinking.Off`);
  - `1b23b160` feat(learning): GĐ1, lát 1.1 đến 1.6, cùng phần làm nhanh bộ ôn lỗi sai;
  - `54d3cc62` docs: tài liệu kế hoạch `docs/development/learning-profile-mechanism-plan.md`;
  - `cfbc572b` feat(learning): danh sách chủ điểm chung (lát 2.1, từ khóa cho nhãn mới, bảng `learning-topics-mapping.md`);
  - `e6b5490b` feat(speaking): mỗi chủ điểm một lỗi, báo cáo, Fix it và bài ôn của buổi đọc từ bản tóm tắt của buổi (lát 2.2, 2.3,
    `SessionMistakes`);
  - `a26217d7` feat(learning): `WeakTopicReader`, dòng chủ điểm của ôn lỗi sai, `IsTopicDetail`, `SeenAt` (lát 2.4);
  - `0516eada` feat(self-study): AI tự học chỉ chọn nhãn có chủ điểm (`self-study-writer-v5`);
  - `b499efd2` fix(daily-plan): bỏ bước có kỹ năng lạ khi đọc kế hoạch đã lưu;
  - `924ed51f` test(learning): tool nghiệm thu kiểm chủ điểm và dòng chủ điểm trên PostgreSQL thật;
  - `35d1d93b` docs: ghi GĐ2 và các chỗ sửa sau rà soát vào tài liệu kế hoạch.
  Mỗi commit build được khi đứng riêng; commit cuối qua 6202/6202 test.
- **Lát 3.1 đã làm, chưa commit (2026-12-12)**, xem mục 5 và ghi chú lát 3.1 trong tài liệu kế hoạch. Đã thử trên app với student1
  (id 27); kế hoạch 12/12 của student1 trên DB chung đã được xóa (người dùng duyệt) và lập lại bằng bản này. Người dùng duyệt sửa Hub và
  thêm chuỗi i18n cho lát này. Phần frontend của 3.1 nằm lẫn trong các file người dùng đang sửa dở (`AiPracticeHubView.tsx`,
  `hub/VoyageJourneyCard.tsx`, `pages/StudentDashboardPage.tsx`, `SessionResult.tsx`, `learning-hub.browser.mjs`, `en.json`, `vi.json`):
  khi commit phải tách bằng `git add -p`. File chỉ 3.1 sửa: `self-study/types.ts`, `self-study/reviewTopic.ts` (mới),
  `SelfStudyPage.tsx`, `MistakeReview.tsx`, `useMistakeWorkout.ts`, `aiPracticeApi.ts`, `ProficiencyProfilePage.tsx`.
- **Các thay đổi khác trong `frontend/` là của người dùng**, chưa commit. Không sửa ngoài phạm vi được duyệt, không commit, không
  revert. Hiện gồm:
  `frontend/scripts/learning-hub.browser.mjs`, `AiPracticeHubView.tsx`, `hub/LiveMediaDiscoveryDeck.tsx`, `hub/QuickSelfStudyStrip.tsx`,
  `hub/VoyageJourneyCard.tsx`, `AiPracticePage.tsx`, `home/DailyOceanQuestMap.tsx`, `home/EnrolledClassesShowcase.tsx`, `home/HomeTiles.tsx`,
  `pages/StudentDashboardPage.tsx`, `self-study/components/StartingSet.tsx`, `PlanStation.tsx`, `SessionResult.tsx`,
  `self-study/hooks/useStartSelfStudy.ts`, `shared/i18n/locales/en.json`, `vi.json`.
  Người dùng sửa giao diện song song bằng một công cụ khác: luôn đọc lại file ngay trước khi sửa.
- Backend và docs không còn thay đổi nào chưa commit, trừ file bàn giao cũ `docs/development/learning-profile-gd2-handoff.md` và file
  này: cả hai cố ý để ngoài git (người dùng chọn 2026-12-12).

## 2. Đọc trước khi làm (bắt buộc, theo thứ tự)

1. `AGENTS.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`. Nếu đụng giao diện thì đọc thêm
   `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`.
2. `docs/development/learning-profile-mechanism-plan.md`, kỹ nhất: mục 3.3, 3.6 (bộ đọc điểm yếu), 3.7 (planner v2), 3.8 (soạn và lấy
   câu hỏi), mục 5 (bảng GĐ2, "Ghi chú GĐ2" và bảng GĐ3), mục 6 (D3, D4, D5, D7) và 6.1, mục 7 (nghiệm thu).
   Đọc lướt `docs/development/learning-topics-mapping.md` (bảng nhãn → chủ điểm người dùng đã duyệt).
3. `git log --oneline -12` và `git show --stat` của các commit GĐ2 ở mục 1. Nếu chạy git trong Linux không bật `core.autocrlf`, mọi
   dòng sẽ hiện là đã đổi: dùng `git -c core.autocrlf=true diff`.
4. Code (đường dẫn dưới `backend/src/Helix.Application/Features/` trừ khi ghi khác):
   - Chủ điểm: `LearningCompanion/LearningTopics.cs` (`Of`, `Find`, `IsSpecific`, `GeneralLabels`), `LearningTopicLabels.cs`
     (`Bank`, `SpeakingTags`, `General`), `LearningTopicKeywords.cs`, `LearningCompanion/WeakTopicReader.cs`.
   - Lỗi sai: `AiPractice/Common/MistakeTopic.cs`, `MistakeMastery.cs` (`ActiveWeaknesses`), `AiPractice/DTOs/AiPracticeDtos.cs`
     (`AiRecordedMistakeItem`), `CompleteAiPracticeSessionCommand.cs` (`RecordMistakes`), `GenerateMistakeWorkoutCommand.cs`,
     `SubmitWorkoutResultsCommand.cs` (`Evidence`).
   - Planner và kế hoạch ngày: `LearningCompanion/Recommendations/RecommendationPlanner.cs`, `RecommendationInputReader.cs`,
     `RecommendationModels.cs`, `LearningCompanion/DailyPlan/DailyPlanModels.cs`, `DailyPlanQueries.cs`.
   - Tự học: `SelfStudy/Commands/StartSelfStudySessionCommand.cs`, `SelfStudy/SelfStudyHistory.cs` (`WeakDetails`), `SelfStudy/Ai/`
     (`RunSelfStudyAiJobCommand`, `SelfStudyAiGate`), `Helix.Infrastructure/Services/SelfStudyAiContent.cs`.
   - Test tương ứng trong `backend/tests/Helix.UnitTests/Features/LearningCompanion/`, `Features/AiPractice/`, `Features/SelfStudy/`.
5. Sau khi đọc, báo lại người dùng:
   - tóm tắt ngắn GĐ2 đã làm gì;
   - các việc đang chờ quyết ở mục 4, hỏi lại việc 1 trước;
   - lát 3.1 cần làm gì và bạn định làm thế nào;
   - những điểm còn mơ hồ.

## 3. Tiến độ

**GĐ1 "Vá luồng cập nhật": xong, đã commit** (`1b23b160`). Server chấm bộ ôn lỗi sai, cửa ghi chung `LearningActivity.RecordAsync`,
Fix it và buổi nói ghi sổ, `SkillMasteryProjector` giữ dòng mới nhất mỗi bộ, ngày học tính thêm hoạt động. Chi tiết ở mục 5 tài liệu.

**GĐ2 "Chủ điểm chung": xong, đã commit và push** (`cfbc572b` đến `35d1d93b`). Không migration, không đổi DI, không đổi giao diện.

| Lát | Đã làm (2026-12-12) |
|---|---|
| 2.1 | `LearningTopics`: 38 chủ điểm cố định (có `grammar.other`, `vocab.other`, `reading.other`), mỗi âm một chủ điểm (`sound./θ/`, âm không đọc được vào `sound.other`). Bảng `LearningTopicLabels` xếp đủ 461 nhãn ngân hàng và 63 tag Gemini cũ, người dùng đã duyệt. Danh sách nhãn lấy từ DB chung trong một phiên `READ ONLY` (chỉ tên nhãn và số đếm) |
| 2.2 | Prompt tóm tắt buổi nói kèm danh sách chủ điểm Ngữ pháp và Từ vựng; schema buộc `topicCode` thuộc danh sách (`enum`). Server kiểm lại qua `MistakeTopic.Of`; lỗi Phát âm luôn theo âm. Phần của Đại, người dùng nhận làm |
| 2.3 | `AiRecordedMistakeItem` thêm `TopicCode`, `OccurrenceCount`, `FirstSeenAt`, `LastSeenAt`, `Examples` (tối đa 3 câu). Mỗi chủ điểm một lỗi; gặp lại lỗi đã thuộc thì mở lại. `ActiveWeaknesses` tính lúc đọc: 12 lỗi chưa thuộc có ưu tiên cao nhất (số lần × 0,5^(ngày / 21)), vẫn dạng "tag: giải thích". Lỗi đã thuộc quá 90 ngày bị dọn |
| 2.4 | `WeakTopicReader.ReadAsync` gom câu tự học đã duyệt 90 ngày, lần placement gần nhất, lỗi nói chưa thuộc, dòng chủ điểm của ôn lỗi sai; trả số liệu thô, cờ "cần ôn", ưu tiên theo 3.6 (D7: tự học làm đúng chỉ hạ ưu tiên, sàn bằng nửa phần lỗi nói). **Chưa màn nào đọc.** Ôn lỗi sai ghi thêm một dòng `Engagement` (không điểm) mỗi chủ điểm, `DetailTag` là mã chủ điểm. Số đếm nhãn ngân hàng trả kèm `TopicCode` |

**Làm thêm sau 2.4, theo yêu cầu người dùng:**
- **Nhãn mới không rơi vào "khác":**
  - `LearningTopics.Of` tra bảng trước. Không có trong bảng thì `LearningTopicKeywords.Guess` đoán theo từ trong nhãn (phần trước dấu
    ":" trước, rồi cả nhãn). Bộ từ khóa khớp bảng đã duyệt khoảng 97%, test đòi ít nhất 95%.
  - AI tự học chỉ được chọn nhãn trong danh sách gửi kèm: nhãn ngân hàng ở kỹ năng và cấp đó (tối đa 40), rồi một nhãn chung cho mỗi
    chủ điểm (`LearningTopicLabels.General`). Schema Gemini khóa `label` bằng `enum`, prompt lên `self-study-writer-v5`.
    `SelfStudyAiGate.Structure` loại câu có nhãn không ra chủ điểm cụ thể.
  - Chưa làm: cảnh báo trên màn soạn câu hỏi khi nhãn người soạn gõ vẫn vào "khác" (cần chuỗi mới trong `en.json`, `vi.json`).
- **Trang Học tập trắng trên web thật (React #130 trong `DailyPlanMission`):**
  - Nguyên nhân: kế hoạch ngày lưu ở bảng `DailyStudyPlans` trong DB dùng chung, ở lần đọc đầu tiên trong ngày. Backend nhánh này
    (commit `915ec3f0`) lưu thêm bước `Speaking`, `Listening`. Web thật chạy main, nơi `DailyPlanMission` lấy icon từ
    `SELF_STUDY_SKILL_ICONS[step.skill]` (chỉ có 3 kỹ năng tự học), nên gặp `Speaking` thì sập cả trang.
  - Đã sửa trên nhánh này: `DailyPlanner.Parse` bỏ bước có kỹ năng không thuộc `DailyPlanner.StepSkills` (Grammar, Vocabulary,
    Reading, Speaking, Listening). Thêm 2 test.
  - Người dùng chọn **không sửa main**, chờ merge nhánh này. Trong lúc chờ, web thật vẫn lỗi với tài khoản có kế hoạch hôm nay do
    backend local tạo: nên test local bằng tài khoản học sinh riêng.
- **Rà soát GĐ2 (2026-12-12), ba chỗ đã sửa theo yêu cầu người dùng:**
  - `LearningMemoryPayload.ActiveWeaknessesForOlderVersion` (tên JSON `ActiveWeaknesses`, chỉ có getter): mỗi lần lưu bộ nhớ vẫn ghi
    dòng của các lỗi chưa thuộc, để bản main dùng chung DB còn đọc được "lỗi hay mắc". Bản này không đọc lại. Xóa khi main chạy code này.
  - `SelfStudyAiGate.OfferedLabels` bỏ nhãn ngân hàng rơi vào "khác" (ví dụ "Grammar"), vì AI chọn nhãn đó thì cổng sẽ loại câu.
  - `RecordMistakes`: lỗi đã thuộc bị mắc lại đếm lại số lần từ 1 (người dùng chốt), ngày mắc lần đầu giữ nguyên.
  - Test mới: 2 trong `ActiveWeaknessesTests`, 1 trong `SelfStudyAiRulesTests`, 1 trong `RecordMistakesTests` (và một test cũ đổi mong
    đợi từ 2 lần thành 1).
- **Ba việc còn lại của đợt rà soát (2026-12-12, người dùng duyệt "Làm bước 1–3"):**
  - Lỗi theo buổi: `AiPractice/Common/SessionMistakes.cs` đọc lỗi của một buổi từ `SummaryFeedbackJson` của chính buổi đó, mỗi câu sai
    một mục, kèm trạng thái luyện của lỗi cùng chủ điểm trong bộ nhớ. Id mục là `{id lỗi bộ nhớ}~{id buổi}~{dòng}` (`Parse` đọc lại);
    chủ điểm đã rời bộ nhớ thì id không có phần đầu và chỉ để đọc. Dùng ở báo cáo khi kết thúc buổi (cả lần gọi lại),
    `GetStudentAiPracticeSessionDetailQuery`, `GetFixItItemsQuery` (bỏ mục chỉ để đọc), `SubmitFixItAttemptCommand` (chấm câu của
    buổi đó, ghi luyện vào lỗi bộ nhớ, trả lại đúng id đã gửi; id cũ vẫn chạy) và `GenerateMistakeWorkoutCommand` (ôn từ một buổi
    thì lỗi của các chủ điểm buổi đó tìm thấy lên trước). Frontend không phải sửa: `FixItView` gửi lại nguyên id.
  - `LearningEvidence.IsTopicDetail`: dòng chủ điểm của ôn lỗi sai không còn được đếm vào `EvidenceCount`; `WeakTopicReader` đọc
    đúng các dòng đó (thêm điều kiện `Engagement`).
  - `AiRecordedMistakeItem.SeenAt`: tối đa 5 mốc mắc gần nhất. `RecordMistakes` thêm mốc mỗi lần mắc (kể cả hai lần trong một buổi),
    xóa khi mở lại lỗi đã thuộc, và với lỗi cũ chưa có mốc thì lưu thêm ngày mắc gần nhất trước đó. `WeakTopicReader` đếm mốc trong
    30 ngày; lỗi chưa có mốc thì tính như cũ.
  - Ba lớp test chạy `CompleteAiPracticeSessionCommandHandler` (`FreeChatTests`, `CompleteAiPracticeSessionPronunciationTests`,
    `ReportFrozenAtCompletionTests`) vào chung collection `AiCallCompletionCollection`: handler giữ một tập tĩnh các buổi đang tạo báo
    cáo, chạy song song cùng id thì có lúc báo "đang tạo" và test đỏ ngẫu nhiên.
  - Thử trên app (student1, 2026-12-12): báo cáo cũ hiện đủ lỗi, Fix it nhận id mới và chấm câu của buổi, bài ôn từ buổi đưa chủ
    điểm của buổi lên trước, nộp bài chạy. Phát hiện và sửa: bộ nhớ do bản cũ ghi có nhiều lỗi một chủ điểm, nên mỗi câu giờ lấy lỗi
    chứa chính câu đó (kể cả đã thuộc), không lấy lỗi đang mở khác của chủ điểm.
  - Test mới: `SessionMistakesTests` (15), 1 trong `SessionDetailMistakesTests`, 3 trong `FixItItemsTests`, 2 trong
    `SubmitFixItAttemptCommandHandlerTests`, 1 trong `GenerateMistakeWorkoutCommandTests`, 2 trong `SkillMasteryProjectorTests`,
    4 trong `RecordMistakesTests`, 2 trong `WeakTopicReaderTests`.

**Kiểm tra đã chạy:**
- backend: 6202/6202 test qua (`-c Rehearsal`), lần chạy cuối sau ba việc còn lại của đợt rà soát và chỗ sửa khi thử app;
- `Helix.LearningAcceptance --verify` qua lại ngày 2026-12-12 sau ba việc đó, trên cluster PostgreSQL 17 tạm ở cổng 55441 (file env
  riêng qua `HELIX_ACCEPTANCE_ENV`, không đụng DB chung; cluster đã dừng và xóa). Phần mới đọc `WeakTopicReader` trên PostgreSQL thật
  cho học sinh `review` và `placedAi`. Tool không chạy buổi nói hay Fix it, nên phần lỗi theo buổi chỉ được unit test kiểm;
- thử phá code (dòng chủ điểm dùng chung `SourceRef` với dòng kỹ năng; bỏ mức sàn D7; bỏ một nhãn khỏi bảng): test đều bắt được.

**Chưa kiểm:**
- `Helix.CatalogAcceptance --native` (cần PostgreSQL 17 ở cổng 55439; chế độ tự động chặn việc dựng server tạm, đừng lách);
- prompt rút lỗi mới và prompt `self-study-writer-v5` chưa thử với Gemini thật;
- frontend: Claude không sửa file frontend nào trong GĐ2, nên chưa chạy `typecheck`, `test:i18n`, `test:learning-hub`.

## 4. Việc đang chờ người dùng quyết

1. ~~Ôn lỗi sai tính điểm Ngữ pháp, Từ vựng theo cách nào.~~ **Đã chốt (2026-12-12): giữ cách 0.** Các cách đã cân nhắc:
   - 0. Như GĐ1: điểm kỹ năng lấy từ dòng mỗi kỹ năng; dòng chủ điểm không điểm, chỉ ghi số câu đúng, sai. (Claude đề xuất.)
   - 1. Chấm theo chủ điểm, cần ít nhất 3 câu: một bộ 5 câu thường chỉ 1 câu mỗi chủ điểm, nên gần như không dòng nào có điểm.
   - 2. Chấm theo chủ điểm, không ngưỡng: một bộ 5 câu sẽ nặng hơn cả một bài placement.
   Giải thích bằng lời dễ hiểu; lần trước người dùng thấy câu hỏi khó hiểu.
2. ~~Khi nào commit, và có chia commit như mục 1 không.~~ **Đã commit theo 7 nhóm và push (2026-12-12).**
3. Có làm cảnh báo nhãn rơi vào "khác" trên màn soạn câu hỏi không (cần chuỗi i18n mới).
4. Có thêm `errorElement` cho router không: lỗi thì hiện thông báo kèm nút tải lại thay vì màn hình trắng (cần chuỗi i18n mới).
5. ~~Báo cáo và Fix it của buổi nói cũ hiện ít lỗi hơn.~~ **Đã sửa (2026-12-12): đọc từ bản tóm tắt của chính buổi (`SessionMistakes`).**
6. Về lâu dài: DB riêng cho dev, để dữ liệu kiểu mới của nhánh đang làm không lọt sang web thật. Việc của cả nhóm.
7. ~~Báo cáo buổi nói hiện ít lỗi hơn ngay trong buổi.~~ **Đã sửa (2026-12-12), người dùng duyệt: mỗi câu sai một mục.** Fix it vẫn
   tối đa 2 câu và 1 âm; báo cáo trên giao diện vẫn chỉ hiện vài mục đầu (frontend chưa đổi).
8. ~~Lỗi đã thuộc bị mắc lại: đếm lại từ 1 hay mang theo số lần cũ.~~ **Đã chốt và sửa (2026-12-12): đếm lại từ 1.**
9. ~~Có bỏ các dòng chủ điểm khỏi `EvidenceCount` không.~~ **Đã sửa (2026-12-12): không đếm (`LearningEvidence.IsTopicDetail`).**

## 5. Việc tiếp theo: GĐ3 "Planner v2 và phiên ôn"

| Lát | Việc | Người làm |
|---|---|---|
| 3.1 | Gợi ý `Review` / `RecurringMistake` từ `WeakTopicReader`, kèm số liệu lý do (mục 3.7). **Đã làm, chưa commit (2026-12-12).** Người dùng chốt: mở bài ôn lỗi sai nếu chủ điểm có lỗi nói chưa thuộc, không thì mở phiên tự học theo chủ điểm; `Review` là bước viết của kế hoạch hôm nay (D4); làm cả backend và giao diện | Người dùng |
| 3.2 | Phiên ôn chạy trên hạ tầng tự học (D5); nếu chưa kịp thì giữ endpoint cũ nhưng trả khóa đáp án mã hóa | Người dùng |
| 3.3 | Tự học và nháp AI nhắm theo chủ điểm chung: `weakKeys` lấy từ `WeakTopicReader` (chủ điểm → các nhãn ngân hàng thuộc nó) | Người dùng |
| 3.4 | Áp D3: câu AI chưa duyệt không tính cho mức luyện | Người dùng |

**Lưu ý cho GĐ3:**
- Planner vẫn là hàm thuần, không gọi AI. Bỏ qua các chủ điểm `.other` khi chọn bài ôn (chúng vẫn có thể "cần ôn").
- `WeakTopicReader` mới chạy trong unit test và tool nghiệm thu; đọc nó trong planner là lần đầu nó vào luồng thật. Đo số lần đi về DB.
- Cần thêm chiều ngược chủ điểm → nhãn ngân hàng cho 3.3. `LearningTopicLabels.Bank` và `LearningTopicKeywords` là chiều nhãn → chủ điểm.
- **DB dùng chung với web thật.** Mọi thứ nhánh này lưu theo kiểu mới (loại bước kế hoạch, lý do gợi ý, nguồn sổ) đều tới được main.
  Ví dụ: thêm loại bước `Review` vào kế hoạch ngày thì phải thêm vào `DailyPlanner.StepSkills` và `DailyPlanMission`, và nhớ main sẽ
  sập nếu gặp nó. Trước khi lưu một kiểu dữ liệu mới, kiểm tra main đọc nó có an toàn không và báo người dùng.
- Kế hoạch ngày hiện theo 3 trụ cố định của commit `915ec3f0` (một bài tự học, Nói, Nghe). D4 chốt "theo planner, luôn có một bài viết
  và một bài giao tiếp": khi làm 3.1 xem có cần đổi `DailyPlanner.Build` không, hỏi người dùng trước.

**Sau GĐ3** (đã có trong tài liệu, chưa làm): GĐ4 endpoint ảnh chụp học tập, Hub/Hồ sơ/Tổng quan đọc ảnh chụp, điểm mentor ghi sổ (D1),
dọn cột cũ (D8).

**Chỗ hở đã biết, chưa sửa:**
- `acceptedAnswers` vẫn gửi xuống trình duyệt để hiện đúng, sai ngay; sẽ bịt ở lát 3.2.
- Hai lần nộp đúng cùng một bộ ôn cùng lúc có thể khiến lần sau lỗi 500 (hiếm).
- `RefreshAsync` thêm 4–5 lần đi về DB vào các endpoint nộp bài; đo ở lát 4.1.
- Bắt đầu phiên tự học trung bình 2,5 s, chậm nhất 6,7 s, do DB chứ không do AI.
- Soạn trước bộ ôn lỗi sai: chưa làm, người dùng chưa quyết (tốn thêm lượt gọi AI).
- "≥ 2 lần mắc trong 30 ngày" giờ đếm theo `SeenAt`; lỗi chưa mắc lại từ khi có `SeenAt` vẫn tính gần đúng như cũ. Bản main ghi bộ
  nhớ thì làm mất `SeenAt` (không có JsonExtensionData), lần mắc sau sẽ bắt đầu lại từ ngày mắc gần nhất.
- Tool `backend/tools/Helix.SelfStudyAiGate` còn bản prompt riêng dùng `EXISTING_LABELS`, chưa cập nhật theo v5.
- Còn sót (không có quyền xóa): `backend/TestResults/learning-topics/` (script đọc DB của lát 2.1 và file JSON, đã trong `.gitignore`),
  file rỗng `backend/tools/Helix.LearningAcceptance/obj/helix-backend-transfer.tar.gz`.

## 6. Quy tắc làm việc

**Commit và phân quyền**
- Làm xong thì chạy kiểm tra, **không commit** cho tới khi người dùng bảo. Commit không ghi tên Claude (không `Co-Authored-By`,
  không dòng "Generated with"). Không push nếu chưa được bảo.
- Buổi nói, roleplay, Fix it, quiz nghe và prompt rút lỗi là phần của Đại: báo phát hiện và đề xuất, hỏi người dùng trước khi sửa.
  Placement, tự học, planner và sổ là của người dùng.

**Dữ liệu và bảo mật**
- DB Supabase dùng chung cả nhóm và web thật, session pooler chỉ 15 kết nối. Mọi SQL ghi dữ liệu, đổi schema, grant hay RLS đều phải
  được người dùng đồng ý cho từng lần. Đọc DB thì hỏi trước, dùng phiên `READ ONLY`, chỉ lấy tên và số đếm, không đọc nội dung câu hay
  câu học sinh nói. Schema chỉ đổi qua EF Core migration. Unit test không dùng DB thật.
- Không in giá trị bí mật. Script đọc `Gemini__ApiKey` và `ConnectionStrings__DefaultConnection` từ `backend/.env` mà không in ra.
  Không commit `.env`.
- Hỏi trước khi gửi dữ liệu dự án hay học sinh ra dịch vụ ngoài. Thử Gemini thì dùng dữ liệu giả.

**Kiểm tra trên máy**
- Người dùng đang chạy `dotnet watch` (API cổng 5250) và Vite (5173): không tắt. Build và test với `-c Rehearsal`, ví dụ từ `backend/`:
  `dotnet test tests/Helix.UnitTests -c Rehearsal` (mốc hiện tại 6202 test qua).
- Tool nghiệm thu: `dotnet run --project backend/tools/Helix.LearningAcceptance -c Rehearsal -- --verify` trên PostgreSQL tạm, không
  trỏ vào DB chung (xem README của tool).
- Frontend: `npm run typecheck`, eslint các file đã sửa, `npm run test:i18n` trước mỗi commit, `npm run test:learning-hub` khi đụng Hub.

**Giao diện**
- Giữ thiết kế đã duyệt: token và primitive dùng chung, chữ tiếng Anh qua i18n en/vi, đủ 4 theme.
- Không dùng icon `Sparkles`, `Wand2`, `WandSparkles`. Không đổi font, token, dependency hay UI dùng chung nếu chưa được yêu cầu.
- Không thêm chuỗi i18n mới khi người dùng chưa đồng ý (`en.json`, `vi.json` đang được người dùng sửa).

**Code và báo cáo**
- Viết test trước (TDD), xUnit + Moq, tên `Method_Scenario_ExpectedResult`, theo mẫu test lân cận. Chạy lại riêng test hỏng khi sửa.
- Giữ kiểu xuống dòng của từng file: phần lớn file trên máy là CRLF, một số là LF.
- Xong mỗi lát thì cập nhật dòng tương ứng ở mục 5 của tài liệu kế hoạch, kèm ngày.
- Báo trung thực: đã chạy kiểm tra gì, kết quả ra sao, chưa kiểm được gì. Giải thích quyết định bằng lời dễ hiểu, có ví dụ.

## 7. Bước đầu tiên

Lát 3.1 đã làm xong nhưng chưa commit. Đọc theo mục 2 và ghi chú lát 3.1 trong tài liệu kế hoạch, rồi:
- hỏi người dùng có thử 3.1 trên app trước khi commit không, và chia commit thế nào (phần frontend phải tách khỏi phần người dùng đang
  sửa dở);
- đề xuất cách làm lát 3.2 (phiên ôn trên hạ tầng tự học, hoặc giữ endpoint cũ, theo D5) và các câu hỏi cần người dùng quyết.

Chờ người dùng đồng ý rồi mới sửa code hay commit.
