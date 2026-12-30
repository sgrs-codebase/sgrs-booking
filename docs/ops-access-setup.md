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

Danh sách test đã được SGRS duyệt như sau.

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

## Kho luyện tập song song

Workbook riêng [SGRS Ops Portal - Practice Sandbox](https://docs.google.com/spreadsheets/d/1--jZMW-ReDXPw1bopJReT8cahx_NZajxZkwhOF3jSkU/edit) đã được tạo với các tab `START`, `Practice Departures`, `Practice Bookings` và `Audit Log`. Chỉ dữ liệu giả được ghi vào workbook này. Service account có quyền Writer trên đúng workbook sandbox và tiếp tục là Viewer trên mirror. Workbook Sales/Ops gốc không được chia sẻ cho service account.

Portal page `/ops/practice` và API `/api/ops/practice` phải được bật riêng trong Vercel Preview. Chỉ bốn tài khoản SGRS đã duyệt được vào trang và tạo dữ liệu sandbox. Các trường lưu trữ không có tên, email, số điện thoại, hộ chiếu, sức khỏe hay thanh toán của khách. Audit dùng alias chung `SGRS_STAFF`, không lưu email nhân viên.

Thêm các biến này vào Vercel Preview khi triển khai code luyện tập.

- `OPS_PRACTICE_ENABLED=true`
- `OPS_PRACTICE_ALLOWED_EMAILS` với đúng bốn tài khoản ở trên
- `OPS_PRACTICE_SHEET_ID=1--jZMW-ReDXPw1bopJReT8cahx_NZajxZkwhOF3jSkU`

Không bật `OPS_PRACTICE_ENABLED` ở Production. Quyền ghi sandbox chỉ phục vụ bài tập. Đây chưa phải inventory ledger và không bảo đảm xử lý atomic khi nhiều người cùng giữ chỗ.

## Đọc booking website

Trong Airtable, tạo Personal Access Token riêng với quyền `data.records:read` trên base `appWKowPqXM2NE98r`. Không cấp quyền ghi. Mã nguồn chỉ truy vấn các field inventory của `Orders` và `TourDates`.

Nhập các biến này vào Vercel Preview.

- `OPS_AIRTABLE_READ_TOKEN`
- `OPS_AIRTABLE_BASE_ID`

Không dùng lại API token có quyền ghi của website cho portal.

## Sau khi cấu hình

Đăng nhập bằng email được allowlist. Kiểm tra source health trong portal. Test thêm một email không nằm trong allowlist để xác nhận bị từ chối. Dùng `/ops/practice` để thao tác với dữ liệu giả. Chưa bật đồng bộ slot thực tế cho booking website, vì phần đối soát nguồn và atomic slot ledger cần hoàn thiện riêng. Không bật public website availability từ portal ở giai đoạn này.
