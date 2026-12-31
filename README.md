# Thiệp mời lễ tốt nghiệp

Mở [thiệp HTML độc lập](demo.html) trực tiếp bằng trình duyệt để xem mẫu. Khi sao chép, giữ thư mục `public/` cạnh tệp HTML vì thư mục này chứa ảnh thiệp, CSS và phông chữ Dancing Script. Chỉ nút Google Maps cần mạng. Bảng lời chúc trong bản demo chỉ mô phỏng cục bộ trong trang, không gửi lên máy chủ.

Mỗi khách có đường dẫn riêng, lời nhắn và ảnh kỷ niệm. Trang thiệp dùng bố cục ngang kiểu sổ lưu bút trên màn hình rộng và tự chuyển thành một cột trên điện thoại hoặc khung xem trước hẹp. Xem [kế hoạch](PLAN.md) và [hướng dẫn đóng góp](AGENTS.md).

## Docker trên EC2

Xem [hướng dẫn triển khai, HTTPS và sao lưu](DEPLOY.md). Dùng mật khẩu mới trên EC2. Cấu hình Docker tạo bản Next.js standalone, giữ dữ liệu khách và lời chúc trong volume riêng.

## Cá nhân hóa thiệp

- Ảnh gốc trong `public/lam.png` hiển thị trọn vẹn. Tên từng khách nằm trên lớp HTML dưới dòng “Join to me”, tự co theo chiều rộng. Tải riêng tệp PNG sẽ không có tên khách. Ngày và giờ làm lễ động nằm đúng vị trí in sẵn trên ảnh.
- Thư riêng, chữ ký và lịch hẹn nằm cùng bố cục ngang với ảnh thiệp. Ảnh kỷ niệm của khách hiển thị như ảnh in cạnh thư. Lịch hẹn gọn gồm giờ làm lễ, giờ hẹn chụp ảnh, trường, cổng vào, điểm gặp, liên hệ, địa chỉ, nút sao chép địa chỉ, Google Maps và chỉ dẫn chữ.
- Trong **Địa điểm quanh trường**, chọn chỗ chờ, cửa hàng tiện lợi hoặc quán ăn rồi nhập tên, địa chỉ và link bản đồ. Đây là danh sách gợi ý độc lập, không gắn với tiệc tối.
- Dữ liệu cũ có trường `dinner` (tiệc tối) hoặc ảnh lộ trình (`gatePhoto`, `stopPhotos`, `hallPhoto`) vẫn đọc và lưu được, nhưng giao diện thiệp và quản trị không còn hiển thị hay chỉnh sửa các phần đó.
- Bấm **Xem trước thông tin lễ** rồi **Lưu thông tin lễ** để cập nhật mọi thiệp. Các địa điểm trong demo HTML chỉ là ví dụ.
- Chuyển động hoa bay và các hiệu ứng dán giấy tự tắt khi bật giảm chuyển động. `public/journey.js`, `public/music.js` và `public/album.css` dùng chung cho demo và ứng dụng; `journey.js` chỉ còn co tên khách cho vừa ảnh.

## Thiệp chung và nhạc nền

- Đường dẫn `/` trên tên miền thật hiển thị trực tiếp thiệp chung, và `/global` vẫn dùng lại đúng trang cùng dữ liệu đó; cả hai là thiệp chung gửi cho mọi người, không cần mã khách. Trang chào mọi người và dùng ngày, giờ, địa điểm hiện tại trong dữ liệu lễ; không hiển thị tên, lời nhắn hay liên hệ riêng của từng khách. Trang chủ không còn giao diện thiệp mẫu riêng.
- Nhạc nền là `public/nhac_nen_LE_TOT_NGHIEP.m4a`. Nhạc bật mặc định trên thiệp cá nhân, thiệp chung (cả `/` và `/global`) và `demo.html` (xem trước trong quản trị không phát nhạc): trang cố gắng tự phát ngay, nếu trình duyệt chặn tự phát thì nhạc phát ở lần chạm/click đầu tiên trên trang và trạng thái hiện “Chạm vào trang để phát nhạc.”. Bấm **Tắt nhạc** sẽ dừng phát và huỷ lần phát đang chờ, không tự bật lại trong lần xem này; bấm **Bật nhạc** để phát lại. Khi đang phát, nhạc tự lặp lại; lỗi phát nhạc thật hiện “Không phát được nhạc.”. Logic dùng chung trong `public/music.js`.

## Bảng lời chúc chung

- Mỗi trang `/` và `/moi/[token]` có một bảng lời chúc công khai dùng chung, không cần đăng nhập. Khách bấm **Viết lời chúc** để mở mẩu giấy ngay trên bảng, nhập tên hiển thị tùy chọn (tối đa 50 ký tự, mặc định “Ẩn danh”) và lời chúc 1–500 ký tự. Mỗi lời chúc giữ một tông trong bảng mười màu pastel dễ đọc, chọn ổn định theo mã lời chúc. Bảng không hiện phần trăm hay nút vừa bảng; vẫn thu phóng bằng Ctrl+cuộn, chụm/tách hai ngón và phím `+`/`-` khi khung bảng đang được chọn, còn **Tải tất cả** tự đưa bảng về vừa khung.
- Lời chúc được lưu trong SQLite tại bảng `wishes`, tự tạo an toàn khi mở cơ sở dữ liệu cũ. API `GET/POST /api/wishes` chỉ trả dữ liệu công khai, phân trang mới nhất trước bằng mốc `before`, chống trùng theo `requestId`, giới hạn kích thước thân yêu cầu và tần suất gửi.
- Quản trị viên đã đăng nhập xem danh sách lời chúc trong mục **Bảng lời chúc** và gỡ lời chúc rác sau khi xác nhận. Xem trước trong admin không tải và không gửi lời chúc thật.
- Bản `demo.html` mở trực tiếp chỉ mô phỏng bảng lời chúc trong bộ nhớ của trang; tải lại trang sẽ mất lời chúc và không có gì được đăng công khai.

## Chạy trên máy

Dùng Node.js 24 hoặc 26 với npm, chạy từ thư mục chứa `package.json`. Dòng tạo mật khẩu chỉ chạy khi chưa có `.env.local`.

```sh
npm ci
test -f .env.local || (umask 077 && printf 'ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env.local)
npm run dev -- --hostname 127.0.0.1 --port 3100
```

Mở [thiệp chung](http://127.0.0.1:3100/) (hoặc [đường dẫn `/global`](http://127.0.0.1:3100/global)) hoặc [quản trị](http://127.0.0.1:3100/admin). Đăng nhập bằng giá trị sau dấu bằng của ADMIN_PASSWORD trong `.env.local`. Không có mật khẩu mặc định. Khởi động lại máy chủ sau khi đổi mật khẩu.

1. Lưu thông tin lễ, địa chỉ, Google Maps và chỉ dẫn chữ. Thêm các địa điểm tiện ích quanh trường nếu cần.
2. Tạo từng khách, thêm ảnh và lời nhắn, xem trước rồi sao chép liên kết. Trang chủ và `/global` hiển thị thiệp chung theo thông tin lễ hiện tại.
3. Chỉ gửi liên kết từ tên miền HTTPS thật. Liên kết localhost chỉ dùng trên máy đang chạy. Người có liên kết có thể chuyển tiếp cho người khác.
4. Đánh dấu đã gửi thủ công. Thu hồi hoặc cấp lại để vô hiệu hóa liên kết cũ. Xóa khách khi không cần giữ ảnh nữa. Theo dõi và gỡ lời chúc rác trong mục **Bảng lời chúc**.

## Kiểm tra

Từ thư mục dự án, dừng máy chủ phát triển trước khi build. Bài kiểm thử dùng thư mục tạm và tự khởi động bản production ở cổng ngẫu nhiên.

```sh
npm run build
npm run typecheck
CHROME_PATH=/opt/google/chrome/chrome npm test
```

Nếu chưa có Chrome, dùng `npx playwright install chromium` rồi chạy `npm test` không đặt CHROME_PATH. Kiểm tra thêm thao tác đọc lời nhắn, sao chép địa chỉ, mở bản đồ và gửi lời chúc từ trình duyệt Zalo trên điện thoại trước khi phát hành.

## Cấu trúc và triển khai

- `src/app/` chứa trang chủ `/` dùng lại thiệp chung `/global`, trang quản trị, đường dẫn `/moi/[token]` và các API quản trị, lời chúc. `demo.html` ở thư mục gốc là tệp độc lập xem trực tiếp, không phải trang chủ.
- `src/components/` chứa giao diện thiệp và bảng lời chúc. `src/types.ts` định nghĩa dữ liệu chung.
- `src/server/` kiểm tra đầu vào và lưu SQLite cho khách, thông tin lễ và lời chúc. `tests/` chứa kiểm thử tích hợp.
- `public/album.css` chứa bố cục thiệp, hoa bay và bảng lời chúc dùng chung cho Next.js và `demo.html`.
- Ảnh lưu trong SQLite cùng lời nhắn. Không đưa `.env.local`, cơ sở dữ liệu hoặc bản sao lưu vào thư mục công khai.
- 17 ảnh gốc `.webp`/`.png` của hướng dẫn trường đã lưu ngoài bản phát hành công khai tại [design/campus-guide-archive/](design/campus-guide-archive/); `public/campus-guide/` chỉ giữ `so-do.svg` đang dùng.

Bản này dành cho một máy chủ Node có ổ đĩa bền vững. Đặt DATA_DIR đến thư mục riêng có quyền ghi (mặc định `.data`), cấu hình ADMIN_PASSWORD, tùy chọn đặt SITE_URL=https://ten-mien-that để cố định URL xem trước của trang chung (không đặt hoặc đặt sai sẽ dùng Host đã kiểm tra của yêu cầu hiện tại), và chạy `npm run build` rồi `npm start -- --hostname 127.0.0.1 --port 3100`. Dùng proxy HTTPS chuyển tiếp đúng Host và X-Forwarded-Proto. Tránh ghi đường dẫn chứa mã thiệp vào nhật ký. Sao lưu SQLite trước khi nâng cấp. Không dùng ổ tạm của hàm serverless để lưu dữ liệu. Với danh sách lớn, cần tách ảnh khỏi API danh sách vì hiện mỗi lần cập nhật sẽ tải lại toàn bộ ảnh.
