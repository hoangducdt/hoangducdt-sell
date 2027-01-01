#!/usr/bin/env bash
set -uo pipefail
usage() {
    cat <<'EOF'
Cài Hoàng Đức Sell (qs -c hoangducdt) trên CachyOS / Arch:
  1. gói bắt buộc (packages/required.txt) + nhóm tuỳ chọn (packages/optional.txt)
     — repo chính thức qua pacman; gói không có trong repo qua paru (AUR helper của hệ thống)
  2. symlink ~/.config/quickshell/hoangducdt → repo (scripts/link.sh)
  3. niri tự chạy shell: ~/.config/niri/sell-autostart.kdl + include (scripts/niri-include.sh:
     sao lưu config.kdl, kiểm tra bằng niri validate, hỏng thì trả lại bản cũ)
  4. bật dịch vụ (hỏi trước): NetworkManager, bluetooth, power-profiles-daemon — bỏ qua khi máy đã
     dùng iwd / systemd-networkd, hay tlp / auto-cpufreq

  install.sh [--yes] [--groups a,b|all|none] [--link-only] [--no-services] [--dry-run] [--progress]
  install.sh --uninstall          bỏ symlink, mọi include "sell-*.kdl", các dòng đã thêm vào
                                  kitty/gtk/fish (không gỡ gói; Plymouth: lệnh in ra cuối)
  install.sh --list required|groups|system|<nhóm>   (system: tệp hệ thống bộ cài này ghi)
SELL_LOGIN_SCREEN=skip: không đụng màn đăng nhập (bộ cài gọi nó tự lo bằng scripts/login-setup.sh).
--progress: thêm dòng "@progress <bước> <tổng> <mô tả>" cho bộ cài đồ hoạ (hoangducdt-dot).
EOF
}
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
REQ_MISSING=() NIRI_WARN=""
# shellcheck source=scripts/i18n.sh
. "$repo/scripts/i18n.sh"
YES=0 DRY=0 LINK_ONLY=0 SERVICES=1 PROGRESS=0 SEL_GROUPS="" MODE=install LIST=""
while [ $# -gt 0 ]; do
    case "$1" in
        --yes|-y) YES=1 ;;
        --dry-run|-n) DRY=1 ;;
        --link-only) LINK_ONLY=1 ;;
        --no-services) SERVICES=0 ;;
        --progress) PROGRESS=1 ;;
        --groups) SEL_GROUPS="${2:-}"; shift ;;
        --uninstall) MODE=uninstall ;;
        --list) MODE=list; LIST="${2:-}"; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "install.sh: $(t "tuỳ chọn lạ: %1" "$1")" >&2; exit 2 ;;
    esac
    shift
done

prebuilt="${SELL_PREBUILT:-$repo/bin}"
prebuilt_ok() { local n=${1%%:*} want; want=$(bash "$repo/scripts/${1#*:}" --want 2>/dev/null) && [ -n "$want" ] && [ -x "$prebuilt/$n" ] && [ "$(cat "$prebuilt/$n.version" 2>/dev/null)" = "$want" ]; }
no_go_if() { local p; for p in "$@"; do prebuilt_ok "$p" || { cat; return; }; done; grep -vx go; }
pkgs() { sed -e 's/#.*//' -e 's/[[:space:]]*$//' "$repo/packages/required.txt" | grep -v '^[[:space:]]*$' | awk '{print $1}' | no_go_if sell-files:files-build.sh sell-clip:clip-build.sh sell-get:get-build.sh sell-night:night-build.sh; }
groups() {
    awk '/^## /{ line=substr($0,4); split(line,a,"|"); n=a[1]; gsub(/^[ \t]+|[ \t]+$/,"",n); d=a[2]; gsub(/^[ \t]+|[ \t]+$/,"",d); order[++k]=n; desc[n]=d; cnt[n]=0; next }
         /^#/ || /^[ \t]*$/ { next } { cnt[n]++ }
         END { for (i=1;i<=k;i++) { n=order[i]; c=cnt[n]; if (n=="gdrive") c=cnt["onedrive"]
                   printf "%s\t%d\t%s\n", n, c, desc[n] } }' "$repo/packages/optional.txt"; }
group_pkgs() { local g="$1"; [ "$g" = gdrive ] && g=onedrive; awk -v g="$g" '/^## /{ line=substr($0,4); split(line,a,"|"); n=a[1]; gsub(/^[ \t]+|[ \t]+$/,"",n); next } /^#/ || /^[ \t]*$/ { next } n==g { sub(/#.*/,""); print $1 }' "$repo/packages/optional.txt" | if [ "$g" = onedrive ]; then no_go_if sell-drive:onedrive-build.sh; else cat; fi; }

[ -n "${NODE_TEST_CONTEXT:-}" ] || unset SELL_SYSROOT SELL_LOGIN_ROOT SELL_LOGIN_BUILD SELL_LOGIN_SEALED SELL_LOGIN_TMP
SYSROOT="${SELL_SYSROOT:-}"
[ -z "$SYSROOT" ] || export SELL_LOGIN_ROOT="$SYSROOT"
HELPERS=("scripts/plymouth-video.sh:$SYSROOT/usr/lib/hoangducdt/plymouth-video:755"
    "scripts/nm-dns.sh:$SYSROOT/usr/lib/hoangducdt/nm-dns:755"
    "scripts/lan-name.sh:$SYSROOT/usr/lib/hoangducdt/lan-name:755"
    "scripts/firewall.sh:$SYSROOT/usr/lib/hoangducdt/firewall:755"
    "scripts/lid.sh:$SYSROOT/usr/lib/hoangducdt/lid:755"
    "scripts/drives.sh:$SYSROOT/usr/lib/hoangducdt/drives:755"
    "scripts/docker-dir.sh:$SYSROOT/usr/lib/hoangducdt/docker-dir:755"
    "scripts/printers.sh:$SYSROOT/usr/lib/hoangducdt/printers:755"
    "scripts/login-ctl.sh:$SYSROOT/usr/lib/hoangducdt/login-ctl:755"
    "packages/polkit/org.hoangducdt.sell.policy:$SYSROOT/usr/share/polkit-1/actions/org.hoangducdt.sell.policy:644")
RETIRED=("$SYSROOT/usr/lib/hoangducdt/sddm-install" "$SYSROOT/usr/lib/hoangducdt/autologin")
LEDRULE_SRC="packages/udev/90-hoangducdt-kbd-leds.rules" LEDRULE="$SYSROOT/etc/udev/rules.d/90-hoangducdt-kbd-leds.rules"
FOX_SRC="${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/get/extension.xpi" FOX_APP="$SYSROOT/usr/lib/firefox/browser"
FOX_XPI="$FOX_APP/extensions/sell-get@hoangducdt.github.io.xpi"
FOX_PREF_SRC="$repo/packages/firefox/hoangducdt-sell.js" FOX_PREF="$FOX_APP/defaults/preferences/hoangducdt-sell.js"

case "$MODE" in
list)
    case "$LIST" in required) pkgs ;; groups) groups ;; system) for h in "${HELPERS[@]}"; do IFS=: read -r _ d _ <<< "$h"; echo "$d"; done; echo "$LEDRULE"; bash "$repo/scripts/cpu-power.sh" list; echo "$FOX_XPI"; echo "$FOX_PREF" ;; *) group_pkgs "$LIST" ;; esac
    exit 0 ;;
esac

step=0 total=1
say() { echo "==> $*"; }
progress() { step=$((step + 1)); [ "$PROGRESS" = 1 ] && echo "@progress $step $total $*"; say "$*"; }
run() { if [ "$DRY" = 1 ]; then echo "[dry-run] $*"; else "$@"; fi; }
ask() { [ "$YES" = 1 ] && return 0; read -r -p "$1 [y/N] " a; [[ "$a" =~ ^[yYcC] ]]; }

strip_lines() {
    local kind="$1" f="$2" re="$3" tmp
    [ -f "$f" ] && grep -qE "$re" "$f" || return 0
    tmp="$(mktemp)"
    RE="$re" awk '{ l[NR] = $0 } END { for (i = 1; i <= NR; i++) { if (l[i] ~ ENVIRON["RE"]) continue; if (l[i] ~ /^# màu theo theme của shell/ && i < NR && l[i + 1] ~ ENVIRON["RE"]) continue; print l[i] } }' "$f" > "$tmp"
    if [ "$DRY" = 1 ]; then echo "[dry-run] $(t "bỏ dòng của shell khỏi %1" "$f")"; rm -f "$tmp"; return 0; fi
    bash "$repo/scripts/app-cfg-write.sh" "$kind" < "$tmp" || echo "$(t "Cảnh báo: không sửa được %1" "$f")" >&2
    rm -f "$tmp"
}

odbuild="${SELL_ONEDRIVE_BUILD:-$repo/scripts/onedrive-build.sh}"
fbuild="${SELL_FILES_BUILD:-$repo/scripts/files-build.sh}"
fportal="${SELL_FILE_PORTAL:-$repo/scripts/file-portal.sh}"
cbuild="${SELL_CLIP_BUILD:-$repo/scripts/clip-build.sh}"
gbuild="${SELL_GET_BUILD:-$repo/scripts/get-build.sh}"
nbuild="${SELL_NIGHT_BUILD:-$repo/scripts/night-build.sh}"

if [ "$MODE" = uninstall ]; then
    if [ "$(bash "$odbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ OneDrive (giữ đăng nhập và dữ liệu)")"
        run bash "$odbuild" --uninstall || true
    fi
    if [ "$(bash "$fportal" status 2>/dev/null)" = on ] || [ -f "$cfg/systemd/user/xdg-desktop-portal.service.d/hoangducdt-sell.conf" ]; then
        say "$(t "Trả hộp chọn tệp về của hệ thống")"
        run bash "$fportal" remove || true
    fi
    if [ "$(bash "$fbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ chương trình nền của trình quản lý tệp")"
        run bash "$fbuild" --uninstall || true
    fi
    if [ "$(bash "$gbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ trình tải xuống (giữ danh sách và tệp đã tải)")"
        run bash "$gbuild" --uninstall || true
    fi
    if [ "$(bash "$nbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ chương trình ánh sáng đêm")"
        run bash "$nbuild" --uninstall || true
    fi
    say "$(t "Gỡ bộ đo FPS")"
    run bash "$repo/scripts/fps-layer-build.sh" --uninstall || true
    if [ "$(bash "$cbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ kho clipboard (giữ lịch sử)")"
        run bash "$cbuild" --uninstall || true
    fi
    say "$(t "Bỏ symlink ~/.config/quickshell/hoangducdt")"
    [ -L "$cfg/quickshell/hoangducdt" ] && run rm -f "$cfg/quickshell/hoangducdt"
    run bash "$repo/scripts/desktop-entries.sh" --remove || true
    run bash "$repo/scripts/browser-link.sh" --remove || true
    for f in "$cfg/niri/config.kdl" "$cfg/niri"/cfg/*.kdl; do
        [ -f "$f" ] || continue
        drop="$(LC_ALL=C awk -f "$repo/scripts/niri-nodes.awk" -- "$f" | awk -F'\t' '$1 == "include" && $4 ~ /(^|\/)sell-[a-z]*\.kdl$/ { print $2 }' | tr '\n' ' ')"
        [ -n "$drop" ] || continue
        say "$(t "Bỏ include sell-*.kdl khỏi %1 (sao lưu + kiểm tra hợp lệ)" "${f#"$cfg"/}")"
        tmp="$(mktemp)"
        awk -v drop=" $drop" '{ l[NR] = $0 } END { for (i = 1; i <= NR; i++) {
                if (index(drop, " " i " ") || l[i] ~ /^\/\/ Added by sell \(Settings\)/) continue
                if (l[i] ~ /^[[:space:]]*$/ && i < NR && l[i + 1] ~ /^\/\/ Added by sell \(Settings\)/) continue
                print l[i] } }' "$f" > "$tmp"
        [ "$DRY" = 1 ] || bash "$repo/scripts/niri-cfg-write.sh" "$f" < "$tmp"
        rm -f "$tmp"
    done
    say "$(t "Xoá các tệp template màu đã tạo (trừ tệp bạn đã sửa)")"
    if [ "$DRY" = 1 ]; then echo "[dry-run] scripts/template-write.sh --prune"; else bash "$repo/scripts/template-write.sh" --prune || true; fi
    say "$(t "Bỏ các dòng shell đã thêm vào kitty, GTK, fish")"
    strip_lines kitty "$cfg/kitty/kitty.conf" '^include sell-theme\.conf$'
    strip_lines gtk3 "$cfg/gtk-3.0/gtk.css" '^@import url\("sell\.css"\);$'
    strip_lines gtk4 "$cfg/gtk-4.0/gtk.css" '^@import url\("sell\.css"\);$'
    strip_lines fish "$cfg/fish/config.fish" 'STARSHIP_CONFIG .*hoangducdt'
    if compgen -G "$cfg/systemd/user/sell-docker-*" >/dev/null; then
        say "$(t "Tắt Docker tự động (sao lưu, tự cập nhật, theo dõi container)")"
        run bash "$repo/scripts/docker-auto.sh" remove || true
    fi
    sys="$SYSROOT"
    dockerdir="$(sed -n 's|^What=\(.*\)/docker$|\1|p' "$sys/etc/systemd/system/var-lib-docker.mount" 2>/dev/null)" || true
    [ -z "$dockerdir" ] || say "$(t "Dữ liệu Docker vẫn ở %1, gắn bằng /etc/systemd/system/var-lib-docker.mount: giữ nguyên để Docker chạy tiếp" "$dockerdir")"
    if [ -x "$sys/usr/lib/hoangducdt/login-ctl" ] && { [ -e "$sys/etc/sddm.conf.d/hoangducdt.conf" ] || [ -e "$sys/etc/sddm.conf.d/zz-hoangducdt-autologin.conf" ] || [ -d "$sys/usr/share/sddm/themes/hoangducdt" ]; } \
        && ask "$(t "Trả màn hình đăng nhập về như trước khi dùng theme của shell? (cần sudo)")"; then
        run sudo "$sys/usr/lib/hoangducdt/login-ctl" tidy now || echo "$(t "Cảnh báo: không trả lại được màn hình đăng nhập")" >&2
    fi
    if [ -d "$sys/usr/lib/hoangducdt/login" ] && [ -x "$sys/usr/lib/hoangducdt/login-ctl" ]; then
        if [ "$(basename -- "$(readlink "$sys/etc/systemd/system/display-manager.service" 2>/dev/null)" 2>/dev/null)" = sell-login.service ] || ! run sudo "$sys/usr/lib/hoangducdt/login-ctl" remove; then
            loginctl_left=1
            echo "$(t "Trình đăng nhập của shell vẫn còn. Gỡ nó: chạy %1, khởi động lại máy, rồi chạy %2" "sudo /usr/lib/hoangducdt/login-ctl off" "sudo /usr/lib/hoangducdt/login-ctl remove")" >&2
        fi
    fi
    left=()
    for h in lid:etc/systemd/logind.conf.d/zz-hoangducdt-lid.conf \
        nm-dns:etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf lan-name:etc/systemd/network/10-lan.link; do
        if [ -x "$sys/usr/lib/hoangducdt/${h%%:*}" ] && [ -e "$sys/${h#*:}" ]; then left+=("$h"); fi
    done
    if [ "${#left[@]}" -gt 0 ]; then
        if ask "$(t "Bỏ thiết lập hệ thống đã đặt trong shell: %1? (cần sudo)" "$(printf '%s\n' "${left[@]%%:*}" | paste -sd' ')")"; then
            for h in "${left[@]}"; do run sudo "$sys/usr/lib/hoangducdt/${h%%:*}" clear || echo "$(t "Cảnh báo: chưa bỏ được /%1" "${h#*:}")" >&2; done
        else
            for h in "${left[@]}"; do say "$(t "Vẫn còn hiệu lực: /%1" "${h#*:}")"; done
        fi
    fi
    helpers=("${RETIRED[@]}" "$sys/usr/lib/hoangducdt/plymouth-video" "$sys/usr/lib/hoangducdt/nm-dns" "$sys/usr/lib/hoangducdt/lan-name" "$sys/usr/lib/hoangducdt/firewall" "$sys/usr/lib/hoangducdt/lid" "$sys/usr/lib/hoangducdt/drives" "$sys/usr/lib/hoangducdt/printers" "$sys/usr/share/polkit-1/actions/org.hoangducdt.sell.policy")
    [ -n "${loginctl_left:-}" ] || helpers+=("$sys/usr/lib/hoangducdt/login-ctl")
    [ -n "$dockerdir" ] || helpers+=("$sys/usr/lib/hoangducdt/docker-dir")
    if [ -e "$LEDRULE" ]; then
        say "$(t "Gỡ quy tắc udev đèn bàn phím của shell — cần sudo")"
        run sudo rm -f -- "$LEDRULE" && run sudo udevadm control --reload 2>/dev/null
    fi
    if [ -e "$sys/usr/lib/hoangducdt/cpu-power" ]; then
        say "$(t "Gỡ dịch vụ đo công suất CPU — cần sudo")"
        run sudo env SELL_SYSROOT="$sys" bash "$repo/scripts/cpu-power.sh" remove || true
    fi
    if [ -e "$FOX_XPI" ]; then
        say "$(t "Gỡ tiện ích tải xuống khỏi Firefox — cần sudo")"
        run sudo rm -f -- "$FOX_XPI"
    fi
    if [ -e "$FOX_PREF" ]; then run sudo rm -f -- "$FOX_PREF"; fi
    for h in "${helpers[@]}"; do
        [ -e "$h" ] || continue
        say "$(t "Gỡ trợ giúp hệ thống của shell (/usr/lib/hoangducdt, polkit) — cần sudo")"
        run sudo rm -f -- "${helpers[@]}" && run sudo rmdir --ignore-fail-on-non-empty -- "$sys/usr/lib/hoangducdt" 2>/dev/null
        break
    done
    say "$(t "Xong. Các gói không bị gỡ; dữ liệu giữ ở ~/.config/hoangducdt, ~/.local/state/hoangducdt (bản sao lưu cấu hình: ~/.local/state/hoangducdt/*-backups).")"
    if [ "$(plymouth-set-default-theme 2>/dev/null)" = hoangducdt-video ]; then say "$(t "Hình khởi động của shell vẫn đang dùng: %1" "sudo plymouth-set-default-theme -R bgrt")"; fi
    exit 0
fi

command -v pacman >/dev/null || { echo "install.sh: $(t "cần pacman (CachyOS / Arch)")" >&2; exit 1; }
v="$(qs --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
[ -n "$v" ] && [ "$v" != 0.3 ] && echo "$(t "Cảnh báo: Quickshell %1 — shell được viết cho 0.3; có thể có lỗi." "$v")" >&2
v="$(niri --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
[ -n "$v" ] && [ "${v%%.*}" -lt 26 ] 2>/dev/null && echo "$(t "Cảnh báo: niri %1 — cần 26.04 trở lên." "$v")" >&2

chosen=()
if [ "$LINK_ONLY" = 0 ]; then
    case "$SEL_GROUPS" in
        all) mapfile -t chosen < <(groups | cut -f1) ;;
        none) ;;
        "") while IFS=$'\t' read -r g _ d; do ask "$(t "Cài nhóm '%1' (%2)?" "$g" "$d")" && chosen+=("$g"); done < <(groups) ;;
        *) IFS=',' read -r -a chosen <<< "$SEL_GROUPS" ;;
    esac
fi
total=$(( (LINK_ONLY ? 0 : 1 + ${#chosen[@]}) + 2 + SERVICES ))
helpers_stale() {
    local h src dst any=0
    for h in "${HELPERS[@]}"; do IFS=: read -r src dst _ <<< "$h"; [ -e "$dst" ] && any=1; done
    [ "$any" = 1 ] || return 1
    for h in "${HELPERS[@]}"; do IFS=: read -r src dst _ <<< "$h"; cmp -s "$repo/$src" "$dst" || return 0; done
    return 1
}
LED_DO=0
if [ "$LINK_ONLY" = 0 ] && ! cmp -s "$repo/$LEDRULE_SRC" "$LEDRULE"; then LED_DO=1; total=$((total + 1)); fi
POWER_DO=0
if [ "$LINK_ONLY" = 0 ]; then case "$(bash "$repo/scripts/cpu-power.sh" status 2>/dev/null)" in missing | old | broken) POWER_DO=1; total=$((total + 1)) ;; esac; fi
FOX_DO=0
if [ -d "$FOX_APP" ]; then FOX_DO=1; total=$((total + 1)); fi
LOGIN_DO=""
if [ "${SELL_LOGIN_SCREEN:-}" = skip ]; then :
elif [[ " ${chosen[*]} " == *" login "* ]]; then LOGIN_DO=new
elif [ "$LINK_ONLY" = 0 ]; then
    case "$(bash "$repo/scripts/login-setup.sh" --check 2>/dev/null)" in
    stale) LOGIN_DO=--update ;;
    move) LOGIN_DO=new; chosen+=(login); total=$((total + 1)) ;;
    esac
fi
[ -z "$LOGIN_DO" ] || total=$((total + 1))
HELPERS_DO=0
if [[ " ${chosen[*]} " == *" login "* ]] || helpers_stale; then HELPERS_DO=1; total=$((total + 1)); fi
OD_DO=0 OD_ON=()
for a in onedrive gdrive; do [[ " ${chosen[*]} " == *" $a "* ]] && OD_DO=1 && OD_ON+=("$a"); done
if [ "$OD_DO" = 1 ]; then :; elif [ "$LINK_ONLY" = 0 ] && [ "$(bash "$odbuild" --check 2>/dev/null)" = stale ]; then OD_DO=1; fi
[ "$OD_DO" = 1 ] && total=$((total + 1))
FILES_DO=0
if [ "$LINK_ONLY" = 0 ] && [ "$(bash "$fbuild" --check 2>/dev/null)" != ok ]; then FILES_DO=1; total=$((total + 1)); fi
CLIP_DO=0
if [ "$LINK_ONLY" = 0 ] && [ "$(bash "$cbuild" --check 2>/dev/null)" != ok ]; then CLIP_DO=1; total=$((total + 1)); fi
GET_DO=0
if [ "$LINK_ONLY" = 0 ] && [ "$(bash "$gbuild" --check 2>/dev/null)" != ok ]; then GET_DO=1; total=$((total + 1)); fi
NIGHT_DO=0
if [ "$LINK_ONLY" = 0 ] && [ "$(bash "$nbuild" --check 2>/dev/null)" != ok ]; then NIGHT_DO=1; total=$((total + 1)); fi

MISSING=()
install_pkgs() {
    local repo_p=() aur_p=() p
    for p in "$@"; do
        pacman -T "$p" >/dev/null 2>&1 && continue
        if pacman -Si "$p" >/dev/null 2>&1; then repo_p+=("$p"); else aur_p+=("$p"); fi
    done
    if [ ${#repo_p[@]} -gt 0 ] && ! run sudo pacman -S --needed --noconfirm "${repo_p[@]}"; then
        for p in "${repo_p[@]}"; do run sudo pacman -S --needed --noconfirm "$p" || MISSING+=("$p"); done
    fi
    if [ ${#aur_p[@]} -gt 0 ]; then
        if [ -n "${SELL_AUR_CMD:-}" ]; then
            # shellcheck disable=SC2086
            for p in "${aur_p[@]}"; do run $SELL_AUR_CMD "$p" || MISSING+=("$p"); done
        elif ! command -v paru >/dev/null; then
            echo "$(t "Thiếu paru (AUR) cho: %1 — cài paru trước (CachyOS: %2; Arch: %3)" "${aur_p[*]}" "sudo pacman -S paru" "https://github.com/Morganamilo/paru#installation")" >&2
            MISSING+=("${aur_p[@]}")
        else
            run sudo -k || true
            if ! run paru -S --needed "${aur_p[@]}"; then
                for p in "${aur_p[@]}"; do run paru -S --needed "$p" || MISSING+=("$p"); done
            fi
        fi
    fi
    [ ${#MISSING[@]} -eq 0 ]
}

if [ "$LINK_ONLY" = 0 ]; then
    progress "$(t "Cài gói bắt buộc")"
    mapfile -t req < <(pkgs)
    install_pkgs "${req[@]}" || echo "$(t "Lỗi: chưa cài được gói bắt buộc: %1 (xem lỗi pacman ở trên)" "${MISSING[*]}")" >&2
    REQ_MISSING=("${MISSING[@]}"); MISSING=()
    for g in "${chosen[@]}"; do
        progress "$(t "Cài nhóm %1" "$g")"
        mapfile -t gp < <(group_pkgs "$g")
        [ ${#gp[@]} -gt 0 ] || { echo "$(t "Nhóm lạ: %1" "$g")" >&2; continue; }
        install_pkgs "${gp[@]}" || echo "$(t "Cảnh báo: nhóm %1 thiếu: %2" "$g" "${MISSING[*]}")" >&2
        MISSING=()
    done
fi

HELPER_FAIL=()
if [ "$HELPERS_DO" = 1 ]; then
    progress "$(t "Trợ giúp hệ thống cho màn đăng nhập / khởi động")"
    for h in "${HELPERS[@]}"; do
        IFS=: read -r src dst mode <<< "$h"
        run sudo install -Dm"$mode" "$repo/$src" "$dst" || HELPER_FAIL+=("$dst")
    done
    for h in "${RETIRED[@]}"; do [ ! -e "$h" ] || run sudo rm -f -- "$h"; done
    if [ -f "$SYSROOT/etc/systemd/system/var-lib-docker.mount" ]; then
        run sudo "$SYSROOT/usr/lib/hoangducdt/docker-dir" refresh || HELPER_FAIL+=("$SYSROOT/etc/systemd/system/docker.service.d")
    fi
fi

LOGIN_FAIL=""
if [ -n "$LOGIN_DO" ]; then
    progress "$(t "Màn đăng nhập của Sell: biên dịch và cài")"
    login_args=(); [ "$LOGIN_DO" = new ] || login_args=("$LOGIN_DO")
    if [ ${#HELPER_FAIL[@]} -gt 0 ]; then LOGIN_FAIL="$(t "chưa cài được trợ giúp hệ thống")"
    elif [ "$DRY" = 1 ]; then run bash "$repo/scripts/login-setup.sh" "${login_args[@]}"
    else
        login_err="$(mktemp)"
        if ! bash "$repo/scripts/login-setup.sh" "${login_args[@]}" 2> "$login_err"; then LOGIN_FAIL="$(tail -n 1 "$login_err")"; LOGIN_FAIL="${LOGIN_FAIL:-login-setup}"; fi
        cat -- "$login_err" >&2
        rm -f -- "$login_err"
    fi
fi

LED_FAIL=""
if [ "$LED_DO" = 1 ]; then
    progress "$(t "Đèn khoá phím chỉ theo niri (quy tắc udev)")"
    if run sudo install -Dm644 "$repo/$LEDRULE_SRC" "$LEDRULE"; then
        run sudo udevadm control --reload || true
        # shellcheck disable=SC2016
        run sudo sh -c 'for l in "$1"/sys/class/leds/input*::numlock "$1"/sys/class/leds/input*::capslock "$1"/sys/class/leds/input*::scrolllock; do
            [ -e "$l/trigger" ] || continue; b=$(cat "$l/brightness"); echo none > "$l/trigger" && echo "$b" > "$l/brightness"; done' sh "$SYSROOT" || true
    else
        LED_FAIL="$LEDRULE"
    fi
fi

POWER_FAIL=""
if [ "$POWER_DO" = 1 ]; then
    progress "$(t "Dịch vụ đo công suất CPU cho Game HUD")"
    run sudo env SELL_SYSROOT="$SYSROOT" bash "$repo/scripts/cpu-power.sh" install || POWER_FAIL=1
fi

OD_WARN=""
if [ "$OD_DO" = 1 ]; then
    od_names=""; for a in "${OD_ON[@]}"; do case $a in onedrive) n=OneDrive ;; *) n="Google Drive" ;; esac; od_names="${od_names:+$od_names, }$n"; done
    [ -n "$od_names" ] || od_names="$(t "Ổ đám mây")"
    od_pend() { printf '%s/hoangducdt/%s/install-pending' "${XDG_STATE_HOME:-$HOME/.local/state}" "$1"; }
    if [ "$DRY" = 0 ]; then
        for a in "${OD_ON[@]}"; do mkdir -p -- "$(dirname -- "$(od_pend "$a")")" && printf '\n' > "$(od_pend "$a")"; done
    fi
    progress "$(t "%1: build và cài" "$od_names")"
    tmpd_od="$(mktemp)"
    [ -n "${SELL_AUR_CMD:-}" ] || run sudo -k 2>/dev/null || true
    od_build_off_tty() {
        setsid -w bash "$odbuild" </dev/null &
        local pid=$! rc
        # shellcheck disable=SC2064
        trap "kill -TERM -- -$pid 2>/dev/null; exit 130" INT TERM HUP
        wait "$pid"; rc=$?
        trap - INT TERM HUP
        return $rc
    }
    if [ "$DRY" = 1 ]; then
        run bash "$odbuild"
        for a in "${OD_ON[@]}"; do run systemctl --user enable --now "sell-$a.service"; done
    elif out="$(od_build_off_tty 2>"$tmpd_od")"; then
        for a in "${OD_ON[@]}"; do
            run systemctl --user enable --now "sell-$a.service" >/dev/null 2>&1 && { rm -f -- "$(od_pend "$a")"; continue; }
            if run systemctl --user enable "sell-$a.service" >/dev/null 2>&1; then
                rm -f -- "$(od_pend "$a")"
                OD_WARN="$(t "đã bật nhưng chưa chạy được — Cài đặt › Ổ mạng & đám mây cho biết lý do")"
            else
                OD_WARN="$(t "chưa bật được dịch vụ — bật trong Cài đặt › Ổ mạng & đám mây")"
            fi
        done
    else
        OD_WARN="${out:-$(tail -n 1 "$tmpd_od")}"
        [ -n "$OD_WARN" ] || OD_WARN="$(t "build không xong — chạy lại install.sh")"
    fi
    rm -f -- "$tmpd_od"
fi

if [ "$FILES_DO" = 1 ]; then
    progress "$(t "Trình quản lý tệp: build lại chương trình nền")"
    if [ "$DRY" = 1 ]; then run bash "$fbuild"
    elif ! out="$(bash "$fbuild" </dev/null 2>&1)"; then
        echo "$(t "Cảnh báo: chưa build lại được trình quản lý tệp — %1" "${out##*$'\n'}")" >&2
    fi
fi

if [ "$CLIP_DO" = 1 ]; then
    progress "$(t "Kho clipboard: build lại")"
    if [ "$DRY" = 1 ]; then run bash "$cbuild"
    elif ! out="$(bash "$cbuild" </dev/null 2>&1)"; then
        echo "$(t "Cảnh báo: chưa build lại được kho clipboard — %1" "${out##*$'\n'}")" >&2
    fi
fi

if [ "$GET_DO" = 1 ]; then
    progress "$(t "Trình tải xuống: build lại")"
    if [ "$DRY" = 1 ]; then run bash "$gbuild"
    elif ! out="$(bash "$gbuild" </dev/null 2>&1)"; then
        echo "$(t "Cảnh báo: chưa build lại được trình tải xuống — %1" "${out##*$'\n'}")" >&2
    fi
fi

if [ "$NIGHT_DO" = 1 ]; then
    progress "$(t "Ánh sáng đêm: build lại")"
    if [ "$DRY" = 1 ]; then run bash "$nbuild"
    elif ! out="$(bash "$nbuild" </dev/null 2>&1)"; then
        echo "$(t "Cảnh báo: chưa build lại được chương trình ánh sáng đêm — %1" "${out##*$'\n'}")" >&2
    fi
fi

progress "$(t "Liên kết cấu hình (qs -c hoangducdt)")"
run bash "$repo/scripts/link.sh" || exit 1

FOX_FAIL=""
if [ "$FOX_DO" = 1 ]; then
    progress "$(t "Tiện ích tải xuống cho Firefox")"
    if [ "$DRY" = 1 ] || { [ -f "$FOX_SRC" ] && ! cmp -s "$FOX_SRC" "$FOX_XPI"; }; then
        run sudo install -Dm644 "$FOX_SRC" "$FOX_XPI" || FOX_FAIL="$FOX_XPI"
    fi
    if [ "$DRY" = 1 ] || ! cmp -s "$FOX_PREF_SRC" "$FOX_PREF"; then
        run sudo install -Dm644 "$FOX_PREF_SRC" "$FOX_PREF" || FOX_FAIL="$FOX_PREF"
    fi
fi

progress "$(t "Cho niri tự chạy shell")"
if [ "$DRY" = 1 ]; then echo "[dry-run] $(t "ghi %1 + include" "$cfg/niri/sell-autostart.kdl")"
else
    mkdir -p "$cfg/niri"
    printf '// Hoàng Đức Sell (scripts/install.sh): chạy shell khi niri khởi động\nspawn-at-startup "%s"\n' "$cfg/quickshell/hoangducdt/scripts/run.sh" > "$cfg/niri/sell-autostart.kdl"
    def="${NIRI_DEFAULT_CONFIG:-/usr/share/doc/niri/default-config.kdl}"
    if [ ! -f "$cfg/niri/config.kdl" ] && [ -f "$def" ] && [ "$PROGRESS" = 0 ]; then
        say "$(t "Chưa có cấu hình niri — dùng cấu hình mặc định của niri")"
        cp "$def" "$cfg/niri/config.kdl"
    fi
    if [ -f "$cfg/niri/config.kdl" ]; then
        bash "$repo/scripts/niri-include.sh" || NIRI_WARN="$(t "chưa thêm được include vào config của niri (xem thông báo trên)")"
    elif [ "$PROGRESS" = 0 ]; then
        NIRI_WARN="$(t "không có ~/.config/niri/config.kdl — đăng nhập niri một lần rồi chạy: %1" "$repo/scripts/install.sh --link-only")"
    fi
fi

if [ "$SERVICES" = 1 ]; then
    progress "$(t "Bật dịch vụ hệ thống")"
    svcs=()
    if systemctl is-active -q iwd 2>/dev/null || systemctl is-active -q systemd-networkd 2>/dev/null; then
        say "$(t "Bỏ qua NetworkManager: máy đang dùng iwd / systemd-networkd (panel Wi-Fi của shell cần NetworkManager)")"
    else svcs+=(NetworkManager); fi
    svcs+=(bluetooth)
    if [ "$(pacman -Qq tlp 2>/dev/null)" = tlp ] || [ "$(pacman -Qq auto-cpufreq 2>/dev/null)" = auto-cpufreq ]; then
        say "$(t "Bỏ qua power-profiles-daemon: máy đang dùng tlp / auto-cpufreq")"
    else svcs+=(power-profiles-daemon); fi
    if ask "$(t "Bật các dịch vụ: %1?" "${svcs[*]}")"; then
        for s in "${svcs[@]}"; do run sudo systemctl enable --now "$s" || echo "$(t "Cảnh báo: không bật được %1" "$s")" >&2; done
    fi
fi
rc=0
if [ ${#REQ_MISSING[@]} -gt 0 ]; then echo; echo "!! $(t "Chưa cài được: %1 — cài tay rồi chạy lại install.sh" "${REQ_MISSING[*]}")" >&2; rc=1; fi
if [ -n "${NIRI_WARN:-}" ]; then echo; echo "!! $(t "Shell chưa tự chạy cùng niri: %1" "$NIRI_WARN")" >&2; rc=1; fi
if [ ${#HELPER_FAIL[@]} -gt 0 ]; then echo; echo "!! $(t "Chưa cài được trợ giúp hệ thống (màn đăng nhập / khởi động): %1 — chạy lại install.sh" "${HELPER_FAIL[*]}")" >&2; rc=1; fi
if [ -n "$LOGIN_FAIL" ]; then echo; echo "!! $(t "Chưa đổi sang màn đăng nhập của Sell, máy giữ màn đăng nhập đang dùng: %1 — chạy lại: %2" "$LOGIN_FAIL" "scripts/install.sh --groups login")" >&2; rc=1; fi
if [ -n "$POWER_FAIL" ]; then echo; echo "!! $(t "Chưa cài được dịch vụ đo công suất CPU: chạy lại install.sh")" >&2; rc=1; fi
if [ -n "$LED_FAIL" ]; then echo; echo "!! $(t "Chưa cài được quy tắc udev đèn bàn phím: %1 — chạy lại install.sh" "$LED_FAIL")" >&2; rc=1; fi
if [ -n "$FOX_FAIL" ]; then echo; echo "!! $(t "Chưa cài được tiện ích tải xuống cho Firefox: %1 — chạy lại install.sh" "$FOX_FAIL")" >&2; rc=1; fi
if [ -n "$OD_WARN" ]; then echo; echo "!! $(t "%1: %2" "$od_names" "$OD_WARN")" >&2; rc=1; fi
[ $rc = 0 ] && say "$(t "Xong. Đăng nhập niri (hoặc chạy: %1)." "$cfg/quickshell/hoangducdt/scripts/run.sh")"
[ ${#OD_ON[@]} -gt 0 ] && [ -z "$OD_WARN" ] && say "$(t "%1: đăng nhập trong shell, Cài đặt › Ổ mạng & đám mây" "$od_names")"
exit $rc
