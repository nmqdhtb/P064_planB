// Hand-authored examples for the local lesson prototype. Scenarios are fictional.
// The lesson builder checks the matching source text before using this catalogue.
export const prototypeDatabaseLessons = {
  'database-foundations:db-keys': {
    content: [
      'Khóa chính giúp trả lời câu hỏi: “Đây là hàng nào trong bảng?”. Một thuộc tính hoặc một nhóm thuộc tính được chọn làm khóa chính phải phân biệt được mọi hàng và không nhận giá trị rỗng.',
      'Khóa ngoại thể hiện mối liên hệ giữa các bảng. Giá trị của nó tham chiếu một khóa duy nhất ở bảng liên quan. Khi đọc một thiết kế, hãy tìm bảng được tham chiếu trước rồi xác định trường nào đang tạo liên kết.',
      'Ví dụ, mã sinh viên nhận diện từng sinh viên, còn mã lớp trong bảng SinhVien dùng để liên kết với bảng Lop. Nhiều sinh viên có thể cùng một mã lớp; vai trò liên kết này khác với việc định danh duy nhất từng sinh viên.'
    ].join('\n\n'),
    objectives: [
      'Phân biệt vai trò định danh của khóa chính và vai trò liên kết của khóa ngoại.',
      'Chọn khóa phù hợp trong mô hình lớp học và sinh viên.'
    ],
    example: {
      title:'Hai sinh viên cùng một lớp',
      content:'Giả sử bảng Lop có lớp L01. Bảng SinhVien có hai hàng (SV01, An, L01) và (SV02, Bình, L01).\nMaSV là khóa chính của SinhVien vì hai sinh viên có mã khác nhau. MaLop là khóa chính của Lop; MaLop trong SinhVien là khóa ngoại tham chiếu Lop.\nHai hàng cùng mang L01 vẫn phân biệt được bằng SV01 và SV02. Không dùng MaLop làm khóa chính của SinhVien trong tình huống này.'
    },
    question:{
      question:'Hai sinh viên cùng lớp L01 có làm trùng khóa chính của bảng SinhVien không?',
      hint:'Xác định trường nào định danh sinh viên, trường nào chỉ liên kết lớp.',
      answer:'Không. Trong ví dụ, khóa chính là MaSV và có hai giá trị khác nhau: SV01, SV02. L01 là giá trị của khóa ngoại MaLop.'
    },
    checks:[
      {question:'Có thể để MaSV rỗng nếu MaSV đang là khóa chính không?',hint:'Nhớ đồng thời hai yêu cầu của khóa chính.',answer:'Không. Khóa chính phải định danh duy nhất mỗi hàng và không nhận giá trị rỗng.'},
      {question:'Muốn biết sinh viên thuộc lớp nào, cần đối chiếu những trường nào?',hint:'Đi theo liên kết từ SinhVien sang Lop.',answer:'Đối chiếu MaLop trong SinhVien với khóa duy nhất MaLop của bảng Lop.'}
    ],
    takeaways:[
      'Khóa chính: định danh duy nhất từng hàng, không rỗng.',
      'Khóa ngoại: tham chiếu một khóa duy nhất để thể hiện liên hệ giữa các bảng.',
      'Luôn nêu rõ đang xét khóa trong bảng nào.'
    ]
  },
  'database-foundations:db-join': {
    content:[
      'Muốn dự đoán kết quả phép nối, hãy bắt đầu từ điều kiện ghép hàng. INNER JOIN chỉ đưa vào kết quả những cặp hàng ở hai bảng thỏa điều kiện đó; một hàng không tìm được đối tác sẽ không xuất hiện.',
      'LEFT JOIN bảo toàn mọi hàng của bảng viết bên trái. Nếu tìm được đối tác, hàng được ghép như bình thường. Nếu không tìm được, hàng bên trái vẫn xuất hiện nhưng các cột lấy từ bên phải mang giá trị NULL.',
      'Điểm quyết định là yêu cầu có cần giữ lại đối tượng chưa có dữ liệu liên quan hay không. Cũng cần nhớ một hàng bên trái có thể ghép với nhiều hàng bên phải, nên số hàng kết quả không nhất thiết bằng số hàng của bảng trái.'
    ].join('\n\n'),
    objectives:[
      'Dự đoán hàng nào được giữ lại bởi INNER JOIN và LEFT JOIN.',
      'Giải thích vì sao có NULL ở các cột lấy từ bảng bên phải.'
    ],
    example:{
      title:'Liệt kê cả lớp chưa có sinh viên',
      content:'Giả sử bảng Lop có L01 và L02. Bảng SinhVien có SV01 thuộc L01 và SV02 thuộc L01; L02 chưa có sinh viên.\nNối Lop với SinhVien theo MaLop bằng INNER JOIN cho hai cặp: (L01, SV01), (L01, SV02).\nDùng LEFT JOIN với Lop ở bên trái cho ba hàng: hai cặp trên và (L02, NULL). Hàng cuối cho biết lớp L02 vẫn được giữ dù chưa có sinh viên khớp.'
    },
    question:{
      question:'Với dữ liệu minh họa, INNER JOIN và LEFT JOIN lần lượt cho bao nhiêu hàng?',
      hint:'Đếm từng cặp khớp của L01, sau đó xét riêng lớp L02.',
      answer:'INNER JOIN có 2 hàng do L01 khớp với hai sinh viên. LEFT JOIN có 3 hàng vì giữ thêm L02, với các cột SinhVien nhận NULL.'
    },
    checks:[
      {question:'Muốn liệt kê mọi lớp, kể cả lớp chưa có sinh viên, nên chọn phép nối nào?',hint:'Bảng Lop cần ở phía được bảo toàn.',answer:'Chọn LEFT JOIN với Lop là bảng bên trái và SinhVien là bảng bên phải, nối theo MaLop.'},
      {question:'Nhận định “LEFT JOIN chỉ lấy những hàng không khớp” có đúng không?',hint:'Xét cả L01 lẫn L02 trong ví dụ.',answer:'Không. LEFT JOIN lấy các cặp khớp và còn giữ cả hàng bên trái không có đối tác. Trong ví dụ, cả L01 và L02 đều xuất hiện.'}
    ],
    takeaways:[
      'INNER JOIN giữ các cặp hàng khớp điều kiện nối.',
      'LEFT JOIN giữ mọi hàng bên trái; phần bên phải không khớp được điền NULL.',
      'Hãy xét từng cặp khớp trước khi đếm số hàng kết quả.'
    ]
  },
  'normalization:db-dependency': {
    content:[
      'Phụ thuộc hàm X → Y diễn tả một quy tắc: nếu hai hàng có cùng giá trị X thì chúng phải có cùng giá trị Y. Cách kiểm tra trực tiếp là giữ X cố định rồi xem Y có thay đổi giữa các hàng hay không.',
      'Đây là ràng buộc nghiệp vụ cho mọi trạng thái hợp lệ của bảng. Một mẫu dữ liệu nhỏ chưa xuất hiện mâu thuẫn chưa đủ để khẳng định quy tắc luôn đúng; cần biết quy định của bài toán.',
      'Không đọc ngược mũi tên một cách tự động. X → Y không có nghĩa Y → X: hai đối tượng khác nhau vẫn có thể mang cùng một giá trị Y mà không vi phạm phụ thuộc đã nêu.'
    ].join('\n\n'),
    objectives:[
      'Diễn đạt phụ thuộc hàm bằng quy tắc “cùng X thì cùng Y”.',
      'Nhận diện một cặp hàng vi phạm quy tắc nghiệp vụ đã cho.'
    ],
    example:{
      title:'Mã sinh viên xác định họ tên',
      content:'Giả sử quy tắc của hệ thống là mỗi MaSV chỉ gắn với một HoTen. Ta viết MaSV → HoTen.\nHai hàng (SV01, An) và (SV02, An) không vi phạm: hai mã khác nhau vẫn có thể trùng tên.\nNhưng (SV01, An) và (SV01, Bình) vi phạm quy tắc vì cùng MaSV lại cho hai HoTen khác nhau. Không suy ra HoTen → MaSV từ quy tắc ban đầu.'
    },
    question:{
      question:'Cặp (SV01, An) và (SV01, Bình) có thỏa MaSV → HoTen không? Vì sao?',
      hint:'So sánh giá trị ở phía trái mũi tên trước.',
      answer:'Không. Hai hàng có cùng MaSV là SV01 nhưng HoTen khác nhau, nên vi phạm điều kiện “cùng MaSV thì cùng HoTen”.'
    },
    checks:[
      {question:'Hai sinh viên có mã khác nhau nhưng cùng tên An có vi phạm MaSV → HoTen không?',hint:'Phụ thuộc chỉ ràng buộc trường hợp cùng giá trị X.',answer:'Không. Khi MaSV khác nhau, quy tắc MaSV → HoTen không yêu cầu HoTen phải khác nhau.'},
      {question:'Một bảng mẫu hiện không có hai người trùng tên có đủ chứng minh HoTen → MaSV không?',hint:'Phân biệt dữ liệu đang quan sát với quy tắc áp dụng cho mọi trạng thái hợp lệ.',answer:'Chưa đủ. Cần một ràng buộc nghiệp vụ bảo đảm họ tên luôn xác định duy nhất mã sinh viên; mẫu hiện tại không tự tạo ra ràng buộc đó.'}
    ],
    takeaways:[
      'X → Y: cùng X thì phải cùng Y.',
      'Phụ thuộc hàm dựa trên quy tắc nghiệp vụ, không chỉ một mẫu dữ liệu.',
      'Không tự đảo chiều mũi tên.'
    ]
  },
  'normalization:db-normal': {
    content:[
      'Chuẩn hóa bắt đầu bằng việc tìm các dữ kiện bị lặp lại và các phụ thuộc giữa thuộc tính. Mục tiêu là tổ chức lại bảng để giảm dư thừa, nhờ đó hạn chế các bất thường khi thêm, sửa hoặc xóa dữ liệu.',
      'Hãy hình dung tên của cùng một học phần bị chép ở nhiều hàng đăng ký. Nếu chỉ sửa một hàng, các hàng còn lại có thể vẫn giữ tên cũ. Việc đưa thông tin học phần về một bảng riêng giúp tránh phải cập nhật cùng một dữ kiện ở nhiều nơi.',
      'Tách bảng chưa phải bước cuối. Cần kiểm tra tính nối không mất mát: từ các bảng mới phải dựng lại được quan hệ ban đầu. Vì vậy, khi đề xuất cách tách, hãy nói rõ bảng nào giữ dữ kiện nào và các bảng liên kết lại bằng thuộc tính nào.'
    ].join('\n\n'),
    objectives:[
      'Chỉ ra dữ kiện dư thừa và rủi ro khi cập nhật không đồng bộ.',
      'Giải thích vì sao phải kiểm tra nối không mất mát sau khi tách bảng.'
    ],
    example:{
      title:'Tách thông tin học phần khỏi đăng ký',
      content:'Giả sử mỗi MaSV xác định một TenSV và mỗi MaHP xác định một TenHP. Bảng đăng ký ban đầu lưu (MaSV, TenSV, MaHP, TenHP), nên tên học phần lặp lại ở nhiều lượt đăng ký.\nCó thể đề xuất SinhVien(MaSV, TenSV), HocPhan(MaHP, TenHP) và DangKy(MaSV, MaHP). Thông tin sinh viên và học phần được lưu ở bảng tương ứng; DangKy giữ quan hệ đăng ký.\nĐối chiếu lại dữ liệu bằng cách nối DangKy với hai bảng theo MaSV và MaHP để kiểm tra có dựng lại đúng các hàng ban đầu hay không.'
    },
    question:{
      question:'Nếu tên học phần nằm trong nhiều hàng đăng ký, chỉ sửa tên ở một hàng có thể gây vấn đề gì?',
      hint:'So sánh các hàng đang nói về cùng một MaHP.',answer:'Cùng một học phần có thể xuất hiện với tên mới ở một hàng và tên cũ ở những hàng còn lại. Đây là bất thường cập nhật do dữ kiện bị lặp.'
    },
    checks:[
      {question:'Trong cách tách minh họa, TenHP nên được lưu ở bảng nào?',hint:'Gom thông tin về cùng một học phần vào một nơi.',answer:'Lưu TenHP trong HocPhan cùng MaHP; DangKy chỉ cần MaSV và MaHP để biểu diễn lượt đăng ký.'},
      {question:'Sau khi tách bảng, chỉ thấy ít dữ liệu lặp hơn đã đủ kết luận cách tách đúng chưa?',hint:'Cần kiểm tra còn tái dựng được quan hệ cũ hay không.',answer:'Chưa. Cần kiểm tra tính nối không mất mát, bảo đảm các bảng mới có thể nối lại để dựng đúng quan hệ ban đầu.'}
    ],
    takeaways:[
      'Chuẩn hóa nhằm giảm dư thừa và bất thường khi thêm, sửa, xóa.',
      'Dùng các phụ thuộc thuộc tính để lý giải cách tổ chức lại bảng.',
      'Luôn kiểm tra khả năng dựng lại quan hệ ban đầu sau khi tách.'
    ]
  }
};
