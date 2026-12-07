# API nghiệp vụ NestJS

Mặc định `http://127.0.0.1:3000`. Ngoại trừ login và health, gửi `Authorization: Bearer <access_token>`. Admin có quyền toàn bộ; User chỉ thấy dữ liệu của mình. ID không thuộc quyền trả `404`. JSON không chứa filesystem path, hash mật khẩu hoặc token lưu trong DB.

Đã đối chiếu với phạm vi bản đầu: có 21 API v2 (6 tài khoản, 4 media, 6 pipeline/job, 5 kết quả/kiểm duyệt/bằng chứng/CSV). Profile OCR thực hiện tại chỉ nhận video với 5 crop; nhận diện ảnh đơn vẫn cần adapter/checkpoint riêng. Các API ảnh đã hỗ trợ detection/crop và kiểm duyệt thủ công.

## Tài khoản

- `POST /api/v2/auth/login`: `{email,password}` → `200 {access_token,token_type,expires_at}`.
- `POST /api/v2/auth/logout`: `204`; token bị thu hồi.
- `GET /api/v2/auth/me`: tài khoản hiện tại.
- `GET /api/v2/users?limit=50&offset=0`: Admin xem tài khoản.
- `POST /api/v2/users`: Admin gửi `{email,password,display_name,role}` → `201`. Mật khẩu tối thiểu 12 ký tự.
- `PATCH /api/v2/users/{id}`: Admin gửi các trường `display_name`, `role`, `is_active`, `password` cần thay đổi. Khóa/đổi mật khẩu thu hồi phiên. Không khóa hoặc hạ quyền Admin hoạt động cuối cùng.
- `GET /api/v2/system/health`: chỉ Admin. Những sự cố trước đây chỉ thấy trong log. Trả `ok`, `checked_at`, `worker_running`, `last_backup_at` và `issues[]`, mỗi mục gồm `code`, `severity` (`error`/`warning`), `subject` (tên camera hoặc pipeline), `detail`, `since`. Các `code`:
  - `WORKER_DOWN`: không tiến trình worker nào giữ khóa database, nên job và camera không chạy.
  - `CAMERA_DOWN`: camera 24/7 không có phiên nào quá 3 phút; `detail` là lỗi tự khởi động lại gần nhất (ví dụ `Unknown pipeline`) hoặc mã lỗi của phiên cuối.
  - `BACKUP_OVERDUE` (warning): bản `data/backups/*.dump` mới nhất cũ hơn 2 × `PLATE_BACKUP_HOURS`, hoặc chưa có bản nào. Đặt `PLATE_BACKUP_HOURS=0` nếu sao lưu ở nơi khác.
  - `PIPELINE_UNAVAILABLE`: pipeline `ready=false` (thiếu checkpoint, sai checksum, thiếu Python). Kết quả được nhớ 5 phút vì phải băm checkpoint.
  - `JOBS_WAITING` (warning): có job upload nằm hàng đợi quá `PLATE_HEALTH_QUEUE_MINUTES` phút (mặc định 30).
  - `DISK_LOW`: ổ dữ liệu dưới `PLATE_MIN_FREE_GB`.
  - `RESTART_NEEDED` (warning): `subject` là `api` hoặc `worker`. Tiến trình đó chạy code cũ hơn code trên máy: `dist/src` đã được build lại sau khi nó khởi động, hoặc (worker) Python trong `app/` đã đổi. So bằng dấu vân tay nội dung, nên build lại mà không đổi gì thì không báo. Chạy `start-all -Restart`.
  - `BUILD_NEEDED` (warning): file trong `src/` mới hơn bản build `dist/src` (code đã pull hoặc sửa nhưng chưa build); `since` là lúc file mới nhất được sửa. Chạy `start-all -Restart`. Không báo khi không có `src/` (chạy bằng image Docker).
  - `ALERTS_FAILING` (warning): cảnh báo watchlist không gửi ra ngoài được: bị bỏ trong 24 giờ qua, hoặc sau 10 phút vẫn chưa gửi được. Mỗi kênh một mục; `subject` là `telegram: <tên>` hoặc `webhook: <tên>`, `detail` là `N alert message(s) not delivered: <lỗi gần nhất>`.
- `GET /api/v2/system/storage`: chỉ Admin. Ổ đĩa (`free_bytes`, `total_bytes`), ngưỡng `min_free_bytes`, `low`, dung lượng video upload (`media_bytes`), bằng chứng live (`live_evidence_bytes`), bản ghi đệm (`recording_bytes`), các file upload trùng (`duplicates`) và hạn lưu cùng dung lượng bằng chứng của từng camera (`cameras`).
- `GET /api/v2/audit-logs`: chỉ Admin (user thường nhận `403`). **Nhật ký truy cập**, mới nhất trước, query `user_id`, `action` (khớp đúng như `auth.login`, hoặc tiền tố kết thúc bằng dấu chấm như `camera.`), `from`, `to`, phân trang. Mỗi dòng gồm `id`, `user_id`, `user_email`, `action`, `target_type`, `target_id`, `details`, `ip`, `created_at`.
  - Hành động được ghi:
    - `auth.login`, `auth.login_failed` (`details.email`, `reason`: `invalid` | `inactive` | `throttled`), `auth.logout`;
    - `user.create`, `user.update` (chỉ ghi tên các trường đã đổi);
    - `results.search` (chỉ khi có `plate`), `result.review`, `journey.view`, `job.export`. Không ghi mỗi lần tải chi tiết một kết quả (`GET /recognition-results/{id}`): các trang tự tải chi tiết của mọi dòng đang hiển thị, nên ghi lại sẽ làm nhật ký đầy những lượt xem không có chủ đích;
    - `camera.create|update|delete`, `session.start|stop|delete`, `watchlist.add|update|delete`, `media.update|delete`, `job.delete`;
    - `notification.link_requested`, `notification.link` (worker ghi khi chat Telegram gửi đúng mã), `notification.create|update|delete|test`.
  - Không ghi mật khẩu, token hay các request tải ảnh/video. Lỗi khi ghi log không làm hỏng request. Worker xóa dòng cũ hơn `PLATE_AUDIT_RETENTION_DAYS` (mặc định 365).
- Biển số do người dùng gõ (watchlist, sửa khi review, tìm kiếm) được chuẩn hóa: chữ hoa, bỏ khoảng trắng, `-` và `.`.

## Media

- `POST /api/v2/media`: multipart `file` → `201` với `media_id` (cùng giá trị `id`) và metadata. Chỉ JPG/PNG/MP4/AVI/MOV; kiểm tra giải mã thực, tối đa `PLATE_MAX_UPLOAD_MIB` (mặc định 500), ảnh tối đa 25 megapixels. File không đọc được trả `422`; môi trường kiểm tra file chưa sẵn sàng trả `503`.
- `POST /api/v2/media?reuse=true`: nếu chính người dùng đã upload đúng file này (cùng sha256) thì trả media cũ kèm `duplicate: true` và bỏ bản mới; không có `reuse` thì luôn tạo media mới. Ổ chứa dữ liệu còn dưới `PLATE_MIN_FREE_GB` thì trả `507`.
- `GET /api/v2/media?limit=50&offset=0`: nguồn theo phạm vi quyền.
- `PATCH /api/v2/media/{id}`: `{recorded_at?, location?}`: video được quay **lúc nào** (giờ của khung hình đầu tiên, ISO 8601 có múi giờ, ví dụ `2026-03-01T11:00:00-03:00` theo giờ Brasília) và **ở đâu** (cùng dạng `location` của camera); `null` để xóa. Có `recorded_at` thì kết quả của lần nhận diện mới nhất được đưa vào hành trình biển số. Response của media luôn có `recorded_at` và `location`.
- `GET /api/v2/media/{id}/content`: file gốc, MIME theo nội dung đã kiểm tra. Hỗ trợ header `Range` để đọc từng phần (`206`); khoảng byte ngoài file trả `416` với JSON lỗi và `Content-Range: bytes */<size>`.
- `DELETE /api/v2/media/{id}`: `204`; `409` nếu còn job tham chiếu.

## Pipeline và job

- `GET /api/v2/pipelines`: các profile server cho phép, `task=prepare|recognize`, `media_types`, phiên bản và `ready`; không nhận đường dẫn model từ client. `live=true` nếu profile chạy được cho camera live (OCR joint 5 frame); `aliases` là các id cũ của profile đã đổi tên, mà `auto_settings.pipeline_id` của camera có thể vẫn đang lưu. Model của một camera là `auto_settings.pipeline_id`: dùng khi tự bật lại (24/7) và khi giao diện bật phiên. Profile Kaggle joint-frame chỉ nhận video; prepare nhận ảnh/video không cần OCR.
- `POST /api/v2/recognition-jobs`: `{media_id,pipeline_id,input_mode}` → `202 {job_id,status,status_url}`. `input_mode` mặc định `scene`; `plate_crop` chỉ áp dụng ảnh.
- `GET /api/v2/recognition-jobs`: lọc `origin` (`upload` mặc định, `live`, `all`), `media_id`, `live_session_id`, `status`, `created_from`, `created_to`, phân trang.
- `GET /api/v2/recognition-jobs/{id}`: trạng thái `queued|running|succeeded|failed`, stage, `pipeline_task`, thống kê, lỗi an toàn.
  - `progress`: số liệu của bước đang chạy, cập nhật khoảng 2 s một lần; `null` khi chưa có hoặc đã xong.
    - `detection_tracking`: `{step:"tracking", decoded_frames, expected_frames, sampled_frames, candidates, active_tracks, rejected}`, rồi `{step:"exporting_crops", candidates}`;
    - `recognition`: `{done, total}` (số track đã OCR trên tổng).
- `GET /api/v2/recognition-jobs/{id}/results`: các lần xuất hiện; `409` nếu chưa succeeded.
- `DELETE /api/v2/recognition-jobs/{id}`: xóa job kết thúc và bằng chứng phát sinh, giữ source; job chưa kết thúc trả `409`.

Tạo job mới trên cùng `media_id` để chạy lại. Mỗi job đóng băng cấu hình/checksum. `statistics` chỉ có dữ liệu quan sát, không suy ra % tiến độ hoặc accuracy. Video có `decoded_frames`, `selected_frames`, `accepted_tracks`, `rejected_tracks` và `frame_gate` (số frame ứng viên, frame chạy YOLO, frame bị bỏ vì nghi trống). Job OCR joint có thêm `vehicle_groups`: gợi ý gộp các track nhiều khả năng cùng một xe (text lệch ≤ 1 ký tự, cách ≤ 3 giây), gồm `plate_text`, `track_ids`, `variants`, `confidence`, `first_seen`, `last_seen`; không thay đổi kết quả hay trạng thái kiểm duyệt. Không phát hiện biển số vẫn succeeded với danh sách rỗng.

Job prepare có `job_kind=detect_only`; kết quả có `machine_status=not_run`, `machine_text=null`, `agreement_count=0`, predictions rỗng. Job succeeded chỉ xác nhận bằng chứng đã được xử lý/lưu. Có thể nhập biển số thủ công bằng `correct` mà không cần OCR. Job extraction v1 không truy cập qua hợp đồng prepare.

Job Kaggle joint-frame lưu `recognition_method=joint_multiframe`, `agreement_count=null`. Detail trả `predictions[]` ở cấp kết quả với `detection_ids` theo đúng thứ tự 5 input và `frame_weights` nếu có. Mỗi detection vẫn giữ crop/keyframe, nhưng không có prediction từng crop được tạo giả. `ocr_score` luôn `null` vì model không có xác suất đã hiệu chuẩn. Trường `decoding` của prediction joint gồm `decoder` (mặc định `beam_filter`), `beam_width`, `use_tta`, `plate_text`, `greedy_text`, `format_valid` (khớp `LLLDDDD`/`LLLDLDD`), `greedy_symbol_confidence`, `beam_log_score`, `beam_confidence_proxy`; các điểm này chỉ dùng xếp hạng/ưu tiên kiểm duyệt (notebook lọc ở 0.80), không phải xác suất đúng. Từ 27/11/2026 `decoding` có thêm `candidates`: tối đa 5 cách đọc mà bộ giải mã đã cân nhắc, `[{text, probability}]`, cách đọc được chọn (`plate_text`) đứng đầu; `probability` là phần xác suất của cách đọc đó trong beam (softmax điểm các beam), dùng để xếp hạng chứ chưa hiệu chỉnh. Bộ giải mã `greedy` trả danh sách rỗng; kết quả cũ không có khóa này. Các cách đọc khác từ 2% trở lên (tối đa 4) được lưu vào bảng `plate_candidates` để tìm gần đúng, xếp hạng và cảnh báo watchlist; kết quả chính vẫn là `plate_text`. Prediction từng crop và dữ liệu cũ có `decoding=null`. Gửi ảnh đơn vào profile này trả `422`.

## Kết quả

- `GET /api/v2/recognition-results`: query `plate`, `match` (`exact` mặc định, `contains`, `fuzzy`, `similar`), `min_crop_width` (chỉ lấy kết quả có độ rộng crop trung bình từ N px), `order` (`time` mặc định, mới nhất trước; `confidence`: kết quả live tin cậy cao nhất trước, dùng cho hàng đợi duyệt), `origin` (`upload`/`live`), `media_id`, `stream_source_id`, `live_session_id`, `review_status`, `confidence_status`, `exclude_duplicates`, `uploaded_from`, `uploaded_to`, `captured_from`, `captured_to`, phân trang.
  - `plate` được chuẩn hóa: chữ hoa, bỏ khoảng trắng, `-` và `.` (`43A-123.45` thành `43A12345`). `exact` khớp chính xác và không tự thay `O/0`.
  - `match=fuzzy` dùng cho biển bị OCR đọc sai: trước khi so, gộp các ký tự dễ nhầm (`O/D/Q` thành `0`, `I/L` thành `1`, `Z` thành `2`, `S` thành `5`, `B` thành `8`, `G` thành `6`), và với biển 7 ký tự coi chữ `A`–`J` ở vị trí 5 là chữ số `0`–`9` (luật đổi biển cũ `ABC1234` sang Mercosul `ABC1C34` của Brazil, nên hai biển của cùng một xe khớp nhau), rồi cho phép lệch 1 ký tự với biển 5–7 ký tự, 2 ký tự với biển từ 8 ký tự; biển dưới 5 ký tự phải khớp đúng. Ngoài ra còn ra cả kết quả **chưa duyệt** mà model đã cân nhắc biển cần tìm như một cách đọc khác (`plate_candidates`), kể cả khi cách đọc chính lệch nhiều ký tự.
    - Mỗi kết quả có:
      - `match_reason`: `same` (đúng biển, hoặc biển kia của cùng xe theo luật Mercosul), `alternative` (model cân nhắc biển này, xác suất ở `match_probability`), `confusable` (lệch 1 ký tự thuộc cặp hai model OCR hay nhầm, ví dụ `6/8`, `H/M`, `B/D`; danh sách đo trên ICPR, xem `src/results/confusions.ts`), `near` (gần đúng khác);
      - `match_score`: 0 với `same`, `1 - match_probability` với `alternative`, 1,5 với `confusable`, 2 với `near`; kết quả xếp theo `match_score` tăng dần, rồi `match_distance`, rồi theo thời gian;
      - `match_distance`: số ký tự khác so với chuỗi gõ, tính trên text gốc;
      - `match_probability`: chỉ có khi `match_reason=alternative`, còn lại `null`.
    - Thứ tự này dựa trên số đo: trong các kết quả gần đúng không trùng hẳn trên ICPR, 77% kết quả đúng là cách đọc khác của model, so với 5% kết quả sai (docs/EVALUATION.md, mục "Tìm kiếm xấp xỉ").
  - `match=similar` (**tìm xấp xỉ theo ký tự dễ nhầm**):
    - Ra biển cần tìm và các cách đọc đổi đúng 1 ký tự sang ký tự model hay nhầm nhất với nó, cộng biển cũ ↔ Mercosul của cùng xe (tính 0 ký tự). Biển dưới 5 ký tự chỉ khớp chính xác.
    - Bảng 15 cặp (`src/results/lookalikes.ts`), đo trên ICPR và trên camera Balneário Camboriú: `6/8`, `I/T`, `H/M`, `B/D`, `V/Y`, `C/E`, `B/R`, `0/8`, `O/Q`, `Q/U`, `1/3`, `4/6`, `H/N`, `8/9`, `V/W` (docs/EVALUATION.md, mục "Bảng 15 cặp ký tự dễ nhầm").
    - Biển đúng mẫu Brazil chỉ sinh cách đọc đúng mẫu.
    - Kết quả xếp theo `match_distance` (0: biển cần tìm hoặc dạng kia của nó, 1: một ký tự), rồi theo thời gian.
    - Mỗi kết quả có `match_changes`: `[{index, from, to, rank, mercosul}]`. `rank` là hạng của cặp (1 = nhầm nhiều nhất); `mercosul: true` là dạng biển kia của cùng xe, không tính là ký tự đổi.
  - Với video/ảnh upload: dùng job v2 prepare/recognize succeeded mới nhất theo thời điểm tạo và ID của mỗi nguồn; job queued/failed hoặc extraction v1 không che kết quả v2 succeeded cũ.
  - Với live: mọi track đều được tính.
  - Kết quả có `origin`, `captured_from/to`, `confidence` (điểm tin cậy của track live, `null` với upload), `confidence_status`, `duplicate_of_job_id`, `sighting_id`; sắp xếp theo giờ chụp (live) hoặc giờ upload.
  - `group_by=sighting`: mỗi lượt xuất hiện một dòng (ưu tiên track đã review, rồi track có confidence cao nhất), kèm `sighting_count`, `first_seen`, `last_seen`. Kết quả upload không gộp.
- `GET /api/v2/sightings/{id}/results`: các track của một lượt xuất hiện, theo thời gian.
- `GET /api/v2/plates/{plate}/similar`: **các cách đọc khác của một biển** ("Có thể đọc thành"), và cách nào đã được đọc trong một camera hoặc một video.
  - Query (phạm vi đếm lượt đọc):
    - `stream_source_id`: chỉ một camera;
    - `job_id`: chỉ một lần xử lý video (kể cả lần cũ);
    - `captured_from`, `captured_to`;
    - `result_id`: một lượt đọc của biển. Các cách đọc model đã cân nhắc cho lượt đó (`plate_candidates`, từ 2%) đứng đầu. Lời gọi có `result_id` không ghi nhật ký tìm kiếm.
  - Trả về:
    - `exact`: biển cần tìm (gộp cả dạng biển cũ/Mercosul), gồm `reads` (0 nếu chưa thấy), `last_seen`, `result_id`, `primary_detection_id`;
    - `variants[]`: các cách đọc khác. Cách đọc của model (`source: "model"`, kèm `probability`) đứng trước, rồi cách đọc theo bảng 15 cặp (`source: "lookalike"`, cặp nhầm nhiều nhất trước). Mỗi mục có `plate`, `changes`, `rank`, `reads`, `last_seen`, `result_id`, `primary_detection_id`;
    - `spellings`: mọi cách viết đã tra, cả hai dạng biển, để giao diện nhận ra ngay biển mới đến realtime;
    - `pairs`: bảng 15 cặp (`pair`, `rank`, `icpr`, `camera`);
    - `reading` (chỉ khi có `result_id`): model chắc đến đâu ở từng ký tự của lượt đọc đó, `null` với lượt đọc trước 03/12/2026 (chưa chấm từng ký tự):
      - `plate`: biển model đã đọc, gốc của các ứng viên;
      - `scores`: xác suất từng ký tự của `plate`, theo thứ tự;
      - `positions`: các ký tự dưới 90% (tối đa 3, kém chắc nhất), theo thứ tự trên biển. Mỗi mục có `index` (0 = ký tự đầu) và `options`: tối đa 3 ký tự có khả năng nhất (`char`, `probability`), luôn có ký tự đã đọc. `[]` khi mọi ký tự đều chắc;
    - `candidates` (**ứng viên biển mờ**): mọi tổ hợp các lựa chọn của những ký tự chưa chắc, các ký tự khác giữ như đã đọc. Biển máy đọc luôn đứng đầu (đúng dạng đã đọc), vì đó là cách đọc bộ giải mã chọn trên cả 5 frame, kể cả khi điểm riêng của một ký tự nghiêng về lựa chọn khác; các biển còn lại khả năng cao trước. `probability` là tích xác suất các ký tự (hai dạng biển cũ/Mercosul của một xe được cộng chung). 1–2 ký tự chưa chắc thì liệt kê hết (3 hoặc 9), 3 ký tự thì 10 trong 27: biển máy đọc và 9 tổ hợp có khả năng nhất còn lại. Giao diện chỉ hiện thứ tự, không hiện `probability`. Mỗi mục có `plate`, `probability`, `changes` và lượt đọc trong phạm vi như `variants` (`reads`, `last_seen`, `result_id`, `primary_detection_id`, `start_seconds`). Ứng viên không đưa vào `spellings`;
    - `candidate_total`: số tổ hợp trước khi lấy 10 (27 khi có 3 ký tự chưa chắc).
  - Chỉ tính kết quả user được xem; bỏ kết quả đã duyệt là `rejected` hoặc `unreadable`. Không có `job_id` thì video upload chỉ tính lần xử lý mới nhất.
  - Nhật ký ghi `results.search` (`match: "similar"`) một lần cho mỗi biển và mỗi user trong 10 phút, vì trang tải lại khi có biển mới.
- `GET /api/v2/plates/{plate}/journey`: **hành trình** của một biển qua các camera live và các video upload đã khai thời điểm quay, query `match` (`exact` | `fuzzy` | `similar`), `sources` (`all` mặc định | `live` | `upload`), `captured_from`, `captured_to`, `limit` (1–1000, mặc định 500).
  - `points`: mỗi lượt xuất hiện (sighting) là một điểm, theo `first_seen`. Mỗi điểm gồm `source` (`live` | `upload`), `camera` (`id`, `name`, `kind` = `camera` | `upload`, `location`; với video upload là id và tên file video), `first_seen`, `last_seen`, `reads` (số track), `plate`, `result_id` và `primary_detection_id` để mở bằng chứng, `confidence_status`, `review_status`, `match_distance`, `match_reason` và `match_probability` (như trang tìm kiếm, `null` khi `match=exact`). Khi `match=fuzzy`, mỗi lượt lấy kết quả đại diện có `match_score` thấp nhất. Chỉ tính kết quả user được xem, bỏ kết quả đã review `rejected` hoặc `unreadable`; text đã sửa khi review được dùng thay text máy.
  - `legs[i]` nối `points[i]` với `points[i+1]`, gồm `gap_seconds` (từ lúc rời camera trước đến lúc tới camera sau), `distance_m` (đường chim bay, `null` nếu một camera chưa có vị trí), `speed_kmh`. `implausible=true` kèm `reasons`: `too_fast` khi vượt `PLATE_JOURNEY_MAX_KMH` (mặc định 150), `overlap` khi hai camera khác nhau thấy biển cùng lúc (hai xe trùng biển hoặc đọc sai).
  - `summary`: `sightings`, `cameras`, `first_seen`, `last_seen`, `plates` (các biển đã gộp khi `fuzzy`), `implausible_legs`, `max_speed_kmh`, `truncated` (còn điểm sau `limit`), `undated_upload_results` (số kết quả khớp nằm trong video chưa có `recorded_at` nên bị bỏ ra).
  - Video upload: dùng lần nhận diện thành công mới nhất của mỗi video; giờ của kết quả là `recorded_at + start_seconds` (đến `end_seconds`); các kết quả của cùng video cách nhau không quá `PLATE_LIVE_SIGHTING_MINUTES` gộp thành một điểm. Cùng một file upload nhiều lần (trùng `sha256`) chỉ tính bản upload mới nhất. Video chưa khai `recorded_at` không vào hành trình (đếm trong `undated_upload_results`).
- `GET /api/v2/recognition-results/{id}`: dự đoán tổng hợp, từng crop/prediction, URL bằng chứng và lịch sử review.
- `GET /api/v2/detections/{id}/artifacts/{kind}`: `crop|frame|enhanced`. Loại bằng chứng không tồn tại trả `404`; MIME theo file. Nhánh enhanced chỉ có khi thực sự được model/worker hỗ trợ, không sinh giả.
- `POST /api/v2/recognition-results/{id}/reviews`: `201`. Ví dụ:

```json
{"action":"correct","corrected_text":"ABC-1234","note":"Đối chiếu keyframe nguồn","expected_revision":0}
```

Action `confirm` chấp nhận text máy; `correct` bắt buộc text mới, chỉ gồm chữ và số (khoảng trắng, dấu chấm, gạch nối bị bỏ; ký tự khác trả `422`); `unreadable`/`reject` xóa text hiệu lực khỏi tra cứu theo biển số. Review không sửa machine_text hoặc OCR prediction. `expected_revision` cũ trả `409`, client tải lại trước khi sửa tiếp. Kết quả mới có `review_status=pending`; không tự duyệt theo confidence.

- `GET /api/v2/recognition-jobs/{id}/export?format=csv`: CSV UTF-8 BOM, có text máy, text hiệu lực, trạng thái và frame/timestamp. Cell có tiền tố công thức được escape để mở an toàn trong spreadsheet.

## Live (YouTube)

- `POST /api/v2/stream-sources`: `{name,url,exclude_zones?}` → `201`.
  - `url` phải là link YouTube.
  - **Camera IP** (owner hoặc admin): `{name,source_type:"rtsp",url,exclude_zones?}`, với `url` là `rtsp://` hoặc `rtsps://`, có thể kèm `user:mật-khẩu@`. Mọi response đều trả `url` đã che mật khẩu (`rtsp://user:***@host/...`); sự kiện và `error_message` cũng được che. Camera không có `embed_url`; xem bằng snapshot.
  - **Camera demo** (chỉ admin): `{name,source_type:"file",path,exclude_zones?}`. `path` là file video (`.mp4`, `.mov`, `.mkv`, `.avi`, `.webm`) nằm trong `PLATE_DATA_DIR/demo-videos/`; đường dẫn ra ngoài thư mục đó hoặc file không tồn tại trả `422`, user thường trả `403`. Phiên phát lại video theo vòng lặp với tốc độ thật; camera không có `embed_url`.
  - **Phát lại video upload như livestream** (owner của video hoặc admin): `{name,source_type:"media",media_id,loop?,exclude_zones?,location?}`. Chỉ nhận video (`422` với ảnh; video của người khác `404`). Worker phát file theo đúng tốc độ khung hình qua **cùng pipeline với luồng live** (lọc khung, phát hiện, bám vết, chọn 5 crop, OCR, SSE, watchlist, lịch sử, hành trình). `loop=false` (mặc định): phát một lần, hết video thì phiên kết thúc (`ended`). `loop=true`: phát lặp như camera demo. Khi phát một lần và video đã khai `recorded_at`, giờ của track là `recorded_at` + vị trí trong video (`capture_clock=recorded`); nếu không thì là giờ lúc phát. Không truyền `location` thì camera lấy vị trí đã khai của video. Response có `media_id`, `replay_loop`. Video đang được camera phát lại không xóa được (`409`). Chức năng xử lý video upload theo lô (`POST /recognition-jobs`) không đổi; hai cách cho ra hai nhóm kết quả riêng.
  - `location` (tùy chọn, mọi loại camera): `{latitude, longitude, name?, heading?}` theo WGS84, `heading` là hướng camera quay (0–359°). Response luôn có `location`, là `null` khi chưa đặt.
  - `exclude_zones` gồm tối đa 16 hình chữ nhật `[x1,y1,x2,y2]` chuẩn hóa 0..1; detection có tâm nằm trong vùng bị bỏ.
  - `detect_roi` (tùy chọn, mọi loại camera): **vùng nhận diện** `[x1,y1,x2,y2]` chuẩn hóa 0..1, mỗi chiều tối thiểu 0,1; `null` là cả khung. Detector chỉ chạy trên vùng này: ảnh vùng được đưa vào mô hình ở cùng kích thước đầu vào (`imgsz`), nên được phóng to và biển nhỏ ở các làn gần camera dễ phát hiện hơn. Box được đổi lại về tọa độ toàn khung; bám vết, chọn crop và OCR vẫn dùng khung gốc. `exclude_zones` vẫn lọc theo tọa độ toàn khung. Áp dụng từ phiên kế tiếp (sao vào `settings` của phiên, kể cả phiên tự bật lại). `stats.stages.detect.roi` cho biết phiên có dùng vùng nhận diện.
- `GET /api/v2/demo-videos` (admin): `{items:[{path,size_bytes}]}`, các video dùng được cho camera demo.
- `GET /api/v2/stream-sources`, `GET /api/v2/stream-sources/{id}`: camera của mình (admin thấy tất cả), kèm `active_session`. Camera 24/7 đang chờ vì các phiên gần đây kết thúc sớm (dưới 2 phút, lùi 1, 2, 4… tới 30 phút; phiên bị dừng có chủ ý không tính) có `auto_restart_at` là lúc worker sẽ bật phiên kế tiếp; các trường hợp khác là `null`.
- **Video của kết quả:**
  - `GET /api/v2/recognition-results/{id}/video-info` → `{available, kind, url, first_seen_offset, captured_from, captured_to}`. `kind`:
    - `clip`: clip lưu cùng track;
    - `recording`: cắt từ bản ghi đệm của camera, còn trong `PLATE_LIVE_RECORD_MINUTES`;
    - `media`: video upload, `url` là `/media/{id}/content`;
    - `demo`: track của camera demo; cắt từ video demo khi mở lần đầu (vài giây), sau đó lấy từ cache;
    - `none`: không còn video.
  - `GET /api/v2/recognition-results/{id}/video` → `video/mp4` (hỗ trợ Range). Header `X-Plate-First-Seen-Seconds` cho biết giây biển xuất hiện trong video. Hết thời gian giữ thì `404`. Nhận cả `?asset_token=` để dùng trực tiếp trong `<video src>`.
- **Bản ghi camera:**
  - `GET /api/v2/stream-sources/{id}/recording/coverage` → `{items:[{from,to}]}`, các khoảng còn bản ghi.
  - `GET /api/v2/stream-sources/{id}/recording?from=ISO&to=ISO` (tối đa 600 s) → `video/mp4`. Sai khoảng thời gian trả `400`, không còn bản ghi trả `404`.
- `PATCH /api/v2/stream-sources/{id}`: `url` (chỉ camera RTSP, để đổi mật khẩu; loại khác trả `422`), `name`, `exclude_zones`, `always_on`, `auto_settings` (`{pipeline_id, min_confidence?, max_track_seconds?, max_height?}`; `always_on` cần `pipeline_id` của profile joint; `pipeline_id` không tồn tại trả `422`), `keyframe_retention_hours`, `track_retention_days` (`null` là giữ mãi), `location` (`null` để xóa vị trí), `detect_roi` (`null` để bỏ vùng nhận diện). Áp dụng từ phiên kế tiếp.
  - Camera phát lại video upload còn đổi được `loop` (`true`/`false`); loại camera khác gửi `loop` trả `422`.
- `DELETE /api/v2/stream-sources/{id}`: `204`; camera đã có phiên trả `409`.
- `POST /api/v2/stream-sources/{id}/sessions`: `{pipeline_id,min_confidence?,max_track_seconds?,max_height?}` → `202`, phiên `queued`. `min_confidence` mặc định 0.85 (precision khoảng 87% trên ICPR; 0.96 cho 96% nhưng camera live gần như không có track `readable`, xem [EVALUATION.md](EVALUATION.md#kết-quả-hiệu-chỉnh-offline-trên-icpr-26102026)). `max_height` là 480, 720 hoặc 1080 (mặc định).
  - Chỉ profile `five_frame_joint`, nếu không thì trả `422`.
  - Camera đang có phiên hoạt động trả `409`; pipeline chưa sẵn sàng trả `503`.
- `GET /api/v2/live-sessions`: lọc `stream_source_id`, `status`, phân trang.
- `GET /api/v2/live-sessions/{id}`: `status`, `settings`, `stats`, `stats_at`, `tracks_count`, `error_code`, `results_url`.
  - Trạng thái: `queued`, `starting`, `running`, `reconnecting`, `stopping`, `stopped`, `ended`, `failed`, `interrupted`.
- `DELETE /api/v2/live-sessions/{id}`: `204`, xóa phiên đã kết thúc cùng track, bằng chứng và lịch sử; phiên đang hoạt động trả `409`.
- `POST /api/v2/live-sessions/{id}/stop`: `202`. Dừng phiên cũng tắt `always_on` của camera.
  - Phiên `queued` dừng ngay; phiên đang chạy chốt và OCR các track đang mở rồi chuyển `stopped`.
  - Phiên đã kết thúc trả `409`.
- `GET /api/v2/live-sessions/{id}/events`: lịch sử bền vững theo `id` tăng dần (`status`, `error`, `track_rejected`, `track`, `alert`).
- **Xem camera dạng video:**
  - `GET /api/v2/stream-sources/{id}/live-view` cho biết cách hiển thị camera:
    - Camera demo và camera phát lại video upload trả `kind: "demo"` kèm `loop` (`false` khi video chỉ phát một lần); `GET /stream-sources/{id}/demo-video` trả chính file video đó (hỗ trợ `Range`).
    - `{kind:"hls", url, delay_seconds}`: camera RTSP đang có phiên. `url` là playlist HLS lấy từ bản ghi đệm, chạy sau camera khoảng `delay_seconds` (thường 15–25 s).
    - `{kind:"demo", url, duration, position_seconds, position_at}`: camera demo. Phát file `url` theo vòng lặp tại `(position_seconds + (now − position_at)) mod duration`, khớp với vị trí nhận diện vừa báo.
    - `{kind:"youtube", embed_url}`: dùng trình phát YouTube.
    - `{kind:"snapshot"}`: chưa có video (camera không chạy, chưa ghi được đoạn nào, hoặc tắt ghi hình); dùng `snapshot`.
  - `GET /api/v2/stream-sources/{id}/live.m3u8`: playlist HLS gồm 6 đoạn 10 s mới nhất của phiên gần nhất; phiên đã kết thúc có `#EXT-X-ENDLIST`; chưa có đoạn nào thì `404`.
  - `GET /api/v2/stream-sources/{id}/live/{session}/{epoch}/{nnnnnn}.ts`: một đoạn MPEG-TS. API chuyển đoạn MP4 của bản ghi sang TS khi được gọi (không mã hóa lại) và cache 1 giờ. Chỉ phục vụ đoạn đã đóng.
  - `GET /api/v2/stream-sources/{id}/demo-video`: file video của camera demo (hỗ trợ Range).
  - Ba endpoint trên nhận `?asset_token=` cho trình phát không gửi được header; playlist tải bằng `?asset_token=` sẽ gắn token đó vào URL các đoạn.
- `GET /api/v2/stream-sources/{id}/snapshot`: keyframe mới nhất của camera (JPEG), để vẽ `exclude_zones` theo tọa độ chuẩn hóa trên khung hình thật. Camera chưa có track trả `204` (không có nội dung).
- Camera trả về có thêm `video_id` và `embed_url` (`https://www.youtube-nocookie.com/embed/{id}`) để nhúng trình phát cạnh danh sách biển số. Trình phát chạy lệch nhận diện vài giây. Link kênh (`/@x/live`) có `embed_url=null`.

### Sự kiện real-time (SSE)

`GET /api/v2/live-events/stream` trả `text/event-stream`. Query:
- `live_session_id` hoặc `stream_source_id` để lọc; không lọc thì nhận mọi phiên mình xem được (admin xem tất cả);
- `after` để phát lại sự kiện sau id đó (`after=0` là từ đầu). Header `Last-Event-ID` được ưu tiên hơn `after`.

Không có con trỏ thì stream bắt đầu từ thời điểm kết nối.

Các loại sự kiện:
- **Sự kiện bền vững** (có `id:`): `status`, `error`, `track_rejected`, `track`, `alert`. `data` có dạng `{live_session_id, stream_source_id, created_at, payload}`.
  - `track`: payload gồm `job_id`, `result_id`, `track`, `text`, `confidence_status`, `confidence`, `captured_from/to`, `start_seconds` (giây kể từ đầu luồng hoặc đầu video phát lại; camera phát lại video hiển thị vị trí này), `duplicate_of_job_id` và `detection_ids` (5 id; crop tải ở `/detections/{id}/artifacts/crop`).
  - `alert`: biển đọc được khớp watchlist: giống hệt sau khi gộp ký tự dễ nhầm và luật Mercosul (như `match=fuzzy`), hoặc lệch 1 ký tự khi biển dài ít nhất 5 ký tự; hoặc model cân nhắc biển theo dõi như một cách đọc khác với xác suất từ `PLATE_ALERT_ALTERNATIVE_MIN` (mặc định 0,3; đặt `1` để tắt). Payload gồm `watch_plate`, `plate`, `distance`, `match_reason`, `match_probability` (như trang tìm kiếm), `priority`, `reason`, `note`, `shared`, `job_id`, `result_id`, `stream_source_id`, `confidence_status`, `captured_from`, `owner_id` (người nhận) và `watchlist_owner_id` (người đặt mục). Mỗi người nhận một sự kiện riêng và chỉ người đó thấy, kể cả khi người đó là admin.
- **`session`** (không có id): dạng `GET /live-sessions/{id}`, gửi khi kết nối (các phiên đang hoạt động, hoặc phiên được lọc) và mỗi khi phiên đổi trạng thái hoặc stats.
- **`end`**: stream lọc theo `live_session_id` gửi `end` rồi đóng sau trạng thái kết thúc của phiên.
- **`trace`** (không có id, không lưu, không phát lại): từng track đi qua pipeline thế nào, để giao diện hiển thị quá trình xử lý. `data` cùng dạng `{live_session_id, stream_source_id, created_at, payload}`, với `payload.stage`:
  - `track_rejected`: bước chọn crop bỏ track: `track_id`, `reason` (`fewer_than_five_valid_frames`…), `observations` (số lần detector thấy biển), `seconds`;
  - `track_ocr`: track đã chốt và OCR: `track`, `observations`, `seconds`, `frames` (số crop), `text`, `confidence`, `status`, `threshold`, `duplicate_of`, `ocr_ms`, `queued_ms` (thời gian track chờ luồng OCR).
  
  Mỗi phiên gửi tối đa 20 trace/giây; phần vượt bị bỏ và đếm trong `stats.traces_dropped`.

`stats` của phiên (trong `session` và `GET /live-sessions/{id}`) có thêm `stages`, số liệu từng bước của epoch hiện tại:
- `decode`: `read`, `dropped`, `processed` (frame nhận, bị bỏ vì xử lý không kịp, đã xử lý);
- `sampling`: `candidates`, `kept`, `skipped`, `reasons` (vì sao frame được đưa vào detector: `motion`, `live_track`, `periodic_probe`…; `idle_skip` là cảnh tĩnh bị bỏ qua);
- `detect`: `batches`, `frames`, `boxes`, `frames_without_plate`, `ms_per_frame`;
- `tracking`: `active`, `finished` (cả phiên), `rejected` (theo lý do);
- `ocr` (cả phiên): `tracks`, `readable`, `low_confidence`, `unreadable`, `duplicates`, `threshold`, `ms_per_track`, `pending` (track đã giao cho luồng OCR mà chưa ghi xong), `peak_pending` (nhiều nhất cùng lúc). Track được ghi bằng chứng và đọc OCR trên một luồng riêng, nên vòng lặp đọc khung không phải chờ.

`stats.position_seconds` là giờ luồng của frame vừa xử lý; `source_duration` là độ dài file của camera demo.

Dòng `: ping` là heartbeat (mỗi `PLATE_SSE_HEARTBEAT_SECONDS`, mặc định 20 s). Mỗi tiến trình API mở tối đa `PLATE_SSE_MAX_CLIENTS` stream (mặc định 100); vượt thì trả `503`.

Xác thực bằng header Bearer như mọi endpoint. `EventSource` của trình duyệt không gửi được header, nên đọc stream bằng `fetch`. Mất kết nối thì nối lại với `Last-Event-ID` (id cuối cùng đã nhận) để không thiếu sự kiện:

```bash
curl -N -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:3000/api/v2/live-events/stream?live_session_id=$SESSION"
```

```js
const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, ...(lastId && { 'Last-Event-ID': lastId }) } })
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
let buffer = ''
for (;;) {
  const { value, done } = await reader.read()
  if (done) break // reconnect after `retry` ms unless an `end` event arrived
  buffer += value
  let cut
  while ((cut = buffer.indexOf('\n\n')) >= 0) {
    const block = buffer.slice(0, cut); buffer = buffer.slice(cut + 2)
    const field = (name) => block.split('\n').find((l) => l.startsWith(name + ': '))?.slice(name.length + 2)
    if (field('id')) lastId = field('id')
    if (field('event')) handle(field('event'), JSON.parse(field('data')))
  }
}
```

### Watchlist

- `GET /api/v2/watchlist`: mục của mình và các mục dùng chung, mới nhất trước, phân trang. Query `scope`: `all` (mặc định), `mine`, `shared`. Mỗi mục gồm `plate`, `note`, `reason`, `priority`, `expires_at`, `expired`, `shared`, `owner_id`, `owner_name`, `can_edit`, `created_at`, `updated_at`.
- `POST /api/v2/watchlist`: `{plate, note?, reason?, priority?, expires_at?, shared?}` trả `201`; biển được chuẩn hóa (chữ hoa, bỏ khoảng trắng và gạch); trùng trả `409`.
  - `reason`: `stolen` (xe mất cắp), `wanted` (truy tìm), `suspect` (nghi vấn), `vip` (xe ưu tiên), `other` (mặc định).
  - `priority`: `low`, `normal` (mặc định), `high`.
  - `expires_at`: phải ở tương lai (`422` nếu không); qua thời điểm này mục không còn báo, nhưng vẫn nằm trong danh sách với `expired=true` cho tới khi xóa.
  - `shared=true`: chỉ admin (`403` với user). Mục dùng chung báo cho **mọi người xem được camera** (chủ camera và các admin), và mọi người đều thấy nó trong danh sách.
- `PATCH /api/v2/watchlist/{id}`: đổi `note`, `reason`, `priority`, `expires_at` (`null` là không hết hạn), `shared` (chỉ admin). Không đổi được biển số. Người sửa được: chủ mục, và mọi admin với mục dùng chung; người khác nhận `404`.
- `DELETE /api/v2/watchlist/{id}`: `204`; cùng quyền như `PATCH`, mục người khác trả `404`.

Mỗi track live vừa nhập được đối chiếu với các mục còn hạn: mục riêng của chủ camera, mục riêng của admin (admin xem mọi camera) và mục dùng chung. Mỗi mục khớp tạo một sự kiện `alert` cho từng người nhận. Không quét lại lịch sử khi thêm mục mới; muốn tìm lịch sử thì dùng `GET /recognition-results?plate=`.

### Kênh thông báo (gửi cảnh báo ra ngoài)

Cảnh báo còn được gửi tới các kênh của người nhận, kể cả khi không ai mở trang Camera live. Mỗi người nhận một tin cho mỗi lượt xe, nói về mục khớp gần nhất (rồi mức ưu tiên cao nhất). Track sau của cùng lượt (cùng `sighting_id`, ví dụ xe đứng đợi trước camera bị bám lại sau mỗi `max_track_seconds`) chỉ hiện trong ứng dụng, không gửi tin nữa. Tin gồm biển số, camera, thời gian, ảnh khung hình và đường dẫn tới trang kết quả, nên chỉ thêm kênh mà đơn vị được phép gửi các dữ liệu này tới.

- `GET /api/v2/notification-channels`: kênh của mình (`id`, `kind`, `target`, `label`, `min_priority`, `enabled`, `last_sent_at`, `last_error`, `last_error_at`), kèm `telegram.configured` (đã có bot) và `webhook.allowed` (người gọi là admin). Không bao giờ trả khóa ký.
- `POST /api/v2/notification-channels/telegram/link`: `201` `{url, bot_username, expires_at}`. Mở `url` (`https://t.me/<bot>?start=<mã>`) và bấm Start: worker nhận lệnh `/start <mã>` qua `getUpdates` (không cần địa chỉ công khai) và tạo kênh Telegram cho chat đó. Mã dùng một lần, hết hạn sau 10 phút. Nhận trong nhóm: thêm bot vào nhóm rồi gửi `/start <mã>`. Gửi `/stop` cho bot thì mọi kênh của chat đó bị tắt. `422` khi chưa cấu hình bot, `502` khi không gọi được Telegram.
- `POST /api/v2/notification-channels`: chỉ admin. `{kind:"webhook", target, label?, min_priority?}` trả `201` kèm `secret`, **chỉ hiện một lần**. `target` phải là `https`, không chứa tên đăng nhập hay mật khẩu, không trỏ vào địa chỉ nội bộ (loopback, mạng riêng, `100.64.0.0/10`, link-local); tên miền được kiểm tra lại mỗi lần gửi, sau khi phân giải. `PLATE_WEBHOOK_ALLOW_PRIVATE=true` bỏ các giới hạn này để thử trong mạng nội bộ.
- `PATCH /api/v2/notification-channels/{id}`: `{label?, min_priority?, enabled?}`. `min_priority`: chỉ gửi cảnh báo của mục có mức từ đây trở lên (`low` = mọi mức).
- `DELETE /api/v2/notification-channels/{id}`: `204`, xóa cả lịch sử gửi của kênh.
- `POST /api/v2/notification-channels/{id}/test`: gửi ngay một tin thử, trả `{ok, error, delivery_id}`.
- `GET /api/v2/notification-channels/deliveries`: các tin đã và đang gửi tới kênh của mình, mới nhất trước, phân trang (`kind` `alert`/`test`, `plate`, `priority`, `status` `pending`/`sent`/`failed`, `attempts`, `last_error`, `created_at`, `sent_at`).

Cách gửi:

- **Outbox:** tin được ghi vào `alert_deliveries` trong cùng transaction với track và sự kiện `alert`. Worker gửi trong khoảng 2 giây (`PLATE_ALERT_POLL_SECONDS`). Worker chết giữa chừng thì tin vẫn còn và được gửi khi worker chạy lại.
- **Gửi lại:** lỗi tạm thời (mạng, HTTP 5xx/408/429, Telegram quá tải) thử lại sau 30 giây, gấp đôi mỗi lần tới tối đa 30 phút, tối đa 8 lần (khoảng 1,5 giờ). Lỗi không thể tự hết (bot bị chặn, chat không tồn tại, webhook trả 4xx, chuyển hướng) thì dừng ngay. Kết quả lưu ở tin và ở kênh (`last_error`), và hiện trong `GET /system/health` (`ALERTS_FAILING`).
- **Webhook:** `POST` JSON `{event:"watchlist.alert"|"test", delivery_id, sent_at, alert:{plate, watch_plate, distance, match_reason, match_probability, priority, reason, note, shared, captured_from, confidence_status, confidence, camera:{id,name,latitude,longitude}, result_id, job_id, url}}`. Header `X-Plate-Event`, `X-Plate-Delivery` (giống nhau giữa các lần gửi lại, để bên nhận bỏ trùng) và `X-Plate-Signature: sha256=<HMAC-SHA256 hex của body bằng secret>`. Thành công là mã 2xx trong 10 giây.
- **Telegram:** `sendPhoto` với khung hình của track (không còn thì ảnh crop, không còn nữa thì chỉ gửi chữ), chú thích tiếng Việt gồm biển, cách khớp ("Máy đọc ra X, nhưng cũng có thể là Y (model cũng cân nhắc biển này)", "Cùng xe với Y (biển cũ và biển Mercosul)" hoặc "Khớp gần đúng với Y (lệch N ký tự)"), mức ưu tiên, lý do, camera, giờ theo `PLATE_ALERT_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`), độ tin cậy, ghi chú, bản đồ khi camera có tọa độ, và đường dẫn `PLATE_PUBLIC_URL/results?plate=...` khi có `PLATE_PUBLIC_URL`.
- Worker xóa tin đã gửi hoặc đã bỏ sau 90 ngày, và mã liên kết Telegram một ngày sau khi hết hạn.

Mỗi track đã chốt là một job `succeeded` có `live_session_id`, `live_track_key`, `captured_from/to` (giờ nhận frame, xấp xỉ), `confidence_status` và `duplicate_of_job_id`. Hai trường cuối chỉ để tham khảo. Review, bằng chứng, CSV và xóa job dùng API chung ở trên.

## Gán nhãn độc lập (hiệu chỉnh ngưỡng)

Nhãn tách khỏi review; người gán không thấy kết quả máy. Xem [EVALUATION.md](EVALUATION.md#hiệu-chỉnh-ngưỡng-tin-cậy-live).

- `POST /api/v2/evaluation-sets` (admin): `{name, stream_source_id | live_session_id, per_bin?, min_crop_width?}` → `201`. Lấy ngẫu nhiên tối đa `per_bin` (1–200, mặc định 30) track live có confidence ở mỗi khoảng 0, 0.5, 0.7, 0.8, 0.85, 0.9, 0.95. `min_crop_width` (px) chỉ lấy track có chiều rộng crop trung vị từ giá trị này trở lên, để người gán không phải xem biển quá nhỏ (camera Camboriú: dưới 51 px không đọc được). Camera chưa có track (hoặc không track nào đủ rộng) trả `422`.
- `GET /api/v2/evaluation-sets`, `GET /api/v2/evaluation-sets/{id}` (mọi người dùng): `items`, `labelled_items`, `labelers`, `my_labels`.
- `DELETE /api/v2/evaluation-sets/{id}` (admin): `204`; xóa nhãn, giữ track.
- `GET /api/v2/evaluation-sets/{id}/next?exclude=ID,ID`: `{remaining, item}`. `item` là mẫu kế tiếp mình chưa gán (thứ tự ổn định, riêng cho từng người), hoặc `null` khi hết. `exclude` là các mẫu đã bỏ qua.
  - Mỗi item gồm `{id, set_id, crop_urls[5], frame_url, my_label}`, **không** có biển máy đọc, confidence hay trạng thái review.
- `GET /api/v2/evaluation-sets/{id}/items/{item}`: một mẫu cùng nhãn của mình (để sửa).
- `PUT /api/v2/evaluation-sets/{id}/items/{item}/label`: `{plate_text}`, chuẩn hóa thành 2–16 chữ/số; `null` nghĩa là người cũng không đọc được. Gọi lại thì ghi đè nhãn của chính mình.
- `GET /api/v2/evaluation-sets/{id}/items/{item}/artifacts/{order}/{crop|frame}`: ảnh bằng chứng của mẫu.
- `GET /api/v2/evaluation-sets/{id}/report?target=0.95&min_labels=1` (admin): `samples`, `disagreements`, `agreement`, `exact_match`, `recommended_threshold`, `thresholds[{threshold, readable, correct, precision, coverage}]`, `bins[{from, to, samples, exact_match}]`.
  - `format=files` trả `predictions` và `ground_truth` cho `scripts.calibrate_threshold`.

**Bộ mẫu theo đoạn video**, để đo cả xe bị sót (camera phát lại một video upload, `loop` tắt):

- `POST /api/v2/evaluation-sets` với `{name, live_session_id, windows:[{from,to}]}`: lấy **mọi** track bắt đầu trong các đoạn đó.
  - `from`, `to` là giây trong video, tối đa 50 đoạn, mỗi đoạn tối đa 1 800 s, không chồng nhau.
  - Camera không phải loại phát lại video, hoặc đang bật lặp, trả `422`.
  - Không lấy mẫu theo khoảng confidence; bỏ qua `per_bin` và `min_crop_width`.
- Item có thêm `window_index` và `video: {url, start_seconds, end_seconds}` (vị trí của xe trong video). Với bộ lấy mẫu thường, hai trường này là `null`. `next` trả mẫu theo thứ tự thời gian trong video.
- `GET /api/v2/evaluation-sets/{id}/windows`: `{video_url, windows[{index, from, to, items, my_labels, tracks[{start_seconds, end_seconds}], my_misses[]}]}`. `tracks` chỉ có thời điểm, không có biển máy đọc. Bộ không chia đoạn trả `404`.
- `GET /api/v2/evaluation-sets/{id}/video`: chính file video (hỗ trợ `Range`, nhận `?asset_token=` cho thẻ `<video>`).
- `POST /api/v2/evaluation-sets/{id}/misses`: `{window_index, video_seconds, plate_text}` → `201`. Ghi một xe máy không tìm thấy.
  - `video_seconds` là lúc biển rõ nhất, cho phép sớm hơn đoạn 5 s hoặc muộn hơn 30 s.
  - `plate_text` là `null` khi có xe nhưng không đọc được biển.
- `DELETE /api/v2/evaluation-sets/{id}/misses/{miss}`: `204`. Chỉ xóa được xe mình đã ghi.
- `GET /api/v2/evaluation-sets/{id}/export` (admin): dữ liệu để chấm ngoài hệ thống.
  - `items`: biển máy đọc, `confidence_status`, giây bắt đầu và kết thúc, `published_at` (lúc sự kiện track được gửi), chiều rộng crop trung vị, mọi nhãn kèm email người gán.
  - `misses`: các xe bị sót đã ghi.
  - `sessions`: phiên, gồm `playing_at` (lúc video bắt đầu phát) để tính độ trễ.

## Quy ước

List trả `{total,limit,offset,items}`. `limit=1..200`, mặc định 50; `offset>=0`. Timestamp filter dùng ISO 8601 có timezone, ví dụ `2026-10-08T00:00:00%2B07:00`. Upload time không phải capture time.

Lỗi: `401` thiếu/hết phiên, `403` thiếu vai trò, `404` không có/không thuộc quyền, `409` xung đột nghiệp vụ, `413` quá dung lượng, `415` loại file không hỗ trợ, `422` tham số/nội dung không hợp lệ, `503` pipeline chưa sẵn sàng. Body lỗi `{detail:...}`.

`GET /health` kiểm tra API còn hoạt động. `GET /health/ready` kiểm tra kết nối PostgreSQL và toàn bộ version/checksum migration; thiếu migration OCR mới trả `503`. Health không chứng minh worker đang chạy hoặc model đã load thành công. Tương tự, `pipelines.ready` kiểm tra cấu hình, file và checksum; chạy job thực kiểm chứng runtime inference.

## FinalV1 integration

- Result search accepts `match=exact|contains|fuzzy`; the default remains `exact`. Partial matching uses the reviewed effective plate text, so rejected plates do not reappear through machine predictions.
- Job and result responses include upload media metadata (`media_type`, `media_duration_seconds`, `media_original_name`). Live sources have null upload metadata. Result summaries also expose the primary detection ID and bounding boxes for evidence previews.
- Browser media elements (`<img>`, `<video>`) cannot send headers. Get a signed asset token with `POST /api/v2/auth/asset-token` (Bearer header) and add `?asset_token=<token>` to GET/HEAD requests for media content, detection artifacts, result videos, camera recordings, demo videos and the HLS playlist/segments. The token is `<session id>.<expiry>.<HMAC>`, signed with the session's token hash: it lasts `PLATE_ASSET_TOKEN_MINUTES` (default 60) and never outlives the session, signing out ends it, and it is not accepted as a bearer token. Ownership checks still apply. An Authorization header takes precedence. The bearer token itself is never accepted in a URL (`?token=` was removed).
