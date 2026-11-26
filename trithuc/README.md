# Tri Thức — Kho tri thức hỗ trợ học thuật

MVP tiếng Việt dành cho Trung tâm hỗ trợ học thuật. Sinh viên tìm tài liệu đã duyệt, hỏi đáp theo môn, mở nguồn của từng câu và luyện tập với câu hỏi tự kiểm tra. Giảng viên nhập nội dung, duyệt tài liệu và quản lý phiên bản. Kho mẫu gồm 12 tài liệu sinh viên có thể đọc thuộc 6 học phần, cùng các bản ghi giới hạn quyền hoặc đang chờ duyệt để thử quy trình.

## Chạy trên máy

Dùng Node.js từ 22.13 trở lên. Ứng dụng dùng các thư viện tích hợp của Node. Từ thư mục `trithuc`, chạy lệnh sau.

```sh
node dev.mjs --port 3000
```

Mở [Tri Thức trên máy](http://127.0.0.1:3000/). Dữ liệu phiên làm việc, tài liệu mới, tài liệu đã lưu và hội thoại được ghi vào SQLite tại `.data/workspace.sqlite`. Có thể chỉ định vị trí khác bằng `TRITHUC_DB`.

## Thử một vòng hoàn chỉnh

1. Mở **Trợ lý học thuật** và hỏi “Học có giám sát khác học không giám sát như thế nào?”. Chọn trích dẫn để mở đúng mục và phiên bản gốc.
2. Mở **Trợ lý học tập** và hỏi “Gợi ý lộ trình ôn tập đại số tuyến tính”. Mỗi bước dẫn tới phần đọc và nhiệm vụ tự kiểm tra. Có thể bật chế độ tự chọn trợ lý để chuyển câu hỏi về học tập, học thuật hoặc tìm tài liệu tới luồng phù hợp.
3. Trong **Trung tâm tri thức**, tìm “chi phí cơ hội”, lọc theo môn và lưu tài liệu bằng biểu tượng đánh dấu.
4. Chọn tên tài khoản ở thanh bên, chuyển sang **Giảng viên** và mở **Quản lý tài liệu**. Nhập văn bản theo mục hoặc chọn tệp Markdown, gửi duyệt rồi đọc và duyệt bản chờ. Chuyển lại vai trò sinh viên để kiểm tra tài liệu theo quyền môn học. Phiên bản đang chờ duyệt không thay đổi bản hiện hành.
5. Thử hỏi “Làm hộ bài kiểm tra tính điểm này”. Trợ lý chuyển sang hướng dẫn tự học. Khi kho thiếu căn cứ, trợ lý báo chưa đủ tài liệu.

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
- Bộ truy xuất giới hạn tài liệu theo quyền và trạng thái duyệt trước khi xếp hạng. Điểm kết hợp BM25, nhóm khái niệm đồng nghĩa Việt–Anh, tiêu đề và độ phủ từ khóa. Trợ lý trích văn bản đã duyệt và gắn mã tài liệu, mục, phiên bản tới từng phát biểu.
- Trợ lý học tập dùng mục tiêu và bài tự kiểm tra do tác giả biên soạn trong tài liệu. Bộ định tuyến chọn giữa hỏi đáp, hướng dẫn học và tìm nguồn.
- Bộ nhớ đệm phản hồi giới hạn 128 mục cho mỗi tiến trình. Khóa tính đến người dùng thử, quyền đọc, học phần, phiên bản kho, câu hỏi và ngữ cảnh liên quan. Việc duyệt bản mới tạo khóa khác.
- Chế độ mặc định dùng trích xuất xác định. Để bật bước lựa chọn câu bằng mô hình, cấu hình hai biến môi trường phía máy chủ `MODEL_API_KEY` và `MODEL_NAME` cho OpenAI Chat Completions. Khi bật, câu hỏi học thuật và những câu nguồn ứng viên được gửi đến API. Máy chủ chỉ chấp nhận chỉ số câu hợp lệ, lấy lại nguyên văn từ kho và giữ trích dẫn. Khi dịch vụ lỗi hoặc quá thời hạn, máy chủ trả kết quả trích xuất. Mô hình là tùy chọn và không cần khóa API để dùng thử.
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
