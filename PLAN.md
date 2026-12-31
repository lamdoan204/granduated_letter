# Kế hoạch website thiệp mời lễ tốt nghiệp

Mục tiêu đầu tiên là gửi thử hai đường dẫn cho hai người bạn. Mỗi người mở trên điện thoại, nhận ra ngay thiệp dành cho mình, đọc lời mời và tìm được điểm hẹn mà không cần đăng nhập.

## Trải nghiệm người nhận

1. **Nhận thư.** Phong bì màu kem ghi “Gửi [tên bạn]”, bên dưới có tên người mời, ngày lễ và nút “Mở thư”. Có thể cuộn để đọc ngay.
2. **Đọc thư.** Một tấm ảnh kỷ niệm đi cùng lời nhắn riêng. Nếu thiếu ảnh, dùng minh họa mũ tốt nghiệp. Lời nhắn dài tự giãn theo trang.
3. **Hẹn gặp.** Tách giờ làm lễ và giờ hẹn chụp ảnh. Ghi rõ tên trường, cổng vào, điểm gặp và cách liên hệ. Nút “Xem đường đi” đưa thẳng đến phần cuối thư.
4. **Tìm đường.** Khi cuộn, lần lượt hiện ảnh cổng, mốc rẽ và điểm gặp. Nút “Mở Google Maps” chỉ đến cổng đã chọn. Địa chỉ vẫn đọc và sao chép được khi không mở được bản đồ.

Hướng hình ảnh đề xuất là giấy kem, chữ xanh đậm, ảnh kiểu Polaroid và dấu niêm phong đỏ. Chỉ dùng chữ viết tay cho tiêu đề. Khi bật giảm chuyển động, toàn bộ nội dung hiện ngay. Không khóa thao tác cuộn.

## Công việc của người mời

- Đăng nhập vào trang quản lý và nhập thông tin lễ một lần. Xem trước những gì sẽ thay đổi trên tất cả thiệp trước khi lưu.
- Thêm từng khách bằng tên hiển thị, ảnh tùy chọn và lời nhắn. Cho phép trùng tên. Xem trước đúng giao diện điện thoại trước khi tạo liên kết.
- Sao chép liên kết, tự gửi qua Zalo hoặc Messenger rồi đánh dấu đã gửi. Có thể sửa lời nhắn mà giữ nguyên liên kết, hoặc thu hồi và cấp lại nếu gửi nhầm.
- Sau lễ, đóng các liên kết và xóa ảnh, lời nhắn khi không cần lưu nữa.

## Các mốc thực hiện

Ước lượng cho một người phát triển khi đã có nội dung mẫu. Mỗi mốc có thể kiểm tra độc lập theo thứ tự dưới đây.

### 1. Dựng thiệp mẫu trong 1–2 ngày

Dùng hai khách giả lập, một người có ảnh và một người có tên dài, không ảnh. Dựng trọn hành trình từ phong bì đến bản đồ. Chốt bố cục, màu sắc và lời dẫn sau khi xem trên điện thoại.

**Đạt khi** màn hình rộng 360 px không cuộn ngang, chữ không bị cắt, có thể đọc hết thư và đến phần chỉ đường kể cả khi tắt hiệu ứng.

### 2. Tạo liên kết riêng trong 1–2 ngày

Lưu thông tin sự kiện dùng chung và dữ liệu từng thiệp. Tạo mã ngẫu nhiên khó đoán cho đường dẫn dạng `/moi/<ma>`. Máy chủ chỉ trả về thiệp đang được mở. Dùng kho ảnh riêng và đường dẫn ảnh có thời hạn.

**Đạt khi** mở hai liên kết ở hai cửa sổ riêng thấy đúng tên, ảnh và lời nhắn. Sửa giờ hẹn một lần cập nhật cả hai thiệp. Thu hồi một liên kết chỉ làm thiệp đó ngừng hoạt động.

### 3. Làm trang quản lý trong 2 ngày

Tạo đăng nhập cho chủ sự kiện, biểu mẫu thông tin lễ, danh sách khách, tìm kiếm, tải và nén ảnh, xem trước, sao chép liên kết và đánh dấu đã gửi.

**Đạt khi** có thể chuẩn bị và gửi thử hai thiệp trùng tên mà không sửa mã nguồn. Người chưa đăng nhập không thể xem danh sách khách hoặc chỉnh sửa thiệp.

### 4. Gửi thử và phát hành trong 1 ngày

Triển khai bản thử qua HTTPS. Kiểm tra trên Android, iPhone và trình duyệt trong ứng dụng nhắn tin. Thử mạng chậm, ảnh lỗi, liên kết sai và thao tác quay lại từ bản đồ. Đối chiếu ghim bản đồ với cổng vào thực tế.

**Đạt khi** hai người thử tự tìm được giờ hẹn và điểm gặp. Bản xem trước trong ứng dụng nhắn tin dùng ảnh và tiêu đề chung. Chỉ gửi rộng sau khi kiểm tra lại ngày giờ, địa điểm và từng cặp tên – liên kết.

## Kiến trúc đề xuất

Next.js xử lý giao diện và các yêu cầu đến máy chủ. Supabase cung cấp PostgreSQL, đăng nhập quản trị và lưu ảnh riêng. Có thể triển khai trên Vercel. Chốt dịch vụ sau khi xem thiệp mẫu.

- **Sự kiện** gồm người mời, ngày giờ theo giờ Việt Nam, địa chỉ, tọa độ, hướng dẫn từng chặng và thông tin liên hệ.
- **Thiệp** gồm mã nội bộ, sự kiện, tên khách, đường dẫn ảnh riêng, lời nhắn, mã liên kết ngẫu nhiên, thời điểm gửi và trạng thái thu hồi.
- **Quyền riêng tư.** Ai có liên kết đều có thể đọc thiệp và chuyển tiếp. Không đưa tên vào URL, không đưa dữ liệu khách vào bản xem trước chia sẻ, không lưu trang thiệp vào bộ nhớ đệm dùng chung. Nếu cần xác minh danh tính người nhận, bổ sung mã PIN trước khi phát hành.

## Nội dung cần chuẩn bị

- Tên người mời, trường, ngày lễ, giờ làm lễ và khung giờ gặp bạn bè.
- Ghim cổng vào, ảnh các mốc từ cổng đến điểm hẹn, hướng dẫn gửi xe và số liên hệ nếu muốn công khai cho khách.
- Một ảnh kỷ niệm và lời nhắn mẫu để thử bố cục. Có thể bắt đầu bằng dữ liệu giả khi lịch lễ chưa chốt.

## Sau bản đầu

Nếu cần biết số người đến, ưu tiên nút “Mình sẽ đến”, “Chưa chắc” và “Không đến” cùng bảng tổng hợp. Nếu danh sách dài, thêm nhập CSV có bước xem trước để tránh ghép nhầm. Nhạc nền tự chọn, đếm ngược và sổ lưu bút có thể làm sau khi gửi thử.
