# Kiểm thử E2E với hệ thống thật

Bộ kiểm thử này sử dụng hai browser context độc lập, một cho khách quét QR và một cho quản lý chi nhánh. Mọi HTTP API và sự kiện STOMP/WebSocket đều đến từ backend thật. Các hộp thoại in của trình duyệt được bỏ qua để chạy tự động.

## Chạy lại trên local

1. Khởi động MySQL và backend, mặc định tại `http://localhost:8080`.
2. Khởi động frontend tại `http://localhost:5173`.
3. Tại thư mục `Restaurant-Frontend`, chạy `npm run test:e2e`.
4. Mở báo cáo bằng `npx playwright show-report playwright-report-real`.

Tài khoản và bàn kiểm thử đã được tạo trong MySQL local. Cấu hình riêng nằm ở `.env.e2e.local`, được Git bỏ qua. Nếu chạy ở môi trường khác, điền các biến sau bằng thông tin nhà hàng kiểm thử tại môi trường đó.

```dotenv
E2E_STAFF_URL=http://localhost:5173
E2E_GUEST_URL=http://localhost:5173
E2E_API_URL=http://localhost:8080/api/v1/
E2E_ALLOW_WRITES=yes
E2E_RESTAURANT_CODE=
E2E_USERNAME=
E2E_PASSWORD=
E2E_BRANCH_ID=
E2E_TABLE_QR=
# Tùy chọn nếu tài khoản có nhiều chi nhánh hoặc cần chọn món cụ thể
E2E_BRANCH_NAME=
E2E_DISH_ID=
```

Sử dụng tài khoản quản lý chi nhánh, bàn trống, chi nhánh kiểm thử tắt GPS và in hóa đơn/phiếu bếp tự động. Món mẫu phải đang bán, có giá dương và không có tùy chọn hoặc bán theo cân. Kịch bản ghi đơn hàng, hóa đơn và thanh toán tiền mặt thật vào database của môi trường được chọn. Mỗi lần chạy thành công sẽ đóng phiên bàn. Nếu lần chạy bị gián đoạn, kiểm tra phiên còn mở trước khi chạy lại. Có thể dùng một bàn trống khác của cùng chi nhánh kiểm thử.

## Kết quả local đã thực hiện ngày 21/12/2026

1 kịch bản xuyên suốt, gồm 6 bước nghiệp vụ, đã vượt qua. Thời gian thực thi kịch bản là 42,7 giây. Toàn bộ lần chạy mất 45,9 giây.

| Chỉ số                                         |             Kết quả |
| ---------------------------------------------- | ------------------: |
| Đăng nhập và kiểm tra dữ liệu ban đầu          |         15,080 giây |
| Quét QR và xác nhận mở bàn                     |         15,787 giây |
| Gọi món và kiểm tra bếp                        |          5,269 giây |
| Gửi món đến khi bếp nhận và hiển thị           |              533 ms |
| Xác nhận món đến khi khách thấy trạng thái mới |              534 ms |
| Số phần gọi / phục vụ                          |               2 / 2 |
| Tiền món                                       |            100.000đ |
| Tổng hóa đơn / đã thu                          | 113.000đ / 113.000đ |
| Còn phải thu                                   |                  0đ |
| Số bản ghi thanh toán                          |                   1 |

Các số đo realtime tính từ thao tác người dùng tới khi màn hình đích hiển thị, đồng thời test xác nhận có nhận sự kiện STOMP đúng đơn hoặc dòng món. Đây là kết quả một lần chạy local, chưa dùng để kết luận p95/p99 hoặc tải cao điểm.

Đối chiếu trực tiếp MySQL: phiên bàn 405 (`CLOSED`), order 541, 2 phần đã phục vụ (`SERVED`), hóa đơn 371 (`ISSUED`), payment 363 (`CASH`) với 113.000đ. Nhà cung cấp hóa đơn điện tử hiện dùng `stub`. Lần thử trước dừng ở trạng thái `PAID` vì điều kiện kiểm tra quá sớm, nên còn dữ liệu thử của phiên 404 và hóa đơn 370 trong nhà hàng E2E.

Báo cáo HTML và JSON nằm trong `playwright-report-real/` và `test-results-real/results.json`. File JSON đính kèm số liệu từng bước và các ID để xác minh dữ liệu.
