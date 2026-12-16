# Bàn giao: Cơ chế Hồ sơ năng lực, sau GĐ3, chuẩn bị GĐ4

Bạn tiếp tục công việc trên dự án HELIX (nền tảng học tiếng Anh, .NET 10 + React 19). Người dùng nói tiếng Việt: trả lời bằng tiếng Việt,
giữ nguyên tên code bằng tiếng Anh. **Chưa viết code ngay.** Đọc dự án theo mục 2, báo lại những gì bạn hiểu, hỏi các việc đang chờ
quyết ở mục 4 (việc 1 trước), đề xuất cách làm lát 4.1, rồi chờ người dùng đồng ý.

## 1. Nơi làm việc

- Repo: `c:\Users\ASUS\OneDrive\Máy tính\Workspace\CapstoneProject\helix`. Làm thẳng trên checkout chính, **không** tạo worktree
  (người dùng dặn; worktree cũ trong `.claude/worktrees` đã gỡ).
- Nhánh `feature/de180869/personalised-learning`. `origin` dừng ở `35d1d93b` (GĐ1, GĐ2, đã push). Trên máy có thêm **7 commit chưa
  push**, HEAD `5a6362df`:

  | Commit | Nội dung |
  |---|---|
  | `1d9b3ea6` | feat(learning): gợi ý ôn một chủ điểm hay sai (lát 3.1, planner) |
  | `ff4772c1` | feat(daily-plan): bước ôn chủ điểm là bước viết của kế hoạch hôm nay (3.1) |
  | `d41f129f` | feat(learning): mở bài ôn lỗi sai và tự học theo một chủ điểm (3.1) |
  | `c0dce3a2` | docs: ghi lát 3.1 vào tài liệu kế hoạch |
  | `f5a288e1` | feat(self-study): Hub giữ một bộ đang mở dở cho nút "Làm tiếp" (`leave-open?keepRecent=true`) |
  | `51edee6f` | feat(student): thiết kế lại Tổng quan và Trung tâm học tập (của người dùng, kèm phần giao diện 3.1) |
  | `5a6362df` | feat(self-study): bỏ trang `SelfStudyHome` cũ, Hub là nơi chọn bài, lịch sử thành ngăn kéo |

  Chưa có PR, chưa merge vào main (web thật vẫn chạy main).
- **GĐ3 lát 3.2, 3.3 và việc nhỏ: xong, chưa commit (2026-12-12).** 38 file (29 sửa, 9 mới):
  - Backend 3.2 (chấm từng câu ôn trên server). Mới: `Contracts/Services/IWorkoutFirstAnswers.cs`,
    `Features/AiPractice/Command/CheckWorkoutAnswerCommand.cs`, `Features/AiPractice/Common/WorkoutAnswers.cs`,
    `Helix.Infrastructure/Services/WorkoutFirstAnswers.cs`. Sửa: `StudentAiPracticeController.cs`, `IWorkoutAnswerKeyProtector.cs`,
    `GenerateMistakeWorkoutCommand.cs`, `SubmitWorkoutResultsCommand.cs`, `AiPracticeDtos.cs`, `DependencyInjection.cs`,
    `WorkoutAnswerKeyProtector.cs`.
  - Backend 3.3 (nháp AI nhắm chủ điểm nói sai). Sửa: `ISelfStudyAiServices.cs`, `LearningCompanion/LearningTopics.cs`,
    `SelfStudy/Ai/RunSelfStudyAiJobCommand.cs`, `SelfStudyAiGate.cs`, `SelfStudyAiTrigger.cs`, `Helix.Infrastructure/Services/SelfStudyAiContent.cs`.
  - Test: mới `CheckWorkoutAnswerCommandTests.cs`, `WorkoutFirstAnswersTests.cs`, `SelfStudyAiFocusTests.cs`,
    `TestSupport/FakeWorkoutFirstAnswers.cs`; sửa `GenerateMistakeWorkoutCommandTests.cs`, `SubmitWorkoutResultsCommandTests.cs`,
    `SelfStudyAiServicesTests.cs`.
  - Tool nghiệm thu: `backend/tools/Helix.LearningAcceptance/Program.cs`, `README.md` (kịch bản 1).
  - Frontend (dưới `frontend/src/`): mới `app/AppCrashScreen.tsx`; sửa `main.tsx`, `features/student/ai-practice/types/index.ts`,
    `ai-practice/api/aiPracticeApi.ts`, `ai-practice/components/hub/VoyageJourneyCard.tsx` (chỉ một chỗ: nhãn "Ôn"),
    `self-study/components/MistakeReview.tsx`, `self-study/components/StartingSet.tsx`, `self-study/hooks/useMistakeWorkout.ts`,
    `shared/i18n/locales/en.json`, `vi.json`; và `frontend/scripts/learning-hub.browser.mjs`.
  - Docs: `docs/development/learning-profile-mechanism-plan.md` (mục 3.8, bảng GĐ3, ghi chú 3.2, 3.3, 3.4, việc nhỏ, kiểm chứng,
    ghi chú GĐ4, D3, mục 7).
- Ngoài 38 file trên, `backend/`, `frontend/src`, `frontend/scripts` và `docs/` không còn thay đổi nào chưa commit (kiểm lúc 22:25
  ngày 12/12). Người dùng hay sửa giao diện song song bằng công cụ khác: luôn đọc lại file ngay trước khi sửa.
- Các file bàn giao (`learning-profile-gd2-handoff.md`, `-gd3-handoff.md`, `-slice-3.2-handoff.md` và file này) cố ý để ngoài git.
- Xuống dòng: 7 file backend trên máy là CRLF (`StudentAiPracticeController.cs`, `GenerateMistakeWorkoutCommand.cs`, `AiPracticeDtos.cs`,
  `RunSelfStudyAiJobCommand.cs`, `DependencyInjection.cs`, `SelfStudyAiContent.cs`, `GenerateMistakeWorkoutCommandTests.cs`), còn lại LF.
  `en.json` trong working copy là CRLF. Git trên máy chạy với `-c core.autocrlf=true -c core.fileMode=false` thì `diff` mới sạch.

## 2. Đọc trước khi làm (bắt buộc, theo thứ tự)

1. `AGENTS.md`, `.agents/skills/backend/SKILL.md`, `.agents/skills/testing/SKILL.md`. Đụng giao diện thì đọc thêm
   `docs/development/frontend/frontend.md` và `.agents/skills/frontend/SKILL.md`.
2. `docs/development/learning-profile-mechanism-plan.md`: mục 3.9 (ảnh chụp học tập), mục 5 (bảng GĐ3, các ghi chú 3.2–3.4, "Việc nhỏ
   đi kèm", "Kiểm chứng GĐ3", bảng GĐ4 và "Ghi chú cho GĐ4"), mục 6 (D1, D3, D5, D8), mục 7 (nghiệm thu).
3. `git -c core.autocrlf=true status` và `diff` của 38 file ở mục 1.
4. Code cho GĐ4:
   - Những gì Hub, Tổng quan và Hồ sơ đang đọc riêng lẻ. Khóa cache hiện có (kiểm lại): `["self-study","overview"]`,
     `["self-study","daily-plan"]`, `["ai-practice","context"]`, `["adaptive-placement","availability"]`, `["student","learning-profile"]`,
     tóm tắt năng lực (`api/student/proficiency-summary`, `proficiency/useProficiencySummary.ts`).
   - Backend: `LearningCompanion/Recommendations/` (`GetStudentRecommendationsQuery`, `RecommendationInputReader`, `RecommendationPlanner`),
     `LearningCompanion/DailyPlan/DailyPlanQueries.cs`, `LearningCompanion/WeakTopicReader.cs`, phần trạng thái kỹ năng và mức luyện
     (`SelfStudy/SelfStudyLevels.cs`, `SelfStudyScoring`), trạng thái placement, chuỗi ngày học.
   - Đo lần đi về DB: `backend/tools/Helix.CatalogAcceptance` (bộ `--native`) và README của nó.
5. Sau khi đọc, báo lại người dùng theo mục 7.

## 3. Tiến độ

**GĐ1 "Vá luồng cập nhật" và GĐ2 "Chủ điểm chung": xong, đã push.**

**GĐ3 "Planner v2 và phiên ôn":**

| Lát | Trạng thái |
|---|---|
| 3.1 Gợi ý ôn theo chủ điểm | Đã commit (4 commit đầu ở mục 1), chưa push |
| 3.2 Phiên ôn | Xong, chưa commit. Theo nhánh dự phòng của D5 (người dùng chốt): giữ endpoint riêng, không gộp vào phiên tự học |
| 3.3 Tự học và nháp AI theo chủ điểm | Xong bản thu nhỏ, chưa commit (người dùng chốt) |
| 3.4 Câu AI chưa duyệt | Bỏ (người dùng chốt): D3 đổi thành "tính cho mức luyện, không tính cho hồ sơ" |

**3.2 đã làm:**
- Vì sao không gộp vào phiên tự học: bảng `self_study_items` bắt buộc khóa ngoại tới câu ngân hàng, mà câu ôn do AI viết không lưu vào
  ngân hàng. Gộp cần migration và đổi cách chấm của tự học.
- `POST workout/mistakes`: bộ câu gửi xuống trình duyệt **không còn** `acceptedAnswers` và `explanation` (kiểu `AiReviewQuestionDto`).
  Đáp án và lời giải nằm trong khóa mã hóa (`WorkoutAnswerKey`, sống 6 giờ, gắn với học sinh, có thêm `Explanation`). Bộ câu trả thêm
  `topic` (mã, tên en, tên vi) khi được hỏi theo chủ điểm và có lỗi của chủ điểm đó.
- `POST workout/mistakes/check` (`CheckWorkoutAnswerCommand`): nhận khóa, mã câu, lựa chọn; trả đúng/sai, đáp án, lời giải. Khóa hết hạn,
  của học sinh khác, câu không có trong bộ đều trả 404. Lựa chọn **đầu tiên** của mỗi câu được nhớ (`WorkoutFirstAnswers`,
  `IMemoryCache`, sống bằng khóa); thử lại câu đã chấm vẫn trả lựa chọn đầu.
- `POST workout/submit-results`: chấm theo lựa chọn đầu đã nhớ trước, rồi mới tới lựa chọn trình duyệt gửi cho câu chưa chấm.
- Màn ôn (`MistakeReview`): gọi server cho từng câu, nút Kiểm tra chờ server, không chọn lại khi đang chấm; hiện
  "Lỗi về {chủ điểm} được đưa lên trước." (`selfStudy:review.topicFirst`).

**3.3 đã làm:** việc nền soạn nháp AI tự học (`SelfStudyAiTrigger`) đưa danh sách FOCUS: nhãn yếu ở tự học, rồi nhãn chung của các
chủ điểm học sinh hay nói sai trong kỹ năng đó (lỗi viết chưa thuộc, xếp theo số lần). `SelfStudyAiGate.FocusOf` đổi mỗi nhãn về đúng
cách viết trong danh sách nhãn được phép; `LearningTopics.GeneralLabelOf` cho nhãn chung. Prompt `self-study-writer-v6`: khi có FOCUS,
khoảng một nửa số câu viết về FOCUS, nhãn từng câu vẫn lấy từ LABELS. Phần phiên tự học theo chủ điểm đã có từ 3.1.

**Việc nhỏ (người dùng duyệt chuỗi i18n):**
- Thẻ bước kế hoạch mở bài ôn ghi "Bước 1 · Ôn" (`studentHome:hub.voyage.kindReview`).
- Router có `errorElement` (`AppCrashScreen`): lỗi khi vẽ trang hiện "Trang này vừa gặp lỗi" và nút "Tải lại trang" (`common:crash.*`).
- Sửa lỗi màn "Đang chuẩn bị bộ" có thể chờ mãi: `useMutationState` (TanStack Query 5.103) chỉ thấy thay đổi sau khi đăng ký, nên khi
  server trả lời trước lúc đó thì màn không biết. `StartingSet` dùng `useLatestStart()` đọc thẳng bộ nhớ mutation
  (`useSyncExternalStore`). `test:learning-hub` bắt được lỗi này ở cả bản HEAD.

**Nghiệm thu kịch bản 1 (mục 7 tài liệu kế hoạch):** đã có trong `Helix.LearningAcceptance` (học sinh `speak`). Tool thay bước AI của
buổi nói bằng `ScriptedSpeakingPartner` (`IAiPersonalizationService`, chỉ trong tool) và đồng hồ bằng `AcceptanceClock`
(`IDateTimeService`, tiến được 1 ngày). Hai buổi nói tự do gộp thành lỗi "Thì quá khứ" 3 lần → gợi ý `Review` đứng đầu sau placement →
ôn đúng hôm nay và ngày mai → lỗi "đã thuộc", sổ có 2 dòng Ngữ pháp và 2 dòng chủ điểm, gợi ý biến mất. Dòng Ngữ pháp không điểm vì
mỗi bài chỉ 1 câu.

**Kiểm tra đã chạy (2026-12-12):**
- Backend 6241/6241 unit test (`-c Rehearsal`), thêm 20 test viết trước, thấy đỏ rồi mới viết code.
- `Helix.LearningAcceptance --verify` qua trên PostgreSQL 16 tạm, cả 3 kịch bản. Thử phá (không tiến đồng hồ) thì kịch bản 1 báo lỗi
  đúng chỗ.
- Frontend: `typecheck`, `lint` (toàn bộ), `test:i18n` 46/46, `test:learning-hub` 18 PASS, `test:self-study` 15 PASS, `test:student`,
  `test:routes`, `build` qua. Trang lỗi thử trên trình duyệt ở en và vi, nút tải lại chạy.
- Đỏ từ trước, không liên quan: `test:proficiency` (nút làm lại placement là nút phụ khi luyện tập là bước đầu) và `test:quality`
  (5 icon `Sparkles` ở phần bài tập).
- 38 file trên máy khớp sha với bản đã kiểm.

**Chưa kiểm:**
- Chưa thử trên app thật: cần người dùng chạy lại API. Nộp bài ôn là ghi vào DB chung, nói trước với người dùng.
- Chưa đo lại `Helix.CatalogAcceptance --native` sau 3.2/3.3 (3.2 không thêm câu đọc DB; 3.3 thêm một lần đọc bộ nhớ lỗi, chỉ trong
  việc nền).
- 4 theme của trang lỗi và dòng "Lỗi về … được đưa lên trước" chưa chụp.

## 4. Việc đang chờ người dùng quyết

1. **Commit GĐ3 thế nào, có push không.** Đề xuất (mỗi commit phải build được khi đứng riêng, kiểm bằng build sau từng commit):
   (a) backend 3.2 và test; (b) backend 3.3 và test; (c) frontend màn ôn chấm từng câu, nhãn "Ôn", `learning-hub.browser.mjs`, chuỗi
   `topicFirst` và `kindReview`; (d) `fix(self-study)`: `StartingSet`; (e) trang lỗi của router (`AppCrashScreen`, `main.tsx`, chuỗi
   `common.crash`; tách `en.json`, `vi.json` bằng `git add -p`); (f) tool nghiệm thu kịch bản 1; (g) docs. Không ghi tên Claude.
2. **PR và merge vào main.** Web thật vẫn có lỗi trắng trang React #130 (kế hoạch có bước Nói, Nghe mà main chưa biết). Bản sửa
   `b499efd2` chỉ nằm trên nhánh này; người dùng chọn chờ merge thay vì sửa main.
3. Lựa chọn đầu của bài ôn nhớ trong bộ nhớ của API: khởi động lại API thì mất, các câu đã chấm của bộ đang làm sẽ chấm theo lựa chọn
   trình duyệt gửi. Chạy nhiều bản API cũng hỏng. Giữ vậy, hay lưu vào DB (cần migration)? Nên quyết trước khi merge.
4. Tổng quan: điểm dừng của bước ôn trên bản đồ (`home/DailyOceanQuestMap.tsx`) vẫn ghi kiểu "Grammar A1". Có thể dùng chuỗi có sẵn
   `selfStudy:reviewMistakes`, không cần chuỗi mới. File thuộc phần thiết kế lại của người dùng: hỏi trước.
5. Thẻ gợi ý `Review` trên Hub chỉ hiện khi hôm nay chưa có kế hoạch; chủ điểm "cần ôn" phát sinh giữa ngày chỉ vào kế hoạch ngày mai.
   Hồ sơ và Tổng quan chỉ lấy gợi ý mở tự học. Giữ vậy, hay hiện ở ô "Sửa lỗi của bạn" (4.2)?
6. Cảnh báo nhãn rơi vào "khác" trên màn soạn câu hỏi (cần chuỗi i18n mới). Chưa quyết từ GĐ2.
7. Về lâu dài: DB riêng cho dev. Việc của cả nhóm.

## 5. Việc tiếp theo: GĐ4 "Ảnh chụp và giao diện"

| Lát | Việc |
|---|---|
| 4.1 | `GET /api/student/learning-snapshot`: trạng thái 7 kỹ năng và mức luyện, chủ điểm cần ôn (tối đa 6, kèm số liệu), gợi ý của planner và kế hoạch hôm nay, trạng thái placement (đang mở, đang chờ, được thi lại), chuỗi ngày học. Ngân sách tối đa 6 lần đi về DB, đo bằng bộ native |
| 4.2 | Hub (ô "Sửa lỗi của bạn"), Hồ sơ, Tổng quan chuyển sang khóa cache chung `["learning-snapshot"]`; mọi hoạt động xong làm mới khóa này. Endpoint cũ giữ tới khi mọi màn đã chuyển |
| 4.3 | `MentorGrade` ghi sổ (D1 đã chốt có: loại `Final`, trọng số 1,0, không đặt mức CEFR, kỹ năng theo `SkillArea` của bài) |
| 4.4 | Dọn `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` (D8: ngừng đọc ngay; xóa cột bằng migration theo quy trình `RetainedMigrationHistory` **sau khi mọi nhánh đã gộp**) |

**Lưu ý cho GĐ4:**
- Hub là nơi duy nhất chọn bài tự học. Lịch sử bài đã làm là ngăn kéo trên Hub, tải riêng khi mở (`GET sessions`): không đưa vào ảnh
  chụp. `POST sessions/leave-open?keepRecent=true` là lệnh ghi Hub gửi một lần khi mở: giữ riêng, không gộp vào GET của ảnh chụp.
- Ngân sách chặt: "hôm nay học gì" đã 6 lần đi về, đọc kế hoạch lần đầu trong ngày 9 (lập và lưu kế hoạch). Đo trước từng phần, rồi
  đề xuất cách gộp (câu `UNION ALL`, đọc chung dòng học sinh) cho người dùng duyệt trước khi viết. Có thể cần ngân sách riêng cho lần
  đầu trong ngày.
- `RefreshAsync` thêm 4–5 lần đi về DB vào các endpoint nộp bài: đo trong 4.1.
- Câu SQL gộp bằng `Concat`: unit test chạy trong bộ nhớ nên không bắt được lỗi dịch SQL; kiểm trên PostgreSQL thật.
- Màn đổi sang ảnh chụp phải giữ đúng hành vi của các test giao diện hiện có (`test:learning-hub`, `test:self-study`, `test:student`,
  `test:learning:live`, `test:proficiency`).

**Chỗ hở đã biết, chưa sửa:**
- web main gặp kế hoạch có bước ôn sẽ hiện chữ thô `reasons.RecurringMistake`, bỏ qua `Target` (người dùng chấp nhận);
- hai lần nộp đúng cùng một bộ ôn cùng lúc có thể khiến lần sau lỗi 500 (hiếm);
- bắt đầu phiên tự học trung bình 2,5 s, chậm nhất 6,7 s, do DB;
- bản main ghi bộ nhớ lỗi thì làm mất `SeenAt`;
- tool `backend/tools/Helix.SelfStudyAiGate` còn prompt riêng dùng `EXISTING_LABELS`, chưa theo v6;
- `WorkerHeartbeatTests.AiFeedbackWorker_ReportsEachSubmission_WhileItsQueueIsStillFull` thỉnh thoảng quá thời gian khi chạy cả bộ.

## 6. Quy tắc làm việc

**Commit và phân quyền**
- Làm xong thì chạy kiểm tra, **không commit** cho tới khi người dùng bảo. Commit không ghi tên Claude (không `Co-Authored-By`,
  không dòng "Generated with"). Không push nếu chưa được bảo. Làm thẳng trên nhánh, không dùng worktree.
- Buổi nói, roleplay, Fix it, quiz nghe và prompt rút lỗi là phần của Đại: báo phát hiện và đề xuất, hỏi người dùng trước khi sửa.
  Placement, tự học, bài ôn lỗi sai, planner, sổ và ảnh chụp là của người dùng.

**Dữ liệu và bảo mật**
- DB Supabase dùng chung cả nhóm và web thật, session pooler chỉ 15 kết nối. Mọi SQL ghi dữ liệu, đổi schema, grant hay RLS đều phải
  được người dùng đồng ý cho từng lần, chạy trong một giao dịch có kiểm tra số dòng. Đọc DB thì hỏi trước, dùng phiên `READ ONLY`, chỉ
  lấy tên và số đếm, không đọc nội dung câu hay câu học sinh nói. Schema chỉ đổi qua EF Core migration. Unit test không dùng DB thật.
- Không in giá trị bí mật. Script đọc `ConnectionStrings__DefaultConnection` (và `Gemini__ApiKey` nếu cần) từ `backend/.env` mà không
  in ra. Không commit `.env`.
- Hỏi trước khi gửi dữ liệu dự án hay học sinh ra dịch vụ ngoài. Thử Gemini riêng thì dùng dữ liệu giả.

**Kiểm tra trên máy**
- Người dùng chạy API (cổng 5250) và Vite (5173) ngoài app: không tắt, không tự khởi động lại. Đổi backend xong thì nhờ người dùng chạy
  lại API.
- Build và test với `-c Rehearsal`, ví dụ từ `backend/`: `dotnet test tests/Helix.UnitTests -c Rehearsal` (mốc hiện tại 6241 test qua).
  Test đỏ thì chỉ chạy lại test đỏ trong lúc sửa.
- Ngân sách lần đi về DB: dựng cụm PostgreSQL tạm theo `backend/tools/Helix.CatalogAcceptance/README.md`, chạy
  `dotnet run --project backend/tools/Helix.CatalogAcceptance -c Rehearsal -- --native` (hơn 10 phút, chạy nền). Nếu chế độ tự động
  chặn việc dựng cụm tạm thì báo người dùng, đừng lách.
- `Helix.LearningAcceptance --verify` chạy trên cụm tạm qua file env riêng truyền bằng `HELIX_ACCEPTANCE_ENV`; không trỏ vào DB chung.
  Xong thì dừng và xóa cụm tạm.
- Frontend: `npm run typecheck`, `npm run lint`, `npm run test:i18n` trước mỗi commit, `npm run test:learning-hub` khi đụng Hub,
  `test:self-study` khi đụng tự học. Prettier: chỉ sửa dòng mình viết (vài file của người dùng đang lệch prettier).

**Giao diện**
- Giữ thiết kế đã duyệt (bố cục phẳng, viền 1px, một nút đậm duy nhất trên Hub): token và primitive dùng chung, chữ qua i18n en/vi,
  đủ 4 theme.
- Không dùng icon `Sparkles`, `Wand2`, `WandSparkles`. Không đổi font, token, dependency hay UI dùng chung nếu chưa được yêu cầu.
- Không thêm chuỗi i18n mới khi người dùng chưa đồng ý cho từng việc.

**Code và báo cáo**
- Viết test trước (TDD), xUnit + Moq, tên `Method_Scenario_ExpectedResult`, theo mẫu test lân cận. Thử phá code để chắc test bắt được.
- Giữ kiểu xuống dòng của từng file (mục 1).
- Xong mỗi lát thì cập nhật dòng tương ứng ở mục 5 của tài liệu kế hoạch, kèm ngày, và ghi chú lát.
- Báo trung thực: đã chạy kiểm tra gì, kết quả ra sao, chưa kiểm được gì. Giải thích quyết định bằng lời dễ hiểu, có ví dụ.

## 7. Bước đầu tiên

Đọc theo mục 2, rồi gửi người dùng:
- tóm tắt ngắn GĐ3 đã làm gì và đã kiểm thế nào;
- hỏi việc 1 ở mục 4 (commit GĐ3, chia nhóm, có push không), rồi việc 2 và 3; các việc 4–6 hỏi gọn;
- đề xuất cách làm lát 4.1: ảnh chụp gồm những phần nào, đọc từ đâu, số lần đi về DB dự kiến cho từng phần, cách đo, test;
- các câu hỏi cần người dùng quyết.

Chờ người dùng đồng ý rồi mới sửa code hay commit.
