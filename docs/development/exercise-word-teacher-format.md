# Mẫu Word chuẩn cho giáo viên — HELIX v1

Tải mẫu trực tiếp trong màn hình nhập đề hoặc tại `/templates/helix-exercise-template.docx`.
Phạm vi v1: câu trắc nghiệm **một đáp án**, có thể kèm đoạn đọc chung. Chưa phải mẫu cho mọi dạng bài.

## Cách soạn khuyến nghị

```text
SECTION 1: Grammar
Question 1: She ____ a student.
A. am
B. is
C. are
D. be
Đáp án: B
Giải Thích: Chủ ngữ She dùng is.

SECTION 2: Reading
Đoạn đọc chung đặt ở đây, trước câu hỏi đầu tiên của phần.
Question 2: Nội dung câu hỏi.
A. Lựa chọn thứ nhất
B. Lựa chọn thứ hai
C. Lựa chọn thứ ba
D. Lựa chọn thứ tư
Đáp án: C
```

- Dùng `.docx`. Gõ nhãn câu `Question 1:` hoặc `Câu 1:`; số câu duy nhất trong toàn bộ file, không đánh lại từ 1 ở mỗi phần.
- Mỗi lựa chọn nằm trên một dòng là dễ kiểm tra nhất. Nhãn A/B/C/D liên tục, không trùng hoặc thiếu. Tối đa 8 lựa chọn; mẫu khuyến nghị 4.
- Mỗi câu có đúng một dòng `Đáp án: B` hoặc `Answer: B` sau lựa chọn cuối. Không viết “B hoặc C”, không dùng màu chữ để thay cho đáp án.
- Lời giải phải bắt đầu bằng `Giải Thích:` hoặc `Explanation:`. Mọi nội dung từ dòng đáp án/lời giải đến câu hoặc phần kế tiếp đều được xem là nội dung riêng của giáo viên; không đặt hướng dẫn học sinh ở đó.
- Đoạn đọc đặt sau `SECTION 2:` / `PHẦN 2:` và trước câu đầu tiên của phần. Không viết đoạn đọc mới ngay sau lựa chọn D mà thiếu nhãn phần.
- Không đặt câu hỏi trong bảng, textbox, ảnh hoặc công thức Word. Không dùng field hoặc track changes. Dùng PDF cho đề cần ảnh gốc.
- Tối đa 50 MiB, 200 câu, 60 phần. Font/cỡ chữ không quyết định đáp án; mẫu dùng Arial 12 để dễ đọc.

## Hai cách nhận đáp án khác được hỗ trợ

**Danh sách cuối file:** sau tất cả câu hỏi, thêm tiêu đề riêng `ANSWER KEY` hoặc `ĐÁP ÁN`, bên dưới ghi `1. B; 2. C; 3. A`. Đây là văn bản thường, không phải bảng Word. Không đặt đoạn giải thích hoặc câu hỏi sau danh sách này.

**Bản GV Hope School:** tô nền **cyan** cho nhãn lựa chọn đúng hoặc toàn bộ nội dung lựa chọn đúng, ví dụ `B. is`. Bộ đọc hỗ trợ cả khi Word tạo nhãn A–H bằng danh sách tự động và chỉ nội dung lựa chọn được tô cyan. Tô một từ/cụm trong lựa chọn sẽ không tạo đáp án; màu chữ, in đậm, gạch chân hoặc highlight màu khác cũng không tự được coi là đáp án. Không tô nhiều lựa chọn. Khuyến nghị chuyển sang dòng `Đáp án:` khi soạn đề mới.

Nếu hai dấu hiệu cho hai đáp án khác nhau, hệ thống để trống khóa chấm và hiện cảnh báo. Nếu không tìm thấy dấu hiệu hỗ trợ, giáo viên nhập đáp án trên editor. Không đoán đáp án bằng nghĩa câu hoặc lấy đáp án từ một bản khác chỉ dựa số câu.

## Duyệt trước khi giao lớp

1. Tải file lên bài tập Draft đúng lớp. Hệ thống tạo bản nháp và hiển thị dấu hiệu đáp án đã nhận.
2. Đối chiếu từng phần với file gốc: nội dung, đoạn đọc, lựa chọn, đáp án và tổng điểm.
3. Sửa mọi cảnh báo; xem thử form học sinh. Đáp án, dấu tô cyan và lời giải không được xuất hiện trong form học sinh.
4. Đánh dấu từng câu/phần nguồn đã kiểm tra, ghi phạm vi đề, duyệt rồi mới phát hành.

Nhận diện đúng dấu đáp án **không có nghĩa** xác minh đáp án trong tài liệu đúng về kiến thức. Điểm tự động là gợi ý, giáo viên vẫn chịu trách nhiệm duyệt và trả điểm theo workflow hiện tại.
