# Trung chuyển một luồng HTTP MPEG-TS

Chỉ dùng nguồn bạn có quyền trung chuyển và gói Cloudflare phù hợp với [điều kiện truyền video](https://www.cloudflare.com/service-specific-terms-application-services/). Kết nối từ Worker về nguồn vẫn dùng HTTP. Không dùng nguồn chứa thông tin đăng nhập. Worker không xử lý HLS, DASH hoặc DRM.

## Triển khai chung với web qua GitHub

Trong Cloudflare Workers Builds, chọn repo shunkzm0622/Streamhub, nhánh main, thư mục gốc của repo, bỏ trống Build command và dùng `npx wrangler deploy` làm Deploy command. Cấu hình wrangler.toml ở gốc đóng gói trang web và Worker cùng nhau. Không dùng thư mục relay làm thư mục gốc cho Worker đang phục vụ web.

Sau khi triển khai, [kiểm tra dịch vụ](https://streamhub.ngoquytai.workers.dev/relay/health). Phản hồi JSON có service `streamhub-ts` xác nhận mã Worker đã chạy. Phép thử này không kiểm tra mã truy cập hoặc phát video.

1. Trong Settings → Variables and Secrets, thêm hai giá trị loại Secret. Đặt SOURCE_URL bằng URL HTTP gốc chính xác của server (nút Sao chép link trong Streamhub). Đặt RELAY_TOKEN bằng chuỗi ngẫu nhiên riêng tối thiểu 32 ký tự chữ và số (tối đa 256 ký tự) từ trình quản lý mật khẩu. Lưu và triển khai lại. Không dùng API token của Cloudflare. Không đưa hai giá trị này vào GitHub.
2. Mở [Streamhub](https://shunkzm0622.github.io/Streamhub/), chọn đúng server HTTP MPEG-TS, nhấn Trung chuyển, nhập địa chỉ HTTPS gốc của Worker và RELAY_TOKEN. Nhấn Kết nối để phát thử. Lần sau trong phiên, web thử HTTPS trước, rồi thử Worker nếu lỗi hoặc quá 5 giây. Nếu cần, bật dấu tích giữ server trước khi chọn nguồn.
3. Tải lại trang để xóa cấu hình phiên hoặc chọn Ngắt kết nối. Đổi RELAY_TOKEN trong Cloudflare để thu hồi quyền. Xóa Worker khi ngừng dùng.

## Dùng Wrangler

Trong thư mục gốc repo, chạy từng lệnh sau khi đăng nhập đúng tài khoản. Không ghi giá trị bí mật vào lệnh.

```sh
npx wrangler@4 login
npx wrangler@4 deploy
npx wrangler@4 secret put SOURCE_URL
npx wrangler@4 secret put RELAY_TOKEN
```

## Kiểm tra

Chạy `node --test relay/worker.test.mjs` với Node.js 22 trở lên. Mã 401 báo sai mã truy cập, 403 báo sai origin, 404 báo sai nguồn, 503 báo cấu hình thiếu hoặc không hợp lệ, 502/504 báo lỗi phía nguồn. Worker chặn chuyển hướng và chỉ nhận origin của Streamhub. Origin không thay thế xác thực. Luồng đi qua Worker không được lưu đệm. Có thể phát sinh chi phí theo gói. Kiểm tra lưu lượng trong bảng điều khiển Cloudflare.
