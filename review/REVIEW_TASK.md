# AI Millionaire — Review Task (Re-review 30/11/2026)

> Phạm vi: Đối chiếu mã nguồn nhánh `main` tại commit `4e3c3a0a9fbd7cca87061d36efbe40de820bb6c9` (30/11/2026) với các findings trong lần review trước.
>
> Quy ước:
> - **Fixed (static review):** Đã thấy thay đổi tương ứng trong mã nguồn; chưa đồng nghĩa đã test runtime.
> - **Partial:** Đã cải thiện nhưng còn khoảng trống cần xử lý.
> - **Open:** Vấn đề còn tồn tại theo mã nguồn đã đọc.
> - **Improvement:** Đề xuất nâng chất lượng, chưa khẳng định là lỗi.
> - Không đánh dấu PASS nếu chưa chạy kiểm thử thực tế.

## 1. Tổng quan kết quả re-review

### 1.1. Các vấn đề đã được khắc phục hoặc cải thiện

| Finding lần trước | Trạng thái hiện tại | Bằng chứng / ghi chú |
|---|---|---|
| Lưu batch câu hỏi AI không có transaction | **Fixed (static review)** | `ai-question.service.js` dùng transaction, commit và rollback cho batch |
| Retry Gemini không thống nhất | **Fixed (static review)** | Retry/backoff được tổ chức nhất quán hơn, giới hạn tối đa 5 lần |
| CORS mở mọi origin | **Fixed (static review)** | `app.js` dùng allowlist từ `CORS_ORIGINS` |
| Timer chỉ dựa vào client | **Fixed / improved** | Backend lưu mốc thời gian và kiểm tra timeout khi xử lý câu trả lời |
| Không kiểm tra câu hỏi approved trước khi tạo game | **Fixed / improved** | `startGame` kiểm tra dữ liệu theo level trước khi tạo game |
| Race condition approve/reject câu hỏi AI | **Fixed / improved** | UPDATE có điều kiện theo trạng thái và kiểm tra affectedRows |
| Thiếu unique cho câu trả lời game | **Implemented, migration conflict open** | Đã thêm unique `(game_id, question_id)`, nhưng schema và migration đang khai báo cùng index |

### 1.2. Những cải thiện tích cực khác

- Có rate limit cho một số endpoint nhạy cảm.
- Đăng ký có validation tốt hơn so với lần review trước.
- Upload avatar có kiểm tra chữ ký/định dạng file thay vì chỉ tin MIME type.
- Backend tiếp tục có cấu trúc routes/controllers/services/middleware tương đối rõ.
- Các truy vấn SQL đã đọc sử dụng parameterized query.
- Các luồng game quan trọng có transaction/row locking và kiểm tra quyền sở hữu.
- API AI được giới hạn cho người dùng có quyền phù hợp; quy trình câu hỏi AI theo hướng draft/review.

## 2. Findings còn mở — cần ưu tiên xử lý

### [P1] DB-REV-001 — Migration tạo unique index có thể bị trùng

- **Files:**
  - `backend/migrations/db.sql`
  - `backend/migrations/20261126_game_answer_unique.sql`
  - `database/ai_millionaire_game_answers.sql`
- **Hiện trạng:** Schema hiện tại đã khai báo unique index `unique_game_answer_question` trên `(game_id, question_id)`; migration riêng cũng thêm index cùng tên.
- **Rủi ro:** Nếu quy trình khởi tạo database chạy schema mới rồi chạy tiếp migration này, MySQL có thể báo duplicate key name.
- **Hướng xử lý:**
  1. Chọn rõ quy trình cho database mới và database đã tồn tại.
  2. Nếu schema mới đã có index thì không chạy migration thêm lần nữa; hoặc viết migration có kiểm tra index tồn tại trước khi tạo.
  3. Đồng bộ schema trong `database/` và `backend/migrations/`.
- **Kiểm thử:** Tạo DB mới từ schema; chạy toàn bộ migration theo đúng thứ tự; chạy lại migration theo chính sách idempotent đã chọn; xác nhận không lỗi và index chỉ tồn tại một lần.

### [P2] AI-REV-001 — Validation dữ liệu AI chưa chặt ở kiểu dữ liệu và độ dài

- **Files:** `backend/src/controllers/ai-question.controller.js`, `backend/src/services/ai-question.service.js`
- **Hiện trạng:** Đã có kiểm tra các trường đầu vào và cấu trúc câu hỏi AI tốt hơn. Tuy nhiên, việc ép kiểu như `Number(count)`/`Number(prize_level)` có thể chấp nhận input không đúng kiểu mong muốn; output AI vẫn cần kiểm tra nghiêm ngặt kiểu string, nội dung rỗng và giới hạn độ dài.
- **Ảnh hưởng:** Dữ liệu bất thường có thể lọt vào database hoặc làm tăng chi phí/thời gian xử lý.
- **Hướng xử lý:** Dùng schema validation; chỉ nhận đúng kiểu dữ liệu; giới hạn count, độ dài câu hỏi/đáp án/giải thích; validate option A-D và đáp án đúng; từ chối output sai thay vì tự chuyển đổi tùy tiện.
- **Kiểm thử:** count là chuỗi, số thập phân, số âm, quá giới hạn; question/options null hoặc number; chuỗi rỗng; nội dung quá dài; thiếu option; đáp án ngoài A-D.

### [P2] AUTH-REV-001 — Validation cập nhật hồ sơ người dùng chưa đầy đủ

- **File:** `backend/src/services/user.service.js`
- **Hiện trạng:** Hàm `updateUserProfile` kiểm tra user tồn tại và email trùng, nhưng cần bổ sung kiểm tra kiểu dữ liệu, định dạng, độ dài và chuẩn hóa username/email.
- **Hướng xử lý:** Validate tại API boundary; trim dữ liệu; chuẩn hóa email; giới hạn độ dài; xử lý duplicate key từ DB; chỉ cho phép cập nhật các field nằm trong allowlist.
- **Kiểm thử:** Email sai định dạng, username/email quá dài, giá trị null/số/object, email trùng và request cập nhật field không được phép.

### [P2] SEC-REV-001 — Rate limiter lưu bộ đếm trong memory

- **File:** `backend/src/middleware/rate-limit.middleware.js`
- **Hiện trạng:** Bộ đếm được lưu bằng `Map` trong tiến trình Node.js.
- **Ảnh hưởng:** Restart server sẽ xóa lịch sử; nhiều instance sẽ có quota riêng, không chia sẻ giới hạn.
- **Hướng xử lý:** Với demo một instance có thể chấp nhận tạm thời; nếu triển khai nhiều instance, dùng Redis hoặc shared store. Bổ sung dọn dữ liệu hết hạn để tránh Map tăng liên tục.
- **Kiểm thử:** Gửi vượt ngưỡng; restart server; chạy nhiều instance; xác nhận hành vi đúng với chính sách đã chọn.

### [P2] SEC-REV-002 — Giới hạn upload avatar 20 MB còn cao

- **File:** `backend/src/middleware/upload.middleware.js`
- **Hiện trạng:** Multer sử dụng memory storage và giới hạn file tối đa 20 MB; đã có kiểm tra chữ ký file.
- **Ảnh hưởng:** Nhiều upload đồng thời có thể tiêu tốn RAM đáng kể.
- **Hướng xử lý:** Hạ giới hạn dung lượng phù hợp avatar (ví dụ 2–5 MB); kiểm tra kích thước ảnh và dimension; cân nhắc stream hoặc lưu trữ ngoài nếu tải tăng.
- **Kiểm thử:** File vượt giới hạn, file giả MIME, file sai signature, ảnh kích thước quá lớn và nhiều upload đồng thời.

### [P2] DB-REV-002 — Chưa ràng buộc cặp game/question bằng khóa ngoại kép

- **Files:** `backend/migrations/db.sql`, bảng `game_answers` và `game_questions`
- **Hiện trạng:** `game_answers` có FK riêng tới game và question, cùng unique `(game_id, question_id)`; chưa có ràng buộc DB bảo đảm cặp này tồn tại trong `game_questions`.
- **Ảnh hưởng:** Database vẫn có thể nhận một câu hỏi hợp lệ nhưng không thuộc game tương ứng nếu có đường ghi dữ liệu bỏ qua service.
- **Hướng xử lý:** Cân nhắc composite FK từ `game_answers(game_id, question_id)` tới `game_questions(game_id, question_id)` sau khi xác nhận kiểu dữ liệu, unique key và thứ tự tạo bảng. Nếu không áp dụng, ghi rõ invariant được bảo vệ ở service và test.
- **Kiểm thử:** Thử insert answer với question không được gán cho game; DB phải từ chối hoặc service phải chặn trong mọi luồng ghi.

### [P1 — readiness] TEST-REV-001 — Chưa có bằng chứng test tự động

- **Files:** `backend/package.json` và toàn bộ backend/mobile
- **Hiện trạng:** Backend có script `node --test`, nhưng lần review này chưa tìm thấy test suite có ý nghĩa tương ứng và chưa chạy được test. Trạng thái CI/workflow cũng chưa cung cấp bằng chứng test pass.
- **Lưu ý:** Đây là thiếu bằng chứng kiểm thử, không phải bằng chứng chắc chắn ứng dụng có lỗi runtime.
- **Hướng xử lý:** Bổ sung test cho auth, AI generation/approval, start game, answer/timeout, lifelines, practice và profile. Mock Gemini và database khi cần; thêm integration test cho các transaction quan trọng.
- **Kiểm thử tối thiểu:** Chạy `npm test`; lưu kết quả; bổ sung test cho các case lỗi và request đồng thời.

## 3. Improvement — chưa phải lỗi xác nhận

### [P3] PERF-REV-001 — Đánh giá hiệu năng ORDER BY RAND()

- **Files:** `backend/src/services/game.service.js`, `backend/src/services/practice.service.js`
- **Hiện trạng:** Có sử dụng `ORDER BY RAND()` để chọn câu hỏi.
- **Đề xuất:** Benchmark với số lượng câu hỏi lớn trước khi thay đổi; cân nhắc chiến lược random và index phù hợp nếu có bằng chứng hiệu năng là vấn đề.

### [P3] DB-REV-003 — Rà soát index theo truy vấn thực tế

- **Phạm vi:** Các bảng game, questions, game_questions, game_answers, users và bảng lịch sử/thống kê.
- **Đề xuất:** Đối chiếu các truy vấn WHERE/JOIN/ORDER BY với index; dùng EXPLAIN trên dữ liệu đại diện; tránh thêm index chỉ dựa trên phỏng đoán.

## 4. Checklist xác minh sau khi sửa

- [ ] DB-REV-001: Tạo DB mới và chạy toàn bộ migration theo đúng quy trình; xác nhận không duplicate index.
- [ ] AI-REV-001: Test input sai kiểu, dữ liệu rỗng/quá dài và output AI không hợp lệ.
- [ ] AUTH-REV-001: Test cập nhật profile với email/username sai định dạng, quá dài, trùng và field không được phép.
- [ ] SEC-REV-001: Test rate limit, restart và nhiều instance (nếu deployment có nhiều instance).
- [ ] SEC-REV-002: Test file quá lớn, file giả định dạng và upload đồng thời.
- [ ] DB-REV-002: Test không thể ghi câu trả lời cho câu hỏi không thuộc game.
- [ ] TEST-REV-001: Bổ sung test suite và chạy `npm test`; ghi lại kết quả thực tế.
- [ ] E2E: register/login → start game → answer đúng/sai → lifelines → timeout → stop → history/detail/ranking.
- [ ] AI flow: generate → validate → draft → approve/reject → xuất hiện trong ngân hàng câu hỏi.
- [ ] Kiểm tra mobile: loading/error state, mất mạng, retry request, resume game và stale response.
- [ ] Đối chiếu ERD với schema thực tế: PK, FK, cardinality, unique và index.
- [ ] Chuẩn bị bằng chứng đồ án: use case, sequence, ERD, kiến trúc, ảnh giao diện, API test và bảng test case.

## 5. Thứ tự triển khai đề xuất

1. **DB-REV-001:** Sửa xung đột schema/migration trước để tránh lỗi khi cài đặt database.
2. **AI-REV-001:** Hoàn thiện validation đầu vào và output AI.
3. **AUTH-REV-001:** Hoàn thiện validation cập nhật profile.
4. **SEC-REV-002:** Hạ giới hạn upload avatar và bổ sung kiểm tra ảnh.
5. **DB-REV-002:** Tăng cường toàn vẹn quan hệ game/question ở DB hoặc chứng minh invariant bằng test.
6. **TEST-REV-001:** Viết và chạy test tự động cho các luồng nghiệp vụ quan trọng.
7. **SEC-REV-001:** Chuyển rate limiter sang shared store nếu cần chạy nhiều instance; nếu chỉ demo một instance, ghi rõ giới hạn triển khai.
8. **PERF-REV-001 / DB-REV-003:** Benchmark và tối ưu sau khi có số liệu.

## 6. Phạm vi và giới hạn lần review

- Đã thực hiện review tĩnh trên mã nguồn nhánh `main` tại commit nêu ở đầu tài liệu.
- Chưa chạy backend, mobile/Expo hoặc MySQL trong môi trường thực tế.
- Chưa xác nhận hành vi trên thiết bị Android/iOS.
- Chưa đánh dấu các mục là PASS khi chưa có kết quả test.
- Kết quả này là đánh giá mã nguồn tại commit đã nêu; nếu có commit mới, cần re-review phần thay đổi.

## 7. Nguồn mã chính đã kiểm tra

- [AI question controller](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/controllers/ai-question.controller.js)
- [AI question service](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/services/ai-question.service.js)
- [Game service](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/services/game.service.js)
- [App setup / CORS](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/app.js)
- [Rate limit middleware](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/middleware/rate-limit.middleware.js)
- [Upload middleware](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/middleware/upload.middleware.js)
- [User service](https://github.com/quachtandat/AI-millionaire/blob/main/backend/src/services/user.service.js)
- [Database schema](https://github.com/quachtandat/AI-millionaire/blob/main/backend/migrations/db.sql)
- [Game answer unique migration](https://github.com/quachtandat/AI-millionaire/blob/main/backend/migrations/20261126_game_answer_unique.sql)

## 8. Bộ tài liệu review

- [REVIEW_REPORT.md](REVIEW_REPORT.md)
- [FRONTEND_REVIEW.md](FRONTEND_REVIEW.md)
- [BACKEND_REVIEW.md](BACKEND_REVIEW.md)
- [DATABASE_REVIEW.md](DATABASE_REVIEW.md)
- [SECURITY_REVIEW.md](SECURITY_REVIEW.md)
- [TESTING_REVIEW.md](TESTING_REVIEW.md)
- [DEFENSE_PREPARATION.md](DEFENSE_PREPARATION.md)

## 9. Implementation follow-up (30/11/2026)

Đã áp dụng trong workspace hiện tại:

- **DB-REV-001:** Migration unique index kiểm tra index trước khi thêm; schema mới giữ index và migration có thể chạy sau schema hoặc chạy lại.
- **AI-REV-001:** API chỉ nhận `count`, `prize_level`, `category_id` dạng số nguyên JSON; output AI được kiểm tra kiểu string, giá trị rỗng, độ dài, đáp án A-D và option trùng.
- **AUTH-REV-001:** Profile được trim/chuẩn hóa email, kiểm tra kiểu, format và độ dài; API từ chối field ngoài allowlist; duplicate key được chuyển thành lỗi dễ hiểu.
- **SEC-REV-001:** Giới hạn hiện tại vẫn theo tiến trình đơn; ghi rõ trong `backend/DEPLOYMENT_NOTES.md` rằng triển khai nhiều instance cần shared store. Dọn entry hết hạn đã có trong middleware.
- **SEC-REV-002:** Giới hạn avatar giảm từ 20 MiB xuống 5 MiB. Middleware chưa giải mã ảnh để kiểm tra pixel dimensions.
- **DB-REV-002:** Schema thêm unique `(game_id, question_id)` vào `game_questions` và composite FK từ `game_answers`; migration cho database cũ nằm ở `20261130_game_answer_pair_fk.sql`.
- **TEST-REV-001:** Thêm unit tests cho validation AI/profile. `npm test` đã chạy: 5 passed, 0 failed. Chưa có bằng chứng cho E2E hoặc runtime MySQL.

Các mục cần xác minh trong môi trường có MySQL: tạo DB mới, chạy migrations theo thứ tự, chạy lại migrations, xác nhận unique/FK và kiểm tra xử lý dữ liệu orphan trước composite FK. E2E game/AI, kiểm tra upload thực tế, mobile/device và nhiều instance vẫn chưa chạy.
