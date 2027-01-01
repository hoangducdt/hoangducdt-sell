# Hoàng Đức Sell — rule chung cho agent

Desktop shell Quickshell 0.3.2 (QML thuần, **không** plugin C++; `quickshell-git` được hỗ trợ khi nhánh chính còn cùng API — chỗ khác nhau bọc bằng `//@ if hasVersion(…)`: `docs/5.51-quickshell-compat.md`) cho niri 26.04 + kitty, CachyOS. Repo độc lập: phát triển, test, CI không cần `hoangducdt-dot`. Bộ cài `hoangducdt-dot` chỉ là một nơi dùng shell (clone từ GitHub, nên bản cài sạch chỉ có những gì đã push): giữ tương thích phần nó dùng (`scripts/install.sh`, tệp trong `~/.local/state/hoangducdt-dot/`); phía dot tự kiểm phần đó. Trả lời theo mục **Ngôn ngữ** ngay dưới.

## Ngôn ngữ (Việt · Anh · Trung)

- **Trả lời** bằng ngôn ngữ của chính tin nhắn người dùng: tiếng Việt, tiếng Anh hoặc tiếng Trung. Một tin nhắn lẫn nhiều thứ tiếng → theo thứ tiếng chiếm phần lớn câu; ngôn ngữ khác ba thứ này → vẫn theo tin nhắn. Ngắn gọn.
- **Tài liệu ba bản** — mọi tệp `.md` ở gốc repo (trừ `AGENTS.md`, `CLAUDE.md`, `CREDITS.md`) và mọi tệp trong `docs/`, gồm `ROADMAP.md`, `docs/DONE.md`, `docs/X.Y-*.md`, `docs/_TEMPLATE.md`: `X.md` tiếng Việt là bản gốc, `X.En.md` tiếng Anh, `X.Zh.md` tiếng Trung; đầu mỗi bản có khối badge chuyển ngôn ngữ trỏ đủ ba (tệp mục mới chép từ `_TEMPLATE` thì đổi tên trong badge). **Mỗi lần sửa một bản (kể cả cập nhật roadmap, nhật ký mục, `[x]`, chuyển dòng sang `DONE.md`), tự sửa cả ba trong cùng commit**, không chờ người dùng nhắc: cùng mục, danh sách, bảng, khối code, liên kết (anchor `#…` dịch theo tiêu đề; liên kết sang tài liệu ba bản khác trỏ đúng ngôn ngữ). Tạo tài liệu mới → tạo đủ ba bản. Dịch cả tài liệu: giao agent khác trên máy (A.6) hoặc sub-agent model rẻ (A.4); sửa vài dòng thì tự dịch. `tests/translations.test.js` báo khi thiếu bản hoặc lệch cấu trúc; câu chữ dịch thiếu thì test không bắt được — tự đối chiếu cả ba trước khi commit.
- **Đọc chỉ bản tiếng Việt** khi làm việc (B.1: `docs/X.Y-*.md` nghĩa là bản gốc, bỏ qua `*.En.md`/`*.Zh.md`); giới hạn kích thước tệp mục (E.3) tính trên bản gốc. **Một bản:** `AGENTS.md`, `CLAUDE.md`, `CREDITS.md` (tiếng Anh), commit message. Chuỗi giao diện theo quy tắc i18n riêng bên dưới.

## Công cụ (Claude Code · Codex · Antigravity)

Tệp này là nguồn duy nhất của rule dự án, dùng chung cho mọi agent: Codex và Antigravity tự nạp `AGENTS.md`; Claude Code nạp qua `CLAUDE.md` (`@AGENTS.md`). Sửa rule ở đây, không chép sang `CLAUDE.md`. Giữ tệp **< 24 000 byte** (Antigravity cắt phần thừa; test `tests/agents-md.test.js`). Mỗi repo tự giữ rule và công cụ của mình (git-guard, test, bảng kiểm audit…); trừ `agent-room`: mọi repo phải tương đương.

| Việc | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- |
| Rule dự án | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Ghi chú riêng máy (`CLAUDE.local.md`, gitignore) | tự nạp | đọc ở đầu phiên nếu có | đọc ở đầu phiên nếu có |
| git-guard lúc mở phiên | hook `SessionStart` (`.claude/settings.json`) | tự chạy `node scripts/git-guard.js session` trước commit đầu | như Codex |
| Chặn lệnh git / gh / ghi tệp cấu hình git trước khi chạy | hook `PreToolUse` | không có: git hook `.githooks/` + CI `identity` vẫn chặn | như Codex |
| Sub-agent: rẻ (A.4) / mạnh (A.5, F) | `sonnet`, `haiku` / `opus` + `effort` | nếu có: model nhỏ / model lớn, suy luận cao; không có thì tự làm | model nhẹ / model mạnh trong bộ chọn model |
| Được agent khác gọi (A.5, A.6, F): kiểm có → lệnh chạy không tương tác (prompt ở tệp; chỉ đọc \| được sửa) | `claude auth status` → `claude -p --permission-mode plan\|acceptEdits --model sonnet\|opus < <prompt> > <scratchpad>/claude.txt` | `codex login status` → `codex exec --skip-git-repo-check -s read-only\|workspace-write -C <repo> -o <scratchpad>/codex.txt - < <prompt>` | `agy` trong PATH (không có lệnh trạng thái: lỗi đăng nhập thì báo ngay) → `agy -p "$(cat <prompt>)" --sandbox --mode plan\|accept-edits --print-timeout 30m > <scratchpad>/agy.txt` |

## Quy tắc chung

> Phần riêng của dự án nằm sau khối này; chỗ nào phần riêng khắt khe hơn thì theo phần riêng. Mục tiêu: **chất lượng tốt nhất, chi phí (token, thời gian máy) thấp nhất**.

### A. Ngân sách phiên (trên mọi quy tắc khác)

1. **Ngưỡng dừng:** ngữ cảnh **≥ 90%** (cửa sổ ~400K token), giới hạn lượt 5 giờ **≥ 95%**, hoặc giới hạn tuần **≥ 98%** → **dừng ngay**, chỉ làm tiếp bước 2–3. **Gần** ngưỡng: không gọi sub-agent tốn nhiều token (audit, đo dài, quét rộng).
2. **Trước khi dừng / kết thúc lượt còn việc dở:** cập nhật phần **"▶ LÀM TIẾP TỪ ĐÂY"** của tệp mục (thay nội dung cũ, không chồng thêm): đã xong gì · đang dở ở đâu (tệp nào sửa dở) · **tiến trình đang chạy** (lệnh, PID, tệp kết quả, cách dựng lại nếu mất) · **lệnh bước kế tiếp** · các bước tiếp theo theo thứ tự; cập nhật dòng của mục trong chỉ mục roadmap. Việc dở vẫn commit, ghi chú "đang làm" — không để thay đổi chưa commit.
3. **Prompt bàn giao:** cuối lượt còn việc thì ghi cho người dùng **một prompt** (khối code) để `/clear` hoặc mở phiên mới rồi dán vào là làm tiếp: mục roadmap, tệp cần đọc, bước kế tiếp, lệnh kiểm tra, tiến trình đang chạy. Mở phiên làm tiếp: đọc "▶ LÀM TIẾP TỪ ĐÂY", kiểm tra tiến trình / tệp kết quả còn không rồi mới chạy tiếp.
4. **Tiết kiệm:** chỉ giao sub-agent khi phần việc lớn và tách riêng được (quét rộng nhiều tệp, đo dài, dịch cả tài liệu): model rẻ (bảng **Công cụ**), prompt tự đủ (mục tiêu, đúng tệp cần đọc, dạng kết quả) để nó không quét lại. Vài lần gọi công cụ là xong thì tự làm.
5. **Bế tắc thì giao ra, có hạn giờ:** một chỗ vướng đã thử ~3 hướng (hoặc ~30 phút) mà chưa ra nguyên nhân → dừng tự đào, giao **một sub-agent độc lập** mức tư duy bằng hoặc cao hơn (model mạnh, suy luận cao — bảng **Công cụ**) với prompt tự đủ: triệu chứng, cách tái hiện, những gì đã thử và đã bác, tệp liên quan, **giới hạn** (thời gian / số lượt, chỉ đọc hay được sửa) và dạng kết quả (nguyên nhân gốc + bằng chứng, hoặc "không tìm ra" + hướng còn lại). Hết hạn không ra → ghi vào tệp mục (đã thử, còn nghi) rồi chuyển việc hoặc hỏi người dùng. **Ý kiến độc lập từ agent khác:** máy có một / hai agent còn lại trong ba (dòng "Được agent khác gọi" của bảng **Công cụ**) → kiểm hạn mức như A.6 rồi giao thêm cho chúng **song song, chỉ đọc, cùng một prompt, không kèm giả thuyết của mình**; đối chiếu các câu trả lời, chỗ lệch nhau thì kiểm bằng mã / tài liệu gốc, không lấy theo số đông. Dùng cả khi cần ý kiến thứ hai cho quyết định thiết kế lớn hoặc khi người dùng hỏi.
6. **Giao việc cho agent khác trên máy:** agent đang chạy kiểm hai cái còn lại theo dòng "Được agent khác gọi" của bảng **Công cụ** (lệnh trong PATH + đã đăng nhập) và **hạn mức** bằng `node scripts/ai-quota.js claude|codex|agy`: thoát 0 gọi được · 3 hết hạn mức (5 giờ ≥ 90 %, tuần ≥ 95 %) → không gọi, chọn agent còn lại · 2 không rõ → chỉ giao việc nhỏ, gặp lỗi hạn mức thì dừng. Antigravity chia hạn mức theo nhóm model: chỉ dùng `--model` thuộc nhóm lệnh kiểm báo còn dùng được (tên model: `agy models`) → việc đáng giao (A.4), tự đủ, kiểm lại rẻ (dịch tài liệu ba bản, đọc–tóm tắt log / tệp lớn, sửa cơ học nhiều tệp, nháp test theo mẫu có sẵn, rà soát thứ hai một diff) giao agent đó **trước** sub-agent ở A.4. Mặc định chế độ chỉ đọc; chế độ được sửa chỉ khi việc là sửa tệp; model rẻ khi lệnh cho chọn; lâu thì chạy nền. Prompt tự đủ như A.4 và ghi rõ **không commit / push, không gọi tiếp agent khác**. Agent giao việc vẫn chịu trách nhiệm: đọc diff để lại, đối chiếu kết quả, chạy lint / test, tự commit (D). Không giao để **làm**: chẩn đoán khó, thiết kế, bảo mật / quyền root, audit F ngoài cách chia ở F (xin ý kiến chỉ đọc theo A.5 thì được). Agent được gọi lỗi / hết hạn mức → thử agent còn lại → sub-agent model rẻ như A.4.
7. **Phòng thảo luận:** người dùng bảo nhiều bên cùng bàn, hoặc (5) không gỡ được → đọc `docs/4.41-agent-room.md` (luật, cách mở, nhiều phiên cùng làm một việc) rồi dùng `scripts/agent-room`.

### B. Đọc tối thiểu

1. Bắt đầu: chỉ mục roadmap → **một** tệp mục → đúng các tệp nó liệt kê. Cần tìm thêm: tra bản đồ kiến trúc / điểm vào của mảng trước, **không quét cả repo**. Tệp lớn: `grep -n '^#'` rồi đọc đúng phần.
2. Tài liệu lệch với code → tin code, sửa tài liệu ngay trong lượt đó. Điều chưa chạy thật trên máy / tệp thật ghi rõ **"chưa kiểm chứng"**.

### C. Chất lượng

1. **Không đoán:** đọc mã/tài liệu liên quan trước khi sửa; thiếu thông tin thì nói rõ cần tệp nào hoặc hỏi lại.
2. **Lỗi: test tái hiện trước** (phải thấy fail) → sửa **đúng nguyên nhân gốc** → giữ test. Tính năng: có test cho logic thuần.
3. Build / lint / test **0 lỗi, 0 cảnh báo mới**; không ẩn cảnh báo (bắt buộc phải chặn thì ghi lý do trong commit).
4. Thấy vấn đề trong phần đang sửa (bug, không an toàn, logic trùng, chưa tối ưu) → sửa luôn cùng lượt; ngoài phạm vi mục đang làm → ghi vào roadmap, không lan sang việc khác.
5. Kiểm thật: chỉ đọc, hoặc trên bản sao / môi trường cô lập. Cấu hình, dữ liệu thật của người dùng: sao lưu trước khi ghi; sửa trực tiếp phải hỏi trước. Công cụ / harness thử nghiệm đưa vào repo (kèm lệnh trong tài liệu). **Dựng tạm thì phải dọn:** xong việc xóa ngay bản dựng, worktree, thư mục tạm mình tạo; thứ còn dùng thì ghi ở bàn giao.
6. **Không cá nhân hóa repo**: đường dẫn dữ liệu, phần cứng, tài khoản, quy trình và sở thích riêng của một người / một máy **không ghi vào tệp được commit** — để trong `CLAUDE.local.md` (đã gitignore; Claude Code tự nạp, công cụ khác đọc ở đầu phiên). Tài liệu dùng tên giữ chỗ (`<WORK>`, `<DATA>`…) định nghĩa trong tệp đó; số đo ghi "máy đo: <cấu hình>", không viết "máy này".
7. **Không viết chú thích trong mã** (mọi ngôn ngữ, cả test, script, CI, heredoc). Tên và cấu trúc phải tự nói; lý do ghi ở tài liệu mục, commit, tên test. Chỉ giữ: dòng công cụ đọc (shebang, `//@ …`, `shellcheck …`, `eslint-disable-next-line …`, `//go:…`, `# vN` của action), `TODO …`, chú thích duy nhất trong khối `catch { }` rỗng. Kiểm: `node scripts/comments.js` (`--fix` để xoá; `tests/no-comments.test.js` chặn).

### D. Commit

1. **Xong phần nào commit phần đó** (code + tài liệu + roadmap của phần đó cùng một commit), không dồn đến cuối; cuối lượt không còn thay đổi chưa commit. **Push chỉ khi người dùng bảo**, và chỉ sau khi đã chạy trên máy **đủ mọi bước CI** của repo (đọc `.github/workflows/*.yml`: test, lint, shellcheck, markdownlint, build…; thiếu công cụ thì `npx`/cài tạm) và tất cả qua.
2. **Tác giả là người dùng, không phải agent:** commit/PR đứng tên danh tính git của máy (`git config user.name/user.email`) nếu đó là người thật. Danh tính là `Claude`, `…@anthropic.com`, tên một agent khác hoặc trống (máy đám mây): lấy từ **tài khoản GitHub đang liên kết** (`gh api user` hoặc GitHub MCP `get_me`) rồi `git config user.name "<name|login>"` + `git config user.email "<id>+<login>@users.noreply.github.com"` (trong repo); không lấy được thì **hỏi**. **Chỉ** dùng `Claude <noreply@anthropic.com>` khi người dùng cho phép rõ ràng (người dùng tự chạy `git config gitguard.allowClaudeAuthor true`; hook chặn agent tự đặt). `scripts/git-guard.js` (cùng git hook `.githooks/`, đặt `core.hooksPath` — bắt cả lệnh vòng qua alias/script/biến môi trường) đặt danh tính và **chặn** commit/push sai tác giả — không lách hook. **Mở phiên** chạy `node scripts/git-guard.js session` (Claude Code tự chạy qua hook; công cụ khác và phiên mở ở thư mục chứa cả hai repo: agent tự chạy trước commit đầu tiên, `node <repo>/scripts/git-guard.js session` ngay tại thư mục cha — đặt danh tính, hook, tắt ký cho mọi repo con; máy đám mây ký commit bằng khoá của nó nếu không tắt); job CI `identity` chặn ở phía server commit sai tác giả / có chữ ký GitHub không xác minh được. Không đặt tác giả kiểu khác (`--author`, `-c user.*`, `GIT_AUTHOR_*`), không ghi tên/email cụ thể vào repo; không thêm dòng ký tên của bất kỳ agent nào ("Co-Authored-By: …", link phiên, "Generated with …") ở commit/PR/comment. PR mở ở trạng thái sẵn sàng.
3. **PR đang phát triển** (người dùng đã bảo mở): mở sớm; mỗi phần xong và qua đủ CI thì đẩy, rồi sửa ngay mô tả PR theo `.github/pull_request_template.md` cho đúng hiện trạng (Đã làm · Đang làm · Chưa làm), thay chứ không chồng thêm.

### E. Roadmap & tài liệu

1. **Mỗi thông tin đúng một tầng**, tầng dưới trỏ lên, không chép lại: `AGENTS.md` (điều đúng cho mọi yêu cầu) → bản đồ kiến trúc / điểm vào mảng → tệp chi tiết → tệp mục roadmap (việc còn lại, số đo + ngày) → mục đã xong.
2. **Chỉ mục roadmap giữ ngắn:** mỗi mục một dòng (số, tên vài chữ, nhãn mức `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` nếu có, liên kết tệp). Làm từ mức cao xuống. Không đánh lại số mục cũ.
3. **Tệp mục ≤ 120 dòng và ≤ 15KB**, một mục tiêu; vượt ngưỡng (hoặc phạm vi > 3 tệp code / > 2 logic độc lập) → tách mục con (`X.Y.1`…) trước khi viết tiếp. Tệp cũ đã quá ngưỡng: tách khi chạm tới lần sau. Việc phát sinh ghi vào tệp của chính mục đó.
4. **Xong mục:** cùng commit với việc cuối: đánh `[x]` (kèm ngày, kết quả đo), ghi phần đã kiểm chứng (lệnh, kết quả) và bẫy đã gặp, chuyển mục sang danh sách / thư mục đã xong.
5. Thêm tính năng, đổi cấu trúc thư mục hoặc luồng xử lý chính → cập nhật bản đồ kiến trúc / điểm vào mảng **cùng commit**. Thêm / đổi tên / chuyển tệp tài liệu → sửa mọi liên kết tới nó (`grep` tên tệp).

### F. Audit trước release

Chỉ chạy khi người dùng bảo; sau mỗi đợt tính năng lớn và trước mỗi lần release thì nhắc họ. Gồm **5 reviewer song song, độc lập, chỉ đọc** (Code & Reliability · Security & Privilege · Environment & Compatibility · End-User UX & Docs · Performance & Resource), theo bảng kiểm của dự án (phần riêng). **Chia 5 reviewer cho các agent có trên máy** (kiểm có + hạn mức như A.6), không dồn hết vào một: mỗi reviewer chạy trọn trong một agent; vai trò suy luận sâu nhất ở agent / model mạnh nhất còn hạn mức; vai trò cần chạy thật ngoài repo (niri lồng, đo dài, ghi ngoài thư mục repo) ở agent được phép chạy việc đó; agent đích hết hạn mức hoặc không có → chuyển reviewer sang agent khác cùng mức hoặc cao hơn (chỉ còn một agent thì chạy cả 5 ở đó). Agent ngoài chạy chế độ chỉ đọc, trả toàn văn báo cáo; agent chính lưu báo cáo và tổng hợp. Mỗi reviewer nộp **bảng phủ tệp**, đi **hết bảng kiểm** của vai trò, **chạy thật chỉ đọc** khi có thể, ≥ 10 giả thuyết đã bác, kiểm hồi quy các mục đã xong; mỗi phát hiện có tệp/dòng + kịch bản + `CONFIRMED`/`PLAUSIBLE` + test cần viết. Thiếu phần nào → `INCOMPLETE`, chạy lại agent đó; `READY` chỉ khi 0 CRITICAL/HIGH và đủ mọi phần. Không sửa repo trong lúc audit. Mọi `CRITICAL`/`HIGH` sửa có test (fail trước); còn lại sửa hoặc đưa vào roadmap. Lỗi lọt audit → thêm dòng kiểm vào bảng kiểm.

**Chọn model / mức suy luận theo độ khó của từng reviewer** (không gọi cả 5 cùng một mức; tên model của Claude Code dưới đây, công cụ khác dùng mức tương đương — bảng **Công cụ**): việc cần suy luận sâu (race, quyền root, injection, logic trạng thái nhiều nguồn) → model mạnh (`model: "opus"`) + `effort: "high"`/`"xhigh"`; việc rộng nhưng theo kịch bản (đối chiếu setting ↔ mã, đo theo bảng, tài liệu ↔ mã) → `"sonnet"` + `"medium"`/`"high"`; việc thuần cơ học (grep, lấy mẫu số đo, liệt kê tệp) → `"haiku"` + `"low"`. Bảng phân công cụ thể nằm ở bảng kiểm của dự án. Mức tương đương ở agent khác: Codex `-m <model mạnh> -c model_reasoning_effort=high|xhigh`; Antigravity `--model` mức High / XHigh thuộc nhóm còn hạn mức. Chạy lại reviewer `INCOMPLETE` hoặc kiểm lại một `CRITICAL`/`HIGH` còn nghi → cùng mức **hoặc cao hơn**, không hạ; kiểm lại một phát hiện còn nghi giao **agent khác** agent đã tìm ra.

## Riêng dự án: bắt đầu phiên

- Chỉ mục: **`ROADMAP.md`** → làm mục `[ ]` đầu tiên (mức cao trước) → `docs/X.Y-*.md` của mục đó (mẫu `docs/_TEMPLATE.md`); đã xong: `docs/DONE.md` (không đọc khi làm việc mới). Tra cứu: `docs/architecture.md`.
- Dự án chỉ viết về chính nó: tên các dự án tham khảo chỉ xuất hiện trong `CREDITS.md` (`tests/credits.test.js` quét mọi tệp git theo dõi; thêm dự án vào mục ý tưởng của `CREDITS.md` → thêm tên vào `NAMES` của test).

## Bản đồ kiến trúc (`docs/architecture.md`)

- Tìm tài liệu/file liên quan: tra **2 sơ đồ** trong `docs/architecture.md` trước (mindmap cấu trúc + flowchart luồng dữ liệu), rồi chỉ mở đúng thư mục/file đó.
- Thêm tính năng, đổi cấu trúc thư mục hoặc luồng chính: cập nhật **2 sơ đồ** cùng commit. Mindmap tối đa 3 cấp, nhánh ngắn gọn.

## Chạy & kiểm tra

- Chạy: `qs -n -c hoangducdt` (symlink `~/.config/quickshell/hoangducdt` → repo hoặc bản cài; xem `scripts/link.sh`). Máy có dùng chính shell này làm phiên thật hay không, và quy trình kiểm thật trên máy đó: `CLAUDE.local.md`; không có thì coi như không có phiên thật — chỉ thử trong niri lồng (dưới). Chạy nền: `setsid -f qs -c hoangducdt > <scratchpad>/real.log 2>&1`. Shell tự nạp lại khi sửa file QML (`touch shell.qml` để ép); **sửa `lib/*.js` phải khởi động lại hẳn** (`qs -c hoangducdt kill` rồi chạy lại) — Quickshell giữ bản JS cũ qua reload.
- Dữ liệu: `~/.config/hoangducdt/config.json`, `~/.local/state/hoangducdt/`, `~/.cache/hoangducdt/`.
- Logic thuần ở `lib/*.js` (chạy cả QML lẫn node), test `node --test 'tests/*.test.js'`. Lint QML `scripts/lint.sh`. **Mỗi việc xong:** lint + test + `scripts/smoke-tour.sh` (mở mọi phần, niri headless; `SMOKE_SHOTS=<thư mục>` để có ảnh) + ảnh `grim` → commit → nhật ký `docs/X.Y-*.md`, `[x]`, chuyển dòng sang `docs/DONE.md`.
- Kiểm tra trên máy thật bằng chụp màn hình (`grim`) + IPC: `qs -c hoangducdt ipc call shell state|settingsPage <tên>|settingsSearch <từ>|toggle <panel>`, `config set <khoá> '<json>'`. **Không** gửi phím/chuột giả lập (wtype…) vào phiên thật (trừ khi người dùng cho phép).
- Cần bấm chuột / thử: niri lồng cô lập `setsid -f scripts/dev-nested.sh` (D-Bus, config/state/cache, runtime dir riêng; `systemctl` tắt/ngủ bị chặn; tắt hẳn: `scripts/dev-nested.sh --stop`; xoá cả bản sao: `--wipe`), rồi `eval "$(scripts/dev-nested.sh --env)"` → `qs ipc -p "$SELL_REPO/shell.qml" call …`, `grim`, chuột + phím ảo `scripts/dev-nested.sh --vinput m X Y c t "chữ" k Return` (lệnh đầy đủ: `$SELL_NESTED/vinput`).
- **Bài thử không được chạm phiên thật:** `dev/headless.sh start` lỗi thì dừng hẳn; chỉ gửi phím / chuột, `niri msg action` khi `NIRI_SOCKET` ở trong phiên riêng; đóng cửa sổ: `dev/headless.sh close <app_id>`.
- Sửa trang Settings → chạy `node scripts/gen-settings-index.js`.
- Trước khi đẩy (D.1), job CodeQL chạy trên máy: `scripts/codeql.sh` (cùng ngôn ngữ, bộ truy vấn với `.github/workflows/codeql.yml`; ẩn cảnh báo đã dismiss trên GitHub; ~1–2 phút). Cần `gh extension install github/gh-codeql` (bước `gh-codeql` ở Cài đặt → Giới thiệu).

## Riêng dự án: quy tắc

1. **Audit (F):** audit repo này theo **toàn văn** `docs/4.3-pre-release-audit.md` (cách chạy: `docs/4.3.3-audit-run.md`); chạy thật trên máy có cài: đo ≥ 10 phút, ảnh `grim`; không khởi động lại shell trong lúc audit.
2. **File của người dùng** (nhiều cái là symlink vào `~/dotfiles`): chỉ ghi qua `scripts/niri-cfg-write.sh` (niri, kiểm tra trên bản sao trước khi ghi) và `scripts/app-cfg-write.sh` (Claude/starship/fish/kitty); template màu của người dùng qua `scripts/template-write.sh` (chỉ trong `$HOME`); cả ba sao lưu vào `~/.local/state/hoangducdt/*-backups`. Test dùng cây thư mục cô lập (`cp -rL`), không bao giờ đụng cấu hình thật.
3. Giao diện lấy giá trị từ `Theme` (`qs.theme`), cấu hình qua `Config.get/set` (`qs.config`), chuỗi hiển thị qua `I18n.tr("…tiếng Việt…")` (`qs.services`) + bản en/zh trong `lib/i18n.js` (test báo nếu thiếu). Chọn kiểu/giá trị bằng ô xem trước trực quan, không dùng danh sách thả xuống.
4. Quickshell 0.3.2: inline `component X:` không dùng được (gốc PanelWindow, và cả file component thường — báo "X is not a type") → tách file riêng; `Repeater` trong Singleton không tạo gì → dùng `Instantiator`; `set`/`unset` không đặt được làm tên signal; tên hàm IPC không được trùng lệnh con của `qs ipc` (vd `show`).
