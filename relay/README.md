# Trung chuyển một luồng HTTP MPEG-TS

Chỉ dùng nguồn bạn có quyền trung chuyển và gói Cloudflare phù hợp với [điều kiện truyền video](https://www.cloudflare.com/service-specific-terms-application-services/). Kết nối từ Worker về nguồn vẫn dùng HTTP. Không dùng nguồn chứa thông tin đăng nhập. Worker không xử lý HLS, DASH hoặc DRM.

## Triển khai chung với web qua GitHub

Trong Cloudflare Workers Builds, chọn repo shunkzm0622/Streamhub, nhánh main, thư mục gốc của repo, bỏ trống Build command và dùng `npx wrangler deploy` làm Deploy command. Cấu hình wrangler.toml ở gốc đóng gói trang web và Worker cùng nhau. Không dùng thư mục relay làm thư mục gốc cho Worker đang phục vụ web.

Sau khi triển khai, [kiểm tra dịch vụ](https://streamhub.ngoquytai.workers.dev/relay/health). Phản hồi JSON có service `streamhub-ts` xác nhận mã Worker đã chạy. Phép thử này không kiểm tra mã truy cập hoặc phát video.

1. Vào Settings → Variables and Secrets → Production. Đặt SOURCE_URL là Secret chứa URL HTTP chính xác của nguồn MPEG-TS bạn được phép cung cấp công khai. Chọn Deploy.
2. Chọn kênh trong Streamhub. Web tự thử Worker khi HTTPS lỗi hoặc chưa có hình sau 5 giây. Nút Trung chuyển thử ngay trên cùng server.
3. Worker không yêu cầu đăng nhập. Ai biết đường dẫn trung chuyển hoặc URL nguồn đều có thể sử dụng lưu lượng của tài khoản. CORS chỉ giới hạn trình duyệt. Để ngừng trung chuyển, xóa SOURCE_URL và triển khai lại. Biến RELAY_TOKEN cũ không còn tác dụng.

## Dùng Wrangler

Trong thư mục gốc repo, chạy từng lệnh sau khi đăng nhập đúng tài khoản. Không ghi giá trị bí mật vào lệnh.

```sh
npx wrangler@4 login
npx wrangler@4 deploy
npx wrangler@4 secret put SOURCE_URL
```

## Kiểm tra

Chạy `node --test relay/worker.test.mjs` với Node.js 22 trở lên. Mã 403 báo sai origin, 404 báo sai nguồn, 503 báo cấu hình thiếu hoặc không hợp lệ, 502/504 báo lỗi phía nguồn. Worker chặn chuyển hướng và chỉ nhận origin của Streamhub. Origin không thay thế xác thực. Luồng đi qua Worker không được lưu đệm. Có thể phát sinh chi phí theo gói. Kiểm tra lưu lượng trong bảng điều khiển Cloudflare.
