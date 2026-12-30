# Quy tắc vận hành và kế hoạch test Phase 1

## Mục đích của hệ thống

Hệ thống tạo một luồng dữ liệu booking dùng chung giữa Sales, Operations và website. Mỗi phòng ban tiếp tục quản lý phần việc thuộc mình, còn hệ thống tổng hợp trạng thái, đối chiếu mã booking, kiểm tra phân bổ chỗ và lưu lịch sử thay đổi.

Khi hoàn thiện, hệ thống giúp SGRS nhìn được một ngày khởi hành đang có booking từ nguồn nào, ai đang giữ quyền xử lý bước tiếp theo, tổng số chỗ đã cam kết và điều kiện nào còn thiếu trước khi ngày được mở bán. Hệ thống hỗ trợ kiểm soát vận hành và phân tích nguồn khách. Nó không thay thế việc tư vấn của Sales, quyết định phân tàu của Ops, xác nhận thanh toán của Finance hoặc chính sách sản phẩm do SGRS phê duyệt.

Bản portal hiện tại mới là công cụ đối soát chỉ đọc. Nó chưa phải hệ thống giữ chỗ chung và chưa được dùng làm căn cứ duy nhất để mở bán. Muốn tự động đồng bộ slot giữa website và đoàn TA/DMC, SGRS cần hoàn thiện kho slot giao dịch nguyên tử và tích hợp checkout với cùng kho đó.

## Trách nhiệm và cách tương tác giữa các phòng ban

| Nhóm | Nơi làm việc và trách nhiệm chính | Thông tin cần nhập hoặc kiểm tra | Bước bàn giao |
|---|---|---|---|
| Sales | Tiếp nhận TA/DMC, corporate, overseas agent và các request khác trong Sales tracker | Booking Code, customer category, product, booking mode, pax, ngày đi, trạng thái, Booking Segment khi đã biết | Chỉ chuyển OPE handover sau khi thông tin thương mại đủ rõ và booking đã được xử lý theo quy trình Sales |
| Operations | Dùng Booking Master và Departure Control để lập chuyến và theo dõi thực tế | Booking Code, ngày, Tour Code, route, canoe, total pax và trạng thái vận hành | Xác nhận booking đã được nhận từ Sales, phân tàu và xử lý chênh lệch pax hoặc lịch |
| Website / E-commerce | Quản lý sản phẩm, lịch bán và đơn khách lẻ trên booking site | TourID, ngày giờ, số khách, OrderID, booking status và payment status | Website chỉ nhận số chỗ từ inventory service dùng chung sau khi cơ chế giữ chỗ nguyên tử được hoàn thành |
| Marketing | Dẫn khách từ Search và Social về đúng trang sản phẩm | UTM source, campaign, ad group và landing page | Không tự mở ngày hoặc hứa ngày khởi hành chưa được Ops phân bổ |
| Finance | Đối soát invoice, công nợ, tiền cọc và thanh toán | Invoice ID và payment process trong hệ thống tài chính hiện có | Payment status không được dùng thay booking status |
| System admin | Quản lý quyền, mapping, kết nối, audit và lỗi tích hợp | Tài khoản được phép, cấu hình nguồn, cảnh báo lỗi và lịch deploy | Không sửa thay dữ liệu nghiệp vụ trong Sales hoặc Ops khi mapping gặp lỗi |
| Quản lý vận hành | Duyệt quy tắc sản phẩm, phân tàu và quyết định xử lý ngoại lệ | Các cảnh báo quá tải, trùng option, thiếu Series hoặc sai lệch nguồn | Phê duyệt mở lại ngày sau khi nguyên nhân đã được xử lý tại nguồn có thẩm quyền |

## Quy tắc nhập và xử lý booking

### 1. Mã và dữ liệu nguồn

- Sales Booking Code, Ops Tour Code, Invoice ID và website OrderID là các mã riêng. Không đổi mã cũ để làm cho các hệ thống trông giống nhau.
- Mỗi booking được nhận diện theo nguồn và mã nguồn. Khi cần nối một booking Sales với một website order, tạo cross-reference riêng có người tạo, thời điểm và lý do.
- Không dùng tên khách, email hoặc số điện thoại làm khóa liên kết.
- Product Code phải là mã option cụ thể. CCHL là Củ Chi Half Day With Lunch và CCHO là Củ Chi Half Day No Lunch. CCHD không dùng làm mã slot vì không phân biệt option.
- Không đổi thứ tự hoặc tên cột của form Sales và Ops hiện tại. Nếu cần trường mới, ưu tiên thêm ở bảng tích hợp riêng.

### 2. Trạng thái booking

- `New Request` là yêu cầu mới và chưa giữ chỗ.
- `Pending` là chờ xử lý và chưa giữ chỗ. Chỉ được tính slot nếu SGRS phê duyệt trường hold riêng có hạn hết hiệu lực và người chịu trách nhiệm.
- `Confirmed` giữ chỗ sau khi sản phẩm, ngày, số khách và phương thức vận hành hợp lệ.
- Trước OPE handover, Sales là nguồn có thẩm quyền về số khách và trạng thái thương mại.
- Sau OPE handover, Ops Departure Control là nguồn có thẩm quyền về phân tàu và tổng pax. Hệ thống vẫn giữ Sales record để truy vết và không cộng cùng booking hai lần.
- `Cancelled` giải phóng slot sau khi trạng thái hủy được ghi tại nguồn có thẩm quyền và đối soát xong.
- `Done` là chuyến đã hoàn thành. Không dùng trạng thái này để mở lại slot của ngày khác.
- Payment status, invoice và booking status được quản lý riêng.

### 3. Series, canoe và meal option

- Series chỉ được xác định từ Booking Segment do Sales ghi rõ. Không suy luận từ agent, pax, private mode hoặc ghi chú.
- Mỗi canoe 36 chỗ có trần vận hành 30 pax. Người lớn, trẻ em và infant đều chiếm một chỗ.
- Khách Series/private và khách retail đi trên canoe riêng theo quy tắc hiện tại.
- Mỗi ngày chỉ mở một retail meal option.
- CCHL With Lunch có thể được chọn khi Ops xác nhận canoe retail riêng cho ngày đó.
- CCHO No Lunch chỉ được cân nhắc khi có Series đã Confirmed và Ops xác nhận canoe khác cho retail. Series booking và retail No Lunch không ghép chung canoe.
- Nếu Series bị hủy, đổi ngày hoặc đổi option, ngày No Lunch chuyển sang trạng thái cần kiểm tra và không được tiếp tục mở tự động.
- Tổng pax vượt 30, hai meal option cùng mở, hoặc chưa rõ boat allocation thì khóa ngày bị ảnh hưởng để Ops rà soát.
- SGRS có thể quyết định chạy dưới 10 khách, kể cả 4 khách. Hệ thống không tự áp minimum 10.

## Quy trình xử lý booking theo nguồn

1. Sales tiếp nhận TA/DMC request và tạo hoặc cập nhật record trong Sales tracker theo form hiện có.
2. Khi còn `New Request` hoặc `Pending`, hệ thống hiển thị trạng thái chờ và không giữ slot.
3. Khi Sales xác nhận booking, record bắt đầu tham gia đối soát capacity theo product, ngày, mode và pax.
4. Sales bàn giao cho Ops bằng Booking Code và dữ liệu chuyến.
5. Ops cập nhật Tour Code, canoe, ngày và tổng pax trong nguồn Ops hiện tại. Hệ thống ghép record theo Booking Code và ngày, sau đó kiểm tra pax giữa hai nguồn.
6. Khách lẻ đặt trực tiếp tạo website OrderID riêng. Website order được cộng vào đúng product/date/time sau khi kho slot chung được bật.
7. Nếu có sai lệch, bộ phận sở hữu trường đó sửa tại nguồn của mình. Sales sửa trạng thái thương mại và product của booking chưa handover. Ops sửa phân tàu, Tour Code và tổng pax sau handover. System admin xử lý lỗi mapping hoặc kết nối.
8. Chỉ mở hoặc đóng ngày theo allocation do Ops phê duyệt. Không sửa số slot trên website chỉ để che đi một booking chưa được đối soát.

## Quyền xem và quyền sửa

- Sales tiếp tục sửa Sales tracker bằng quy trình hiện tại.
- Ops tiếp tục sửa workbook Ops bằng quy trình hiện tại.
- Marketing và quản lý chỉ xem số liệu cần thiết cho công việc của họ. Không cấp quyền đọc passenger list nếu không cần.
- Portal Phase 1 chỉ hiển thị Booking Code hoặc OrderID, product, mode, category, status, ngày giờ, pax, Tour Code, boat type và cảnh báo đối soát.
- Không đưa tên, email, điện thoại, hộ chiếu, ngày sinh, thông tin sức khỏe hoặc yêu cầu tự do vào mirror dùng cho slot.
- Mỗi tài khoản được cấp theo vai trò. Quyền đọc sheet mirror không đồng nghĩa với quyền sửa workbook gốc.
- Mọi deploy cần ghi lại phiên bản, người thực hiện và thời điểm. Cấu hình bí mật lưu trong môi trường server, không đưa vào sheet hoặc chat.

## Kế hoạch test đề xuất

Thời gian hợp lý cho toàn bộ lộ trình là **5–6 tuần sau khi môi trường Preview và dữ liệu test ổn định**. Trong đó có khoảng 2 tuần shadow test và 2 tuần pilot giới hạn, cộng thời gian chuẩn bị và đánh giá. Nếu lượng booking thực tế chưa đủ để kiểm tra các tình huống quan trọng, kéo dài thêm 2 tuần. Không lấy số ngày làm lý do bỏ qua test xung đột slot.

| Giai đoạn | Thời lượng | Phạm vi | Điều kiện chuyển bước |
|---|---:|---|---|
| Chuẩn bị | 3–5 ngày làm việc | Cấp tài khoản theo vai trò, chốt mapping, kiểm tra mirror, dựng bộ case test, ghi nhận cách quay lại quy trình manual | Nguồn đọc đúng cột, không đọc PII, auth pass, có owner xử lý cảnh báo |
| Shadow test | 10 ngày làm việc | Portal chỉ đọc song song quy trình Sales/Ops hiện tại. Mỗi ngày so sánh Sales confirmed, Ops handover, website orders và date/slot | Không có booking confirmed bị mất hoặc cộng hai lần. Mọi lệch pax, date và duplicate đều xuất hiện. Mọi kết quả được Sales/Ops xác nhận |
| Pilot giới hạn | 14 ngày liên tục | Chỉ sau khi có shared slot ledger nguyên tử. Bắt đầu với CCHL With Lunch trên một nhóm ngày do Ops chọn. Giữ manual escalation và đối soát đầu/cuối ngày | Không oversell, không vượt 30 pax, không có hai allocation xung đột, booking/payment trace được, rollback đã diễn tập |
| Đánh giá | 3–5 ngày làm việc | Đối chiếu log, lỗi, thời gian cập nhật, phản hồi các team và chi phí vận hành | Quản lý Sales, Ops và Finance ký xác nhận tiêu chí đạt trước khi mở thêm option hoặc ngày |

Nếu shared slot ledger chưa có, chỉ chạy hai giai đoạn Chuẩn bị và Shadow test. Giai đoạn đó xác nhận chất lượng mapping và đối soát, chưa kiểm chứng được tự động giữ chỗ hoặc chống oversell.

## Bộ tình huống phải kiểm tra

### Sales và handover

- New Request và Pending không chiếm slot.
- Confirmed trước handover chỉ được tính một lần từ Sales.
- Confirmed sau handover chuyển sang số pax Ops khi Booking Code và ngày khớp.
- Ops có record trước khi Sales đánh dấu handover tạo cảnh báo.
- Thiếu Booking Code, sai ngày, sai product hoặc duplicate Ops tạo cảnh báo và giữ ngày liên quan ở trạng thái cần rà soát.
- Sales và Ops lệch pax phải hiện rõ cả hai nguồn và không tự chọn một giá trị im lặng.
- Đổi ngày, đổi product, đổi booking mode, hủy và hoàn thành phải cập nhật đúng authority và lịch sử.
- Booking private/charter không được gộp vào SIC.

### Website và slot

- Website order cộng đúng Adults + Children + Infants.
- Payment pending hết hạn không tiếp tục giữ slot sau thời gian hold đã được phê duyệt.
- Webhook hoặc tác vụ đồng bộ chạy lại không tạo booking hoặc cộng slot lần thứ hai.
- Hai khách cùng mua chỗ cuối cùng thì chỉ một transaction được xác nhận.
- 30 pax được nhận nếu mọi quy tắc khác hợp lệ. Người thứ 31 bị từ chối.
- Website OrderID được giữ riêng và ghi cross-reference chỉ khi thực sự cùng booking.

### Củ Chi và Series

- Series New Request hoặc Pending không cho No Lunch đủ điều kiện.
- Series Confirmed trước handover được nhận diện theo Booking Segment và ngày hợp lệ.
- Sau handover phải có Ops match theo Booking Code và ngày.
- Series không đủ dữ liệu, vượt giới hạn boat, bị hủy hoặc đổi ngày không được mở No Lunch.
- Retail canoe tách khỏi canoe Series/private.
- Cùng một ngày không được mở cả CCHL và CCHO cho retail.
- Với Lunch có thể chạy khi không có Series nếu Ops phân bổ canoe retail.

## Chỉ số đánh giá

- 100% confirmed booking trong phạm vi pilot xuất hiện trong funnel.
- 100% booking handover được ghép đúng hoặc được đánh dấu cần xử lý.
- 0 booking bị tính hai lần sau khi handover.
- 0 booking vượt 30 pax mỗi canoe.
- 0 ngày retail có hai meal option cùng mở.
- 0 trường PII trong mirror, API response và log ứng dụng.
- Mọi nguồn lỗi phải hiển thị trạng thái lỗi rõ. Khi dữ liệu không đủ, hệ thống giữ ngày liên quan ở trạng thái cần rà soát.
- Thời gian thay đổi từ nguồn xuất hiện ở portal được ghi nhận trong shadow test. Chỉ công bố SLA sau khi đo trên thực tế, vì thời gian refresh IMPORTRANGE có thể thay đổi.
- Trong live pilot, phải có audit event cho tạo, giữ, xác nhận, hủy, đổi ngày và sửa allocation.

## Điều kiện tạm dừng pilot

Tạm dừng mở ngày mới và quay lại quy trình manual đã thống nhất nếu có bất kỳ tình huống nào sau đây.

- Có thể bán vượt 30 pax hoặc hai luồng cùng chiếm một slot.
- Booking confirmed bị mất, bị nhân đôi hoặc gắn nhầm ngày/product.
- Series hoặc canoe allocation không rõ nhưng No Lunch vẫn xuất hiện như còn bán.
- Nguồn Sales, Ops hoặc website ngừng đồng bộ mà giao diện vẫn báo dữ liệu bình thường.
- Người dùng không đúng quyền xem được dữ liệu booking.
- Không thể xác định booking nào chịu trách nhiệm sau khi Sales handover.

Người phụ trách nguồn dữ liệu sửa record ở nơi có thẩm quyền. System admin lưu incident, khôi phục kết nối và chạy đối soát lại trước khi Ops mở lại ngày.

## Bàn giao sau pilot

Kết thúc test, mỗi team ký xác nhận phần dữ liệu mình quản lý. Quản lý vận hành ký phần allocation và giới hạn canoe. Finance xác nhận trạng thái payment/invoice không bị gộp nhầm với booking status. System admin đính kèm báo cáo test, danh sách lỗi còn lại, hướng rollback và đề xuất phạm vi mở rộng.

Mở rộng theo thứ tự CCHL With Lunch, sau đó CCHO No Lunch trên ngày có Series và canoe retail riêng. Night Tour chỉ thêm khi sản phẩm, giờ, capacity, meal option và mã sản phẩm được chốt.
