# Triển khai thiệp mời bằng Docker trên EC2

Ứng dụng chạy trên Node.js 24, lưu dữ liệu khách mời, ảnh, lời nhắn và thông tin buổi lễ trong SQLite. Docker Compose giữ dữ liệu trong volume `invitations_data` tại `/app/data`. Mỗi máy chủ chạy một container ứng dụng.

## 1. Chạy thử tại máy hiện tại

Yêu cầu Docker Engine, Docker Compose v2 và OpenSSL. Chạy các lệnh từ thư mục dự án, nơi có `compose.yaml`.

```sh
test -f .env || (umask 077 && printf 'ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
chmod 600 .env
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3100/ > /dev/null
```

Compose đọc mật khẩu từ `.env` bên cạnh `compose.yaml` và cung cấp cho ứng dụng khi container khởi động. Tạo mật khẩu riêng cho EC2 và không dùng lại mật khẩu phát triển. Tệp `.env` chỉ tồn tại trên máy chủ. Trình duyệt có thể xem thiệp mẫu tại [127.0.0.1:3100](http://127.0.0.1:3100/). Để kiểm tra đăng nhập và gửi liên kết cho khách mời, sử dụng tên miền HTTPS theo các bước dưới đây.

## 2. Lưu mã nguồn trên GitHub

Tạo một repository mới ở chế độ Private trên GitHub. Ví dụ, `Le_TotNgiep`. Nếu thư mục dự án chưa phải là Git repository, chạy:

```sh
git init -b main
git add .
git status --short
git diff --cached --name-only
git commit -m "Add graduation invitation app"
git remote add origin git@github.com:TEN_TAI_KHOAN/Le_TotNgiep.git
git push -u origin main
```

Thay `TEN_TAI_KHOAN` bằng tên tài khoản GitHub. Kiểm tra danh sách tệp trước khi commit, đặc biệt các tệp `.env`, `.env.local`, SQLite và bản sao lưu. Các tệp này đã được loại trừ bằng `.gitignore`. Trên EC2, cấp quyền đọc repository bằng deploy key SSH theo [hướng dẫn GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys).

## 3. Chuẩn bị EC2

- Tạo máy Ubuntu Server có đủ RAM cho quá trình build Next.js, ví dụ 2 vCPU và 4 GiB RAM, với ổ EBS bền vững cho Docker và SQLite.
- Gắn Elastic IP nếu cần giữ IP khi dừng và bật lại EC2. Trỏ bản ghi DNS loại A của tên miền, ví dụ `thiep.example.com`, đến địa chỉ IP này.
- Trong Security Group, cho phép TCP 80 và 443 từ Internet, TCP 22 từ IP của người quản trị. Cổng 3100 chỉ được Docker mở trên loopback của EC2.
- SSH vào máy, cài Docker Engine cùng Compose v2 theo [hướng dẫn Ubuntu](https://docs.docker.com/engine/install/ubuntu/) và Caddy bằng [gói chính thức](https://caddyserver.com/docs/install#debian-ubuntu-raspbian). Sử dụng tài khoản được phép chạy Docker.

Trên EC2, sao chép mã nguồn và tạo mật khẩu riêng cho môi trường production.

```sh
git clone git@github.com:TEN_TAI_KHOAN/Le_TotNgiep.git
cd Le_TotNgiep
test -f .env || (umask 077 && printf 'ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
chmod 600 .env
docker compose up -d --build
docker compose ps
docker compose logs --tail=50 app
```

## 4. Cấu hình HTTPS

Chỉnh sửa `/etc/caddy/Caddyfile` trên EC2 để thêm tên miền thật. Thay `thiep.example.com` bằng tên miền đã cấu hình DNS.

```caddyfile
thiep.example.com {
    reverse_proxy 127.0.0.1:3100
}
```

Caddy tự lấy và gia hạn chứng chỉ TLS, chuyển HTTP sang HTTPS và chuyển tiếp các header `Host` và `X-Forwarded-Proto` cần thiết cho API quản trị. Giữ access log của website ở trạng thái tắt để tránh lưu mã thiệp trong URL.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl -I https://thiep.example.com/
```

Mở `https://thiep.example.com/admin` và đăng nhập với `ADMIN_PASSWORD` trong `.env`. Lưu thông tin lễ, tạo một khách thử, sao chép liên kết và mở liên kết ấy trên điện thoại. Xác nhận đường dẫn có tên miền thật và dùng HTTPS. Sau đó khởi động lại container bằng `docker compose restart app` và kiểm tra khách thử vẫn tồn tại.

## 5. Sao lưu SQLite

Chạy trong thư mục dự án trên EC2. Các lệnh sau dừng ứng dụng trong thời gian ngắn để đóng SQLite, tạo bản sao lưu và khởi động lại ứng dụng. Bản sao lưu chứa toàn bộ dữ liệu riêng tư của khách mời.

```sh
umask 077
mkdir -p backups
backup_file="backups/invitations-$(date +%Y%m%d-%H%M%S).tar.gz"
docker compose stop app
if docker compose run --rm --no-deps -T --entrypoint tar app -czf - -C /app/data . > "$backup_file"; then
    tar -tzf "$backup_file"
else
    rm -f "$backup_file"
    echo 'Sao lưu thất bại.' >&2
fi
docker compose start app
```

Kiểm tra bản sao lưu có `./invitations.sqlite` sau khi đã tạo dữ liệu. Chuyển bản sao lưu đến nơi lưu trữ riêng tư ngoài EC2 để có thể khôi phục nếu ổ EBS gặp sự cố.

### Khôi phục

Tạo bản sao lưu của dữ liệu hiện tại trước. Chọn tệp cần khôi phục và kiểm tra nội dung bằng `tar -tzf`. Các lệnh dưới đây thay thế dữ liệu SQLite hiện tại bằng bản đã chọn, kể cả khách mời và mã thiệp.

```sh
backup_file=backups/invitations-YYYYMMDD-HHMMSS.tar.gz
tar -tzf "$backup_file"
docker compose stop app
docker compose run --rm --no-deps -T --entrypoint sh app -ec '
    rm -f /app/data/invitations.sqlite /app/data/invitations.sqlite-journal /app/data/invitations.sqlite-wal /app/data/invitations.sqlite-shm
    tar -xzf - -C /app/data
' < "$backup_file" && docker compose start app
```

Thay tên tệp ví dụ bằng tên bản sao lưu thực tế. Mở trang quản trị để xác nhận đã khôi phục đúng dữ liệu.

## 6. Cập nhật ứng dụng

Sao lưu dữ liệu trước mỗi lần cập nhật. Từ thư mục dự án trên EC2, chạy:

```sh
git pull --ff-only
docker compose up -d --build
docker compose ps
docker compose logs --tail=50 app
```

Volume SQLite được giữ lại khi build lại image hoặc thay thế container. Có thể dùng `docker compose down` để dừng toàn bộ ứng dụng. Tránh `docker compose down -v` và xóa volume Docker vì chúng sẽ xóa cả dữ liệu khách mời.

Khi cần đổi mật khẩu, cập nhật `.env` trên EC2 rồi chạy `docker compose up -d --force-recreate app`. Các phiên quản trị cũ hết hiệu lực sau khi đổi mật khẩu.
