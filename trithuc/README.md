# TrueScholar Academic Hub — Kho tri thức hỗ trợ học thuật

MVP tiếng Việt dành cho Trung tâm hỗ trợ học thuật. Sinh viên tìm tài liệu đã duyệt, hỏi đáp theo môn, mở nguồn của từng câu và luyện tập với câu hỏi tự kiểm tra. Giảng viên nhập nội dung, duyệt tài liệu và quản lý phiên bản. Kho mẫu gồm 12 tài liệu sinh viên có thể đọc thuộc 6 học phần, cùng các bản ghi giới hạn quyền hoặc đang chờ duyệt để thử quy trình.

## Chạy trên máy

Dùng Node.js từ 22.13 trở lên. Ứng dụng dùng các thư viện tích hợp của Node. Từ thư mục `trithuc`, chạy lệnh sau.

```sh
node dev.mjs --port 3000
```

Mở [TrueScholar Academic Hub trên máy](http://127.0.0.1:3000/). Dữ liệu phiên làm việc, tài liệu mới, tài liệu đã lưu và hội thoại được ghi vào SQLite tại `.data/workspace.sqlite`. Có thể chỉ định vị trí khác bằng `TRITHUC_DB`.

### Bật Gemini cho Trợ lý học thuật

Lấy khóa Gemini API trong [Google AI Studio](https://aistudio.google.com/apikey). Trong thư mục `trithuc`, thêm dòng sau vào tệp `.env` và thay phần trong dấu ngoặc bằng khóa của bạn.

```dotenv
GEMINI_API_KEY=<khóa Gemini API>
```

Chạy hoặc khởi động lại bằng `node dev.mjs --port 3000`. Máy chủ tự đọc `.env` và Git bỏ qua tệp này. Mô hình mặc định là `gemini-3.5-flash-lite`. Để chọn mô hình Gemini khác có hỗ trợ đầu ra JSON theo lược đồ, đặt thêm `GEMINI_MODEL`. Với Docker, truyền tệp bằng `--env-file`. Với Worker, lưu `GEMINI_API_KEY` dưới dạng secret ở môi trường máy chủ.

Mở **Trợ lý học thuật** và hỏi “Quá khớp và rò rỉ dữ liệu khác nhau thế nào?”. Khi thấy **Gemini tổng hợp từ tài liệu**, bấm số nguồn sau từng ý để mở đúng mục và phiên bản. Nhãn **Trích nguyên văn từ tài liệu** cho biết hệ thống đang dùng đoạn trích sẵn có, chẳng hạn khi chưa cấu hình khóa hoặc dịch vụ Gemini tạm thời gặp lỗi.

## Thử một vòng hoàn chỉnh

1. Mở **Trợ lý học thuật** và hỏi “Học có giám sát khác học không giám sát như thế nào?”. Chọn trích dẫn để mở đúng mục và phiên bản gốc.
2. Mở **Trợ lý học tập**, chọn môn học, đánh dấu một hoặc nhiều tài liệu và chọn số câu mong muốn (5, 10 hoặc 15), rồi bấm **Tạo bộ trắc nghiệm**. Chọn một trong bốn đáp án cho mỗi câu, nộp bài để xem điểm, giải thích và liên kết đến đúng mục tài liệu. Bộ đề chỉ dùng các tài liệu được đánh dấu, kể cả phương án nhiễu và lộ trình ôn tập. Bài kiểm tra lại giữ nguyên phạm vi tài liệu của bài gốc; **Tạo đề toàn môn** dùng mọi tài liệu được phép đọc của môn. Kết quả và lựa chọn tài liệu được lưu theo phiên người dùng; tải lại URL bài để xem tiếp. Khi Gemini khả dụng, hệ thống soạn câu hỏi từ tài liệu của môn; nếu chưa cấu hình hoặc đầu ra không hợp lệ, hệ thống dùng bài nhận diện khái niệm từ đoạn trích (cần ít nhất bốn mục có tiêu đề khác nhau, số câu có thể ít hơn yêu cầu).
3. Trong **Trung tâm tri thức**, tìm “chi phí cơ hội”, lọc theo môn và lưu tài liệu bằng biểu tượng đánh dấu.
4. Chọn tên tài khoản ở thanh bên, chuyển sang **Giảng viên** và mở **Quản lý tài liệu**. Nhập văn bản theo mục hoặc chọn tệp Markdown, gửi duyệt rồi đọc và duyệt bản chờ. Chuyển lại vai trò sinh viên để kiểm tra tài liệu theo quyền môn học. Phiên bản đang chờ duyệt không thay đổi bản hiện hành.
5. Thử hỏi “Làm hộ bài kiểm tra tính điểm này”. Trợ lý chuyển sang hướng dẫn tự học. Khi kho thiếu căn cứ, trợ lý báo chưa đủ tài liệu.

### Giao diện luyện tập

Màn hình tách ba giai đoạn: chọn tài liệu, làm trắc nghiệm, kết quả và ôn tập. Khi làm bài, phần cấu hình được ẩn; có thể mở **Tạo đề mới** và **Quay lại bài hiện tại** mà không mất lựa chọn đang làm. Sau khi nộp, ứng dụng hiển thị kết quả của một lượt làm bài và liên kết tới câu sai đã lưu.

### Giải thích khái niệm khi đọc

Trong **Trợ lý học tập**, chọn môn rồi bấm **Đọc tài liệu** cạnh tài liệu muốn học. Bôi đen một từ hoặc cụm từ trong một mục tài liệu để hiện nút **Giải thích khái niệm**. Bấm nút để mở hộp thoại: Gemini giải thích bằng 2–3 câu ngắn, dựa trên đúng mục và phiên bản đang đọc. Chức năng cũng có trong trình đọc mở từ **Trung tâm tri thức**. Dùng nút đóng hoặc phím Escape để tiếp tục đọc.

Chức năng dùng cùng cấu hình `GEMINI_API_KEY` và `GEMINI_MODEL` với Trợ lý học thuật. Nếu chưa có khóa, dịch vụ lỗi hoặc phản hồi thiếu căn cứ, hộp thoại ghi rõ **Trích nguyên văn từ tài liệu**. API chỉ nhận khái niệm tối đa 200 ký tự có trong mục nguồn, tự lấy ngữ cảnh trên máy chủ và kiểm tra quyền đọc trước khi gửi đến AI.

### Trắc nghiệm một lượt và lưu câu sai

Mỗi bộ câu hỏi chỉ làm một lượt. Chọn đáp án sẽ ghi nhận và khóa lựa chọn trên máy chủ. Gợi ý ban đầu bị khóa; chọn sai sẽ mở gợi ý và tự lưu câu hỏi vào **Ôn tập → Câu trả lời sai**. Bản thu nhỏ của thẻ bay về mục đã lưu, còn thẻ gốc vẫn hiển thị để đọc gợi ý. Câu sai không được lưu trùng trong cùng bộ đề. Thanh tiến trình cập nhật điểm trên 100 và số câu đúng, sai, chưa trả lời ngay sau mỗi đáp án được ghi nhận. Câu cuối tự hoàn tất và lưu kết quả; không có nút nộp bài. Kết quả kèm đường dẫn tới các câu sai đã lưu. Không có vòng thi tiếp theo hay giờ giải lao. Có thể tạo bộ câu hỏi mới từ màn chọn tài liệu.

### Làm lại câu sai trong Ôn tập

Mục **Câu trả lời sai** dùng thẻ câu hỏi, gợi ý và bốn đáp án giống Trợ lý học tập. Bấm **Làm lại các câu sai** để bắt đầu một lượt ôn; mỗi câu chỉ được trả lời một lần trong lượt đó. Không có nút làm lại riêng trên từng thẻ. Câu trả lời sai được khóa và giữ lại cho lần ôn sau; có thể xem gợi ý trong lượt hiện tại. Phần này không có điểm trên 100: bảng thành tích dùng biểu tượng thùng rác và tổng số câu đã loại bỏ. Trả lời sai giữ câu trong danh sách và cho mở gợi ý; trả lời đúng làm thẻ thu nhỏ bay vào thùng rác, loại khỏi danh sách và tăng thành tích một đơn vị. Máy chủ lưu trạng thái hoàn thành, bảo đảm cùng một câu chỉ được cộng một lần kể cả khi gửi lại yêu cầu hoặc mở nhiều tab. Bộ đếm được giữ khi tải lại trang.

### Tài liệu đã lưu và Ôn tập

Trong **Trung tâm tri thức**, nút **Đã lưu** trên thanh bộ lọc bật/tắt phạm vi tài liệu đã đánh dấu. Có thể kết hợp với từ khóa, lĩnh vực, loại tài liệu và môn học. Bỏ lưu một tài liệu khi đang lọc sẽ loại nó khỏi kết quả ngay; trạng thái bộ lọc được giữ trong URL. Thanh bên có mục **Ôn tập** dành riêng cho câu trả lời sai và thành tích thùng rác; liên kết cũ `#saved` chuyển sang `#review`.

## Nhập giáo trình PDF và slide PowerPoint

Giảng viên có thể nhập trực tiếp tệp TXT hoặc Markdown ở màn hình quản lý. Với PDF hoặc PowerPoint, công cụ cục bộ sau chuyển mỗi trang thành một mục Markdown, giữ số trang để đối chiếu trong trích dẫn.

```sh
python3 scripts/import-material.py bai-giang.pptx -o bai-giang.md
python3 scripts/import-material.py giao-trinh.pdf --pages 1-15 -o chuong-1.md
python3 scripts/import-material.py ban-quet.pdf --ocr -o ban-quet.md
```

PowerPoint dùng thư viện chuẩn Python. PDF văn bản cần Poppler (pdftotext) hoặc pypdf. Tùy chọn OCR dùng pdftoppm và Tesseract với hai ngôn ngữ vie và eng cho trang thiếu lớp văn bản. Khi đã nhập Markdown, giảng viên có thể sửa nội dung nhận dạng trước khi duyệt. Mỗi lần nhập hỗ trợ tối đa 48 mục và 250 KB Markdown. Dùng tùy chọn `--pages` để chia tài liệu dài. Việc trích xuất văn bản PDF và thứ tự slide đã được kiểm thử. OCR cần được kiểm tra trên bộ bản quét của Trung tâm.

## Kiến trúc và vận hành

- Giao diện dùng HTML, CSS và JavaScript ES modules. API dùng Web Fetch API để chạy cả trên Node.js và Cloudflare Worker. Cơ sở dữ liệu là SQLite cục bộ hoặc D1 khi triển khai trên Sites.
- Bộ truy xuất lọc tài liệu theo trạng thái duyệt, quyền đọc và môn đã chọn trước khi xếp hạng. Điểm kết hợp BM25, nhóm từ đồng nghĩa Việt–Anh, tiêu đề và độ phủ từ khóa. Với câu hỏi gồm nhiều chủ đề, bộ truy xuất tìm thêm các mục phù hợp với từng chủ đề.
- Trợ lý học tập tạo bộ trắc nghiệm theo môn từ tài liệu đã duyệt và có quyền đọc. Đáp án được giữ trên máy chủ đến khi nộp bài; kết quả gồm điểm, đáp án, giải thích và nguồn có phiên bản. Câu hỏi Gemini phải có bốn lựa chọn khác nhau, chỉ số đáp án hợp lệ và trích đoạn khớp nguồn; nếu thất bại, dùng dạng nhận diện khái niệm từ đoạn trích. Bộ định tuyến trong màn hình hỏi đáp vẫn hỗ trợ hướng dẫn học và tìm nguồn.
- Bộ nhớ đệm phản hồi giới hạn 128 mục cho mỗi tiến trình. Khóa tính đến người dùng thử, quyền đọc, học phần, phiên bản kho, câu hỏi và ngữ cảnh liên quan. Việc duyệt bản mới tạo khóa khác.
- Khi đã cấu hình khóa, Trợ lý học thuật gửi câu hỏi và tối đa năm đoạn nguồn đến Gemini API. Với câu hỏi tiếp nối như “Cho ví dụ”, trợ lý gửi thêm câu hỏi trước đã dùng để xác định chủ đề. Gemini diễn giải bằng tiếng Việt, tổng hợp từ các nguồn liên quan và gửi kèm bằng chứng cho từng ý. Máy chủ kiểm tra mỗi trích đoạn có xuất hiện nguyên văn trong nguồn tương ứng rồi tự gắn số tham chiếu, tài liệu, mục và phiên bản. Nếu thiếu căn cứ, trợ lý báo chưa đủ nguồn. Nếu dịch vụ lỗi hoặc trích dẫn sai định dạng hay sai nguyên văn, trợ lý dùng kết quả tra cứu cục bộ và thử lại mô hình ở lần hỏi tiếp theo.
- Trên máy, mỗi phiên trình duyệt có vùng demo riêng và có thể đổi vai trò. Bản Sites riêng tư dùng định danh từ nền tảng cho vùng demo. Thiết lập `TEACHER_PASSWORD` trên máy chủ để bật kho chung và yêu cầu mật khẩu khi chuyển sang giảng viên. Tài khoản mẫu và danh sách học phần được cấu hình sẵn. Để dùng trong cơ sở đào tạo thực, cần nối định danh và phân công học phần của trường.
- Mẫu này sử dụng kho văn bản tự biên soạn và chỉ mục trong bộ nhớ. Độ trễ với toàn bộ kho của trường, chất lượng OCR và độ chính xác trên câu hỏi thực tế cần đo với chính dữ liệu đó.

## Kiểm chứng

```sh
node tests/eval.mjs
node --test tests/api.test.mjs
node build.mjs
```

Giảng viên cũng có thể mở **Quản lý tài liệu → Kiểm tra chất lượng** để chạy phép đo trên phần kho hiện hành mà sinh viên được phép đọc.

Bộ đánh giá có 30 câu hỏi tiếng Việt gắn nhãn mục nguồn và các ý bắt buộc. Một câu đạt khi trả lời đúng mục, đủ các ý theo nhãn, trích đúng văn bản và từng phát biểu đều có căn cứ. Ngưỡng đạt là 80%. Các kiểm tra riêng bao phủ phân quyền, liêm chính, câu hỏi ngoài kho, gợi ý ôn tập, tìm kiếm và tài liệu nhập mới. Các ca tích hợp chạy trên cơ sở dữ liệu tạm. Điểm công bố là phép đo nội bộ cho chế độ trích xuất.

## Triển khai bằng Docker

```sh
docker build -t tri-thuc .
docker run --rm -p 3000:3000 -v tri-thuc-data:/app/.data tri-thuc
```

Có thể truyền các cấu hình máy chủ qua biến môi trường khi khởi chạy. Đối với Sites, bản build nằm tại `dist/server/index.js`, binding cơ sở dữ liệu là `DB` và migration nằm trong `drizzle/`.

## Minh họa

Bộ minh họa được tạo bằng ImageGen tích hợp. Phần tìm kiếm dùng [sách mở và địa cầu](public/assets/library-engraving.jpg) theo phong cách khắc đồng học thuật trên giấy ngà. Ba bìa chủ đề dùng [não bộ trên nền lam](public/assets/ai.jpg), [hình xuyến lưới trên nền lục](public/assets/math.jpg) và [mặt tiền ngân hàng cổ điển trên nền đất nung](public/assets/economics.jpg).
