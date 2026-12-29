# Relay Atlas Observatory

[![CI](https://github.com/song-nguyet/relay-atlas-observatory/actions/workflows/ci.yml/badge.svg)](https://github.com/song-nguyet/relay-atlas-observatory/actions/workflows/ci.yml)

**Live:** https://song-nguyet.github.io/relay-atlas-observatory/ · **GitHub:** https://github.com/song-nguyet/relay-atlas-observatory

Offline, zero-dependency dashboard để đọc và kiểm tra development pilot artifacts của `DRAFT-RELAY-ATLAS` (hub `song-nguyet.github.io`).

Mục tiêu: xem nhanh scope, controls, layer grid, prediction MAE/Spearman, deviations/limits và freeze blockers mà **không upload dữ liệu, không gọi mạng, không cài package ngoài**.

## Chạy

Mở trực tiếp `index.html` bằng trình duyệt, hoặc serve loopback:

```bash
python3 scripts/serve.py          # http://127.0.0.1:8765/
# hoặc đổi port
PORT=8799 python3 scripts/serve.py
```

Trong app, bấm **“Nạp pilot development đã đóng gói (thật)”** để xem ngay report + gate thật đã kiểm vào repo (không gọi mạng), hoặc nạp file:

- `relay_atlas_pilot_report.json` (bắt buộc để xem atlas)
- `relay_atlas_freeze_gate.json` (tùy chọn, để xem blockers; không có gate thì app hiển thị `UNKNOWN`, không suy đoán freeze_ready)
- một report thứ hai (tùy chọn) để so sánh delta prediction/map-class

Bundled development pilot hiện tại là **full 4×4 grid**: 32 cell × 5 seeds × 6 map classes = **960 rows**, 32 pair keys; prediction **không vượt constant baseline** (MAE `0.024769` vs baseline `0.019217`; Spearman `-0.159792`) và freeze vẫn blocked (7 blockers).

Bundled artifacts nằm ở `examples/relay_atlas_pilot_report.json` + `examples/relay_atlas_freeze_gate.json`;
`scripts/bundle_artifacts.py` sinh `src/bundled-artifacts.js` (cùng hash SHA-256, không network). Test kiểm
tra byte-identical/hash và fail-closed; chạy lại bằng `python3 scripts/bundle_artifacts.py` hoặc `npm run bundle`.

## Tính năng

- **Fail closed validation:** chỉ nhận `schema_version = neuralese-big-bet-result-v1`, `study_id = DRAFT-RELAY-ATLAS`, `status = pilot`, `evidence_class = internal_self_reported`, `development_only = true`, `confirmatory_claim = false`, rows đều là `development_exploratory` với `observed_delta_sym` hữu hạn; kiểm tra thêm duplicate row keys, row_count và tập seed khai báo phải khớp rows. Report có confirmatory claim/sai schema bị chặn.
- **KPI cards:** eligible families, rows, seeds, held-out pairs, prediction MAE vs constant baseline, Spearman ρ, freeze gate status.
- **Controls table:** mean target log-probability và mean margin cho text/no-sender/shuffled/random-map controls.
- **Layer & map-class atlas:** bar chart mean `Δ_sym` theo map class; heatmap lưới src layer × dst layer, gộp seed và hiển thị min/max/n khi hover.
- **Prediction uncertainty:** MAE, constant baseline, improvement, Spearman ρ, bootstrap 95% ranges (ghi rõ là descriptive, không phải confirmatory inference).
- **Freeze gate panel:** `freeze_ready`, eligible count vs minimum 3, blocker codes, metadata-only note, cross-check eligible_count giữa report và gate; gate lỗi fail closed với `invalid_gate_artifact`.
- **Seed spread:** bảng spread theo map class từ `uncertainties.per_cell_seed_ranges` (chỉ hiển thị dữ liệu report khai báo).
- **So sánh report:** nạp thêm report thứ hai để xem delta MAE/Spearman/ΔMAE-vs-constant và delta mean Δ_sym theo map class; cả hai report đều phải qua validation.
- **Deviations / limits / artifact hashes:** hiển thị nguyên văn deviation (ví dụ `two_family_pilot`, Pythia-70M reserved) và hash suite/audit/runner/measurement.
- **Seed spread & report comparison:** bảng spread theo `map_class` từ `uncertainties.per_cell_seed_ranges`; nạp thêm một report khác để xem delta MAE/Spearman/map-class mean (fail-closed nếu một trong hai report lỗi).
- **Gate cross-check:** đối chiếu `eligible_count` giữa gate và report; hiển thị badge mismatch thay vì im lặng.
- **Privacy/offline:** không có `fetch`, không upload, không external fonts/CDN; CSP `default-src 'self'; connect-src 'none'`; mọi DOM dùng `textContent`/`createElement`.

## Kiểm tra

```bash
node --test
```

Bộ test hiện có 12 test: schema validation sâu (duplicate/seed/scope), summary, layer aggregation, map-class summary, seed spread, report comparison, cross-check gate, gate fail-closed, và static scan bảo đảm app không có network code/external URL.

## Cấu trúc

```text
index.html             giao diện tĩnh, nút nạp bundled + file inputs cho report/gate/compare report
examples/              report + freeze gate development pilot thật (đã đóng gói)
scripts/bundle_artifacts.py  sinh src/bundled-artifacts.js từ examples (hash SHA-256)
src/bundled-artifacts.js     artifact bundle cùng origin, không fetch/mạng
src/analysis.js        logic thuần (UMD: chạy được trong browser và Node)
src/app.js             render DOM/SVG, không network, không innerHTML
src/styles.css         dark observatory theme, responsive
scripts/serve.py       static server chỉ bind loopback
tests/analysis.test.js node:test
```

## Giới hạn

- Chỉ là viewer cho **development pilot** đã có artifact thật; không tạo số liệu, không tạo report giả, không mở hidden split.
- Freeze gate là metadata-only; `freeze_ready: true` (nếu sau này có) không thay thế owner approval, preregistration, custodian/reveal rule hay external review.
- Không thay thế validator Python trong repo hub (`bench/big_bets/validate_result.py`); đây là lớp hiển thị/kiểm tra độc lập phía client.
- Chưa có audit độc lập/third-party reproduction nào cho pilot này.
