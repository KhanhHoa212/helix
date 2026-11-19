# Learning companion: kế hoạch chi tiết (phần Placement và Tự học cá nhân hóa)

> Soạn ngày 2026-11-18. Đây là bản chi tiết hoá của kế hoạch gốc "Learning Hub + Bộ nhớ đồng hành"
> (Claude Doc, https://claude.ai/artifact/M7Pg7w8VZ4EHUcD9Jz6GiC) cho **phạm vi mà Khánh Hòa phụ trách**.
> Sau khi làm xong, file này được mở rộng thành bản bàn giao cho Đại (xem WP7).
> Mọi ước lượng thời gian là ước lượng thô, chưa được kiểm chứng.

## 0. Tiến độ (cập nhật 2026-11-19)

Mọi phần dưới đây đã commit và đẩy lên nhánh `feature/de180869/adaptive-placement-test`. **Chưa mở PR.** Các migration đã áp lên DB dùng chung ngày 2026-11-19.

| Phần | Tình trạng |
|---|---|
| WP0: placement 4 pha A–D vào nhánh | Xong, đã đẩy |
| Bước 1 (WP1): sổ bằng chứng, bộ ghi, bộ tính trạng thái, lệnh dựng lại | Xong. Migration `AddStudentLearningEvidence` mới được viết và kiểm trên PostgreSQL tạm |
| Bước 2 (WP2): placement ghi vào sổ, lệnh điền lại kết quả cũ | Xong |
| **Phép đo placement v3** (ngoài kế hoạch gốc, làm xen vào vì mức theo kỹ năng của bước 3 đến 5 dựa vào nó) | Xong phần mã và kiểm tra trên PostgreSQL tạm; chi tiết ở [`placement-measurement-plan.md`](placement-measurement-plan.md) mục 11 và [`placement-v3-handover.md`](placement-v3-handover.md). Migration `AllowPlacementAlgorithmV3` mới được viết, chưa áp |
| Bước 3 (WP3): AI dùng mức đúng của từng kỹ năng | **Chưa làm.** Mới có `PlacementLevel` (mức tổng theo quy tắc "mức hiện tại") trong ngữ cảnh AI, chưa có `SkillLevels` |
| Bước 4 (WP4): bộ gợi ý hôm nay nên học gì | Chưa bắt đầu |
| Bước 5 (WP5): phiên tự học | Chưa bắt đầu (nguồn `SelfStudy` và trọng số 0,4 đã có sẵn trong bộ trọng số) |
| WP6, WP7 | Chưa bắt đầu. WP7 cần thêm một đoạn về luật "mức hiện tại" (xem bước 2) |
| **Cổng B**: áp migration | **Xong ngày 2026-11-19.** Một transaction có kiểm tra gồm `AddStudentLearningEvidence`, `AddNotificationUserCreatedIndex`, `AddMentorAndScheduleNotificationTypes`, `AllowPlacementAlgorithmV3` (`AddCancelledAttemptStatus` đã có từ trước). Từ giờ placement ghi sổ bằng chứng khi có bài hoàn tất |

## 1. Ai làm phần nào

| Phần | Người phụ trách | Ghi chú |
|---|---|---|
| Placement test (đo mức) | Khánh Hòa | Đã làm xong 4 pha A–D và phép đo v3, đã commit và đẩy lên nhánh `feature/de180869/adaptive-placement-test` (2026-11-19), **chưa mở PR**. |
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
   Nhãn "chưa đạt A1" từng được thống nhất là *tạm thời, cho đến khi có câu PreA1*. Câu PreA1 đã đủ (mục 5) và **giới hạn A1 đã được
   bỏ (2026-11-18)**: học sinh thấp nhất có thể thấy "chưa đạt mức PreA1". Đã sửa trong `AdaptivePlacementPolicy.Decide` và đã commit.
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
- **Thứ tự migration và việc commit đã được xử lý trong WP0 (2026-11-18):** `AddCancelledAttemptStatus` được tạo lại sau khi gộp `develop` (mã `20261118095407`), và phần việc của phiên khác (tăng tốc duyệt catalog) được tách thành commit riêng. Lúc gộp `develop` lần cuối đã có thêm PR #123 (xác thực) với hai migration `HardenAuthTokensAndSessions` và `AddOutboxEmailExpiry`.

## 6. Các gói công việc (work package)

Mỗi gói có điều kiện nghiệm thu. Không gói nào được coi là xong nếu chưa chạy test tương ứng.

### WP0. Đưa phần placement vào nhánh chung: **xong ngày 2026-11-18**

- Đã chia thành 7 commit, gộp `develop` (đến PR #123) không xung đột, tạo lại migration `AddCancelledAttemptStatus`
  với mã `20261118095407`, và đã đẩy lên `feature/de180869/adaptive-placement-test`. Đã chạy: 3610 test backend, bộ kiểm tra
  PostgreSQL 17 (10 kịch bản), typecheck, lint, quality, i18n và ba kịch bản trình duyệt.
- Việc còn lại **thuộc về bạn**: mở PR (máy chưa có `gh`); duyệt việc áp migration lên DB dùng chung; chạy script xoá dữ liệu
  placement của student 2; đặt lại cooldown thành 5 ngày trước khi phát hành.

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
**Cổng:** bạn duyệt việc áp migration (một lần cho tất cả migration còn chờ).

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

Mục tiêu: các câu hỏi luyện tập do AI tạo dùng mức đã đo của đúng kỹ năng, chưa đo thì nói rõ "chưa biết, bắt đầu dễ rồi chỉnh".

- `StudentAiContextSummaryDto` thêm `SkillLevels` (kỹ năng, mức hoặc null, nguồn, ngày, trạng thái, độ tin cậy). `GetStudentAiContextQuery` đọc từ `SkillMasteryJson` phiên bản 2;
  học sinh chưa có dòng sổ nào thì mọi kỹ năng là "chưa biết" (đúng như hôm nay, vì `EffectiveCefrLevel` mặc định vốn chưa từng được đo).
- `StudentLevelWording` thêm cách mô tả theo kỹ năng. **Chỉ hai nơi trong phạm vi của bạn đổi:** `GenerateSkillWorkoutAsync` (dùng mức của đúng kỹ năng được chọn) và
  `GenerateMistakeWorkoutAsync` (dùng mức Grammar). Hai chỗ gọi tương ứng là `GenerateAiSkillWorkoutCommand` và `GenerateMistakeWorkoutCommand`.
- **Không đụng** luồng speaking của Đại (`SendAiPracticeTurnCommand`, `CompleteAiPracticeSessionCommand`, `AiCallPlan.IsGuided`): chúng vẫn đọc `EffectiveCefrLevel`.
  Ghi vào bản bàn giao rằng `EffectiveCefrLevel` chỉ còn để tương thích và không phải mức đo.
- Chỉ gửi sang Gemini các trường cần thiết; không gửi câu hỏi hay đáp án được bảo vệ.
- **Test:** chưa có sổ thì mức là null và câu lệnh nói "chưa đo"; sau placement thì Grammar có mức, Speaking vẫn null; nội dung prompt chứa đúng mức của kỹ năng được chọn; luồng speaking không đổi.
- **Nghiệm thu:** test backend xanh, và kiểm tra bằng tay một lần với Gemini thật nếu có khoá.

**Cập nhật 2026-11-19 (chưa làm bước này, nhưng đã có hai thứ nền):** (1) `StudentAiContextSummaryDto` đã có `PlacementLevel` và `PlacementLevelHolding` (mức tổng theo quy tắc "mức hiện tại": lên ngay,
chỉ xuống sau hai kết quả thấp liên tiếp), và chuỗi ngữ cảnh gửi cho `GenerateSkillWorkoutAsync` và `GenerateMistakeWorkoutAsync` đã nói khi kết quả mới nhất chưa được xác nhận. Luồng speaking không đổi.
(2) `SkillMasteryProjector` áp dụng cùng quy tắc ấy riêng cho từng kỹ năng (`MeasuredLevel.HeldBand`), nên `SkillLevels` của bước này sẽ đọc được mức đã xác nhận mà không cần tính lại.

#### Bước 4 (WP4): bộ gợi ý "hôm nay nên học gì" (hàm thuần, không dùng AI)

Mục tiêu: một hàm không DB, không ngẫu nhiên, cùng trạng thái cùng ngày thì cùng gợi ý. Có thể viết song song với bước 1 đến 3.

- **Đầu vào** (`RecommendationInput`): `CompanionState` (bước 1), thông tin placement (đã có kết quả chưa, cờ `needs_recheck`, ngày gần nhất, có được làm lại không theo cooldown, ngân hàng sẵn sàng chưa),
  kỹ năng mục tiêu của hồ sơ (`LearningProfile.TargetSkills`, định dạng cần xác nhận khi viết), bảng "kỹ năng nào có câu đã duyệt trong ngân hàng tự học", điểm yếu theo nhãn chi tiết (gộp `detail_json` 30 ngày gần nhất, chỉ tính nhãn có từ 3 câu trở lên), ngày hôm nay theo giờ Việt Nam.
- **Đầu ra:** một gợi ý chính và tối đa hai gợi ý phụ. Mỗi gợi ý có loại, mã lý do (để i18n sau), kỹ năng, nhãn chi tiết nếu có, số phút, đích mở.
- **Luật theo thứ tự ưu tiên** (mọi ngưỡng ở một `RecommendationPolicy`, ghi rõ "chưa hiệu chuẩn"):

| Luật | Điều kiện | Gợi ý |
|---|---|---|
| R4 | Kỹ năng yếu nhất có đủ độ tin cậy **và** có câu đã duyệt | Luyện kỹ năng đó; nếu có nhãn chi tiết yếu thì nhắm vào nhãn đó |
| R5 | Kỹ năng mục tiêu quá 7 ngày không có bằng chứng, có câu đã duyệt | Luyện kỹ năng đó |
| R6 | Chưa có kết quả placement, hoặc có `needs_recheck`, hoặc bằng chứng `Final` cũ hơn 14 ngày, **và** được phép làm (hết cooldown, ngân hàng sẵn sàng) | Làm placement |
| R7 | Chưa có gì khác | Bài khởi động dễ ở Grammar, Vocabulary hoặc Reading, ghi rõ "chưa có lịch sử" |
| R3 | Có lỗi đang theo dõi đến hạn ôn | Ôn lỗi đó; **làm sau**, vì dữ liệu lỗi do luồng speaking của Đại ghi (chỉ đọc) và cần thống nhất với Đại |
| R1, R2 | Phiên dở; bài mentor sắp hạn | Làm sau, không chặn bước này |

  Listening luôn là "chưa khả dụng" cho tự học (chưa có câu trong ngân hàng). Hai gợi ý trùng loại và kỹ năng chỉ giữ một.
- **Phần đọc:** `GetStudentRecommendationsQuery` (chỉ đọc, không ghi) gom đầu vào rồi gọi hàm thuần, trả danh sách cho giao diện bước 5. Không lưu trạng thái gợi ý (quyết định D3).
- **Test:** bảng test cho từng luật và thứ tự; hai lần gọi cùng đầu vào cho cùng kết quả; không đề xuất kỹ năng không có câu; học sinh mới ra R7.
- **Nghiệm thu:** test xanh; không có truy vấn ghi nào trong phần đọc.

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
WP0 (xong) ─► Cổng A: bạn mở PR placement (nhánh đã đẩy)
      │
      ▼
Bước 1, lát 1.1 đến 1.5 (viết migration, chưa áp)     song song: Bước 4 (hàm thuần, không cần DB)
      │
      ▼
Cổng B: bạn duyệt áp migration lên DB dùng chung (một lần cho tất cả migration còn chờ)
      │
      ▼
Bước 2 ─► Bước 3 ─► Bước 5 lát 5.0 (chứng minh trên PostgreSQL) ─► Cổng C: trigger của DB cho phép? ─► lát 5.1 đến 5.6
      │
      ▼
WP7 (bàn giao cho Đại), WP6 (màn hình Bộ nhớ của tôi, chưa có người nhận)
```

- Bước 4 là hàm thuần nên làm được trước cả khi migration được áp. Mọi bước chỉ **viết** migration, việc **áp** luôn đi qua cổng B.
- Cổng C chỉ xuất hiện nếu lát 5.0 phát hiện một trigger của DB chặn phiên tự học không có kế hoạch; khi đó cần thêm migration và dừng lại hỏi bạn.
- Kiểm tra "schema đã có chưa" ở lát 1.1 giúp bước 2 và bước 5 có thể được merge trước khi migration được áp mà không làm hỏng gì. Phép đo v3 làm cùng cách:
  trước khi áp `AllowPlacementAlgorithmV3`, công bố v3 bị từ chối bằng `ADAPTIVE_V3_SCHEMA_REQUIRED` và công bố mặc định vẫn ra v2.
- **Trạng thái các cổng (2026-11-19):** cổng A (mở PR) và cổng B (duyệt áp migration) đều đang chờ bạn. Bước 1, bước 2 và phép đo v3 đã viết xong, nên bước 3 là việc tiếp theo không cần chờ cổng nào.

## 8. Ước lượng thô (chưa kiểm chứng)

| Bước | Ước lượng |
|---|---|
| Bước 1 (sổ, bộ ghi, bộ ghi trạng thái, dựng lại) | 2 đến 3 ngày |
| Bước 2 (placement ghi sổ) | 1 đến 2 ngày |
| Bước 3 (AI theo kỹ năng) | 1 đến 2 ngày |
| Bước 4 (bộ gợi ý, không gồm luật R3) | 3 đến 4 ngày |
| Bước 5 (tự học v0, gồm chứng minh DB, API và giao diện) | 6 đến 8 ngày |
| WP7 | 0,5 ngày |

Tổng khoảng 14 đến 20 ngày làm việc, **chưa tính** thời gian chờ duyệt áp migration và chờ Đại trả lời. Con số của bước 5 lớn hơn bản trước (3 đến 4 ngày) vì bản đó chưa tính giao diện và kịch bản trình duyệt.

## 9. Việc còn mở và các quyết định cần bạn

Mặc định ghi sẵn để công việc không bị chặn; chỉ cần nói khi muốn khác.

| # | Quyết định | Mặc định |
|---|---|---|
| D1 | Lệnh dựng lại trạng thái chạy ở đâu | Điểm vào chỉ dành cho Admin (`LearningCompanionController`). Cách khác: một công cụ dòng lệnh cho lập trình viên, không thêm API |
| D2 | Cột `skill` của sổ có CHECK theo bảy kỹ năng không | Có. Thêm kỹ năng thứ tám sau này cần một migration nhỏ |
| D3 | Có lưu trạng thái gợi ý (đã xem, đã bấm, bỏ qua) không | Không. Gợi ý tính lại mỗi lần đọc. Nếu muốn lưu thì cần thêm một bảng, tức migration thứ hai |
| D4 | Quy tắc của buổi tự học v0 | Tối đa 6 nhóm câu hoặc khoảng 10 phút, kết thúc sớm được sau nhóm đầu; lên mức khi đúng ít nhất 3 trên 4 câu gần nhất, xuống mức khi đúng không quá 1 trên 4 |
| D5 | Cửa "Tự học" trên Learning Hub dẫn tới trang mới | Có, chỉ một thay đổi nhỏ; báo trước với người đang sửa file hub (Đại vừa sửa khối Listening) |
| D6 | Điền lại kết quả placement cũ vào sổ | Không tự chạy. Lệnh có sẵn ở bước 2, chạy khi bạn duyệt |

Việc còn mở khác:

1. **Trao đổi với Đại** (nên làm song song bước 1): hợp đồng dùng chung (ai ghi nguồn nào, đọc mức ra sao), cách ghi bài nghe vào sổ, và dữ liệu lỗi nói mà luật R3 sẽ đọc.
   Tin nhắn gợi ý: "Mình đang làm sổ bằng chứng học tập dùng chung (một bảng ghi từng hoạt động của học sinh, rồi tính ra mức theo từng kỹ năng). Bài nghe của bạn có điểm do server chấm nên rất hợp để ghi vào đó.
   Bạn muốn ghi thế nào, và mình cần thêm gì từ bạn cho speaking?"
2. **Hub v2:** ai sở hữu các file hub và màn hình "Bộ nhớ của tôi" (WP6).
3. **Trọng số khởi điểm** (Placement Provisional 0.5, tự học và bài nghe 0.4), các ngưỡng của bộ gợi ý và quy tắc đổi mức là con số tôi chọn, chưa hiệu chuẩn. Cần chỉnh khi có dữ liệu thật.
4. **Việc của riêng bạn:** mở PR placement; chạy script xoá dữ liệu student 2 (lưu ý: sổ bằng chứng không xoá được bằng SQL thường, xem bước 1);
   đặt lại cooldown placement thành 5 ngày trước khi phát hành; sau khi áp, Coordinator công bố lại policy để bài mới chạy v3, rồi chạy lại bài test thật bằng trình duyệt.
5. **Hiệu chỉnh phép đo v3 bằng dữ liệu thật** khi đã có vài bài thật (WP7 của `placement-measurement-plan.md`), và bổ sung câu hỏi ở những mức còn mỏng mà màn hình "độ sâu làm lại" của Coordinator chỉ ra.
5. **Tự học v1** (kế hoạch và hoạt động đã duyệt): chỉ làm khi có luồng soạn và duyệt hoạt động cho Coordinator; quyết định sau khi v0 chạy và có dữ liệu thật.
