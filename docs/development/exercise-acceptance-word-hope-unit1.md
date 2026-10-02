# Nghiệm thu import Word — Hope School, lớp 11, Unit 1, Test 1

> Đây là checkpoint trước khi hỗ trợ nhận đáp án. Các ghi chú “GV bị chặn/chưa tự nhận khóa” bên dưới đã được thay thế bởi [nghiệm thu 9 file và nhận đáp án](exercise-acceptance-word-multiple-files.md). Giữ phần cũ làm lịch sử kết quả bản HS.

Ngày: 2026-09-29. Phạm vi: DOCX đề học sinh → bản nháp câu hỏi trắc nghiệm.
Không phải chứng nhận mọi tài liệu Word đều chuyển đổi hoàn hảo; chưa phát hành đề vào lớp thật.

## Tài liệu đã tìm và kiểm tra

- Google Sheet nhóm, tab `📚 Tài Liệu Liên Quan`, ô `E7`: chip **Hope School tổng hợp**.
- Chuỗi thư mục: Hope School tổng hợp → Tài liệu 3-4-5, 11-12 → Lớp 11 → UNIT 1 → Test 1.
- [Đề học sinh — Test 1 - UNIT 1 - HS.docx](https://drive.google.com/file/d/1372qGAxnj_zSXuy5NI28Fbj5UcHwCr9Y/view), 27.505 byte.
- [Bản giáo viên — Test 1 - UNIT 1 - GV.docx](https://drive.google.com/file/d/1KEpL6KyMqbdSiygrzr0k_Eto_3gH2Bc2/view), 68.591 byte.
- SHA-256 bản HS: `A54AECF12ACBAA3DF29F5024E60C5F0C06A9900248C4BBDBA0C881C722701D67`.
- Đã tải bản nhị phân DOCX để đọc XML đánh số; không dùng văn bản thuần từ Drive làm nguồn import.
- Không sửa các tài liệu nguồn trên Drive, không commit nội dung đề vào repo.

## Kết quả trên bản HS thật

| Nhóm nguồn | Câu | Kiểu nội dung | Kết quả |
| --- | --- | --- | --- |
| 1 | 1–6 | Quảng cáo / chọn từ điền chỗ trống | 6 câu, 24 lựa chọn, giữ đoạn đọc |
| 2 | 7–12 | Tờ giới thiệu / chọn từ | 6 câu, 24 lựa chọn, giữ đoạn đọc |
| 3 | 13–17 | Sắp xếp hội thoại / câu | 5 câu, 20 lựa chọn; giữ a/b/c/d/e |
| 4 | 18–22 | Đọc điền câu | 5 câu, 20 lựa chọn; phục hồi nhãn A/B/C/D tự động của Word |
| 5 | 23–30 | Đọc hiểu về chế độ ăn | 8 câu, 32 lựa chọn; giữ gạch chân |
| 6 | 31–40 | Đọc hiểu về stress / tế bào | 10 câu, 40 lựa chọn; giữ phần D câu 40 xuống dòng |

Tổng: **40 câu, 160 lựa chọn, 6 phần nguồn**. Sáu phần là nhóm nội dung, **không phải số trang Word**.

Kiểm tra tự động trên file thật:

- ID q1…q40 đủ, không trùng; tất cả có đúng A/B/C/D theo thứ tự.
- Văn bản từng lựa chọn xuất hiện đúng trong đoạn câu tương ứng của DOCX nguồn: 160/160.
- Mỗi câu nhận đúng phần hướng dẫn/đoạn đọc chung; phần sau không bị dính vào lựa chọn cuối của phần trước.
- Kiểm tra riêng nhãn hội thoại câu 13, lựa chọn B câu 18, gạch chân đoạn đọc câu 27, phần D câu 40 xuống dòng.
- Mọi câu đều `reviewed=false`, chưa có khóa đáp án. Không suy luận đáp án từ kiến thức tiếng Anh hay màu chữ.
- Bản GV thật có `Giải Thích:` và lời giải xen kẽ: bị từ chối, không được chuyển thành nội dung học sinh.

## Cách sử dụng

1. Khởi động lại API để nạp service mới; không cần migration mới cho Word.
2. Mentor mở bài tập **Draft** của lớp được phân công, chọn **PDF / Word → Bài trực tuyến**.
3. Tải **bản HS .docx**. Hệ thống kiểm tra cấu trúc, lưu nguồn riêng tư và đưa vào hàng đợi.
4. Mở từng phần nguồn, tải Word gốc để đối chiếu; xem thử form học sinh.
5. Nhập đáp án theo bản GV, kiểm tra tổng điểm, đánh dấu từng câu và phần nguồn đã đối chiếu, ghi phạm vi nội dung.
6. Duyệt đề rồi mới phát hành bài tập. Đề chưa có đáp án/thiếu duyệt không được phát hành.

Word được đọc trực tiếp bằng .NET ZIP/XML, không cần OCR hoặc dịch vụ chuyển đổi bên ngoài. PDF vẫn dùng OCR cục bộ như trước. Worker chạy để nhận DOCX kể cả khi OCR tắt.

## Kiểm thử và giao diện

- Kết quả cuối lượt: **557 backend unit tests pass** (thêm 38 so với checkpoint 519), **10 frontend unit tests pass**; TypeScript, ESLint phần giao diện thay đổi và production build pass. Không chạy integration tests.
- Unit tests dùng nguồn DOCX tổng hợp, mock storage/DB, không kết nối database thật.
- Bao phủ: nhãn Word và reset danh sách, lựa chọn xuống dòng, câu không có khoảng trắng sau dấu hai chấm, đoạn đọc chung, nhãn hội thoại, gạch chân; từ chối câu thiếu/trùng lựa chọn, số câu trùng, bản GV và đáp án xen kẽ.
- Kiểm tra ZIP giả/macro/đường dẫn nguy hiểm/phần trùng, XML DTD, nội dung không hỗ trợ, rewind stream khi lỗi; DOCX không phụ thuộc OCR; lỗi trước upload không tạo bản ghi.
- Chấm thử bằng khóa đáp án tổng hợp được khai báo trong unit test: đúng được điểm, sai và bỏ trống không có điểm. **Không tuyên bố đã tự nhập/chấm theo toàn bộ đáp án chính thức của đề HS này.**
- Kiểm tra giao diện bằng dữ liệu chuyển đổi thật, API bị chặn và thay bằng fixture: Student/Mentor tại 1440px và 390px, không tràn ngang hoặc lỗi JavaScript. Student hiển thị 40 câu/160 radio, chọn được D câu 13 và có phần gạch chân.
- Đây là kiểm tra hình thức/giao diện với API giả lập, **không phải integration test** hay bằng chứng upload R2/phát hành/nộp bài thật thành công.

Các script và JSON/ảnh nghiệm thu nằm trong thư mục `artifacts` được ignore. Không lưu đề riêng tư vào unit-test fixtures.

## Giới hạn còn lại

- Hiện hỗ trợ DOCX đề HS trắc nghiệm đánh số `Question n:`/`Câu n:` với lựa chọn rõ ràng. Không phải bộ chuyển đổi Word tổng quát.
- Chưa tự nhập đáp án từ bản GV có lời giải xen kẽ; giáo viên nhập và duyệt đáp án trên editor.
- `.doc`, `.docm`, bảng, ảnh, công thức, textbox, field, ghi chú chân trang, track changes và danh sách nhiều cấp bị chặn để tránh âm thầm mất nội dung. Với đề trực quan, dùng PDF và giữ ảnh gốc.
- Không tái tạo font/bố cục/trang in Word. Chỉ bảo toàn văn bản, nhãn danh sách hỗ trợ và gạch chân trực tiếp bằng `<u>…</u>`; kiểu kế thừa/phức tạp cần đối chiếu bản gốc.
- Phân nhóm đoạn đọc tự động hiện nhận dạng hướng dẫn tiếng Anh dạng đã gặp trong nguồn Hope; tài liệu bố cục khác cần kiểm tra thủ công, không tự duyệt.
- Giới hạn nguồn 50 MiB, tối đa 200 câu/60 nhóm, giới hạn XML/ZIP/text; không dùng Word COM, không thực thi macro, không tải external relationships.
- Những hạn chế workflow chung (thay nguồn, sửa bài đã công bố, withdraw/resubmission và nghiệm thu storage trên lớp thử) vẫn theo `exercise-import-plan.md`.
