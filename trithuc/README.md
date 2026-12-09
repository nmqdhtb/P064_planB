# Tri Thức — Kho tri thức hỗ trợ học thuật

Bản mẫu tiếng Việt dành cho Trung tâm hỗ trợ học thuật, dùng để thử giao diện và luồng thao tác. Sinh viên tìm tài liệu đã duyệt, hỏi đáp theo môn, mở nguồn của từng câu và luyện tập với câu hỏi tự kiểm tra. Giảng viên nhập nội dung, duyệt tài liệu và quản lý phiên bản. Kho mẫu gồm 12 tài liệu sinh viên có thể đọc thuộc 6 học phần, cùng các bản ghi giới hạn quyền hoặc đang chờ duyệt để thử quy trình.

## Chạy trên máy

Dùng Node.js từ 22.13 trở lên. Ứng dụng dùng các thư viện tích hợp của Node. Từ thư mục `trithuc`, chạy lệnh sau.

```sh
node dev.mjs --port 3000
```

Mở [Tri Thức trên máy](http://127.0.0.1:3000/). Dữ liệu phiên làm việc, tài liệu mới, tài liệu đã lưu và hội thoại được ghi vào SQLite tại `.data/workspace.sqlite`. Có thể chỉ định vị trí khác bằng `TRITHUC_DB`.

Trang giới thiệu TrueScholar nằm tại `/`; chọn **Bắt đầu học** hoặc mở [`/app`](http://127.0.0.1:3000/app) để vào không gian học tập. Các liên kết học tập cũ tại `/#academic`, `/#learning`… được chuyển tiếp sang `/app` và giữ nguyên phần định tuyến phía sau.

### Chế độ bản mẫu

Ứng dụng chạy ở chế độ bản mẫu, không cần khóa API và không gọi dịch vụ AI. Hỏi đáp, giải thích khái niệm, trắc nghiệm và lộ trình ôn dùng nội dung minh họa từ kho tài liệu đã chọn. Bạn có thể thử toàn bộ luồng học, lưu và đọc lại kết quả ngay trên máy.

Mở **Trợ lý học thuật** và hỏi “Quá khớp và rò rỉ dữ liệu khác nhau thế nào?”. Bấm số nguồn sau từng ý để mở đúng mục và phiên bản của tài liệu. Nội dung mẫu giúp kiểm tra cách hiển thị và điều hướng nguồn; đây chưa phải bản tích hợp AI thực tế.

## Thử một vòng hoàn chỉnh

1. Mở **Trợ lý học thuật** và hỏi “Học có giám sát khác học không giám sát như thế nào?”. Chọn trích dẫn để mở đúng mục và phiên bản gốc.
2. Mở **Luyện tập → Tạo trắc nghiệm**, chọn môn học, đánh dấu một hoặc nhiều tài liệu và chọn số câu mong muốn (5, 10 hoặc 15), rồi bấm **Tạo bộ trắc nghiệm**. Chọn một trong bốn đáp án cho mỗi câu để ghi nhận ngay; câu cuối tự hoàn tất bài và hiển thị kết quả. Bộ đề chỉ dùng các tài liệu được đánh dấu, kể cả phương án nhiễu. Kết quả và lựa chọn tài liệu được lưu theo phiên người dùng; tải lại URL bài để xem tiếp. Bộ câu hỏi minh họa dùng dạng nhận diện khái niệm từ đoạn trích, cần ít nhất bốn mục có tiêu đề khác nhau; số câu có thể ít hơn yêu cầu.
3. Trong **Trung tâm tri thức**, tìm “chi phí cơ hội”, lọc theo môn và lưu tài liệu bằng biểu tượng đánh dấu.
4. Chọn tên tài khoản ở thanh bên, chuyển sang **Giảng viên** và mở **Quản lý tài liệu**. Nhập văn bản theo mục hoặc chọn tệp Markdown, gửi duyệt rồi đọc và duyệt bản chờ. Chuyển lại vai trò sinh viên để kiểm tra tài liệu theo quyền môn học. Phiên bản đang chờ duyệt không thay đổi bản hiện hành.
5. Thử hỏi “Làm hộ bài kiểm tra tính điểm này”. Trợ lý chuyển sang hướng dẫn tự học. Khi kho thiếu căn cứ, trợ lý báo chưa đủ tài liệu.

### Giao diện luyện tập

Trong **Luyện tập**, mục **Tạo trắc nghiệm** tách ba giai đoạn: chọn tài liệu, làm trắc nghiệm và xem kết quả. Mục **Câu trả lời sai** dành cho các câu cần luyện lại. Khi làm bài, phần cấu hình được ẩn; có thể mở **Tạo đề mới** và **Quay lại bài hiện tại** mà không mất lựa chọn đang làm. Khi trả lời câu cuối, ứng dụng hiển thị kết quả của một lượt làm bài và liên kết tới câu sai đã lưu.

### Lộ trình ôn theo ngày

Trong **Lộ trình ôn tập**, chọn môn và đánh dấu từ 1 đến 24 tài liệu muốn ôn. Chọn **1 ngày**, **3 ngày**, **7 ngày**, **14 ngày** hoặc **Số khác** để nhập từ 1 đến 90 ngày, rồi bấm **Tạo lộ trình ôn**. Hệ thống lấy các trọng tâm từ đúng tài liệu đã chọn, phân bổ thành đủ số ngày và thêm hoạt động tự luyện để minh họa lộ trình. Khi số ngày nhiều hơn số trọng tâm, các ngày còn lại dành cho tự nhớ, vận dụng và củng cố.

Bộ tài liệu mới được lưu riêng trong **Tài liệu ôn** bên dưới. Mở từng ngày để đọc kiến thức và bài tự luyện, hoặc mở liên kết nguồn để đối chiếu đúng mục và phiên bản. Bộ tài liệu được giữ khi tải lại trang và chỉ hiển thị trong phiên người dùng đã tạo. Nếu quyền đọc nguồn bị thu hồi, bộ tài liệu tương ứng sẽ không còn được mở hoặc liệt kê.

Chọn **Ngày 1**, **Ngày 2**… để mở trang riêng của ngày đó trong cùng cửa sổ. Mỗi trang chỉ hiển thị kiến thức và bài tự luyện của ngày đang chọn; có thể dùng **Ngày trước**, **Ngày tiếp theo** hoặc nút quay lại/tiến của trình duyệt. Đường dẫn chứa số ngày nên tải lại trang hoặc quay về từ tài liệu nguồn vẫn mở đúng ngày. Bấm **Tất cả tài liệu ôn** để trở lại danh sách và phần tạo lộ trình.

Mỗi bài ôn gồm **Mục tiêu hôm nay**, **Kiến thức trọng tâm**, **Ví dụ minh họa**, **Tự kiểm tra** và **Chốt kiến thức**. Phần tự kiểm tra có 3–5 câu hỏi; gợi ý và đáp án được thu gọn để bạn tự trả lời trước khi mở. Nhãn ngày cho biết hoạt động chính: học kiến thức, tự nhớ lại, vận dụng hoặc củng cố. Nội dung mô phỏng cách trợ lý AI biên soạn bài ôn từ tài liệu đã chọn, vẫn chạy ở chế độ bản mẫu.

Cuối mỗi ngày, bấm **Đánh dấu đã học xong** để lưu tiến độ. Nút chuyển thành **Đã học xong**; bấm lại để bỏ đánh dấu khi muốn học lại. Ngày hoàn thành có nền xanh và dấu ✓ trên thanh ngày; ngày đang xem có thêm khung xanh. Tiến độ được giữ khi đổi ngày hoặc tải lại trang. Khi đã hoàn thành tất cả ngày trong lộ trình, nút đỏ **Xóa lộ trình** xuất hiện. Bấm nút để xóa riêng lộ trình đó và trở về danh sách; tài liệu nguồn vẫn được giữ nguyên.

Trong tài liệu ôn đã lưu, mở một ngày rồi bôi đen thuật ngữ trong phần kiến thức trọng tâm và chọn **Giải thích khái niệm**. Hộp thoại dùng nội dung của đúng trọng tâm đang đọc để minh họa cách giải thích thuật ngữ. Đóng hộp thoại hoặc nhấn Escape để tiếp tục ôn.

Tài liệu mới có nhãn **Bản mẫu** và ghi rõ **Nội dung minh họa theo tài liệu bạn chọn.** Mỗi trọng tâm giữ liên kết đến nguồn gốc và đoạn trích để đối chiếu. Tài liệu cũ được trích xuất vẫn giữ nhãn **Trích xuất từ tài liệu**. Lộ trình mẫu dùng tối đa 48 mục nguồn, phân bổ đều giữa các tài liệu đã chọn.

### Giải thích khái niệm khi đọc

Trong **Lộ trình ôn tập**, chọn môn rồi mở tài liệu muốn học. Bôi đen một từ hoặc cụm từ trong một mục tài liệu để hiện nút **Giải thích khái niệm**. Bấm nút để mở hộp thoại minh họa bằng đoạn trích từ đúng mục và phiên bản đang đọc. Chức năng cũng có trong trình đọc mở từ **Trung tâm tri thức** hoặc **Luyện tập → Tạo trắc nghiệm**. Dùng nút đóng hoặc phím Escape để tiếp tục đọc.

Chức năng hoạt động bằng nội dung sẵn có trong tài liệu. API chỉ nhận khái niệm tối đa 200 ký tự có trong mục nguồn, tự lấy ngữ cảnh trên máy chủ và kiểm tra quyền đọc trước khi trả về đoạn trích minh họa.

### Trắc nghiệm một lượt và lưu câu sai

Mỗi bộ câu hỏi chỉ làm một lượt. Chọn đáp án sẽ ghi nhận và khóa lựa chọn trên máy chủ. Gợi ý ban đầu bị khóa; chọn sai sẽ mở gợi ý và tự lưu câu hỏi vào **Luyện tập → Câu trả lời sai**. Bản thu nhỏ của thẻ bay về mục đã lưu, còn thẻ gốc vẫn hiển thị để đọc gợi ý. Câu sai không được lưu trùng trong cùng bộ đề. Thanh tiến trình cập nhật điểm trên 100 và số câu đúng, sai, chưa trả lời ngay sau mỗi đáp án được ghi nhận. Câu cuối tự hoàn tất và lưu kết quả; không có nút nộp bài. Kết quả kèm đường dẫn tới các câu sai đã lưu. Không có vòng thi tiếp theo hay giờ giải lao. Có thể tạo bộ câu hỏi mới từ màn chọn tài liệu trong **Luyện tập → Tạo trắc nghiệm**.

### Làm lại câu sai trong Luyện tập

Mục **Câu trả lời sai** dùng thẻ câu hỏi, gợi ý và bốn đáp án giống bài trắc nghiệm trong Luyện tập. Bấm **Làm lại các câu sai** để bắt đầu một lượt ôn; mỗi câu chỉ được trả lời một lần trong lượt đó. Không có nút làm lại riêng trên từng thẻ. Câu trả lời sai được khóa và giữ lại cho lần ôn sau; có thể xem gợi ý trong lượt hiện tại. Phần này không có điểm trên 100: bảng thành tích dùng biểu tượng thùng rác và tổng số câu đã loại bỏ. Trả lời sai giữ câu trong danh sách và cho mở gợi ý; trả lời đúng làm thẻ thu nhỏ bay vào thùng rác, loại khỏi danh sách và tăng thành tích một đơn vị. Máy chủ lưu trạng thái hoàn thành, bảo đảm cùng một câu chỉ được cộng một lần kể cả khi gửi lại yêu cầu hoặc mở nhiều tab. Bộ đếm được giữ khi tải lại trang.

### Tài liệu đã lưu và Luyện tập

Trong **Trung tâm tri thức**, nút **Đã lưu** trên thanh bộ lọc bật/tắt phạm vi tài liệu đã đánh dấu. Có thể kết hợp với từ khóa, lĩnh vực, loại tài liệu và môn học. Bỏ lưu một tài liệu khi đang lọc sẽ loại nó khỏi kết quả ngay; trạng thái bộ lọc được giữ trong URL. Thanh bên có mục **Luyện tập** gồm **Tạo trắc nghiệm** và **Câu trả lời sai**, kèm thành tích thùng rác. Liên kết cũ `#saved` chuyển sang `#review?tab=wrong`; URL bài trắc nghiệm cũ trong `#learning` chuyển sang `#review`. **Lộ trình ôn tập** dành cho lên lộ trình ôn theo ngày, lưu tài liệu ôn, đọc tài liệu và giải thích khái niệm.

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
- Luyện tập tạo bộ trắc nghiệm theo môn từ tài liệu đã duyệt và có quyền đọc. Đáp án được giữ trên máy chủ đến khi trả lời từng câu; kết quả gồm điểm, đáp án, giải thích và nguồn có phiên bản. Câu hỏi minh họa dùng bốn lựa chọn khác nhau và đáp án gắn với đoạn trích nguồn. Bộ định tuyến trong màn hình hỏi đáp vẫn hỗ trợ hướng dẫn học và tìm nguồn.
- Bộ nhớ đệm phản hồi giới hạn 128 mục cho mỗi tiến trình. Khóa tính đến người dùng thử, quyền đọc, học phần, phiên bản kho, câu hỏi và ngữ cảnh liên quan. Việc duyệt bản mới tạo khóa khác.
- Máy chủ local và bản Worker chạy ở chế độ bản mẫu. Các chức năng học dùng truy xuất, trích đoạn và phân phối lịch ôn cục bộ; không gửi câu hỏi hay nội dung tài liệu đến dịch vụ AI.
- Trên máy, mỗi phiên trình duyệt có vùng demo riêng và có thể đổi vai trò. Bản Sites riêng tư dùng định danh từ nền tảng cho vùng demo. Thiết lập `TEACHER_PASSWORD` trên máy chủ để bật kho chung và yêu cầu mật khẩu khi chuyển sang giảng viên. Tài khoản mẫu và danh sách học phần được cấu hình sẵn. Để dùng trong cơ sở đào tạo thực, cần nối định danh và phân công học phần của trường.
- Mẫu này sử dụng kho văn bản tự biên soạn và chỉ mục trong bộ nhớ. Độ trễ với toàn bộ kho của trường, chất lượng OCR và độ chính xác trên câu hỏi thực tế cần đo với chính dữ liệu đó.

## Kiểm chứng

```sh
node tests/eval.mjs
node --test tests/*.test.mjs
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
