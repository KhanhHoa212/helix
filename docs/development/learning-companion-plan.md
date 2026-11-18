# Learning companion: kế hoạch chi tiết (phần Placement và Tự học cá nhân hóa)

> Soạn ngày 2026-11-18. Đây là bản chi tiết hoá của kế hoạch gốc "Learning Hub + Bộ nhớ đồng hành"
> (Claude Doc, https://claude.ai/artifact/M7Pg7w8VZ4EHUcD9Jz6GiC) cho **phạm vi mà Khánh Hòa phụ trách**.
> Sau khi làm xong, file này được mở rộng thành bản bàn giao cho Đại (xem WP7).
> Mọi ước lượng thời gian là ước lượng thô, chưa được kiểm chứng.

## 1. Ai làm phần nào

| Phần | Người phụ trách | Ghi chú |
|---|---|---|
| Placement test (đo mức) | Khánh Hòa | Đã làm xong 4 pha A–D, **chưa commit**. |
| Tự học cá nhân hóa (gợi ý việc học, đường học, phiên tự học) | Khánh Hòa | Chưa bắt đầu. |
| **Bộ nhớ kỹ năng và năng lực của học sinh (dùng chung)**: sổ bằng chứng + bộ tính trạng thái kỹ năng | **Dùng chung** Khánh Hòa và Đại | Mọi hoạt động (placement, tự học, luyện nói, bài mentor) cùng ghi vào và cùng đọc từ đây để có một cái nhìn tổng quan duy nhất về học sinh. Claude làm phần nền giúp Khánh Hòa. Phần tính toán thuần đã viết, chưa commit. |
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
   Nhãn "chưa đạt A1" từng được thống nhất là *tạm thời, cho đến khi có câu PreA1*. Câu PreA1 đã đủ (mục 5) và **giới hạn A1 đã được
   bỏ (2026-11-18)**: học sinh thấp nhất có thể thấy "chưa đạt mức PreA1". Đã sửa trong `AdaptivePlacementPolicy.Decide`, chưa commit.
6. **Bộ nhớ kỹ năng và năng lực của học sinh dùng chung** cho Khánh Hòa và Đại (xem mục 1).
7. **Ngân hàng câu hỏi** cho placement và tự học đã được nạp gần đủ (kiểm tra ở mục 5).
8. **`develop` đã nhận code listening của Đại (PR #122, 2026-11-18)**: xem mục 6 để biết hệ quả cho kế hoạch.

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
- **Thứ tự migration cần chỉnh.** `AddCancelledAttemptStatus` (mã `20261117151516`) nằm *trước* `AddStudentListeningVideos` (`20261118070212`)
  trong chuỗi, dù chưa áp. Chạy được, nhưng sạch hơn là **tạo lại sau khi gộp `develop`** để mã thời gian mới nhất và file Designer chứa đủ mô hình.
  Migration này chưa áp ở đâu nên tạo lại không ảnh hưởng.
- **Lưu ý khi commit:** working tree hiện còn thay đổi chưa commit của một phiên khác (phần tăng tốc duyệt catalog, khoảng 20 file) lẫn với phần
  của chúng ta, trong đó có hai file dùng chung (`IApplicationDbContext.cs`, `ApplicationDbContext.cs`) và `question-catalog-live-workflow.md`.
  Khi commit phải chọn đúng từng file và từng đoạn, không được `git add .`.

## 6. Các gói công việc (work package)

Mỗi gói có điều kiện nghiệm thu. Không gói nào được coi là xong nếu chưa chạy test tương ứng.

### WP0. Đưa phần placement đã làm vào nhánh chung (Khánh Hòa, Claude hỗ trợ)

- Chia phần đang nằm trong working tree thành các commit rõ ràng theo pha (A nhãn và thông báo, B router,
  C Quit/hủy, D cooldown và AI summary), rồi mở PR vào `develop`.
- **Cổng:** migration `20261117151516_AddCancelledAttemptStatus` chưa áp lên DB dùng chung. Khi có migration chờ
  áp, API dùng DB đó từ chối khởi động. Chỉ áp qua quy trình: sao lưu, diễn tập trên bản khôi phục, một
  transaction có kiểm tra, rồi **bạn duyệt rõ ràng**.
- Việc bạn cần tự làm: chạy script xoá dữ liệu placement của student 2 (xem `artifacts/db-reset-student2`),
  đặt lại cooldown thành 5 ngày trước khi phát hành.
- Bỏ giới hạn A1 của nhãn "chưa đạt": **đã làm** (mục 2), test đã cập nhật.
- Trước khi mở PR: gộp `develop` vào nhánh (không xung đột, xem mục 5b), tạo lại migration `AddCancelledAttemptStatus` với mã thời gian mới nhất,
  rồi chạy lại bộ test.
- Nghiệm thu: `develop` có placement mới; DB có ràng buộc `cancelled`; test backend/frontend/native đều xanh.

### WP1. Sổ bằng chứng và bộ ghi tổng hợp (Claude làm, bạn duyệt)

| Bước | Nội dung | Trạng thái |
|---|---|---|
| 1a | Lõi tính toán thuần: trọng số (`CompanionEvidencePolicy`), bộ tính trạng thái (`SkillMasteryProjector`), ngày học/streak giờ VN (`ActivityDayCalculator`), ánh xạ kỹ năng (`CompanionSkills`) | **Xong**, 69 test, chưa commit |
| 1b | Entity `StudentLearningEvidence`, cấu hình EF, migration mới: UNIQUE `idempotency_key`, CHECK `score_ratio` 0 đến 1 và `finality`, FK tới học sinh, chỉ mục `(student_id, occurred_at)`, **trigger chỉ-thêm** (chặn UPDATE/DELETE). Cột `source` là chuỗi tự do, không CHECK theo danh sách nguồn. | Chờ cổng |
| 1c | Test native PostgreSQL: unique, CHECK, FK, trigger chỉ-thêm | Chờ 1b |
| 1d | `LearningEvidenceRecorder` (ghi trong cùng transaction của hành động gốc, không gọi mạng hay AI, trùng khoá thì bỏ qua); `LearningStateWriter` (đọc sổ, chạy projector, ghi `SkillMasteryJson` có số phiên bản, dùng cơ chế thử lại của `StudentAiMemoryStore`); lệnh dựng lại cho một học sinh hoặc tất cả | Chờ 1b |

- **Cổng trước 1b:** phương án lưu đã chốt (cách B). Phối hợp migration giờ chỉ là thống nhất thứ tự với Đại (mục 5b: cả bốn migration của Đại đã nằm
  trong `develop` và DB dùng chung, nên migration sổ bằng chứng chỉ cần nối sau chúng).
- **Cổng áp migration:** cùng quy trình như WP0, bạn duyệt riêng.
- Nghiệm thu: test thuần (đã có) cộng test native; áp migration lên DB diễn tập; dựng lại rồi so với trạng
  thái cũ cho kết quả giống hệt.

### WP2. Placement ghi bằng chứng (Khánh Hòa, Claude làm)

Gọi `LearningEvidenceRecorder` ngay trong `AdaptivePlacementSession.FinishAsync`, cùng transaction với việc lưu kết quả.
Mỗi kỹ năng đo (Grammar, Vocabulary, Reading) ghi một dòng, khoá chống trùng `placement:{attemptId}:{kỹ năng}`:

| Tình huống của kỹ năng đó | Ghi gì |
|---|---|
| Có mức được hỗ trợ | **Final**, trọng số 1.0, kèm mức câu hỏi (band), điểm = tỷ lệ đúng ở mức đó |
| Đã làm đủ câu nhưng không có mức | **Provisional**, trọng số 0.5 (mới, thêm vào policy), điểm = tỷ lệ đúng ở mức thấp nhất được kiểm tra đủ, đánh dấu `needsRecheck`, **không** có band |
| Chưa đủ câu cho kỹ năng đó | **Engagement**, không điểm, trọng số 0 |
| Bài bị hủy (Quit, hết giờ chưa đủ câu) | Không ghi gì |

- Nhãn: mức ghi trong sổ là "mức câu hỏi (tham khảo)", **không phải** chứng chỉ CEFR.
- `needsRecheck` là thông tin cho bộ gợi ý (WP4, luật "Placement"). Cooldown quyết định lúc nào được làm lại.
- Backfill kết quả cũ: thao tác riêng, một lần, **có duyệt** (quyết định 11 của kế hoạch gốc), không chạy tự động.
- Nghiệm thu (harness native): học sinh giỏi cho dòng Final có band; học sinh trả lời sai hết cho dòng Provisional có
  điểm; bài hủy không để lại dòng nào; gọi hai lần không ghi trùng.

### WP3. AI dùng mức theo kỹ năng (Khánh Hòa, Claude làm; phần speaking là của Đại)

- `GetStudentAiContextQuery` đọc `SkillMasteryJson` và trả danh sách mức theo kỹ năng (mức hoặc null, nguồn, ngày,
  trạng thái, độ tin cậy). `EffectiveCefrLevel` chỉ còn để tương thích, **không** dùng làm mức.
- Prompt workout/drill (Grammar, Vocabulary) dùng mức của đúng kỹ năng, chưa đo thì "not measured yet".
- Chỉ gửi trường cần thiết sang Gemini; không gửi câu hỏi hay đáp án được bảo vệ.
- **Không đụng** `IsGuided` và prompt roleplay: ghi rõ trong bàn giao cho Đại.
- Nghiệm thu: test "chưa có bằng chứng thì null", "sau placement thì Grammar có mức", test nội dung prompt.

### WP4. Bộ gợi ý cho tự học cá nhân hóa (Khánh Hòa sở hữu, Claude làm)

`RecommendationPlanner`: hàm thuần, quyết định bằng luật có thứ tự, **không** dùng LLM. Cùng trạng thái cho cùng gợi ý
trong ngày. Đầu ra: một gợi ý chính và tối đa hai gợi ý phụ, mỗi cái có loại, mã lý do, kỹ năng, số phút, đích mở.

| Ưu tiên | Luật | Ghi chú cho phạm vi của bạn |
|---|---|---|
| R3 | Ôn lỗi đến hạn | Dùng lại `MistakeMastery` (2 đúng liên tiếp là thành thạo), hạn ôn 1, 3, 7 ngày |
| R4 | Kỹ năng yếu nhất đủ tin cậy | Grammar/Vocab/Reading: chọn từ ngân hàng tự học theo mức và nhãn chi tiết; Listening: "chưa khả dụng" (chưa có câu) |
| R5 | Khoảng trống phủ | Kỹ năng trong mục tiêu hồ sơ quá 7 ngày không có bằng chứng |
| R6 | Placement | Chưa có mức, hoặc có `needsRecheck`, hoặc bằng chứng cũ hơn 14 ngày, **và** đủ điều kiện làm (cooldown) |
| R7 | Khởi động | Chưa có gì: một bài khởi động, ghi rõ "chưa có lịch sử" |
| R1, R2 | Tiếp tục phiên dở; bài mentor sắp hạn | Phụ thuộc speaking (Đại) và bài mentor; làm sau, không chặn WP4 |

- Điểm cần quyết: có lưu trạng thái gợi ý (hiển thị, bấm, hoàn thành, bỏ qua) hay không. Nếu có thì cần thêm một
  bảng, tức **migration thứ hai**; mặc định để sau.
- Nghiệm thu: bảng test cho từng luật và thứ tự ưu tiên; gọi hai lần cho cùng kết quả.

### WP5. Tự học cá nhân hoá (Khánh Hòa sở hữu)

Căn cứ mục 5: câu hỏi đã có, hoạt động học và kế hoạch chưa có, nhưng DB cho phép phát câu cho một phiên học không có kế hoạch.
Chia hai mốc:

- **v0, "phiên tự học tự do" (làm ngay được, không cần migration mới).**
  1. Học sinh bắt đầu một phiên học (`study_sessions`, trạng thái Running, không gắn kế hoạch).
  2. Bộ gợi ý (WP4) chọn nhóm câu từ ngân hàng tự học theo **kỹ năng, mức và nhãn chi tiết** (ví dụ ôn "First conditional" ở mức A2),
     ưu tiên câu học sinh chưa thấy (có sẵn bảng đã-thấy).
  3. Phát từng câu, chấm bằng đáp án đã duyệt, lưu câu trả lời và điểm (bảng phản hồi và đánh giá có sẵn), giống cách placement đang làm.
  4. Cuối phiên: ghi bằng chứng (`SelfStudyStep`, Provisional, trọng số 0.4, có `detail_tag` là nhãn chi tiết của câu) và dựng lại trạng thái kỹ năng.
  - Chưa có chỗ nối giữa lỗi nói của Đại (`GrammarRuleTag` là chuỗi do AI sinh) và nhãn chi tiết của ngân hàng. Cần một bước ánh xạ, bàn với Đại.
- **v1, "đường học" có kế hoạch (làm khi cần).** Cần có hoạt động học (`learning_activity_versions` và các bước), tức một luồng soạn và duyệt
  hoạt động cho Coordinator mà **code hiện chưa có**. Khi đó: dựng kế hoạch vào `student_learning_plans` và `student_plan_steps` kèm lý do và
  `BasisProfileRevision`, mỗi bước là một hoạt động đã duyệt. Quyết định có làm v1 hay không sau khi chạy v0 và xem dữ liệu thật.
- Giới hạn của v0: không có Listening (chưa có câu), và Speaking, Writing, Pronunciation không nằm trong ngân hàng câu hỏi.
- Nghiệm thu v0: học sinh bắt đầu phiên, nhận đúng nhóm câu theo gợi ý, mỗi câu được chấm một lần, kết thúc phiên cho đúng một dòng bằng chứng
  mỗi kỹ năng, bằng chứng xuất hiện trong trạng thái kỹ năng; phiên bị bỏ giữa chừng không ghi điểm; test native cho các ràng buộc của DB.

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
WP0 (commit placement) ─┐
                        ├─ Cổng A: bạn xác nhận kế hoạch, phương án lưu, phạm vi của Đại
WP1a (đã xong) ─────────┘
        │
        ▼
Cổng B: hỏi bạn listening lịch migration  ->  WP1b, 1c (viết migration, chưa áp)
        │
        ▼
Cổng C: bạn duyệt áp migration lên DB dùng chung (quy trình có sao lưu và diễn tập)
        │
        ▼
WP1d -> WP2 -> WP3 -> WP7 (bàn giao)   song song:  WP4 (bộ gợi ý, hàm thuần, không cần DB)
        │
        ▼
Cổng D: WP5 v0 (không cần nội dung mới)  ->  WP6; v1 chỉ khi có luồng soạn hoạt động
```

WP4 là hàm thuần nên làm được trước cả khi migration được áp. Mọi bước chỉ **viết** migration, việc **áp** luôn đi qua cổng C.

## 8. Ước lượng thô (chưa kiểm chứng)

| Gói | Ước lượng |
|---|---|
| WP0 | 0,5 ngày, cộng thời gian chờ duyệt và áp migration |
| WP1b đến 1d | 2 đến 3 ngày |
| WP2 | 1 đến 2 ngày |
| WP3 | 1 đến 2 ngày |
| WP4 | 3 đến 4 ngày |
| WP7 | 0,5 ngày |
| WP5 | v0 khoảng 3 đến 4 ngày (phiên học, chọn câu, chấm, ghi bằng chứng, API); v1 chưa ước lượng vì thiếu luồng soạn hoạt động |

## 9. Việc còn mở

1. **Trao đổi với Đại:** hợp đồng dùng chung (ai ghi nguồn nào, đọc mức ra sao), cách ánh xạ lỗi nói (`GrammarRuleTag`) sang nhãn chi tiết của ngân hàng
   (WP5), và việc ghi bằng chứng cho bài nghe. Tin nhắn gợi ý: "Mình đang làm sổ bằng chứng học tập dùng chung (một bảng ghi từng hoạt động của học sinh, rồi
   tính ra mức theo từng kỹ năng). Bài nghe của bạn có điểm do server chấm nên rất hợp để ghi vào đó. Bạn muốn ghi thế nào, và mình cần thêm gì từ bạn cho speaking?"
2. **Có lưu trạng thái gợi ý không** (WP4), vì nó kéo theo migration thứ hai.
3. **Hub v2:** ai sở hữu các file hub (Hub hiện vừa được Đại sửa khối Listening).
4. **Trọng số khởi điểm** (0.5 cho Placement Provisional, 0.4 cho tự học và bài nghe) là con số tôi chọn, chưa hiệu chuẩn. Cần chỉnh khi có dữ liệu thật,
   cùng bảng trọng số trong `CompanionEvidencePolicy`.
5. **Khi nào commit và mở PR cho phần placement** (WP0). Cần chọn đúng file vì working tree còn lẫn thay đổi của phiên khác.
