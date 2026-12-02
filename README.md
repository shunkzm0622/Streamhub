# Streamhub

Danh sách mặc định dùng chung là [iptv_channels_grouped.json](./iptv_channels_grouped.json) trên `main`, theo cấu trúc iOS gồm ID kênh, danh mục, logo và danh sách server. Web và các bản iOS mới đọc trực tiếp tệp này. `channels.json` phục vụ các trình đọc cũ.

## Nguồn tham chiếu

| Nguồn | Cách cập nhật |
| --- | --- |
| [Xoilac JSON](https://pub-5ead3f4154b54b7d8fb7e59d5ce390d1.r2.dev/xoilac.json) | Chạy workflow **Import Xoilac channels** trên `main` để đối chiếu URL phát và bổ sung URL mới vào danh sách dùng chung. |
| [Lịch phát THTT](https://thtt.pages.dev/tttt.m3u) | Web tải khi mở và mỗi 5 phút. Danh mục **Bóng đá trực tiếp** hiển thị các mục ⚽ theo thứ tự của nguồn. Nếu tải lỗi, web giữ lịch gần nhất. |

Đường dẫn THTT và Xoilac được quản lý tại [feeds.json](./feeds.json).

Các ứng dụng đã cài có thể vẫn đọc đường dẫn của nhánh iOS cũ. Workflow **Sync catalog for installed iOS builds** tự sao chép danh sách từ `main` đến các đường dẫn đó sau mỗi lần sửa danh sách hoặc nhập Xoilac thành công.

[Danh sách nguồn tham chiếu](./feeds.json) được kiểm tra vào 00:00 thứ Hai theo giờ Việt Nam (nửa đêm Chủ nhật). Workflow ghi dấu vân tay nội dung và thời điểm phát hiện thay đổi vào `source-checks.json`. Với playlist nhập kênh, workflow thêm URL phát mới vào danh sách chung, đối chiếu với tất cả server hiện có. THTT vẫn cập nhật lịch trực tiếp. VTV10 được ghi nhận để tham chiếu. Các nguồn lỗi được ghi vào nhật ký và giữ dữ liệu cũ.
