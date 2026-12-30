# Quyền truy cập cần cho portal SGRS

Không gửi mật khẩu Google, private key, OAuth client secret hoặc Airtable token vào chat. Các giá trị bí mật cần nhập trực tiếp trong Vercel Project Settings → Environment Variables.

## Đăng nhập nhân viên

Trong Google Cloud Console, tạo OAuth Client ID loại Web application cho portal. Nếu SGRS Workspace cho phép ứng dụng nội bộ, chọn Internal consent screen. Nếu phải dùng External, giữ ứng dụng ở Testing và chỉ thêm bốn test users đã duyệt. OAuth scope chỉ cần `openid` và `email`.

Thêm callback URI cho Preview branch `https://sgrs-booking-git-codex-jan-2027-88c9b1-sgrss-projects-d60cb9df.vercel.app/api/ops-auth/callback`. Callback phải trùng tuyệt đối với `OPS_AUTH_REDIRECT_URI`. Có thể thêm `http://localhost:3000/api/ops-auth/callback` riêng cho chạy local.

Nhập các biến sau vào môi trường Preview của Vercel.

- `OPS_GOOGLE_CLIENT_ID`
- `OPS_GOOGLE_CLIENT_SECRET`
- `OPS_AUTH_REDIRECT_URI`
- `OPS_ALLOWED_EMAILS` với danh sách email SGRS được phép, phân tách bằng dấu phẩy
- `OPS_SESSION_SECRET` với chuỗi ngẫu nhiên tối thiểu 32 ký tự
- `OPS_PORTAL_ENABLED=true`

Giữ `OPS_PORTAL_ENABLED=false` trong Production cho tới khi preview được kiểm thử và SGRS chốt quyền.

Mọi email trong allowlist hiện có cùng quyền xem vì portal giai đoạn này chỉ đọc. Chưa có vai trò phân cấp Sales, Ops và quản lý, cũng không có thao tác ghi hoặc sửa slot. Danh sách test đã được SGRS duyệt như sau.

`hos@saigonriverstar.com`, `linh.bui@saigonriverstar.com`, `ops.resav@saigonriverstar.com`, `sales@saigonriverstar.com`.

## Đọc Sales và Operations

Tạo Google service account riêng cho portal và bật Google Sheets API trong cùng project. Chỉ cấp scope `https://www.googleapis.com/auth/spreadsheets.readonly`.

Workbook riêng [SGRS Ops Portal - Booking & Slot Mirror](https://docs.google.com/spreadsheets/d/1M-qvLHML6cGKx8Uq_ms4BbdtoZHM_emtHjusuaSqdx0/edit) đã được tạo với ba tab `Sales`, `Ops Passenger`, `Ops Departure`. Các công thức `IMPORTRANGE` chỉ lấy các cột booking/slot đã duyệt. Header của ba tab đã được đối chiếu từ mirror. Workbook mirror được chia sẻ với service account `sgrs-booking-sheet-reader@sgrs-booking-integration-2027.iam.gserviceaccount.com` ở quyền Viewer. Hai workbook gốc không được chia sẻ trực tiếp với service account.

Kết nối Vercel bằng Workload Identity Federation, không tạo hoặc lưu JSON key dài hạn. Tạo provider OIDC trong project `sgrs-booking-integration-2027` với issuer `https://oidc.vercel.com/sgrss-projects-d60cb9df`, audience `https://vercel.com/sgrss-projects-d60cb9df`, mapping `google.subject=assertion.sub`, và điều kiện giới hạn subject tới `owner:sgrss-projects-d60cb9df:project:sgrs-booking:environment:preview`. Chỉ cấp `roles/iam.workloadIdentityUser` cho subject đó trên service account. Không gán role dữ liệu cho service account ở project level.

Nhập các biến này vào Vercel Preview. Vercel tự cung cấp `VERCEL_OIDC_TOKEN` trong function runtime.

- `OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `OPS_GCP_WIF_AUDIENCE` theo provider resource name do Google Cloud tạo
- `OPS_SALES_SHEET_ID` và `OPS_OPERATIONS_SHEET_ID` đều dùng ID workbook mirror

Với trang test CCHL, chỉ đặt `OPS_CCHD_PREVIEW_TEST_ENABLED=true` trong Preview. Không bật cờ này ở Production. Trang `/cchd-preview` chỉ hiển thị số liệu tổng hợp, không mở ngày, không ghi booking và không gọi cổng thanh toán.

Google Sheets `IMPORTRANGE` đã được cấp quyền cho workbook Sales và Operations nguồn. Mirror chỉ trình bày các dải cột đã chọn. Service account chỉ được cấp quyền Viewer trên mirror.

## Đọc booking website

Trong Airtable, tạo Personal Access Token riêng với quyền `data.records:read` trên base `appWKowPqXM2NE98r`. Không cấp quyền ghi. Mã nguồn chỉ truy vấn các field inventory của `Orders` và `TourDates`.

Nhập các biến này vào Vercel Preview.

- `OPS_AIRTABLE_READ_TOKEN`
- `OPS_AIRTABLE_BASE_ID`

Không dùng lại API token có quyền ghi của website cho portal.

## Sau khi cấu hình

Đăng nhập bằng một email được allowlist. Kiểm tra source health trong portal. Test thêm một email không nằm trong allowlist để xác nhận bị từ chối. Chưa bật đồng bộ slot thực tế cho booking website, vì phần đối soát nguồn và atomic slot ledger cần hoàn thiện riêng. Không bật public website availability từ portal ở giai đoạn này.
