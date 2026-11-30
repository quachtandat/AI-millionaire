# AI Millionaire — Review Task & Improvement Roadmap

> **Cập nhật:** 30/11/2026  
> **Phạm vi review gần nhất:** nhánh `main`, commit `f9300f5248b6a78e9219e467443404517757a883` (`review2`).  
> **Mục tiêu:** Theo dõi các vấn đề còn lại sau review2, các hạng mục nâng cấp dự kiến (Google Login, xác minh email/OTP, Redis/BullMQ, tối ưu database, SOLID/Design Patterns) và bằng chứng kiểm thử.
>
> **Quy ước trạng thái**
> - [ ] Chưa thực hiện.
> - [x] Đã thực hiện theo mã nguồn hoặc đã có bằng chứng được ghi rõ.
> - **Static review**: chỉ xác nhận qua đọc mã nguồn, chưa đồng nghĩa runtime đã đúng.
> - **Verified**: chỉ dùng khi đã chạy kiểm thử thực tế và lưu kết quả.
> - **Improvement**: đề xuất nâng cấp, không mặc định là lỗi hiện tại.
>
> Không đánh dấu hoàn thành nếu chưa có bằng chứng tương ứng. Cập nhật trạng thái và commit sau mỗi nhóm công việc.

---

## 1. Tóm tắt review2

### 1.1. Những điểm đã cải thiện trong review2

| Hạng mục | Kết quả review2 | Trạng thái cần ghi nhận |
|---|---|---|
| Migration unique index cho câu trả lời game | Có kiểm tra index trước khi tạo, tránh tạo trùng trong trường hợp index đã tồn tại | Đã cải thiện qua static review; cần test MySQL |
| Validation dữ liệu AI | Siết kiểu dữ liệu, giá trị rỗng, độ dài, cấu trúc option và đáp án | Đã cải thiện qua static review; cần test API |
| Validation cập nhật profile | Có chuẩn hóa và kiểm tra dữ liệu đầu vào | Đã cải thiện; còn finding về avatar bên dưới |
| Rate limiter | Có dọn entry hết hạn; vẫn dùng bộ nhớ tiến trình | Partial; chấp nhận tạm thời cho single instance |
| Upload avatar | Giảm giới hạn từ 20 MB xuống 5 MB | Đã cải thiện; cần kiểm thử upload thực tế và cân nhắc kiểm tra ảnh |
| Toàn vẹn game/question | Đã thêm unique key và composite foreign key cho cặp game/question | Đã triển khai trong schema/migration; cần xác minh trên MySQL có dữ liệu cũ |
| Unit test | Có test cho validation AI/profile | Có test cơ bản; phạm vi còn hẹp |
| CI / workflow | Review2 không nhận được bằng chứng workflow/status check | Chưa xác minh CI |

### 1.2. Các finding còn cần xử lý sau review2

#### [P2] PROFILE-REV-001 — Cập nhật profile có thể vô tình xóa avatar

- **File:** `backend/src/services/user.service.js`
- **Hiện trạng:** Luồng cập nhật gọi `normalizeProfileInput(username, email, avatar_url)`. Nếu request chỉ cập nhật username/email và avatar không được gửi, giá trị chuẩn hóa có thể thành `null`; câu UPDATE có thể ghi đè avatar hiện tại thành NULL.
- **Ảnh hưởng:** Người dùng có thể bị mất avatar dù không yêu cầu xóa ảnh.
- **Hướng xử lý:**
  1. Phân biệt rõ field không được gửi (undefined/omitted) với field được gửi chủ động là null.
  2. Nếu không gửi `avatar_url`, giữ nguyên avatar hiện tại.
  3. Chỉ xóa avatar khi có hành động xóa rõ ràng hoặc giá trị null được cho phép theo API contract.
  4. Dùng allowlist field và tránh cập nhật các field không có trong request.
- **Test bắt buộc:**
  - Chỉ cập nhật username → avatar không đổi.
  - Chỉ cập nhật email → avatar không đổi.
  - Gửi avatar URL mới → avatar được cập nhật.
  - Gửi yêu cầu xóa avatar hợp lệ → avatar thành NULL.
  - Request không có field cập nhật → trả lỗi phù hợp hoặc không tạo thay đổi.

#### [P2] DB-REV-003 — Migration composite FK cần xử lý dữ liệu trùng trước khi tạo unique key

- **File:** `backend/migrations/20261130_game_answer_pair_fk.sql`
- **Hiện trạng:** Composite FK cần unique key trên `game_questions(game_id, question_id)`. Nếu database cũ đang có cặp dữ liệu trùng, thao tác tạo unique key sẽ thất bại.
- **Hướng xử lý:**
  1. Trước migration, truy vấn phát hiện cặp trùng.
  2. Kiểm tra dữ liệu orphan hoặc dữ liệu không nhất quán trước khi thêm FK.
  3. Không tự động xóa dữ liệu production một cách âm thầm; cần báo lỗi và hướng dẫn xử lý dữ liệu.
  4. Ghi rõ thứ tự migration và cách backup/rollback.
- **SQL kiểm tra tham khảo:**
  ```sql
  SELECT game_id, question_id, COUNT(*) AS total
  FROM game_questions
  GROUP BY game_id, question_id
  HAVING COUNT(*) > 1;
  ```
- **Test bắt buộc:** DB sạch, DB có dữ liệu hợp lệ, DB có cặp trùng, DB có dữ liệu orphan; xác nhận migration xử lý đúng và không làm mất dữ liệu ngoài dự kiến.

#### [P2] TEST-REV-002 — Phạm vi automated test chưa đủ

- **Hiện trạng:** Đã có unit test validation cơ bản, nhưng chưa đủ để chứng minh các luồng nghiệp vụ, transaction, migration và ràng buộc database.
- **Hướng xử lý:** Bổ sung unit/integration/E2E test theo phần 6.
- **Lưu ý:** Không coi test validation hiện có là bằng chứng toàn bộ backend hoạt động đúng.

---

## 2. Authentication — Email thật, OTP và Google Login

> **Mục tiêu:** Người dùng đăng ký bằng email phải chứng minh quyền sở hữu hộp thư. Người dùng có thể đăng nhập bằng email/password hoặc Google. Quên mật khẩu phải xác minh OTP gửi đến email đã xác minh.

### 2.1. Khảo sát và thiết kế database trước khi code

- [x] Rà soát schema `users` và toàn bộ luồng register/login hiện tại (static review).
- [ ] Xác định chính sách tài khoản:
  - Tài khoản đăng ký bằng email/password.
  - Tài khoản đăng nhập bằng Google.
  - Tài khoản đã tồn tại muốn liên kết thêm Google.
  - Trường hợp một email có cả local account và Google identity.
- [x] Thiết kế migration hỗ trợ:
  - `users.email_verified_at` để ghi nhận thời điểm xác minh email.
  - Cho phép `password_hash` NULL nếu chính sách cho phép Google-only account.
  - Bảng `auth_providers` để lưu nhà cung cấp đăng nhập và định danh ổn định.
  - Unique constraint cho `(provider, provider_user_id)`.
  - Unique constraint phù hợp cho email đã chuẩn hóa.
- [x] Với Google, lưu Google subject (`sub`) làm provider user ID; không dùng email làm định danh Google duy nhất.
- [x] Xác định chính sách account linking an toàn; không tự động gộp tài khoản chỉ vì email trùng nếu chưa xác minh quyền sở hữu.
- [ ] Migration đã viết; ERD và kiểm tra migration trên DB mới/đang có dữ liệu còn thiếu.

### 2.2. Đăng ký bằng email thật và xác minh OTP

- [x] API đăng ký và xác minh email đã có; chưa chạy HTTP E2E.
- [x] Adapter SMTP gửi OTP 6 chữ số đã được cài; gửi email thật cần SMTP credentials.
- [x] OTP có hạn 10 phút, dùng một lần, giới hạn 5 lần nhập sai.
- [x] Có cooldown 60 giây và rate limit tiến trình cho resend; rate limit chưa chia sẻ giữa nhiều instance.
- [x] OTP được HMAC-SHA256 trước khi lưu trong MySQL; cần `OTP_HASH_SECRET` tối thiểu 32 byte.
- [x] Chỉ đánh dấu email verified sau OTP hợp lệ; login chặn email chưa xác minh.
- [ ] Xử lý email provider lỗi và yêu cầu đồng thời cần kiểm tra integration; email hiện gửi đồng bộ qua SMTP.
- [x] Mã OTP không được ghi log; lỗi SMTP chỉ log mã/loại lỗi.

### 2.3. Quên mật khẩu bằng OTP email

- [x] API yêu cầu OTP quên mật khẩu và đặt lại mật khẩu đã có.
- [x] OTP chỉ cấp cho email đã xác minh; response không tiết lộ sự tồn tại của email.
- [x] OTP có TTL, one-time use, giới hạn lần thử và cooldown.
- [x] Luồng nhập OTP rồi đặt mật khẩu mới đã được nối vào mobile.
- [x] Mật khẩu mới được kiểm tra tối thiểu 8 ký tự, tối đa 72 byte UTF-8 và hash bằng bcrypt.
- [ ] Sau khi đổi mật khẩu, vô hiệu hóa refresh token/session cũ nếu hệ thống có cơ chế quản lý phiên.
- [ ] Test OTP sai, hết hạn, dùng lại, spam resend, email không tồn tại và đổi mật khẩu thành công.

### 2.4. Đăng nhập Google

- [x] Đã chọn `@react-native-google-signin/google-signin` và thêm Expo config plugin theo env; cần development build, không chạy trong Expo Go.
- [x] Mobile lấy ID Token và gửi token lên backend.
- [x] Backend verifier dùng Google Auth Library để kiểm tra chữ ký/audience/expiry và yêu cầu email verified cùng `sub`.
- [x] Backend dùng `sub` đã xác minh, phát hành JWT riêng của AI Millionaire và không nhận email từ client làm identity.
- [x] Có chính sách không tự merge email trùng; linking yêu cầu app JWT hiện hữu và có CTA trong hồ sơ.
- [ ] Test token sai chữ ký, sai audience, hết hạn, tài khoản đã tồn tại, Google-only account và account linking.
- [x] UI login có Google button, loading/error và xử lý cancel; OAuth credentials chưa được cấp để test.

### 2.5. Tiêu chí hoàn thành Authentication

- [ ] Đăng ký email gửi OTP thật và xác minh thành công.
- [ ] Email chưa xác minh không được đăng nhập theo chính sách đã chọn.
- [ ] Quên mật khẩu gửi OTP và đặt lại mật khẩu thành công.
- [ ] OTP hết hạn/đã dùng/sai nhiều lần đều bị từ chối.
- [ ] Google ID Token được backend xác minh trước khi tạo phiên.
- [ ] Không tạo tài khoản trùng hoặc liên kết nhầm tài khoản.
- [ ] JWT của ứng dụng vẫn được dùng cho API nội bộ.
- [ ] Có unit test và integration test cho các trường hợp thành công/thất bại.

---

## 3. Redis và Background Job Queue

> **Định hướng đề xuất:** triển khai Redis trước, kết hợp BullMQ cho các tác vụ nền. Chưa cần Kafka ở giai đoạn hiện tại nếu hệ thống chưa có nhu cầu event streaming/phân tán lớn.

### 3.1. Redis

- [x] Bổ sung `REDIS_URL` hoặc `REDIS_HOST` và credentials qua environment variables.
- [x] Tạo Redis client với reconnect, retry strategy và graceful shutdown.
- [x] Không hardcode password/connection string.
- [x] Redis key dùng namespace `ai-millionaire:ratelimit:<scope>:<ip>`; rate keys tự hết hạn theo window.
- [x] Auth rate limits dùng Redis atomic `INCR` + TTL, chia sẻ giữa backend instances.
- [ ] Lưu OTP tạm thời với TTL và cơ chế one-time use an toàn.
- [ ] Đánh giá cache cho danh mục, cấu hình hoặc dữ liệu đọc nhiều.
- [ ] Chỉ cache dữ liệu có chiến lược invalidation rõ ràng.
- [ ] Đo memory usage, hit rate và thời gian phản hồi trước/sau.

### 3.2. BullMQ

- [x] Cài BullMQ và cấu hình kết nối Redis.
- [x] Tách producer service khỏi worker process (`npm run worker`).
- [x] OTP đăng ký/xác minh/gửi lại và password reset được gửi qua queue email.
- [x] Worker retry tối đa 5 lần với exponential backoff.
- [x] Failed/completed jobs được log không kèm email/OTP; failed jobs được giữ giới hạn thời gian/count.
- [x] OTP + email trong Redis job payload được AES-256-GCM mã hóa; challenge ID giúp dedupe queue job và deterministic Message-ID.
- [ ] Đánh giá đưa AI question generation sang background job nếu thời gian xử lý làm API chờ lâu.
- [ ] Nếu AI generation chạy nền: API trả job ID/status; có endpoint kiểm tra trạng thái; worker lưu kết quả theo transaction.
- [ ] Xử lý job trùng, worker restart, job timeout và graceful shutdown.
- [x] Payload chỉ chứa challenge ID và OTP/email đã mã hóa (thông tin cần để gửi mail).

### 3.3. Kafka — chỉ xem xét khi có lý do

- [ ] Chưa triển khai Kafka trong phạm vi mặc định.
- [ ] Chỉ đánh giá Kafka khi cần event streaming, nhiều consumer độc lập, lưu/replay event hoặc throughput lớn.
- [ ] Nếu sau này dùng Kafka, phải thiết kế event schema/versioning, consumer group, retry, dead-letter và idempotency.
- [ ] Không dùng đồng thời Redis/BullMQ/Kafka chỉ để tăng số lượng công nghệ trong đồ án.

### 3.4. Tiêu chí hoàn thành Redis/Queue

- [x] Chính sách Redis lỗi: auth endpoint dùng Redis trả 503 (fail closed); producer không fallback gửi SMTP đồng bộ.
- [ ] OTP có TTL và không thể sử dụng lại.
- [x] Rate limit dùng chung giữa nhiều instance; OTP/challenge vẫn ở MySQL, có TTL và one-time consumption.
- [x] Email job có retry và failed state trong BullMQ; SMTP là at-least-once nên provider có thể nhận mail lặp nếu acknowledgment bị mất.
- [ ] Worker restart không làm mất job đang chờ theo cấu hình persistence.
- [x] Worker có graceful shutdown và log job ID/error code; cần monitoring/metrics triển khai sau.

---

## 4. Tối ưu Database và Index

> Không tạo index hàng loạt theo cảm tính. Mỗi index phải gắn với truy vấn thực tế và được kiểm tra bằng EXPLAIN/benchmark.

### 4.1. Khảo sát truy vấn

- [x] Đã rà soát truy vấn login, game start/history, question selection và admin listing.
- [x] Đã ghi mục tiêu WHERE / ORDER BY cho các index trong migration bên dưới.
- [ ] Kiểm tra index hiện tại, unique key, FK và kiểu dữ liệu.
- [ ] Chạy EXPLAIN cho các truy vấn có tần suất cao hoặc dữ liệu lớn.
- [ ] Tạo bộ dữ liệu đại diện để benchmark; không kết luận hiệu năng từ vài dòng dữ liệu demo.

### 4.2. Index cần đánh giá

Các index dưới đây là **ứng viên cần kiểm chứng**, không phải danh sách bắt buộc phải thêm:

| Bảng / nhóm dữ liệu | Index cần đánh giá | Truy vấn mục tiêu |
|---|---|---|
| `users` | Unique email/username hiện có | Đăng nhập, kiểm tra trùng |
| `questions` | `(status, prize_level)`, hoặc `(category_id, difficulty, status)` | Lọc câu hỏi theo trạng thái, mức thưởng, danh mục |
| `games` | `(user_id, status, started_at)` hoặc biến thể phù hợp | Lịch sử game, game đang chơi |
| `game_questions` | Unique `(game_id, question_id)` hiện có | Lấy câu hỏi của một game, kiểm tra quan hệ |
| `game_answers` | Index theo `game_id` và cột sort/filter thực tế | Chi tiết câu trả lời của game |
| `game_lifelines` | Unique `(game_id, lifeline_type)` hiện có | Tra cứu quyền trợ giúp đã dùng |
| Bảng AI question | Index theo status/created_at/category nếu query thực tế cần | Admin duyệt và lọc câu hỏi AI |

- [ ] Kiểm tra index trùng lặp hoặc index không được sử dụng.
- [ ] Đánh giá thứ tự cột trong composite index dựa trên điều kiện truy vấn.
- [ ] Cân nhắc chi phí ghi dữ liệu và dung lượng lưu trữ khi thêm index.
- [ ] Đánh giá `ORDER BY RAND()` bằng benchmark; chỉ thay đổi nếu có bằng chứng bottleneck.
- [ ] Kiểm tra N+1 query và truy vấn lấy dữ liệu dư thừa.
- [ ] Không cache để che giấu một truy vấn SQL thiết kế chưa tốt.

### 4.3. Tiêu chí hoàn thành Database Performance

- [x] Có danh sách query targets và lý do chọn index.
- [ ] Có EXPLAIN trước/sau cho từng truy vấn được tối ưu.
- [ ] Có số liệu benchmark trước/sau trên cùng dataset và điều kiện.
- [ ] Migration index chạy được trên DB mới và DB đã có dữ liệu.
- [ ] Không phá vỡ PK/FK/unique hoặc luồng nghiệp vụ.
- [ ] Cập nhật ERD và tài liệu database sau khi schema thay đổi.

---

## 5. SOLID, Design Patterns và cấu trúc backend

> Mục tiêu là giảm coupling, dễ kiểm thử và mở rộng. Không refactor toàn bộ hệ thống chỉ để áp dụng đủ tên pattern.

### 5.1. SOLID

- [x] **S — Single Responsibility:** SMTP provider, BullMQ producer/worker, Google verifier và OTP crypto đã tách thành adapters/services riêng; `auth.service.js` vẫn giữ nghiệp vụ/SQL và cần refactor thêm.
- [ ] **O — Open/Closed:** có thể bổ sung phương thức đăng nhập mới mà không sửa quá nhiều logic hiện hữu.
- [ ] **L — Liskov Substitution:** các implementation provider thay thế được nhau theo contract đã định nghĩa.
- [ ] **I — Interface Segregation:** module chỉ phụ thuộc vào contract cần thiết, không tạo interface quá lớn.
- [ ] **D — Dependency Inversion:** service nghiệp vụ phụ thuộc abstraction/contract thay vì khởi tạo trực tiếp SDK hoặc infrastructure.
- [ ] Viết test chứng minh các module có thể thay provider bằng mock/fake.

### 5.2. Design Patterns nên cân nhắc

| Pattern | Vị trí áp dụng dự kiến | Mục đích |
|---|---|---|
| Strategy | Email/password và Google authentication | Tách cách xác thực theo provider |
| Adapter | Google, email provider, Gemini | Cô lập SDK bên ngoài khỏi business logic |
| Repository | Auth/user/game/question data access | Tách SQL khỏi nghiệp vụ khi cần |
| Dependency Injection | Auth/email/AI services | Dễ thay implementation và mock khi test |
| Factory | Khởi tạo provider theo cấu hình nếu thực sự có nhiều implementation | Tập trung khởi tạo object |
| Observer / Event-driven | Các sự kiện như user registered hoặc AI job completed nếu có nhiều consumer | Giảm phụ thuộc trực tiếp giữa module |

- [ ] Chọn một module có phạm vi rõ (ưu tiên Auth) để refactor thử.
- [ ] Viết test trước/sau refactor để đảm bảo không đổi hành vi.
- [ ] Không tạo interface/factory/abstract class nếu chỉ có một implementation và không có nhu cầu thay thế.
- [ ] Giữ controller mỏng; validation ở boundary; business logic trong service; SQL ở repository khi cấu trúc thực sự cần.

### 5.3. Cấu trúc tham khảo — không bắt buộc chuyển đổi ngay

```text
backend/src/
├── modules/
│   ├── auth/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── strategies/
│   │   └── validators/
│   ├── email/
│   │   ├── services/
│   │   └── providers/
│   ├── game/
│   ├── questions/
│   └── users/
├── infrastructure/
│   ├── database/
│   ├── redis/
│   ├── queue/
│   ├── google/
│   └── gemini/
└── shared/
    ├── middleware/
    ├── errors/
    └── utils/
```

---

## 6. Automated Test và xác minh tích hợp

### 6.1. Test cần bổ sung sau review2

- [ ] Profile: cập nhật username/email không làm mất avatar.
- [ ] Profile: đổi avatar, xóa avatar, input sai kiểu và email trùng.
- [ ] Migration: DB sạch, DB hiện hữu, dữ liệu trùng, dữ liệu orphan.
- [ ] Composite FK: không thể ghi `game_answers` cho question không thuộc game.
- [ ] AI: input sai kiểu, output sai schema, Gemini lỗi, retry và transaction rollback.
- [ ] Auth: register, email verification, login, forgot password, reset password.
- [ ] Google: ID token hợp lệ/không hợp lệ, audience sai, token hết hạn và account linking.
- [ ] Redis: TTL, reconnect, key expiration và rate limit chia sẻ.
- [ ] BullMQ: retry, failed job, duplicate job, worker restart và job timeout.
- [ ] Game: start, answer đúng/sai, timeout, lifelines, stop, history và ranking.
- [ ] Authorization: user không thể xem/sửa dữ liệu của user khác; user thường không gọi được admin API.

### 6.2. Test end-to-end

- [ ] Register → nhận email OTP → verify → login.
- [ ] Forgot password → nhận OTP → verify → đặt mật khẩu mới → login lại.
- [ ] Google Sign-In → backend verify token → nhận app JWT → gọi API bảo vệ.
- [ ] Start game → answer → lifeline → timeout/stop → history/detail.
- [ ] Admin tạo/duyệt/từ chối câu hỏi AI → câu hỏi được đưa vào đúng ngân hàng.
- [ ] Kiểm thử mất mạng, server lỗi, Redis lỗi, email provider lỗi và retry trên mobile.

### 6.3. Bằng chứng phải lưu

- [ ] Kết quả `npm test` và test integration.
- [ ] Log migration và kết quả kiểm tra constraint.
- [ ] Ảnh/Postman collection hoặc API test report.
- [ ] EXPLAIN và bảng benchmark trước/sau.
- [ ] Sequence diagram cho email OTP, reset password, Google login và AI background job.
- [ ] ERD mới và sơ đồ kiến trúc backend.
- [ ] Ghi rõ môi trường, phiên bản và commit đã test.

---

## 7. Thứ tự triển khai đề xuất

| Giai đoạn | Công việc | Mức ưu tiên | Lý do |
|---|---|---|---|
| 0 | Sửa PROFILE-REV-001 và kiểm chứng migration DB-REV-003 | P1/P2 | Xử lý finding đã phát hiện, tránh mất dữ liệu và lỗi migration |
| 1 | Hoàn thiện test backend/game/AI và xác minh MySQL | P1 | Có nền tảng an toàn trước khi thêm tính năng |
| 2 | Thiết kế schema và triển khai email verification + forgot password OTP | P1 | Nền tảng bảo mật tài khoản |
| 3 | Google Login và account linking | P1 | Mở rộng phương thức đăng nhập trên nền auth đã ổn định |
| 4 | Redis cho OTP/rate limit và BullMQ cho email | P2 | Giảm tải request và chia sẻ trạng thái giữa instance |
| 5 | Đánh giá AI generation background job | P2 | Chỉ triển khai nếu thời gian xử lý ảnh hưởng trải nghiệm |
| 6 | EXPLAIN, benchmark và tối ưu index/query | P2 | Tối ưu theo số liệu thực tế |
| 7 | Refactor Auth theo SOLID/Strategy/Adapter/Repository | P2 | Tăng khả năng bảo trì sau khi behavior đã có test |
| 8 | Đánh giá Kafka | P3 / Later | Chỉ khi có nhu cầu event streaming thực sự |

### Không nên làm ngay

- Không thêm Kafka chỉ để có thêm công nghệ trong đồ án.
- Không đưa tất cả dữ liệu vào Redis; Redis không thay thế MySQL.
- Không tạo index cho mọi cột.
- Không refactor toàn bộ backend cùng lúc với thay đổi nghiệp vụ.
- Không tự động merge tài khoản Google và email chỉ dựa trên chuỗi email.
- Không lưu OTP/password/token dạng plaintext.
- Không đánh dấu tính năng hoàn tất nếu chỉ mới viết code mà chưa test.

---

## 8. Definition of Done chung

Một task chỉ được đánh dấu hoàn thành khi:

1. Có thay đổi code/schema đúng yêu cầu.
2. Có xử lý lỗi và validate input.
3. Có test cho trường hợp thành công và thất bại.
4. Có migration an toàn nếu thay đổi database.
5. Có cập nhật tài liệu/API/ERD nếu cần.
6. Có kết quả test thực tế và commit SHA để đối chiếu.
7. Không làm hỏng các luồng game, AI, profile và authentication hiện có.

## 9. Thông tin review

- **Review gần nhất:** `f9300f5248b6a78e9219e467443404517757a883` — `review2`.
- **Phạm vi:** static review trên mã nguồn GitHub.
- **Giới hạn:** Không tự suy diễn runtime PASS nếu chưa chạy backend, MySQL, mobile hoặc test tích hợp.
- **Cập nhật tài liệu:** Sau mỗi đợt sửa, cập nhật trạng thái task, commit SHA, file liên quan và kết quả test.

## 10. Tiến độ triển khai sau review2 (30/11/2026)

### Stage 0 — PROFILE-REV-001 và DB-REV-003

- **PROFILE-REV-001 — Implemented; unit-tested:** `PUT /profile` hỗ trợ cập nhật một phần. Field bị bỏ qua không được đưa vào câu SQL; `avatar_url: null` mới xóa ảnh; chuỗi rỗng bị từ chối; request không có field hợp lệ trả lỗi. Unit test kiểm tra username-only, email-only, URL mới, xóa URL và request rỗng.
- **DB-REV-003 — MySQL verified:** `20261130_game_answer_pair_fk.sql` kiểm tra cặp trùng/orphan và xác minh cấu trúc index/FK thực tế, không chỉ dựa tên. Migration tái sử dụng index/FK tương đương mang tên khác; dừng nếu tên dự kiến đã bị dùng cho cấu trúc sai.
- **Test thực tế:** `backend/npm test` — 6 passed, 0 failed. `node --check` cho các file JavaScript liên quan và `git diff --check` thành công.
- **Commit triển khai:** `7b56354` — `fix: preserve avatar on partial profile updates and guard migration`.
- **MySQL integration thực tế:** Đã chạy trên MySQL 9.0.1 bằng các schema loopback tạm: schema mới và migration chạy lặp; dữ liệu legacy hợp lệ; index/FK tương đương tên khác; tên index/FK bị dùng sai cấu trúc; duplicate assignment; orphan answer; composite FK từ chối answer sai game; unique answer; transaction rollback. Kết quả 7/7 ca đạt. Tất cả schema `ai_millionaire_test_*` đã được dọn và xác nhận còn 0.
- **Commit migration/documentation:** `2c82982` — `fix: validate migration index and foreign key structure`.

### Stage 1 — Automated test nền tảng

- **Đã bổ sung unit tests với fake DB:** Auth đăng ký/đăng nhập và hash password; game start đủ/thiếu level, trả lời đúng/sai, timeout và rollback; AI retry 503, lưu batch và rollback batch trùng.
- **Kết quả:** `backend/npm test` — 18 passed, 0 failed; `node --check` cho các test mới và `git diff --check` thành công.
- **Commit triển khai:** `4212e7f` — `test: cover auth game and AI service workflows`.
- **MySQL integration test:** Theo chỉ dẫn của người dùng, không giữ file MySQL test trong repo. Các ca MySQL trên là kiểm chứng thủ công chạy bằng harness tạm đã xóa sau khi hoàn tất; không phải bộ test tự động tái chạy được.
- **Còn thiếu:** Transaction/locking dưới request đồng thời, HTTP E2E, full auth/game/AI integration và CI chưa xác minh; do đó Stage 1 vẫn chưa hoàn tất.

### Stage 2 — Authentication, Redis/Queue, DB index (implementation partial; 30/11/2026)

- Đã thêm schema và migration cho email verification, OAuth provider identities và OTP challenges. Migration chưa được chạy trên MySQL trong đợt này theo yêu cầu không thêm MySQL test.
- Đã thêm SMTP adapter, Google ID-token verifier, controller/routes, forgot/reset OTP, login gating, account-link safety, Google native sign-in UI và email OTP screens.
- Auth-only iteration trước đó có 19 unit tests đạt với fake DB/email. Sau khi thêm Redis/BullMQ và native profile-link UI, test không được chạy lại theo chỉ dẫn người dùng.
- Android JS bundle được tạo thành công trước đợt Redis/native linking này; chưa phải native development build và không phải xác nhận cho revision hiện tại.
- Cấu hình cần có: backend `SMTP_*`, `OTP_HASH_SECRET`, `GOOGLE_CLIENT_IDS`; mobile `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, iOS OAuth URL scheme và app identifiers. Native Google module cần development build cùng SHA-1/package ID đúng trên Google Cloud. Tham khảo [Expo Google authentication](https://docs.expo.dev/guides/google-authentication/) và [Google Sign-In Expo setup](https://react-native-google-signin.github.io/docs/setting-up/expo).
- Hạn chế còn lại: reset mật khẩu chưa thu hồi JWT stateless đã phát hành; SMTP delivery là at-least-once. Authentication DoD chưa hoàn tất.

- BullMQ đã được bổ sung cho OTP email, Redis rate limiter chia sẻ giữa instance; chạy backend và worker riêng (`npm start`, `npm run worker`). Cần cấu hình Redis, SMTP và key mã hóa OTP job trước khi các endpoint auth hoạt động.
- Thêm `20261130_query_indexes.sql` cùng index trong schema mới: `games(user_id, started_at)` cho lịch sử game và `questions(status, prize_level, difficulty)` cho chọn/đếm câu hỏi đã duyệt theo level. Đây là ứng viên theo truy vấn; chưa chạy EXPLAIN/benchmark hoặc migration trên DB thật.
- Không chạy automated test hoặc MySQL test trong đợt này theo chỉ dẫn người dùng; code chỉ được rà soát tĩnh.

### Roadmap chưa triển khai

- Kafka: **chưa triển khai**, hoãn đến khi có nhu cầu event streaming thực sự.
- EXPLAIN/benchmark index/query và migration verification: **chưa thực hiện**.
- SOLID/design patterns: adapters được tách riêng; repository abstraction, refactor rộng và kiểm tra behavior sau refactor còn thiếu.
