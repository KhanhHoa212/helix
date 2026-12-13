# Cơ chế Hồ sơ năng lực: hiện trạng, chỗ hở và đề xuất hoàn chỉnh

> Trạng thái (2026-12-11): **đã chốt theo đề xuất; GĐ1 (lát 1.1 đến 1.6) đã làm xong và commit ngày 2026-12-12 (`f2db8d8c`, `1b23b160`), chưa push; GĐ2 (lát 2.1 đến 2.4) và các chỗ sửa sau rà soát đã làm xong ngày 2026-12-12, chưa commit; GĐ3 trở đi chưa triển khai.** Bạn đã đồng ý cả 9 quyết định ở mục 6 cùng ngày; D6 chốt danh sách chủ điểm sau khi đếm nhãn thật trên DB chung (mục 6.1). Làm phần này trước khi hoàn thiện giao diện Learning Hub.
> Đọc từ code của nhánh `feature/de180869/personalised-learning` tại `54c11949`, cộng bản sửa Gemini 3 `thinkingLevel` (nay đã commit trong `f2db8d8c`).
> Chưa đọc dữ liệu thật trên DB chung. Mọi trọng số và ngưỡng mới trong tài liệu là đề xuất, chưa hiệu chỉnh bằng dữ liệu.
>
> Liên quan: [learning-companion-plan.md](learning-companion-plan.md) (thiết kế sổ bằng chứng gốc),
> [proficiency-profile-plan.md](proficiency-profile-plan.md), [self-study-plan.md](self-study-plan.md),
> [student-learning-flow-plan.md](student-learning-flow-plan.md), [student-hub-proficiency-ui-plan.md](student-hub-proficiency-ui-plan.md).

## 0. Mục tiêu

Trước khi hoàn thiện giao diện, phần năng lực phải có ba thứ:

1. **Một nguồn dữ liệu.** Mọi hoạt động có chấm điểm của học sinh đổ về một chỗ, và mọi màn hình đọc từ chỗ đó.
2. **Tiêu chí ưu tiên rõ ràng.** Biết vì sao hệ thống gợi ý một kỹ năng hay một chủ điểm, và nói được bằng số.
3. **Luồng cập nhật nhất quán.** Học sinh làm bài cải thiện xong thì hồ sơ, gợi ý và danh sách lỗi cùng đổi.

Phạm vi: Ngữ pháp, Từ vựng, Đọc hiểu (tự học, placement); Nói và Phát âm (luyện nói, Fix it); Nghe (video); bài lớp do mentor
chấm; trò chơi từ vựng. Không đổi thuật toán placement v3.

Người phụ trách: phần luyện nói, Fix it và quiz nghe là của Đại; trò chơi là của bạn phụ trách trò chơi; sổ bằng chứng, tự học,
planner và placement là của bạn.

---

## 1. Hiện trạng (đọc từ code)

### 1.1 Dữ liệu năng lực đang nằm ở đâu

| Nơi lưu | Nội dung | Ai ghi | Ai đọc |
|---|---|---|---|
| `student_learning_evidence` (sổ bằng chứng; trigger chặn sửa và xóa) | Mỗi lần làm có điểm là một dòng: nguồn, kỹ năng, điểm 0–1, mức CEFR (chỉ dòng `Final`), trọng số. Có cột `DetailTag` | Placement, tự học, luyện nói | `LearningStateWriter` |
| `student_ai_memories.SkillMasteryJson` | Trạng thái 7 kỹ năng: điểm, độ tin cậy, mức đo, kỹ năng yếu nhất và mạnh nhất. Tính lại hoàn toàn từ sổ (nửa đời 21 ngày, cửa sổ 180 ngày) | Chỉ `LearningStateWriter` | Planner, ngữ cảnh AI, Hồ sơ, Hub |
| `student_ai_memories.LearningMemoryJson` | Lỗi đã ghi khi nói (`RecordedMistakes`), các dòng điểm yếu (`ActiveWeaknesses`), ghi chú về học sinh | Kết thúc buổi nói, từng lượt nói, ôn lỗi sai, Fix it | Bài ôn lỗi sai, prompt luyện nói, ghi chú Coach, nhận xét AI |
| `self_study_items` | Từng câu tự học đã làm, kèm nhãn chi tiết của ngân hàng câu hỏi | Tự học | Mức luyện, điểm yếu theo nhãn, câu cần ôn |
| `result_estimates` và câu trả lời placement | Kết quả placement theo kỹ năng | Placement | Mức tổng, nhận xét AI |
| `learning_profiles` | Mục tiêu và kỹ năng ưu tiên do học sinh chọn | Học sinh | Planner (luật kỹ năng bỏ lâu), prompt |
| `student_ai_memories.EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` | **Không ai ghi** (luôn là A1, Beginner, `{}`) | Không có | Dự phòng trong prompt và quiz nghe, thẻ mức ở Tổng quan |
| `proficiency_summaries` | Nhận xét AI, kèm dấu vân tay của bằng chứng | Gemini, khi học sinh yêu cầu | Hồ sơ năng lực |

### 1.2 Bảy loại "mức" khác nhau

| Mức | Tính từ | Dùng ở |
|---|---|---|
| Mức tổng placement | `CurrentLevels`: tăng ngay, chỉ giảm khi lần đo thứ hai cũng thấp hơn | Hồ sơ, Hub, ngữ cảnh AI |
| Mức đo từng kỹ năng | Dòng `Final` trong sổ (placement cho Ngữ pháp, Từ vựng, Đọc hiểu; mức nói) | Hồ sơ, planner, prompt |
| Mức luyện tự học | `SelfStudyLevels.Standing`: 20 câu tính gần nhất; ≥16 đúng từ ≥2 buổi thì lên, ≤8 thì xuống; cách mức đo tối đa 2 bậc | Tự học, thẻ kỹ năng ở Hub |
| Mức nói | `SpeakingProgression`: 3 buổi hợp lệ gần nhất, trung bình ≥ 75 và không buổi nào dưới 60 thì lên; ghi `Final` vào sổ | Luyện nói |
| Mức câu hỏi nghe | `ListeningLevel.For`: sổ (kỹ năng Nghe), rồi phần nghe của placement, rồi mức tổng, cuối cùng A2 | Quiz video |
| `EffectiveCefrLevel` | Không ai ghi | Dự phòng |
| Cấp bộ chính tả | Học sinh tự chọn | Trò chơi |

Bốn mức đầu đúng vai trò: mức đo khác mức luyện. Hai mức cuối không nối với hồ sơ.

### 1.3 Nguồn bằng chứng: khai báo so với thực tế

`CompanionEvidencePolicy` khai báo trọng số cho 11 nguồn, nhưng **chỉ 4 nguồn có code ghi**:

| Nguồn | Trọng số khai báo | Có ghi? | Ghi ở đâu |
|---|---|---|---|
| `Placement` | `Final` 1,0; `Provisional` 0,5 | ✅ | `PlacementLedger` |
| `SelfStudy` | `Provisional` 0,4 | ✅ | `SelfStudyLifecycle`: một dòng mỗi buổi, chỉ tính câu đã duyệt ở đúng mức luyện |
| `SpeakingSession` | `Provisional` 0,6 | ✅ | `SpeakingProgression`: một dòng cho kỹ năng **Nói**, lấy điểm tổng của buổi |
| `SpeakingAssessment` | `Final` 1,0 | ✅ | `SpeakingProgression`: mức nói |
| `MentorGrade` | `Final` 1,0 | ❌ | |
| `SpeakingMistake` | `Provisional` 0,5 | ❌ | |
| `FixIt` | `Provisional` 0,4 | ❌ | |
| `Workout` | `Provisional` 0,4 | ❌ | |
| `SkillDrill` | `Provisional` 0,4 | ❌ | Tính năng đã gỡ ở `d5eff6ec` |
| `ListeningQuiz` | `Provisional` 0,4 | ❌ | |
| `Vocabulary` | `Provisional` 0,3 | ❌ | |

Cột `DetailTag` của sổ có sẵn nhưng không nguồn nào ghi.

### 1.4 Sau mỗi hoạt động, cái gì được cập nhật

| Hoạt động | Sổ và trạng thái kỹ năng | Lỗi và điểm yếu | Ngày học (chuỗi) | Kế hoạch hôm nay |
|---|---|---|---|---|
| Buổi tự học | ✅ | Điểm yếu theo nhãn tính lại từ `self_study_items` | ✅ | ✅ |
| Buổi nói | ✅ chỉ kỹ năng Nói. Điểm ngữ pháp và phát âm của buổi **không** về kỹ năng Ngữ pháp, Phát âm | ✅ Thêm hoặc gộp lỗi theo nhãn | ✅ | ✅ |
| Từng lượt nói | Không có | ✅ Thêm một dòng `ActiveWeaknesses` bằng chữ tự do | Không có | Không có |
| Ôn lỗi sai | ❌ | ✅ Trạng thái thuộc lỗi, theo kết quả **trình duyệt gửi lên** | ❌ | ❌ |
| Fix it | ❌ | ✅ | ❌ | ❌ |
| Quiz nghe | ❌ | Không có | ✅ | ✅ |
| Mentor chấm bài | ❌ | Không có | Không có | Không có |
| Bài Săn từ vựng | ❌ | Không có | ❌ | Bước "Săn từ vựng" ở Tổng quan |
| Trò chơi chính tả | ❌ | Không có | ✅ | Không có |
| Placement | ✅ `Final` | Không có | Không có | Không có |

### 1.5 Tiêu chí ưu tiên hiện tại

- `RecommendationPlanner` là **luật cố định, không dùng AI**. Thứ tự:
  1. bài xếp lớp (đang làm dở, hoặc chưa có kết quả);
  2. chạm trần luyện thì thi lại;
  3. kỹ năng yếu nhất (mức CEFR thấp nhất trước, rồi điểm thấp nhất, cần độ tin cậy ≥ 0,6, chưa "Solid");
  4. kỹ năng có mức đo thấp nhất;
  5. kỹ năng mục tiêu bỏ ≥ 7 ngày;
  6. đo lại placement;
  7. khởi động hoặc giữ phong độ.

  Kèm chủ điểm yếu: nhãn có ≥ 3 câu và đúng < 60% trong 90 ngày, chỉ tính câu tự học đã duyệt.
- Planner chỉ chọn trong Ngữ pháp, Từ vựng, Đọc hiểu, và **bỏ qua lỗi khi nói** (`OpenMistakeCount`: "The planner ignores it").
- Kế hoạch hôm nay: bước 1 là gợi ý đầu của planner; bước 2 (Nói) và bước 3 (Nghe) gắn cứng.
- Bài ôn lỗi sai lấy 10 lỗi chưa thuộc **mới nhất**.
- AI chỉ làm 3 việc: rút lỗi và đặt nhãn sau buổi nói, soạn câu ôn lỗi sai, viết nhận xét trên Hồ sơ (nhận gợi ý của planner làm đầu vào).

### 1.6 Cách soạn và lấy câu hỏi

| Hoạt động | Nguồn câu | Mức câu | Nhắm điểm yếu theo | Ai chấm | Server lưu câu? |
|---|---|---|---|---|---|
| Placement v3 | Ngân hàng placement (có bảo vệ) | Thích ứng | Không có | Server | Có |
| Tự học Ngữ pháp, Từ vựng | Ngân hàng đã duyệt, cộng nháp AI dùng chung: AI 30%, ôn câu sai tối đa 10% (sau 24 giờ), câu khó hơn 30% khi hết câu mới | Mức luyện | Nhãn ngân hàng yếu | Server | Có (bản sao câu) |
| Tự học Đọc hiểu | Bài đọc đã duyệt | Mức luyện | Nhãn ngân hàng yếu | Server | Có |
| Nháp AI tự học | Gemini viết theo ô kỹ năng × mức, ưu tiên nhãn yếu của học sinh, qua cổng kiểm tra | Mức luyện | Nhãn ngân hàng | Cổng kiểm tra | Có, chờ duyệt |
| Ôn lỗi sai | Gemini soạn 5 câu mỗi lần, từ 10 lỗi mới nhất | Mức từng kỹ năng | Nhãn Gemini tự đặt | **Trình duyệt** | Không |
| Quiz nghe | Gemini soạn theo video | `ListeningLevel` | Không có | Server (khóa đáp án mã hóa) | Lưu kết quả |
| Luyện nói | Tình huống theo chủ đề | Mức nói | Lỗi đã ghi được đưa vào prompt | Gemini và dịch vụ phát âm | Có |
| Fix it | Ngân hàng cặp âm tối thiểu | Không có | Âm | Dịch vụ phát âm | Không |
| Từ vựng, chính tả | Bộ cố định | Học sinh chọn | Không có | Không có | Không |

### 1.7 Bốn cơ chế luyện điểm yếu, không biết nhau

1. Tự học theo nhãn yếu (nhãn ngân hàng, 193 nhãn khác nhau theo kiểm tra 2026-11-18).
2. Tự học ôn câu đã làm sai, và "làm lại câu sai của buổi" (`retryOfSessionId`).
3. Ôn lỗi sai từ luyện nói: nhãn Gemini tự đặt. Đây là nút "Ôn N lỗi sai" ở Hub.
4. Fix it cho âm.

Ví dụ hệ quả: học sinh nói sai thì quá khứ không làm tự học đưa câu thì quá khứ lên trước. Làm đúng 20 câu thì quá khứ trong tự học
cũng không làm hạ ưu tiên của lỗi nói đó.

---

## 2. Chỗ hở (xếp theo mức ảnh hưởng)

| # | Mức | Chỗ hở | Căn cứ trong code |
|---|---|---|---|
| H1 | Cao | **Kết quả luyện điểm yếu không vào hồ sơ.** Ôn lỗi sai, Fix it, quiz nghe, điểm mentor không ghi sổ và không gọi `RefreshAsync`. Ôn xong, hồ sơ và gợi ý không đổi | `SubmitWorkoutResultsCommand`, `SubmitFixItAttemptCommand`, `ListeningQuizResultCommands` không gọi `LearningEvidenceRecorder` |
| H2 | Cao | **Ôn lỗi sai chấm ở trình duyệt.** Server tin `IsCorrect` do trình duyệt gửi, vì câu do AI soạn không được lưu. Học sinh có thể tự đánh dấu một lỗi là đã sửa | `WorkoutAnswerResultItem(MistakeId, IsCorrect)` |
| H3 | Cao | **Hai bộ nhãn điểm yếu không khớp.** Ngân hàng dùng `DetailLabelKey`; luyện nói dùng `GrammarRuleTag` do Gemini tự đặt (chỉ cắt 60 ký tự). `DetailTag` của sổ bỏ trống. Không gộp được, không chuyển được điểm yếu giữa nói và tự học | `RecordMistakes`, `SelfStudyHistory.WeakDetails` |
| H4 | Trung bình | **Không đếm số lần mắc lỗi.** Lỗi cùng nhãn gặp lại chỉ ghi đè câu ví dụ; không có số lần, lần đầu, lần cuối. Không viết được lý do kiểu "sai 6 lần". Lỗi đã thuộc gặp lại thì tạo mục mới thay vì mở lại | `CompleteAiPracticeSessionCommand.RecordMistakes` |
| H5 | Trung bình | **`ActiveWeaknesses` có hai người ghi, hai định dạng.** Dòng "nhãn: giải thích" từ lỗi buổi nói thì được xóa khi đã thuộc. Dòng chữ tự do từ từng lượt nói (`DetectedWeaknessToTrack`) không bao giờ được xóa, chỉ bị đẩy ra khi quá 12 dòng. Ghi chú Coach, prompt nói và nhận xét AI có thể nhắc lỗi đã sửa | `SendAiPracticeTurnCommand.TrackWeakness`, `MistakeMastery.ForgetWeaknesses` |
| H6 | Trung bình | **Planner chỉ chọn trong 3 kỹ năng tự học và bỏ qua lỗi nói.** Nói và Nghe trong kế hoạch ngày là gắn cứng, không theo nhu cầu | `RecommendationPlanner`, `DailyPlanner.Build` |
| H7 | Trung bình | **Lỗi khi nói không ảnh hưởng điểm Ngữ pháp, Từ vựng, Phát âm.** Buổi nói đã có `scores.Grammar` và `scores.Pronunciation` nhưng chỉ ghi một dòng cho kỹ năng Nói | `SpeakingProgression.AssessAsync` |
| H8 | Trung bình | **Nghe, Viết, Phát âm không có điểm.** 3/7 ô trên biểu đồ kỹ năng luôn trống. Mức câu nghe luôn rơi về mức tổng | Không nguồn nào ghi ba kỹ năng này |
| H9 | Trung bình | **Mức luyện và hồ sơ đếm khác nhau.** Câu AI chưa duyệt được tính để lên mức luyện (`Scores`) nhưng không tính vào hồ sơ (`ScoresProfile`). Khi kho mỏng (4/5 câu AI), mức luyện lên mà hồ sơ đứng yên, nên hai thanh tiến độ lệch nhau | `SelfStudyScoring` |
| H10 | Thấp | **Trường không ai ghi:** `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson`. Thẻ mức ở Tổng quan vẫn đọc `effectiveCourseLevel` | `StudentLevelWording`, `GetStudentAiContextQuery` |
| H11 | Thấp | **Ngày học không nhất quán.** Ôn lỗi sai, Fix it, bài Săn từ vựng không tính vào chuỗi ngày học | `GetStudentAiContextQuery` (nguồn của `ActivityDayCalculator`) |
| H12 | Thấp | **Mỗi màn tự ghép 4–6 API.** Hồ sơ gọi tổng quan tự học, ngữ cảnh AI, placement, lịch sử, nhận xét; Hub gọi thêm gợi ý, kế hoạch, video. Cùng dòng `student_ai_memories` bị đọc nhiều lần | `ProficiencyProfilePage.tsx`, `AiPracticeHubView.tsx` |
| H13 | Thấp | **Nhãn chi tiết của câu placement không vào sổ.** Chúng chỉ dùng cho nhận xét AI. Planner không biết điểm yếu đo trong placement cho tới khi học sinh làm tự học | `PlacementEvidenceMapper` |
| H14 | Thấp | **Trò chơi từ vựng và chính tả không đọc mức của học sinh** | `Features/Vocabulary`, `Features/DictationPractice` |

---

## 3. Cơ chế đề xuất

### 3.1 Nguyên tắc

1. **Sổ bằng chứng là nguồn sự thật duy nhất về "học sinh làm được tới đâu".** Mọi hoạt động do server chấm ghi một hoặc vài dòng.
   Trạng thái kỹ năng luôn tính lại từ sổ.
2. **Danh sách lỗi là danh sách việc cần sửa, không phải điểm.** Danh sách nói "sửa cái gì"; sổ nói "giỏi tới đâu".
3. **Một bộ chủ điểm chung** cho mọi nguồn: ngân hàng câu hỏi, lỗi nói, placement, ôn lỗi.
4. **Chỉ server chấm** những gì ảnh hưởng tới hồ sơ.
5. **Một cửa ghi, một cửa đọc.** Mỗi tính năng gọi một hàm ghi chung; mọi màn hình đọc một ảnh chụp chung.

### 3.2 Bộ chủ điểm chung (`LearningTopics`)

- Danh sách do code giữ (giống `EvidenceSources`), không cần bảng mới. Mỗi chủ điểm có mã ổn định, tên tiếng Việt và tên tiếng Anh.
- **Danh sách đã chốt ở mục 6.1:**
  - Ngữ pháp: 17 chủ điểm và "khác";
  - Từ vựng: 6 chủ điểm theo dạng lỗi và 7 chủ điểm theo chủ đề;
  - Đọc hiểu: 5 chủ điểm theo dạng câu hỏi;
  - Phát âm: mỗi âm là một chủ điểm (`sound./θ/`...), dùng lại `MinimalPairBank`.
- **Ánh xạ:**
  - 461 nhãn ngân hàng → chủ điểm: một bảng ánh xạ trong code, bạn hoặc coordinator duyệt một lần;
  - nhãn Gemini → chủ điểm: prompt rút lỗi buộc chọn mã trong danh sách (phần của Đại), kèm bảng ánh xạ dự phòng cho các nhãn cũ đã lưu.
- Một hàm dùng chung `LearningTopics.Of(skill, rawLabel)` trả mã chủ điểm, hoặc `*.other` khi không khớp.

### 3.3 Mọi hoạt động có chấm điểm đều ghi sổ

| Hoạt động | Nguồn | Kỹ năng | Loại / trọng số | Điểm | `DetailTag` | Ghi khi | Người làm |
|---|---|---|---|---|---|---|---|
| Buổi tự học | `SelfStudy` (giữ) | Ngữ pháp, Từ vựng, Đọc hiểu | `Provisional` 0,4 | Đúng / số câu tính | Không có (giữ một dòng mỗi buổi) | Kết thúc buổi | Bạn |
| Ôn lỗi sai (sau khi server chấm) | `Workout` | Ngữ pháp hoặc Từ vựng theo lỗi | `Provisional` 0,4 | Đúng / tổng, **một dòng mỗi chủ điểm** | Chủ điểm | Nộp bài | Bạn |
| Fix it | `FixIt` | Phát âm | `Provisional` 0,4 | Đạt hay không | Âm | Mỗi lần chấm | Đại |
| Buổi nói hợp lệ (điểm con) | `SpeakingSession` (thêm 2 dòng) | Ngữ pháp (`scores.Grammar`), Phát âm (`scores.Pronunciation`) | `Provisional` 0,3 và 0,6 (D2) | Điểm con / 100 | Không có | Kết thúc buổi | Đại |
| Quiz nghe | `ListeningQuiz` | Nghe | `Provisional` 0,4 | Đúng lần đầu / tổng câu | Không có | Nộp bài | Đại |
| Mentor trả điểm | `MentorGrade` | Theo `Assignment.SkillArea` (`CompanionSkills.FromSkillArea`) | `Final` 1,0, không đặt mức (D1) | Điểm / điểm tối đa | Không có | Điểm được trả (`Returned`, `IsCurrent`) | Chốt ở D1 |
| Bài Săn từ vựng, chính tả | `Vocabulary` | Từ vựng | `Engagement` (trọng số 0) trước; `Provisional` 0,3 khi server chấm được | Không có | Không có | Hoàn thành | Người làm trò chơi |
| Placement | `Placement` (giữ) | Ngữ pháp, Từ vựng, Đọc hiểu | Giữ nguyên | Giữ nguyên | Không có (xem 3.6) | Giữ nguyên | Bạn |

- Bỏ `SkillDrill` và `SpeakingMistake` khỏi chính sách: tính năng đầu đã gỡ; lỗi nói đã được tính qua điểm con của buổi và qua danh sách lỗi,
  ghi thêm sẽ thành tính hai lần.
- **Sổ chỉ cho thêm, không cho sửa** (có trigger). Khi mentor chấm lại thì ghi dòng mới, và bộ tính trạng thái (`SkillMasteryProjector`)
  chỉ giữ dòng mới nhất của mỗi bộ (`Source`, `SourceRef`, `Skill`). Đây là thay đổi cần có test riêng.

### 3.4 Một cửa ghi: `LearningActivity.RecordAsync`

Mọi tính năng gọi một hàm. Không tính năng nào tự ghi sổ hay `LearningMemoryJson` riêng nữa.

```csharp
await LearningActivity.RecordAsync(db, new LearningActivityResult(
    StudentId: studentId,
    OccurredAt: now,
    Evidence: drafts,              // các dòng sổ (idempotent theo khóa)
    MistakeResults: results,       // kết quả ôn từng lỗi (server đã chấm)
    NewMistakes: extracted,        // lỗi mới rút từ buổi nói, đã gắn chủ điểm
    CountsAsStudyDay: true), ct);
```

Hàm làm ba việc theo thứ tự:
1. ghi các dòng sổ và cập nhật danh sách lỗi trong cùng một `SaveChanges`;
2. sau khi lưu, gọi `LearningStateWriter.RefreshAsync`;
3. trả trạng thái mới cho màn kết quả.

### 3.5 Danh sách lỗi (thêm trường trong JSON, không cần migration)

- Thêm vào `AiRecordedMistakeItem`: `TopicCode`, `OccurrenceCount`, `FirstSeenAt`, `LastSeenAt`, và tối đa 3 câu ví dụ.
- Gặp lại một chủ điểm chưa thuộc: tăng `OccurrenceCount`, cập nhật `LastSeenAt`, thêm câu ví dụ.
- Gặp lại một chủ điểm đã thuộc: **mở lại** lỗi đó (về `Reviewing`) thay vì tạo mục mới, và đếm lại số lần từ 1: đã thuộc nghĩa là
  các lần cũ đã khép lại (chốt 2026-12-12).
- `ActiveWeaknesses` **không lưu riêng nữa**, mà tính từ các lỗi chưa thuộc (12 lỗi có ưu tiên cao nhất). Dòng chữ tự do của từng lượt nói
  chuyển thành lỗi có chủ điểm, hoặc bỏ (phần của Đại).
- Lỗi đã thuộc quá 90 ngày thì dọn khỏi JSON cho gọn. Lịch sử vẫn nằm trong sổ.

### 3.6 Bộ đọc điểm yếu thống nhất (`WeakTopicReader`)

Với mỗi chủ điểm, gom bốn nguồn:
- câu tự học đã duyệt trong 90 ngày (đúng, sai);
- câu placement của lần đo gần nhất (đúng, sai theo nhãn, đổi sang chủ điểm);
- lỗi nói chưa thuộc (số lần mắc, lần gần nhất);
- dòng `Workout` của chủ điểm.

**Chủ điểm "cần ôn"** khi có ít nhất một trong hai điều kiện:
- ≥ 2 lần mắc khi nói chưa sửa trong 30 ngày;
- ≥ 3 câu đã làm và đúng < 60% (giữ ngưỡng hiện tại).

**Thứ tự ưu tiên** theo số lần sai có giảm dần theo thời gian, cùng nửa đời 21 ngày như sổ:

```text
ưu tiên = Σ lỗi nói chưa thuộc (số lần × 0,5^(ngày từ lần gần nhất / 21))
        + Σ câu sai     (trọng số nguồn × 0,5^(ngày / 21))     // tự học 0,4; placement 1,0; ôn lỗi 0,4
```

Bộ đọc trả kèm số liệu thô (số lần mắc khi nói, số câu sai trên số câu đã làm, ngày gần nhất), để giao diện viết lý do bằng số thật:
"Bạn dùng sai thì quá khứ 4 lần trong 2 buổi nói gần đây".

**Quan hệ giữa tự học và lỗi nói** (D7): làm đúng câu trắc nghiệm trong tự học là *nhận biết*, chưa phải *nói đúng*. Vì vậy nó chỉ **hạ ưu tiên**
của chủ điểm, không xóa lỗi nói. Lỗi nói chỉ thành "đã thuộc" qua bài ôn do server chấm, hoặc khi buổi nói sau dùng đúng chủ điểm đó
(phần sau là của Đại, tùy chọn).

### 3.7 Tiêu chí ưu tiên mới (planner v2)

Planner vẫn là hàm thuần, không gọi AI. Thứ tự:

1. Placement đang làm dở, hoặc chưa có kết quả (giữ).
2. Chạm trần luyện thì thi lại (giữ).
3. **Ôn chủ điểm lặp lại** (mới, loại `Review`, lý do `RecurringMistake`): chủ điểm có ưu tiên cao nhất từ 3.6, nếu đạt điều kiện "cần ôn".
4. Kỹ năng yếu nhất (giữ luật "mức CEFR thấp nhất trước"). Mở rộng sang Nói, Nghe, Phát âm khi có đủ độ tin cậy, mỗi kỹ năng
   trỏ đúng hoạt động: Nghe → video; Nói → buổi nói; Phát âm → Fix it.
5. Kỹ năng mục tiêu bỏ ≥ 7 ngày (giữ).
6. Đo lại placement (giữ).
7. Khởi động hoặc giữ phong độ (giữ).

Mỗi gợi ý mang theo số liệu của lý do, không chỉ mã lý do.
Kế hoạch hôm nay dựng từ planner, nhưng luôn bảo đảm có một bài viết và một bài giao tiếp, để giữ nhịp 3 trụ đã chốt (D4).

### 3.8 Soạn và lấy câu hỏi

- **Ôn lỗi sai chạy trên hạ tầng phiên tự học** (đề xuất chính, D5). Một "phiên ôn" là một `self_study_sessions` với lý do
  `RecurringMistake` và một chủ điểm. Thứ tự lấy câu:
  1. câu **đã duyệt** trong ngân hàng thuộc chủ điểm đó, chưa gặp, đúng mức luyện (không tốn AI, đã có người duyệt);
  2. 1–2 câu AI soạn riêng từ chính câu học sinh nói sai (giữ tính cá nhân);
  3. câu đã làm sai trước đó.

  Server lưu bản sao câu và chấm như tự học, nên H2 tự hết. Kết quả ghi sổ (`Workout` kèm `DetailTag`), và dùng chung màn luyện
  với tự học.
  - Phương án nhẹ hơn, nếu chưa muốn gộp: giữ endpoint hiện tại, nhưng trả câu kèm khóa đáp án mã hóa giống quiz nghe
    (`IListeningAnswerKeyProtector`), để server chấm khi nộp.
- **Tự học:** `weakKeys` lấy từ `WeakTopicReader` (chủ điểm → các nhãn ngân hàng thuộc nó), nên lỗi khi nói kéo câu đúng chủ điểm vào tự học.
- **Nháp AI tự học:** danh sách nhãn ưu tiên gồm cả chủ điểm từ lỗi nói.
- **Mức câu:** luôn là mức luyện của kỹ năng (`SelfStudyLevels`), không dùng `EffectiveCefrLevel`.
- **Câu AI chưa duyệt** (H9, D3): đề xuất **không tính** cho mức luyện nữa, để mức luyện và hồ sơ cùng đếm một thứ; bù lại, ưu tiên
  duyệt nháp ở màn coordinator. Đổi 2026-12-12 (người dùng chốt): vẫn tính cho mức luyện, không tính cho hồ sơ, vì câu AI được soạn khi
  kho thiếu câu cho đúng học sinh đó (xem D3).
- **Trò chơi từ vựng, chính tả:** gợi ý cấp mặc định theo mức Từ vựng đã đo (không bắt buộc).

### 3.9 Một cửa đọc: ảnh chụp học tập

- `GET /api/student/learning-snapshot` trả trong một lần:
  - trạng thái 7 kỹ năng và mức luyện từng kỹ năng;
  - các chủ điểm cần ôn (tối đa 6, kèm số liệu);
  - gợi ý của planner và kế hoạch hôm nay;
  - trạng thái placement (đang mở, đang chờ, được thi lại) và chuỗi ngày học.
- Hub, Tổng quan và Hồ sơ dùng chung khóa cache `["learning-snapshot"]`. Mọi hoạt động xong đều làm mới khóa này.
- Các endpoint cũ giữ lại cho tới khi mọi màn đã chuyển.
- Ngân sách: tối đa 6 lần đi về DB, đo bằng bộ native như hiện nay.

### 3.10 Sơ đồ

```mermaid
flowchart LR
    subgraph Hoạt động
      SS[Tự học] & RV[Phiên ôn lỗi] & SP[Buổi nói] & FX[Fix it] & LQ[Quiz nghe] & MG[Mentor chấm] & PL[Placement]
    end
    SS & RV & SP & FX & LQ & MG & PL --> REC[LearningActivity.RecordAsync]
    REC --> LED[(Sổ bằng chứng)]
    REC --> MIS[(Danh sách lỗi có chủ điểm)]
    LED --> STW[LearningStateWriter] --> ST[(Trạng thái 7 kỹ năng)]
    LED & MIS & SSI[(Câu tự học)] --> WTR[WeakTopicReader]
    ST & WTR --> PLN[Planner v2]
    PLN --> SNAP[Ảnh chụp học tập]
    ST & WTR --> SNAP
    SNAP --> OV[Tổng quan] & HUB[Learning Hub] & PRO[Hồ sơ năng lực]
    WTR --> SEL[Chọn câu: tự học, phiên ôn, nháp AI]
```

---

## 4. Trả lời ngắn bốn câu hỏi

1. **Ưu tiên dựa trên tiêu chí nào?** Luật cố định (mục 1.5), không phải AI. Luật rõ ràng và có test, nhưng chỉ nhìn 3 kỹ năng tự học
   và bỏ qua lỗi nói (H6). Đề xuất ở mục 3.7.
2. **Hồ sơ lấy dữ liệu từ đâu, có đủ không?** Từ sổ (chỉ 4/11 nguồn), bộ nhớ luyện nói, câu tự học, placement (mục 1.1, 1.3). Chưa đủ để
   chọn chủ điểm cần ôn: không đếm số lần mắc (H4), hai bộ nhãn (H3), thiếu Nghe, Viết, Phát âm (H8), thiếu điểm mentor (H1).
3. **Làm bài cải thiện thì hồ sơ cập nhật thế nào?** Chỉ tự học, buổi nói và placement cập nhật hồ sơ. Ôn lỗi sai và Fix it chỉ đổi
   trạng thái lỗi, và ôn lỗi sai còn do trình duyệt chấm (H1, H2). Đề xuất ở mục 3.3–3.5.
4. **Các phần liên hệ thế nào?** Hiện là ba hòn đảo: sổ (điểm và mức), bộ nhớ luyện nói (lỗi), bảng tự học (điểm yếu theo nhãn). Chỉ
   việc chọn kỹ năng là thống nhất. Đề xuất một cửa ghi, một bộ chủ điểm, một cửa đọc (mục 3.4, 3.2, 3.9).

---

## 5. Lộ trình triển khai

Mỗi giai đoạn tách commit theo lát và có test riêng. Chỉ commit khi bạn đồng ý.

**GĐ1. Vá luồng cập nhật** (không đổi giao diện, không migration)

| Lát | Việc | Người làm |
|---|---|---|
| 1.1 | Server chấm ôn lỗi sai (khóa đáp án mã hóa), bỏ tin `IsCorrect` từ trình duyệt. **Đã làm 2026-12-11:** `IWorkoutAnswerKeyProtector`, bộ câu trả kèm `workoutToken`, nộp `{ workoutToken, answers: [{ questionId, optionId }] }`; câu bỏ trống tính sai; một bộ chỉ đổi lỗi một lần (`SubmittedWorkoutIds`, nhớ 20 bộ) | Bạn |
| 1.2 | `LearningActivity.RecordAsync`; ôn lỗi sai và quiz nghe ghi sổ rồi gọi `RefreshAsync`. **Đã làm 2026-12-11:** dòng sổ vào cùng lần lưu với hoạt động, rồi tính lại trạng thái. Ôn lỗi sai: một dòng mỗi kỹ năng (`workout:{mã bộ}:{kỹ năng}`), bỏ câu về âm. Quiz nghe: đúng lần đầu / tổng câu, mã lấy từ băm token nên gửi lại cùng quiz không ghi lần hai. Dưới `MinScoredAnswers` = 3 câu thì chỉ ghi `Engagement`. Tự học, placement, buổi nói vẫn ghi theo code cũ | Bạn (quiz nghe: báo Đại) |
| 1.3 | Fix it và điểm con của buổi nói ghi sổ. **Đã làm 2026-12-12 (bạn làm, Đại đã đồng ý):** Fix it âm ghi một dòng Phát âm khi kết thúc lượt luyện (đạt 1, trượt lần cuối 0, `DetailTag` = `sound./θ/`), Fix it câu chỉ ghi `Engagement` (thêm ở lát 1.5, để tính ngày học). Buổi nói hợp lệ thêm dòng Ngữ pháp (0,3) và Phát âm (0,6) cùng nguồn `SpeakingSession`; chính sách có trọng số theo kỹ năng | Đại |
| 1.4 | Bộ tính trạng thái giữ dòng mới nhất của mỗi (`Source`, `SourceRef`, `Skill`): placement và ôn lỗi sai có nhiều dòng chung một `SourceRef`, mỗi dòng một kỹ năng. **Đã làm 2026-12-12:** `SkillMasteryProjector.Current`; dòng cùng ngày thì dòng ghi sau thắng; mức sửa lại thay mức cũ ngay. Fix it đổi `SourceRef` sang từng lượt luyện (`fixit:{mã lỗi}:{thời điểm}`) để các lượt sau không bị coi là sửa lượt trước | Bạn |
| 1.5 | Ngày học tính cả ôn lỗi sai, Fix it, bài Săn từ vựng. **Đã làm 2026-12-12:** `GetStudentAiContextQueryHandler.StudyMoments` (một câu SQL) đọc thêm dòng sổ `Workout`, `FixIt` (`ActivityDayCalculator.LedgerStudySources`), bài đố từ vựng đã xong và lượt lật thẻ có từ 60 giây học thật. Placement không tính là ngày học | Bạn |
| 1.6 | Bỏ `SkillDrill` và `SpeakingMistake` khỏi chính sách. **Đã làm 2026-12-12:** bỏ hằng số và trọng số; ghi mới hai nguồn này bị từ chối, dòng đã ghi trước đó vẫn tính theo trọng số lưu trong dòng | Bạn |

**Rà soát sau GĐ1 (2026-12-12):** soạn bộ ôn lỗi sai mất 4,5–5,8 s (log), gồm Gemini 3,3–3,8 s và đọc DB 1–2 s. Đã sửa hai chỗ: bỏ đọc
toàn bộ ngữ cảnh AI khi học sinh đã có trạng thái kỹ năng (prompt chỉ cần mức từng kỹ năng, bớt khoảng 5 lần đi về DB), và rút gọn đầu ra
(bỏ thẻ quy tắc, câu hỏi, lựa chọn và lời giải thích ngắn): đo trực tiếp 3 lần mỗi bản, đầu ra giảm 27%, Gemini nhanh hơn khoảng 0,8 s.

**Kiểm chứng GĐ1 (2026-12-12):** `Helix.LearningAcceptance --verify` có thêm hai học sinh cho GĐ1 (`review`, `listen`, xem mục 7)
và qua toàn bộ trên một PostgreSQL 16 tạm, không đụng DB chung. Trên bản đã commit: `test:learning-hub` qua; `test:proficiency` và
`test:learning:live` hỏng vì kịch bản viết trước đợt đổi giao diện ngày 2026-12-08 (nút `outline` nay dùng `bg-surface` chứ không còn
`bg-white`; Hub mới không còn câu `takeTestPrompt` và nút "Start" của kế hoạch), không do GĐ1.

**GĐ2. Chủ điểm chung** (không migration)

| Lát | Việc | Người làm |
|---|---|---|
| 2.1 | `LearningTopics`, ánh xạ 461 nhãn ngân hàng (bạn duyệt) và nhãn Gemini cũ. **Đã làm 2026-12-12:** `LearningTopics` giữ 38 chủ điểm cố định (thêm `vocab.other`, `reading.other` cho nhãn mới), mỗi âm là một chủ điểm (`sound./θ/`; âm đọc không ra thì `sound.other`). `Of(kỹ năng, nhãn)` nhận nhãn ngân hàng hoặc key của nó, tag Gemini cũ, tag âm, hoặc chính mã chủ điểm; `Find(mã)` trả tên tiếng Việt và tiếng Anh. Bảng `LearningTopicLabels` xếp đủ 461 nhãn và 63 tag Gemini cũ, bạn đã duyệt theo `learning-topics-mapping.md`. Test phủ mọi nhãn có trên DB chung ngày 2026-12-12 (đọc trong một phiên `READ ONLY`): chỉ nhãn chung "Grammar" và tag `verb-tense-usage` vào "khác". Nhãn mới không có trong bảng thì xếp theo từ khóa (xem ghi chú GĐ2) | Bạn |
| 2.2 | Prompt rút lỗi chọn mã chủ điểm. **Đã làm 2026-12-12 (bạn làm thay Đại):** prompt tóm tắt buổi nói kèm danh sách chủ điểm Ngữ pháp và Từ vựng (`TOPICS`, sinh từ `LearningTopics`), schema buộc `topicCode` là một mã trong danh sách. Server vẫn kiểm lại (`MistakeTopic.Of`): mã không thuộc Ngữ pháp hay Từ vựng thì xếp theo tag quy tắc qua bảng 2.1, không ra thì vào `grammar.other` hoặc `vocab.other`. Lỗi Phát âm luôn theo âm (`sound./θ/`) | Đại |
| 2.3 | Trường mới cho lỗi đã ghi, mở lại lỗi đã thuộc, `ActiveWeaknesses` tính từ lỗi. **Đã làm 2026-12-12:** `AiRecordedMistakeItem` thêm `TopicCode`, `OccurrenceCount`, `FirstSeenAt`, `LastSeenAt` và `Examples` (tối đa 3 câu, câu mới nhất trước). Mỗi chủ điểm giữ một lỗi: gặp lại thì tăng số lần và thêm câu ví dụ; gặp lại lỗi đã thuộc thì mở lại (`Reviewing`, chuỗi đúng về 0, số lần đếm lại từ 1); lỗi ghi trước khi có chủ điểm được xếp theo tag cũ rồi gộp vào. `ActiveWeaknesses` không lưu nữa: `MistakeMastery.ActiveWeaknesses` tính lúc đọc từ lỗi chưa thuộc (ưu tiên = số lần × 0,5^(ngày từ lần gần nhất / 21), lấy 12), vẫn dạng "tag: giải thích" cho Hub; danh sách cũ trong JSON bị bỏ qua. Lượt nói thôi ghi dòng chữ tự do (bỏ `detectedWeaknessToTrack` khỏi schema). Lỗi đã thuộc quá 90 ngày được dọn khỏi JSON | Đại và bạn |
| 2.4 | `WeakTopicReader`; dòng `Workout` có `DetailTag`. **Đã làm 2026-12-12:** `WeakTopicReader.ReadAsync` gom câu tự học đã duyệt 90 ngày, lần placement gần nhất, lỗi nói chưa thuộc và dòng chủ điểm của ôn lỗi sai 90 ngày; trả số liệu thô từng nguồn, cờ "cần ôn" và ưu tiên theo 3.6. Chưa màn nào đọc (planner v2 ở GĐ3 sẽ dùng). Ôn lỗi sai ghi thêm một dòng mỗi chủ điểm (`DetailTag` = mã chủ điểm, chi tiết `{answered, correct}`), xem ghi chú dưới bảng. Số đếm nhãn của ngân hàng câu hỏi trả kèm `TopicCode`, để màn ngân hàng thấy nhãn mới rơi vào "khác" | Bạn |

**Ghi chú GĐ2 (2026-12-12):**
- Dòng chủ điểm của ôn lỗi sai ghi `Engagement` (không điểm, trọng số 0), không phải `Provisional` 0,4 như bảng 3.3. Chấm theo chủ
  điểm thì một bộ được tính nhiều lần (mỗi chủ điểm một lần), chủ điểm dưới 3 câu không được tính, và dòng chung `SourceRef` sẽ thay
  dòng kỹ năng (lát 1.4). Điểm kỹ năng vẫn lấy từ dòng kỹ năng như GĐ1; số câu đúng, sai của chủ điểm nằm trong chi tiết dòng.
- D7: mỗi câu tự học làm đúng trừ 0,4 × 0,5^(ngày / 21) khỏi ưu tiên, nhưng ưu tiên không xuống dưới một nửa phần của lỗi nói. Câu
  placement và ôn lỗi làm đúng không trừ.
- "≥ 2 lần mắc trong 30 ngày": mỗi lỗi lưu thêm `SeenAt`, tối đa 5 mốc mắc gần nhất (mắc hai lần trong một buổi thì ghi hai mốc), nên
  chỉ các lần trong 30 ngày được tính. Lỗi chưa có mốc nào (chưa mắc lại từ khi lưu mốc, hoặc do bản main ghi đè) thì tính như cũ: mắc
  lại trong 30 ngày là tính cả các lần trước. Lỗi cũ được mắc lại thì lưu thêm cả ngày mắc gần nhất trước đó.
- Nhãn mới (2026-12-12, thay cho việc báo coordinator): `LearningTopics.Of` tra bảng trước; nhãn không có trong bảng thì
  `LearningTopicKeywords` đoán chủ điểm theo từ trong nhãn (phần trước dấu ":" trước, rồi cả nhãn). Bộ từ khóa khớp bảng đã duyệt ở
  khoảng 97% nhãn ngân hàng (test đòi ít nhất 95%). Chỉ nhãn không có từ nào khớp mới vào "khác".
- AI tự học (prompt `self-study-writer-v5`) chỉ được chọn nhãn trong danh sách gửi kèm: nhãn ngân hàng ở kỹ năng và cấp đó, rồi một
  nhãn chung cho mỗi chủ điểm (`LearningTopicLabels.General`, ví dụ "Future forms"). Schema Gemini khóa `label` bằng `enum`, và
  `SelfStudyAiGate.Structure` vẫn loại câu có nhãn không ra chủ điểm cụ thể. Nên AI không còn đặt nhãn mới.
- Cảnh báo trên màn soạn câu hỏi khi nhãn người soạn gõ vẫn rơi vào "khác": chưa làm, vì cần chuỗi mới trong `en.json` và `vi.json`.
  API ngân hàng đã trả `TopicCode` cho việc này.
- Báo cáo và Fix it của một buổi nói (`GetStudentAiPracticeSessionDetailQuery`, `GetFixItItemsQuery`) lấy lỗi theo `SessionId`. Lỗi gộp
  theo chủ điểm thì buổi sau nhận lỗi về mình, nên buổi cũ có thể hiện ít lỗi hơn. Gộp theo tag trước đây cũng vậy, nay xảy ra nhiều
  hơn (phần của Đại, chưa sửa).
- Chủ điểm "khác" vẫn được đọc và có thể "cần ôn" (trong tool nghiệm thu, câu placement Ngữ pháp và Từ vựng mang nhãn giả nên rơi vào đó). Khi chọn bài ôn,
  planner v2 (lát 3.1) nên bỏ qua các chủ điểm `.other`.
- **Rà soát GĐ2 (2026-12-12):**
  - Đã sửa: bộ nhớ vẫn ghi `ActiveWeaknesses` (dòng của các lỗi chưa thuộc, cùng thứ tự với `MistakeMastery.ActiveWeaknesses`) để
    bản main dùng chung DB còn đọc được. Bản này không đọc lại danh sách đó. Bỏ thuộc tính khi main chạy code này.
  - Đã sửa: AI tự học không còn được gửi nhãn ngân hàng rơi vào "khác" (ví dụ nhãn "Grammar"), vì cổng kiểm tra sẽ loại câu dùng nhãn đó.
  - Đã sửa (người dùng chốt): lỗi đã thuộc bị mắc lại đếm lại số lần từ 1, không mang theo các lần cũ. Trước đó, một lỗi mắc 6 lần rồi
    đã thuộc, mắc lại 1 lần sẽ thành 7 lần tính như mới mắc, lên đầu danh sách và "cần ôn" ngay. Ngày mắc lần đầu vẫn giữ.
  - Đã sửa (người dùng duyệt, 2026-12-12): báo cáo, Fix it và bài ôn của một buổi nói đọc lỗi từ bản tóm tắt đã lưu của chính buổi đó
    (`SessionMistakes`), mỗi câu sai một mục. Trước đó hai câu sai cùng `grammar.present` chỉ hiện một câu, và buổi sau cùng chủ điểm
    lấy mất lỗi của buổi trước. Mỗi mục có id `{id lỗi trong bộ nhớ}~{id buổi}~{dòng}`; luyện Fix it vẫn ghi vào lỗi của chủ điểm
    trong bộ nhớ. Màn hình mở từ trước vẫn gửi id cũ và vẫn chạy. Frontend không phải sửa.
  - Đã sửa: dòng chủ điểm của ôn lỗi sai (`LearningEvidence.IsTopicDetail`) không còn được đếm vào `EvidenceCount`: một bộ ôn là một
    bằng chứng.
  - Đã sửa: "≥ 2 lần mắc trong 30 ngày" tính đúng nhờ `SeenAt` (xem ghi chú ở trên).

**GĐ3. Planner v2 và phiên ôn**

| Lát | Việc | Người làm |
|---|---|---|
| 3.1 | Gợi ý `Review` / `RecurringMistake`, kèm số liệu lý do. **Đã làm 2026-12-12 (đã commit, chưa push):** planner thêm luật 2c, sau "làm lại placement khi chạm trần" và trước "kỹ năng yếu nhất": chủ điểm "cần ôn" có ưu tiên cao nhất thành gợi ý `Review`, 5 phút, kèm tên chủ điểm và số liệu (số lần nói sai trong 30 ngày, số câu đã làm, số câu sai, lần gần nhất). Bỏ qua chủ điểm "khác" và âm. Mở đâu tùy nguồn lỗi (người dùng chốt): chủ điểm có lỗi nói chưa thuộc thì mở bài ôn lỗi sai, lỗi của chủ điểm đó lên trước; chỉ yếu ở tự học hoặc placement thì mở phiên tự học của kỹ năng, ưu tiên mọi nhãn ngân hàng của chủ điểm (một phần của 3.3). Gợi ý `Review` đứng đầu thì là bước viết của kế hoạch hôm nay (D4) | Bạn |
| 3.2 | Phiên ôn chạy trên hạ tầng tự học (hoặc giữ endpoint cũ, theo D5). **Đã làm 2026-12-12 (chưa commit), theo nhánh dự phòng của D5 (người dùng chốt):** giữ endpoint riêng, nhưng bộ câu gửi trình duyệt không còn đáp án và lời giải; server chấm từng câu từ khóa mã hóa (`POST workout/mistakes/check`) và nhớ lựa chọn đầu; bộ câu trả tên chủ điểm được đưa lên trước | Bạn |
| 3.3 | Tự học và nháp AI nhắm theo chủ điểm chung. **Đã làm 2026-12-12 (chưa commit), bản thu nhỏ (người dùng chốt):** phần phiên tự học đã có từ 3.1; thêm phần AI soạn nháp nhắm vào chủ điểm học sinh hay nói sai | Bạn |
| 3.4 | Áp quyết định D3 cho câu AI chưa duyệt. **Bỏ (người dùng chốt 2026-12-12):** D3 đổi lại, câu AI đã qua cổng vẫn tính cho mức luyện (xem mục 6) | Bạn |

**Ghi chú lát 3.1 (2026-12-12):**
- Điểm ôn lỗi sai giữ như GĐ2 (người dùng chốt): dòng kỹ năng mang điểm, dòng chủ điểm chỉ ghi số câu đúng, sai.
- Đọc dữ liệu: `RecommendationInputReader` đọc chủ điểm mà không thêm lần đi về DB. Câu đầu (dòng của học sinh) lấy thêm kỳ placement
  có điểm gần nhất. Câu tự học, dòng chủ điểm của ôn lỗi sai và câu placement có nhãn gộp vào một câu SQL (`UNION ALL`,
  `WeakTopicReader.AnswersAsync`), thay cho câu đọc nhãn tự học trước đây. `WeakTopicReader.ReadAsync` dùng cùng câu đó. Đo trên
  PostgreSQL 17 tạm: "hôm nay học gì" 6 lần đi về (ngân sách 6), đọc kế hoạch lần đầu trong ngày 9 (ngân sách 9), đổi mục tiêu 9 (9).
- Kế hoạch hôm nay: bước `Review` lưu `Kind` = "Review", `DetailTag` = mã chủ điểm, thêm `Target` (nơi mở). Bước mở bài ôn lỗi sai
  được nhận cả khi kỹ năng đó không đủ câu tự học. Bước `Review` mở bài ôn lỗi sai chỉ xong khi hôm nay có một bài ôn hỏi về đúng
  chủ điểm đó (dòng chủ điểm của bài ôn, `DetailTag` = mã chủ điểm); bài ôn chỉ về chủ điểm khác, hay một bộ tự học của kỹ năng, không
  tính (người dùng chốt sau khi thử trên app, 2026-12-12: trước đó mọi bài ôn có kỹ năng đó đều tính, kể cả bài làm trước khi có bước).
  Bước `Review` mở tự học thì xong khi có một bộ tự học của kỹ năng đó. Bài ôn lỗi sai không trả cho bước khác. Đọc dòng chủ điểm nằm
  chung câu SQL đọc bài đã xong (`UNION ALL`, phần sổ đứng đầu), nên không thêm lần đi về DB. Bước lặp lại để đủ mục tiêu là bài luyện
  thường.
- Bài ôn lỗi sai nhận `topic` (`POST workout/mistakes`): lỗi của chủ điểm đó lên trước, rồi đến lỗi khác như cũ. Phiên tự học nhận
  `detailLabel` là mã chủ điểm của đúng kỹ năng: mọi nhãn ngân hàng thuộc chủ điểm (`LearningTopics.Of`) được ưu tiên, phiên nhớ nhãn
  đầu tiên có trong bộ câu làm trọng tâm.
- Giao diện (người dùng duyệt chuỗi mới): Hub, thẻ kế hoạch hôm nay, Tổng quan, Hồ sơ hiện tên chủ điểm (không hiện mã), lý do
  `reasons.RecurringMistake` và số liệu `reviewCounts` (en, vi). Bước mở bài ôn lỗi sai đi tới `/student/self-study?review=1&topic=…`.
- Rủi ro đã chấp nhận (người dùng chốt): web main dùng chung DB, gặp kế hoạch do bản này lưu, sẽ hiện chữ thô `reasons.RecurringMistake`,
  bỏ qua `Target` và mở bước đó như một bộ tự học thường. Không sập: kỹ năng của bước vẫn là Ngữ pháp, Từ vựng hoặc Đọc.
- Một chủ điểm yếu ở tự học có thể ra hai gợi ý gần giống nhau: `Review` của chủ điểm, rồi "kỹ năng yếu nhất" với nhãn yếu nhất. Hub
  và kế hoạch chỉ lấy một bước mỗi kỹ năng, nên học sinh chỉ thấy bước `Review`.
- Màn ôn lỗi sai chưa nói chủ điểm nào được đưa lên trước (địa chỉ chỉ có mã). Đã sửa ở lát 3.2.
- Kiểm chứng (2026-12-12, chưa commit): 6216/6216 unit test; sáu luật mới đều có test bắt khi cố tình làm sai; tool nghiệm thu native
  trên PostgreSQL 17 tạm qua cả ngân sách lần đi về; `Helix.LearningAcceptance --verify` qua trên cùng cụm tạm (câu `UNION ALL` đọc
  đủ dòng ôn lỗi, câu tự học và câu placement); frontend `typecheck`, `eslint`, `test:i18n` 46/46, `test:learning-hub` 18 PASS (thêm
  cảnh bước `Review` mở bài ôn lỗi sai theo chủ điểm).
- Thử trên app (2026-12-12, student1, id 27): gợi ý `Review` cho "Câu hỏi và câu trả lời ngắn" (nói sai 4 lần trong 30 ngày, 5 câu sai
  1); bài ôn mở với chủ điểm đưa 2 lỗi của chủ điểm lên đầu bộ 5 câu. Người dùng duyệt xóa kế hoạch 12/12 của student1 trên DB chung
  (một dòng, một giao dịch có kiểm tra); kế hoạch lập lại có bước `Review` đứng đầu, thẻ đúng cả tiếng Anh và tiếng Việt, nút mở
  `/student/self-study?review=1&topic=grammar.questions`. Không nộp bài ôn nào. Nhãn thẻ vẫn ghi "Self-study" ("Tự học") cho bước mở
  bài ôn lỗi sai: muốn ghi "Ôn" cần thêm một chuỗi i18n. Đã sửa sau lát 3.2 (người dùng duyệt chuỗi `kindReview`).

**Ghi chú lát 3.2 (2026-12-12, chưa commit):**
- Vì sao không gộp vào phiên tự học (D5): bảng `self_study_items` bắt buộc khóa ngoại tới câu trong ngân hàng, mà câu ôn do AI viết
  không lưu vào ngân hàng. Gộp cần migration và đổi cách chấm của tự học. Người dùng chốt nhánh dự phòng của D5: giữ endpoint riêng,
  khóa đáp án mã hóa.
- Bộ câu (`POST workout/mistakes`) gửi trình duyệt không còn `acceptedAnswers` và `explanation`. Đáp án và lời giải nằm trong khóa mã
  hóa (`WorkoutAnswerKey`, sống 6 giờ, gắn với học sinh).
- Chấm từng câu: `POST workout/mistakes/check` nhận khóa, mã câu và lựa chọn, trả đúng/sai, đáp án và lời giải. Khóa hết hạn, của học
  sinh khác hay câu không có trong bộ đều trả 404. Lựa chọn đầu của mỗi câu được nhớ trong bộ nhớ của API (`IMemoryCache`, sống bằng
  khóa; API chạy một bản). Thử lại câu đã chấm vẫn trả lựa chọn đầu.
- Nộp bộ (`POST workout/submit-results`): server chấm theo lựa chọn đầu đã nhớ, rồi mới tới lựa chọn trình duyệt gửi cho câu chưa
  chấm. Nên xem đáp án rồi nộp lại đáp án đúng không đổi kết quả.
- Bộ câu trả `topic` (mã, tên tiếng Anh, tên tiếng Việt) khi được hỏi theo chủ điểm và bộ có lỗi của chủ điểm đó. Màn ôn hiện "Lỗi về
  {chủ điểm} được đưa lên trước." (chuỗi mới `selfStudy:review.topicFirst`, người dùng duyệt).
- Frontend: màn ôn gọi server cho từng câu (nút Kiểm tra chờ server, không chọn lại được khi đang chấm), đáp án và lời giải lấy từ kết quả
  chấm. Bỏ kiểu `AiWorkoutQuestion` cũ, thêm `AiReviewQuestion`, `WorkoutAnswerCheck`, `ReviewTopic`.

**Ghi chú lát 3.3 (2026-12-12, chưa commit):**
- Phiên tự học theo chủ điểm đã có từ 3.1 (`detailLabel` = mã chủ điểm, mọi nhãn ngân hàng của chủ điểm được ưu tiên).
- Thêm: việc nền soạn nháp AI (`SelfStudyAiTrigger`) đưa danh sách FOCUS cho người viết: nhãn yếu ở tự học, rồi nhãn chung của các chủ
  điểm học sinh hay nói sai trong kỹ năng đó (lỗi viết chưa thuộc, xếp theo số lần nói sai). Mỗi nhãn FOCUS đổi về đúng cách viết trong
  danh sách nhãn được phép (`SelfStudyAiGate.FocusOf`). Prompt `self-study-writer-v6`: khi FOCUS có nội dung, khoảng một nửa số câu viết
  về các điểm FOCUS, phần còn lại rải theo LABELS; nhãn của từng câu vẫn lấy từ LABELS.
- Không thêm lần đọc DB nào ngoài một lần đọc bộ nhớ lỗi trong việc nền.

**Ghi chú lát 3.4 (2026-12-12):**
- Bỏ. Người dùng chốt: câu AI được soạn vì kho thiếu câu cho đúng học sinh đó; không tính thì mất lý do soạn. Hiện trạng giữ nguyên:
  `SelfStudyScoring.Scores` (mức luyện) tính câu AI đã qua cổng 4 bước và không bị báo sai; `ScoresProfile` (hồ sơ) chỉ tính câu đã duyệt.

**Việc nhỏ đi kèm (2026-12-12, chưa commit):**
- Bước kế hoạch mở bài ôn lỗi sai ghi "Bước 1 · Ôn" thay cho "Tự học" (chuỗi mới `studentHome:hub.voyage.kindReview`).
- Router có `errorElement`: trang lỗi khi vẽ (như lỗi React #130 đã gặp trên web) hiện "Trang này vừa gặp lỗi" và nút "Tải lại trang"
  thay cho màn lỗi dành cho lập trình viên (chuỗi mới `common:crash.*`).
- Sửa lỗi màn "Đang chuẩn bị bộ" có thể chờ mãi: `useMutationState` chỉ thấy thay đổi sau khi đã đăng ký, nên khi server trả lời (lỗi hay
  thành công) trước lúc màn đăng ký thì màn không bao giờ biết. `StartingSet` đọc thẳng trạng thái lần bắt đầu mới nhất từ bộ nhớ
  mutation (`useSyncExternalStore`). `test:learning-hub` bắt được lỗi này ở cả bản HEAD trước khi sửa.

**Kiểm chứng GĐ3 lát 3.2, 3.3 và việc nhỏ (2026-12-12, chưa commit):**
- Backend: 6241/6241 unit test (thêm 20 test: 15 cho 3.2, 5 cho 3.3; test viết trước và thấy đỏ rồi mới viết code).
- `Helix.LearningAcceptance --verify` qua trên PostgreSQL 16 tạm, kể cả kịch bản 1 mới (mục 7). Cố tình không lùi đồng hồ một ngày thì
  kịch bản 1 báo lỗi đúng chỗ.
- Frontend: `typecheck`, `eslint`, `test:i18n` 46/46, `test:learning-hub` 18 PASS (thêm: chấm từng câu qua server, tên chủ điểm, nhãn
  "Ôn"), `test:self-study` 15 PASS, `test:student`, `test:routes`, `build` qua. Trang lỗi của router thử trên trình duyệt ở cả tiếng Anh
  và tiếng Việt, nút tải lại chạy. Hai test đỏ có từ trước, không liên quan: `test:proficiency` (nút làm lại placement) và
  `test:quality` (5 icon `Sparkles` ở phần bài tập).

**GĐ4. Ảnh chụp và giao diện**

| Lát | Việc | Người làm |
|---|---|---|
| 4.1 | Endpoint ảnh chụp, đo số lần đi về DB | Bạn |
| 4.2 | Hub ("Sửa lỗi của bạn"), Hồ sơ, Tổng quan chuyển sang ảnh chụp | Bạn |
| 4.3 | Bài lớp có câu hỏi ghi sổ theo chủ điểm từng câu (D1 đổi 2026-12-13, xem ghi chú 4.3) | Bạn |
| 4.4 | Dọn cột không ai ghi (migration, theo quy trình `RetainedMigrationHistory`) | Bạn |
| 4.5 | Planner chọn cả bước giao tiếp của kế hoạch ngày (H6); hỏi Đại trước | Bạn và Đại |

**Ghi chú cho GĐ4 (2026-12-12, sau khi bỏ trang `SelfStudyHome`):**
- Hub là nơi duy nhất chọn bài tự học.
- Lịch sử bài đã làm là ngăn kéo trên Hub, tải riêng khi mở (`GET sessions`): không đưa vào ảnh chụp.
- `POST sessions/leave-open?keepRecent=true` là lệnh ghi Hub gửi một lần khi mở. Giữ riêng, không gộp vào lệnh GET của ảnh chụp.

**Kế hoạch GĐ4 hoàn chỉnh (2026-12-13):** [learning-profile-gd4-plan.md](learning-profile-gd4-plan.md). Lát 4.3 theo kế hoạch đó:
nhãn chủ điểm gắn tự động bằng một việc nền khi bài lớp được xuất bản (không sửa prompt tách câu, mentor không phải làm gì), lưu ở bảng
riêng; bài đã xuất bản trước đó giữ nguyên, không gắn lại. Lát 4.5 (planner chọn bước giao tiếp, H6) được thêm.

**Làm trước một phần của 4.4 (2026-12-13, chưa commit, người dùng yêu cầu):**
- D8 "ngừng đọc ngay": `StudentAiContextSummaryDto` (API ngữ cảnh AI) bỏ `EffectiveCefrLevel`, `EffectiveCourseLevel`; không handler nào
  đọc ba cột `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` nữa. Cột và thuộc tính entity giữ tới khi xóa bằng migration.
  Hành vi không đổi vì ba cột luôn là giá trị mặc định: prompt luyện câu của học sinh chưa có trạng thái kỹ năng vẫn ghi "not measured
  yet"; mức câu nghe bỏ bước dự phòng theo bộ nhớ (bước đó luôn bị bỏ qua); màn mentor xem năng lực bỏ mục tiêu dự phòng từ
  `CoreProfileJson`; prompt bộ chính tả AI bỏ câu "Student current setting: A1, Beginner" (câu này nói sai mức cho mô hình; phần của
  người làm trò chơi, cần báo). Frontend bỏ `utils/studentLevel.ts`, dòng cấp khóa học ở thẻ mức Tổng quan và thẻ placement (luôn ẩn);
  ô "Mức hiện tại" trong bảng ngữ cảnh AI hiện mức placement đã đo thay cho "chưa đo" cố định.
- H8: Writing tạm ẩn khỏi hồ sơ (không có nguồn bằng chứng): bỏ khỏi danh sách kỹ năng "khác" của Hồ sơ và khỏi các kỹ năng học sinh chọn
  làm mục tiêu. Backend vẫn giữ Writing trong `CompanionSkills.All` (ràng buộc CHECK của sổ có nó); nhận xét AI chỉ nêu kỹ năng có dữ liệu.

---

## 6. Quyết định (đã chốt 2026-12-11, theo đề xuất)

| # | Câu hỏi | Đã chốt |
|---|---|---|
| D1 | Điểm mentor có vào sổ không, và ở loại nào | **Đổi 2026-12-13 (người dùng chốt):** không ghi điểm tổng của mentor (một con số không nói sai ở đâu, mỗi mentor chấm một kiểu). Chỉ ghi câu do máy chấm của bài lớp có câu hỏi, theo chủ điểm của từng câu (xem lát 4.3). Bài tự luận chưa ghi. Trước đó: `Final` 1,0 theo `SkillArea` |
| D2 | Điểm con của buổi nói vào Ngữ pháp và Phát âm, trọng số bao nhiêu | Ngữ pháp 0,3 (kiểm ngữ pháp khi nói chỉ là một phần); Phát âm 0,6 (đo bằng dịch vụ phát âm). Đại chốt |
| D3 | Câu AI chưa duyệt có tính cho mức luyện không | Tính cho mức luyện, không tính cho hồ sơ (đổi 2026-12-12, người dùng chốt; trước đó: không tính). Câu AI phải qua cổng 4 bước và chưa bị báo sai |
| D4 | Kế hoạch ngày: 3 trụ cố định hay theo planner | Theo planner, luôn có một bài viết và một bài giao tiếp |
| D5 | Ôn lỗi sai gộp vào phiên tự học hay giữ riêng | Gộp. Nếu chưa kịp thì giữ riêng, nhưng phải có khóa đáp án mã hóa |
| D6 | Danh sách chủ điểm | Đã đếm nhãn thật ngày 2026-12-11: danh sách ở mục 6.1 |
| D7 | Tự học làm đúng có ảnh hưởng lỗi nói cùng chủ điểm không | Chỉ hạ ưu tiên, không xóa lỗi |
| D8 | Dọn `EffectiveCefrLevel`, `EffectiveCourseLevel`, `CoreProfileJson` | Ngừng đọc ngay; xóa cột sau khi mọi nhánh đã gộp |
| D9 | Phân công | Đại: buổi nói, Fix it, quiz nghe, prompt rút lỗi. Người làm trò chơi: từ vựng, chính tả. Bạn: sổ, tự học, planner, placement, ảnh chụp, giao diện |

---

### 6.1 Danh sách chủ điểm (D6, đếm trên DB chung ngày 2026-12-11)

**Cách đếm:** một phiên `READ ONLY` trên DB chung, chỉ lấy số đếm theo nhãn, không đọc nội dung câu hay câu học sinh nói.

**Ngân hàng câu hỏi:** 461 nhãn khác nhau, trên 1.509 câu có nhãn:
- Ngữ pháp: 209 nhãn, 612 câu;
- Từ vựng: 223 nhãn, 654 câu;
- Đọc hiểu: 29 nhãn, 243 câu.

Cả hai ngân hàng (placement và tự học) đều có nhãn. Con số "193 nhãn" ở mục 1.7 là của ngày 2026-11-18.

**Lỗi khi nói:** mới có 10 học sinh có bộ nhớ luyện nói, 3 em có lỗi đã ghi.
- Tổng 87 lỗi: Ngữ pháp 70, Phát âm 10, Từ vựng 7.
- **70 lỗi ngữ pháp mang 58 nhãn khác nhau**, phần lớn chỉ xuất hiện một lần. Ví dụ, động từ nguyên mẫu có 5 nhãn: `infinitive-verb`,
  `infinitive-verb-form`, `infinitive-verb-structure`, `want-to-infinitive`, `infinitive-after-want-to`. Điều này xác nhận H3 và H4.
- Chưa lỗi nào ở trạng thái "đã thuộc".

**Kết quả gom thử:** một bộ quy tắc từ khóa (bản nháp) xếp được gần hết nhãn vào các chủ điểm dưới đây. Chỉ 2 nhãn ngân hàng
("Grammar", và "Phrasal verbs" bị gắn nhầm vào Ngữ pháp) và 1 nhãn lỗi nói (`asking-price`) rơi vào "khác".
Dữ liệu lỗi nói còn ít, nên danh sách sẽ được xem lại khi có thêm học sinh luyện nói.

**Ngữ pháp** (17 chủ điểm và "khác")

| Mã | Tên hiển thị | Nhãn ngân hàng / số câu | Lỗi nói |
|---|---|---|---|
| `grammar.be-have-there` | Động từ to be, have, there is / are | 8 / 32 | 1 |
| `grammar.present` | Thì hiện tại, chia động từ theo chủ ngữ | 9 / 31 | 9 |
| `grammar.past` | Thì quá khứ (đơn, tiếp diễn, used to, quá khứ hoàn thành) | 11 / 29 | 1 |
| `grammar.perfect` | Thì hiện tại hoàn thành | 16 / 41 | 4 |
| `grammar.future` | Nói về tương lai | 4 / 10 | 0 |
| `grammar.questions` | Câu hỏi và câu trả lời ngắn | 15 / 32 | 7 |
| `grammar.nouns-articles` | Danh từ, mạo từ, lượng từ, this / that | 16 / 39 | 14 |
| `grammar.pronouns-possessives` | Đại từ và sở hữu | 9 / 44 | 2 |
| `grammar.prepositions` | Giới từ | 9 / 18 | 5 |
| `grammar.adjectives-comparison` | Tính từ, trạng từ và so sánh | 10 / 15 | 1 |
| `grammar.modals` | Động từ khuyết thiếu, lời đề nghị lịch sự | 7 / 17 | 7 |
| `grammar.verb-patterns` | Mẫu động từ (to V / V-ing), câu mệnh lệnh | 12 / 50 | 11 |
| `grammar.sentence-structure` | Cấu trúc câu (thiếu chủ ngữ, thiếu động từ, trật tự từ) | 1 / 1 | 5 |
| `grammar.conditionals-wishes` | Câu điều kiện, wish | 17 / 48 | 0 |
| `grammar.passive-reported` | Bị động, câu tường thuật | 12 / 19 | 1 |
| `grammar.clauses-linking` | Mệnh đề quan hệ, liên từ, câu phức | 29 / 84 | 1 |
| `grammar.inversion-emphasis` | Đảo ngữ, câu nhấn mạnh, giả định (B2 trở lên) | 16 / 93 | 0 |
| `grammar.other` | Khác | 2 / 3 | 1 |

**Từ vựng** (6 chủ điểm theo dạng lỗi, 7 chủ điểm theo chủ đề)

| Mã | Tên hiển thị | Nhãn / số câu | Lỗi nói |
|---|---|---|---|
| `vocab.word-choice` | Chọn từ đúng nghĩa, từ dễ nhầm, đồng nghĩa và trái nghĩa | 51 / 156 | 5 |
| `vocab.collocations` | Kết hợp từ (do / make...) | 30 / 137 | 2 |
| `vocab.phrasal-verbs` | Cụm động từ | 24 / 60 | 0 |
| `vocab.dependent-prepositions` | Giới từ đi kèm (afraid of, interested in...) | 13 / 31 | 0 |
| `vocab.word-forms` | Từ loại (gộp cả nhãn "Word forms" đang nằm trong Ngữ pháp) | 14 / 26 | 0 |
| `vocab.idioms` | Thành ngữ | 14 / 23 | 0 |
| `vocab.theme.everyday` | Cuộc sống hằng ngày: màu sắc, số, thời gian, sở thích | 18 / 41 | 0 |
| `vocab.theme.people` | Con người: gia đình, nghề nghiệp, cơ thể, cảm xúc | 16 / 49 | 0 |
| `vocab.theme.home-school` | Nhà và trường học | 12 / 31 | 0 |
| `vocab.theme.food-shopping` | Ăn uống, mua sắm, quần áo | 13 / 44 | 0 |
| `vocab.theme.places-travel` | Nơi chốn, đi lại | 9 / 23 | 0 |
| `vocab.theme.nature` | Thời tiết, động vật, môi trường | 9 / 30 | 0 |
| `vocab.theme.work-health-tech` | Công việc, sức khỏe, công nghệ | 6 / 9 | 0 |

**Đọc hiểu** (5 chủ điểm): `reading.detail` (tìm chi tiết, 15 nhãn / 193 câu), `reading.main-idea` (ý chính, mục đích, 5 / 19),
`reading.inference` (suy luận, thái độ, 5 / 16), `reading.sequence-cause` (trình tự, nguyên nhân và kết quả, 3 / 12),
`reading.vocab-in-context` (đoán nghĩa từ trong ngữ cảnh, 1 / 3).

**Phát âm:** mỗi âm là một chủ điểm (`sound./oʊ/`, `sound./k/`, `sound./v/`...), dùng lại `MinimalPairBank`. Hiện có 6 âm trong lỗi nói.

**Ghi chú triển khai** (lát 2.1):
- Bộ quy tắc từ khóa chỉ là bản nháp để đếm. Code thật dùng **bảng ánh xạ tường minh** (nhãn → mã), có test phủ mọi nhãn
  đang có trong DB. Nhãn mới chưa có trong bảng thì vào "khác" và được báo cho coordinator.
- Một chủ điểm có thể nhận câu từ nhiều kỹ năng: ví dụ `vocab.word-forms` nhận cả các nhãn "Word forms" đang nằm trong Ngữ pháp.
  Dòng sổ vẫn ghi kỹ năng thật của câu.
- Học sinh PreA1–A2 chỉ thấy những chủ điểm mình có lỗi, nên danh sách dài không làm rối giao diện.
- **Bảng đã chốt (2026-12-12):** `learning-topics-mapping.md`. Số nhãn mỗi chủ điểm trong các bảng trên là của bản nháp từ khóa.
  Bảng chốt xếp nhãn "Nhóm: chi tiết" theo nhóm, nên vài chủ điểm lệch: ví dụ `grammar.perfect` còn 10 nhãn / 17 câu vì các nhãn
  quá khứ hoàn thành về `grammar.past`.

## 7. Nghiệm thu

- **Test đơn vị:**
  - mỗi bộ ghi: idempotent, không ghi khi bài không hợp lệ;
  - bộ tính trạng thái giữ dòng mới nhất;
  - ánh xạ chủ điểm;
  - `WeakTopicReader`;
  - planner v2: bảng các trường hợp.
- **Chạy thật (`Helix.LearningAcceptance`, DB tạm):**
  1. Học sinh nói sai thì quá khứ 3 lần qua 2 buổi. Hub gợi ý ôn "Thì quá khứ", lý do ghi "3 lần". Học sinh làm phiên ôn đúng ở 2 ngày
     khác nhau. Kết quả: lỗi thành "đã thuộc", sổ có dòng Ngữ pháp, gợi ý đổi.
  2. Trình duyệt gửi kết quả đúng giả: trạng thái lỗi và sổ không đổi.
  3. Làm quiz nghe: kỹ năng Nghe có điểm, và mức câu nghe lấy theo sổ.

  Trạng thái (2026-12-12): kịch bản 2 và 3 đã có trong tool (học sinh `review` và `listen`) và qua. Kịch bản 2 kiểm thêm: gửi không kèm
  khóa, khóa bị sửa, khóa của học sinh khác đều bị từ chối và không đổi gì; gửi lại cùng bộ với đáp án đúng cũng không đổi gì; âm yếu
  không bị bài trắc nghiệm động tới; ôn lỗi sai tính là ngày học. Kịch bản 1 chờ GĐ2–3; riêng luật "đúng ở 2 ngày khác nhau" đã có
  unit test.

  Trạng thái GĐ2 (2026-12-12): kịch bản 2 kiểm thêm mỗi bộ ôn để lại một dòng không điểm cho mỗi chủ điểm, và điểm Ngữ pháp vẫn 0,5.
  Tool đọc `WeakTopicReader` trên PostgreSQL tạm cho học sinh `review` (chủ điểm của 5 lỗi; 4 lỗi viết, mỗi lỗi 2 câu ôn) và `placedAi`
  (câu placement và câu tự học có nhãn), và qua. Phần nói của kịch bản 1 (2 buổi nói, gộp 3 lần) cần thêm bản giả cho bước tóm tắt
  buổi nói; làm cùng GĐ3. Chạy lại sau khi thêm từ khóa và nhãn chung cho AI tự học (2026-12-12): qua.

  Trạng thái GĐ3 (2026-12-12, chưa commit): kịch bản 1 đã có trong tool (học sinh `speak`) và qua trên PostgreSQL 16 tạm. Tool thay
  bước AI của buổi nói bằng một bạn nói giả (`IAiPersonalizationService`, chỉ nằm trong tool, không sửa code buổi nói) và thay đồng hồ
  của server bằng đồng hồ tiến được một ngày (`IDateTimeService`). Hai buổi nói tự do gộp lại thành một lỗi "Thì quá khứ" nói sai 3 lần;
  Hub gợi ý ôn chủ điểm đó trong bài ôn lỗi sai, ghi 3 lần, đứng đầu sau bài placement; bài ôn mở theo chủ điểm, làm đúng hôm nay (1 ngày
  đúng) và ngày mai (đồng hồ tiến một ngày) thì lỗi thành "đã thuộc"; mỗi bài ôn để lại một dòng Ngữ pháp và một dòng chủ điểm không
  điểm; gợi ý ôn biến mất. Dòng Ngữ pháp không điểm vì mỗi bài chỉ có 1 câu (dưới số câu tối thiểu để chấm).
- **Đo:** số lần đi về DB của ảnh chụp nằm trong ngân sách (bộ native).
- **Giao diện:** `test:learning-hub`, `test:learning:live`, `test:proficiency`.
