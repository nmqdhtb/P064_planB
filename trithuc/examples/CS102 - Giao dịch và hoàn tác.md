# Giao dịch và tính nguyên tử

Trong cơ sở dữ liệu, giao dịch là một nhóm thao tác được xử lý như một đơn vị. Tính nguyên tử bảo đảm rằng hoặc mọi thay đổi của giao dịch cùng có hiệu lực, hoặc toàn bộ thay đổi của giao dịch đó được hủy. Điều này quan trọng khi một nghiệp vụ cần cập nhật nhiều bảng, chẳng hạn ghi đơn hàng và trừ hàng trong kho.

## Đơn hàng SM27 tại nhà sách Sao Mai

Trong ví dụ này, nhà sách Sao Mai còn 12 cuốn Sổ tay SQL. Đơn hàng SM27 gồm 3 cuốn. Phần mềm bắt đầu một giao dịch, trừ 3 cuốn trong bảng tồn kho, rồi ghi đơn vào bảng đơn hàng. Nếu cả hai bước thành công, phần mềm xác nhận giao dịch bằng COMMIT. Khi đó đơn SM27 được lưu và kho còn 9 cuốn.

Nếu bước ghi đơn SM27 thất bại sau khi đã trừ kho, phần mềm hủy giao dịch bằng ROLLBACK. Thao tác trừ 3 cuốn được hoàn tác. Kho vẫn còn 12 cuốn Sổ tay SQL và không có đơn SM27. Ví dụ giả định không có giao dịch nào khác thay đổi số lượng sách trong thời gian này.

## Đối chiếu hai bảng sau khi hoàn tác

Để kiểm tra việc hoàn tác, hãy tra mã đơn trong bảng đơn hàng và đếm số cuốn còn lại trong bảng tồn kho. Nếu đơn chưa được ghi mà kho vẫn bị giảm, hai thay đổi đã không được hoàn tác cùng nhau. Chỉ kiểm tra bảng đơn hàng sẽ bỏ sót sai lệch tồn kho này.
