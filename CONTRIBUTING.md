<div align="right">
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="CONTRIBUTING.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="CONTRIBUTING.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Đóng góp cho Hoàng Đức Sell

Cảm ơn bạn muốn góp sức. Tài liệu này nói cách dựng môi trường, chạy kiểm tra và gửi thay đổi.

## Dựng môi trường

Cần một máy CachyOS / Arch có niri ≥ 26.04 và Quickshell 0.3.2 bản trong repo
(`quickshell-git` cũng chạy, xem [Yêu cầu](README.md#yêu-cầu)), cùng `nodejs` (chạy test) và `qt6-declarative` (`qmllint`).

```sh
git clone https://github.com/<tài-khoản-của-bạn>/hoangducdt-sell
cd hoangducdt-sell
scripts/install.sh --dry-run        # xem các gói cần có
scripts/link.sh                     # ~/.config/quickshell/hoangducdt → bản checkout này
scripts/dev-nested.sh               # niri lồng cô lập (D-Bus, config, runtime riêng; tắt máy bị chặn), shell từ repo
scripts/readme-shots.sh             # chụp lại ảnh README trong niri lồng, thông tin cá nhân thay bằng giá trị trung tính
```

`scripts/link.sh` không ghi đè nếu `~/.config/quickshell/hoangducdt` là một thư mục thật. Shell tự
nạp lại khi file thay đổi; lỗi QML xem bằng `qs log -c hoangducdt`. Kiểm tra trên phiên thật bằng
IPC (`qs -c hoangducdt ipc show`) và ảnh chụp màn hình.

## Kiểm tra

```sh
node --test 'tests/*.test.js'     # logic thuần (lib/*.js), bố cục màn đăng nhập, script với lệnh hệ thống giả
scripts/lint.sh                     # qmllint
scripts/smoke-headless.sh           # shell trong compositor headless (cage), bus riêng: nạp được, không lỗi QML
scripts/smoke-tour.sh               # như CI: shell trong niri headless, mở mọi panel / trang Cài đặt / kiểu giao diện (~90 giây)
scripts/quickshell-next.sh          # như CI "Quickshell next": build Quickshell master trong container rồi chạy smoke
shellcheck -S warning scripts/*.sh dev/*.sh dev/fake-cups/* .githooks/*   # như CI
npx eslint .                        # JavaScript (eslint.config.js; cài tạm: npm i --no-save eslint@9 @eslint/js@9 globals)
ruff check .                        # Python (ruff.toml)
actionlint                          # workflow GitHub Actions
(cd onedrive && go vet ./... && go run honnef.co/go/tools/cmd/staticcheck@2026.2.2 ./...)   # Go
npx markdownlint-cli2 "**/*.md"     # như CI (cấu hình: .markdownlint-cli2.yaml)
```

Sửa một trang Settings thì chạy `node scripts/gen-settings-index.js` (test báo nếu quên). CI chạy
đủ các bước trên cho mọi pull request.

## Quy tắc

1. **Test trước, sửa đúng nguyên nhân gốc.** Viết test tái hiện lỗi (thấy nó fail) rồi mới sửa. Không
   ẩn cảnh báo, không đoán: đọc mã và tài liệu trước. Logic thuần đặt trong `lib/*.js` để test được
   bằng node.
2. **Chuỗi hiển thị viết bằng tiếng Việt** qua `I18n.tr("…")` (`qs.services`), kèm bản dịch Anh và
   Trung trong `lib/i18n.js` (test báo chuỗi chưa dịch).
3. **Giao diện** lấy giá trị từ `Theme` (`qs.theme`), cấu hình qua `Config.get/set` (`qs.config`).
   Chọn kiểu/giá trị bằng ô xem trước trực quan, không dùng danh sách thả xuống.
4. **Không bao giờ đụng cấu hình thật trong test.** Test dùng cây thư mục cô lập (`HOME`/`XDG_*` tạm,
   bản sao `cp -rL`).
5. **File của người dùng chỉ ghi qua script ghi an toàn**: `scripts/niri-cfg-write.sh` (cấu hình niri,
   kiểm tra trên bản sao bằng `niri validate` trước khi ghi) và `scripts/app-cfg-write.sh`
   (kitty, GTK, fish, starship, Claude Code). Cả hai sao lưu vào
   `~/.local/state/hoangducdt/*-backups` và giữ nguyên symlink.
6. **Thay đổi cấu trúc** (thư mục mới, luồng dữ liệu chính, service mới): cập nhật hai sơ đồ trong
   [docs/architecture.md](docs/architecture.md) trong cùng commit.
7. **Mỗi việc một mục**: thêm mục vào [ROADMAP.md](ROADMAP.md) và một file `docs/X.Y-tên.md` từ
   [docs/_TEMPLATE.md](docs/_TEMPLATE.md) (tối đa ~120 dòng; lớn hơn thì tách mục con). Xong việc thì
   ghi nhật ký vào file đó và đánh `[x]`.
8. Quickshell 0.3.2: `component X:` trong file gốc `PanelWindow` không dùng được (tách file riêng);
   `Repeater` trong `Singleton` không tạo gì (dùng `Instantiator`); `set`/`unset` không đặt được làm
   tên signal.
9. Tài liệu và mã chỉ viết về chính dự án; ghi công dự án khác đặt trong [CREDITS.md](CREDITS.md).
10. **Tài liệu ba bản:** mọi tài liệu ở gốc repo (trừ `CHANGELOG.md`, `CREDITS.md`) và trong `docs/`, kể cả
    `ROADMAP.md`, có bản tiếng Việt (`X.md`, bản gốc), tiếng Anh (`X.En.md`) và tiếng Trung (`X.Zh.md`). Sửa một bản thì sửa cả ba trong cùng commit;
    `tests/translations.test.js` báo khi các bản lệch nhau.
11. **Không viết chú thích trong mã** (kể cả test, script, workflow): mã phải tự nói, lý do ghi ở tài liệu,
    commit hoặc tên test. Được giữ: dòng công cụ đọc (shebang, `shellcheck …`…), `TODO …` và chú thích duy nhất trong
    khối `catch { }` rỗng. `node scripts/comments.js` liệt kê, `--fix` xoá; `tests/no-comments.test.js` chặn.

## Commit

- Dòng tóm tắt ở thể mệnh lệnh, nói **làm gì**; phần thân nói **vì sao** (và cách đã kiểm tra nếu
  cần). Ví dụ: `fix(dock): keep pinned order when an app is removed`.
- Commit bằng danh tính git của chính bạn (`git config user.name` / `user.email`).
- Mỗi commit một việc trọn vẹn: test, lint và tài liệu đi cùng thay đổi.

## Pull request

1. Fork, tạo nhánh từ `main`.
2. Chạy đủ phần [Kiểm tra](#kiểm-tra); thay đổi giao diện thì đính kèm ảnh chụp màn hình.
3. Mở pull request ở trạng thái sẵn sàng (không draft): mô tả vấn đề, cách sửa, cách đã kiểm tra, và
   mục ROADMAP liên quan.
4. CI phải xanh. Người review có thể yêu cầu thêm test hoặc tách thay đổi.

## Hỏi đáp

Câu hỏi, ý tưởng, khoe cấu hình: [Discussions](https://github.com/hoangducdt/hoangducdt-sell/discussions). Báo lỗi và đề xuất cụ thể: mở [issue trên GitHub](https://github.com/hoangducdt/hoangducdt-sell/issues).
Lỗi bảo mật **không** mở issue công khai — xem [SECURITY.md](SECURITY.md).

Tham gia dự án là đồng ý theo quy tắc ứng xử: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Khi đóng góp, bạn đồng ý để thay đổi được phát hành theo giấy phép MIT của dự án.
