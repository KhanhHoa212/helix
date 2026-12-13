# GĐ4 "Ảnh chụp và giao diện": kế hoạch hoàn chỉnh

> Viết 2026-12-13, đọc từ code nhánh `feature/de180869/personalised-learning` (HEAD `3de5eb95` cộng phần H8/H10 chưa commit).
> Thuộc [learning-profile-mechanism-plan.md](learning-profile-mechanism-plan.md), mục 5. Chưa làm lát nào. Số lần đi về DB ghi
> "ước tính" là đọc từ code, chưa đo.

## 0. GĐ4 để làm gì

GĐ1–3 làm cho **dữ liệu** đúng: mọi hoạt động có chấm điểm ghi vào sổ, lỗi nói và câu tự học dùng chung chủ điểm, planner gợi ý ôn
theo chủ điểm. GĐ4 làm cho **cách đọc** đúng và đủ nguồn:

1. Hub, Tổng quan và Hồ sơ đọc "học sinh đang ở đâu" từ **một** endpoint và **một** khóa cache, nên ba màn luôn nói cùng một điều.
2. Bài lớp do máy chấm được tính vào hồ sơ theo chủ điểm của từng câu (D1 đổi ngày 2026-12-13).
3. Dọn những gì không còn ai ghi.

Ví dụ học sinh nhìn thấy sau GĐ4: làm xong bài ôn "Thì quá khứ" ở Hub, quay về Tổng quan thì thẻ kế hoạch đã đánh dấu xong, Hồ sơ không
còn ghi "cần ôn". Mentor trả bài lớp có 4 câu thì quá khứ, học sinh sai 3: ngày mai planner gợi ý ôn "Thì quá khứ" kèm lý do.

## 1. Hiện trạng (đã kiểm trong code)

**Mỗi màn tự ghép nhiều truy vấn:**

| Màn | Truy vấn phần "học sinh đang ở đâu" | Truy vấn riêng của màn |
|---|---|---|
| Tổng quan (`StudentDashboardPage`) | `self-study/recommendations`, `self-study/daily-plan`, `ai-practice/context`, `adaptive-placement/availability` | `student/overview` (lớp, bài tập), kết quả quiz nghe, lịch sử chính tả |
| Hub (`AiPracticeHubView`, `AiPracticePage`) | `recommendations`, `daily-plan`, `context`, `availability` | danh sách phiên tự học, video nghe, `student-pond` |
| Hồ sơ (`ProficiencyProfilePage`) | `recommendations`, `daily-plan`, `context`, `availability` | lịch sử placement (phân trang), nhận xét AI (`proficiency-summary`) |

Khóa cache `["self-study","overview"]` là endpoint `recommendations`.

**Phía server mỗi endpoint tự đọc lại cùng dữ liệu.** Dòng `student_ai_memories` bị đọc ở `recommendations`, `context` và `daily-plan`;
kết quả placement bị đọc ở `recommendations`, `context` và `availability`.

| Endpoint | Lần đi về DB | Nguồn số |
|---|---|---|
| `recommendations` ("hôm nay học gì") | 6 | đo bằng bộ native, ngân sách 6 |
| `daily-plan`, lần đầu trong ngày (lập và lưu) | 9 | đo, ngân sách 9 |
| `daily-plan`, các lần sau | 3 | đo, ngân sách 3 |
| `context` | khoảng 4–5 | ước tính: dòng học sinh, ngày học, kết quả placement, kiểm schema |
| `availability` | khoảng 2–4 | ước tính |

Một lần mở Tổng quan khoảng 15–18 lần đi về DB cho riêng phần này. DB dùng chung chỉ có 15 kết nối.

**Làm mới cache rải rác:** 21 file frontend tự gọi `invalidateQueries` với các khóa khác nhau. Sau một hoạt động, màn nào quên khóa nào
thì hiện số cũ.

**Bài lớp:** bài nhập từ file (`AssignmentExercise.DraftJson`) có từng câu với loại câu. Server chấm các câu `SingleChoice`,
`MultipleChoice`, `TrueFalse`, `ShortAnswer` (`ExerciseRules.Evaluate`); `Essay`, `FillBlank` do mentor chấm. Câu không có chủ điểm, chỉ
cả bài có `SkillArea`. Điểm mentor chưa vào sổ. Cột `source` của sổ không có ràng buộc CHECK.

**Đã làm trước (2026-12-13, chưa commit):** H8 (ẩn Writing khỏi Hồ sơ) và phần "ngừng đọc" của D8 (xem ghi chú trong kế hoạch chính).

## 2. Các lát

| Lát | Việc | Phụ thuộc | Migration |
|---|---|---|---|
| 4.1 | Endpoint `GET /api/student/learning-snapshot` và đo lần đi về DB | Không | Không |
| 4.2 | Hub, Tổng quan, Hồ sơ chuyển sang ảnh chụp; một chỗ làm mới cache; sửa test giao diện đỏ | 4.1 | Không |
| 4.3 | Bài lớp: gắn chủ điểm tự động cho từng câu, ghi sổ khi mentor trả bài | Không (làm song song với 4.1–4.2 được) | **Có** (bảng nhãn câu) |
| 4.4 | Xóa cột `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` | Sau khi mọi nhánh đã gộp vào main | **Có** |
| 4.5 | Planner chọn cả bước giao tiếp của kế hoạch ngày (H6) | 4.1; cần Đại đồng ý | Không |

Thứ tự đề xuất: 4.1 → 4.2, xen 4.3 khi chờ duyệt; 4.5 sau khi hỏi Đại; 4.4 cuối cùng.

### 4.1 Ảnh chụp học tập

**Trả về** (một DTO `LearningSnapshotDto`):

| Phần | Nội dung | Lấy từ (code hiện có) |
|---|---|---|
| `skills` | 7 kỹ năng: trạng thái (`NoData`…`Solid`), điểm, độ tin cậy, mức đo và mức đang chờ, nguồn, ngày đo; với Ngữ pháp, Từ vựng, Đọc thêm mức luyện, tiến độ lên mức, có đủ câu không, phiên đang mở | `SkillMasteryJson` (`LearningStateReader`), `SelfStudySkillDto` của `recommendations` |
| `reviewTopics` | Tối đa 6 chủ điểm "cần ôn", xếp theo ưu tiên: mã, tên en/vi, kỹ năng, số lần nói sai 30 ngày, số câu, số câu sai, lần gần nhất, nơi mở | `WeakTopicReader` (cùng câu `UNION ALL` planner đã đọc) |
| `recommendations` | Gợi ý của planner (như `recommendations.items`) | `RecommendationPlanner` |
| `dailyPlan` | Kế hoạch hôm nay, bước nào xong, bước tiếp theo | `DailyPlanQueries` |
| `placement` | Mức hiện tại, mức mới nhất, đang giữ mức, bài đang làm dở (id, hết hạn), được thi lại lúc nào, kết quả mới nhất | `CurrentLevels`, `availability` |
| `streak` | Chuỗi ngày học, các ngày học trong tuần | `GetStudentAiContextQueryHandler.StudyMoments` |
| `openMistakeCount`, `aiEnabled`, `generatedAt` | Như hiện có | `recommendations` |

**Không đưa vào** (giữ endpoint riêng, tải khi cần): lịch sử tự học (ngăn kéo Hub), lịch sử placement (phân trang), nhận xét AI
(`proficiency-summary`, gọi Gemini), video nghe, ao cá, lớp và bài tập của Tổng quan, mục tiêu học tập (form ở Hồ sơ). Lệnh ghi
`sessions/leave-open?keepRecent=true` giữ riêng.

**Cách đọc:** một handler `GetLearningSnapshotQuery` dùng lại các phần đã có, không viết lại luật:
- Câu đầu: dòng học sinh, dòng `student_ai_memories`, mục tiêu học tập, kế hoạch hôm nay đã lưu, bài placement đang làm dở và kỳ placement
  có điểm gần nhất (đọc một lần, đưa cho mọi phần).
- Câu `UNION ALL` của `WeakTopicReader` (đã có).
- Ngày học (`StudyMoments`, đã là một câu).
- Kho câu (đủ câu cho từng kỹ năng, đã có trong `recommendations`).
- Lần đầu trong ngày: thêm phần lập và lưu kế hoạch như hiện nay.

**Ngân sách:** tài liệu gốc ghi tối đa 6 lần đi về DB. Riêng `recommendations` đã là 6, nên 6 chỉ đạt được nếu gộp thêm câu. Làm theo hai
bước:
- 4.1a: viết handler bằng cách ghép các phần có sẵn, đo trên PostgreSQL tạm (bộ `--native`): đọc thường, lần đầu trong ngày, học sinh
  chưa có dữ liệu.
- 4.1b: gộp câu đọc trùng; đề xuất ngân sách cuối cho bạn duyệt. Mục tiêu: đọc thường ≤ 7, lần đầu trong ngày ≤ 10 (hiện tổng cộng
  khoảng 15–18).

**Kiểm tra:**
- Unit test (xUnit + Moq): mỗi phần khớp với endpoint cũ trên cùng dữ liệu; học sinh mới (không có bộ nhớ, không placement); học sinh có
  bài placement dở; kế hoạch chưa lập; chủ điểm "cần ôn" quá 6 thì cắt; không phải học sinh thì 403.
- Bộ native: đo và chặn theo ngân sách; câu SQL gộp chạy trên PostgreSQL thật (unit test chạy trong bộ nhớ nên không bắt được lỗi dịch SQL).
- `Helix.LearningAcceptance --verify`: kịch bản 1 đọc thêm ảnh chụp và kiểm ảnh chụp đổi theo (chủ điểm vào rồi ra khỏi `reviewTopics`).

**Kết quả 4.1a (2026-12-13, chưa commit):**
- Code:
  - `GetLearningSnapshotQuery` và `GET api/student/learning-snapshot` (`StudentLearningSnapshotController`, chỉ học sinh).
  - Để ảnh chụp và các endpoint cũ đọc cùng một chỗ, đã tách ra (không đổi hành vi):
    - `PlacementAvailabilityReader`: endpoint `availability` gọi nó; đọc được thêm bằng chứng placement trong cùng câu;
    - `GetStudentRecommendationsQueryHandler.ToDto`;
    - `DailyPlanReader.ReadAsync`: nhận sẵn dữ liệu planner, nên lần đầu trong ngày planner chỉ chạy một lần;
    - `RecommendationPlanner.ReviewTopics`: planner lấy chủ điểm đầu, ảnh chụp lấy tối đa 6.
- Unit test: `LearningSnapshotTests`, 10 test (khớp 3 endpoint cũ, lưu kế hoạch một lần, học sinh mới, mức từng kỹ năng, tối đa 6 chủ
  điểm, chuỗi ngày, mức nói, bằng chứng placement, chặn người không phải học sinh, controller). Đã phá code thử hai luật, test bắt được.
  Chưa có test "đang làm dở bài placement".
- Đo (`--self-study`, PostgreSQL 17 tạm):

  | Lần đọc | Lần đi về DB |
  |---|---|
  | Ảnh chụp, kế hoạch đã có | 13 |
  | Ảnh chụp, lần đầu trong ngày | 14 |
  | Bốn lần đọc nó thay thế (gợi ý 6, kế hoạch 3, ngữ cảnh AI 5, placement 5) | 19 |

  Trong API, số câu của kho đã được cache nên mỗi lần ít hơn 1. Ít lần đi về và ít kết nối hơn, **nhưng các câu chạy nối tiếp**, còn
  trình duyệt gửi bốn request cùng lúc. Với 85 ms mỗi lần đi về, ảnh chụp tốn khoảng 1,9 s, bốn request song song khoảng 0,8 s. Vì
  vậy cần 4.1b trước khi các màn chuyển sang (4.2).
- 13 câu: học sinh; `own` (bộ nhớ, placement); `skill_areas`; số câu của kho; chủ điểm (`UNION ALL`); phiên tự học; kế hoạch; bước
  đã xong hôm nay; bài placement dở; kết quả placement; cấu hình placement đang mở; mức nói; ngày học.

**Kết quả 4.1b (2026-12-13, chưa commit):**
- Gộp và cache:
  - bài placement đang dở và kết quả placement đọc trong một câu `UNION ALL` (`CurrentLevels.StandingAsync`); chỉ khi vừa chốt một bài
    hết giờ mới đọc lại kết quả;
  - cấu hình placement dùng chung được giữ 60 giây trong process (`PlacementLiveSetupCache`, đăng ký singleton). Khi admin xuất bản hay gỡ
    bài, nút "Làm bài" có thể chậm tối đa 1 phút; còn lúc bắt đầu bài thì server vẫn đọc cấu hình mới;
  - mức nói đọc chung câu với ngày học;
  - `skill_areas` và số câu của kho dùng cache có sẵn (`SelfStudyBankCache`).
- Chạy song song: sau câu đọc học sinh, ba nhóm chạy cùng lúc, mỗi nhóm một context riêng (`LearningSnapshotContexts`, mỗi context một
  scope DI): planner; kế hoạch hôm nay (chỉ chờ planner khi phải lập kế hoạch mới); placement cùng ngày học. Tối đa 3 kết nối cùng lúc,
  so với 4 request cũ. Unit test không có factory thì vẫn chạy lần lượt.
- Đo như API chạy (bộ `--self-study`, 85 ms mỗi lần đi về, 3 lần chạy):

  | Lần đọc | Lần đi về DB | Thời gian |
  |---|---|---|
  | Ảnh chụp, kế hoạch đã có | 8 | 500–680 ms |
  | Bốn request cũ gửi cùng lúc | 13 | 500–625 ms |
  | Ảnh chụp, lần đầu trong ngày | 9 | ~820 ms |

  Mỗi câu SQL chỉ tốn 1–5 ms trên DB, còn lại là độ trễ mạng. Bộ đo tắt pooling nên số thời gian trên máy này dao động; số lần đi về mới là
  số đáng tin. **Ngân sách chặn trong bộ đo: ≤ 8 lần, lần đầu trong ngày ≤ 9.**
- Kiểm:
  - unit test thêm: bài placement đang dở, mức nói cùng chuỗi ngày, cache cấu hình (2 test), đường chạy song song cho kết quả giống hệt và
    trả đủ context;
  - `Helix.LearningAcceptance --verify` (chạy trên cụm tạm): kịch bản 1 đọc ảnh chụp qua API thật, chủ điểm "Thì quá khứ" đứng đầu, gợi ý
    giống Hub, rồi biến mất sau khi đã thuộc.

### 4.2 Ba màn chuyển sang ảnh chụp

- Hook `useLearningSnapshot()` với khóa `["learning-snapshot"]`; Hub, Tổng quan, Hồ sơ đọc từ đó thay cho 4 truy vấn cũ.
- Một hàm `refreshLearning(queryClient)` làm mới khóa này (và khóa cũ còn dùng ở màn khác). Gọi sau mọi hoạt động: xong bộ tự học, nộp bài
  ôn, kết thúc buổi nói, Fix it, quiz nghe, xong placement, đổi mục tiêu ngày, sửa mục tiêu học tập. Bài lớp được trả: làm mới khi nhận
  thông báo `GradeReturned`.
- Hub: ô "Sửa lỗi của bạn" lấy từ `reviewTopics` (tên chủ điểm, lý do bằng số, nút mở bài ôn hoặc tự học theo chủ điểm). Đây là chỗ hiện
  chủ điểm "cần ôn" phát sinh giữa ngày (kế hoạch giữ nguyên cả ngày). Cần chuỗi i18n mới: hỏi bạn duyệt trước.
- Tổng quan: điểm dừng của bước ôn trên bản đồ (`home/DailyOceanQuestMap.tsx`) ghi tên chủ điểm thay cho "Grammar A1", dùng chuỗi có sẵn
  `selfStudy:reviewMistakes`. File thuộc phần thiết kế lại của bạn: hỏi trước khi sửa.
- Giữ nguyên thiết kế đã duyệt (bố cục phẳng, viền 1px, một nút đậm trên Hub), đủ 4 theme.
- Endpoint cũ (`recommendations`, `daily-plan`, `context`, `availability`) giữ lại: màn luyện nói, quiz nghe, prompt AI và web main vẫn dùng.
- **Kiểm tra:** `typecheck`, `lint`, `test:i18n`, `test:learning-hub`, `test:self-study`, `test:student`; sửa hai test đang đỏ từ trước
  (`test:proficiency`: nút làm lại placement; `test:learning:live`: kịch bản viết trước đợt đổi giao diện 08/12) để chúng thành nghiệm thu
  của 4.2. Thêm kịch bản: làm xong một hoạt động thì cả ba màn đổi cùng lúc. Thử trên app với student1; chụp 4 theme.

**Kết quả 4.2 (2026-12-13, chưa commit):**
- `features/student/learning-snapshot/`: `useLearningSnapshot()` (khóa `["learning-snapshot"]`) và `learningSnapshotApi`.
  - Mỗi lần đọc, hook điền các phần của ảnh chụp vào các khóa cũ (`["self-study","overview"]`, `["self-study","daily-plan"]`,
    `["adaptive-placement","availability"]`). Nhờ vậy component con và màn khác thấy cùng số liệu mà không gọi lại; làm theo mẫu
    `seedClassCaches` đang có.
  - Khi một màn đang hiện ảnh chụp, bất kỳ khóa học tập cũ nào bị đánh dấu cần tải lại (kể cả `["ai-practice","context"]`) thì ảnh
    chụp cũng được tải lại. Một loạt đánh dấu cùng lúc chỉ gây một lần tải. Vì vậy các hoạt động (tự học, ôn lỗi, nói, Fix it, quiz
    nghe, placement, mục tiêu) không phải sửa gì; không đụng file của Đại.
  - Ảnh chụp được đọc lại mỗi lần vào màn, như kế hoạch hôm nay trước đây.
- Ba màn: Tổng quan, Hub (`AiPracticeHubView`), Hồ sơ dùng ảnh chụp thay cho 4 truy vấn cũ. Hub vẫn đọc ngữ cảnh AI riêng, vì trang
  luyện AI cần nó cho cuộc gọi. `DailyGoalPicker` nhận `plan` từ màn nên không tự gọi lại. Đổi mục tiêu ngày thì cập nhật luôn kế
  hoạch trong ảnh chụp.
- Chịu lỗi từng phần (backend): placement lỗi thì `placement: null`, màn báo "chưa xem được placement" và vẫn hiện phần còn lại; kế
  hoạch lỗi thì "chưa có kế hoạch". Giống hành vi khi mỗi phần còn là một request riêng.
- Ô "Sửa lỗi của bạn" (thêm sau khi bạn duyệt chuỗi, 2026-12-13): `hub/FixMistakesCard.tsx`, cột trái ngay dưới thẻ hôm nay. Mỗi dòng
  ghi tên chủ điểm và số liệu (chuỗi `selfStudy:reviewCounts` có sẵn) với chữ "Bắt đầu" nhạt. Chủ điểm có lỗi nói mở bài ôn với chủ điểm
  đó trước, còn lại mở bộ tự học của chủ điểm. Không có chủ điểm thì không hiện ô. Hub vẫn chỉ có một nút đậm. Hai chuỗi mới:
  `studentHome:hub.fixMistakesTitle`, `studentHome:hub.fixMistakesSubtitle`. Đã chụp 4 theme và mobile (`test:learning-hub`, 19 PASS).
- **Chưa làm:** điểm dừng ôn trên bản đồ (`DailyOceanQuestMap.tsx`): file của bạn, cần hỏi.
- Bộ kiểm:
  - `scripts/learning-snapshot-mock.mjs` ghép ảnh chụp từ các endpoint cũ mà mỗi bộ kiểm đang giả lập; nối vào learning-hub,
    proficiency, self-study, home-long-labels;
  - **`test:proficiency` và `test:learning:live` hết đỏ:** cách nhận biết nút chính (từ đợt đổi giao diện, nút phụ là `bg-surface`), chữ
    trên Hub mới, kế hoạch nhiều kỹ năng;
  - thêm kịch bản trực tiếp: làm xong một bộ tự học thì Tổng quan cũng đánh dấu xong như Hub.
- Kiểm đã chạy:
  - `typecheck` sạch, trừ `SelfStudyHome.tsx` (file chưa track đang sửa song song);
  - `lint`, `test:i18n` 46/46, `vite build`;
  - `test:learning-hub` 18 PASS, `test:self-study` 15 PASS, `test:proficiency` hết, `test:student` Errors 0;
  - `test:learning:live` qua (API thật + PostgreSQL tạm; từ lúc bấm tới câu đầu 520–670 ms).
  - `test:quality` còn lỗi icon có từ trước ở hai file bài tập.
  - `home-long-labels` và `voyage-progress` cần Vite ở 5173, chưa chạy được.
  - Chưa thử với student1 trên DB chung, chưa chụp 4 theme bằng tay (không đổi style; learning-hub có chụp 4 theme).

### 4.3 Bài lớp vào sổ theo chủ điểm của từng câu

Quyết định (người dùng chốt 2026-12-13): không ghi điểm tổng của mentor; bài đã xuất bản trước đây giữ nguyên, không gắn nhãn lại; bài
từ nay được **gắn nhãn tự động**, mentor không phải làm gì.

**Gắn nhãn:**
- Một việc nền gắn chủ điểm cho các câu của bài lớp có câu hỏi **khi bài được xuất bản** (xuất bản ngay hay theo lịch). Một lần gọi
  Gemini mỗi bài: gửi đề từng câu, nhận một mã chủ điểm mỗi câu, schema khóa mã bằng `enum` sinh từ `LearningTopics` (Ngữ pháp, Từ vựng,
  Đọc). Server kiểm lại; mã lạ hay `.other` thì để trống.
- **Không sửa prompt tách câu** (luồng nhập file đã tối ưu tốc độ và độ đủ câu). Gắn nhãn lúc xuất bản còn bao luôn câu mentor tự thêm
  hoặc sửa sau khi tách.
- Nhãn lưu ở **bảng riêng** `exercise_question_topics` (mã bài, mã câu, băm nội dung câu, mã chủ điểm, model, thời điểm), không ghi vào
  `DraftJson` để không đụng bản nháp mentor đang sửa. Câu đổi nội dung (băm khác) thì gắn lại, giống cách `ExerciseQuestionFeedback`
  dùng `QuestionHash`. Cần migration: chạy trên DB chung theo quy trình đã dùng, xin bạn duyệt trước.
- Chỉ bài xuất bản sau khi tính năng chạy mới được gắn. Gemini lỗi thì thử lại ở lượt sau của việc nền; câu chưa có nhãn khi trả bài thì
  không ghi sổ. Mỗi lần gắn mở `AiUsageScope` (tính năng mới trong báo cáo AI của Admin).

**Ghi sổ khi mentor trả bài** (`ReturnGradeCommand`; không ghi lúc nộp vì học sinh còn rút hoặc nộp lại, mentor còn sửa đáp án):
- Chỉ tính câu do máy chấm và có nhãn. Nguồn mới `ClassExercise`, `SourceRef` = `exercise:{mã bài nộp}`.
- Một dòng mỗi kỹ năng (`LearningActivity.Practice`: `Provisional`, dưới 3 câu thì chỉ `Engagement`); kỹ năng lấy từ mã chủ điểm của câu,
  không từ `SkillArea` của bài (bài "Grammar & Vocabulary" tách đúng hai kỹ năng).
- Một dòng mỗi chủ điểm (`Engagement`, `DetailTag` = mã chủ điểm, chi tiết số câu đúng, sai), như bài ôn lỗi sai.
- Gọi `RefreshAsync` như các hoạt động khác. Sửa điểm sau khi trả không ghi lại (đáp án của học sinh không đổi).
- `WeakTopicReader` đọc thêm dòng chủ điểm `ClassExercise` trong câu `UNION ALL` đã có (không thêm lần đi về DB). Bỏ nguồn `MentorGrade`
  khỏi chính sách.
- Bài lớp có tính là ngày học không: đề xuất **có** (học sinh đã làm bài), thêm vào `ActivityDayCalculator.LedgerStudySources`.

**Kiểm tra:** unit test cho gắn nhãn (mã lạ, `.other`, câu đổi nội dung, Gemini lỗi), ghi sổ (chỉ câu máy chấm, câu không nhãn, tự luận,
trả lại lần hai không ghi thêm, bài cũ không ghi), `WeakTopicReader` với nguồn mới; một kịch bản trong `Helix.LearningAcceptance` (bài
lớp sai 3/4 câu một chủ điểm → chủ điểm "cần ôn"); thử Gemini bằng dữ liệu giả.

**Người liên quan:** phần nhập bài và nhận xét AI có commit của NeikEl04. Lát này không sửa code của phần đó, chỉ thêm việc nền và một
bước trong `ReturnGradeCommand`; nên báo bạn ấy.

**Kết quả 4.3 (2026-12-13, chưa commit):**
- **Gắn nhãn tự động:**
  - `ExerciseTopicTaggingWorker` (việc nền, mỗi 60 giây, có nhịp tim `exerciseTopics` trên trang giám sát) tìm bài lớp đã xuất bản từ 00:00
    ngày 13/12 (giờ Việt Nam) chưa được kiểm kể từ lần sửa cuối (`ClassExerciseTopics.PendingAsync`), rồi gửi `TagExerciseTopicsCommand`.
  - Mỗi bài một lần gọi Gemini (tối đa 60 câu một lần), chỉ gửi câu máy chấm. Schema khóa mã bằng `enum` (30 chủ điểm cụ thể của Ngữ pháp,
    Từ vựng, Đọc, cộng `none`); server kiểm lại, mã lạ, câu bị nêu hai lần hay bị bỏ sót thì để trống.
  - Câu tự luận, điền chỗ trống vẫn có dòng (không chủ điểm) để bài không bị quét lại. Câu sửa nội dung (băm khác) thì gắn lại; câu bị xóa
    thì xóa dòng. Gemini lỗi thì không lưu gì, việc nền chờ lâu dần (1, 2, 4… tối đa 60 phút) rồi thử lại.
  - Không sửa code nhập bài, xuất bản hay prompt tách câu.
  - Thử Gemini thật bằng bài giả (`gemini-3.5-flash-lite`): 1,0 s, 874 token cho 5 câu; nhãn đúng cho thì quá khứ, từ vựng mua sắm, so
    sánh hơn, câu điều kiện; câu đọc hiểu nguyên nhân được trả `none` (để trống, không gán sai).
- **Ghi sổ khi mentor trả bài** (`ReturnGradeCommandHandler` gọi `ClassExerciseEvidence` rồi `LearningActivity.RecordAsync`, cùng một lần lưu):
  nguồn mới `ClassExercise`, một dòng mỗi kỹ năng (trọng số 0,6; dưới 3 câu chỉ là `Engagement`), một dòng mỗi chủ điểm kèm số câu đúng,
  sai. Điểm tổng của mentor không vào sổ; câu chưa có nhãn, câu đã sửa sau khi gắn, câu tự luận không tính; trả lại lần nữa không ghi thêm.
- **Bỏ nguồn `MentorGrade`** khỏi chính sách và hằng số (không còn ghi được; chưa có dòng nào từng được ghi).
- `WeakTopicReader` đọc dòng chủ điểm `ClassExercise` trong cùng câu `UNION ALL` (không thêm lần đi về DB); `WeakTopic` có thêm phần
  `ClassExercise`. Bước ôn của kế hoạch ngày vẫn chỉ được đánh dấu xong bởi bài ôn lỗi sai.
- **Ngày học:** bài nộp của lớp (mọi loại, trừ bài đã rút) tính là ngày học vào ngày nộp, đọc thẳng từ `submissions` trong câu ngày học đang
  có (không đợi trả bài hay gắn nhãn).
- Frontend: thông báo `GradeReturned` làm mới ảnh chụp học tập; trang giám sát biết việc nền mới và không còn trắng trang khi gặp việc nền lạ
  (biểu tượng mặc định).
- **Migration `AddExerciseQuestionTopics`:** bảng `exercise_question_topics` (khóa duy nhất bài + câu, ràng buộc mã chủ điểm, xóa theo bài)
  và thêm `exercise_topic_tagging` vào ràng buộc `ck_ai_usage_events_feature`. Đã chạy trên PostgreSQL tạm; **đã chạy trên DB chung
  2026-12-13** (có thêm RLS và thu quyền, xem phần "Migration trên DB chung"). Trước khi chạy:
  - API (Development) vẫn chạy nhưng mỗi lần khởi động ghi log `DATABASE_SHARED_UPGRADE_REQUIRED`;
  - không gắn nhãn, không ghi sổ bài lớp (kiểm schema trước).
- Kiểm đã chạy:
  - unit 6273/6273 (21 test mới trong `ClassExerciseTopicTests`, thêm test ngày học bằng bài nộp); phá thử hai luật (băm câu, dòng chủ
    điểm) thì test đỏ;
  - `LearningAcceptance --verify` trên PostgreSQL tạm, kịch bản mới: bài xuất bản → chờ nhãn → gắn một lần → hết chờ → mentor trả qua API
    → sổ Grammar 0,25 (1/4, điểm 9/10 không tính) và dòng chủ điểm → ảnh chụp của học sinh có "Past tenses" (4 câu, sai 3) và ngày học. Lần
    chạy này còn bắt được một lỗi unit test không thấy: mốc thời gian mang offset +07:00 bị Npgsql từ chối, đã đổi sang UTC.
  - Frontend: `typecheck`, `lint`, `test:i18n` 46/46, `vite build`, `test:learning-hub` 18 PASS, `test:student` 0 lỗi.
- **Chưa làm (cần duyệt chuỗi i18n):** tên việc nền trên trang giám sát, tên và mô tả tính năng trong báo cáo AI của Admin (trang báo cáo
  bỏ qua tính năng chưa có trong danh sách, nên chưa hiện chứ không lỗi). Chưa báo NeikEl04.

### 4.4 Xóa cột không ai ghi

- Phần "ngừng đọc" đã làm (2026-12-13, chưa commit). Còn lại: xóa thuộc tính entity, cấu hình và ba cột bằng migration, cập nhật
  `RetainedMigrationHistory`.
- Chỉ làm **sau khi mọi nhánh dùng chung DB đã gộp vào main**: web main hiện vẫn đọc ba cột, xóa sớm thì main lỗi.

### 4.5 Planner chọn bước giao tiếp (H6)

- Hiện bước 2 luôn là luyện nói, bước 3 luôn là video nghe, lý do luôn "giữ phong độ" (`DailyPlanner.Build`).
- Đề xuất: có lỗi âm chưa thuộc thì bước giao tiếp là Fix it âm đó (lý do kèm số lần); kỹ năng Nghe yếu hơn Nói rõ rệt thì Nghe đứng
  trước; không có gì nổi bật thì giữ như hiện nay. Luôn đủ một bước viết và một bước giao tiếp (D4).
- Fix it và quiz nghe là phần của Đại: hỏi Đại trước. Kế hoạch đã lưu của ngày cũ không đổi.

### Rà soát cuối GĐ4 (2026-12-13, 4.1–4.3 xong, chưa commit)

**Kiểm đã chạy trên trạng thái cuối:**
- Backend unit 6273/6273.
- `--native` 26 PASS (PostgreSQL tạm): ảnh chụp 8 lần đi về DB (lần đầu trong ngày 9), so với 13 của bốn request cũ; placement v3 trung
  bình 6,6 lần đi về mỗi câu trả lời; tự học không đổi.
- `LearningAcceptance --verify` qua toàn bộ, gồm kịch bản bài lớp.
- `test:learning:live` qua (từ lúc bấm tới câu đầu 520–670 ms).
- Frontend: `typecheck` (trừ `SelfStudyHome.tsx` đang sửa song song), `lint`, `test:i18n` 46/46, `vite build`, `test:learning-hub` 18
  PASS, `test:proficiency`, `test:self-study` 15 PASS, `test:student` 0 lỗi.
- `test:quality` chỉ còn lỗi icon có từ trước ở hai file bài tập.

**Tốc độ và kết nối:**
- Ảnh chụp đọc song song, tối đa 3 kết nối cùng lúc; trước đây bốn request song song giữ 4. Mỗi câu SQL trả kết nối ngay, nên pool 5 của
  máy dev không bị kẹt.
- Trả bài có nhãn tốn thêm khoảng 4–6 lần đi về DB (đọc nhãn, đọc câu hỏi, kiểm khóa, dựng lại trạng thái kỹ năng sau khi lưu). Bài không có
  nhãn chỉ tốn một lần đọc nhỏ. Không đọc cột `PagesJson` (văn bản file nguồn) khi trả bài.
- Việc nền quét một câu SQL mỗi phút, mỗi lần gắn tối đa 5 bài.

**Còn tồn tại:**
1. ~~Chuỗi i18n chưa duyệt~~: đã duyệt và thêm 2026-12-13 (tên việc nền, dòng báo cáo AI `exercise-topic-tagging`, ô "Sửa lỗi của bạn").
2. ~~Migration chưa chạy trên DB chung~~: đã chạy 2026-12-13 sau khi bạn duyệt (xem "Migration trên DB chung" bên dưới).
3. ~~Báo cáo AI chưa có dòng riêng cho tính năng gắn nhãn~~: đã thêm vào `AI_FEATURES` (nhóm nội dung, trang `/admin/ai-reports/exercise-topic-tagging`).
4. Nếu chạy nhiều bản API cùng bật việc nền, hai bản có thể gắn cùng một bài cùng lúc: một bản lưu được, bản kia lỗi khóa duy nhất rồi lần
   sau thấy "không đổi". Tốn thêm một lần gọi Gemini, không sai dữ liệu.
5. Câu đọc hiểu có thể được Gemini trả `none` (thử thật: câu hỏi nguyên nhân). Câu đó không tính, không bị gán sai.
6. Chưa thử trên app thật với DB chung (cần migration và bạn khởi động lại API); chưa báo NeikEl04 (4.3) và Đại (4.5).
7. 4.4 chờ mọi nhánh gộp vào main; 4.5 chờ Đại đồng ý.

### Migration trên DB chung (2026-12-13)

- `20261212212131_AddExerciseQuestionTopics` là migration duy nhất còn thiếu (trước đó DB dừng ở `AddClassMessages`, 102 dòng lịch sử).
- Trước khi chạy, migration được thêm bật RLS và thu hết quyền của `PUBLIC`, `anon`, `authenticated`, `service_role` trên bảng mới và
  sequence của nó (giống `AddSelfStudy`): chỉ API .NET (chủ bảng) đọc ghi nhãn.
- Sao lưu: `C:\Users\ASUS\helix-db-backups\helix-shared-20261213-before-exercise-topics.dump` (`pg_dump -Fc`, 5 MB, 121 bảng public).
- Chạy thử trên bản khôi phục schema `public` ở cụm tạm (có ba vai trò Supabase và quyền mặc định giống thật): bản bỏ phần thu quyền bị
  kiểm tra sau từ chối và rollback; bản thật qua (0,3 s); chạy lần hai bị kiểm tra trước từ chối. Đã xóa CSDL chạy thử và ba vai trò.
- Chạy thật: một transaction `REPEATABLE READ`, `lock_timeout` 5 s, cùng file đã chạy thử; kiểm tra trước và sau đều qua (lịch sử
  102 → 103, số dòng các bảng cũ không đổi). Phiên đọc mới xác nhận: bảng rỗng, RLS bật, `anon`/`authenticated` không có quyền, chỉ mục
  duy nhất có, ràng buộc `ck_ai_usage_events_feature` có `exercise_topic_tagging`.
- Chưa có bài nào xuất bản từ 13/12 nên việc nền chưa có gì để gắn. API dev không cần khởi động lại để thấy bảng (kiểm tra schema không
  nhớ câu trả lời "chưa có"), nhưng log `DATABASE_SHARED_UPGRADE_REQUIRED` chỉ hết ở lần khởi động sau.

### Sửa sau khi thử trên app (2026-12-13, chưa commit)

- **Tách câu hỏi từ file (bài tập lớp và nhập tài liệu vào ngân hàng câu hỏi):** file dài hơn 2.500 ký tự được chia phần cho AI đọc
  song song tại các tiêu đề mục; quy tắc số La Mã coi dòng phương án `C. ...`/`c) ...` là tiêu đề nên cắt câu hỏi làm đôi, AI trả
  thiếu/trùng câu và bị từ chối (409 `EXERCISE_AI_INVALID_OUTPUT`). Sửa ở `ExerciseExtractionParts` (một chữ C đứng riêng không còn là
  số La Mã); `GeminiCatalogQuestionGenerator` dùng chung hàm này nên cũng hết lỗi. Bộ đọc trực tiếp (`NumberedExerciseSource`) nhận
  thêm tiêu đề "Grammar: Level A1", nên file có đủ dòng đáp án được đọc chính xác không cần AI. Kiểm với `Placement.docx` của bạn qua
  đường đọc thật của app (AI bị chặn): 10/10 câu, đáp án và giải thích đúng.
- **Bản đồ "Lộ trình hôm nay" đánh dấu Luyện nói AI là xong khi chưa nói:** khi mục tiêu 5 phút (kế hoạch không có bước nói), điểm
  dừng nói lấy "hôm nay có học gì không" (`weeklyActiveDays`), nên chơi từ vựng cũng làm nó xong. Lỗi có từ đợt giao diện 08/12. Nay
  kế hoạch trả thêm `practicedToday` (kỹ năng thực sự hoàn thành hôm nay: cuộc gọi nói xong, quiz nghe, bộ tự học), đọc trong cùng câu
  SQL của kế hoạch (không thêm lần đi về DB); trang Tổng quan dùng nó cho điểm dừng nói và nghe.

- **Bản đồ "Lộ trình hôm nay" đi theo kế hoạch ngày (bạn duyệt 2026-12-13):** các chặng chính là các bước của kế hoạch, cùng thứ tự
  và cùng số "x/y" như Hub (mục tiêu 5/10/15 phút cho 1/2/3 chặng); "Làm ngay" là bước đầu tiên chưa xong. Săn từ vựng, Góc chơi,
  Cho cá ăn (và Luyện nói/Luyện nghe khi mục tiêu không có) nằm dưới nhãn "Luyện thêm" (dùng lại chuỗi `selfStudy:plan.practiseMore`,
  không thêm chuỗi), không tính vào tiến độ và không bao giờ là "Làm ngay". Bước ôn lỗi sai ghi "Ôn lỗi sai" và tên chủ điểm; bước
  luyện ghi mức đang luyện của kỹ năng thay vì trình độ placement. Khi server không có kế hoạch: giữ 6 chặng cũ, tính hết.
- **Làm bước sau trước:** mỗi bước được tính xong bằng hoạt động của chính nó, theo bất kỳ thứ tự nào; bước đầu tiên chưa xong vẫn là
  "Làm ngay" (kiểm bằng kịch bản trình duyệt: nói trước → 1/3, tự học vẫn là bước kế).
- **Đổi môn trên Hub không bao giờ được tính:** Hub cho đổi bước viết sang kỹ năng khác, nhưng bước chỉ nhận bộ đúng kỹ năng đã lên kế
  hoạch. Nay `DailyPlanner.Done` có lượt thứ hai: bước Luyện/Khởi động còn mở được trả bằng một bộ tự học của kỹ năng khác mà không bước
  nào cần. Bước ôn chỉ được trả bằng ôn đúng chủ điểm, nên Hub không còn nút đổi môn ở bước ôn.
- **Chuỗi ngày học tính cả cuộc gọi mở rồi tắt:** `StudyMoments` đếm mọi cuộc gọi đã tạo; nay chỉ cuộc gọi `Completed`, theo ngày
  `CompletedAt`.
- **Còn ghi nhận, chưa sửa (phần của Đại):** một cuộc gọi chỉ cần một lượt nói được nghe là `Completed`, nên đủ để tính xong bước nói.
- **Hồ sơ nói khác Hub ở ô "Bước luyện tiếp theo" (thử lại trên app chiều 13/12, bạn duyệt sửa):** nút chính lấy gợi ý tự học đầu tiên,
  còn "Sau đó" lấy kế hoạch ngày nhưng bỏ bước kế tiếp. Với student1, Hub ghi "Đọc hiểu là kỹ năng yếu nhất" còn Hồ sơ ghi "Ngữ pháp", và
  Đọc hiểu không hiện ở Hồ sơ. Lỗi có cả trên `main`. Nay có kế hoạch thì nút chính là bước kế tiếp của kế hoạch, mở đúng nơi Hub và Tổng
  quan mở (bộ tự học, bài ôn lỗi sai theo chủ điểm, Hub mục luyện nói hoặc luyện nghe); "Sau đó" là các bước còn lại. Không có kế hoạch,
  hoặc đã xong hết, thì vẫn theo gợi ý như cũ. Không thêm chuỗi i18n. `test:proficiency` thêm mục 6c (4 tình huống), đỏ trên code cũ.
- **Ghi nhận, không phải lỗi GĐ4:** kế hoạch 13/12 của student1 do bản `main` lập (3 bước viết, không có nói và nghe; "yếu nhất" theo
  điểm nên ra Đọc hiểu, còn nhánh này xếp theo mức CEFR trước nên ra Ngữ pháp). DB dùng chung với web thật: bản nào đọc kế hoạch đầu tiên
  trong ngày thì lập kế hoạch cả ngày, cho tới khi nhánh này gộp vào `main`.

### Thời gian chờ của tự học (đo 2026-12-13, chưa commit)

Đo bằng log thật của API dev (máy bạn nối DB chung, khoảng 100 ms mỗi lần đi về DB), trình duyệt với API giả, và các handler thật trên
bản sao DB tại máy (trễ 100 ms mỗi lần đi về):

| Bước | Trước khi sửa (trung vị / p90) | Phần của giao diện |
|---|---|---|
| Bắt đầu → câu 1 | ~2,0 s / 4,4 s | ~50 ms |
| Kiểm tra một câu | ~0,5 s / 1,0 s (3–4 lần đi về) | – |
| Sang câu tiếp | 10–25 ms (không gọi server) | – |
| Kiểm tra câu cuối | ~1,4 s (11–14 lần đi về) | – |
| Xem kết quả | ~20 ms | – |

Bắt đầu chậm vì: 7 lần đi về cơ bản (~0,8 s); câu đọc nháp AI chở cả nội dung lẫn phương án của mọi nháp (~390 dòng, ~300 kB,
540–590 ms trên DB chung so với 120 ms khi chỉ đếm); khi bộ vừa tạo thiếu câu mới, bước quyết định AI chạy ngay trong request thêm
4 câu đọc (và đôi khi một giao dịch tạo việc AI).

Đã sửa (bạn duyệt cách 1 và 2):

- **Câu đọc nháp AI không chở nội dung:** danh sách vẫn đọc mới mỗi lần, nhưng chỉ lấy id, mức, chủ điểm, vân tay cổng duyệt và dấu
  "đã lưu lúc" của câu và các phương án. Vân tay nội dung của từng nháp được nhớ trong API (`SelfStudyDraftContent` trong
  `SelfStudyBankCache`, chỉ là mã băm); nội dung chỉ đọc lại khi nháp mới hoặc dấu đổi. Màn sửa câu của coordinator luôn lưu thời
  điểm mới và phương án mới, nên câu bị sửa vẫn dừng phục vụ ngay; câu bị báo lỗi dừng ngay như trước.
- **Bước quyết định AI đọc một lần:** `CellStateAsync` đọc số nháp của ô, số việc AI hôm nay, ô đang bận và lần lỗi gần nhất trong một
  câu lệnh thay vì bốn.
- **Kiểm:** bộ `--self-study-ai` thêm ba kiểm tra (đọc lại không đổi gì: 1 câu lệnh, không đọc nội dung; đổi một phương án: dừng phục
  vụ, đổi lại như cũ: phục vụ lại; quyết định AI: 1 câu lệnh, khớp từng giá trị với SQL). Phá thử từng phần thì test báo đỏ.
- **Đo sau khi sửa:** câu đọc nháp AI trên DB chung (giao dịch chỉ đọc) 120–145 ms, 19 kB, so với 540–590 ms, ~296 kB trước đó (98
  nháp). Lần bắt đầu đầu tiên sau khi bật API vẫn đọc nội dung mọi nháp một lần. Trên bản sao DB (trễ 100 ms mỗi lần đi về): bắt đầu
  bình thường 7 lần đi về (~0,8 s); bộ thiếu câu mới mà phải tạo việc AI: 16 lần đi về thay vì 19 (~1,8–1,9 s thay vì ~2,1 s). Ước
  tính trên máy dev: bắt đầu thường còn khoảng 1,5 s thay vì 2,0 s. Chưa đo bản Azure.
- **Chưa làm:** câu cuối (~1,4 s, 13 lần đi về) có thể cập nhật kỹ năng sau khi đã trả kết quả; đổi thứ tự ghi nên chỉ ghi nhận.

## 3. Việc cần xong trước khi gộp nhánh vào main

1. Lựa chọn đầu của bài ôn lỗi sai đang nhớ trong RAM của API (3.2): khởi động lại API thì mất, chạy nhiều bản API thì hỏng. Quyết giữ vậy
   hay lưu DB (migration).
2. Mở PR cho nhánh (14 commit chưa push, cộng phần GĐ4). Web thật đang có lỗi trắng trang React #130 mà bản sửa chỉ nằm trên nhánh này.
3. ~~Đo lại bộ `--native` sau GĐ3 và GĐ4.~~ Đã đo 2026-12-13 (26 PASS, xem phần rà soát cuối GĐ4).

## 4. Ngoài phạm vi GĐ4

- Trò chơi từ vựng và chính tả: không chia theo mức, không ghi điểm vào hồ sơ kỹ năng. Hướng bổ trợ (bộ "từ của bạn" từ lỗi từ vựng khi nói
  và từ hay quên) là việc của bạn phụ trách trò chơi, bàn riêng.
- Bài tự luận vào sổ (rút lỗi từ nhận xét của mentor).
- Gắn nhãn lại bài lớp cũ.
- Writing trong hồ sơ: hiện lại khi có nguồn bằng chứng.

## 5. Cần bạn quyết trước khi làm

1. Thứ tự lát: đã duyệt (4.1 → 4.2 → 4.3 xong; 4.5 sau khi hỏi Đại; 4.4 sau khi gộp).
2. Ngân sách lần đi về DB của ảnh chụp: ưu tiên tốc độ; đạt ≤ 8 (lần đầu trong ngày ≤ 9), song song trên tối đa 3 kết nối.
3. 4.3: đã duyệt bảng nhãn riêng (migration) và bài lớp tính là ngày học. Migration đã chạy trên DB chung 2026-12-13.
4. Chuỗi i18n: đã duyệt và thêm 2026-12-13.
