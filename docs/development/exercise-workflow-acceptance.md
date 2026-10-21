# Nghiệm thu luồng bài tập Word — 2026-09-29

## Kết luận

**Cập nhật sau sửa luồng rút bài:** xem mục cuối. Các phát hiện 1–2 bên dưới là baseline trước sửa; đã được xử lý trong code và unit/UI mock. Điểm 3 (môi trường thật) vẫn chưa ký nghiệm thu.

**CHƯA ký nghiệm thu end-to-end trên môi trường thật.** Logic được rà soát và unit-test với DB/storage mock; chuyển đổi chạy cục bộ trên 9 DOCX thật. Không chạy integration tests, không tạo bài tập/thông báo vào lớp thật. Cần lớp thử nghiệm và tài khoản Mentor/Student được chỉ định để thực hiện nghiệm thu thủ công còn lại.

Lượt này chỉ bổ sung kiểm thử, công cụ đối chiếu và tài liệu; không thay đổi logic production hoặc database.

## Ma trận luồng và bằng chứng

| Luồng | Bằng chứng hiện có | Chưa được khẳng định |
| --- | --- | --- |
| Chọn lớp/nhập đề | Kiểm tra assigned Mentor, trạng thái Draft; test sai Mentor/Student bị chặn trước storage | Phân quyền và routing bằng tài khoản thật |
| Upload DOCX | Validate ZIP/XML, định dạng, kích thước; lưu nguồn riêng; hash SHA-256; test lỗi save dọn source | Upload R2 thật, ACL/signed URL trên môi trường triển khai |
| Queue/worker | Test handler xử lý Word không cần OCR, lỗi chuyển đổi, retry, không ghi đè bản đã review; đọc code claim/version và hết hạn 15 phút | Worker thật khởi động lại, tranh chấp nhiều instance; unit mock không chứng minh SQL/concurrency |
| Chuyển đổi | 9 nguồn thật: 5 hợp lệ, 3 lỗi nhãn lựa chọn, 1 dạng bảng chưa hỗ trợ | Mọi bố cục Word hoặc mọi tài liệu Hope |
| Đáp án GV | 80/80 khóa trong 2 file GV hợp lệ khớp XML cyan độc lập; test explicit key, bảng khóa, mâu thuẫn | Tính đúng về học thuật của khóa nguồn |
| Giáo viên sửa/duyệt | Test chưa duyệt không approve; sửa hủy approve; version cũ bị từ chối; published bất biến | Reviewer thực sự đã đối chiếu đầy đủ; checkbox không chứng minh nội dung chính xác |
| Phát hành | Test queued/processing/failed/review, thiếu ApprovedAt, câu chưa review bị chặn; approve hợp lệ phát hành và tạo notification mock | Notification/DB thật và tình huống publish đồng thời import |
| Học sinh mở đề | Test enrollment không active bị chặn; DTO chỉ whitelist dữ liệu công khai, không yêu cầu URL nguồn riêng | Kiểm tra response HTTP thật, quyền truy cập object store |
| Lưu nháp | Test lưu theo student, stale version, đúng deadline bị chặn, lưu sau submit bị chặn | Hai tab gửi request đồng thời; phục hồi khi đổi trang/mất mạng |
| Nộp bài | Test trước/đúng/sau deadline, Draft/Closed bị chặn, option lạ bị chặn, endpoint text không bypass; replay cùng key không tạo attempt mới | Giao dịch/tranh chấp trên DB thật |
| Retry sau deadline | Request đã nộp thành công được replay để lấy kết quả cũ, không tạo bài nộp trễ mới | Timeout HTTP thật |
| Đọc lại bài nộp | Test trả câu trả lời đã nộp thay vì bản nháp cũ | Reload trình duyệt qua backend thật |
| Mở lại/nộp lại | Test trạng thái sau mở lại với hạn mới; test số lượt sau withdrawal; suite có test ReopenAssignment | UI bài tập chưa có thao tác rút bài; chính sách giữ/xóa structured answers khi rút chưa chốt |
| Chấm/ trả điểm | Test đúng/sai/trống/đúng một phần, text variants, essay chấm tay; suite GradeSubmission kiểm tra giới hạn điểm, deadline, lịch sử sửa, trả điểm | Luồng giáo viên trả điểm và học sinh nhìn thấy điểm qua tài khoản thật |

## Phát hiện còn mở

1. **Chặn nghiệm thu toàn luồng:** `ExercisePage.tsx` không có thao tác withdrawal; backend yêu cầu rút bài hiện tại trước khi nộp thay thế. Test trạng thái sau rút không chứng minh UI đã hỗ trợ rút.
2. **Dữ liệu sau rút bài cần quyết định:** `WithdrawSubmissionCommandHandler` xóa TextResponse/files nhưng giữ `ExerciseAnswersJson` và `ExerciseSuggestedScore`. `GetStudentExercise` sau rút lấy draft cũ thay vì nội dung vừa nộp. Cần chốt giữ bài cuối để sửa hay làm lại trắng; không tự thay đổi chính sách trong lượt nghiệm thu này.
3. **Source replacement chưa có:** đã import thành công thì không thay nguồn trên cùng assignment; không thể xem đây là luồng đã hoàn thiện.
4. **Concurrency chưa được chứng minh:** save draft và submit từ hai tab có thể cùng vượt qua kiểm tra trước khi persist. FE chặn cùng tab không thay thế kiểm soát DB. Bài đã nộp được ưu tiên hiển thị; sau withdrawal draft cũ có thể gây nhầm.
5. **Hiển thị nguồn:** panel GV còn hiện literal `<answer-mark>`; ký hiệu Wingdings có thể hiện ô vuông do font. Đối chiếu văn bản bỏ qua ký hiệu trang trí không chứng minh hình thức đã hoàn hảo.
6. Không có bằng chứng runtime về storage, worker, API authorization, notification và DB concurrency. Không suy ra từ unit test pass.

## Cách chứng minh chuyển Word đúng trong phạm vi cụ thể

Không dùng một tỷ lệ OCR hoặc số lượng câu làm bằng chứng duy nhất. Mỗi file phải có:

1. File gốc cố định bằng SHA-256 và phiên bản converter; không trộn HS/GV chỉ theo số câu (Unit 1 Test 2 khác nội dung câu 39–40).
2. Danh mục nguồn được kiểm tra độc lập: số/thứ tự câu, đoạn đọc dùng chung, từng lựa chọn, nhãn, hình/gạch chân có ý nghĩa, khóa đáp án và nội dung loại trừ.
3. So sánh nguồn với bản nháp và bản Student; không lấy output converter làm expected output. Ghi rõ phép chuẩn hóa được phép.
4. Tách hai kết luận: **khớp khóa tài liệu** khác với **khóa đúng kiến thức**. Giáo viên xác nhận phần học thuật.
5. Kiểm tra thiếu/thừa/sai câu và sai khóa phải bằng 0 cho phạm vi được ký; câu thiếu khóa hoặc mâu thuẫn không được tự đoán. File ngoài định dạng phải báo không hỗ trợ.
6. Chấm thử bằng khóa nguồn độc lập: toàn đúng, toàn sai, bỏ trống, một phần; kiểm tra điểm tối đa và không lộ khóa/lời giải trong response của Student.
7. Nghiệm thu thủ công giao diện desktop/mobile, sau reload, từ tài khoản đúng/sai lớp và toàn bộ vòng đời nộp/trả điểm trước khi triển khai.

### Đối chiếu văn bản mới trong lượt này

`backend/tools/word_import/audit_hope_content.py` đọc trực tiếp `word/document.xml`, không gọi parser C#. So sánh cả thân câu (prompt + các lựa chọn nối theo thứ tự) và context của từng câu:

- **200/200 thân câu khớp**, gồm **800 lựa chọn** trong 5 file hợp lệ.
- **30 nhóm context khớp** (6 nhóm/file), đối chiếu ở từng câu tham chiếu.
- Chuẩn hóa khoảng trắng, ký hiệu danh sách và bullet trang trí; bỏ `<u>` khi so văn bản. Chấp nhận câu hướng dẫn mặc định `Choose the best answer.` khi nguồn không có prompt.
- Đây không phải bằng chứng cho vị trí ranh giới từng lựa chọn, nhãn auto-number, gạch chân/font/pagination: các phần đó cần kiểm tra riêng. Không gọi kết quả là “100% mọi thuộc tính”.
- 80/80 khóa được kiểm tra thêm bằng script XML cyan độc lập đã có. Các HS không có khóa vẫn để trống.

| File | SHA-256 |
| --- | --- |
| hope_unit1_student.docx | a54aecf12acbaa3df29f5024e60c5f0c06a9900248c4bbdba0c881c722701d67 |
| hope_unit1_teacher.docx | 2bcb97e70d7e4204d1db4ca5ca1764ddd5753432a4ec0984db85f8abc33a493f |
| g11_u1_t2_hs.docx | b8a5b2683894030309817a1ffbeee3e24164e0f5a4ea2ec09d2d289196ecee35 |
| g11_u1_t2_gv.docx | 850925dca99b79246e4a742859c095b8f6115636ff09f5a90d330c0f22b14d14 |
| g11_u2_t2_hs.docx | 51ac9ba6b2aac621ba76670e1cc7f2f428bc21cb6d784464d3800fd7a299a59c |

## Kiểm thử chạy lại

- Backend **596 passed, 0 failed, 0 skipped** (thêm 18 ca so với 578).
- Frontend **10 pure unit tests passed**; TypeScript pass.
- Chạy lại batch 9 DOCX: giữ đúng kết quả 5 hợp lệ / 3 lỗi nguồn / 1 không hỗ trợ.
- Đối chiếu XML độc lập: 200 thân câu + 30 context khớp theo phép chuẩn hóa trên; 80 khóa khớp.
- Không chạy integration tests hoặc ghi DB/storage thật.

Lệnh tái lập đối chiếu (từ repo, sau khi tạo các JSON trong local acceptance harness):

```powershell
backend/tools/pdf_import/.venv/Scripts/python.exe backend/tools/word_import/audit_hope_content.py ../hope_upload_review backend/artifacts/word-acceptance/bin/Debug/net10.0
dotnet test backend/tests/Helix.UnitTests/Helix.UnitTests.csproj --no-restore --verbosity quiet
```

Tài liệu liên quan: [9 nguồn Word](exercise-acceptance-word-multiple-files.md), [mẫu giáo viên](exercise-word-teacher-format.md), [giới hạn chung](exercise-import-plan.md).

## Cập nhật triển khai rút bài / nộp lại

- Student có nút **Rút bài để sửa** và dialog giải thích: câu trả lời về bản nháp, phải nộp lại trước hạn, lần nộp mới tiêu thụ một lượt theo chính sách hiện có.
- API cung cấp `CanWithdraw`; chỉ cho phép khi Submitted/Late, chưa hết hạn, bài không đóng và còn lượt nộp lại. Backend kiểm tra thêm enrollment active, đúng chủ bài, version và latest attempt. Bài đã chấm/trả không rút được.
- Trong cùng một SaveChanges: chép `ExerciseAnswersJson` vừa nộp vào draft (không dùng draft cũ), xóa answers/score khỏi lần nộp đã rút và chuyển NotSubmitted. Không có migration mới.
- Submit cũng cập nhật draft trong cùng SaveChanges. Draft có unique key assignment/student và UpdatedAt concurrency token. SaveResponse đọc draft/version trước khi kiểm tra submission để không chấp nhận version mới sau một state check cũ. Unique/concurrency violations trả 409; không dùng khóa RAM chỉ bảo vệ một instance.
- Kiểm soát trên nhắm vào save/submit/withdraw; **chưa chứng minh runtime concurrency trên PostgreSQL hoặc loại bỏ mọi race với close/enrollment changes**.
- UI refresh sau thành công; remount theo submissionId để nhận lại draft. Lỗi refetch có nút tải lại trạng thái, không tự báo thành công giả.

### Bằng chứng sau sửa

- **609 backend unit tests pass**, **10 frontend unit tests pass**.
- TypeScript, targeted ESLint, production build và diff check pass.
- UI mocked API tại 1440px và 390px: trước xác nhận không gửi DELETE; sau xác nhận đúng 1 DELETE với expectedUpdatedAt; chuyển sang form sửa, giữ lựa chọn B; không tràn ngang hoặc lỗi JS.
- Local screenshots: `frontend/artifacts/exercise-visual/Withdraw-{1440,390}.png`. Đây là API mock, không phải nghiệm thu hệ thống thật.
- Chỉ kiểm tra key cấu hình (không in secret), DNS R2/DB đều resolve. Không có API listener tại 5250 ở thời điểm kiểm tra. DNS không chứng minh quyền bucket hoặc DB authentication.

### Nghiệm thu thật còn cần

Chưa được cung cấp lớp thử / tài khoản Mentor và Student. Không tự chạy API với worker trỏ DB nhóm vì nó có thể xử lý queued job đang có; không dùng lớp học thật để phát hành thông báo thử.

Khi xác định môi trường thử: tải mẫu DOCX riêng → đối chiếu SHA nguồn tải lại → kiểm tra nguồn không truy cập anonymous/Student → worker queued/processing/review → review và publish → lưu nháp/reload → submit → withdraw → sửa/resubmit → chấm/trả. Mở hai tab để thử save/submit và double-submit đồng thời; kiểm tra DB chỉ có lượt hợp lệ và request thua trả conflict. Thử dừng/restart worker với job thử riêng. Chỉ ký đạt sau khi lưu bằng chứng HTTP/trạng thái DB (đã che token/signed URL); không thay thế bằng unit mock.
