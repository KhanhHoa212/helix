# Biên bản nghiệm thu chuyển đổi Grade 4 — Unit 2

Ngày kiểm tra: 2026-09-29. **Kết luận: CHƯA ĐẠT yêu cầu tự chuyển PDF thành bài tập trực tuyến đầy đủ. Không phê duyệt đưa bộ đề này vào lớp thật.**

## Cập nhật sau sửa lỗi — đợt 1

- Đã truyền tọa độ khối chữ OCR từ manifest vào bộ tách câu; dữ liệu cũ không có tọa độ vẫn đọc được nhưng phải import lại để dùng khả năng mới.
- Thêm bộ đọc bố cục cho bảng có hướng dẫn “odd one out” và nhãn A–H. Ghép dòng theo cột, không theo thứ tự chữ phẳng; giữ vùng ảnh nguồn của mỗi hàng. Đây là adapter giới hạn cho dạng này, không phải nhận dạng bố cục tổng quát.
- Chạy lại bộ tách trên manifest thật: từ **0 lên 6 câu**, đều thuộc Ex8 trang 6; đủ 24 lựa chọn. “have breakfast” đã ghép đúng về lựa chọn A của hàng 4. Chính tả “nine fourty” có trong nguồn được giữ, không tự sửa.
- Không tự thêm đáp án hoặc duyệt: cả 6 câu vẫn `Reviewed=false`, khóa rỗng. Các trang không có câu có cấu trúc hiển thị cảnh báo chuyển đổi chưa đầy đủ; trang có câu cũng cảnh báo chỉ là gợi ý một phần.
- Thử chấm trực tiếp trên 6 câu đã tách, dùng **khóa thử do người kiểm tra cung cấp**, không phải đáp án giáo viên đã duyệt: đúng hết **6/6**, sai hết **0/6**, bỏ trống **0/6**, bỏ một câu **5/6**. Không tạo bài nộp trong DB và chưa kiểm tra thao tác làm bài trực tiếp qua API trên lớp thật.
- Unit test thêm cho xuống dòng trong ô, không trộn hàng, nhãn thiếu/trùng, ranh giới bài, không suy đoán từ hình, khóa do người duyệt cung cấp và chấm đề hỗn hợp. Đề hỗn hợp trắc nghiệm/đúng-sai/điền/tự luận: đúng phần khách quan được **6/10**, 4 điểm tự luận vẫn chờ chấm tay; sai/bỏ trống phần khách quan được 0. Toàn bộ backend: **519 passed, 0 failed**.
- **Chưa đạt toàn bộ PDF:** Ex1–7, Ex9–28 vẫn cần bổ sung chuyển đổi/biên tập; Ex8 cũng cần giáo viên duyệt. Adapter bố cục hiện là fallback khi parser đánh số không tìm thấy câu; tài liệu pha trộn dạng cần xử lý tiếp. Bảng nghiệm thu ban đầu bên dưới được giữ làm mốc trước sửa, không phải kết quả mới nhất của Ex8.

## Phạm vi và bằng chứng

- File: `E:/ĐỒ ÁN/hope_upload_review/grade4_unit2.pdf`, 18,254,298 bytes, 20 trang, Exercise 1–28.
- SHA-256: `f3dc2af8c592dac85f3c04ab9388132cf00ec56d75499e61ffbbd42bfc7cd3cf`.
- Đã xem trực quan từng ảnh trang 1–20 và đối chiếu với chữ trong `grade4_unit2_local_ocr_v2/manifest.json`.
- Render lại PDF gốc bằng PDFium ở scale 2.5; so từng pixel với 20 ảnh đã lưu: **20/20 khớp**, số/thứ tự trang và hash nguồn khớp. Kết quả này chỉ chứng minh ảnh nguồn được giữ nguyên theo phép render, không chứng minh OCR đúng.
- Gọi trực tiếp `ExerciseDraftParser.Suggest` trong code hiện tại với toàn bộ manifest: **0 câu hỏi gợi ý**. Gọi riêng từng trang: cả 20 trang đều 0 câu. Không kết nối DB/API/storage trong phép kiểm tra này.
- `ExerciseRules.PublicationErrors` từ chối draft rỗng: thiếu câu hỏi, xác nhận trang, mô tả phạm vi và tổng điểm. Tuy nhiên checkbox xác nhận không thể tự chứng minh người duyệt đã giữ đủ nội dung.
- Chạy lại toàn bộ backend unit test: **509 passed, 0 failed**. Không chạy integration test. Unit test hiện tại chưa đủ để coi yêu cầu chuyển đổi thực tế đạt.
- Mẫu giao diện đồng hồ ở lượt trước là **một câu được biên tập thủ công**, không phải đầu ra tự động của 20 trang. Chưa tồn tại bộ bài làm web hoàn chỉnh để đối chiếu từng câu; không thể ghi nhận “mọi câu trên web đều đúng”.

## Đối chiếu từng trang

Các hàng dưới đây là kiểm tra ảnh nguồn ↔ OCR và khả năng biểu diễn, KHÔNG phải các trang đã nghiệm thu đạt trên web.

| Trang | Bài / nội dung nguồn | Sai lệch hoặc yêu cầu còn thiếu | Xử lý cần có trước khi duyệt |
|---|---|---|---|
| 1 | Ex1: 8 hình, ngân hàng 8 cụm từ | OCR giữ cụm từ nhưng thiếu số trên đồng hồ; chưa có 8 câu có cấu trúc | Giữ đủ 8 vùng hình, thứ tự và word bank; đối chiếu khóa từng câu |
| 2 | Ex2: nối 6 nhãn với 12 hình ở hai phía | Số đồng hồ thiếu/sai; chữ OCR không thể hiện quan hệ nối nhiều hình cùng nhãn | Biểu diễn đủ 12 lựa chọn/quan hệ, giữ hình; không ép thành một câu single-choice |
| 3 | Ex3: 12 ô tick/cross, bố trí 4 hàng × 3 | Chỉ số 1–4 là hàng, không phải chỉ 4 câu; nhiều số đồng hồ mất | 12 quyết định đúng/sai, mỗi quyết định gắn đúng hình và nhãn |
| 4 | Ex4: tìm 6 cụm trong bảng chữ; Ex5: 6 lựa chọn theo hình | OCR phá ma trận chữ; Ex5 bị nối chữ giữa cột. Hình đồng hồ đầu Ex5 chỉ khoảng 5:00 nhưng lựa chọn ghi 4:00 | Giữ bảng chữ và từng hình; cần UI tìm từ hoặc xác nhận phương án thay thế. Giáo viên xác minh mâu thuẫn đề gốc |
| 5 | Ex6: 5 câu nghe, mỗi câu 2 hình để chọn rồi viết | Thiếu chữ số/kim đồng hồ; PDF không đủ xác định đáp án nghe | Cần audio đúng bài + khóa; giữ cả hai hình/lựa chọn và phần viết |
| 6 | Ex7: 6 câu Yes/No; Ex8: 6 hàng tìm từ khác loại | OCR bỏ nhãn “go to bed” ở Ex7; Ex8 tách “have breakfast” khiến “breakfast” rơi sau lựa chọn D | Dùng tọa độ ô/cột để ghép chữ; giữ 6 + 6 câu; không sửa chính tả đề gốc âm thầm |
| 7 | Ex9: 10 câu xếp chữ, hai cột đánh số 1–5 và 6–10 | OCR đọc chữ rải rác/ngôi sao xen hai cột, không giữ bộ chữ theo câu | Giữ vùng hình + chữ của từng câu, thứ tự 1–10; tự động suy đoán từ chưa được chấp nhận |
| 8 | Ex10: 12 mục, trong đó 1 mẫu đã trả lời | OCR mất nhiều số và toàn bộ quan hệ hình–ô điền | Phân biệt mẫu với 11 câu học sinh làm; giữ từng hình |
| 9 | Ex11: 6 mục a–f, hình + 2 lựa chọn + phần điền | Không nhận cấu trúc a–f; dòng trống bị mất. Một số lựa chọn nguyên bản không hòa hợp chủ ngữ He/She | Giữ hình, lựa chọn và ô điền; để giáo viên quyết định sửa ngôn ngữ, không tự sửa nội dung gốc |
| 10 | Ex12: nghe đánh số 9 hình; Ex13: đọc 6 đồng hồ | OCR đọc 05:45 thành “5h:50”; mất số đồng hồ Ex13, thứ tự câu 4/5 đảo trong text | Audio/khóa cho Ex12; đủ 9 hình và 6 câu Ex13 theo bố cục nguồn |
| 11 | Ex14: nối 5 câu–5 hình; Ex15: đoạn nghe 5 ô trống + word bank | Text OCR không giữ liên kết hình/câu, mất ô trống, thứ tự word bank khác bố cục | Giữ hình; giữ chính xác 5 vị trí trống và ngữ liệu; audio/khóa nghe. Câu “She go…” đã có trong nguồn |
| 12 | Ex16: 8 câu trắc nghiệm, 3 lựa chọn/câu | Các lựa chọn không mang A/B/C nên parser bỏ hết; “go” bị đọc “06”, “go out” thành “goo ot”; mất gạch trống | Khôi phục câu/lựa chọn từ bố cục và đối chiếu ảnh; không đoán đáp án cho câu có thể nhiều cách hiểu |
| 13 | Ex17: 6 cụm thiếu chữ; Ex18: đoạn đọc + câu 1–2 | 04:15 bị đọc “51 :h0”; mất nhiều vị trí chữ khuyết. Nhãn a/b trang trí không được OCR giữ | Giữ ảnh/ô thiếu chữ; ngữ liệu Ex18 phải đi theo cả 5 câu ở trang 13–14 |
| 14 | Ex18 tiếp câu 3–5; Ex19: 5 câu nghe T/F | Có nguy cơ câu 3–5 mất đoạn đọc từ trang trước; không thể biết khóa Ex19 từ PDF | Nhóm xuyên trang; audio và đáp án Ex19; không coi câu đánh số lại là cùng nhóm |
| 15 | Ex20: 8 câu xếp từ | OCR đổi đại từ I thành 1. Nguồn câu 2 có “six forty-five / o’clock”; câu 8 có “at / the / evening” | Sửa nhận dạng I; đánh dấu lỗi/điểm nghi vấn nguyên bản cho giáo viên, không tự chọn đáp án duy nhất |
| 16 | Ex21: 8 dòng chọn từ, dòng 1 và 4 có hai chỗ chọn; Ex22: 9 hình | OCR I → 1; mất số đồng hồ. Tiêu đề Ex22 ghi “school supplies” nhưng hình là giờ/sinh hoạt | Không làm mất lựa chọn thứ hai trên cùng dòng; giáo viên xác nhận tiêu đề và khóa Ex22 |
| 17 | Ex23: nối 6 câu với a–f; Ex24: nghe tick/cross 6 hình | OCR trộn hai cột, câu bị ngắt giữa các đáp án; 04:30 bị đọc “0E:h0” | Giữ hai tập và đúng quan hệ nối; audio/khóa + 6 hình cho Ex24 |
| 18 | Ex25: viết thói quen cá nhân; Ex26: 1 mẫu + 3 mục hỏi/đáp | Mất cấu trúc ô trống; mẫu không phải câu chấm điểm; mỗi mục Ex26 có hai dòng | Ex25 chấm thủ công; giữ mẫu và cả phần hỏi/đáp, không tự chốt khóa cho thông tin cá nhân |
| 19 | Ex27: nói rồi viết, 1 mẫu + 6 mục còn lại | OCR mất giờ, thiếu số thứ tự/mối liên hệ hình–hai dòng; tính năng nói chưa được thể hiện | Giữ 6 vùng hình, yêu cầu hỏi/đáp; giáo viên xác định nghiệm thu phần nói, không tuyên bố hỗ trợ khi chỉ có ô viết |
| 20 | Ex28: viết câu hỏi, 1 mẫu + 9 mục | Chữ đọc tương đối tốt nhưng parser vẫn không tạo câu; mẫu có đáp án cần phân biệt với bài chấm | Giữ mẫu, 9 mục còn lại, hướng dẫn; khóa/biến thể do giáo viên xác nhận |

## Lỗi theo mức độ

1. **Chặn nghiệm thu — không có đầu ra bài tập:** bộ tách chỉ hỗ trợ câu đánh số và lựa chọn A–H có dấu chấm/ngoặc. Bộ scan này chứa nhiều kiểu khác, nên việc giữ đủ trang không đồng nghĩa đã chuyển thành đề.
2. **Chặn nghiệm thu — ngữ liệu bị mất/sai:** giờ trên đồng hồ, vị trí ô trống, bảng chữ, quan hệ nối, câu nhiều phần, nhóm đọc xuyên trang. Plain text không đủ; cần dữ liệu bố cục và giữ ảnh nguồn.
3. **Chặn nghiệm thu bài nghe:** Ex6, Ex12, Ex15, Ex19, Ex24 cần audio đúng bộ. Không có WAV/khóa giáo viên trong bộ file local đã kiểm tra. Không suy ra đáp án nghe từ hình.
4. **Chặn ký duyệt đáp án:** PDF này không có phần đáp án giáo viên đầy đủ; có câu mẫu, không được coi là khóa toàn bộ tài liệu. Một số câu nguồn có lỗi/mơ hồ, phải được giáo viên xác nhận trước khi chấm tự động.
5. **Rủi ro cổng duyệt:** ReviewedPages/Reviewed và CoverageNotes chỉ là xác nhận của người dùng. Không có đối chiếu số lượng theo từng exercise/tiểu mục, nên vẫn có thể duyệt một đề thiếu nếu người dùng đánh dấu sai. Cần biên bản coverage có cấu trúc trước khi hứa bảo đảm đầy đủ tự động.

## Điều kiện để kiểm tra lại và ký đạt

- Có danh mục theo exercise/tiểu mục: số lượng kỳ vọng, câu được chuyển, mẫu, phần loại trừ được giáo viên đồng ý, hình và âm thanh cần thiết. Không đồng nhất 28 exercise với 28 câu.
- Bộ chuyển phải tạo bản nháp có cấu trúc cho các dạng nằm trong phạm vi đã chốt; phần chưa hỗ trợ phải hiện rõ, không im lặng trả 0 câu như chuyển đổi xong.
- Giữ thứ tự, hình, ô điền, nhóm ngữ liệu xuyên trang và câu nhiều phần. Với nội dung không thể chuyển chính xác, dùng hình nguồn kèm form phù hợp và ghi nhận biên tập thủ công.
- Có audio/khóa chính thức; giáo viên giải quyết mâu thuẫn nguồn. Mọi biến thể đáp án, sửa ngữ pháp hay đổi loại bài phải có quyết định rõ ràng.
- Sinh đầu ra web hoàn chỉnh rồi đối chiếu từng câu tại desktop/mobile; kiểm tra riêng không lộ đáp án nguồn.
- Unit test bằng fixture tổng hợp cho các lỗi vừa phát hiện; không đưa PDF thực vào unit test và không biến giả lập giao diện thành bằng chứng upload thật.

Không sửa nội dung PDF, không publish bài, không tạo submission hay thay đổi dữ liệu nhóm trong lượt nghiệm thu này.
