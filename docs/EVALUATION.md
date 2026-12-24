# Đánh giá offline nhận dạng biển số

Chạy từ thư mục backend, chỉ cần Python chuẩn; không cần API, DB, model hoặc GPU:

```powershell
.\.venv\Scripts\python.exe -m scripts.evaluate_recognition `
  --ground-truth data/evaluation/ground_truth.json `
  --predictions data/evaluation/predictions.json `
  --split test --group-by-crop-size `
  --output data/evaluation/report.json
```

Thư mục của file đầu ra phải tồn tại. Bỏ `--output` để in JSON ra stdout. Mặc định là
`--split test`; `--all-splits` đánh giá toàn bộ sau kiểm tra rò rỉ dữ liệu. Các file
JSON đọc được cả UTF-8 thường và UTF-8 BOM. Đầu vào lỗi trả exit code 2.

## Ground truth độc lập

File nhãn do người chuẩn bị tập đánh giá kiểm chứng độc lập, có trước khi chấm model:

```json
{
  "samples": [
    {
      "sample_id": "clip-001-track-01",
      "source_id": "clip-001",
      "plate_text": "ABC1D23",
      "split": "test",
      "plate_identity": "labelled-plate-001",
      "crop_width": 58,
      "crop_height": 20
    },
    {
      "sample_id": "photo-002-plate-01",
      "source_id": "photo-002",
      "plate_text": "DEF5678",
      "split": "test"
    }
  ]
}
```

`sample_id`, `source_id`, `plate_text`, `split` bắt buộc; ba ID/split là chuỗi
không rỗng, không có khoảng trắng đầu/cuối. `sample_id` duy nhất toàn file.
`plate_identity`, `crop_width`, `crop_height` tùy chọn; kích thước là số nguyên dương
của crop LR gốc được gán nhãn, không lấy kích thước sau SR.

Một sample là một biển số có nhãn trong ảnh hoặc một lần xuất hiện/track trong video.
Không tạo sample chỉ từ những biển số mà detector đã tìm thấy: các biển số bị bỏ sót
cũng phải có nhãn, nếu không kết quả end-to-end sẽ bị tăng giả. `source_id` phải đại
diện nguồn độc lập gốc; các frame, crop, clip trích từ cùng một video dùng chung ID
nguồn. `plate_identity` là mã định danh ổn định do người gán nhãn cung cấp khi biết
cùng biển số xuất hiện ở nhiều nguồn; đây không phải ID xe được suy ra từ OCR.

Trình chấm từ chối source hoặc plate identity xuất hiện ở nhiều split, kể cả khi
các dòng đó không thuộc split đang chấm. Nếu không cung cấp `plate_identity`, kiểm
tra này chỉ phát hiện rò rỉ theo nguồn. Muốn phát hiện rò rỉ identity đầy đủ phải gán
identity nhất quán cho toàn bộ các mẫu liên quan. Không tự đổi tên split hay suy ra
identity từ text dự đoán. Nên dùng nhất quán `train`, `validation`, `test`.

Script không đọc review trong DB và không chuyển review thành ground truth. Mọi
nhãn dùng để báo độ chính xác cần được kiểm chứng độc lập; không xuất trực tiếp các
sửa tay trong ứng dụng vào file dự đoán máy hay coi chúng là nhãn test đã kiểm định.

## Dự đoán máy

```json
{
  "predictions": [
    {
      "sample_id": "clip-001-track-01",
      "variant": "single_image",
      "detected": true,
      "plate_text": "ABC1D28",
      "latency_ms": 42.5
    },
    {
      "sample_id": "clip-001-track-01",
      "variant": "five_image",
      "detected": true,
      "plate_text": "ABC1D23",
      "latency_ms": 96.0
    },
    {
      "sample_id": "clip-001-track-01",
      "variant": "enhanced",
      "detected": true,
      "plate_text": null,
      "latency_ms": 130.0
    },
    {
      "sample_id": "photo-002-plate-01",
      "variant": "single_image",
      "detected": false,
      "plate_text": null,
      "latency_ms": 18.0
    }
  ]
}
```

`sample_id`, `variant`, `detected` bắt buộc. `variant` chỉ nhận `single_image`,
`five_image`, `enhanced`; mỗi cặp sample/variant chỉ có một dự đoán. `plate_text`
có thể thiếu, `null` hoặc chuỗi rỗng khi không đọc được. `detected: false` không
được đi kèm chuỗi biển số có nội dung. `latency_ms` tùy chọn, phải là số hữu hạn
không âm. Dự đoán có sample ID ngoài tập nhãn bị từ chối.

Thiếu một dòng dự đoán cho sample/variant được tính là bỏ sót detection và không
đọc được. Vì vậy phải xuất toàn bộ đầu ra của lượt chạy đã kết thúc; file xuất dở
không phải kết quả đánh giá hợp lệ. Báo cáo luôn chứa cả ba variant: một variant
hoàn toàn chưa chạy sẽ có toàn bộ sample bị tính thiếu, không phải bằng chứng
model đó kém. Dùng `prediction_count`/`missing_prediction_count` để nhận biết.

Ba variant là ba đầu ra máy riêng, không chọn chuỗi tốt nhất bằng ground truth.
`single_image` dùng model một ảnh/crop; `five_image` ghi đầu ra thật của model
Kaggle joint-frame trên năm crop từ năm frame khác nhau của cùng track. Nếu đánh
giá adapter một ảnh kèm bỏ phiếu, ghi rõ cấu hình đó trong báo cáo riêng, không
coi là đầu ra model joint-frame. `enhanced` là cấu hình có tăng chất lượng thật sự.
Script chỉ chấm JSON đầu ra, không chạy model hoặc tự tạo phiếu bầu. Không nhân
bản ảnh đơn năm lần để tuyên bố có kết quả nhận diện nhiều ảnh. So sánh
single/five cần tập sample có đủ bằng chứng thật cho cả hai. Chấm ảnh đơn trong
một file/tập báo cáo riêng khi model năm ảnh không áp dụng, và không diễn giải
các variant chưa chạy của báo cáo đó.

Khi gán detection cho sample, dùng annotation/bbox/track đã kiểm chứng; không
chọn theo chuỗi OCR giống ground truth. Công cụ này chấm nhận dạng trên các biển
số có nhãn và lỗi bỏ sót; **chưa chấm false-positive precision, mAP hoặc chất
lượng tracking**. Không dùng detection rate của báo cáo để thay thế các chỉ số đó.

## Cách tính

- Chuẩn hóa text thành chữ hoa, bỏ khoảng trắng và dấu `-`, giống API/worker. Giữ nguyên
  `O/0`, `I/1` và các ký tự khác; không dùng luật biển số để sửa dự đoán trước chấm.
- `end_to_end.exact_accuracy`: số chuỗi khớp toàn bộ / toàn bộ sample thuộc split.
  Detection bị bỏ sót, OCR rỗng và thiếu prediction đều là sai.
- `cer`: tổng khoảng cách Levenshtein / tổng số ký tự ground truth; dùng tổng
  toàn tập, không trung bình CER của từng sample. Một biển số bỏ sót có số lỗi
  bằng độ dài nhãn. CER có thể lớn hơn 1 khi dự đoán thừa nhiều ký tự.
- `unreadable_rate`: tỷ lệ không có text sau chuẩn hóa. Ở end-to-end chỉ số này
  bao gồm detection bị bỏ sót; ở `recognizer_conditional` chỉ tính các sample
  có `detected: true`. Chuỗi sai nhưng không rỗng không được tính unreadable.
- `recognizer_conditional`: chấm các chỉ số trên riêng mẫu có detection, kể cả
  mẫu OCR rỗng; luôn xem cùng end-to-end để tránh loại bỏ thất bại detector.
- `latency_ms`: count/mean/p50/p95 của các dòng có latency, gồm cả detection
  thất bại. Percentile dùng nearest-rank: phần tử thứ `ceil(p * N)` sau sắp tăng.
  Mẫu thiếu latency không bị coi là 0; count cho biết độ phủ đo. Dùng cùng thiết
  bị, phạm vi đo và chính sách warm-up cho các variant. Không dùng thời gian toàn
  video lặp lại trên mỗi track như latency của từng sample.
- Mẫu số rỗng trả `null`, không báo 0% hay 100%.
- `--group-by-crop-size` thêm cùng bộ metrics theo chiều rộng crop LR gốc:
  `<64`, `64–127`, `>=128` pixel và `unknown`. Đây là nhóm báo cáo cố định,
  không phải ngưỡng khẳng định model đọc được biển số.

Model được huấn luyện trên biển số Brazil cần báo cáo tập dữ liệu và miền đánh
giá rõ ràng. Không lấy kết quả trên Brazil để suy ra độ chính xác trên Việt Nam.
Giữ checkpoint/config, phiên bản preprocessing và cách chọn năm crop cùng file
dự đoán để tái lập; công cụ này không phải hệ thống quản lý thí nghiệm hoặc training.

Kiểm thử riêng bộ chấm:

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_evaluation.py -q
```

## Hiệu chỉnh ngưỡng tin cậy live

`min_confidence` (mặc định **0.85** từ 15/11/2026, trước đó 0.96) quyết định track live nào được đánh dấu `readable`. Ngưỡng chỉ được hiệu chỉnh bằng **nhãn độc lập**; review trong ứng dụng không phải nhãn và không được dùng làm ground truth.

`readable` là nhãn tham khảo: nó chỉ đổi trạng thái hiển thị và bộ lọc `confidence_status`. Cảnh báo watchlist và việc gom lượt xuất hiện vẫn chạy với mọi track đọc ra chữ; mỗi cảnh báo kèm `confidence_status` để người xem biết mức tin cậy.

### Kết quả hiện tại — SVTRv2-Base regional (09/11/2026)

Chạy lại `scripts/calibrate_icpr.py` với payload của pipeline đang dùng `pbl6-svtrv2-regional-joint5-v1` (checkpoint sha256 `fe1e58e5…`, `beam_filter`, beam 8), cùng 3000 track test và 1000 track validation như lần đo SE-ResNet34-C bên dưới. RTX 4060 Laptop: 5 phút cho test, 1,5 phút cho validation.

**Đọc đúng toàn biển** (không ngưỡng):

| Model | Test | Validation | CER test |
|---|---|---|---|
| SE-ResNet34-C (cũ) | 77,1% | 78,0% | 5,95% |
| **SVTRv2 (hiện tại)** | **79,6%** | **81,4%** | **5,21%** |

**Precision của nhãn `readable`** (khoảng tin cậy Wilson 95%):

| Ngưỡng | Test: precision | Test: coverage | Validation: precision | Validation: coverage |
|---|---|---|---|---|
| 0.85 | 87,2% (85,9–88,4) | 90,1% | 87,7% (85,4–89,6) | 91,5% |
| 0.90 | 90,8% (89,6–91,8) | 85,0% | 90,8% (88,7–92,6) | 85,8% |
| 0.95 | 95,2% (94,3–96,0) | 75,4% | 96,0% (94,3–97,2) | 74,3% |
| **0.96** | **96,0% (95,1–96,8)** | **73,0%** | **96,8% (95,3–97,9)** | **72,5%** |
| 0.97 | 97,3% (96,5–97,9) | 68,5% | 97,7% (96,3–98,6) | 68,6% |
| 0.98 | 98,8% (98,1–99,2) | 61,4% | 98,6% (97,3–99,3) | 63,2% |
| 0.99 | 99,6% (97,6–99,9) | 7,8% | 100% (94,8–100) | 7,0% |

**Kết luận:**
- Gộp hai tập (4000 track), ngưỡng nhỏ nhất có **cận dưới ≥ 95%** vẫn là **0.96** (precision 96,2%, cận dưới 95,5%). Lúc đo, mặc định `min_confidence=0.96` được giữ nguyên.
- Ở cùng ngưỡng, SVTRv2 gắn `readable` cho **72,9%** track so với 68,9% của model cũ: nhiều hơn khoảng 4 điểm phần trăm, precision giữ nguyên.
- Độ chính xác tăng ở mọi cỡ crop; nhóm 40–49 px (đông nhất, gần cỡ crop live) tăng từ 73,7% lên 77,4% trên test.
- Confidence của SVTRv2 dồn sát 0,99: từ 0.98 lên 0.99 coverage rơi từ 61% xuống 8%. Không nên đặt ngưỡng 0.99.
- **Giới hạn bổ sung:** nhóm không ghi lại SVTRv2 được train trên phần nào của ICPR. Nếu tập test từng được dùng khi train hoặc chọn checkpoint, các số trên lạc quan hơn thực tế. Các giới hạn 1–3 của lần đo cũ (bên dưới) vẫn áp dụng.

Kết quả gốc: `data/evaluation/icpr/svtrv2/{test,validation}/report.json` (không commit).

### Kết quả lịch sử — SE-ResNet34-C (26/10/2026)

Các số bên dưới được đo với checkpoint SE-ResNet34-C cũ, trước khi chuyển sang SVTRv2; kết quả hiện tại ở mục trên.

**Dữ liệu:** bộ ICPR 2026 LRLPR mà nhóm dùng để train model (Kaggle `trnvnhun/icpr-2026-low-resolution-plate-dataset`). Mỗi track có 5 ảnh độ phân giải thấp và biển số do người gán.
- **Tập test**, 3000 track: chỉ dùng để chấm, không dùng để train hay chọn checkpoint.
- **Tập validation**, 1000 track: danh sách `trnvnhun/split-data/val_tracks.txt`, tách khỏi train nhưng được dùng để chọn checkpoint.
- Crop ICPR rộng 39–56 px, **cùng cỡ với crop live** (Camboriú: trung vị 42,5 px).

**Cách chạy lịch sử:** `scripts/calibrate_icpr.py` dùng snapshot của pipeline live `pbl6-resnet34c-joint5-v1` (checkpoint `single_model_best.pt` sha256 `e934a864…`, `beam_filter`, beam 8, không TTA) và confidence `beam_confidence_proxy`. Để đánh giá model hiện tại, cung cấp payload/snapshot có recognizer `svtr_adapter:SVTRRecognizer`; không dùng `--tta` vì adapter SVTRv2 không hỗ trợ test-time augmentation.
- **Kiểm tra tái lập:** đọc đúng toàn biển 77,1% trên test, khớp với 77,3% trong notebook của nhóm (`docs/OCR_KAGGLE.md`).
- Validation đạt 78,0%. Hai tập gần nhau, nên không thấy dấu hiệu rò rỉ.

**Precision của nhãn `readable` theo ngưỡng** (precision = tỷ lệ track `readable` đọc đúng toàn biển; khoảng tin cậy Wilson 95%; coverage = tỷ lệ track được gắn `readable`):

| Ngưỡng | Test: precision | Test: coverage | Validation: precision | Validation: coverage |
|---|---|---|---|---|
| 0.70 | 81,2% (79,7–82,6) | 94,8% | 82,0% (79,4–84,3) | 94,9% |
| 0.80 | 84,3% (82,9–85,6) | 90,7% | 84,7% (82,2–86,9) | 90,9% |
| **0.85** (cũ) | 87,0% (85,6–88,2) | 87,0% | 86,2% (83,7–88,3) | 88,1% |
| 0.90 | 90,2% (89,0–91,3) | 81,9% | 89,1% (86,8–91,0) | 83,2% |
| 0.95 | 95,6% (94,6–96,4) | 71,5% | 94,9% (93,1–96,3) | 72,6% |
| **0.96** (mới) | 96,9% (96,1–97,6) | 68,5% | 95,7% (94,0–97,0) | 70,1% |
| 0.97 | 97,8% (97,1–98,4) | 64,9% | 97,1% (95,6–98,2) | 66,4% |
| 0.98 | 98,4% (97,7–98,9) | 59,1% | 98,4% (97,0–99,1) | 60,9% |

**Kết luận:**
- Ở ngưỡng cũ 0.85, cứ khoảng **8 track `readable` thì có 1 track đọc sai**. Mục tiêu của dự án là 95%: trong các track gắn `readable`, ít nhất 95% phải đọc đúng.
- Ngưỡng nhỏ nhất đạt mục tiêu là 0.95 (test) hoặc 0.96 (validation).
- Khi gộp hai tập (4000 track), ngưỡng nhỏ nhất mà **cận dưới** khoảng tin cậy vẫn ≥ 95% là **0.96**, và đó là mặc định mới.
- `scripts.calibrate_threshold` chạy trên cùng file cũng cho 0.95/0.96, khớp với kết quả trên.

**Ảnh hưởng trên live:** cùng các track live đã có trong DB, đổi ngưỡng từ 0.85 sang 0.96:

| Phiên | Track có chữ | `readable` ở 0.85 | `readable` ở 0.96 |
|---|---|---|---|
| Camboriú YouTube 1080p, 45 phút | 486 | 158 | 51 |
| Camera demo `camboriu-day.mp4`, 3 phút | 38 | 10 | 3 |

Track live mất nhãn `readable` nhiều hơn trên ICPR. Lý do: confidence trên live thấp hơn (nén YouTube, crop YOLO có đệm, xe chạy). Có thể precision trên live ở cùng ngưỡng cũng thấp hơn ICPR, nên **không nên hạ ngưỡng chỉ để có nhiều `readable` hơn**.

**Giới hạn:**
1. ICPR là dữ liệu cắt sẵn từ camera giao thông Brazil, chưa phải luồng YouTube của ứng dụng. Kết quả nên xem là **cận trên** của precision trên live.
2. Checkpoint được chọn theo điểm trên validation, nên số đo của tập validation hơi lạc quan; tập test thì không bị ảnh hưởng.
3. Chưa xác nhận trên live bằng nhãn người. Cách xác nhận: tạo bộ mẫu trong tab **Gán nhãn** từ camera có biển lớn (crop từ 50 px trở lên), mỗi mẫu cần ít nhất 2 người gán, rồi xem precision ở ngưỡng 0.96 trong **Báo cáo ngưỡng**.

**Mặc định hạ về 0.85 (15/11/2026):** ở 0.96, camera live của nhóm gần như không có track `readable` (camera 24/7: 0 trong 433 track của một phiên, các phiên trước khoảng 1%), vì biển nhỏ và xa nên confidence thấp hơn ICPR. Nhóm chọn lại 0.85 để có track `readable` trên live và chấp nhận precision thấp hơn: trên ICPR với SVTRv2 là khoảng 87% (cứ 8 track `readable` thì khoảng 1 track sai) thay vì 96%, và trên live có thể thấp hơn nữa. Track `readable` vì vậy vẫn cần người duyệt trước khi dùng làm bằng chứng. Migration `0019_live_threshold_085.sql` đổi `auto_settings.min_confidence` từ đúng 0.96 sang 0.85; camera đặt giá trị khác giữ nguyên. Track đã ghi giữ trạng thái cũ.

**Camera đã tạo trước thay đổi 0.85 → 0.96:** migration `0009_live_threshold.sql` đổi `auto_settings.min_confidence` từ đúng 0.85 (mặc định cũ) sang 0.96. Camera đặt giá trị khác giữ nguyên. Camera cố ý chọn đúng 0.85 không phân biệt được nên cũng bị đổi; muốn giữ thì đặt lại bằng `PATCH /api/v2/stream-sources/{id}`. Phiên bật tay không truyền `min_confidence` sẽ dùng 0.96.

**Chạy lại** (cần `kaggle` CLI đã đăng nhập; dữ liệu khoảng 690 MB, nằm trong `data/`, không commit):

```powershell
kaggle datasets download trnvnhun/icpr-2026-low-resolution-plate-dataset -p data/evaluation/icpr
kaggle datasets download trnvnhun/split-data -p data/evaluation/icpr --unzip
Expand-Archive data/evaluation/icpr/icpr-2026-low-resolution-plate-dataset.zip data/evaluation/icpr/dataset
.\.venv\Scripts\python.exe -m scripts.calibrate_icpr --dataset data/evaluation/icpr/dataset `
  --split test --payload data/live/SESSION_ID/payload.json --out data/evaluation/icpr/test
.\.venv\Scripts\python.exe -m scripts.calibrate_icpr --dataset data/evaluation/icpr/dataset `
  --split validation --val-list data/evaluation/icpr/val_tracks.txt `
  --payload data/live/SESSION_ID/payload.json --out data/evaluation/icpr/validation
```

- `--payload` là `payload.json` của một phiên live bất kỳ (trong `data/live/`), nên script chạy đúng pipeline đang dùng.
- Trên RTX 4060 Laptop, cả hai tập mất khoảng 10 phút, phần lớn là thời gian duyệt thư mục.
- Thư mục `--out` chứa:
  - `readings.json`: kết quả đọc của máy cho từng track. Có thể chấm lại bằng `--readings` mà không cần chạy model.
  - `ground_truth.json` và `predictions.json`, đúng định dạng của `scripts.calibrate_threshold`.
  - `report.json`: bảng đầy đủ các ngưỡng 0.50–0.99 và độ chính xác theo cỡ crop.

### Đo lại cách chọn crop và các biến thể OCR

- **Chọn crop** trên một video (không cần stack; dùng `payload.json` của một phiên live để chạy đúng pipeline):
  ```powershell
  .\.venv\Scripts\python.exe -m scripts.eval_crops --video data/evaluation/crops/camboriu-yt-1080.mp4 `
    --payload data/live/SESSION_ID/payload.json --zones "0,0.66,0.14,0.87;0.18,0.69,0.35,0.89" --out data/evaluation/crops/yt
  ```
  Kết quả: `report.json` (số `readable`, confidence, số track dính crop bị che theo từng cách chọn) và `sheet.jpg` (crop của các track đổi trạng thái, để soát bằng mắt).
- **Biến thể OCR trên ICPR:** thêm `--tta` hoặc `--frames 3|4` vào lệnh `scripts.calibrate_icpr` ở trên.

### Cách 1: trang gán nhãn trong ứng dụng (khuyên dùng)

1. **Admin tạo bộ mẫu:** tab **Gán nhãn**, chọn camera và số mẫu mỗi khoảng tin cậy (mặc định 30; 7 khoảng 0–0,5, 0,5–0,7, 0,7–0,8, 0,8–0,85, 0,85–0,9, 0,9–0,95, 0,95–1, tức tối đa 210 mẫu). API tương ứng: `POST /api/v2/evaluation-sets`.
2. **Người gán nhãn** (mọi tài khoản, nên là người không làm model) mở bộ mẫu:
   - mỗi mẫu có 5 crop và một keyframe;
   - gõ biển đọc được rồi nhấn Enter; chọn **Không đọc được** nếu chính mình cũng không đọc ra; **Bỏ qua** để xem sau; **Quay lại** để sửa nhãn vừa gán;
   - **gán mù:** trang không hiện biển máy đọc, confidence hay trạng thái review;
   - mỗi người gán theo một thứ tự xáo trộn riêng, nên nhiều người có thể gán song song.
3. **Admin mở tab Báo cáo ngưỡng:**
   - precision/coverage theo từng ngưỡng (biểu đồ và bảng), ngưỡng đề xuất theo precision mục tiêu;
   - độ đồng thuận giữa người gán, độ chính xác theo từng khoảng confidence;
   - **chỉ mẫu mà mọi người gán đồng ý mới được tính**, mẫu bất đồng bị loại và có đếm riêng. Có thể yêu cầu tối thiểu 2–3 nhãn mỗi mẫu.
4. **Nhãn được lưu riêng** (`evaluation_labels`), không đụng tới review.
   - Track nằm trong bộ mẫu không bị retention xóa hay bỏ keyframe.
   - Xóa bộ mẫu thì xóa nhãn, nhưng giữ track.
5. **Đối chiếu chéo:** `GET /api/v2/evaluation-sets/{id}/report?format=files` trả `predictions` và `ground_truth` đúng định dạng bên dưới để chạy lại bằng `scripts.calibrate_threshold`. Cách tính của hai bên giống nhau; trên cùng dữ liệu, hai bên cho cùng ngưỡng đề xuất và precision.

### Cách 2: file

1. Xuất mẫu phân tầng theo confidence từ một camera hoặc phiên:

   ```powershell
   node dist/src/cli.js export-live-samples --source CAMERA_ID --out data/evaluation/live --per-bin 20
   ```

   Thư mục chứa `samples/{id}/crop_1..5` và các keyframe còn giữ, `predictions.json` (biển máy đọc và `confidence`) và `ground_truth.template.json`.
2. Người gán nhãn mở crop/keyframe của từng mẫu, điền `plate_text` bằng biển đọc được; không đọc được thì đặt `null`. Không xem `predictions.json` trong lúc gán nhãn. Lưu thành `ground_truth.json`.
3. Tính precision/coverage theo từng ngưỡng:

   ```powershell
   .\.venv\Scripts\python.exe -m scripts.calibrate_threshold `
     --ground-truth data/evaluation/live/ground_truth.json `
     --predictions data/evaluation/live/predictions.json `
     --target-precision 0.95 --output data/evaluation/live/threshold.json
   ```

   Với mỗi ngưỡng từ 0.50 đến 0.99, báo cáo có số track `readable`, số đúng (khớp chính xác sau chuẩn hóa), precision và coverage (tỉ lệ mẫu được đánh dấu `readable`). `recommended_threshold` là ngưỡng nhỏ nhất đạt precision mục tiêu. Mẫu người gán nhãn ghi `null` mà máy vẫn đọc ra chữ được tính là sai.

Báo cáo chỉ có ý nghĩa với tập nhãn đủ lớn và đại diện cho camera đang dùng. Ngưỡng mới áp dụng qua `min_confidence` khi bật phiên hoặc trong `auto_settings` của camera.

### Ghi nhận: thử gán nhãn bằng AI trên camera Camboriú (25/10/2026)

**Bộ mẫu:** 210 track (30 mẫu × 7 khoảng confidence), lấy từ camera YouTube Camboriú vào ban ngày ở Brazil (486 track trong 45 phút, 1080p).

**Cách làm:** Claude gán nhãn qua đúng API gán mù, bằng một tài khoản `user` riêng tên "Claude (AI labeller)". Quy tắc: chỉ ghi biển khi đọc chắc chắn (có đối chiếu định dạng LLLNLNN/LLLNNNN), ghi `null` khi không thấy ký tự nào, còn lại bỏ qua.

**Kích thước crop** (crop thứ 3 của mỗi track, đã gồm 15% phần đệm):

| Rộng | Số mẫu |
|---|---|
| tối thiểu / trung vị / tối đa | 19 / 42,5 / 71 px |
| từ 60 px | 21 |
| từ 50 px | 69 |
| từ 40 px | 137 |
| từ 30 px | 190 |

**Kết quả:**
- Sau 34 mẫu (ưu tiên các mẫu crop từ 48 px trở lên), chỉ 4 mẫu đọc được chắc chắn, đều có crop rộng 56–71 px.
- 2 mẫu hoàn toàn không đọc được; 28 mẫu chỉ thấy một phần.
- Với tỷ lệ này, cả bộ chỉ được khoảng 10–15 nhãn, không đủ để ước lượng precision theo ngưỡng. Đoán các mẫu mờ thì sẽ tạo ra ground truth giả. Vì vậy **không gửi nhãn nào lên hệ thống** và chưa đổi ngưỡng.

**Kết luận cho đánh giá:**
- Ở khoảng cách của camera này, phần lớn biển chỉ rộng 30–50 px trong khung 1080p. Mỗi ký tự chỉ vài pixel: người gán nhãn cũng sẽ gặp đúng giới hạn đó, và đây chính là bài toán biển số độ phân giải thấp của đề tài.
- **Hiệu chỉnh ngưỡng có ý nghĩa cần một trong hai:**
  1. nhiều người gán nhãn độc lập, chấp nhận nhiều mẫu `null`, và yêu cầu `min_labels ≥ 2`;
  2. camera có biển lớn hơn (gần hơn hoặc zoom).
- Hoặc hiệu chỉnh offline trên bộ dữ liệu có nhãn sẵn (ví dụ dữ liệu ICPR dùng để huấn luyện model) bằng `scripts.calibrate_threshold`.
- Nếu một lúc nào đó dùng nhãn AI, phải ghi rõ nguồn nhãn khi công bố kết quả (BR30), và không trình bày như nhãn của người.

### Ước lượng sơ bộ bằng nhãn AI trên camera Camboriú (28/10/2026)

**Bộ mẫu:** "Camboriú YouTube 26–27/10: nhãn AI (Claude), ước lượng sơ bộ", gồm 280 track (40 × 7 khoảng confidence) lấy từ mọi phiên của camera. Gồm cả phiên 720p và phiên 1080p, cả trước và sau cách chọn crop mới.

**Cách làm:**
- Tài khoản `user` "Claude (AI labeller)" gán qua đúng API gán mù: chỉ thấy crop, không thấy biển máy đọc hay confidence.
- Ảnh ghép 10 mẫu mỗi trang, crop phóng to, sắp từ crop lớn đến nhỏ.
- Chỉ gửi nhãn khi chắc chắn từng ký tự (đối chiếu định dạng LLLNLNN/LLLNNNN). Mẫu có dù chỉ một ký tự mơ hồ (H/K, I/J, G/O/D, R/H, 6/8) thì bỏ qua.
- **Không gửi `null`** cho biển quá nhỏ: báo cáo tính `null` là máy đọc sai, nên gửi `null` sẽ phạt cả những lần máy đọc đúng mà người đọc không ra.

**Mức đọc được theo cỡ crop** (rộng trung vị của 5 crop, đã gồm 15% phần đệm):

| Rộng crop | Mẫu đã xem | Nhãn chắc chắn |
|---|---|---|
| 64–72 px | 10 | 5 |
| 57–63 px | 42 | 9 |
| 51–56 px | 48 | 6 |
| dưới 51 px | 180 (chỉ soát nhóm hẹp nhất, 16–26 px) | 0 |

Tổng cộng 20/280 mẫu có nhãn, đều thuộc nhóm crop lớn nhất và có confidence máy từ 0,8 trở lên.

**So với máy:**

| Ngưỡng | Track `readable` | Đúng | Precision |
|---|---|---|---|
| 0,85 | 18 | 9 | 50% |
| 0,90 | 13 | 7 | 54% |
| 0,95 | 8 | 7 | 88% |
| **0,96 (mặc định)** | 6 | 6 | 100% |
| 0,97 | 6 | 6 | 100% |

- Cả 11 lần máy đọc khác nhãn đều dưới 0,96. Ví dụ: H thành N/M (SAH2B43 → SAN2B43, FHV6B53 → FMV6B53), U thành O, T thành I (SET2J25 → SEI2J25 ở 0,953).
- Kết quả phù hợp với ngưỡng 0,96 hiệu chỉnh trên ICPR: các lỗi kiểu này nằm ngay dưới ngưỡng.

**Giới hạn:**
- 6/6 ở 0,96 chỉ cho cận dưới 95% (Wilson) khoảng 61%. Đây là dấu hiệu, chưa phải số đo.
- Nhãn AI không phải ground truth độc lập. Ở 11 ca khác nhau, chính nhãn cũng có thể sai.
- Mẫu chỉ có crop lớn, nên kết quả không đại diện cho biển xa.
- **Ngưỡng mặc định không đổi vì kết quả này** (BR30).

**Bộ mẫu cho nhóm gán:** "Camboriú YouTube: crop ≥ 51 px, cho nhóm gán", tạo với `min_crop_width: 51` và `per_bin: 25` (khoảng 160 track).
- Bộ 280 track ban đầu có khoảng 180 track crop dưới 51 px. Ở cỡ đó không đọc được ký tự nào, nên gán chỉ tốn công mà không thêm thông tin.
- Cách gán chi tiết: `docs/LABELLING.md`. Mỗi mẫu cần ít nhất 2 người; admin mở **Báo cáo ngưỡng** với tối thiểu 2 nhãn mỗi mẫu.
- Kết quả chỉ đại diện cho biển đủ lớn để người đọc được. Đó cũng là nhóm biển duy nhất máy có thể xếp `readable` đúng.

## Vùng nhận diện (ROI) trên camera Canada Orla (06/11/2026)

- **Câu hỏi:** chỉ cho bộ phát hiện xem vùng làn xe gần camera (phóng to vùng đó lên) có giúp đọc biển tốt hơn không.
- **Cách đo:** ghép 5 phút bản ghi của camera YouTube "Canada Orla" (Av. Atlântica, 15:14 giờ Brasília ngày 03/11/2026), upload rồi phát như livestream hai lần trên đúng footage đó: không ROI và ROI `[0,42; 0,3; 1; 1]`. Pipeline `pbl6-svtrv2-regional-joint5-v1`, ngưỡng 0,96.

| | Không ROI | Có ROI |
|---|---|---|
| Track lưu | 77 | 76 |
| Track bị loại (dưới 5 ảnh dùng được) | 16 | 6 |
| Độ tin cậy trung vị | 0,40 | 0,45 |
| Track có độ tin cậy từ 0,8 | 5 | 7 |
| Track từ 0,9 | 3 | 3 |
| `readable` (từ 0,96) | 2 | 1 |
| Crop trung vị | 51 px | 51 px |
| Detector, ms/khung | 33 | 40 |
| Khung bị bỏ | 0 | 0 |

- **Kết luận:** ROI giúp **bám vết**: box chuẩn hơn, nhiều track đủ 5 ảnh hơn, độ tin cậy nhích lên. Số biển `readable` không tăng, vì crop OCR vẫn lấy từ pixel gốc của khung, và giới hạn chính là độ nét của nguồn YouTube.
- **Hướng tiếp:** gán nhãn người cho crop của chính camera này (tab Gán nhãn), rồi tinh chỉnh OCR và chọn ngưỡng riêng cho camera.

## Biển bị sót do bộ bám vết (16/11/2026)

- **Hiện tượng:** xem video thấy nhiều xe đi qua mà hệ thống không ghi biển nào.
- **Cách đo:** chạy pipeline `pbl6-svtrv2-regional-joint5-v1` ngoài hệ thống trên hai đoạn ngắn, mỗi cấu hình một lượt trên đúng footage đó. Bản tham chiếu soi **mọi khung hình** với ảnh detector 1920 px (không chạy được thời gian thực). "Biển đọc rõ của tham chiếu" là biển tham chiếu đọc với độ tin cậy từ 0,85; một cấu hình "thấy" biển đó khi có track cùng thời điểm với chuỗi lệch tối đa 1 ký tự.
  - A: 45 giây đầu video `04_5phut_00h30m-00h35m.mp4` (2560×1440, xe chạy nhanh qua khung).
  - B: 60 giây đầu bản ghi camera Canada Orla (1920×1080, xe chạy chậm, biển nhỏ).

| Cấu hình | A: track lưu | A: thấy biển đọc rõ của tham chiếu (8) | A: track từ 0,85 | B: track lưu | B: track từ 0,5 | Detector, giây GPU mỗi giây video |
|---|---|---|---|---|---|---|
| Trước khi sửa (8/12/15 fps, 1280 px) | 0 | 0 | 0 | 21 | 9 | 0,2 |
| Lấy mẫu 15/20/25 fps | 4 | 2 | 2 | 28 | 7 | 0,4 |
| Ảnh detector 1920 px | 0 | 0 | 0 | 26 | 11 | 0,5 |
| Cho phép track 4 ảnh | 0 | 0 | 0 | 21 | 9 | 0,2 |
| **`association_reach` 1,5 (đang dùng)** | **9** | **8** | **8** | **25** | **8** | **0,2** |
| `association_reach` 1 | 9 | 8 | 7 | 25 | 8 | 0,2 |
| `association_reach` 1 + 15/20/25 fps | 11 | 8 | 8 | 29 | 7 | 0,4 |
| Tham chiếu (mọi khung, 1920 px) | 12 | 8 | 8 | 36 | 10 | 2,0 |

- **Nguyên nhân:** trên đoạn A detector vẫn thấy biển (212 box trong 278 khung lấy mẫu) nhưng không track nào được lưu, và cũng không track nào bị báo loại. BoT-SORT ghép box bằng IoU; ở 8 khung/giây biển của xe đang chạy dịch xa hơn kích thước của nó giữa hai khung, IoU bằng 0, track mới không bao giờ được xác nhận nên biến mất không dấu vết. Tăng FPS chỉ giảm một phần; tăng cỡ ảnh detector hay hạ số ảnh tối thiểu không có tác dụng.
- **Cách sửa:** nới box trước khi tính IoU (`tracking.association_reach`, mặc định 1,5 lần bề rộng biển). Không tốn thêm GPU.
- **Giới hạn:**
  - Hai đoạn ngắn, không có nhãn người: "đúng" ở đây là khớp với bản tham chiếu, và bản tham chiếu cũng đọc sai được. Trên đoạn A, trong 8 biển thấy lại có 5 biển trùng đúng từng ký tự; 3 biển lệch 1 ký tự (ví dụ `MKY3950`/`MKY3350`), chưa biết bên nào đúng.
  - Trên đoạn B (xe chậm) số track tăng 21 → 25 nhưng số track độ tin cậy cao không tăng: ở đó giới hạn là độ nét của nguồn, như phần ROI ở trên.
  - Chưa đo trên cảnh đông xe sát nhau, nơi box nới rộng có thể ghép nhầm hai biển gần nhau.


## Phần đệm của ảnh đưa vào OCR (21/11/2026)

- **Hiện tượng:** biển rõ, crop nét, 5 ảnh đúng cùng một xe, nhưng OCR đọc sai gần hết ký tự (ví dụ `RYN2F47` → `KYM7647`, `TDB4G68` → `AYN4542`).
- **Nguyên nhân:** crop lưu làm bằng chứng có thêm 15% quanh box detector (`tracking.crop_padding`) để người duyệt thấy biển trong ngữ cảnh, và OCR đọc nguyên crop đó. Cả hai checkpoint (SVTRv2 và SE-ResNet34-C cũ) được train trên ảnh ICPR cắt sát biển; phần thân xe thừa làm model đọc lệch. Trên camera YouTube cũ biển chỉ rộng khoảng 40 px nên ảnh hưởng ít hơn; trên footage Balneário Camboriú hiện tại biển rộng 40–75 px (trung vị 56 px), ảnh crop lưu kèm viền rộng 54–98 px.
- **Cách đo:** 55 track của hai camera phát lại "BC – Pau da Viola 21/11 sáng" và "BC – San Telmo 21/11 sáng", lấy ngẫu nhiên trong các track còn crop. Nhãn do Claude đọc từ crop (không phải nhãn người): 29 biển "chắc chắn", 26 biển "khá chắc", bỏ các track không đọc được. Vì O/Q và I/J khó phân biệt ở độ phân giải này (cả hai model cũng đọc `QIR8J74` khi nhãn ghi `OIR8J74`), số dưới đây coi O=Q và I=J. OCR chạy lại trên chính các crop đã lưu, cắt còn box detector cộng phần đệm cho trong bảng.

| OCR | Phần đệm | Đúng cả biển (55) | Tỷ lệ ký tự sai |
|---|---|---|---|
| SVTRv2 (đang dùng) | 0,15 (trước khi sửa) | 13 | 37,7% |
| SVTRv2 | 0,10 | 14 | 31,7% |
| SVTRv2 | 0,05 | 19 | 25,2% |
| SVTRv2 | 0,03 | 19 | 23,4% |
| **SVTRv2** | **0 (mặc định mới)** | **14** | **21,8%** |
| SE-ResNet34-C (trước 06/11) | 0,15 | 15 | 33,2% |
| SE-ResNet34-C | 0,05 | 27 | 17,4% |
| SE-ResNet34-C | 0 | 27 | 14,3% |

- **Cách sửa:** `tracking.ocr_padding` (mặc định 0): OCR đọc box detector cộng phần đệm này, cắt từ crop đã lưu; crop lưu vẫn giữ 15% cho người duyệt. Số track không đổi vì việc giữ hay loại track không phụ thuộc phần đệm. Snapshot tạo trước khi có tùy chọn vẫn đọc nguyên crop.
- **Kiểm tra lại qua đúng đường code của runner** (`PredictionRunner.detection_inputs` + `predict_joint`, SVTRv2): 14 → 18 biển đúng, tỷ lệ ký tự sai 38,4% → 21,8%. Số "đúng cả biển" dao động 2–4 biển giữa hai cách cắt chỉ khác nhau cách làm tròn pixel, nên chọn mức đệm theo tỷ lệ ký tự sai, chỉ số ổn định hơn: mức 0 thấp nhất với cả hai model.
- **Ghi nhận thêm:** trên footage này SE-ResNet34-C cũ đọc tốt hơn SVTRv2 ở mọi mức đệm (27 so với 14–19 biển đúng khi cắt sát), ngược với kết quả đo trên ICPR ngày 09/11. Đợt này chưa đổi model.
- **Giới hạn:** 55 track của một khung cảnh, nhãn không phải của người. Sau khi sửa vẫn chỉ khoảng 1/3 biển đúng cả chuỗi: crop xa cuối track mờ, biển nghiêng, và độ tin cậy từ 0,85 vẫn gồm nhiều biển sai (SVTRv2 cắt sát: 13 đúng trong 29 track từ 0,85).
- Dữ liệu và script: `data/evaluation/ocr_padding/` (không commit).
- **Theo bề rộng ảnh crop lưu** (đã cộng viền 15% mỗi bên; cùng 55 track, cắt sát). Bản trước ghi nhầm đây là bề rộng biển; sửa ngày 23/11/2026. Crop dưới 70 px: SVTRv2 đọc đúng 11/25, SE-ResNet34-C 15/25. Crop từ 70 px: SVTRv2 chỉ 3/30, SE-ResNet34-C 12/30. Thu nhỏ ảnh còn 48 px trước khi đọc giúp SVTRv2 một chút (3 → 6/30 ở nhóm crop lớn) nhưng vẫn kém xa model cũ. Tính theo bề rộng biển thật thì SVTRv2 kém ở mọi cỡ, xem mục "Vì sao SVTRv2 đọc kém hơn trên camera thật".

## Biển nghiêng (21/11/2026)

- **Hiện tượng:** sau khi cắt sát (mục trên), biển rõ vẫn bị đọc sai vài ký tự, thường ở cuối biển (`ENZ2E12` → `ENZ2E32`, `TQE1J16` → `TQE3336`).
- **Nguyên nhân:** camera đặt cao và lệch so với làn xe, nên biển trong ảnh nghiêng. Trên 55 track có nhãn, góc nghiêng trung vị là 9,5°, và 93% track nghiêng từ 4° trở lên. Ảnh train ICPR là biển gần như nằm ngang; khi resize vào khung 128×40 (SVTRv2) hoặc 192×48 (SE-ResNet34-C), dòng chữ nghiêng chéo qua khung và ký tự ở hai đầu bị cắt hoặc méo.
- **Cách sửa:** `tracking.ocr_deskew_degrees` (mặc định 15). Mỗi track đo một góc nghiêng: với từng crop (box detector cộng 5%), nhị phân Otsu, xoay từ −15° đến 15° bước 0,5°, chọn góc mà tổng điểm đen theo từng hàng có phương sai lớn nhất; góc của track là trung vị 5 góc. Crop được xoay quanh tâm box rồi cắt đúng cỡ biển khi nằm ngang. Crop lưu làm bằng chứng không đổi.
- **Kết quả** (cùng 55 track và nhãn của mục trên, O=Q và I=J; chạy qua đúng đường code `PredictionRunner.detection_inputs` + `predict_joint`; tham số chọn trước, không tinh chỉnh trên bộ này):

| OCR | Xoay thẳng | Đúng cả biển (55) | Tỷ lệ ký tự sai | Độ tin cậy ≥ 0,85: đúng / số track |
|---|---|---|---|---|
| SVTRv2 (đang dùng) | không | 18 | 21,8% | 15 / 31 |
| **SVTRv2** | **có** | **29** | **11,9%** | **27 / 46** |
| SE-ResNet34-C | không | 26 | 15,3% | 22 / 34 |
| **SE-ResNet34-C** | **có** | **44** | **4,7%** | **44 / 54** |

- 8 biển trong ảnh chụp màn hình user gửi (camera "BC – Pau da Viola", phiên 16:24 UTC; một track là đèn hậu, một biển quá mờ để gán nhãn): phiên đó còn đọc nguyên crop có viền 15% vì API chạy từ trước khi #79 được merge, nên chỉ đúng 2/6. Cắt sát + xoay thẳng: SVTRv2 5/6, SE-ResNet34-C 5/6.
- **Ghi nhận:** trên footage này SE-ResNet34-C cũ vẫn tốt hơn SVTRv2 rõ rệt (44 so với 29 biển đúng). Pipeline `pbl6-resnet34c-joint5-v2` được thêm để chọn theo camera; pipeline mặc định chưa đổi.
- **Giới hạn:** nhãn do Claude đọc từ crop (nhãn người ngày 06/12/2026 ở mục "Nhãn người cho hai bộ camera thật"); một khung cảnh, ban ngày. Cách đo góc dựa vào nền biển sáng chữ tối, nên chưa kiểm tra trên biển nền tối hoặc biển bị lóa.

## Xe bị sót trên camera Balneário Camboriú (21/11/2026)

- **Câu hỏi:** người dùng thấy nhiều xe đi qua mà không có kết quả. Xe bị mất ở bước nào, và phần nào do khâu theo dõi (không phải do OCR đọc sai rồi tìm không ra)?
- **Cách đo:** phút 10–14 (240 giây) của hai video phát lại sáng 21/11, 1920×1080, 30 fps: "BC – Pau da Viola" và "BC – San Telmo". Cùng một lượt đọc video chạy hai thứ:
  - pipeline thật: `TrackSession` với đúng snapshot của phiên live (lấy mẫu 8/12/15 fps, ảnh detector 1280 px, empty-scene gate, `association_reach` 1,5, `max_track_seconds` 30), ghi lại mọi box detector, box tracker và lý do loại track;
  - tham chiếu: detector ở **mọi khung** với ảnh 1920 px, BoT-SORT riêng. Một "lượt xe" của tham chiếu là track có ít nhất 10 box; track đứng yên (xe đỗ) và track chạm mép đoạn được tách riêng.
  - Một lượt xe được coi là "pipeline giữ được" khi có track được lưu chứa box trùng (IoU ≥ 0,3) với box tham chiếu cùng khung. Kết quả của phiên live thật (đọc từ database, cùng đoạn video) được đối chiếu theo cách giống hệt.

| Camera | Lượt xe đang chạy | Pipeline giữ | Biển ≥ 50 px | Biển < 50 px | Phiên live thật giữ |
|---|---|---|---|---|---|
| Pau da Viola | 57 | 48 | 40/41 | 8/16 | 47 |
| San Telmo | 62 | 50 | 30/30 | 20/32 | 50 |

- **Biển rộng từ 50 px gần như không bị sót** (70/71; lượt duy nhất là một xe tải mà detector chỉ thấy ở 4 khung). Các lượt bị sót còn lại đều là biển 18–44 px hiện trong khung 0,3–2 giây: xe máy (biển vuông 2 dòng), ô tô ở xa, một xe van. Ở 8 khung/giây lấy mẫu, detector chỉ thấy các biển này ở 0–8 khung, và tracker nối được tối đa 3–4, chưa đủ 5 khung để thành track.
- Phân loại 21 lượt bị sót: 11 bị loại vì "ít hơn 5 khung hợp lệ", 9 không bao giờ được tracker xác nhận (detector thấy 1–2 lần), 1 detector ở 1280 px không thấy.
- **Bỏ khung khi GPU không kịp không làm mất xe:** phiên live thật bỏ 4.767/81.000 (Pau da Viola) và 2.928/81.000 (San Telmo) khung đọc, nhưng giữ 47 và 50 lượt, gần bằng chạy offline không bỏ khung (48 và 50).
- Xe đỗ bên đường (5 và 3 lượt) không thành track; đây là chủ ý của empty-scene gate và không phải xe cần tìm.

**Thử cấu hình khác trên đoạn Pau da Viola** (tham chiếu giữ nguyên):

| Cấu hình | Lượt giữ (57) | Biển < 50 px (16) | Giây GPU detector / 240 giây video |
|---|---|---|---|
| Đang dùng | 48 | 8 | 86 |
| Cho phép track 4 ảnh (`min_frames` 4) | 50 | 9 | 84 |
| Lấy mẫu 15/20/25 fps | 53 | 12 | 171 |
| Lấy mẫu 15/20/25 fps + track 4 ảnh | 53 | 12 | 155 |

- Lấy mẫu dày hơn cứu thêm 5 lượt (đều là biển nhỏ) nhưng gấp đôi thời gian GPU: khoảng 0,7 giây GPU mỗi giây video, nên hai camera trên một GPU không còn chạy kịp thời gian thực. Pipeline thử nghiệm `pbl6-svtrv2-regional-joint5-hfps-v1` đã có sẵn cấu hình này cho trường hợp chỉ chạy một camera.
- Track 4 ảnh cứu thêm 2 lượt, không tốn GPU, nhưng đã được tắt ở giai đoạn 12 vì chất lượng OCR của track ngắn.
- **Chưa đổi mặc định.** Các biển được cứu thêm đều dưới 50 px. Ở cỡ đó OCR chưa được đo đủ (bộ 55 nhãn ở trên không có biển nào dưới 40 px, chỉ 14 biển rộng 40–49 px), nên chưa biết giữ thêm chúng có ra biển số dùng được hay không.
- **Kết luận:** với hai camera này, phần lớn cảm giác "bị sót" không đến từ khâu theo dõi. Mọi biển đủ lớn đều thành track. Biển đọc sai thì tìm theo biển đúng không ra, và trước khi sửa phần đệm, OCR đọc sai khoảng 3/4 biển (mục trên).
- **Giới hạn:** tham chiếu cũng dùng cùng detector, nên xe mà YOLO không thấy ở bất kỳ khung nào, kể cả với ảnh 1920 px, không có trong phép đo. Mỗi camera chỉ đo một đoạn 4 phút ban ngày.
- Dữ liệu và script: `data/evaluation/missed_tracks/` (không commit).

## Vì sao SVTRv2 đọc kém hơn trên camera thật (23/11/2026)

- **Câu hỏi:** trên ICPR, SVTRv2 đọc đúng nhiều hơn SE-ResNet34-C (79,6% so với 77,1%), nhưng trên camera Balneário Camboriú lại kém hơn hẳn. Vì sao?
- **Cách đo:** cùng 55 track có nhãn của hai mục trên (O=Q, I=J), cắt sát và xoay thẳng, chạy qua đúng code của runner. Ngoài cách đọc bình thường (ghép 5 khung), đo thêm:
  - đọc từng khung riêng (một crop lặp lại 5 lần);
  - thu nhỏ mỗi crop còn rộng 48 px (cỡ ICPR) trước khi đọc.

| Model | ICPR test (cùng nguồn với dữ liệu train) | Camera Camboriú (55 track) |
|---|---|---|
| SVTRv2 | 79,6% | 29 (53%) |
| SE-ResNet34-C | 77,1% | 44 (80%) |

**Đã loại trừ:**
- **Cỡ biển:** biển (box detector) rộng 40–75 px, 80% trong khoảng 45–69 px, trung vị 56 px, gần cỡ crop ICPR (39–56 px). SE-ResNet34-C hơn ở mọi nhóm cỡ:

  | Bề rộng biển | Số track | SVTRv2 đúng | SE-ResNet34-C đúng |
  |---|---|---|---|
  | dưới 50 px | 14 | 5 | 8 |
  | 50–59 px | 22 | 14 | 20 |
  | từ 60 px | 19 | 10 | 16 |

  Thu nhỏ về 48 px: SVTRv2 tăng từ 29 lên 32, SE-ResNet34-C giảm từ 44 xuống 43.
- **Ghép 5 khung:** đọc từng khung riêng, SVTRv2 chỉ đúng 53/275 khung (19%), SE-ResNet34-C đúng 141/275 (51%). Ghép 5 khung còn nâng SVTRv2 lên 53%. Không có track nào đọc đúng riêng từ 3 khung trở lên mà ghép lại sai.
- **Biển nghiêng:** cả hai model đều nhận ảnh đã xoay thẳng.
- **Ngưỡng:** cả hai đều cho độ tin cậy cao cả khi sai. Trung vị độ tin cậy của các lần đọc sai: SVTRv2 0,93, SE-ResNet34-C 0,99.

**Lỗi còn lại:**
- **So từng track:**
  - 15 track chỉ SVTRv2 sai;
  - không có track nào chỉ SE-ResNet34-C sai;
  - 8 track hai model đọc giống hệt nhau nhưng khác nhãn, nhiều khả năng nhãn sai;
  - 3 track cả hai đọc sai, mỗi model một kiểu.
- **Kiểu lỗi của SVTRv2:** dồn vào các chữ số chỉ khác nhau một nét nhỏ: 6 → 0 (8 lần), 9 → 7 (4 lần), 1 → 3 (2 lần). 13 trong 26 lần đọc sai chỉ lệch 1 ký tự.

**Kết luận:**
- **Vì sao con số ICPR không áp dụng được:** ICPR test là ảnh cùng nguồn với ảnh train, nên con số trên ICPR chỉ cho biết model học bộ dữ liệu đó tốt đến đâu.
- **Lệch miền dữ liệu:** footage Camboriú khác ICPR ở camera, góc quay, ánh sáng và mức nén video. SVTRv2 chịu sự khác biệt này kém hơn nhiều, còn SE-ResNet34-C giữ được mức đúng. Phép đo chưa tách được yếu tố nào ảnh hưởng nhiều nhất.
- **79,6% có thể lạc quan hơn thực tế:** nhóm không ghi lại SVTRv2 được train trên phần nào của ICPR.
- **Bộ test độc lập cho cùng kết luận:** 88 track mới ở `docs/REVIEW_2026-11.md` (mục 5): SE-ResNet34-C đúng 77%, SVTRv2 66%.

**Quyết định của nhóm (23/11/2026):** giữ SVTRv2 làm mặc định. Người dùng chọn model theo camera, hoặc ngay cạnh nút "Bật phiên" (FE #31).

- **Giới hạn:** nhãn do Claude đọc từ crop, một khung cảnh ban ngày. Cần nhãn người trước khi đưa con số vào báo cáo chính thức.
- **Nhãn người (06/12/2026):** đã có, xem mục "Nhãn người cho hai bộ camera thật". Trên 52 track còn ảnh, SE-ResNet34-C đúng 42 và SVTRv2 đúng 27.
- **Dữ liệu và script:** `data/evaluation/ocr_padding/svtr_why.py` và `svtr_why.json` (không commit).

## Bỏ khung khi chạy hai camera (24/11/2026)

- **Câu hỏi:** bản rà soát R14 ghi camera YouTube bỏ 1,45% khung khi chạy cùng một camera khác, vượt mức 1% của AT48. Bước chỉnh nghiêng mới thêm (#81) có phải nguyên nhân không?
- **Cách đo:** thống kê cuối của từng phiên live trong 6 ngày, lưu ở `live_sessions.stats`:
  - `stages.ocr.ms_per_track`: thời gian trung bình để chuẩn bị ảnh, chỉnh nghiêng và đọc OCR một track;
  - `stages.detect.ms_per_frame`;
  - `frames_dropped / frames_read`.
  
  Phép tìm góc nghiêng đo riêng: 3,6 ms mỗi ảnh crop cỡ 73×24 px, tức khoảng 18 ms cho 5 ảnh của một track.

| Phiên (giờ Việt Nam) | Camera chạy cùng lúc | Chỉnh nghiêng | Track | OCR mỗi track | Detector mỗi khung | Khung bị bỏ |
|---|---|---|---|---|---|---|
| 21/11 10:35, Pau da Viola 45 phút | 1 | không | 940 | 127 ms | 33 ms | 0,05% |
| 21/11 13:50, Santelmo 52 phút | 1 | không | 284 | 47 ms | 33 ms | 0% |
| 21/11 20:17, Pau da Viola + San Telmo | 2 | không | 685 + 652 | 250 + 253 ms | 53 + 52 ms | 5,89% và 3,61% |
| 21/11 23:48, Demo 14 phút | 1 | có | 294 | 108 ms | 38 ms | 0,09% |
| 22/11 00:23, Pau da Viola 6 phút (SE-ResNet34-C) | 1 | có | 118 | 108 ms | 36 ms | 0,30% |
| 23/11 20:34, Dom Cordoni + Pizza Hot 30 phút (SE-ResNet34-C) | 2 | có | 604 + 587 | 203 + 267 ms | 43 + 44 ms | 1,44% và 2,22% |

- **Không do chỉnh nghiêng:**
  - phép tìm góc chỉ chiếm khoảng 18 ms trong 100–270 ms của một track;
  - cặp hai camera chạy *không* chỉnh nghiêng (21/11) còn bỏ nhiều khung hơn (5,89% và 3,61%).
- **Nguyên nhân:** việc xử lý mỗi track chạy ngay trong vòng lặp đọc khung (`LiveRunner._record`, `app/live/runner.py`): ghi ảnh bằng chứng, chuẩn bị ảnh, chỉnh nghiêng, OCR. Trong lúc đó luồng đọc vẫn nhận khung vào hàng đợi; hàng đợi đầy thì khung bị bỏ. Khi hai camera dùng chung GPU, mỗi track mất gấp đôi thời gian (khoảng 250 ms so với 50–130 ms), nên một loạt xe đi qua cùng lúc dễ làm đầy hàng đợi.
- **Ảnh hưởng thực tế nhỏ:** mục "Xe bị sót trên camera Balneário Camboriú" cho thấy bỏ tới 5,9% khung vẫn giữ 47/48 và 50/50 lượt xe, vì xe nào cũng xuất hiện ở nhiều khung.
- **Hướng sửa nếu cần đạt AT48:** đưa việc xử lý track ra một luồng nền, để vòng lặp đọc khung không phải chờ OCR. Đây là thay đổi về đồng bộ giữa các luồng (thứ tự sự kiện, bộ đếm, đóng phiên phải chờ các track còn dở), nên cần làm và đo riêng. Thu nhỏ phép tìm góc chỉ tiết kiệm khoảng 10 ms mỗi track, không đủ.

### Sau khi đưa OCR ra luồng nền (24/11/2026)

- **Thay đổi:** mỗi epoch có một `TrackWorker` (`app/live/runner.py`). Vòng lặp đọc khung chỉ giao track đã xong cho nó; luồng này ghi bằng chứng và đọc OCR lần lượt, đúng thứ tự.
  - Hàng đợi tối đa 32 track. Đầy thì vòng lặp chờ như trước, không giữ khung của vô số track trong RAM.
  - Hết epoch (mất kết nối, dừng, hết video) thì mọi track đã giao được ghi xong trước trạng thái kế tiếp, nên thứ tự sự kiện và số track cuối phiên không đổi.
  - `stats.stages.ocr` có thêm `pending` (track đang chờ đọc) và `peak_pending` (nhiều nhất cùng lúc); trace `track_ocr` có thêm `queued_ms`.
- **Cách đo (A/B):**
  - hai video 30 phút của phiên 23/11 (Dom Cordoni và Pizza Hot, 1080p 30 khung/giây) phát cùng lúc theo tốc độ thật;
  - chạy trong một tiến trình live độc lập (`python -m app.live --host`, như worker), cùng pipeline SE-ResNet34-C có chỉnh nghiêng, cùng máy và GPU (RTX 4060 Laptop);
  - chạy code cũ (main `7317261`) rồi code mới, liền nhau.

| Camera | Code | Khung bị bỏ | Track | Đọc rõ | OCR mỗi track (trung vị / p95) | Chờ trong hàng đợi (trung vị / p95 / lâu nhất) | Track chờ nhiều nhất |
|---|---|---|---|---|---|---|---|
| Dom Cordoni | cũ | 668 / 53 980 (1,24%) | 601 | 365 | 136 / 501 ms | — | — |
| Dom Cordoni | mới | **0 / 54 000 (0%)** | 602 | 360 | 123 / 532 ms | 0,6 / 685 / 2 229 ms | 5 |
| Pizza Hot | cũ | 1 479 / 54 000 (2,74%) | 592 | 455 | 128 / 574 ms | — | — |
| Pizza Hot | mới | **401 / 54 000 (0,74%)** | 596 | 450 | 132 / 595 ms | 0,7 / 784 / 1 513 ms | 4 |

GPU dùng trung bình 38% (cũ) và 37% (mới); VRAM cao nhất 5,2 và 5,5 GB.

- **Kết quả:** cả hai camera xuống dưới mức 1% của AT48. Trước khi sửa là 1,24% và 2,74%; phiên thật 23/11 trên cùng hai video là 1,44% và 2,22%.
- **OCR không nhanh hơn** (trung vị vẫn khoảng 120–130 ms); khác biệt là vòng lặp đọc khung không còn phải chờ.
  - Trung vị thời gian một track chờ trong hàng đợi dưới 1 ms.
  - Một đoàn xe làm hàng đợi lên tối đa 5 track (sức chứa 32), chờ lâu nhất 2,2 giây. Kết quả của các xe đó vì thế hiện chậm hơn tối đa chừng ấy.
- **401 khung còn bị bỏ ở Pizza Hot** dồn vào 12 đợt ngắn (dài nhất khoảng 10 giây).
  - Lúc đó hàng đợi OCR trống và không có xe nào đang được bám, nên không do OCR.
  - Nhiều khả năng do CPU: hai luồng 1080p giải mã cùng lúc, thêm các lần ffmpeg cắt clip. Camera phát lại cắt clip từ file video gốc (khoảng 1 GB); camera YouTube cắt từ các đoạn ghi đệm nên nhẹ hơn.
- **Số track và số biển đọc rõ gần như không đổi:** 1 193 → 1 198 track, đọc rõ 820 → 810. Chênh lệch là do khung được lấy mẫu khác nhau giữa hai lần chạy.
- **Lưu ý:** trong phút cuối của lần đo code cũ có một lần build giao diện khoảng 10 giây, làm Pizza Hot bỏ thêm nhiều nhất khoảng 100 khung. Bỏ phần đó đi thì kết luận vẫn như trên.

## Thử tải với 2 triệu lượt đọc (25/11/2026)

- **Câu hỏi:** database thật mới có khoảng 4,7 nghìn lượt đọc (103 MB), nên trang nào cũng nhanh. Với hạn lưu mặc định 7 ngày, 20 camera mà mỗi camera 10 nghìn xe một ngày đã giữ khoảng 1,4 triệu lượt. Các trang tra cứu khi đó còn dùng được không?
- **Cách đo:** `scripts/load-test.mjs`, chạy sau `npm run build`, cần `PG_BIN` như bộ test.
  - Script dựng một cụm PostgreSQL tạm dưới `data/` và áp đủ migration; database thật không bị đụng tới.
  - Dữ liệu giả:
    - 20 camera trong 180 ngày, 2 triệu lượt đọc, mỗi lượt 5 crop (10 triệu dòng `plate_detections`);
    - 300 nghìn biển lặp lại như xe đi làm (biển gặp nhiều nhất có 3 590 lượt), 10 000 biển theo dõi;
    - database 7,2 GB.
  - Đo qua API thật: đăng nhập admin, gọi HTTP ngay trên máy. Mỗi kịch bản chạy khởi động 1 lần rồi 7 lần, lấy trung vị và lần lâu nhất; câu SQL chạy quá 120 giây bị hủy.
  - "Trước" là main `017d912`. "Sau" là bản sửa, đo trên cùng dữ liệu sau khi áp migration 0021 (dựng index cho 2 triệu dòng mất 8 giây).
  - Máy: laptop RTX 4060, 15 GB RAM; hệ thống thật vẫn chạy song song.

| Kịch bản | Trước | Sau |
|---|---|---|
| Trang Kết quả, không lọc | 5,5 s (lâu nhất 7,3 s) | 5,5 s (lâu nhất 6,3 s) |
| Kết quả gộp theo lượt xe | quá 120 s (bị hủy) | quá 120 s (bị hủy) |
| Một camera, một ngày | 165 ms | 172 ms |
| Tìm biển chính xác, biển gặp nhiều (3 590 lượt) | 80 ms | 88 ms |
| Tìm biển chính xác, biển hiếm | 16 ms | 16 ms |
| Tìm "có chứa" 3 ký tự (mặc định của trang Kết quả) | 357 ms | **108 ms** |
| Tìm gần đúng, đọc sai 1 ký tự | 6,5 s | **165 ms** |
| Hành trình, chính xác | 350 ms | 299 ms |
| Hành trình, gần đúng | 4,6 s | **286 ms** |
| Dung lượng lưu trữ (admin) | 21,5 s | **367 ms** |
| Sức khỏe hệ thống (admin) | 56 ms | 62 ms |
| Nhập một track mới (watchlist 10 000 biển) | 163 ms | 157 ms |

- **Đã sửa:**
  - **Tìm "có chứa":** thêm index trigram `pg_trgm` (migration 0021), dùng được cho đoạn từ 3 ký tự.
  - **Tìm gần đúng** (trang Kết quả và Hành trình, biển 5–7 ký tự):
    - trước đây máy tính `levenshtein()` trên từng lượt đọc;
    - giờ tra khoảng 400 "khung biển" cách đúng 1 ký tự trong index `plate_skeleton` có sẵn;
    - kết quả giống hệt (test cũ không đổi, hàm `plateSkeleton()` được kiểm tra khớp với hàm SQL);
    - biển từ 8 ký tự (cho lệch tới 2 ký tự) vẫn duyệt toàn bộ.
  - **Trang Dung lượng lưu trữ:** trước đây mỗi camera chạy một truy vấn con riêng, tức là đọc toàn bộ track một lần cho mỗi camera. Giờ chỉ còn một phép cộng gộp cho mọi camera.
- **Còn chậm, chưa sửa** (cần đổi cách phân trang, nên để quyết riêng):
  - **Trang Kết quả không lọc, 5,5 giây.** Mỗi lần mở, API đếm tổng (`count(*)`) và sắp xếp cả 2 triệu lượt theo `coalesce(captured_from, uploaded_at)`. Biểu thức này nằm trên hai bảng nên không index nào dùng được.
    - Hướng sửa: lưu thời điểm sắp xếp ngay trong `recognition_jobs` kèm index; đếm có giới hạn (hiện "10 000+") hoặc mặc định chỉ lấy 7 ngày gần nhất.
  - **Gộp theo lượt xe, quá 120 giây.** Phép gộp (`DISTINCT ON` kèm hàm cửa sổ) chạy trên mọi lượt đọc rồi mới phân trang. Khi lọc theo camera hoặc thời gian thì vẫn nhanh, ví dụ tab lịch sử của trang Live.
    - Hướng sửa: bắt buộc chọn khoảng thời gian, hoặc lưu sẵn lượt xe thành một bảng riêng.
- **Không thành vấn đề:**
  - tìm biển chính xác 16–88 ms;
  - lọc theo camera và ngày khoảng 170 ms;
  - hành trình chính xác khoảng 300 ms;
  - nhập một track mới khi watchlist có 10 000 biển khoảng 160 ms, đủ nhanh cho nhịp vài track mỗi giây.
- **Phát hiện khác:** mỗi track live lưu lại nguyên snapshot pipeline, trung bình 2,7 KB trong database thật. Với 2 triệu track, riêng phần lặp này đã khoảng 5,4 GB; nên chỉ lưu một lần theo phiên. Bài thử dùng snapshot ngắn, nên database thật cùng quy mô sẽ lớn hơn 7,2 GB.
- **Ghi chú khi chạy:**
  - Lần đầu nạp cả 10 triệu dòng trong một câu lệnh làm máy hết RAM: mỗi dòng giữ một sự kiện kiểm tra khóa ngoại trong bộ nhớ tới cuối câu.
  - Script giờ nạp theo lô 250 nghìn dòng, tắt kiểm tra khóa ngoại khi nạp dữ liệu giả (dữ liệu tự nhất quán) và dựng index sau khi nạp. Tổng thời gian nạp khoảng 24 phút.
  - `--attach` đo tiếp trên một database đã nạp mà không phải nạp lại.

## Tìm kiếm xấp xỉ: các cách đọc khác của model (27/11/2026)

- **Câu hỏi:** khi model đọc sai biển, tìm biển thật có ra không? Ý tưởng ban đầu là sinh thêm các biến thể theo cặp ký tự trông giống nhau (`I/1`, `O/0`...). Trước khi làm, đo trên 3000 track ICPR test có nhãn đúng (`data/evaluation/icpr/test`, model SE-ResNet34-C).
- **Bảng ký tự giống nhau viết tay gần như vô dụng:**
  - Trong 682 lần đọc sai mà vẫn đủ độ dài, chỉ 30 lần (4%) thành đúng sau khi gộp `O/D/Q=0`, `I/L=1`, `Z=2`, `S=5`, `B=8`, `G=6` như `plate_skeleton()` đang làm.
  - Lỗi thật là nhầm trong cùng loại ký tự: `6↔8` (69 lần), `H↔M` (48), `B↔D` (48), `8↔9` (37), `4↔6` (33), `0↔8` (28), `1↔3` (27), `V↔Y` (24), `M↔N` (22).
  - `I↔1` gần như không xảy ra: biển Brazil cố định vị trí chữ và số, và bộ giải mã `beam_filter` đã buộc kết quả đúng định dạng. SVTRv2 cho bảng gần giống.
  - Mô phỏng thêm quy tắc "cho lệch 2 ký tự nếu cả hai là cặp hay nhầm" (cặp lấy từ tập validation): tìm ra 92,0% thay vì 90,8% (+1,2 điểm), nhưng số biển sai trả về tăng gấp đôi. Không làm.
- **Cách làm:** bộ giải mã CTC vốn đã tính 8 beam rồi bỏ đi, chỉ giữ cách đọc tốt nhất.
  - Giờ `decode_track` trả thêm `candidates`: tối đa 5 cách đọc đúng định dạng, kèm phần xác suất trong beam.
  - Giữ nguyên beam width 8, nên cách đọc chính không đổi: chạy lại 3000 track, **0 track** khác lần đo trước, với cả hai model.
  - Các cách đọc khác từ 2% trở lên được lưu vào `plate_candidates` (migration 0023). Kết quả chính vẫn là cách đọc được chọn; trạng thái "đọc rõ / tin cậy thấp" không đổi.
- **Cách đo:** chạy model trên tập test bằng `scripts/calibrate_icpr.py` (giờ ghi thêm `candidates`), rồi chấm bằng `node scripts/eval_candidates.mjs <readings.json>` (sau `npm run build`):
  - "Tìm ra": tìm biển đúng của từng track trong kho 3000 lần đọc, như trang Kết quả.
  - "Biển sai mỗi lần tìm": số track của biển khác cũng bị trả về.
  - Bảng cặp hay nhầm (`src/results/confusions.ts`) rút từ tập **validation** (`--confusions`, gộp hai model, cặp xuất hiện từ 6 lần), không lấy từ tập test.

| | SE-ResNet34-C | SVTRv2 |
|---|---|---|
| Biển đúng là cách đọc chính (top-1) | 77,1% | 79,6% |
| Biển đúng nằm trong 2 / 3 / 5 cách đọc đầu | 84,2% / 86,8% / 89,1% | 86,1% / 87,8% / 89,6% |
| Tìm ra bằng "Gần đúng" như trước | 90,8% | 91,9% |
| "Gần đúng" + cách đọc khác | 91,5% (+0,7) | 92,3% (+0,4) |
| Biển sai mỗi lần tìm (kho 3000 lần đọc) | 0,026, không tăng | 0,026, không tăng |
| Số cách đọc khác được lưu mỗi track | 1,1 | 1,0 |

- **Tìm ra thêm ít, vì sao vẫn giữ:**
  - Hầu hết cách đọc khác chỉ lệch 1 ký tự, mà "Gần đúng" vốn đã tìm được.
  - Nhưng cách đọc khác **tách kết quả đúng khỏi kết quả sai** rất rõ. Trong các kết quả gần đúng không trùng hẳn (ResNet): ở 411 kết quả đúng, 76,9% có biển cần tìm nằm trong cách đọc khác; ở 76 kết quả sai, chỉ 5,3%.
  - Cặp ký tự hay nhầm tách kém hơn: 65,5% so với 19,7%.
  - Khi kho lớn, mỗi lần tìm gần đúng kéo theo nhiều biển sai. Với tỷ lệ trên, kho 2 triệu lần đọc ước khoảng 17 biển sai mỗi lần tìm (ước thô). Xếp theo cách đọc khác đưa xe đúng lên đầu.
- **Thứ tự kết quả "Gần đúng"** (`match_score`, tăng dần):
  1. đúng biển, hoặc biển kia của cùng xe theo luật Mercosul (0);
  2. model cân nhắc biển này, xếp theo xác suất (1 − xác suất);
  3. lệch 1 ký tự thuộc cặp hay nhầm (1,5);
  4. gần đúng khác (2).
  Lần đọc đã duyệt thì không dùng cách đọc khác.
- **Xác suất có đáng tin không** (tỷ lệ là biển đúng thật, ResNet):

| Phần xác suất | Cách đọc chính | Cách đọc khác |
|---|---|---|
| 0,9–1 | 97,8% (1 895 track) | — |
| 0,7–0,9 | 69,2% | — |
| 0,5–0,7 | 47,1% | — |
| 0,3–0,5 | 21,0% | 31,5% (203 cách đọc) |
| 0,1–0,3 | 2,7% | 11,2% |
| 0,02–0,1 | — | 6,0% |

  SVTRv2: cách đọc khác 0,3–0,5 đúng 31,3%, 0,1–0,3 đúng 10,5%. Vì vậy watchlist báo cả khi model cân nhắc biển theo dõi với xác suất từ 30% (`PLATE_ALERT_ALTERNATIVE_MIN`), nhưng tin ghi "có thể là": khoảng một lần trong ba là đúng xe.
- **Cho người duyệt:** ở 52% số track ResNet đọc sai, biển đúng nằm trong 4 cách đọc khác, nên chỉ cần chọn thay vì gõ lại.
- **Tốc độ** (`scripts/load-test.mjs`, giờ sinh cả cách đọc khác: 500 nghìn lần đọc, 550 nghìn cách đọc khác; cùng dữ liệu, 11 lần, trung vị):

| Kịch bản | main `79a6f01` | Bản này |
|---|---|---|
| Tìm gần đúng, đọc sai 1 ký tự (1 812 kết quả) | 128 ms | 92 ms |
| Hành trình, gần đúng | 79 ms | 87 ms |

  - Câu truy vấn dùng `BitmapOr` của index `plate_skeleton` và khóa chính: danh sách kết quả có cách đọc khác khớp được lấy trước một lần qua index `plate_candidates_text`, nên không quét cả bảng.
  - Tính lý do và điểm cho 1 800 dòng khớp tốn khoảng 10 ms.
  - Hai lần đo đầu cho "trước 111 ms, sau 197 ms", nhưng đo lại nhiều lần trên cùng dữ liệu thì không chậm hơn. Laptop vẫn chạy việc khác, nên từng lần đo dao động nhiều.
- **Chạy lại:**

```powershell
.\.venv\Scripts\python.exe -m scripts.calibrate_icpr --dataset data/evaluation/icpr/dataset `
  --split test --payload data/live/SESSION_ID/payload.json --out data/evaluation/icpr/candidates/r34c-test
npm run build
node scripts/eval_candidates.mjs data/evaluation/icpr/candidates/r34c-test/readings.json
node scripts/eval_candidates.mjs --confusions data/evaluation/icpr/validation/readings.json
```

## Tìm theo ký tự dễ nhầm (27/11/2026)

> Bảng 59 cặp và tầng "lệch 2 ký tự" ở mục này đã được thay bằng bảng 15 cặp ở mục "Bảng 15 cặp ký tự dễ nhầm" (29/11/2026) bên dưới.

- **Câu hỏi:** người dùng thấy biển `ABC3I34` trên Camera live, kiểm tra là đúng rồi tìm biển đó. Hệ thống có hiện thêm các lần đọc của cùng xe nhưng bị đọc khác ở ký tự dễ nhầm (`ABC3134`, `A8C3I34`…) không?
- **Cách làm** (`src/results/lookalikes.ts`):
  - Bảng 59 cặp ký tự dễ nhầm, gồm:
    - 34 cặp giống hình, viết tay: `I/1`, `L/1`, `T/1`, `O/0`, `D/0`, `Q/0`, `B/8`, `3/8`, `S/5`, `Z/2`, `G/6`, `A/4`, `H/M`, `V/Y`…;
    - 34 cặp hai model OCR đã nhầm trên tập validation ICPR (`CONFUSION_PAIRS`: `6/8`, `8/9`, `4/6`, `B/D`…);
    - 8 cặp nằm trong cả hai.
  - Là các **cặp**, không gộp thành nhóm: 1 giống I và I giống L, nhưng không vì vậy mà 1 bị coi là giống mọi chữ giống L.
  - Từ biển cần tìm, sinh mọi cách viết khi đổi tối đa 2 ký tự (mỗi ký tự đổi một lần), cộng biển cũ ↔ Mercosul. Biển 7 ký tự có khoảng 500–800 cách viết; tra một lần trong index biển.
- **Đo trên 3000 track ICPR test:** tìm biển đúng của từng track trong kho 3000 lần đọc (`node scripts/eval_candidates.mjs --similar <readings.json>`).

| Cách tìm | SE-ResNet34-C: tìm ra | Biển sai mỗi lần tìm | SVTRv2: tìm ra | Biển sai mỗi lần tìm |
|---|---|---|---|---|
| Chỉ khớp chính xác | 77,1% | 0 | 79,6% | 0 |
| Lệch 1 ký tự dễ nhầm | **87,0%** | 0,007 | **88,8%** | 0,009 |
| Lệch tối đa 2 ký tự | 88,8% | 0,036 | 90,2% | 0,039 |
| Lệch tối đa 3 ký tự | 89,2% | 0,114 | 90,7% | 0,122 |

- **Đọc bảng:**
  - Đổi 1 ký tự dễ nhầm đã tìm ra thêm khoảng 10 điểm mà gần như không lẫn biển khác.
  - Cho đổi 2 ký tự chỉ được thêm khoảng 2 điểm, nhưng số biển sai tăng khoảng 5 lần.
  - Vì vậy giao diện hiện **hai tầng**: lệch 1 ký tự hiện ngay; lệch 2 ký tự hiện riêng, ghi "ít chắc hơn". API cho tới 3 ký tự (`max_changes`), mặc định 2.
  - Riêng bảng giống hình (đo trước khi làm) chỉ thêm khoảng 4 điểm: `I/1`, `O/0` gần như không xảy ra trên biển Brazil, vì định dạng cố định vị trí chữ và số. Bảng vẫn giữ các cặp này cho biển nơi khác.
- **So với "Gần đúng":**
  - "Gần đúng" (gộp ký tự giống nhau rồi cho lệch thêm 1 ký tự bất kỳ) tìm ra 90,8% nhưng lẫn 0,026 biển sai mỗi lần tìm.
  - "Xấp xỉ" lệch 1 ký tự lẫn ít hơn khoảng 4 lần và luôn nói rõ ký tự nào đã đổi.
- **Tốc độ** (500 nghìn lần đọc, `scripts/load-test.mjs`):
  - danh sách `match=similar`: 95 ms;
  - tóm tắt `/plates/{plate}/similar`: 50 ms;
  - tìm chính xác cùng biển: 73 ms.
- **Ví dụ thật để thử** (hai camera "… 30 phút", cùng xe đi qua hai camera nhưng đọc khác nhau):

  | Biển | Đọc thành | Cặp ký tự |
  |---|---|---|
  | `GKD4J31` | `GKD4J81` | 3↔8 |
  | `SDV2G62` | `SDV2G42` | 6↔4 |
  | `SXT5C88` | `SXT5C68` | 8↔6 |
  | `LSZ2E29` | `LSZ7E29` | 2↔7 |
  | `PZU2114` | `PZU2174` | 1↔7 |
  | `TQE2J36` | `TQE2J16` | 3↔1 |


## Bảng 15 cặp ký tự dễ nhầm và "Có thể đọc thành" (29/11/2026)

- **Yêu cầu, người dùng làm rõ:**
  - Từ biển vừa nhận diện, liệt kê thêm vài cách đọc khác có được khi thay ký tự model hay nhầm, kể cả khi dữ liệu chưa có lượt đọc nào như thế.
  - Chỉ trong camera hoặc video đang xem: các video cắt từ những lúc khác nhau, nên không có cách nào biết biển gần giống ở video khác có phải cùng xe không.
  - Chỉ dùng các cặp model hay nhầm nhất.
- **Cách chọn cặp** (`node scripts/eval_lookalikes.mjs`):
  - **ICPR:** đếm ký tự bị thay trong các lần đọc sai cùng độ dài của SE-ResNet34-C và SVTRv2 trên 1000 track validation (682 lần thay, có đáp án).
  - **Camera Balneário Camboriú:** cùng một xe trong cùng đoạn video bị hai lần xử lý đọc lệch đúng 1 ký tự. Dữ liệu là Pizza Hot 21/11: video upload (SVTRv2) so với khi phát lại làm camera (SE-ResNet34-C). Ghép theo thời gian, lệch tối đa 1,5 s, không dùng bảng ký tự nào: 476 lần.
  - **Điểm của mỗi cặp** = tỉ lệ trong ICPR + tỉ lệ trên camera. Giữ 15 cặp đầu.

| Hạng | Cặp | ICPR | Camera | Hạng | Cặp | ICPR | Camera |
|---|---|---|---|---|---|---|---|
| 1 | 6↔8 | 41 | 33 | 9 | O↔Q | 21 | 10 |
| 2 | I↔T | 2 | 36 | 10 | Q↔U | 5 | 20 |
| 3 | H↔M | 26 | 19 | 11 | 1↔3 | 16 | 11 |
| 4 | B↔D | 13 | 26 | 12 | 4↔6 | 22 | 4 |
| 5 | V↔Y | 16 | 20 | 13 | H↔N | 13 | 8 |
| 6 | C↔E | 6 | 25 | 14 | 8↔9 | 17 | 5 |
| 7 | B↔R | 12 | 19 | 15 | V↔W | 11 | 9 |
| 8 | 0↔8 | 14 | 17 | | | | |

- **Luật sinh cách đọc** (`readingVariants`):
  - đổi đúng 1 ký tự sang ký tự cùng cặp;
  - biển đúng mẫu Brazil (`LLLNNNN` hoặc Mercosul `LLLNLNN`, cùng luật với bộ giải mã) chỉ sinh biển đúng mẫu;
  - hai dạng biển cũ/Mercosul của một biển tính là một;
  - biển dưới 5 ký tự thì không sinh.
- **Đo trên ICPR test** (3000 track mỗi model). "Biển thật trong danh sách" tính trên các lần model đọc sai.

| Số cặp | Cách đọc mỗi biển | Biển thật trong danh sách (R34C / SVTRv2) | Thêm cách đọc model cân nhắc (≥ 2%) | Đọc đúng hoặc có trong danh sách | Lần lệch trên camera được bao |
|---|---|---|---|---|---|
| 10 | 4,0 | 20,9% / 21,3% | 52,3% / 49,1% | 89,1% / 89,6% | 47% |
| **15** | **6,4** | **29,2% / 30,1%** | **53,6% / 51,6%** | **89,4% / 90,1%** | **55%** |
| 20 | 9,2 | 33,6% / 33,7% | 54,8% / 52,7% | 89,6% / 90,4% | 62% |
| tất cả (153) | 61,9 | 55,4% / 55,2% | 60,6% / 58,9% | 91,0% / 91,6% | 79% |

- **Đọc bảng:**
  - **Hai nguồn bổ sung cho nhau:**
    - các cách đọc model tự cân nhắc (phần "model phân vân", trung bình khoảng 1 cách mỗi biển) đã có biển thật ở 49% lần đọc sai với R34C (43,7% với SVTRv2);
    - bảng 15 cặp thêm khoảng 5 điểm, nhất là khi model chắc chắn mà vẫn sai.
  - Với 15 cặp, danh sách khoảng 6 cách đọc vẫn đủ ngắn để đọc hết. Nâng lên 20 cặp chỉ thêm khoảng 1 điểm nhưng thêm 3 cách đọc mỗi biển.
  - Tính trên mọi lượt đọc, cách đọc chính của model đúng 77,1% (R34C). Khi tính cả danh sách thì 89,4% lượt có biển thật ngay trong cách đọc chính hoặc trong danh sách.
- **Thay đổi so với bảng 59 cặp:**
  - Bỏ `I/1`: 0 lần trong 2000 lần đọc ICPR, vì biển Brazil cố định vị trí chữ và số.
  - Bỏ `C/G` (hạng 21) và `3/8`, nên ví dụ cũ `GKD4J31`/`GKD4J81` không còn được nối.
  - Trên camera của dự án, `I/T`, `C/E`, `Q/U`, `B/D` lại hay lệch hơn hẳn so với trên ICPR.
- **`match=similar` với bảng mới** (`node scripts/eval_candidates.mjs --similar`):

| Model | Khớp chính xác | Xấp xỉ, lệch 1 ký tự | Biển sai mỗi lần tìm |
|---|---|---|---|
| R34C | 77,1% | 83,8% | 0,002 |
| SVTRv2 | 79,6% | 85,8% | 0,003 |

  Bảng 59 cặp tìm ra 87,0% nhưng lẫn 0,007 biển sai mỗi lần tìm. Bảng mới lẫn ít hơn khoảng 3 lần và chỉ đưa ra những cặp model thật sự hay nhầm.
- **Ví dụ thật** trên camera "Sáng 21/11 – San Telmo 09:00 (10 phút)":
  - Model đọc `MIL3B15`. Danh sách là `MTL3B15` (I→T), **`HIL3B15`** (M→H), `MIL3D15`, `MIL3R15`, `MIL1B15`, `MIL3B35`. Ảnh cho thấy biển thật là `HIL3B15`, đứng thứ 2.
  - Model đọc `SNI3C43` nhưng có cân nhắc `SNI3C41` (46%). Cách này đứng đầu danh sách, và ảnh cho thấy biển thật nhiều khả năng là `SNI3C41`.

## Ứng viên biển mờ: tối đa 3 ký tự chưa chắc (03/12/2026)

- **Cách làm:**
  - Model đọc xong thì căn từng ký tự của biển đã chọn với các khung CTC phát ra nó (Viterbi).
  - Lấy trung bình xác suất ở các khung đó, bỏ blank, chỉ giữ ký tự hợp với vị trí (`LLLDADD`).
  - Ký tự dưới 90% là "chưa chắc". Tối đa 3 ký tự kém chắc nhất được giữ 3 lựa chọn. Ứng viên là mọi tổ hợp các lựa chọn đó: 1–2 ký tự thì lấy hết (3 hoặc 9), 3 ký tự thì lấy 10 trong 27.
- **Đo:** 1000 track đầu của ICPR test (ảnh độ phân giải thấp, có nhãn), model SE-ResNet34-C, `beam_filter`.

| Số ký tự chưa chắc | Track | Đọc đúng ngay | Biển đúng có trong danh sách ứng viên |
|---|---|---|---|
| 0 | 503 | 96,4% | 96,4% |
| 1 | 223 | 62,8% | **87,0%** |
| 2 | 106 | 25,5% | **79,2%** |
| 3 | 168 | 6,0% | **25,6%** (chỉ 10 trong 27) |
| Tất cả | 1000 | **66,2%** | **80,6%** |

- **Nhận xét:**
  - Danh sách ứng viên chứa biển đúng thêm 14,4 điểm so với chỉ lấy cách đọc của model.
  - Có 11,8% track có hơn 3 ký tự chưa chắc, nằm ngoài giới hạn 3 ký tự.
  - Với 3 ký tự chưa chắc, biển thường mờ đến mức 3 lựa chọn mỗi ký tự không đủ.

## Nhãn người cho hai bộ camera thật (06/12/2026)

- **Câu hỏi:** các so sánh SVTRv2 và SE-ResNet34-C trên camera Balneário Camboriú (bộ 55 track ở mục "Biển nghiêng", bộ 88 track ở `docs/REVIEW_2026-11.md` mục 5) dùng nhãn do Claude đọc. Với nhãn người, kết luận có còn đúng không?
- **Ảnh dùng để gán:** job gốc của cả hai bộ đã bị xoá khỏi database, nên trang "Gán nhãn" trong ứng dụng không mở được.
  - **Bộ 88:** ảnh cắt còn trong `data/evaluation/review_2026-11/b3/data`.
  - **Bộ 55:** ảnh gốc đã bị xoá cả trên máy lẫn trên bucket. 52 track được cắt lại từ các trang ảnh ghép đã dùng để gán ngày 21/11, mỗi track vẫn đủ 5 ảnh. 3 track còn lại không còn ảnh nào.
- **Cách gán:**
  - Một thành viên nhóm gán trên một trang chạy trên máy. Mỗi track hiện 5 ảnh. Chữ máy đọc và nhãn của Claude đều được ẩn.
  - Ba lựa chọn giống `docs/LABELLING.md`: Lưu, Không đọc được, Bỏ qua.
  - **Bộ 88 gán 2 lượt.** Lượt 2 đọc lại mù 34 track mà nhãn người khác nhãn Claude. Chọn theo chỗ hai người đọc khác nhau, không theo chữ máy đọc, để việc sửa nhãn không kéo kết quả về phía model. Lượt 2 đổi 24/34 nhãn.
  - **Bộ 52 gán 1 lượt.**
- **Cách chấm:**
  - Nhãn người được đọc theo vị trí như `docs/LABELLING.md`: vị trí 1–3 là chữ, vị trí 4, 6 và 7 là số, nên O/0, I/1, S/5, B/8, Z/2, G/6 được chuyển theo vị trí. Quy tắc này chỉ đổi 2 nhãn.
  - O=Q và I=J được coi là như nhau. Track "không đọc được" không tính.
  - Chữ máy đọc là đúng các lần chạy đã ghi trong hai mục cũ (cắt sát + chỉnh nghiêng, ghép 5 khung, `beam_filter`), không chạy lại.

**Bộ 88 track (bộ kiểm tra độc lập):** 79 track đọc được, 9 không đọc được.

| Model | Ảnh đưa vào | Đúng cả biển (79) | Tỷ lệ ký tự sai | Đạt ngưỡng 0,85: đúng / số track |
|---|---|---|---|---|
| SVTRv2 | cắt sát + chỉnh nghiêng (đang dùng) | 47 (59%) | 9,9% | 45 / 70 |
| SVTRv2 | cắt sát, không chỉnh nghiêng | 33 (42%) | 16,1% | 32 / 57 |
| SVTRv2 | nguyên crop có đệm (trước #79) | 35 (44%) | 27,1% | 35 / 51 |
| **SE-ResNet34-C** | **cắt sát + chỉnh nghiêng** | **56 (71%)** | **6,0%** | **55 / 76** |
| SE-ResNet34-C | cắt sát, không chỉnh nghiêng | 45 (57%) | 9,4% | 44 / 69 |
| SE-ResNet34-C | nguyên crop có đệm | 38 (48%) | 23,1% | 35 / 49 |

- **Phân biệt Q/O và J/I:** SE-ResNet34-C đúng 53/79 (67%), SVTRv2 đúng 45/79 (57%).
- **Theo nguồn** (đúng / số track, SE-ResNet34-C so với SVTRv2):
  - Pau da Viola: 21/26 so với 13/26;
  - Dom Cordoni: 27/39 so với 27/39 (nguồn "Demo" 16/22 và nguồn "upload 2 giờ" 11/17, hai model bằng nhau ở cả hai);
  - Santelmo: 8/14 so với 7/14.
- **"Demo" và "upload 2 giờ" là cùng một video** (kiểm lại 24/12/2026): ảnh cắt của cả 44 track khớp khung hình tương ứng trong video Dom Cordoni 2 giờ ngày 13/11 (độ giống thấp nhất 0,996; 44 track của hai camera kia cũng khớp video của chúng). Vậy bộ 88 có 3 camera, không phải 4. Không xe nào bị tính hai lần: không có cặp track nào của hai nguồn trùng thời điểm.
- **Hai model khác nhau ở 11 track:** SE-ResNet34-C đúng riêng 10, SVTRv2 đúng riêng 1 (kiểm định McNemar chính xác, p = 0,012).
- **Nhãn người và nhãn Claude giống nhau ở 63/79 track.** Trên 63 track này, SE-ResNet34-C đúng 54 (86%) và SVTRv2 đúng 46 (73%).

**Bộ 55 track (còn 52 track có ảnh):** cả 52 đều đọc được.

| Model | Đúng cả biển (52) | Tỷ lệ ký tự sai | Đạt ngưỡng 0,85: đúng / số track |
|---|---|---|---|
| SVTRv2 | 27 (52%) | 11,5% | 25 / 43 |
| **SE-ResNet34-C** | **42 (81%)** | **4,1%** | **42 / 51** |

- **Theo camera:** Pau da Viola 27/33 so với 15/33; San Telmo 15/19 so với 12/19.
- **Nhãn người và nhãn Claude giống nhau ở 41/52 track.** Trên 41 track này: SE-ResNet34-C 38 (93%), SVTRv2 24 (59%).
- Chữ máy đọc của bộ này được lưu sau khi đã gộp O=Q và I=J, nên không tính được bảng phân biệt Q/O và J/I.

**Bộ 103 xe Pizza Hot (gán ngày 26/11/2026, so hai model ngày 24/12/2026):**
- **Dữ liệu:** 103 xe trong 10 đoạn 35 giây, rải đều trên video Pizza Hot 2 giờ (21/11, 11:00–13:00). Camera này không có trong bộ 88 và bộ 55. Nhóm gán bằng trang "Gán nhãn" của ứng dụng; 85 xe đọc được, 18 xe không đọc được.
- **Hai lần chạy trên cùng video:** phiên camera phát lại dùng SE-ResNet34-C, job upload dùng SVTRv2. Hai snapshot chỉ khác phần OCR. Cả 103 xe khớp nhau ở đủ 5 khung hình, nên hai model đọc đúng cùng những ảnh đó.

| Model | Đúng cả biển (85) | Tỷ lệ ký tự sai |
|---|---|---|
| SVTRv2 | 25 (29%) | 21,7% |
| **SE-ResNet34-C** | **42 (49%)** | **11,6%** |

- **SE-ResNet34-C đúng riêng 17 xe, SVTRv2 đúng riêng 0 xe** (p < 0,001).
- **Theo độ rộng biển (SE-ResNet34-C):** từ 80 px 27/40 (68%), 60–80 px 13/38 (34%), 40–60 px 2/7. 72/85 xe sai không quá 1 ký tự.
- **Chưa dùng hai tỷ lệ này làm độ chính xác của hệ thống, vì nhãn còn nhiều lỗi.** Nhãn mới gán một lượt, chưa đọc lại. Ở 27/85 xe, hai model cùng đọc ra một biển nhưng khác nhãn; trên nhiều ảnh, biển đọc được bằng mắt đúng như model (ví dụ nhãn `PVA4H32`, ảnh là `PYA4H32`). 7 nhãn còn sai cả định dạng biển Brazil.
- **Dùng được để so hai model:** cả hai bị chấm bằng cùng bộ nhãn, trên cùng ảnh.
- **Việc cần làm:** gán lại mù cả 103 xe như đã làm với bộ 88, rồi tính lại bảng trên.

**Kết luận:**
- Với nhãn người, SE-ResNet34-C đọc đúng nhiều hơn SVTRv2 ở cả ba bộ: hơn 12 điểm trên bộ 88, 29 điểm trên bộ 52, 20 điểm trên bộ 103. Model này không kém ở camera nào; riêng ở Dom Cordoni hai model bằng nhau.
- Cắt sát và chỉnh nghiêng (#79, #81) vẫn có tác dụng trên bộ 88, là bộ không dùng để chỉnh hai bước này: SVTRv2 từ 42% lên 59%, SE-ResNet34-C từ 57% lên 71%.
- Số đúng với nhãn người thấp hơn với nhãn Claude (bộ 88: 71% so với 77% và 59% so với 66%), nhưng thứ tự hai model không đổi.
- **Số nên đưa vào báo cáo:**
  - số chính: bộ 88 trên các track mà hai người đọc độc lập ra cùng biển (86% so với 73%), theo đúng quy tắc của `docs/LABELLING.md`;
  - số tham khảo: toàn bộ 79 track theo nhãn người (71% so với 59%);
  - bộ 103 chỉ dùng để nói SE-ResNet34-C tốt hơn SVTRv2 trên một camera thứ tư, chưa dùng tỷ lệ của nó cho tới khi gán lại.
  - Bộ 55 đã được dùng để chỉnh cách cắt ảnh và chỉnh nghiêng, nên chỉ là số phụ.

**Giới hạn:**
- **Một người gán.** Người đọc thứ hai là Claude, không phải người.
- **Nhãn của chính người gán chưa ổn định.** Khi đọc lại 34 track khó, người gán đổi 24 nhãn.
- **Phạm vi hẹp:** chỉ ban ngày, các camera trên cùng tuyến Av. Atlântica.
- **Dữ liệu:**
  - nhãn: `docs/validation/human-labels-2026-12.csv`, gồm nhãn người lượt cuối, nhãn lượt 1 với các track được xem lại, nhãn Claude và chữ hai model đọc. Bộ 103 ghi track bằng giây trong video và không có nhãn Claude;
  - trang gán, script chấm và ảnh: `data/evaluation/review_2026-11/b3/human/` và `data/evaluation/ocr_padding/human/` (không commit).
