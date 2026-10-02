# Nghiệm thu nhiều Word Hope School và nhận đáp án — 2026-09-29

## Phạm vi thực tế

Đã tải và chạy bộ chuyển đổi trên **9 file DOCX gốc**: 4 cặp HS/GV lớp 11 (Unit 1–2, Test 1–2) và 1 tài liệu Unit 1 lớp 12. Tất cả lấy từ thư mục Hope School được liên kết ở E7 của tab `📚 Tài Liệu Liên Quan` trong Google Sheet nhóm.

Không sửa file Drive, không tự sửa đáp án/nhãn lỗi trong nguồn, không tạo bài tập trong lớp thật. Đây là nghiệm thu chuyển đổi cục bộ, unit tests và kiểm tra giao diện với API giả lập; không chạy integration tests.

## Kết quả từng file gốc

| Nguồn | Chuyển đổi | Nhận đáp án | Ghi chú |
| --- | --- | --- | --- |
| Lớp 11 / Unit 1 / Test 1 / HS | 40 câu, 160 lựa chọn, 6 phần | 0, đúng vì không có dấu đáp án | Không đoán khóa |
| Lớp 11 / Unit 1 / Test 1 / GV | 40 câu, 160 lựa chọn, 6 phần | **40/40** | Nhãn đáp án tô cyan |
| Lớp 11 / Unit 1 / Test 2 / HS | 40 câu, 160 lựa chọn, 6 phần | 0 | Bản HS khác GV ở câu 39–40 |
| Lớp 11 / Unit 1 / Test 2 / GV | 40 câu, 160 lựa chọn, 6 phần | **40/40** | Dùng nội dung/khóa của chính bản GV, không ghép sang HS |
| Lớp 11 / Unit 2 / Test 1 / HS | **Chặn** | Không tạo bản nháp sai | Câu 11 ghi A, B, B, D trong nguồn |
| Lớp 11 / Unit 2 / Test 1 / GV | **Chặn** | Không tạo bản nháp sai | Cùng lỗi câu 11; không tự đổi B thành C |
| Lớp 11 / Unit 2 / Test 2 / HS | 40 câu, 160 lựa chọn, 6 phần | 0 | Đề không có dấu đáp án |
| Lớp 11 / Unit 2 / Test 2 / GV | **Chặn** | Không tạo bản nháp sai | Câu 25 thiếu chữ D, chỉ còn `. teachers` |
| Lớp 12 / Bổ trợ 2025 GS12 / Unit 1 | **Chặn — chưa hỗ trợ bố cục** | Chưa nghiệm thu | Có 4 bảng, cấu trúc TASK khác mẫu |

Kết quả chốt: **5 file chuyển được, 3 file chặn do lỗi nguồn, 1 file chặn do phạm vi chưa hỗ trợ**. Không diễn đạt thành “9/9 file chuyển thành công”.

Liên kết nguồn:

- [Unit 1 Test 1 HS](https://drive.google.com/file/d/1372qGAxnj_zSXuy5NI28Fbj5UcHwCr9Y/view), [GV](https://drive.google.com/file/d/1KEpL6KyMqbdSiygrzr0k_Eto_3gH2Bc2/view).
- [Unit 1 Test 2 HS](https://drive.google.com/file/d/1tmkZum5DQwfGZLxlQ3U3m1JROV-euVd5/view), [GV](https://drive.google.com/file/d/1tmNx4cyTIay6HHWecFBsQ8pWeO0R0DWx/view).
- [Unit 2 Test 1 HS](https://drive.google.com/file/d/1DuBHqXHh5B5_JJ286q5ll6iry80ScHVE/view), [GV](https://drive.google.com/file/d/1lZh-WqaSOtdaUjcJjlWhy3loIoLj_U9C/view).
- [Unit 2 Test 2 HS](https://drive.google.com/file/d/1_5im0ZNGSy65TVp0pxnHG24PprUXZaFl/view), [GV](https://drive.google.com/file/d/1CNhSAQmJ7DKN8iEy34UKZ1DgavTX5U_J/view).
- [Lớp 12 Unit 1](https://drive.google.com/file/d/1n9RNKy88SAl5NLVs5yeMjT2k8vsjgQlY/view).

## Các lỗi parser đã sửa sau khi mở rộng mẫu

1. Hướng dẫn đoạn đọc Unit 1 Test 2 nằm ở hai paragraph. Trước đây chỉ nhận hướng dẫn có `from … to …` cùng dòng, làm câu 18–22 dùng sai context. Nay nhận ranh giới `Read the following…`, phục hồi 6 nhóm và không dính đoạn đọc vào câu 17.
2. Lựa chọn thiếu nhãn như `\t. teachers` trước đây có thể bị gộp vào C. Nay báo cụ thể câu 25 và chặn nhập.
3. Lời giải xen kẽ của GV trước đây bị từ chối toàn bộ. Nay tách tại `Giải Thích:` / `Explanation:` / `Tạm Dịch:`, không đưa phần đó vào prompt/context/options.
4. Nhãn tô cyan được đọc từ XML `w:highlight`, chuyển thành bằng chứng riêng tư và khóa đáp án. Không lấy in đậm/gạch chân/màu chữ làm khóa.
5. Dòng `Đáp án: B` / `Answer: B` và danh sách cuối file `ANSWER KEY` được nhận diện. Khóa khác nhau, ký hiệu không hợp lệ hoặc tô cả hàng nhiều lựa chọn không được tự chọn đáp án đầu tiên.

## Độ chính xác nhận khóa và chấm thử

- Script kiểm tra độc lập đọc trực tiếp XML gốc, không dùng kết quả parser để tạo khóa kỳ vọng: **80/80 khóa** của hai GV hợp lệ khớp nhãn cyan tại đúng số câu.
- Cả hai bản GV: mỗi bản 40 câu, 160 lựa chọn; 40/40 điểm khi chọn toàn bộ khóa từ file, 0/40 khi chọn toàn sai, 0/40 khi bỏ trống. Unit tests thêm trường hợp làm đúng một phần.
- Đây là kiểm tra **khớp khóa tài liệu**, không chứng minh mọi khóa nguồn đúng về học thuật.
- Đã so nội dung lựa chọn giữa HS/GV: Unit 1 Test 1 khớp; Unit 1 Test 2 khác câu 39–40. Tuyệt đối không lấy khóa GV áp vào bản HS đó chỉ dựa số câu.
- Mọi câu nhập vẫn `Reviewed=false`. Các khóa/nguồn nhận diện không nằm trong `StudentExerciseQuestionDto`; marker cyan và lời giải không xuất hiện trong trường công khai của hai bản GV đã kiểm tra.

## Mẫu chuẩn và giao diện giáo viên

- [Quy cách soạn](exercise-word-teacher-format.md).
- Mẫu thật: `frontend/public/templates/helix-exercise-template.docx`, tải ngay tại màn hình nhập đề. Đây là nội dung tự tạo, không phải tài liệu riêng của Hope.
- Mẫu đã chạy qua converter: **4 câu, 16 lựa chọn, 2 phần, khóa B/C/B/A**; lời giải không lẫn vào câu học sinh.
- Script tái tạo: `backend/tools/word_import/build_template.py` (Python stdlib, không thêm dependency).
- Editor hiện dấu hiệu nhận đáp án cho từng câu, cho phép giáo viên sửa/chọn lại đáp án và bắt buộc duyệt. File gốc vẫn riêng tư.

## Kiểm thử cuối lượt

- Backend **578 unit tests pass**, frontend **10 unit tests pass**.
- TypeScript và kiểm tra giao diện Student/Mentor tại 1440px, 390px: không tràn ngang, không lỗi JavaScript. Student có 40 câu/160 radio; Mentor nhìn thấy bằng chứng khóa, Student không thấy bằng chứng/marker.
- Giao diện dùng dữ liệu từ bản GV thật nhưng **API mock**, không có upload R2/nộp bài vào database thật.
- Không thêm migration hoặc thay đổi dữ liệu nhóm trong lượt này.

## Giới hạn cần giữ rõ

- Các file lỗi nguồn phải được người phụ trách đề sửa rồi tải lại. Chưa có UI thay nguồn sau một import thành công; một file bị validation từ chối trước upload không tạo import nên có thể chọn lại file đã sửa.
- Chưa hỗ trợ Word bảng/ảnh/công thức, legacy `.doc`, mọi màu đánh dấu hay mọi cấu trúc lời giải tùy ý; không cam kết nhận đúng mọi tài liệu ngoài mẫu.
- Không đọc hiểu để tự giải bài. Không khẳng định đáp án trong file đúng về kiến thức.
- Lời giải gốc vẫn xem được trong phần nguồn riêng tư, chưa tự điền toàn bộ lời giải vào ô `Explanation` của từng câu.
- Chưa nghiệm thu luồng upload/storage/phát hành/nộp bài thật; các hạn chế workflow chung vẫn theo `exercise-import-plan.md`.
