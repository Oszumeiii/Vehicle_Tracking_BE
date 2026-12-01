# Low-resolution License Plate Recognition — NestJS + PostgreSQL

Backend nghiệp vụ dùng **NestJS 12 / TypeScript / PostgreSQL**. Python chỉ chạy inference và công cụ đánh giá offline. API có hai vai trò Admin/User, dữ liệu riêng theo chủ sở hữu, xử lý bất đồng bộ, kiểm duyệt có lịch sử, tra cứu và xuất CSV.

Luồng model đã đối chiếu với chat **Gộp pipeline cắt frame và detection**:

**Video → Adaptive Sampling → empty-scene gate → YOLO11l → BoT-SORT → 5 crop/track (chọn theo chất lượng) → OCR joint 5 frame (beam_filter) → kiểm duyệt.**

Detector/tracker vẫn theo notebook nhóm [PBL6 PIPELINE](https://www.kaggle.com/code/trnvnhun/pbl6-pipeline). OCR hiện tại dùng SVTRv2-Base regional, nhận **đồng thời 5 crop RGB**, resize giữ tỉ lệ vào canvas 128×40 rồi giải mã CTC bằng `beam_filter`. Kết quả lưu một dự đoán cho mỗi track; không tạo năm dự đoán riêng hoặc dùng bỏ phiếu 3/5. Checkpoint được train/evaluated trên biển Brazil/Mercosul; chất lượng trên biển Việt Nam cần được đánh giá riêng.

Profile `prepare` vẫn chạy độc lập không cần OCR: kết quả `machine_status=not_run`, `machine_text=null`, predictions rỗng; người dùng nhập biển số thủ công nếu cần. Ảnh đơn dùng profile prepare hoặc adapter một ảnh riêng; không nhân bản ảnh để đưa vào model joint-frame.

Giữ keyframe nguồn; một frame có thể có nhiều biển số. Ảnh đơn nhận `scene` hoặc `plate_crop`. Track ID không phải danh tính xe; job thành công không đồng nghĩa OCR đúng.

## Chạy ứng dụng

Cần Node.js >=22.12 và PostgreSQL >=16. Máy hiện tại có PostgreSQL 18. Chạy từ thư mục repository.

```powershell
npm ci
npm run build
```

Thêm các biến từ `.env.nest.example` vào `.env` hiện có (không ghi đè cấu hình Python/cache của bạn). `DATABASE_URL` phải trỏ đến database PostgreSQL riêng đã tạo. Ví dụ hình thức URL: `postgresql://USER:PASSWORD@127.0.0.1:5432/DATABASE`.

Nếu muốn dùng Docker và Docker Desktop đang chạy, đặt `POSTGRES_PASSWORD` và `DATABASE_URL` nhất quán rồi chạy `docker compose up -d postgres`. Nếu cổng 5432 đã được PostgreSQL local sử dụng, đổi `POSTGRES_PORT` và cổng trong URL. Không cần Docker nếu dùng PostgreSQL local.

```powershell
npm run db:migrate
# Mật khẩu Admin được đọc từ biến môi trường, không có tài khoản mặc định.
$env:PLATE_ADMIN_PASSWORD = Read-Host 'Initial admin password (12+ characters)' -MaskInput
npm run admin:create -- --email admin@example.com
Remove-Item Env:PLATE_ADMIN_PASSWORD
```

Terminal API:

```powershell
npm start
```

Terminal worker:

```powershell
npm run worker
# Hoặc xử lý tối đa một job:
npm run worker -- --once
```

### Chạy cả hệ thống một lần

Sau khi đã có `.env`, tài khoản admin và môi trường inference, nhấp đúp `start-all.cmd` (hoặc chạy `.\start-all.cmd`). Script bật Docker Desktop/PostgreSQL, build, sao lưu DB vào `data/backups/` nếu có migration mới (`pg_dump -Fc`, khôi phục bằng `pg_restore`), migrate, cảnh báo nếu thiếu checkpoint trong `models/`, rồi mở API, worker và FE (`../Vehicle_Tracking_FE`) mỗi cái một cửa sổ và mở trình duyệt. FE được build rồi phục vụ bằng `vite preview` (đây là thứ link công khai hiển thị), nên thay đổi chưa commit trong thư mục FE không bị đưa lên trang ngay; `-DevFrontend` chạy dev server có hot reload như trước, dùng khi đang sửa FE. Dịch vụ đang chạy sẽ được giữ nguyên nên chạy lại không làm gián đoạn job, nhưng cũng nghĩa là chúng vẫn chạy code cũ.

**Sau khi pull hoặc merge code mới**, chạy `.\start-all.cmd -Restart -NoBrowser`: script build lại BE và FE rồi mới dừng và mở lại API, worker, FE, nên thời gian gián đoạn chỉ vài giây. Nếu đang có job upload hoặc phiên live, script dừng lại và báo; thêm `-Force` để vẫn khởi động lại (job đang chạy thành `WORKER_INTERRUPTED`, camera 24/7 tự bật lại). Tùy chọn khác: `-SkipBuild`, `-NoBrowser`, `-FrontendDir <đường dẫn>`. Đóng cửa sổ nào thì dừng dịch vụ đó; đóng cửa sổ worker khi job đang chạy sẽ đánh dấu job `WORKER_INTERRUPTED`.

Script cũng bật service `backup` (dump database mỗi ngày vào `data/backups/`, giữ 14 ngày). Bản sao lưu này **chỉ có database**: video tải lên, bản ghi camera và ảnh bằng chứng nằm trong `data/` (bằng chứng cũ đã chuyển lên R2) không được sao lưu tự động. Muốn khôi phục đầy đủ trên máy khác, chép thêm thư mục `data/` (trừ `data/backups`, `data/model-cache`), xem [DEPLOY.md](docs/DEPLOY.md). Admin thấy dải cảnh báo trên giao diện khi worker dừng, camera 24/7 không chạy lại, sao lưu quá hạn, pipeline thiếu model, job chờ lâu, ổ gần đầy, hoặc khi API/worker còn chạy code cũ hơn code trên máy (`GET /api/v2/system/health`, xem [OPERATIONS.md](docs/OPERATIONS.md#cảnh-báo-sự-cố-trên-giao-diện)).

Để không phải bấm tay sau mỗi lần mở máy, chạy một lần `.\scripts\autostart.ps1`: script đặt một shortcut trong thư mục Startup của tài khoản Windows (không cần quyền admin), mỗi lần đăng nhập sẽ tự chạy `start-all -NoBrowser` sau 30 giây và ghi kết quả vào `data/logs/autostart.log`. `-Status` xem đã cài chưa và lần chạy gần nhất; `-Remove` gỡ. Máy phải không ngủ khi cắm sạc thì trang mới truy cập được liên tục.

Kiểm tra stack đang chạy (API, DB, web, model, camera; thêm `--upload FILE` hoặc `--live CAMERA` để thử end-to-end): đặt `PLATE_SMOKE_EMAIL`/`PLATE_SMOKE_PASSWORD` rồi `npm run smoke`. Xem [DEMO.md](docs/DEMO.md).

Máy khác trong nhóm có thể chạy cả hệ thống bằng Docker (cần Docker Desktop và GPU NVIDIA), không phải cài Node/Python/CUDA: `docker compose --profile app up -d --build`, xem [docs/DOCKER.md](docs/DOCKER.md). Đưa lên server có HTTPS, sao lưu tự động và image dựng sẵn: [docs/DEPLOY.md](docs/DEPLOY.md).

Ổ đầy: có thể đẩy crop, keyframe và video upload lên Cloudflare R2 (hoặc dịch vụ chuẩn S3) bằng `npm run cloud:push`, rồi xóa bản trên máy; web vẫn xem được ảnh qua link tạm của bucket. Xem [docs/CLOUD_STORAGE.md](docs/CLOUD_STORAGE.md).

Mở Swagger tại `http://127.0.0.1:3000/docs`. `POST /api/v2/auth/login`, lấy `access_token`, bấm **Authorize** và nhập token. Mọi endpoint nghiệp vụ đều cần Bearer token. `/health` chỉ là liveness; `/health/ready` kiểm tra database/schema, không xác nhận model hoặc worker đang chạy.

## Chuẩn bị inference

Dùng Python 3.12. Tracking và OCR nằm trong `app/recognition` (không còn cần repo `../Pipeline`). Cài PyTorch đúng phiên bản notebook đã chạy (CUDA 12.8; cần driver NVIDIA hỗ trợ CUDA 12.x), rồi dependency còn lại:

```powershell
.\.venv\Scripts\python.exe -m pip install "torch==2.10.0+cu128" "torchvision==0.25.0+cu128" --index-url https://download.pytorch.org/whl/cu128
.\.venv\Scripts\python.exe -m pip install -r requirements-inference.txt
```

Máy không có GPU NVIDIA thì cài bản CPU (`--index-url https://download.pytorch.org/whl/cpu`) và đặt `PLATE_DEVICE=cpu`; YOLO11l ở imgsz 1280 chạy chậm hơn nhiều trên CPU.

Đặt `PLATE_PIPELINE_PYTHON`, `PLATE_DEVICE`, `PLATE_PIPELINES_CONFIG=config/pipelines.kaggle.json`. Profile `pbl6-svtrv2-regional-joint5-v1` nhận diện video; `pbl6-yolo11l-botsort-prepare-v1` chỉ lấy bằng chứng, không chạy OCR. Profile thử nghiệm `pbl6-svtrv2-regional-joint5-hfps-v1` dùng cùng checkpoint nhưng lấy mẫu 15/20/25 frame/s. Checkpoint/interpreter thiếu hoặc sai checksum thì profile tương ứng trả `ready=false`, tạo job trả `503`. Khi đổi model mà đổi `id`, giữ id cũ trong `aliases` của profile mới (ví dụ `"aliases": ["pbl6-resnet34c-joint5-v1"]`): camera 24/7 và lời gọi API còn lưu id cũ vẫn chạy, job/phiên mới ghi id hiện tại. Thiếu bước này, camera 24/7 không tự khởi động lại và log worker báo `cannot restart`.

Checkpoint OCR `models/single_model_best_svtrv2_base_regional_pool_warmup_v1.pt` được quản lý bằng Git LFS; sau khi clone, cài Git LFS rồi chạy `git lfs install` và `git lfs pull`. Bộ mẫu `data/test_tracks/` cũng được đưa vào Git. Detector `models/license-plate-finetune-v1l.pt` vẫn cần chuẩn bị riêng. Cả hai checkpoint đều được kiểm checksum. Cách chuẩn bị checkpoint, kiến trúc và decoder tại [OCR_KAGGLE.md](docs/OCR_KAGGLE.md). Adapter SE-ResNet34-C cũ vẫn có trong source để phục vụ các snapshot job lịch sử; pipeline mới dùng class `SVTRRecognizer`. File `config/pipelines.example.json` chỉ là mẫu adapter OCR một ảnh để mở rộng sau này.

Chạy OCR trên bộ mẫu 5 ảnh có nhãn: `python -m scripts.evaluate_test_tracks --output data/test_tracks_report.json`. Cấu trúc class và cách chạy test tại [app/recognition/README.md](app/recognition/README.md).

Chi tiết hợp đồng model, phiên bản và crop: [MODEL_INTEGRATION.md](docs/MODEL_INTEGRATION.md).

## Luồng sử dụng

1. Admin tạo User bằng `POST /api/v2/users`; User đăng nhập.
2. `POST /api/v2/media`: upload JPG/PNG/MP4/AVI/MOV, lấy `media_id`.
3. `GET /api/v2/pipelines`: chọn profile sẵn sàng.
4. `POST /api/v2/recognition-jobs`: JSON `{ "media_id": "...", "pipeline_id": "...", "input_mode": "scene" }`.
5. Poll `GET /api/v2/recognition-jobs/{id}` mỗi khoảng 2 giây.
6. `GET /api/v2/recognition-jobs/{id}/results`, rồi `GET /api/v2/recognition-results/{id}` để xem bằng chứng.
7. `POST /api/v2/recognition-results/{id}/reviews`: `confirm` xác nhận OCR; `correct` kèm `corrected_text` để sửa/nhập biển số; hoặc `unreadable`/`reject`. Luôn gửi `expected_revision` hiện tại. Prepare chưa có OCR thì không dùng `confirm`.
8. Tra cứu `GET /api/v2/recognition-results?plate=ABC1234`; dùng text kiểm duyệt của job thành công mới nhất theo từng nguồn.
9. Xuất `GET /api/v2/recognition-jobs/{id}/export?format=csv`.

Xem [API.md](docs/API.md), [TESTING.md](TESTING.md), [hướng dẫn vận hành](docs/OPERATIONS.md), [kịch bản demo](docs/DEMO.md) và [request mẫu](examples/api.http).

## Nhận diện YouTube Live (thử nghiệm)

Mỗi camera (`stream source`) là một URL YouTube Live thuộc về người tạo, giống media. Bật một phiên (`live session`) thì worker chạy `python -m app.live` trên luồng đó:
- `yt-dlp` lấy luồng HLS, cần `node` trong PATH làm JS runtime;
- ffmpeg của `imageio-ffmpeg` giải mã;
- `TrackSession` tracking như video upload;
- mỗi track đã chốt được ghi bằng chứng và OCR joint 5 frame, rồi trở thành **một job `succeeded`**.

Vì mỗi track là một job, review, xem crop, xuất CSV và tra cứu biển số dùng lại API sẵn có. Chỉ hỗ trợ profile `five_frame_joint`.

1. `POST /api/v2/stream-sources` với body `{ "name": "...", "url": "https://www.youtube.com/watch?v=...", "exclude_zones": [[x1, y1, x2, y2]] }`.
   Vùng loại trừ là hình chữ nhật chuẩn hóa 0..1. Detection có tâm nằm trong vùng bị bỏ qua, dùng cho biển tên đường hay bảng quảng cáo cố định mà detector nhầm là biển số.
2. `POST /api/v2/stream-sources/{id}/sessions` với body `{ "pipeline_id": "pbl6-svtrv2-regional-joint5-v1" }` trả `202` và phiên `queued`. Mỗi camera chỉ có một phiên hoạt động. Tùy chọn:
   - `min_confidence` (mặc định 0.85): từ ngưỡng này track được đánh dấu `readable`. Trên tập ICPR có nhãn, 0.85 cho precision khoảng 87% và 0.96 cho 96%; nhóm chọn 0.85 vì ở 0.96 camera live gần như không có track `readable`, xem [EVALUATION.md](docs/EVALUATION.md#kết-quả-hiệu-chỉnh-offline-trên-icpr-26102026);
   - `max_track_seconds` (mặc định 30): chốt track của xe đỗ hoặc xe chờ đèn.
3. Theo dõi real-time qua `GET /api/v2/live-events/stream` (SSE: trạng thái, stats, từng biển số vừa đọc, cảnh báo watchlist; xem [API.md](docs/API.md#sự-kiện-real-time-sse)), hoặc poll `GET /api/v2/live-sessions/{id}`:
   - `status` đi từ `queued`, `starting`, `running` (`reconnecting` khi rớt mạng), qua `stopping`, đến một trong `stopped`, `ended`, `failed`, `interrupted`;
   - `stats` (frame đọc/bỏ, độ trễ, track đang mở, và `stages`: số liệu từng bước của pipeline) cập nhật mỗi `PLATE_LIVE_STATS_SECONDS` (mặc định 2 s);
   - `tracks_count`.
   Lịch sử nằm ở `GET /api/v2/live-sessions/{id}/events`.
4. Kết quả xem bằng `GET /api/v2/recognition-results?live_session_id=...` (hoặc `origin=live`, `stream_source_id`, `captured_from/to`, `confidence_status`, `exclude_duplicates=true`). Tra cứu theo `plate` trả cả video upload lẫn live.
5. Dừng bằng `POST /api/v2/live-sessions/{id}/stop`. Track đang mở vẫn được chốt và OCR trước khi phiên chuyển `stopped`.
6. Theo dõi biển số: `POST /api/v2/watchlist` với body `{ "plate": "ABC1D23" }`. Biển này xuất hiện trên camera của mình (giống hệt hoặc lệch 1 ký tự) thì có sự kiện `alert` trên stream.

Hỗ trợ cho UI:
- camera có `embed_url` để nhúng trình phát YouTube;
- `GET /api/v2/stream-sources/{id}/live-view` cho biết cách xem camera dạng video: HLS từ bản ghi đệm (camera IP), file demo đồng bộ vị trí, hoặc YouTube;
- `GET /api/v2/stream-sources/{id}/snapshot` trả keyframe mới nhất để vẽ vùng loại trừ (`204` khi camera chưa có track);
- sự kiện SSE `trace` cho biết từng track đi qua pipeline thế nào (bị bỏ vì thiếu frame, hay OCR đọc ra gì với độ tin cậy bao nhiêu); job upload có `progress` (số frame đã giải mã trên tổng, số track đã OCR).

Lưu ý khi vận hành:
- `confidence_status` (`readable`, `low_confidence`, `unreadable`) và `duplicate_of_job_id` (track nối tiếp của cùng xe) chỉ để tham khảo; không track nào bị loại. Ngưỡng cần hiệu chỉnh thêm.
- `captured_from/to` là giờ nhận frame, chỉ xấp xỉ giờ thật.
- `GET /api/v2/recognition-jobs` mặc định chỉ liệt kê job upload; dùng `origin=live|all` để xem job live.
- Worker chạy tối đa `PLATE_LIVE_MAX_SESSIONS` phiên (mặc định 1; 0 là tắt live).
- **Nhiều camera cùng lúc** (`PLATE_LIVE_MAX_SESSIONS=2` trở lên):
  - Các phiên chạy chung một tiến trình `python -m app.live --host`, với một bản detector và OCR. Model được gọi lần lượt; giải mã, tracking và ghi bằng chứng chạy song song.
  - Đo trên RTX 4060 8 GB: hai camera tốn VRAM như một (PyTorch khoảng 1,9 GB), GPU bận 35–38%. Khi chạy hai tiến trình riêng thì cũng 8 GB này bị tràn.
  - Host bật cùng phiên hoặc job đầu tiên và tắt sau phiên/job cuối `PLATE_LIVE_HOST_IDLE_SECONDS` giây (mặc định 300). Trong thời gian đó model vẫn nằm sẵn, nên phiên hoặc job kế tiếp không phải nạp lại.
  - **Job upload video dùng pipeline joint chạy ngay trong host, song song với camera**, không phải chờ camera tắt. Khi có camera chạy, job được giữ ở tốc độ thời gian thực (video 3 phút mất khoảng 3 phút) để camera không bỏ frame; không có camera thì job chạy hết tốc độ.
  - Mọi phiên chạy đồng thời phải dùng cùng một pipeline.
  - Lỗi của một phiên không ảnh hưởng phiên kia. Nhưng phiên bị treo hoặc quá thời gian dừng thì cả host bị kill; các phiên trong đó kết thúc `failed`, và camera 24/7 tự bật lại.
  - `PLATE_LIVE_SHARED_SAMPLING_SCALE` (mặc định 1) giảm tần suất lấy mẫu của detector nếu GPU quá tải. Hệ số này được ghi ở `stats.sampling_scale` và `statistics.sampling_scale` của từng track.
  - `PLATE_LIVE_HWACCEL` (`none` hoặc `cuda`) và `PLATE_LIVE_FFMPEG_THREADS` (0–16) chỉnh cách ffmpeg giải mã luồng YouTube. Trên RTX 4060 Laptop, 3 camera chạy được với mặc định; 4 camera bỏ 4–30% frame (xem `TESTING.md`).
  - Hai luồng 1080p tranh CPU trong cùng tiến trình nên có thể bỏ khoảng 2–3% frame; dùng `max_height: 720` cho camera YouTube thứ hai thì giảm còn 0,2–0,4%.
  - Log của chính host (khởi động, nạp model) nằm ở `data/live/host.log`. Mỗi phiên ghi log của nó vào `data/live/{session_id}/live.log`, mỗi job video chạy trong host ghi vào `worker.log` trong thư mục của job đó, như khi chạy bằng tiến trình riêng. `host.log` được giữ qua các lần host khởi động lại; quá 10 MB thì lần khởi động sau đổi nó thành `host.old.log`. Muốn tìm thư mục và log của một job upload hay một phiên live, chạy `npm run job` hoặc `npm run job -- --session "tên camera"` (xem [OPERATIONS.md](docs/OPERATIONS.md#theo-dõi-và-chạy-lại)).
- **Job chạy bằng tiến trình riêng và phiên live không chạy cùng lúc** (`PLATE_LIVE_EXCLUSIVE_GPU=true`, mặc định). Áp dụng cho job ảnh, job `prepare`, job pipeline khác, hoặc khi `PLATE_LIVE_MAX_SESSIONS=1`; job video joint đi qua host như trên. Lý do: trên GPU 8 GB, hai tiến trình cùng nạp YOLO11l và OCR làm tràn VRAM, và cả hai gần như đứng hẳn (đo được: job 3 phút mất 19 phút thay vì 2 phút, phiên live ngừng xử lý). Khi một phiên live đang chạy, job upload chờ ở `queued`; khi job upload đang chạy, phiên mới chờ ở `queued`. Chỉ đặt `false` khi GPU đủ VRAM cho cả hai.
- Tiến trình live không phát sự kiện nào trong `PLATE_LIVE_STALL_SECONDS` (mặc định 180) thì bị kill, phiên chuyển `failed`/`LIVE_STALLED`.
- Dừng worker bằng Ctrl+C: phiên chốt track đang mở rồi chuyển `interrupted`. Worker bị kill đột ngột: trên Windows, tiến trình live bị kill theo (không còn tiến trình GPU mồ côi), nên track đang mở dở bị mất; track đã chốt thì đã nằm trong DB. Lần khởi động sau, phiên chuyển `interrupted` và track còn trên đĩa được nhập. Phiên không tự chạy lại; bật phiên mới.
- Mất kết nối thì tiến trình live tự kết nối lại (chờ 1, 2, 4… tối đa 30 s, tối đa 10 lần liên tiếp). Video bị gỡ hoặc hết live thì `ended`.
- Sau khi kẹt mạng, tiến trình live đuổi kịp tối đa 1,3× tốc độ thật (dưới năng lực xử lý), thay vì đổ dồn rồi bỏ frame rải rác. Trễ quá 20 s thì bỏ một đoạn liền mạch. 1080p cần mạng ổn định khoảng 4 Mbit/s; mạng yếu thì đặt `max_height: 720` khi bật phiên hoặc trong `auto_settings`.
- `captured_from/to` lấy theo giờ của chính luồng (`#EXT-X-PROGRAM-DATE-TIME` của HLS) khi xác định được, nếu không thì theo giờ nhận frame. Job ghi rõ nguồn giờ ở `statistics.capture_clock` (`stream` hoặc `received`).
- **Camera 24/7:** `PATCH /api/v2/stream-sources/{id}` với `{ "always_on": true, "auto_settings": { "pipeline_id": "..." } }`. Worker tự bật phiên mới khi không có phiên nào (kể cả sau khi worker khởi động lại); luồng liên tục hỏng thì chờ lùi dần 1, 2, 4… tối đa 30 phút. Người dùng dừng phiên thì `always_on` tự tắt. Với `PLATE_LIVE_EXCLUSIVE_GPU=true`, camera 24/7 làm job upload chờ đến khi tắt camera.
- **Dọn dữ liệu** (mỗi `PLATE_RETENTION_INTERVAL_MINUTES`, mặc định 10 phút):
  - sau `keyframe_retention_hours` (mặc định 24) mỗi track chỉ giữ một keyframe, crop luôn còn; dung lượng giảm khoảng 80%;
  - sau `track_retention_days` (mặc định 7) track bị xóa;
  - track đã review hoặc đã có cảnh báo watchlist được giữ;
  - đặt `null` để giữ mãi;
  - thư mục mồ côi và thùng rác cũng được dọn;
  - phiên đăng nhập (`auth_sessions`) hết hạn hoặc đã đăng xuất quá 7 ngày bị xóa;
  - nhật ký truy cập (`audit_log`) cũ hơn `PLATE_AUDIT_RETENTION_DAYS` (mặc định 365 ngày) bị xóa;
  - tin cảnh báo đã gửi hoặc đã bỏ quá 90 ngày bị xóa.
- **Danh sách theo dõi và cảnh báo:** mỗi mục có lý do, mức ưu tiên và hạn theo dõi; admin đặt được mục dùng chung (báo cho mọi người xem được camera). Ngoài trang Camera live, cảnh báo được gửi tới **Telegram** và **webhook** (Quản lý → Cài đặt → "Nhận cảnh báo ngoài trang web"), có gửi lại khi lỗi; tin không gửi được hiện trong cảnh báo hệ thống (`ALERTS_FAILING`). Chi tiết: [API.md](docs/API.md#kênh-thông-báo-gửi-cảnh-báo-ra-ngoài).
  - **Bật Telegram** (một lần, người quản trị tự làm): trong Telegram, nhắn `/newbot` cho @BotFather, đặt tên, chép token. Thêm vào `.env`: `PLATE_TELEGRAM_BOT_TOKEN=<token>` và `PLATE_PUBLIC_URL=https://<địa chỉ trang web>` (để tin có đường dẫn mở kết quả), rồi chạy `start-all -Restart`. Mỗi người tự bấm "Kết nối Telegram" để nhận tin. Dùng bot riêng cho hệ thống này: worker đọc tin nhắn của bot bằng `getUpdates`, nên bot không được gắn webhook hay dùng cho dịch vụ khác.
  - Tuỳ chọn: `PLATE_ALERT_ALTERNATIVE_MIN` (báo cả khi model cân nhắc biển theo dõi như một cách đọc khác với xác suất từ mức này; mặc định 0,3, đặt `1` để tắt), `PLATE_ALERT_TIMEZONE` (múi giờ trong tin, mặc định `Asia/Ho_Chi_Minh`), `PLATE_TELEGRAM_BOT_USERNAME` (bỏ qua bước hỏi tên bot), `PLATE_WEBHOOK_ALLOW_PRIVATE=true` (chỉ khi thử webhook trong mạng nội bộ).
  - Tin gửi ra ngoài chứa biển số, camera, thời gian và ảnh: chỉ kết nối kênh mà đơn vị được phép gửi các dữ liệu này tới.
- **Chống đầy ổ:** khi ổ chứa `PLATE_DATA_DIR` còn dưới `PLATE_MIN_FREE_GB` (mặc định 5 GB), worker dừng các phiên live (sự kiện `DISK_LOW`), không bật phiên mới, API từ chối upload (`507`). Bật 24/7 cho camera chưa có hạn lưu thì tự đặt keyframe 24 giờ, track 7 ngày (`PLATE_ALWAYS_ON_KEYFRAME_HOURS`, `PLATE_ALWAYS_ON_TRACK_DAYS`; track đã duyệt hoặc có cảnh báo vẫn được giữ). Admin xem dung lượng, video trùng và hạn lưu từng camera ở `GET /api/v2/system/storage` (mục Quản lý → Video & tác vụ).
- **Xóa phiên:** `DELETE /api/v2/live-sessions/{id}` cho phiên đã kết thúc (xóa track, bằng chứng và lịch sử). Xóa hết phiên thì xóa được camera. `GET /live-sessions/{id}` có `evidence_bytes`.
- **Lượt xuất hiện:** các track cùng biển (hoặc lệch 1 ký tự) trên một camera trong vòng `PLATE_LIVE_SIGHTING_MINUTES` (mặc định 5) có chung `sighting_id`. `GET /recognition-results?group_by=sighting` trả mỗi lượt một dòng, kèm `sighting_count`, `first_seen`, `last_seen`; `GET /api/v2/sightings/{id}/results` liệt kê các track của lượt đó.
- **Truy vết hành trình:** camera có thể có vị trí (`location`: tọa độ, tên địa điểm, hướng quay). Video upload khai được thời điểm quay và vị trí (`PATCH /api/v2/media/{id}`). `GET /api/v2/plates/{plate}/journey` ghép các lượt xuất hiện của một biển trên mọi camera và video upload đã có thời điểm quay theo thời gian, tính khoảng cách, thời gian và tốc độ giữa hai camera liên tiếp, đánh dấu chặng vô lý (vượt `PLATE_JOURNEY_MAX_KMH`, mặc định 150 km/h, hoặc hai camera thấy cùng lúc). `match=fuzzy` theo được cả biển bị đọc sai 1–2 ký tự dễ nhầm (`0/D/O`, `8/B`, `5/S`, `1/I`, `2/Z`, `6/G`) và coi biển cũ với biển Mercosul đã đổi của cùng xe là một (`ABC1234` ~ `ABC1C34`); tìm kiếm `GET /recognition-results` cũng có `match=fuzzy`.
- **"Có thể đọc thành" (tìm xấp xỉ theo ký tự dễ nhầm):** với một biển, liệt kê các cách đọc khác khi đổi 1 ký tự sang ký tự model hay nhầm nhất (15 cặp: `6/8`, `I/T`, `H/M`, `B/D`…), cùng các cách đọc model đã cân nhắc, và cho biết cách nào đã được đọc trong camera hoặc video đang xem (`GET /api/v2/plates/{plate}/similar`, `match=similar`). Camera live, Tra cứu video và chi tiết ở trang Kết quả dùng tính năng này. Số đo ở docs/EVALUATION.md, mục "Bảng 15 cặp ký tự dễ nhầm".
- **Tìm kiếm xấp xỉ theo các cách đọc khác của model:** ngoài cách đọc được chọn, bộ giải mã lưu thêm tối đa 4 cách đọc nó đã cân nhắc kèm xác suất (`plate_candidates`). Cách đọc chính vẫn là kết quả; các cách đọc khác giúp `match=fuzzy` tìm ra xe bị đọc sai nhiều ký tự, xếp kết quả gần đúng theo khả năng đúng (`match_reason`, `match_score`) và báo watchlist "có thể là". Số đo trên ICPR ở docs/EVALUATION.md, mục "Tìm kiếm xấp xỉ".
- **Xem lại video:**
  - Camera YouTube/RTSP được ghi đệm liên tục thành các đoạn MP4 10 s bằng stream copy (không mã hóa lại, CPU gần như không đổi). Mặc định giữ 4 giờ; 720p khoảng 0,8 GB/giờ, 1080p khoảng 1,8 GB/giờ mỗi camera.
  - Track `readable` (`PLATE_LIVE_CLIP_POLICY`) và track có cảnh báo watchlist được lưu clip lâu dài (±3 s), xóa cùng track.
  - Tra một biển số → `GET /recognition-results/{id}/video` phát đúng đoạn xe đó và cho biết giây biển xuất hiện. Track khác được cắt từ bản ghi khi còn trong thời gian giữ.
  - Xem rộng hơn theo giờ: `GET /stream-sources/{id}/recording?from&to`. Camera demo cắt thẳng từ file video.
- **Camera IP (RTSP):** tạo camera với `{ "source_type": "rtsp", "url": "rtsp://user:mật-khẩu@192.168.1.10:554/stream" }`.
  - Worker mở luồng bằng ffmpeg qua TCP và thu nhỏ theo `max_height`. Giờ chụp là giờ nhận frame.
  - Sai mật khẩu (401/403): phiên dừng ngay với lý do rõ ràng. Mất kết nối hoặc 404 (camera đang khởi động lại): tự kết nối lại như YouTube.
  - API, sự kiện và lỗi không bao giờ chứa mật khẩu. File `data/live/<phiên>/payload.json` vẫn giữ URL đầy đủ để tiến trình live dùng, nên thư mục `data/` chỉ người vận hành được đọc.
- **Camera demo:** admin chép video vào `data/demo-videos/` rồi tạo camera với `{ "source_type": "file", "path": "camboriu.mp4" }`. Phiên phát lại video theo vòng lặp với tốc độ thật, nên demo không phụ thuộc mạng. Kịch bản demo: [DEMO.md](docs/DEMO.md).
- **Vùng nhận diện (ROI):** mỗi camera khoanh được một vùng làn xe (`detect_roi`); detector chỉ chạy trên vùng đó và phóng to lên, nên biển nhỏ dễ được phát hiện hơn. Bám vết và OCR vẫn dùng khung gốc.
- **Phát lại video upload như livestream:** chọn một video đã upload làm nguồn camera (`source_type: "media"`). Video được phát theo tốc độ thật qua đúng pipeline live, nên có biển số real-time, tab "Quá trình xử lý", cảnh báo watchlist và hành trình như luồng YouTube. Mặc định phát một lần (hết video thì phiên kết thúc), có tùy chọn lặp lại. Nếu video đã khai thời điểm quay, giờ của biển số theo thời điểm đó. Xử lý video upload theo lô vẫn giữ nguyên.
- **Hiệu chỉnh ngưỡng `min_confidence`:** admin tạo bộ mẫu trong tab **Gán nhãn** của FE. Người gán nhãn đọc biển từ crop mà không thấy kết quả máy, và báo cáo cho ra precision/coverage theo ngưỡng cùng ngưỡng đề xuất. Xem [EVALUATION.md](docs/EVALUATION.md#hiệu-chỉnh-ngưỡng-tin-cậy-live); hướng dẫn gán cho nhóm: [LABELLING.md](docs/LABELLING.md).
- Code `app/live` không nằm trong checksum của snapshot (chỉ `app/recognition` và model được ghim).

Kết quả đo xem [TESTING.md](TESTING.md#nghiệm-thu-live-qua-api).

### Chạy tay tiến trình live

```powershell
npm run build
node dist/src/cli.js live-payload --pipeline pbl6-svtrv2-regional-joint5-v1 --url "https://www.youtube.com/watch?v=VIDEO_ID" --out live.json
.\.venv\Scripts\python.exe -m app.live --payload live.json --out data/live/run1 --ignore-stdin
```

- stdout là JSON lines: `status` (`starting`, `connecting`, `running`, `reconnecting`, `ended`, `stopped`, `failed`), `stats` mỗi giây, `track`, `error`. Log kỹ thuật ở stderr.
- Mỗi track nằm trong `OUT/tracks/e{epoch}-t{track}/`: keyframe, crop và `track.json` (một appearance cùng dạng kết quả job, `timestamp_source="live_pts"`).
- Dừng: gửi dòng `stop` hoặc đóng stdin (cách worker điều khiển), hoặc Ctrl+C. Khi chạy tay, dùng `--ignore-stdin`.
- `--buffer-seconds` (mặc định 1.5, khoảng 280 MB ở 1080p) giữ frame trong lúc detector bận; bỏ frame giữa track làm OCR kém đi rõ rệt.
- Payload có thể có `"exclude_zones"` trong `source`, hoặc dùng nguồn file để phát lại: `"source": {"type": "file", "path": "clip.mp4", "realtime": true}` (`realtime: false` phát không bỏ frame, kết quả giống job upload).

## Phân tích nghiệp vụ và thiết kế

[Bộ tài liệu phân tích](docs/analysis/README.md) gồm PDF, HTML, Markdown và 16 sơ đồ UML có nguồn chỉnh sửa: use case, activity, sequence, state, ERD, kiến trúc và triển khai. Nội dung đối chiếu API NestJS, PostgreSQL và model OCR joint-five hiện hành, kèm yêu cầu, quy tắc nghiệp vụ, từ điển DB, nghiệm thu và thiết kế đánh giá đồ án.

## Dữ liệu và migration

16 bảng nghiệp vụ: `users`, `auth_sessions`, `audit_log` (nhật ký truy cập: đăng nhập, tra cứu biển, xem hành trình và bằng chứng, xuất dữ liệu, thay đổi camera/watchlist/tài khoản; chỉ Admin đọc qua `GET /api/v2/audit-logs`), `media_assets`, `recognition_jobs`, `plate_appearances`, `plate_detections`, `ocr_predictions`, `recognition_reviews`, cùng `stream_sources`, `live_sessions`, `live_session_events`, `plate_watchlist` cho live, và `evaluation_sets`, `evaluation_items`, `evaluation_labels` cho gán nhãn độc lập. Tìm biển gần đúng dùng extension `fuzzystrmatch` (có sẵn trong PostgreSQL contrib; migration 0013 tạo nó, nên user DB cần quyền tạo extension) và hàm `plate_skeleton()` có index. Trigger trên `live_session_events` và `live_sessions` gửi `NOTIFY` khi commit; API nghe để đẩy SSE. Thêm bảng kỹ thuật `schema_migrations` lưu checksum migration. Schema SQL nằm ở `src/database/migrations/`.

- PostgreSQL giữ metadata; `data/media/{id}` giữ nguồn; `data/recognition/{job_id}` giữ crop/keyframe/log, kể cả job của track live; `data/live/{session_id}` giữ payload, log và track chưa nhập.
- Job có đúng một nguồn: `media_id` (upload) hoặc `live_session_id` (live).
- Password dùng scrypt; session token chỉ lưu SHA-256 và có thể thu hồi.
- Prediction máy giữ nguyên; mỗi review thêm một bản ghi và tăng revision trong transaction.
- Job đang chờ/chạy không được xóa. Xóa job giữ nguồn; chỉ xóa nguồn khi không còn job tham chiếu.
- Một tiến trình worker giữ advisory lock và chạy song song tối đa `PLATE_WORKER_CONCURRENCY` job (mặc định 1; mỗi job là một tiến trình Python riêng, nên VRAM tăng theo số job). Job running cũ được đánh dấu `WORKER_INTERRUPTED` khi worker khởi động lại. Chạy lại bằng job mới.
- Không công khai thư mục data bằng static serving.

## Kiểm thử

Để chạy test Python, cài `requirements-dev.txt` vào cùng môi trường inference.

```powershell
npm test
.\.venv\Scripts\python.exe -m pytest -q
npm run format:check
```

Test Node dùng PostgreSQL thật trong cluster/database tạm, không sửa database đang sử dụng. Nếu máy không có binaries PostgreSQL, đặt `PG_BIN` hoặc `TEST_DATABASE_URL` trỏ server cho phép tạo database test. Test upload cần Python của `.venv` (kiểm tra media); trong một git worktree không có `.venv`, đặt `PLATE_PIPELINE_PYTHON` trỏ tới `.venv` của thư mục chính. Python tests kiểm tra model OCR/decoder, tracking 5 frame và evaluator; không thay cho kiểm thử API NestJS.

Đánh giá accuracy/CER: [EVALUATION.md](docs/EVALUATION.md). Chạy inference thành công chưa chứng minh độ chính xác trên dữ liệu ứng dụng; cần nhãn chuẩn độc lập. Test với runner fixture chỉ chứng minh luồng nghiệp vụ/transaction.

Thử tải với dữ liệu lớn (sau `npm run build`, cần `PG_BIN`): `node scripts/load-test.mjs --reads 2000000`.
- Script tạo database tạm, sinh lượt đọc giả và đo các trang tra cứu qua API. Database đang sử dụng không bị đụng tới.
- `--base <thư mục bản khác>` so sánh hai bản build trên cùng dữ liệu.
- Với 2 triệu lượt, database tạm khoảng 7 GB và mất khoảng 25 phút để nạp. Kết quả: [EVALUATION.md](docs/EVALUATION.md#thử-tải-với-2-triệu-lượt-đọc-25112026).
