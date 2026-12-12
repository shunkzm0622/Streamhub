# Trung chuyển nhiều luồng HTTP MPEG-TS

Chỉ dùng nguồn bạn có quyền trung chuyển và gói Cloudflare phù hợp với [điều kiện truyền video](https://www.cloudflare.com/service-specific-terms-application-services/). Kết nối từ Worker về nguồn vẫn dùng HTTP. Không dùng nguồn chứa thông tin đăng nhập. Worker không xử lý HLS, DASH hoặc DRM.

## Triển khai chung với web qua GitHub

Trong Cloudflare Workers Builds, chọn repo shunkzm0622/Streamhub, nhánh main, thư mục gốc của repo, bỏ trống Build command và dùng `npx wrangler deploy` làm Deploy command. Cấu hình wrangler.toml ở gốc đóng gói trang web và Worker cùng nhau. Không dùng thư mục relay làm thư mục gốc cho Worker đang phục vụ web.

## Chọn kênh trong Streamhub

1. Mở [Streamhub](https://streamhub.ngoquytai.workers.dev/), vào **Quản lý nguồn phát → Danh sách trung chuyển HTTP**.
2. Chọn tất cả server được phép cung cấp công khai, kể cả server cũ cần giữ. Bấm **Sao chép SOURCE_URLS**. Giao diện chỉ liệt kê URL HTTP dạng .ts, .m2ts, /rtp/ và /udp/ trong nguồn đang bật. Không chọn URL chứa tài khoản hoặc mã truy cập riêng.
3. Trong Cloudflare, vào **streamhub → Settings → Variables and secrets → Production**. Thêm hoặc sửa Secret `SOURCE_URLS`, dán danh sách vào Value và triển khai. Chỉ thay đổi biến khi muốn cập nhật danh sách.
4. Mở [trạng thái](https://streamhub.ngoquytai.workers.dev/relay/health). Trường `count` đếm URL hợp lệ sau khi loại trùng, `rejected` đếm lỗi, `issues` hiển thị tối đa 10 vị trí lỗi tính từ 1. Trạng thái này chỉ kiểm tra cấu hình. Hãy chọn từng kênh để kiểm tra phát thực tế.

Worker nhận mảng JSON hoặc mỗi dòng một URL. Ví dụ minh họa bên dưới không phải nguồn phát thật.

```json
["http://media.example.org/live/a.ts","http://media.example.org/live/b.ts"]
```

Khi có `SOURCE_URLS`, danh sách này thay thế hoàn toàn `SOURCE_URL`. Nếu chưa tạo biến mới, biến cũ vẫn nhận được cả một URL lẫn nhiều URL. JSON sai cú pháp vô hiệu hóa danh sách. Với mảng hợp lệ, Worker bỏ qua từng URL sai và giữ các mục đúng.

Web thử trung chuyển khi HTTPS lỗi hoặc chưa có hình sau 5 giây. Nút Trung chuyển thử ngay trên cùng server. Không cần token. Ai biết đường dẫn trung chuyển hoặc URL nguồn đều có thể sử dụng lưu lượng của tài khoản. Để dừng, xóa cả hai biến nguồn và triển khai lại.

## Dùng Wrangler

Trong thư mục gốc repo, chạy từng lệnh sau khi đăng nhập đúng tài khoản. Không ghi giá trị bí mật vào lệnh.

```sh
npx wrangler@4 login
npx wrangler@4 deploy
npx wrangler@4 secret put SOURCE_URLS
```

## Kiểm tra

Chạy `node --test relay/worker.test.mjs` với Node.js 22 trở lên. Mã 403 báo sai origin, 404 báo sai nguồn, 503 báo cấu hình thiếu hoặc không hợp lệ, 502/504 báo lỗi phía nguồn. Worker chặn chuyển hướng và chỉ nhận origin của Streamhub. Origin không thay thế xác thực. Luồng đi qua Worker không được lưu đệm. Có thể phát sinh chi phí theo gói. Kiểm tra lưu lượng trong bảng điều khiển Cloudflare.
