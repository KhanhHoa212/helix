# Learning companion: kế hoạch chi tiết (phần Placement và Tự học cá nhân hóa)

> Soạn ngày 2026-11-18. Đây là bản chi tiết hoá của kế hoạch gốc "Learning Hub + Bộ nhớ đồng hành"
> (Claude Doc, https://claude.ai/artifact/M7Pg7w8VZ4EHUcD9Jz6GiC) cho **phạm vi mà Khánh Hòa phụ trách**.
> Sau khi làm xong, file này được mở rộng thành bản bàn giao cho Đại (xem WP7).
> Mọi ước lượng thời gian là ước lượng thô, chưa được kiểm chứng.

## 0. Tiến độ (cập nhật 2026-11-19, sau khi PR #128 được gộp)

Phần placement, sổ bằng chứng và phép đo v3 **đã nằm trong `develop`** (Merge pull request #128, `a4bb1eff`); nhánh `feature/de180869/adaptive-placement-test` đã gộp xong,
việc mới làm trên một nhánh cắt từ `develop`. Các migration đã áp lên DB dùng chung ngày 2026-11-19.

| Phần | Tình trạng |
|---|---|
| WP0: placement 4 pha A–D vào nhánh chung | **Xong**, đã gộp vào `develop` |
| Bước 1 (WP1): sổ bằng chứng, bộ ghi, bộ tính trạng thái, lệnh dựng lại | **Xong**, đã gộp. Migration `AddStudentLearningEvidence` đã áp lên DB dùng chung |
| Bước 2 (WP2): placement ghi vào sổ, lệnh điền lại kết quả cũ | **Xong**, đã gộp. Đã ghi sổ thật: bài placement thật số 47 để lại 3 dòng `Final` có mức (Grammar C2, Reading C2, Vocabulary C1) |
| **Phép đo placement v3** (ngoài kế hoạch gốc, làm xen vào vì mức theo kỹ năng của bước 3 đến 5 dựa vào nó) | **Xong**, đã gộp, migration `AllowPlacementAlgorithmV3` đã áp. Đã chạy thật trên DB dùng chung (bài số 47): làm gần như đúng hết ra C2 sau 32 câu, 7 phút 13 giây, 0 câu lặp. Chi tiết ở [`placement-measurement-plan.md`](placement-measurement-plan.md) mục 11 và [`placement-v3-handover.md`](placement-v3-handover.md) |
| Câu hỏi bị lỗi đề trong ngân hàng placement (câu Vocabulary mức C2 chỉ hiện "Question 1", `family_id` 260) | **Xong**: bạn đã sửa lại đề |
| Thời gian chờ làm lại placement, từ 0 lên 5 ngày (`RetakeCooldownDays`) | **Tạm hoãn theo quyết định của bạn, chưa làm.** Trong `develop` vẫn là 0, tức học sinh làm lại được ngay. Phải xử lý trước khi phát hành cho học sinh |
| **Bước 3 (WP3): AI dùng mức đúng của từng kỹ năng** | **Xong, chưa commit** (2026-11-19). Ngữ cảnh AI có `SkillLevels` đọc từ trạng thái kỹ năng của sổ; hai prompt luyện tập nói mức của đúng kỹ năng; kỹ năng mặc định chỉ chọn trong Grammar, Vocabulary, Reading. 3892 test backend, kịch bản native 12 qua, đã thử Gemini thật hai lần. Chi tiết ở mục 6 |
| **Bước 3b: hai bộ sinh câu luyện tập chuyển sang DeepSeek** | **Xong, chưa commit** (2026-11-19). Công tắc `Ai:PracticeProvider` (mặc định DeepSeek, quay lại Gemini bằng cấu hình). 4006 test backend xanh, đã chạy DeepSeek thật. Chất lượng ở mức khó cao chỉ gần bằng Gemini, xem "Kết quả" ở mục 6. Luyện nói, bài nghe, bài luận vẫn là Gemini |
| Bước 4 (WP4): bộ gợi ý hôm nay nên học gì | **Xong, chưa commit** (2026-11-19). Hàm thuần `RecommendationPlanner`, bộ đọc chỉ đọc 7 câu lệnh, endpoint `GET api/student/self-study/recommendations`. 3931 test backend, kịch bản native 13 qua. Chưa có giao diện (bước 5). Chi tiết ở mục 6 |
| Bước 5 (WP5): phiên tự học v0 | Chưa bắt đầu (nguồn `SelfStudy` và trọng số 0,4 đã có sẵn trong bộ trọng số) |
| WP6, WP7 | Chưa bắt đầu. WP7 cần thêm một đoạn về luật "mức hiện tại" của placement v3 |
| **Cổng A**: mở PR placement | **Xong**: PR #128 đã gộp vào `develop` |
| **Cổng B**: áp migration | **Xong ngày 2026-11-19.** Một transaction có kiểm tra gồm `AddStudentLearningEvidence`, `AddNotificationUserCreatedIndex`, `AddMentorAndScheduleNotificationTypes`, `AllowPlacementAlgorithmV3` (`AddCancelledAttemptStatus` đã có từ trước). Từ giờ placement ghi sổ bằng chứng khi có bài hoàn tất |

### Làm tiếp theo (thứ tự đề xuất, soạn 2026-11-19)

Còn lại khoảng 6 đến 9 ngày làm việc sau khi bước 3 và 4 xong (ước lượng thô, chưa kiểm chứng, chưa tính thời gian chờ Đại).

| # | Việc | Ước lượng | Cần gì trước |
|---|---|---|---|
| 1 | Cắt nhánh mới từ `develop` cho phần cá nhân hóa (nhánh cũ đã gộp). **Chưa cắt:** thư mục làm việc dùng chung còn thay đổi chưa commit của phiên khác, nên chỉ cắt lúc bạn bảo commit | nửa giờ | Không |
| 2 | ~~**Bước 3**: AI dùng mức theo kỹ năng~~ **Xong** (2026-11-19), chưa commit | đã làm | Không |
| 2b | **Bước 3b**: chuyển hai bộ sinh câu luyện tập sang DeepSeek (công tắc `Ai:PracticeProvider`, quay lại Gemini được bằng cấu hình) | 2,5 đến 3 ngày | Xác nhận D12 (dữ liệu lời nói gửi sang DeepSeek) và chắc khóa DeepSeek còn số dư |
| 3 | ~~**Bước 4**: bộ gợi ý~~ **Xong** (2026-11-19), chưa commit | đã làm | Không |
| 4 | **Nhắn Đại** (làm sớm vì phải chờ người): hợp đồng dùng chung của sổ, cách ghi bài nghe và luyện nói, dữ liệu lỗi nói cho luật R3 | song song | Tin nhắn gợi ý ở mục 9 |
| 5 | **Bước 5**: tự học v0, bắt đầu bằng lát 5.0 (chứng minh trên PostgreSQL thật rằng phiên học không kế hoạch chạy được). Nếu một trigger của DB chặn thì dừng và hỏi bạn (cổng C) | 6 đến 8 ngày | Bước 4 để chọn câu theo gợi ý |
| 6 | **WP7**: file bàn giao cho Đại, gồm luật "mức hiện tại" của placement v3 | 0,5 ngày | Bước 3 xong |
| 7 | **WP6**: màn hình "Bộ nhớ của tôi" trên Learning Hub | chưa ước lượng | Chưa có người nhận |

**Việc còn lại của placement** (không chặn các bước trên):

- Chạy thử trên màn hình thật hai ca chưa kiểm tra: học sinh sai nhiều (kỳ vọng PreA1 hoặc A1), và thẻ học sinh cùng tổng quan Coordinator hiển thị mức hiện tại.
- Hiệu chỉnh v3 bằng dữ liệu thật khi đã có đủ bài làm (hiện mới có vài bài thật; các ngưỡng đang dựa trên mô phỏng), xem WP7 của `placement-measurement-plan.md`.
- Phiên placement báo còn 11 file chưa commit (có sửa nút Publish); chưa kiểm tra chúng đã vào PR #128 hay chưa.
- Đặt lại `RetakeCooldownDays` lên 5 (đang tạm hoãn, xem bảng trên).

## 1. Ai làm phần nào

| Phần | Người phụ trách | Ghi chú |
|---|---|---|
| Placement test (đo mức) | Khánh Hòa | Đã làm xong 4 pha A–D và phép đo v3, đã gộp vào `develop` (PR #128, 2026-11-19). |
| Tự học cá nhân hóa (gợi ý việc học, đường học, phiên tự học) | Khánh Hòa | Chưa bắt đầu. |
| **Bộ nhớ kỹ năng và năng lực của học sinh (dùng chung)**: sổ bằng chứng + bộ tính trạng thái kỹ năng | **Dùng chung** Khánh Hòa và Đại | Mọi hoạt động (placement, tự học, luyện nói, bài mentor) cùng ghi vào và cùng đọc từ đây để có một cái nhìn tổng quan duy nhất về học sinh. Claude làm phần nền giúp Khánh Hòa. Phần tính toán thuần đã viết và đã commit. |
| Speaking (luyện nói, ghi bằng chứng nói, chế độ "guided") | Đại | Đại ghi bằng chứng speaking vào bộ nhớ chung và đọc mức từ đó. Không đổi hành vi speaking khi chưa trao đổi với Đại. Xem WP7. |
| Giao diện Learning Hub v2 | **Chưa có người nhận** | Kế hoạch gốc ghi cần chốt với người đang sửa các file hub. |

**Đã xác nhận (2026-11-18):** phần liên quan đến cá nhân hoá, bộ nhớ kỹ năng và năng lực của học sinh được
**dùng chung** giữa hai người, để cả placement, tự học và speaking cùng nuôi một bức tranh tổng thể của học
sinh. Hệ quả cho thiết kế: sổ bằng chứng và bộ tính trạng thái phải có **một hợp đồng rõ ràng** cho cả hai bên
(ai được ghi gì, đọc mức thế nào), và các quy tắc "không được phá" ở bản bàn giao (WP7) là bắt buộc với cả hai.

## 2. Những điều đã chốt

1. **Mức AI theo từng kỹ năng.** AI dùng mức đã đo của đúng kỹ năng đó. Chưa đo thì là "chưa biết": AI bắt đầu
   dễ rồi tự chỉnh. Không còn coi mọi học sinh là A1.
2. **Placement làm đủ câu nhưng không đạt mức** (ví dụ Grammar toàn sai) không bị bỏ qua. Nó được ghi thành
   bằng chứng ước lượng có điểm (Provisional) và được đánh dấu cần kiểm tra lại. Nó cho biết em yếu chỗ nào,
   nhưng **không** gán một mức.
3. **Speaking và Pronunciation giữ "chưa biết"** cho đến khi có nguồn đo thật. Không suy ra từ kỹ năng khác.
4. **Nguồn sự thật là bảng sổ bằng chứng mới** ("cách B", đã chốt 2026-11-18); `student_ai_memories` được dùng lại làm nơi lưu
   *kết quả tổng hợp* (xem mục 3).
5. Placement: quy tắc đã thống nhất trước đó (ngưỡng 24 câu, Quit = hủy, cooldown 5 ngày) vẫn giữ nguyên.
   Hiện cooldown đang tạm đặt **0 (không giới hạn)** để test; phải đặt lại 5 trước khi đưa cho học sinh.
   Ngày 2026-11-19 bạn quyết định **tạm hoãn** việc đặt lại, nên vẫn là 0 trong `develop`.
   Nhãn "chưa đạt A1" từng được thống nhất là *tạm thời, cho đến khi có câu PreA1*. Câu PreA1 đã đủ (mục 5) và **giới hạn A1 đã được
   bỏ (2026-11-18)**: học sinh thấp nhất có thể thấy "chưa đạt mức PreA1". Đã sửa trong `AdaptivePlacementPolicy.Decide` và đã commit.
6. **Bộ nhớ kỹ năng và năng lực của học sinh dùng chung** cho Khánh Hòa và Đại (xem mục 1).
7. **Ngân hàng câu hỏi** cho placement và tự học đã được nạp gần đủ (kiểm tra ở mục 5).
8. **`develop` đã nhận code listening của Đại (PR #122, 2026-11-18)**: xem mục 6 để biết hệ quả cho kế hoạch.
9. **Luyện tập AI do DeepSeek sinh (quyết định 2026-11-19):** chỉ hai bộ sinh câu (theo kỹ năng, theo lỗi) chuyển sang DeepSeek; phần còn lại của AI Practice vẫn là Gemini. Chi tiết ở bước 3b.

## 3. Vì sao cần bảng mới, và `student_ai_memories` được dùng ra sao

Bảng `student_ai_memories` **vẫn được dùng**, nhưng không thể là nơi lưu chính. Hiện trạng trong code:

- Mỗi học sinh một dòng, các cột JSON bị **ghi đè**. Chỉ cột `LearningMemoryJson` có người ghi (4 handler
  của luyện nói/workout/fix-it). Cột `SkillMasteryJson` có người đọc nhưng **chưa ai ghi**.
- Cột `EffectiveCefrLevel` có giá trị mặc định "A1" do chính cột đó đặt, không ai đo.

Lý do không chỉ dùng bảng này:

| Vấn đề | Hệ quả nếu chỉ dùng JSON trong một dòng |
|---|---|
| Ghi đè, không có lịch sử | Không biết một con số đến từ đâu, từ ngày nào. Không dựng lại được khi đổi luật tính. |
| Nhiều chức năng cùng đọc-sửa-ghi một dòng | Hai hoạt động kết thúc gần nhau gây xung đột ghi. Đây đã là lỗi thật, được vá bằng cơ chế thử lại. Thêm placement và tự học vào cùng JSON sẽ làm nặng thêm. |
| Chỉ một nguồn (luyện nói) ghi | Placement, bài mentor, tự học không có chỗ ghi đúng nghĩa. |
| Không gỡ được một mục | Học sinh không xoá/ẩn được điều hệ thống đang nhớ (Phase 6 của kế hoạch gốc). |

Thiết kế:

- **Sổ bằng chứng** `student_learning_evidence` (mới, chỉ thêm, không sửa/xoá): mỗi hoạt động ghi một dòng
  kèm nguồn, kỹ năng, điểm, độ tin cậy, thời điểm.
- **Kết quả tổng hợp** tính từ sổ rồi ghi vào `student_ai_memories.SkillMasteryJson` (cột đã có, kiểu jsonb,
  thuộc lược đồ được giữ nguyên, **không cần migration cho phần này**). Chỉ **một** bộ ghi duy nhất được ghi cột này.
- `LearningMemoryJson` (lỗi đang theo dõi) giữ nguyên, thuộc phần speaking.

**Phương án nhẹ hơn nếu muốn tránh migration:** bỏ sổ, ghi thẳng kết quả vào `SkillMasteryJson` từ placement và
tự học. Nhanh hơn, nhưng mất lịch sử, mất khả năng dựng lại, và dễ xung đột ghi. Mặc định của kế hoạch này là
**giữ sổ**. Đổi sang phương án nhẹ thì WP1 rút còn khoảng một nửa, WP2 đổi nơi ghi, và Phase 6 (ẩn/xoá) phải thiết kế lại.

## 4. Mặc định A1 nằm ở đâu

Không chỉ ở speaking. Giá trị "A1 / Beginner" là **mặc định của cột** trong dòng bộ nhớ dùng chung, nên mọi
chức năng AI đọc dòng này đều thấy nó (luyện nói, workout, drill, tóm tắt phiên).

- **Đã sửa ở Phase 0:** 4 prompt Gemini giờ ghi "not measured yet, start easy" khi mức là mặc định chưa đo.
- **Còn sót:** `AiCallPlan.IsGuided` (chế độ "guided" của cuộc gọi luyện nói) vẫn coi A1 mặc định là học sinh mới
  bắt đầu, nên gần như mọi học sinh vào chế độ này. Đây là phần speaking của **Đại**, chỉ báo cáo, chưa sửa.
- **Cách sửa gốc (WP3):** ngừng dùng `EffectiveCefrLevel` làm mức. Mức lấy theo từng kỹ năng từ kết quả tổng hợp.

## 5. Ngân hàng câu hỏi hiện có (kiểm tra ngày 2026-11-18, chỉ đọc)

Số liệu lấy từ database dùng chung. Chỉ tính câu **đã duyệt, đủ điều kiện và đã niêm phong**.

**Ngân hàng Placement (bank 4)**

| Kỹ năng | PreA1 | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|---|
| Grammar | 11 | 19 | 32 | 28 | 24 | 26 | 10 |
| Vocabulary | 12 | 29 | 27 | 27 | 25 | 19 | 14 |
| Reading | 9 | 12 | 24 | 25 | 14 | 12 | 12 |

- Đã tính đúng theo hình dạng mà bộ chọn câu dùng (Grammar và Vocabulary là nhóm một câu, Reading là nhóm có bài đọc). Mọi kỹ năng
  ở mọi mức đều có từ 9 câu trở lên, trong khi router cần ít nhất 4 câu mỗi mức. Nghĩa là **cả bảy mức đều dùng được**,
  PreA1 không còn mỏng như lần kiểm tra trước (Grammar 1, Reading 0) và Reading đã có C1, C2.
- Hệ quả: các cơ chế sàn/trần của router vẫn đúng, nhưng giờ chúng chỉ xuất hiện ở hai đầu thật (PreA1 và C2).

**Ngân hàng Tự học (bank 5)**: 378 câu đã duyệt, tất cả trắc nghiệm một đáp án.

| Kỹ năng | Số câu | Dạng nhóm | Mức |
|---|---|---|---|
| Grammar | 136 | 136 nhóm một câu | PreA1 đến C2, mỗi mức từ 9 câu |
| Vocabulary | 142 | 142 nhóm một câu | PreA1 đến C2, mỗi mức từ 10 câu |
| Reading | 100 | 20 nhóm, mỗi nhóm một bài đọc và 5 câu | PreA1 đến C2, mỗi mức từ 10 câu |
| Listening, Speaking, Writing, Pronunciation | 0 | không nằm trong ngân hàng câu hỏi | |

- **327 trên 378 câu có nhãn chi tiết** (193 nhãn khác nhau: Grammar 98, Vocabulary 71, Reading 24), ví dụ "Future: be going to",
  "First conditional". Đây là chỗ nối cho cá nhân hoá: có thể chọn câu đúng điểm học sinh hay sai.
- **Chưa có hoạt động học (`learning_activity_versions`) nào, và 0 kế hoạch, 0 phiên học.** Chỉ có câu hỏi và nhóm câu, chưa ai
  ghép chúng thành "hoạt động" mà bảng kế hoạch yêu cầu.
- **Điều quan trọng đã xác minh trong trigger của DB:** một khối câu hỏi tự học chỉ cần **một phiên học đang chạy** và một nhóm
  câu đã duyệt thuộc ngân hàng tự học (cùng bản chính sách dạng object). **Không bắt buộc** có kế hoạch hay hoạt động học.
  Bắt buộc chúng chỉ khi gắn với một bước kế hoạch. Theo trigger phát khối câu, tự học cá nhân hoá có vẻ chạy được **trên DB hiện có, không cần migration**.
  Mới kiểm trigger phát khối câu, **chưa** kiểm hết các trigger lưu câu trả lời và chấm điểm, nên điều này cần được xác nhận bằng test native
  ngay ở đầu WP5 trước khi coi là chắc.

## 5b. Code mới trên `develop` (PR #122 của Đại, kiểm tra 2026-11-18)

PR gồm 5 commit về bài nghe có câu hỏi (lấy phụ đề YouTube, AI viết câu hỏi, giao diện làm bài) và **4 migration**:
`DropShadowingAttempts`, `AddListeningQuizzes`, `AddListeningQuizResults`, `AddStudentListeningVideos`. Kết quả kiểm tra:

- **Vấn đề "DB đi trước `develop`" đã hết.** Cả bốn migration vừa nằm trong `develop`, vừa đã có trong lịch sử migration của DB dùng chung.
  Phần còn chờ áp chỉ là của chúng ta: `RemoveProgramHopeSchoolReportSharing` và `AddCancelledAttemptStatus`.
- **Bạn làm phần listening chính là Đại.** Việc "phối hợp migration" vì thế là trao đổi trực tiếp với Đại, không cần tìm thêm người.
- **Không xung đột.** Gộp thử `develop` với toàn bộ phần của chúng ta (trong thư mục tạm, không đụng working tree): không có xung đột
  văn bản; build sạch; 3562/3562 test backend pass; EF báo "no changes" với mô hình đã gộp; frontend sạch typecheck, lint, i18n, quality
  và kịch bản trình duyệt của Hub.
- **Shadowing đã bị gỡ hoàn toàn** (bảng, code backend, test, giao diện). Nên không còn nguồn bằng chứng Shadowing. Khối "Shadowing" ở Hub
  được thay bằng khối Listening.
- **Có nguồn dữ liệu Listening thật**, trái giả định cũ của kế hoạch gốc ("Listening chưa có dữ liệu"). Mỗi lượt làm bài nghe lưu số câu, số câu
  đúng ngay lần đầu và số câu đúng cuối cùng, **do server chấm** (`listening_quiz_attempts`). Câu hỏi do AI viết (nhắm A2 đến B2) nên là bằng chứng
  ước lượng (Provisional), không phải đo mức. Đã thêm nguồn `ListeningQuiz` (trọng số khởi điểm 0.4) vào chính sách và bỏ `Shadowing`.
  Việc ghi bằng chứng từ bài nghe thuộc phần của Đại (WP7). Kết quả là Listening có dữ liệu và trạng thái nhưng **chưa có mức**.
- **Thứ tự migration và việc commit đã được xử lý trong WP0 (2026-11-18):** `AddCancelledAttemptStatus` được tạo lại sau khi gộp `develop` (mã `20261118095407`), và phần việc của phiên khác (tăng tốc duyệt catalog) được tách thành commit riêng. Lúc gộp `develop` lần cuối đã có thêm PR #123 (xác thực) với hai migration `HardenAuthTokensAndSessions` và `AddOutboxEmailExpiry`.

## 6. Các gói công việc (work package)

Mỗi gói có điều kiện nghiệm thu. Không gói nào được coi là xong nếu chưa chạy test tương ứng.

### WP0. Đưa phần placement vào nhánh chung: **xong ngày 2026-11-18**

- Đã chia thành 7 commit, gộp `develop` (đến PR #123) không xung đột, tạo lại migration `AddCancelledAttemptStatus`
  với mã `20261118095407`, và đã đẩy lên `feature/de180869/adaptive-placement-test`. Đã chạy: 3610 test backend, bộ kiểm tra
  PostgreSQL 17 (10 kịch bản), typecheck, lint, quality, i18n và ba kịch bản trình duyệt.
- Việc đi kèm đã xong: PR #128 đã gộp vào `develop`; migration đã được duyệt và áp lên DB dùng chung (2026-11-19).
  Còn **thuộc về bạn**: chạy script xoá dữ liệu placement của student 2; đặt lại cooldown thành 5 ngày (đang tạm hoãn).

### Kế hoạch thực hiện các bước 1 đến 5 (soạn 2026-11-18, sau khi đọc lại code)

Năm bước nối với các gói WP1 đến WP5 như sau: bước 1 = WP1, bước 2 = WP2, bước 3 = WP3, bước 4 = WP4, bước 5 = WP5 (v0).

**Nguyên tắc chung cho cả năm bước**

1. Mỗi bước chia thành các lát nhỏ. Mỗi lát một commit, có test riêng, build và test xanh rồi mới sang lát sau. Không commit khi bạn chưa nói.
2. Migration chỉ được **viết** và kiểm bằng cụm PostgreSQL tạm. **Áp** lên DB dùng chung chỉ khi bạn duyệt. Nên gom một lần duyệt cho
   migration "huỷ placement", migration "sổ" và các migration `develop` còn chờ (sao lưu, diễn tập trên bản khôi phục, một transaction có kiểm tra).
3. Mã mới chạm vào bảng mới phải kiểm tra "schema đã có chưa" như `HasPlacementCancelSchemaAsync`. Chưa áp migration thì tính năng
   im lặng bỏ qua, **không được làm hỏng bài placement đang chạy**.
4. Không đổi hành vi speaking của Đại. Trạng thái kỹ năng là bộ nhớ chung: chỉ có **một** nơi được ghi `SkillMasteryJson`.
5. i18n en/vi cùng lúc; chưa có dữ liệu thì hiện trạng thái "chưa khả dụng" rõ ràng, không dữ liệu giả; mọi ngưỡng đặt trong một chỗ và ghi rõ "chưa hiệu chuẩn".

```
Bước 1 (sổ) ──┬─► Bước 2 (placement ghi sổ) ──► Bước 3 (AI theo kỹ năng)
              └─► Bước 5 (tự học v0, ghi sổ cuối phiên) ◄── Bước 4 (bộ gợi ý, hàm thuần, viết song song được)
```

#### Bước 1 (WP1): cuốn sổ ghi chép và bộ tính trạng thái

Mục tiêu: một nơi chỉ-thêm để mọi hoạt động ghi một dòng, và một bộ tính biến các dòng đó thành trạng thái từng kỹ năng, ghi vào
`student_ai_memories.SkillMasteryJson`. Phần tính toán thuần đã xong và đã commit (lát 1.0).

**Trạng thái (2026-11-19): lát 1.1 đến 1.5 đã viết xong và đã commit, migration đã áp lên DB dùng chung (cùng ngày).** Lúc viết xong (2026-11-18) đã kiểm tra: 3662 test backend (52 test mới),
kịch bản native mới `NativeLearningLedgerAcceptance` trên PostgreSQL 17 (cùng 10 kịch bản cũ), EF báo không còn thay đổi mô hình chưa có migration.
Khác với bản nháp ở trên: tên `DbSet` là `LearningEvidenceLedger` (tránh trùng tên record `LearningEvidence`); trigger chặn cả `TRUNCATE`; JSON trạng thái có thêm `ledgerRows`
để một bộ ghi thấy ít bằng chứng hơn không ghi đè bộ ghi thấy nhiều hơn; lệnh dựng lại được ghi vào nhật ký kiểm toán (`LearningState.Rebuilt`) và trả 409
`LEARNING_LEDGER_SCHEMA_REQUIRED` khi chưa áp migration. Hệ quả cần nhớ: sổ **không xoá được** bằng SQL thường (kể cả script dọn dữ liệu như `artifacts/db-reset-student2`);
muốn xoá dữ liệu của một học sinh (ví dụ quyền riêng tư) thì DBA phải tắt trigger có chủ đích, hoặc dùng bảng thu hồi ở WP6.

**Lát 1.1. Bảng `student_learning_evidence` và migration `AddStudentLearningEvidence` (chỉ viết, chưa áp).**

| Cột | Kiểu | Quy tắc |
|---|---|---|
| `id` | bigint, identity | khoá chính |
| `student_id` | bigint | khoá ngoại tới `users.user_id` |
| `source` | varchar(40) | chuỗi tự do (`EvidenceSources`), **không** CHECK theo danh sách, nên thêm nguồn mới không cần migration |
| `source_ref` | varchar(80) | id bản ghi gốc, để truy vết |
| `skill` | varchar(24) | CHECK thuộc bảy kỹ năng của `CompanionSkills` (gõ sai thì bị từ chối ngay, không im lặng bị bỏ qua) |
| `detail_tag` | varchar(120), null | nhãn chi tiết khi một dòng chỉ về một điểm (ví dụ một quy tắc ngữ pháp) |
| `score_ratio` | numeric(5,4), null | CHECK từ 0 đến 1 |
| `finality` | varchar(12) | CHECK `Final`, `Provisional` hoặc `Engagement` |
| `weight` | numeric(4,2) | CHECK >= 0; trọng số do policy cấp **lúc ghi**, đổi policy sau này không viết lại quá khứ |
| `cefr_band` | varchar(8), null | CHECK `PreA1` đến `C2`; chỉ được có khi `finality = 'Final'` |
| `needs_recheck` | boolean, mặc định false | placement làm đủ câu nhưng chưa ra mức thì đặt true |
| `detail_json` | jsonb, mặc định `{}` | chi tiết theo nguồn (đếm đúng/sai theo nhãn, các mức của placement); **không** dùng để tính điểm |
| `occurred_at` / `recorded_at` | timestamptz | lúc hoạt động xảy ra / lúc ghi vào sổ (mặc định `now()`) |
| `idempotency_key` | varchar(160) | **UNIQUE**, chống ghi trùng khi gọi lại |

- Ràng buộc chéo: `Engagement` thì không có điểm và trọng số 0; `Final` hoặc `Provisional` thì phải có điểm và trọng số lớn hơn 0.
- Chỉ mục `(student_id, occurred_at DESC)` và `(student_id, skill, finality)`.
- **Trigger chỉ-thêm:** chặn UPDATE và DELETE trên bảng (theo mẫu các trigger bảo vệ lịch sử đã có, ví dụ `guard_learning_evaluation`).
  Việc "gỡ một mục theo dõi" (WP6) sẽ làm bằng một bảng thu hồi riêng, không sửa sổ.
- Files: entity `StudentLearningEvidence` (Domain), `StudentLearningEvidenceConfiguration`, `DbSet` trong `IApplicationDbContext` và `ApplicationDbContext`,
  migration kèm Designer và snapshot, hàm `HasLearningLedgerSchemaAsync` (cùng mẫu với `HasPlacementCancelSchemaAsync`, không cache kết quả "chưa có").

**Lát 1.2. Test native PostgreSQL** (thêm vào bộ chạy `Helix.CatalogAcceptance --native`): trùng khoá bị chặn, từng CHECK bị vi phạm đều bị từ chối,
khoá ngoại, UPDATE và DELETE bị trigger chặn, truy vấn theo học sinh dùng chỉ mục.

**Lát 1.3. Bộ ghi `LearningEvidenceRecorder`** (lớp tĩnh trong `Features/LearningCompanion`, cùng phong cách `StudentAiMemoryStore`).

- `AddAsync(db, LearningEvidenceDraft)`: lấy trọng số từ `CompanionEvidencePolicy.WeightFor`; nếu nguồn không được phép mang finality đó
  (ví dụ speaking mà đòi `Final`) thì ném lỗi. Nếu khoá chống trùng đã có thì bỏ qua và trả `false`. **Không** gọi `SaveChanges`, để dòng sổ nằm
  chung transaction với hành động gốc.
- Thêm vào policy: nguồn `SelfStudy` (Provisional, 0.4) và `(Placement, Provisional) = 0.5`. Cả hai là số khởi điểm, chưa hiệu chuẩn.
- Nếu `HasLearningLedgerSchemaAsync` trả false (chưa áp migration) thì không ghi gì.

**Lát 1.4. Bộ ghi trạng thái `LearningStateWriter.RefreshAsync(db, studentId, now)`.**

- Đọc các dòng sổ của học sinh trong **180 ngày** gần nhất (với chu kỳ bán rã 21 ngày, dòng cũ hơn chỉ còn khoảng 0,3% trọng số) và dòng `Final` có mức mới nhất
  của từng kỹ năng (mức đã đo không được mất chỉ vì đã lâu), chạy `SkillMasteryProjector`, ghi `SkillMasteryJson` phiên bản 2:
  danh sách `skills` (trạng thái, điểm, độ tin cậy, số bằng chứng, ngày gần nhất, mức đã đo kèm nguồn và ngày) cộng `computedAt`.
- **Giữ nguyên** hai trường `strongestSkill` và `weakestSkill` theo dạng `{id, name, percent}` mà `GetStudentAiContextQuery` đang đọc
  (`id` lấy từ `SkillAreas`, 0 nếu kỹ năng chưa có dòng trong bảng đó), để không phải sửa người đọc cũ.
- Đây là bộ ghi duy nhất của cột này. Xung đột ghi xử lý theo cơ chế thử lại của `StudentAiMemoryStore` (tối đa ba lần, tính lại sau khi nạp lại dòng).
- Làm việc này **sau** khi hành động gốc đã commit và **không làm hỏng hành động gốc** nếu thất bại (ghi log). Sổ là nguồn sự thật; trạng thái hỏng thì sửa bằng lát 1.5.

**Lát 1.5. Lệnh dựng lại `LearningStateRebuilder`** cho một học sinh hoặc tất cả (từng lô 100 học sinh), kèm điểm vào chỉ dành cho Admin
(`LearningCompanionController`, xem quyết định D1). Dùng sau khi đổi policy hoặc khi bước trạng thái bị hỏng.

**Nghiệm thu bước 1:** test thuần cho bộ ghi và bộ ghi trạng thái (trùng khoá, nguồn bị cấm, dạng JSON và các trường tương thích, xung đột ghi);
test native (ràng buộc, trigger, dựng lại hai lần cho **cùng** JSON, dựng lại bằng cộng dồn cho cùng kết quả); migration nằm cuối chuỗi và EF báo không còn thay đổi chưa có migration.
**Cổng:** duyệt việc áp migration (một lần cho tất cả migration còn chờ): **đã xong ngày 2026-11-19**.

#### Bước 2 (WP2): placement ghi vào sổ

Mục tiêu: học sinh làm xong placement thì mỗi kỹ năng đo để lại một dòng trong sổ, và trạng thái kỹ năng được cập nhật.

**Trạng thái (2026-11-19): đã làm xong và đã commit.** Từ khi phép đo v3 vào, bộ ánh xạ có thêm một nhánh cho kết quả v3: kỹ năng có độ lệch chuẩn không quá 0,8 ghi `Final` kèm mức,
kỹ năng kém chắc hơn ghi `Provisional`, không đặt mức và có cờ cần đo lại (xem `placement-measurement-plan.md` mục 4.9). Nhánh v2 giữ nguyên. Lúc viết xong (2026-11-18) đã kiểm tra: 3689 test backend (27 test mới cho bước này), bộ chạy PostgreSQL 17 qua 3 lần liên tiếp, EF không còn thay đổi chưa có migration.
Khác với bản nháp ở trên, vì sao:

- **Ghi sổ sau khi giao dịch placement đã commit, không trong cùng giao dịch.** Kết quả placement đã lưu mới là bản ghi gốc; sổ chỉ là bản dẫn xuất. Nếu ghi trong cùng giao dịch thì một lỗi của sổ có thể làm học sinh
  không hoàn tất được bài. Cách mới không bao giờ làm hỏng placement (lỗi được ghi log), còn thiếu sót thì sửa được vì **một hàm duy nhất** (`PlacementLedger.RecordAttemptAsync`) đọc kết quả đã lưu và dùng chung cho
  bài vừa xong lẫn lệnh điền lại, với khoá cố định nên chạy lại không ghi trùng. Đánh đổi: nếu tiến trình chết đúng giữa lúc commit và lúc ghi sổ thì dòng đó thiếu cho đến khi chạy lệnh điền lại.
- **Điểm vào:** `AdaptivePlacementSession.RecordLearningAsync`, được gọi sau commit ở năm handler có thể kết thúc một bài (xem trạng thái khả dụng, bắt đầu, nộp, thoát, kết thúc). Bài bị huỷ không để lại dòng nào.
- **Lệnh điền lại:** `POST /api/LearningCompanion/backfill-placement` (Admin, ghi nhật ký kiểm toán, theo trang tối đa 100 bài, trả `nextAfterAttemptId`). Không tự chạy; chạy khi bạn duyệt (quyết định D6).
- **Đã chứng minh trên PostgreSQL thật:** học sinh giỏi ra ba dòng `Final` có mức và điểm tại mức đó; học sinh sai hết ra ba dòng `Provisional` điểm 0, trọng số 0.5, không mức, cờ kiểm tra lại, và trạng thái ghi `Emerging` chứ không có mức;
  dữ liệu speaking đã có trong bộ nhớ không bị ghi đè; bài huỷ và bài hết giờ chưa đủ câu không để lại dòng nào; khi bảng sổ bị đưa ra ngoài tầm với, placement vẫn hoàn tất, và sau khi bảng quay lại thì lệnh điền lại ghi đúng một lần.
- **Giới hạn đã biết:** nhiều hơn ba người ghi trạng thái cùng lúc cho một học sinh thì người cuối có thể trả `Failed` (cơ chế thử lại tối đa ba lần). Sổ không bị đụng tới và lệnh dựng lại sửa được; trong thực tế một học sinh hầu như không có nhiều hơn một lần cập nhật cùng lúc.

- **Chỗ gắn:** `AdaptivePlacementSession.FinishAsync` ghi nhớ bài vừa có kết quả; ngay **sau khi giao dịch placement đã commit**, mỗi handler gọi `RecordLearningAsync` (xem trạng thái bên dưới, đây là chỗ khác bản nháp ban đầu).
  Hàm này cũng chạy khi hệ thống tự chốt một bài bị bỏ dở (lúc học sinh mở lại màn hình), nên khoá chống trùng là bắt buộc.
- **Hàm thuần `PlacementEvidenceMapper`** (dễ test, không DB) biến danh sách bằng chứng từng kỹ năng thành các dòng sổ:

| Tình huống của kỹ năng | Dòng sổ |
|---|---|
| Có mức được hỗ trợ (đủ câu và đạt ngưỡng ở một mức) | `Final`, trọng số 1.0, `cefr_band` = mức đó, điểm = tỷ lệ đúng ở mức đó |
| Đủ câu nhưng không có mức nào đạt | `Provisional`, trọng số 0.5, **không** có `cefr_band`, `needs_recheck = true`; điểm = tỷ lệ đúng ở mức thấp nhất có đủ câu theo `MinimumItemsPerBand`, nếu không mức nào đủ thì tỷ lệ đúng của cả kỹ năng |
| Có trả lời nhưng chưa đủ `MinimumItemsPerSkill` | `Engagement`, không điểm, trọng số 0 |
| Kỹ năng không có câu nào, hoặc bài bị huỷ | không ghi |

  Khoá chống trùng `placement:{attemptId}:{kỹ năng}`; `detail_json` ghi các mức đã kiểm (mức, số câu, điểm, tối đa); `occurred_at` = lúc lưu kết quả.
- Sau khi transaction commit, gọi `LearningStateWriter.RefreshAsync` (không làm hỏng việc lưu kết quả nếu thất bại).
- **Chưa áp migration thì bỏ qua việc ghi sổ** và placement chạy như hiện nay (lát 1.1).
- **Lưu ý hành vi:** mức đã đo là dòng `Final` có mức **mới nhất**. Làm lại placement mà một kỹ năng không ra mức thì mức đã đo trước đó **không bị xoá**; kỹ năng đó chỉ có thêm dòng
  `Provisional` kèm cờ cần kiểm tra lại. Đây là lựa chọn thận trọng, ghi rõ ở bản bàn giao.
- **Điền lại kết quả cũ (backfill):** lệnh riêng, chạy một lần, dùng cùng khoá chống trùng nên chạy lại không ghi trùng, **chỉ chạy khi bạn duyệt**, không chạy tự động.
- **Test:** unit cho `PlacementEvidenceMapper` (bốn tình huống, khoá trùng); kịch bản native thêm: học sinh giỏi ra dòng `Final` có mức, học sinh sai gần hết ra `Provisional`
  có điểm, bài huỷ không để lại dòng nào, hoàn tất hai lần không ghi trùng, trạng thái kỹ năng đổi sau khi hoàn tất.
- **Nghiệm thu:** trên PostgreSQL tạm, các kịch bản trên đều xanh; placement khi chưa có migration sổ vẫn hoàn tất bình thường.

#### Bước 3 (WP3): AI dùng mức đúng của từng kỹ năng

**Soạn lại ngày 2026-11-19 sau khi đọc lại code** (bản đầu viết trước placement v3). Điều đã kiểm tra và **đính chính** so với bản đầu:

- Hai prompt luyện tập (`GenerateSkillWorkoutAsync`, `GenerateMistakeWorkoutAsync`) **đã gửi sẵn bằng chứng placement theo từng kỹ năng** (`AdaptivePlacementPracticeContext`: mức hỗ trợ từng kỹ năng, mức hiện tại, cờ "kết quả mới chưa được xác nhận").
  Nên AI không hoàn toàn "mù mức" như câu nói đơn giản hoá trước đây. Cái còn thiếu là:
  1. Dòng `Student level:` vẫn in "not measured yet - start easy" cho mọi học sinh (vì cột `EffectiveCefrLevel` mặc định không ai ghi), **mâu thuẫn** với dòng bằng chứng ngay bên dưới.
  2. Bằng chứng chỉ lấy từ **kết quả placement gần nhất dạng thô** (kèm số câu đúng sai theo từng mức), không phải trạng thái tổng hợp từ sổ; nên bài luyện tập, bài tự học và điểm mentor sau này không bao giờ làm mức AI thay đổi.
  3. Không có câu nào nói rõ **kỹ năng đang được ra đề** ở mức nào. Tên kỹ năng ghép như "Grammar & Vocabulary" cũng không được ánh xạ sang Grammar và Vocabulary.
  4. Gửi cả bảng số câu theo mức, thừa so với nhu cầu.
- `GenerateAiSkillWorkoutCommand` chọn kỹ năng mặc định theo `WeakestSkill`. Từ khi sổ ghi `strongestSkill`/`weakestSkill`, trường này **bắt đầu có giá trị thật**
  (sau lần placement thứ hai của một học sinh: độ tin cậy 0,67 vượt ngưỡng xếp hạng 0,6). Giao diện cũng đã đọc trường này (mặc định kỹ năng của màn Drill, thẻ ở HomeRail). Đây là thay đổi hành vi đã có sẵn,
  không phải lỗi, nhưng bước này phải xử lý để kỹ năng "yếu nhất" là Speaking hay Listening không khiến máy sinh câu trắc nghiệm văn bản cho kỹ năng nó không luyện được.

Mục tiêu: câu luyện tập do AI tạo dùng đúng mức đã đo của kỹ năng được ra đề, đọc từ **một nơi duy nhất** (trạng thái kỹ năng đã tổng hợp từ sổ), chưa đo thì nói rõ "chưa biết, bắt đầu dễ rồi chỉnh".

**Trạng thái (2026-11-19): đã làm xong cả sáu lát, chưa commit.** Không cần migration, không đổi frontend, không đụng speaking.

- **Đã kiểm tra:** 3892 test backend (46 test mới), kịch bản native trên PostgreSQL 17 qua 12 kịch bản (kiểm tra mới nằm trong kịch bản placement v3: ngữ cảnh AI của một học sinh vừa làm xong khớp từng dòng sổ),
  EF không còn thay đổi chưa có migration. Đã **phá cố ý ba chỗ** (bỏ giới hạn kỹ năng luyện được, đổi kỹ năng đích của prompt, đổi số phiên bản của bộ đọc): 14 test đỏ, khôi phục thì xanh lại.
- **Đã thử Gemini thật hai lần** với học sinh giả: Grammar đã đo C1 cho ra các câu như `I wish I ___ more time...`, điều kiện loại 3, `It's high time we ___...`;
  Grammar chưa đo cho ra câu A1 (`Hi, I'm Tom. What's ___ name?`). Khác biệt rõ, đúng ý.
- **Khác với bản nháp:** (1) bộ đọc là `LearningStateReader`, dùng chung kiểu tài liệu và cài đặt serializer với bộ ghi nên hai bên không lệch; (2) workout theo lỗi dùng mức của **cả Grammar và Vocabulary** (không chỉ Grammar), vì chính prompt đó ra câu cho hai kỹ năng này;
  (3) DTO có thêm `Score` để quy tắc chọn kỹ năng mặc định so sánh được; (4) học sinh chưa có trạng thái kỹ năng nhận **đúng prompt cũ** (một test khoá điều này), nên không ai bị đổi cho đến khi sổ có dữ liệu.
- **Quyết định đã áp dụng:** D9 (kỹ năng ghép nói từng phần, không gộp). D10 (ghi kết quả workout vào sổ) **chưa làm**, đúng như kế hoạch.
- **Giới hạn đã biết:** (a) màn Drill phía frontend chọn kỹ năng mặc định theo `weakestSkill.id` (trường có sẵn trong ngữ cảnh). Backend đã chọn đúng khi giao diện không gửi kỹ năng, nhưng nếu `weakestSkill` là Speaking
  và màn đó liệt kê kỹ năng đó thì giao diện vẫn chọn nó; việc này nằm ở frontend, chưa sửa; (b) mức AI chỉ đổi khi sổ có thêm bằng chứng **Final**, mà workout của AI chưa ghi vào sổ (D10);
  (c) một học sinh mới làm placement một lần có độ tin cậy tối đa 0,33 nên chưa có kỹ năng "yếu nhất": kỹ năng mặc định vẫn là "Grammar & Vocabulary", đúng như trước; bước 4 có luật riêng cho trường hợp này.

| Lát | Việc | Ước lượng |
|---|---|---|
| 3.1 | **`LearningStateReader.Read(string? skillMasteryJson)`** (Application/LearningCompanion): đọc lại tài liệu phiên bản 2 do `LearningStateWriter` ghi thành `CompanionState`. Trả `null` khi trống, `{}`, phiên bản khác 2 hoặc JSON hỏng. Dùng chung kiểu `Document` với bộ ghi để hai bên không lệch nhau. Bước 4 và 5 cũng dùng bộ đọc này | 0,25 ngày |
| 3.2 | **DTO và ngữ cảnh:** thêm `StudentSkillLevelDto(Skill, Level, HeldLevel, Status, Score, Confidence, Source, MeasuredAt)` và trường `SkillLevels` (mặc định `null`, ở cuối bản ghi nên mã gọi cũ không phải sửa) vào `StudentAiContextSummaryDto`. `GetStudentAiContextQuery` điền từ `memory.SkillMasteryJson` **đã đọc sẵn, không thêm truy vấn nào**. Học sinh chưa có trạng thái phiên bản 2 thì `SkillLevels = null` | 0,25 ngày |
| 3.3 | **Hàm dựng câu mô tả mức** `StudentLevelWording.PracticeLevelBlock(skillLevels, targetSkills)` (hàm thuần, dễ test). Quy tắc ở bảng dưới | 0,25 ngày |
| 3.4 | **Hai prompt** dùng khối đó thay cho hai dòng `Student level` và `Provisional placement evidence` **khi `SkillLevels` khác null**. Khi `null` thì giữ nguyên chữ cũ từng byte (học sinh chưa có sổ không đổi gì, test cũ vẫn xanh) | 0,25 ngày |
| 3.5 | **Chọn kỹ năng mặc định** trong `GenerateAiSkillWorkoutCommand` (khi giao diện không gửi `SkillAreaId`): kỹ năng có điểm thấp nhất trong {Grammar, Vocabulary, Reading} với độ tin cậy từ 0,6 (cùng ngưỡng xếp hạng của bộ tính); nếu không có thì giữ mặc định cũ "Grammar & Vocabulary". `SkillAreaId` do học sinh chọn luôn thắng | 0,25 ngày |
| 3.6 | **Chứng minh trên PostgreSQL thật** (thêm vào kịch bản placement v3 đã có): sau khi hoàn tất bài, `SkillLevels` khớp từng dòng sổ. Kiểm tra bằng tay tối đa 2 đến 3 lần gọi Gemini thật (hạn mức miễn phí khoảng 20 lượt một ngày) | 0,25 đến 0,5 ngày |

**Quy tắc của khối mô tả mức (lát 3.3).** Đầu vào: danh sách `SkillLevels` và các kỹ năng đang ra đề (suy từ tên: "Grammar & Vocabulary" hay "Language Use" thành Grammar và Vocabulary, bằng `CompanionSkills.FromSkillArea`).

| Tình huống | Câu gửi cho AI |
|---|---|
| Kỹ năng ra đề đã có mức | `Grammar: B2 (question level from placement, measured 2026-11-18)` |
| Mức đang "giữ" (kết quả mới nhất thấp hơn, chờ kết quả thứ hai xác nhận) | thêm: "the newest result was lower; keep the level until a second result confirms it, do not assume lower" |
| Kỹ năng ra đề chưa có mức | `Vocabulary: not measured yet - start with easy tasks and adjust to the student's answers` (đúng chữ `StudentLevelWording.Unmeasured` hiện có) |
| Tên ghép có một phần chưa đo | liệt kê từng phần: phần đã đo ghi mức, phần chưa đo ghi như dòng trên. **Không gộp thành một mức** (xem D9) |
| Kỹ năng khác đã có mức | một dòng "Other skills: Reading C1" (chỉ các kỹ năng có mức) |
| Luôn có | "These are provisional question-level estimates, not certified CEFR levels. Do not infer Speaking, Pronunciation or Writing ability from them" |
| Tên kỹ năng không nhận ra (ví dụ "Cooking") | không đoán, ghi mức kỹ năng ra đề là chưa biết |

Chỉ gửi mức, trạng thái, nguồn và ngày đo. **Không** gửi điểm thô, số câu theo mức, câu hỏi hay đáp án được bảo vệ của placement.

**Không đụng:** luồng speaking của Đại (`SendAiPracticeTurnCommand`, `CompleteAiPracticeSessionCommand`, `AiCallPlan.IsGuided`, hai hàm `EvaluateAndReplyTurnAsync` và `AnalyzeSessionSummaryAsync`). Chúng vẫn đọc `EffectiveCefrLevel`; một test khoá điều này.
`EffectiveCefrLevel` giữ nguyên trong DTO để tương thích, nhưng ghi vào bản bàn giao (WP7) rằng nó **không phải mức đo**.

**Test:**

| Nhóm | Kiểm tra |
|---|---|
| `LearningStateReader` | Ghi rồi đọc lại cho đúng từng trường (kể cả `HeldBand`, trạng thái, độ tin cậy); trống, `{}`, phiên bản 1, JSON hỏng đều ra `null`; trường thừa bị bỏ qua |
| Ngữ cảnh AI | Có trạng thái thì `SkillLevels` đủ bảy kỹ năng, Speaking vẫn "chưa biết"; không có trạng thái thì `null`; `EffectiveCefrLevel` và các trường cũ **không đổi**; không thêm truy vấn nào so với trước |
| Hàm dựng khối mô tả | Bảng bảy tình huống ở trên, mỗi dòng một test; kết quả giống nhau ở hai lần gọi |
| Hai prompt | Bắt nội dung gửi đi: có mức đúng kỹ năng, **không còn** chuỗi `not measured yet` khi kỹ năng đã đo, không có bảng số câu theo mức; khi `SkillLevels = null` thì prompt **y hệt bản cũ** |
| Chọn kỹ năng mặc định | Weakest là Speaking hay Listening thì rơi về "Grammar & Vocabulary"; weakest là Reading thì chọn Reading; `SkillAreaId` do học sinh chọn luôn thắng |
| Native PostgreSQL | Hoàn tất bài placement v3, gọi ngữ cảnh AI, `SkillLevels` khớp mức trong sổ cho cả ba kỹ năng, Speaking vẫn chưa biết |

**Nghiệm thu:** test backend xanh; kịch bản native xanh; không thêm truy vấn vào ngữ cảnh AI; một lần gọi Gemini thật cho học sinh đã đo cho ra câu hỏi đúng tầm mức. Không cần migration, không đổi frontend, không đụng speaking.

**Giới hạn đã biết:** mức AI chỉ đổi khi sổ có thêm bằng chứng **Final**. Bài luyện tập AI hiện **chưa ghi kết quả vào sổ**, nên làm workout nhiều cũng chưa làm mức tăng (xem D10).

#### Bước 3b: hai bộ sinh câu luyện tập chuyển sang DeepSeek (kế hoạch, soạn 2026-11-19)

Quyết định của bạn: **chỉ** `GenerateSkillWorkoutAsync` (thẻ "Grammar & Vocabulary drills") và `GenerateMistakeWorkoutAsync` (thẻ "Weakness workout") chuyển từ Gemini sang DeepSeek. Luyện nói, bài nghe, nhận xét bài luận và bài tập, giải thích câu hỏi **vẫn là Gemini** (luyện nói gửi giọng nói đã ghi, chỉ Gemini nhận được; các phần kia thuộc module khác).
Phần tự học mới (bước 4 và 5) không dùng AI nên không bị ảnh hưởng.

**Điều đã kiểm tra trong code:**

- DeepSeek **đã có sẵn** một khung dùng chung: `DeepSeekChat.SendJsonAsync` (gửi, thử lại khi lỗi tạm thời, đọc phản hồi, mã lỗi), `DeepSeekOptions` (khóa, mô hình, thời gian chờ, bật tắt "thinking"), và cùng một cách đăng ký theo công tắc `Ai:Provider` (mặc định DeepSeek) cho catalog và tóm tắt placement. Nhưng công tắc đó nói rõ **"AI Practice vẫn ở Gemini"**, nên cần công tắc riêng.
- Hai hàm nằm trong `IAiPersonalizationService` cùng bảy hàm khác (nói, bài nghe, bài luận...), và prompt được viết thẳng trong `GeminiPersonalizationService`. Chỉ hai handler dùng hai hàm này: `GenerateAiSkillWorkoutCommand` và `GenerateMistakeWorkoutCommand`.
- **Khác biệt kỹ thuật quan trọng:** Gemini được ép kiểu trả về bằng một lược đồ (mảng câu hỏi). DeepSeek chỉ có chế độ `json_object`: bắt buộc trả về **một đối tượng** (không phải mảng) và prompt phải nói rõ hình dạng JSON. Nên bản DeepSeek yêu cầu `{"questions":[...]}` và **tự kiểm tra** kết quả; Gemini hiện không có bước kiểm tra này.
- Lỗi hiện được báo tới giao diện bằng `ConflictException` (thông báo tiếng Việt) và `AiQuotaExceededException`. Giao diện hiển thị lại thông báo đó, nên bản DeepSeek phải ném đúng hai loại này, **không** thêm mã lỗi mới.

**Thiết kế.**

| Phần | Cách làm |
|---|---|
| Hợp đồng | Interface mới `IPracticeQuestionGenerator` với đúng hai hàm đó (cùng chữ ký). Hai hàm **bỏ khỏi** `IAiPersonalizationService`. Hai handler đổi sang interface mới |
| Prompt dùng chung | Tách phần dựng prompt khỏi `GeminiPersonalizationService` thành `PracticePrompts` (hàm thuần). Hai nhà cung cấp dùng **cùng một văn bản**, gồm khối mô tả mức theo kỹ năng của bước 3. Gemini phải ra prompt **y hệt từng byte** như hôm nay (test khoá) |
| Bản Gemini | `GeminiPersonalizationService` cài thêm `IPracticeQuestionGenerator`, hành vi không đổi |
| Bản DeepSeek | `DeepSeekPracticeQuestionGenerator`: dùng `DeepSeekChat.SendJsonAsync` với một loại tác vụ mới `Practice` (tắt "thinking" cho nhanh vì học sinh đang chờ, nhiệt độ 0,3 như Gemini, giới hạn đầu ra nhỏ), prompt thêm đoạn mô tả JSON `{"questions":[...]}` |
| Kiểm tra đầu ra (chỉ bản DeepSeek) | Đúng 5 câu; mỗi câu có đề, đúng 4 lựa chọn mã A, B, C, D không trùng và có nội dung, **đúng một** đáp án và nằm trong các lựa chọn, có lời giải thích; với bộ theo lỗi thì `mistakeId` phải là một trong các mã đã gửi hoặc trống. Sai thì thử lại **một lần**, vẫn sai thì báo lỗi. `Type` chuẩn hoá về giá trị giao diện đang đọc (kiểm tra khi làm) |
| Công tắc | **`Ai:PracticeProvider`**, mặc định `DeepSeek`, giá trị khác DeepSeek hay Gemini thì **dừng ứng dụng lúc khởi động** (cùng quy tắc nghiêm như `Ai:Provider`: không im lặng chọn nhà cung cấp mà người vận hành không chọn). Muốn quay lại Gemini chỉ cần đổi cấu hình |
| Không tự chuyển dự phòng | DeepSeek lỗi thì **không** tự gọi Gemini (sẽ gửi dữ liệu tới nhà cung cấp khác mà người vận hành không chọn). Học sinh thấy thông báo lỗi như hiện nay |
| Ánh xạ lỗi | Thiếu khóa, 401, 5xx, hết thời gian chờ, JSON hỏng hoặc bị cắt: `ConflictException` với câu tiếng Việt giống bản Gemini. 429: `AiQuotaExceededException` (mã `AI_RATE_LIMITED`). **402 hết số dư:** `ConflictException` với câu riêng ("dịch vụ AI tạm hết hạn mức, báo quản trị viên"), vì số dư không tự hồi như hạn mức ngày của Gemini. Không ghi log và không trả lại nội dung phản hồi hay khóa |

| Lát | Việc | Ước lượng |
|---|---|---|
| 3b.1 | `PracticePrompts` tách ra, Gemini ra prompt y hệt (test khoá từng byte trước và sau khi tách) | 0,5 ngày |
| 3b.2 | `IPracticeQuestionGenerator`, hai handler, `GeminiPersonalizationService` cài interface, đăng ký (vẫn chọn Gemini để chứng minh không đổi gì) | 0,5 ngày |
| 3b.3 | `DeepSeekPracticeQuestionGenerator`: tác vụ `Practice`, prompt JSON, đọc, kiểm tra, thử lại một lần, ánh xạ lỗi | 1 ngày |
| 3b.4 | Công tắc `Ai:PracticeProvider` (kiểu `AiProviderSelection` hiện có), đăng ký DI, tên khóa vào `.env.example`, sửa chú thích "AI Practice vẫn ở Gemini" và tài liệu `question-catalog-live-workflow.md` | 0,25 ngày |
| 3b.5 | Test (bảng dưới) | 0,5 đến 1 ngày |
| 3b.6 | **Chạy thật 3 đến 4 lần** với học sinh giả qua công cụ có sẵn `Helix.CatalogProviderSmoke` hoặc một chương trình dùng một lần như ở bước 3: câu có đúng mức không, đủ 5 câu và đáp án hợp lệ không, thời gian trả lời bao lâu (so với Gemini). Khóa đọc từ `.env`, không in ra | 0,25 ngày |

**Test.**

| Nhóm | Kiểm tra |
|---|---|
| Prompt dùng chung | Gemini: văn bản prompt của cả hai hàm **y hệt từng byte** như trước khi tách, cho học sinh có và không có trạng thái kỹ năng (các test bước 3 hiện có phải vẫn xanh) |
| Công tắc | Mặc định DeepSeek; tên không phân biệt hoa thường; giá trị lạ hoặc số ("1") làm ứng dụng dừng; mỗi giá trị cho ra đúng lớp được đăng ký |
| Yêu cầu gửi đi | Địa chỉ `chat/completions`, khóa trong tiêu đề `Authorization`, `response_format` là `json_object`, "thinking" tắt, prompt có chữ "JSON" và khối mức theo kỹ năng; khóa không xuất hiện trong thân yêu cầu |
| Đọc phản hồi | Đối tượng `{"questions":[...]}` đọc đúng; mảng gốc cũng chấp nhận được; mỗi lỗi ở bảng kiểm tra đầu ra (4 câu, 3 lựa chọn, mã lặp, hai đáp án đúng, đáp án ngoài lựa chọn, thiếu lời giải, `mistakeId` lạ) bị từ chối; sai lần đầu rồi đúng lần hai thì thành công; sai hai lần thì báo lỗi |
| Lỗi | Mỗi mã HTTP (401, 402, 429, 500, 503), hết thời gian chờ, `finish_reason` khác `stop`, JSON hỏng, thiếu khóa: đúng loại ngoại lệ và đúng thông báo, không lộ nội dung phản hồi |
| Hai handler | Gọi qua interface mới; kỹ năng mặc định và lựa chọn của học sinh không đổi |

**Nghiệm thu:** test backend xanh; Gemini ra prompt y hệt; bản DeepSeek cho ra 5 câu hợp lệ ở cả hai hàm trong lần chạy thật; công tắc chuyển được hai chiều chỉ bằng cấu hình. Không cần migration, không đổi frontend.

**Kết quả (làm xong 2026-11-19, chưa commit).**

- Đã làm đủ 3b.1 đến 3b.6. Mã mới: `PracticePrompts` và `PracticeQuestionValidator` (Application), `IPracticeQuestionGenerator`, `DeepSeekPracticeQuestionGenerator` (Infrastructure), tác vụ `Practice` trong `DeepSeekChat`, tuỳ chọn `DeepSeek:PracticeThinking` (mặc định tắt, D14), `AiTextProviderRegistration.AddPractice`. Khoá không đổi byte của prompt Gemini bằng test "golden" (13 test); thử đột biến 6 chỗ, test đều bắt được.
- Test: 4006 test backend xanh; không đổi mô hình EF (`has-pending-model-changes` sạch); không migration, không đổi frontend. `Type` của câu DeepSeek chuẩn hoá về `SingleChoice` (giao diện chỉ biết `SingleChoice` và `MultipleChoice`).
- **Chạy thật** (cổng apivn.vn, mô hình `deepseek-flash` do `.env` chọn, học sinh giả): 5 câu hợp lệ trong 4,4 đến 6,3 giây, cả hai hàm đều ổn.
- **Chất lượng:** lần đầu, học sinh mức C1 vẫn nhận câu B1 đến B2 (cả "Past tense" cơ bản khi có điểm yếu đó). Đã thêm một đoạn **chỉ DeepSeek** (`Difficulty`) bảo giữ đúng mức đã nêu; C1 tốt hơn rõ ("If I ___ about the traffic, I would have left earlier", "Not only ___ the exam, but she also..."), nhưng mức A2 vẫn có đề mơ hồ ("Choose the correct sentence.") và chưa đo mức thì ra câu A1 cơ bản. Gemini vẫn là chuẩn so sánh; nếu thấy chưa đủ, đổi `Ai__PracticeProvider=Gemini` hoặc thử bật `DeepSeek__PracticeThinking=true` (chậm hơn).
- **Chưa làm:** bấm thật trên giao diện Drill và Weakness workout (mỗi lần bấm là một lượt gọi tính phí). API đang chạy phải khởi động lại mới nhận công tắc mới.

**Rủi ro và điều cần biết.**

- **Chi phí và hạn mức:** DeepSeek tính phí theo lượt và nạp trước, Gemini miễn phí chỉ khoảng 20 lượt một ngày. Cần chắc khóa DeepSeek còn số dư (thông báo 402 ở trên là để học sinh không thấy lỗi khó hiểu).
- **Chất lượng chưa biết trước:** mô hình khác nên độ khó, văn phong và độ đúng của đáp án có thể khác. Lần chạy thật ở 3b.6 là cách đánh giá đầu tiên; bước kiểm tra đầu ra chỉ bắt lỗi hình dạng, không bắt được đáp án sai về nghĩa (Gemini cũng không bắt được).
- **Dữ liệu gửi tới nhà cung cấp khác:** bộ theo lỗi gửi các **đoạn lời nói đã được chép lại** của học sinh ("Student said: ...") và danh sách điểm yếu; bộ theo kỹ năng gửi mục tiêu học và điểm yếu. Không gửi tên, email hay mã học sinh. Xem D12.
- Thời gian chờ mặc định của DeepSeek (60 giây, tối đa 180) dùng chung với tóm tắt placement; chỉnh bằng cấu hình nếu chạy thật cho thấy chậm.

#### Bước 4 (WP4): bộ gợi ý "hôm nay nên học gì" (không dùng AI)

Mục tiêu: một hàm thuần, không ngẫu nhiên, cùng đầu vào thì cùng gợi ý, trả **một gợi ý chính và tối đa hai gợi ý phụ**. Phần đọc dữ liệu chỉ đọc, không ghi gì.
Bước này **không có giao diện**: nó chỉ có endpoint; thẻ gợi ý và bộ gọi API phía frontend là việc của bước 5.

**Trạng thái (2026-11-19): đã làm xong cả năm lát, chưa commit.** Không cần migration, không đổi frontend, không đụng speaking.

- **Đã kiểm tra:** 3931 test backend (39 test mới cho bước này), kịch bản native trên PostgreSQL 17 qua 13 kịch bản, EF không còn thay đổi chưa có migration. Đã **phá cố ý bốn luật** (ngưỡng tin cậy, hai điều kiện thời gian chờ, bộ lọc câu của placement): 6 test đỏ, khôi phục thì xanh lại.
- **Số lượt gọi DB đo được: 7 câu lệnh, 0 giao dịch** (ngưỡng 8), toàn câu `SELECT`. Kịch bản native khoá ngưỡng này và khoá việc không ghi gì.
- **Đếm nhóm câu của ngân hàng tự học khớp với hàm `catalog_set_is_eligible` của DB** trên dữ liệu thật của kịch bản (so khớp cả theo từng kỹ năng), nên bộ gợi ý không đề xuất kỹ năng mà DB sẽ từ chối phát câu.
- **Các tệp:** `Features/LearningCompanion/Recommendations/` (`RecommendationModels`, `RecommendationPlanner`, `RecommendationInputReader`, `SelfStudyCatalog`, `GetStudentRecommendationsQuery`), `Helix.API/Controllers/StudentSelfStudyController.cs`, `CompanionState.Empty`.
  `SelfStudyCatalog` và `RecommendationInputReader` để `public` để bộ chạy native dùng được; `SelfStudyCatalog.UsableSets` là bộ lọc mà bước 5 sẽ dùng lại.
- **Khác với bản nháp:** (1) luật `FirstSteps` đứng cạnh placement cho học sinh chưa có gì (bản nháp ghi chỉ khi danh sách trống, mâu thuẫn với ví dụ); (2) bộ đọc không đọc nhãn chi tiết yếu: danh sách `WeakDetails` luôn rỗng cho đến khi bước 5 ghi nhãn vào sổ,
  planner vẫn xử lý và có test bằng dữ liệu tổng hợp; (3) bộ lọc nhóm câu loại cả nhóm có câu thuộc hai kỹ năng (một buổi học chỉ về một kỹ năng).
- **Giới hạn đã biết:** (a) thời gian chờ làm lại placement đang là 0 ngày nên `PlacementCoolingDown` luôn sai; luật làm lại placement vì thế có thể xuất hiện ngay sau một bài vừa xong khi một kỹ năng chưa có mức (đúng ý, nhưng sẽ đổi khi đặt lại 5 ngày, D8);
  (b) Listening không bao giờ được đề xuất luyện vì ngân hàng tự học không có câu Listening; (c) trạng thái đọc từ bản sao đã lưu nên điểm và độ tin cậy là của lần cập nhật gần nhất; (d) chưa có giao diện nào gọi endpoint này.


**Điều đã kiểm tra và thay đổi so với bản đầu:**

- **Sổ không có cờ `needs_recheck` trong trạng thái đã tổng hợp**, nên luật làm lại placement không đọc cờ đó. Thay vào đó dùng sự thật có sẵn: "kỹ năng placement nào chưa có mức đã đo" và "mức đo cũ bao nhiêu ngày".
- **Một học sinh vừa làm placement lần đầu có độ tin cậy tối đa 0,33** (một dòng `Final` trọng số 1,0 chia cho 3), dưới ngưỡng xếp hạng 0,6. Nếu chỉ dùng luật "yếu nhất có đủ tin cậy" thì học sinh vừa đo xong sẽ **không nhận được gợi ý nào**. Vì vậy thêm luật R4b: luyện kỹ năng có **mức đã đo thấp nhất** khi chưa xếp hạng được theo điểm.
- Nhãn chi tiết (ví dụ "First conditional") **chưa có nguồn nào ghi** (placement ghi theo mức, không theo nhãn); nguồn đầu tiên là phiên tự học ở bước 5. Planner vẫn nhận đầu vào này và có test bằng dữ liệu tổng hợp, nhưng chỉ phát huy tác dụng sau bước 5.
- Kỹ năng mục tiêu của hồ sơ (`LearningProfile.TargetSkills`) lưu dạng **mảng id của `skill_areas`** (ví dụ `[1]`), không phải tên; phải đổi id sang tên rồi sang kỹ năng của sổ (`CompanionSkills.FromSkillArea`).
- Luật R6 chỉ kiểm tra thời gian chờ (hàm thuần `RetakeAvailableAt`), **không gọi** handler trạng thái khả dụng của placement, vì handler đó có ghi (nó chốt các bài đã hết giờ). Nút dẫn tới trang placement, trang đó tự báo nếu placement chưa mở.

**Đầu vào (`RecommendationInput`).** Trạng thái kỹ năng (`CompanionState`, lấy bằng `LearningStateReader` ở bước 3); đã có kết quả placement chưa và ngày gần nhất; có bài placement đang dở không; còn trong thời gian chờ làm lại không;
kỹ năng mục tiêu của hồ sơ; **các kỹ năng có đủ câu đã duyệt trong ngân hàng tự học** (hiện là Grammar, Vocabulary, Reading; Listening và các kỹ năng khác không có); điểm yếu theo nhãn chi tiết (rỗng cho đến bước 5); ngày hôm nay theo giờ Việt Nam.

**Đầu ra (`Recommendation`).** Loại (`Placement`, `Practice`, `Warmup`), mã lý do (để giao diện dịch), kỹ năng, nhãn chi tiết (có thể trống), số phút, đích mở (`placement` hoặc `self-study` kèm kỹ năng).

**Luật theo thứ tự ưu tiên.** Mỗi luật ra tối đa một gợi ý (R5 ra mỗi kỹ năng một gợi ý); bỏ trùng theo (loại, kỹ năng); lấy ba gợi ý đầu. Mọi ngưỡng nằm trong một `RecommendationPolicy`, ghi rõ "chưa hiệu chuẩn".

| Ưu tiên | Mã lý do | Điều kiện | Gợi ý |
|---|---|---|---|
| 1 | `PlacementInProgress` | Có bài placement đang dở | Tiếp tục bài placement |
| 2 | `PlacementNeeded` | Chưa có kết quả placement nào (kể cả khi chỉ có bài đã huỷ) | Làm placement (đứng trên mọi luật khác vì chưa có mức nào để dựa vào) |
| 3 | `WeakestSkill` (R4) | Kỹ năng **có thể luyện**, có độ tin cậy từ 0,6, điểm thấp nhất, **chưa ở trạng thái `Solid`** | Luyện kỹ năng đó; nếu có nhãn chi tiết yếu thì nhắm vào nhãn |
| 4 | `LowestLevel` (R4b) | Luật 3 không ra gợi ý, và có kỹ năng có thể luyện đã có mức đo | Luyện kỹ năng có mức đo thấp nhất (hoà thì theo thứ tự `CompanionSkills`) |
| 5 | `SkillIdle` (R5) | Kỹ năng mục tiêu của hồ sơ, có thể luyện, quá 7 ngày không có bằng chứng (hoặc chưa từng) | Luyện kỹ năng đó, kỹ năng bỏ lâu nhất trước |
| 6 | `PlacementRecheck` / `PlacementStale` (R6) | Hết thời gian chờ, **và** có kỹ năng placement chưa có mức đo, hoặc mức đo mới nhất cũ hơn 14 ngày | Làm lại placement |
| 7 | `FirstSteps` / `KeepSharp` (R7) | `FirstSteps`: **chưa có bằng chứng nào** (đứng cạnh placement ở luật 2): bài khởi động dễ ở Grammar, ghi rõ "chưa có lịch sử". `KeepSharp`: **chỉ khi danh sách còn trống**: luyện kỹ năng có thể luyện có bằng chứng cũ nhất | Bảo đảm luôn có ít nhất một gợi ý nếu có kỹ năng luyện được |
| (sau) | R1 đến R3 | Phiên dở, bài mentor sắp hạn, lỗi nói đến hạn ôn | **Làm sau**, không chặn bước này. R3 cần thống nhất với Đại (dữ liệu lỗi do luồng speaking ghi) |

Số phút: luyện tập 10, khởi động 5, placement khoảng 20 (con số đoán, chưa kiểm chứng; bài thật số 47 mất 7 phút 13 giây). Nếu không có kỹ năng nào luyện được (ngân hàng trống) thì luật 3 đến 5 và 7 không ra gì và `SelfStudyAvailable = false`.

**Ví dụ để dễ hình dung:**

| Học sinh | Gợi ý |
|---|---|
| Mới, chưa làm placement | 1. Làm placement. 2. Khởi động Grammar (chưa có lịch sử) |
| Vừa làm placement: Grammar C2, Reading C2, Vocabulary C1 | 1. Luyện Vocabulary (mức đo thấp nhất) |
| Mục tiêu của hồ sơ là Reading, 9 ngày chưa có bằng chứng Reading | Luyện Reading (`SkillIdle`), xếp sau gợi ý của luật 3 hoặc 4 nếu có |
| Placement xong nhưng Reading chưa ra mức | Luyện kỹ năng thấp nhất, và làm lại placement (`PlacementRecheck`) |
| Mọi kỹ năng đều `Solid` và còn mới | Luyện kỹ năng có bằng chứng cũ nhất (`KeepSharp`) |

| Lát | Việc | Ước lượng |
|---|---|---|
| 4.1 | **Hợp đồng và chính sách:** `RecommendationPolicy`, `RecommendationInput`, `Recommendation`, các enum loại và mã lý do. Chỉ là kiểu dữ liệu | 0,5 ngày |
| 4.2 | **`RecommendationPlanner.Plan(input)`**, hàm thuần, và bảng test cho từng luật, từng thứ tự ưu tiên, bỏ trùng, giới hạn ba gợi ý, tính tất định (xáo thứ tự đầu vào vẫn ra cùng kết quả) | 1 ngày |
| 4.3 | **Bộ gom đầu vào chỉ đọc** `RecommendationInputReader`: người dùng, dòng bộ nhớ (trạng thái, đã có `LearningStateReader`), kết quả placement gần nhất (`LatestResultAsync`), bài placement đang dở, hồ sơ (mục tiêu), tên kỹ năng, và **một truy vấn gộp đếm nhóm câu đã duyệt theo kỹ năng của ngân hàng tự học** (cùng bộ lọc với `AdaptivePlacementPool.Eligible` nhưng ngân hàng loại Practice và câu có `ProtectedPurpose = "None"`; bước 5 dùng lại bộ lọc này) | 1 ngày |
| 4.4 | **`GetStudentRecommendationsQuery`** và DTO; controller **`StudentSelfStudyController`**, route `api/student/self-study`, chỉ vai trò học sinh, hành động `GET recommendations` (bước 5 thêm các hành động khác vào cùng controller) | 0,5 ngày |
| 4.5 | **Kiểm tra:** test đơn vị, test handler bằng mock (đúng vai trò, không gọi ghi), kịch bản native đo số lượt gọi DB và so khớp đếm nhóm câu với hàm `catalog_set_is_eligible` của DB | 1 ngày |

**Khuôn khổ lượt gọi DB.** Mỗi lượt gọi từ máy chủ tới DB ở Seoul mất khoảng 80 ms, nên truy vấn đọc phải **không quá 8 câu lệnh**: người dùng, bộ nhớ, kết quả gần nhất, bài đang dở, hồ sơ, tên kỹ năng, đếm ngân hàng tự học (khoảng bảy). Kịch bản native đếm và khoá ngưỡng này như bộ đếm của luồng duyệt catalog.

**Test:**

| Nhóm | Kiểm tra |
|---|---|
| Planner | Bảng cho từng luật và từng thứ tự; mọi ví dụ ở trên; kỹ năng không có câu không bao giờ được đề xuất; Listening không bao giờ được đề xuất luyện; hai lần gọi cho cùng kết quả; xáo thứ tự đầu vào không đổi kết quả; tối đa ba gợi ý và không trùng |
| Handler | Chỉ học sinh; học sinh chưa có dòng bộ nhớ vẫn ra gợi ý (không tạo dòng); **không gọi `SaveChanges` và không `Add`** (đảm bảo chỉ đọc); đổi id mục tiêu sang kỹ năng đúng, kể cả tên ghép |
| Controller | Có thuộc tính chỉ cho vai trò học sinh |
| Native PostgreSQL | Số câu lệnh không vượt ngưỡng; đếm nhóm câu theo kỹ năng bằng đúng số nhóm mà `catalog_set_is_eligible` chấp nhận trên bộ dữ liệu thử |

**Nghiệm thu:** test xanh; truy vấn không ghi gì; số câu lệnh trong ngưỡng; ví dụ nào ở bảng trên cũng cho đúng kết quả. Không cần migration, không đổi frontend.

**Giới hạn đã biết:** trạng thái đọc từ bản sao đã lưu nên điểm và độ tin cậy là **của lần cập nhật gần nhất** (hết hạn theo thời gian chỉ tính lại khi có bằng chứng mới); tuổi của bằng chứng thì tính theo ngày hôm nay nên không bị lệch.
Nếu bản sao hỏng, lệnh dựng lại của Admin sửa được.

#### Bước 5 (WP5, bản v0): phiên tự học tự do

Mục tiêu: học sinh bắt đầu một buổi học, nhận các nhóm câu hợp mức và hợp điểm yếu, được chấm bằng đáp án đã duyệt, thấy kết quả ngay, và cuối buổi để lại bằng chứng trong sổ.
Không cần kế hoạch hay "hoạt động học": theo trigger của DB, một khối câu chỉ cần một phiên học đang chạy và một nhóm câu đã duyệt trong ngân hàng tự học.

**Lát 5.0. Chứng minh trên PostgreSQL thật trước khi viết giao diện** (kịch bản native mới). Chạy trọn một khối: phiên `Running` không gắn kế hoạch, cấp khối, cấp câu, đánh dấu đã giao,
ghi phơi nhiễm, lưu nháp, nộp, chấm hệ thống, khối `Submitted`, phiên `Completed`. Mới xác minh trigger cấp khối, nộp, chấm điểm, phơi nhiễm và trạng thái phiên; nếu một trigger chặn thì dừng lại và báo
trước khi làm tiếp (có thể phải thêm migration). Chốt luôn ba điều cần xác nhận: trạng thái phiên hợp lệ hiện chỉ là `Running`, `Paused`, `Completed` (**không có "bỏ dở"**, nên bỏ giữa chừng = `Paused`);
phiên đã `Completed` không mở lại được; câu hỏi có trường giải thích để hiện sau khi nộp hay không.

**Lát 5.1. Chọn câu `SelfStudyPool`** (cùng phong cách `AdaptivePlacementPool`): ngân hàng loại Practice, nhóm `Approved`, `Eligible`, `IsCurrentForSelection`, đã niêm phong, mọi câu có `ProtectedPurpose = "None"`
(phản chiếu `catalog_set_is_eligible`; câu của placement không bao giờ được dùng ở đây), lọc theo kỹ năng, mức và nhãn chi tiết, ưu tiên câu học sinh chưa thấy (bảng phơi nhiễm `StudentContentExposures`),
hết câu mới thì cho làm lại và ghi là "ôn lại".
Mức: lấy mức đã đo của kỹ năng; chưa đo thì bắt đầu ở PreA1 hoặc A1 và chỉnh theo kết quả: đúng ít nhất 3 trên 4 câu gần nhất thì lên một mức, đúng không quá 1 trên 4 thì xuống một mức (quy tắc v0, quyết định D4).

**Lát 5.2. Xử lý phiên** (CQRS như phần còn lại): bắt đầu hoặc tiếp tục phiên (một học sinh chỉ có một phiên `Running`), lấy khối hiện tại hoặc cấp khối kế, lưu nháp câu trả lời, nộp khối (server chấm theo đáp án đã niêm phong,
trả đúng sai và đáp án đúng **sau khi nộp**, không lộ trước), kết thúc phiên, tạm dừng. Dùng `Revision` để chống ghi chồng, khoá chống trùng cho việc cấp khối (`allocation-{n}`), nộp hai lần không chấm hai lần.
Kỹ năng và nhãn lấy từ câu, không tin dữ liệu từ trình duyệt. Chọn bằng gợi ý của bước 4 hoặc học sinh tự chọn kỹ năng.

**Lát 5.3. Ghi bằng chứng cuối phiên:** mỗi kỹ năng trong phiên một dòng `SelfStudy`, `Provisional`, trọng số 0.4, điểm = tỷ lệ đúng, `detail_json` đếm đúng/sai theo nhãn chi tiết, khoá `selfstudy:{sessionId}:{kỹ năng}`.
Phiên bị bỏ giữa chừng (tạm dừng) **không ghi điểm**, chỉ có thể ghi `Engagement` nếu đã làm ít nhất một khối. Sau đó cập nhật trạng thái kỹ năng như ở bước 2.

**Lát 5.4. API** (route theo mẫu `/api/[controller]`, ví dụ `SelfStudyController`): `GET recommendations`, `POST sessions` (bắt đầu hoặc tiếp tục), `GET sessions/current`, `GET sessions/{id}/block`,
`PUT sessions/{id}/answers`, `POST sessions/{id}/blocks/{blockId}/submit`, `POST sessions/{id}/finish`, `POST sessions/{id}/pause`. Phân trang không cần (không có danh sách không giới hạn).

**Lát 5.5. Giao diện** (feature `student`, theo `docs/development/frontend/frontend.md`): trang mới `/student/self-study` (đăng ký route trong `App.tsx`, lazy import) gồm thẻ gợi ý, màn làm bài
(dùng lại phần hiển thị câu hỏi và bài đọc của placement nếu tách được mà không động vào luồng placement), màn kết quả cuối buổi, trạng thái tải, lỗi, "chưa khả dụng", i18n en/vi.
Chỗ vào từ Learning Hub: chỉ **một** thay đổi nhỏ là cửa "Tự học" dẫn tới trang mới; file hub có người khác (Đại) cũng sửa nên cần báo trước (quyết định D5).

**Lát 5.6. Test:** unit (chọn câu, quy tắc đổi mức, chấm, ánh xạ bằng chứng); native (cả vòng đời, nộp hai lần, phiên bị bỏ không ghi điểm, phiên xong cho đúng một dòng mỗi kỹ năng,
ràng buộc DB); một kịch bản trình duyệt mới `self-study.browser.mjs` (API giả lập) thêm vào `package.json`; i18n; typecheck, lint, quality, build.

**Giới hạn của v0:** không có Listening (chưa có câu), Speaking, Writing, Pronunciation (không nằm trong ngân hàng câu hỏi); không có "đường học" hay kế hoạch (v1, chỉ làm khi có luồng soạn và duyệt hoạt động);
không có màn hình tổng "Bộ nhớ của tôi" (WP6, chưa có người nhận).

**Nghiệm thu bước 5:** học sinh bắt đầu phiên, nhận đúng nhóm câu theo gợi ý, mỗi câu chấm một lần, kết thúc phiên cho đúng một dòng bằng chứng mỗi kỹ năng, trạng thái kỹ năng đổi theo;
phiên bỏ dở không ghi điểm; kịch bản native và trình duyệt xanh.

### WP6. Học sinh xem dữ liệu qua Hub (chưa có người nhận)

- Phía backend (bạn): một endpoint trả trạng thái kỹ năng và gợi ý, làm cổng dữ liệu duy nhất cho Hub và Overview.
- Phía giao diện (Hub v2, panel "Bộ nhớ của tôi"): **chưa có người nhận**, cần chốt trước khi làm.
- Gỡ/ẩn một mục theo dõi (Phase 6 gốc): cần quyết định riêng về quyền riêng tư và thời hạn lưu với Hope School.

### WP7. Bàn giao cho Đại (làm khi WP1 đến WP3 xong)

Tạo `docs/handoff/learning-companion-handoff.md` (khung có sẵn từ file này), nội dung gồm:

1. Đã làm gì và nằm ở file nào (placement A–D, sổ, bộ tính, các số liệu mặc định, cooldown tạm 0).
2. **Cách ghi bằng chứng speaking và listening:** nguồn `SpeakingSession`, `SpeakingMistake`, `ListeningQuiz`; luôn là Provisional hoặc Engagement;
   khoá chống trùng `speaking:{sessionId}` và `listening:{attemptId}`; điểm của bài nghe là số câu đúng ngay lần đầu chia tổng số câu; ví dụ gọi
   `LearningEvidenceRecorder`; ngưỡng "tính một ngày học" (số lượt nói tối thiểu, một bài nghe đã nộp).
3. **Việc Đại cần quyết ở speaking:** `IsGuided` không còn dựa vào A1 mặc định (mức Speaking đang là "chưa biết"
   thì chế độ guided nên dùng căn cứ nào); prompt roleplay dùng mức theo kỹ năng.
4. Quy tắc không được phá: không ghi `SkillMasteryJson` trực tiếp; không dùng `EffectiveCefrLevel` làm mức; không sửa sổ bằng chứng.
5. Trạng thái database: migration nào đã áp, migration nào đang chờ, quy trình áp.
6. Cách chạy test (xUnit, harness native cần PostgreSQL tạm) và các test đã biết là không ổn định.
7. Danh sách việc chưa xong và các điểm cần quyết.

## 7. Thứ tự và các cổng

```
Đã xong:  WP0 ─► Cổng A (PR #128 đã gộp) ─► Bước 1 ─► Bước 2 ─► Phép đo v3 ─► Cổng B (migration đã áp, 2026-11-19)

Còn lại:
Nhánh mới cắt từ develop
      │
      ▼
Bước 3 (AI theo kỹ năng)  ◄── song song ──►  Bước 4 (bộ gợi ý, hàm thuần, không cần DB)
      │                                                │
      └───────────────────────┬────────────────────────┘
                              ▼
         Bước 5, lát 5.0 (chứng minh trên PostgreSQL) ─► Cổng C: trigger của DB cho phép? ─► lát 5.1 đến 5.6
                              │
                              ▼
         WP7 (bàn giao cho Đại)        WP6 (màn hình Bộ nhớ của tôi, chưa có người nhận)

Song song từ đầu: nhắn Đại (hợp đồng dùng chung, bài nghe, dữ liệu lỗi nói cho luật R3)
```

- Bước 4 là hàm thuần nên viết được song song với bước 3. Mọi bước chỉ **viết** migration, việc **áp** luôn đi qua một lần bạn duyệt riêng (quy trình ở
  `shared-db-migration-recipe`: sao lưu, diễn tập, một transaction có kiểm tra).
- Cổng C chỉ xuất hiện nếu lát 5.0 phát hiện một trigger của DB chặn phiên tự học không có kế hoạch; khi đó cần thêm migration và dừng lại hỏi bạn.
- Kiểm tra "schema đã có chưa" ở lát 1.1 giúp mã mới merge được trước khi migration được áp mà không làm hỏng gì. Phép đo v3 làm cùng cách:
  trước khi áp `AllowPlacementAlgorithmV3`, công bố v3 bị từ chối bằng `ADAPTIVE_V3_SCHEMA_REQUIRED` và công bố mặc định vẫn ra v2.
- **Trạng thái các cổng (2026-11-19):** cổng A (PR) và cổng B (áp migration) **đã xong**. Không còn cổng nào chặn bước 3 và bước 4.
  Cổng C (trigger của DB) chỉ biết được ở lát 5.0.

## 8. Ước lượng thô (chưa kiểm chứng)

| Bước | Ước lượng | Tình trạng |
|---|---|---|
| Bước 1 (sổ, bộ ghi, bộ ghi trạng thái, dựng lại) | 2 đến 3 ngày | Xong |
| Bước 2 (placement ghi sổ) | 1 đến 2 ngày | Xong |
| Phép đo v3 (ngoài kế hoạch gốc) | không có ước lượng ban đầu | Xong |
| Bước 3 (AI theo kỹ năng) | 1 đến 2 ngày | Còn lại |
| Bước 3b (luyện tập AI sang DeepSeek) | 2,5 đến 3 ngày | Xong, chưa commit |
| Bước 4 (bộ gợi ý, không gồm luật R3) | 3 đến 4 ngày | Còn lại |
| Bước 5 (tự học v0, gồm chứng minh DB, API và giao diện) | 6 đến 8 ngày | Còn lại |
| WP7 | 0,5 ngày | Còn lại |

Còn lại khoảng **11 đến 15 ngày làm việc**, **chưa tính** thời gian chờ Đại trả lời và thời gian duyệt áp migration (nếu bước 5 cần thêm migration).
Con số của bước 5 lớn hơn bản đầu (3 đến 4 ngày) vì bản đó chưa tính giao diện và kịch bản trình duyệt.

## 9. Việc còn mở và các quyết định cần bạn

Mặc định ghi sẵn để công việc không bị chặn; chỉ cần nói khi muốn khác.

| # | Quyết định | Mặc định |
|---|---|---|
| D1 | Lệnh dựng lại trạng thái chạy ở đâu | Điểm vào chỉ dành cho Admin (`LearningCompanionController`). Đã làm theo cách này |
| D2 | Cột `skill` của sổ có CHECK theo bảy kỹ năng không | Có. Thêm kỹ năng thứ tám sau này cần một migration nhỏ |
| D3 | Có lưu trạng thái gợi ý (đã xem, đã bấm, bỏ qua) không | Không. Gợi ý tính lại mỗi lần đọc. Nếu muốn lưu thì cần thêm một bảng, tức migration thứ hai |
| D4 | Quy tắc của buổi tự học v0 | Tối đa 6 nhóm câu hoặc khoảng 10 phút, kết thúc sớm được sau nhóm đầu; lên mức khi đúng ít nhất 3 trên 4 câu gần nhất, xuống mức khi đúng không quá 1 trên 4 |
| D5 | Cửa "Tự học" trên Learning Hub dẫn tới trang mới | Có, chỉ một thay đổi nhỏ; báo trước với người đang sửa file hub (Đại vừa sửa khối Listening) |
| D6 | Điền lại kết quả placement cũ vào sổ | Không tự chạy. Lệnh có sẵn ở bước 2, chạy khi bạn duyệt |
| D7 | Khi làm lại placement, v3 có dùng kết quả lần trước làm điểm xuất phát không | Không: vẫn bắt đầu từ cùng một điểm, để các lần đo so sánh được với nhau. Xem lại khi có dữ liệu thật |
| D8 | Đặt lại thời gian chờ làm lại placement lên 5 ngày | **Tạm hoãn** (quyết định 2026-11-19). Phải làm trước khi phát hành cho học sinh |
| D9 | Khi AI ra đề cho kỹ năng ghép như "Grammar & Vocabulary", mô tả mức thế nào | Nói rõ **từng phần** (Grammar B2, Vocabulary chưa đo), không gộp thành một mức. Cách khác: gộp thành mức thấp hơn của hai phần |
| D10 | Ghi kết quả workout và drill của AI vào sổ để mức AI đổi theo luyện tập | **Không làm ở bước 3.** Nguồn `Workout` (0,4) và `SkillDrill` (0,4) đã có sẵn trong bộ trọng số nhưng handler nộp workout cũng ghi bộ nhớ lỗi của luồng speaking (Đại), nên bàn với Đại trước |
| D11 | Số phút và ngưỡng của bộ gợi ý (luyện 10, khởi động 5, placement khoảng 20; bỏ lâu 7 ngày; placement cũ 14 ngày; tin cậy 0,6) | Dùng như ghi ở bước 4, đặt trong một `RecommendationPolicy`, **chưa hiệu chuẩn**; chỉnh khi có dữ liệu thật |
| D12 | Bộ luyện tập theo lỗi gửi **đoạn lời nói đã chép lại** của học sinh (và danh sách điểm yếu) sang DeepSeek, nhà cung cấp khác Gemini | **Đã áp dụng theo mặc định (2026-11-19).** Chấp nhận, vì Gemini cũng nhận đúng các nội dung này; không gửi tên, email hay mã học sinh. Nếu không muốn, bản theo lỗi ở lại Gemini |
| D13 | DeepSeek lỗi thì có tự gọi Gemini thay không | Không (đúng quy tắc hiện có: không im lặng gửi dữ liệu tới nhà cung cấp mà người vận hành không chọn). Muốn quay lại Gemini thì đổi `Ai:PracticeProvider` |
| D14 | "Thinking" của DeepSeek cho bộ luyện tập | Tắt, vì học sinh đang chờ và chỉ sinh 5 câu ngắn. Bật được bằng một tuỳ chọn nếu chất lượng thấp |

Việc còn mở khác:

1. **Trao đổi với Đại** (nên làm ngay, vì phải chờ người): hợp đồng dùng chung (ai ghi nguồn nào, đọc mức ra sao), cách ghi bài nghe vào sổ, và dữ liệu lỗi nói mà luật R3 sẽ đọc.
   Tin nhắn gợi ý: "Mình đang làm sổ bằng chứng học tập dùng chung (một bảng ghi từng hoạt động của học sinh, rồi tính ra mức theo từng kỹ năng). Bài nghe của bạn có điểm do server chấm nên rất hợp để ghi vào đó.
   Bạn muốn ghi thế nào, và mình cần thêm gì từ bạn cho speaking?"
2. **Hub v2:** ai sở hữu các file hub và màn hình "Bộ nhớ của tôi" (WP6).
3. **Trọng số khởi điểm** (Placement Provisional 0.5, tự học và bài nghe 0.4), các ngưỡng của bộ gợi ý và quy tắc đổi mức là con số tôi chọn, chưa hiệu chuẩn. Cần chỉnh khi có dữ liệu thật.
4. **Việc của riêng bạn:** chạy script xoá dữ liệu student 2 (lưu ý: sổ bằng chứng không xoá được bằng SQL thường, xem bước 1); đặt lại cooldown placement thành 5 ngày khi hết hoãn (D8).
5. **Placement còn lại:** chạy thử học sinh sai nhiều và thẻ học sinh, tổng quan Coordinator trên màn hình thật; hiệu chỉnh v3 bằng dữ liệu thật (WP7 của `placement-measurement-plan.md`);
   bổ sung câu hỏi ở những mức còn mỏng mà màn hình "độ sâu làm lại" của Coordinator chỉ ra; kiểm tra 11 file chưa commit của phiên placement.
6. **Tự học v1** (kế hoạch và hoạt động đã duyệt): chỉ làm khi có luồng soạn và duyệt hoạt động cho Coordinator; quyết định sau khi v0 chạy và có dữ liệu thật.
