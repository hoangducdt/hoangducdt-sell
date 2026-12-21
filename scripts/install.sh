#!/usr/bin/env bash
# Cài Hoàng Đức Sell (qs -c hoangducdt) trên CachyOS / Arch:
#   1. gói bắt buộc (packages/required.txt) + nhóm tuỳ chọn (packages/optional.txt)
#      — repo chính thức qua pacman; gói không có trong repo qua paru (AUR helper của hệ thống)
#   2. symlink ~/.config/quickshell/hoangducdt → repo (scripts/link.sh)
#   3. niri tự chạy shell: ~/.config/niri/sell-autostart.kdl + include (scripts/niri-include.sh:
#      sao lưu config.kdl, kiểm tra bằng niri validate, hỏng thì trả lại bản cũ)
#   4. bật dịch vụ (hỏi trước): NetworkManager, bluetooth, power-profiles-daemon — bỏ qua khi máy đã
#      dùng iwd / systemd-networkd, hay tlp / auto-cpufreq
#
#   install.sh [--yes] [--groups a,b|all|none] [--link-only] [--no-services] [--dry-run] [--progress]
#   install.sh --uninstall          bỏ symlink, mọi include "sell-*.kdl", các dòng đã thêm vào
#                                   kitty/gtk/fish (không gỡ gói; SDDM/Plymouth: lệnh in ra cuối)
#   install.sh --list required|groups|system|<nhóm>   (system: tệp hệ thống bộ cài này ghi)
# --progress: thêm dòng "@progress <bước> <tổng> <mô tả>" cho bộ cài đồ hoạ (hoangducdt-dot).
set -uo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
REQ_MISSING=() NIRI_WARN=""
# messages in the interface language: t <Vietnamese message with %1…> args (scripts/i18n.sh, 4.27)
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
        -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
        *) echo "install.sh: $(t "tuỳ chọn lạ: %1" "$1")" >&2; exit 2 ;;
    esac
    shift
done

pkgs() { sed -e 's/#.*//' -e 's/[[:space:]]*$//' "$repo/packages/required.txt" | grep -v '^[[:space:]]*$' | awk '{print $1}'; }
groups() {
    # name<TAB>package count<TAB>description
    awk '/^## /{ line=substr($0,4); split(line,a,"|"); n=a[1]; gsub(/^[ \t]+|[ \t]+$/,"",n); d=a[2]; gsub(/^[ \t]+|[ \t]+$/,"",d); order[++k]=n; desc[n]=d; cnt[n]=0; next }
         /^#/ || /^[ \t]*$/ { next } { cnt[n]++ }
         END { for (i=1;i<=k;i++) printf "%s\t%d\t%s\n", order[i], cnt[order[i]], desc[order[i]] }' "$repo/packages/optional.txt"; }
# (gdrive: Google Drive, the same program as OneDrive — not among the groups listed until its audit is done, 6.160)
group_pkgs() { local g="$1"; [ "$g" = gdrive ] && g=onedrive; awk -v g="$g" '/^## /{ line=substr($0,4); split(line,a,"|"); n=a[1]; gsub(/^[ \t]+|[ \t]+$/,"",n); next } /^#/ || /^[ \t]*$/ { next } n==g { sub(/#.*/,""); print $1 }' "$repo/packages/optional.txt"; }

# the root helpers (source:destination:mode) — the only system files this installer writes
SYSROOT="${SELL_SYSROOT:-}"   # tests only: an isolated tree instead of /
HELPERS=("scripts/sddm-install.sh:$SYSROOT/usr/lib/hoangducdt/sddm-install:755"
    "scripts/plymouth-video.sh:$SYSROOT/usr/lib/hoangducdt/plymouth-video:755"
    "scripts/nm-dns.sh:$SYSROOT/usr/lib/hoangducdt/nm-dns:755"
    "scripts/lan-name.sh:$SYSROOT/usr/lib/hoangducdt/lan-name:755"
    "scripts/firewall.sh:$SYSROOT/usr/lib/hoangducdt/firewall:755"
    "scripts/autologin.sh:$SYSROOT/usr/lib/hoangducdt/autologin:755"
    "scripts/lid.sh:$SYSROOT/usr/lib/hoangducdt/lid:755"
    "scripts/drives.sh:$SYSROOT/usr/lib/hoangducdt/drives:755"
    "packages/polkit/org.hoangducdt.sell.policy:$SYSROOT/usr/share/polkit-1/actions/org.hoangducdt.sell.policy:644")
# the keyboard-LED udev rule (5.97): on every run when missing or old, whatever the groups
LEDRULE_SRC="packages/udev/90-hoangducdt-kbd-leds.rules" LEDRULE="$SYSROOT/etc/udev/rules.d/90-hoangducdt-kbd-leds.rules"

case "$MODE" in
list)
    # system: the system files it writes, one a line (the system installer lists them before an
    # install — hoangducdt-dot engine/run.sh --plan)
    case "$LIST" in required) pkgs ;; groups) groups ;; system) for h in "${HELPERS[@]}"; do IFS=: read -r _ d _ <<< "$h"; echo "$d"; done; echo "$LEDRULE" ;; *) group_pkgs "$LIST" ;; esac
    exit 0 ;;
esac

step=0 total=1
say() { echo "==> $*"; }
progress() { step=$((step + 1)); [ "$PROGRESS" = 1 ] && echo "@progress $step $total $*"; say "$*"; }
run() { if [ "$DRY" = 1 ]; then echo "[dry-run] $*"; else "$@"; fi; }
ask() { [ "$YES" = 1 ] && return 0; read -r -p "$1 [y/N] " a; [[ "$a" =~ ^[yYcC] ]]; }

# a config's lines (app-cfg-write.sh kind $1, file $2) without the ones matching $3 (ERE), written back only when something changed;
# the line before a removed one goes too when it is the shell's marker comment
strip_lines() {
    local kind="$1" f="$2" re="$3" tmp
    [ -f "$f" ] && grep -qE "$re" "$f" || return 0
    tmp="$(mktemp)"
    awk -v re="$re" '{ l[NR] = $0 } END { for (i = 1; i <= NR; i++) { if (l[i] ~ re) continue; if (l[i] ~ /^# màu theo theme của shell/ && i < NR && l[i + 1] ~ re) continue; print l[i] } }' "$f" > "$tmp"
    if [ "$DRY" = 1 ]; then echo "[dry-run] $(t "bỏ dòng của shell khỏi %1" "$f")"; rm -f "$tmp"; return 0; fi
    bash "$repo/scripts/app-cfg-write.sh" "$kind" < "$tmp" || echo "$(t "Cảnh báo: không sửa được %1" "$f")" >&2
    rm -f "$tmp"
}

# OneDrive (6.159.9): built for this user (scripts/onedrive-build.sh — no root)
odbuild="${SELL_ONEDRIVE_BUILD:-$repo/scripts/onedrive-build.sh}"

if [ "$MODE" = uninstall ]; then
    # (its service, binary and file-manager menu; the sign-in and the data stay)
    if [ "$(bash "$odbuild" --check 2>/dev/null)" != missing ]; then
        say "$(t "Gỡ OneDrive (giữ đăng nhập và dữ liệu)")"
        run bash "$odbuild" --uninstall || true
    fi
    say "$(t "Bỏ symlink ~/.config/quickshell/hoangducdt")"
    [ -L "$cfg/quickshell/hoangducdt" ] && run rm -f "$cfg/quickshell/hoangducdt"
    # (config.kdl and its cfg/*.kdl: scripts/niri-include.sh counts an include in either — audit 4 R1#L9)
    for f in "$cfg/niri/config.kdl" "$cfg/niri"/cfg/*.kdl; do
        [ -f "$f" ] && grep -q '^[[:space:]]*include "[^"]*sell-[a-z]*\.kdl"' "$f" || continue
        say "$(t "Bỏ include sell-*.kdl khỏi %1 (sao lưu + kiểm tra hợp lệ)" "${f#"$cfg"/}")"
        tmp="$(mktemp)"
        # (with the "// Added by sell" line niri-include.sh wrote above them and the blank line before
        # it: install → uninstall again and again leaves the config as it was — audit 5 R1#9)
        awk '{ l[NR] = $0 } END { for (i = 1; i <= NR; i++) {
                if (l[i] ~ /^[[:space:]]*include "[^"]*sell-[a-z]*\.kdl"/ || l[i] ~ /^\/\/ Added by sell \(Settings\)/) continue
                if (l[i] ~ /^[[:space:]]*$/ && i < NR && l[i + 1] ~ /^\/\/ Added by sell \(Settings\)/) continue
                print l[i] } }' "$f" > "$tmp"
        [ "$DRY" = 1 ] || bash "$repo/scripts/niri-cfg-write.sh" "$f" < "$tmp"
        rm -f "$tmp"
    done
    # the colour templates' outputs (5.83): the ones still as the shell wrote them (audit 7 R4#F2)
    say "$(t "Xoá các tệp template màu đã tạo (trừ tệp bạn đã sửa)")"
    if [ "$DRY" = 1 ]; then echo "[dry-run] scripts/template-write.sh --prune"; else bash "$repo/scripts/template-write.sh" --prune || true; fi
    say "$(t "Bỏ các dòng shell đã thêm vào kitty, GTK, fish")"
    strip_lines kitty "$cfg/kitty/kitty.conf" '^include sell-theme\.conf$'
    strip_lines gtk3 "$cfg/gtk-3.0/gtk.css" '^@import url\("sell\.css"\);$'
    strip_lines gtk4 "$cfg/gtk-4.0/gtk.css" '^@import url\("sell\.css"\);$'
    strip_lines fish "$cfg/fish/config.fish" 'STARSHIP_CONFIG .*hoangducdt'
    # the root helpers and their polkit action: nothing left that pkexec could still run (R2#10).
    # First the shell's login screen goes back, through the root helper itself (never "sudo bash" on
    # a file of the user's afterwards — audit 4 R2#15)
    sys="${SELL_SYSROOT:-}"
    if [ -x "$sys/usr/lib/hoangducdt/sddm-install" ] && { [ -e "$sys/etc/sddm.conf.d/hoangducdt.conf" ] || [ -d "$sys/usr/share/sddm/themes/hoangducdt" ]; } \
        && ask "$(t "Trả màn hình đăng nhập về như trước khi dùng theme của shell? (cần sudo)")"; then
        run sudo "$sys/usr/lib/hoangducdt/sddm-install" restore || echo "$(t "Cảnh báo: không trả lại được màn hình đăng nhập")" >&2
    fi
    helpers=("$sys/usr/lib/hoangducdt/sddm-install" "$sys/usr/lib/hoangducdt/plymouth-video" "$sys/usr/lib/hoangducdt/nm-dns" "$sys/usr/lib/hoangducdt/lan-name" "$sys/usr/lib/hoangducdt/firewall" "$sys/usr/lib/hoangducdt/autologin" "$sys/usr/lib/hoangducdt/lid" "$sys/usr/lib/hoangducdt/drives" "$sys/usr/share/polkit-1/actions/org.hoangducdt.sell.policy")
    if [ -e "$LEDRULE" ]; then
        say "$(t "Gỡ quy tắc udev đèn bàn phím của shell — cần sudo")"
        run sudo rm -f -- "$LEDRULE" && run sudo udevadm control --reload 2>/dev/null
    fi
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
# the shell is written for Quickshell 0.3 — the repo's package or quickshell-git while its main branch
# is still 0.3 (docs/5.51-quickshell-compat.md; quickshell-git provides "quickshell": kept below) —
# and niri 26.04+
v="$(qs --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
[ -n "$v" ] && [ "$v" != 0.3 ] && echo "$(t "Cảnh báo: Quickshell %1 — shell được viết cho 0.3; có thể có lỗi." "$v")" >&2
v="$(niri --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
[ -n "$v" ] && [ "${v%%.*}" -lt 26 ] 2>/dev/null && echo "$(t "Cảnh báo: niri %1 — cần 26.04 trở lên." "$v")" >&2

# which optional groups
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
# the root helpers: installed when the login group is chosen; refreshed on every run (an update
# runs --groups none) once they are on the machine, so a fix to them reaches it (audit R3#6)
helpers_stale() {
    local h src dst any=0
    for h in "${HELPERS[@]}"; do IFS=: read -r src dst _ <<< "$h"; [ -e "$dst" ] && any=1; done
    [ "$any" = 1 ] || return 1
    for h in "${HELPERS[@]}"; do IFS=: read -r src dst _ <<< "$h"; cmp -s "$repo/$src" "$dst" || return 0; done
    return 1
}
LED_DO=0
if [ "$LINK_ONLY" = 0 ] && ! cmp -s "$repo/$LEDRULE_SRC" "$LEDRULE"; then LED_DO=1; total=$((total + 1)); fi
HELPERS_DO=0
if [[ " ${chosen[*]} " == *" login "* ]] || helpers_stale; then HELPERS_DO=1; total=$((total + 1)); fi
# OneDrive: built when its group is chosen (and turned on then); rebuilt on every run once installed and
# older than the repo (an update runs --groups none), never turned on there
OD_DO=0 OD_ON=()
# (one program for both drives — 6.160.5: the group says which one is turned on)
for a in onedrive gdrive; do [[ " ${chosen[*]} " == *" $a "* ]] && OD_DO=1 && OD_ON+=("$a"); done
if [ "$OD_DO" = 1 ]; then :; elif [ "$LINK_ONLY" = 0 ] && [ "$(bash "$odbuild" --check 2>/dev/null)" = stale ]; then OD_DO=1; fi
[ "$OD_DO" = 1 ] && total=$((total + 1))

# Repo packages via pacman, the rest via paru. A package already satisfied — by itself or by one
# that provides it (quickshell-git, matugen-bin, tuned-ppd…) — is skipped: --needed alone compares
# names, and --noconfirm answers "no" to replacing a conflicting one, failing the whole batch. A
# batch that still fails goes one by one; the ones that don't install are listed (MISSING).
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
            # under the system installer (hoangducdt-dot): its own AUR build — the PKGBUILD never runs
            # beside its sudo ticket, and its PKGBUILD review (AUR_REVIEW) applies
            # shellcheck disable=SC2086  # (a command and its arguments)
            for p in "${aur_p[@]}"; do run $SELL_AUR_CMD "$p" || MISSING+=("$p"); done
        elif ! command -v paru >/dev/null; then
            echo "$(t "Thiếu paru (AUR) cho: %1 — cài paru trước (CachyOS: %2; Arch: %3)" "${aur_p[*]}" "sudo pacman -S paru" "https://github.com/Morganamilo/paru#installation")" >&2
            MISSING+=("${aur_p[@]}")
        else
            # a PKGBUILD runs as the user, in the terminal that just typed the sudo password: drop the
            # ticket first (paru asks again when it installs), and let paru show its review — no
            # --noconfirm (audit 5 R2#9)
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
    # a required package missing is reported, but the shell is still linked and set to start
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

# login screen / boot splash / the DNS of every connection: their root steps run root-owned copies of the scripts, through
# their own polkit action (Settings never runs "pkexec bash" on a file the user can change)
HELPER_FAIL=()
if [ "$HELPERS_DO" = 1 ]; then
    progress "$(t "Trợ giúp hệ thống cho màn đăng nhập / khởi động")"
    for h in "${HELPERS[@]}"; do
        IFS=: read -r src dst mode <<< "$h"
        run sudo install -Dm"$mode" "$repo/$src" "$dst" || HELPER_FAIL+=("$dst")
    done
fi

# 5.97: the rule, then the LEDs there now let go of with their brightness kept (dropping a trigger turns
# its LED off, and niri writes the LEDs again only when a lock changes)
LED_FAIL=""
if [ "$LED_DO" = 1 ]; then
    progress "$(t "Đèn khoá phím chỉ theo niri (quy tắc udev)")"
    if run sudo install -Dm644 "$repo/$LEDRULE_SRC" "$LEDRULE"; then
        run sudo udevadm control --reload || true
        # shellcheck disable=SC2016 # (expanded by the root shell)
        run sudo sh -c 'for l in "$1"/sys/class/leds/input*::numlock "$1"/sys/class/leds/input*::capslock "$1"/sys/class/leds/input*::scrolllock; do
            [ -e "$l/trigger" ] || continue; b=$(cat "$l/brightness"); echo none > "$l/trigger" && echo "$b" > "$l/brightness"; done' sh "$SYSROOT" || true
    else
        LED_FAIL="$LEDRULE"
    fi
fi

OD_WARN=""
if [ "$OD_DO" = 1 ]; then
    # (the drives chosen, by name: Google Drive alone is not "OneDrive" — audit 6.160.8 R3-L1)
    od_names=""; for a in "${OD_ON[@]}"; do case $a in onedrive) n=OneDrive ;; *) n="Google Drive" ;; esac; od_names="${od_names:+$od_names, }$n"; done
    # (an update of an older install: no drive chosen now — R3c-L1)
    [ -n "$od_names" ] || od_names="$(t "Ổ đám mây")"
    # each chosen drive marked before the build: a failed one is reinstalled from Settings as itself, not as
    # OneDrive (the default with no marker) — audit 6.160.8 R3c-H2, as the dot installer does; gone once it is on
    od_pend() { printf '%s/hoangducdt/%s/install-pending' "${XDG_STATE_HOME:-$HOME/.local/state}" "$1"; }
    if [ "$DRY" = 0 ]; then
        for a in "${OD_ON[@]}"; do mkdir -p -- "$(dirname -- "$(od_pend "$a")")" && printf '\n' > "$(od_pend "$a")"; done
    fi
    progress "$(t "%1: build và cài" "$od_names")"
    # the build runs the user's toolchain in the terminal that typed the sudo password: the ticket goes
    # first (audit 6.159.10 F-R2-01)
    run sudo -k 2>/dev/null || true
    if [ "$DRY" = 1 ]; then # (the plan shown, not caught in $out / sent to /dev/null — audit 6.159.10 R3-10)
        run bash "$odbuild"
        for a in "${OD_ON[@]}"; do run systemctl --user enable --now "sell-$a.service"; done
    elif out="$(bash "$odbuild")"; then
        for a in "${OD_ON[@]}"; do
            # (turned on but not starting — a folder holding files…: said, Settings tells why — R3-2)
            run systemctl --user enable --now "sell-$a.service" >/dev/null 2>&1 && { rm -f -- "$(od_pend "$a")"; continue; }
            if run systemctl --user enable "sell-$a.service" >/dev/null 2>&1; then
                rm -f -- "$(od_pend "$a")"
                OD_WARN="$(t "đã bật nhưng chưa chạy được — Cài đặt › Ổ mạng & đám mây cho biết lý do")"
            else
                OD_WARN="$(t "chưa bật được dịch vụ — bật trong Cài đặt › Ổ mạng & đám mây")"
            fi
        done
    else
        OD_WARN="$out"
    fi
fi

progress "$(t "Liên kết cấu hình (qs -c hoangducdt)")"
run bash "$repo/scripts/link.sh" || exit 1

progress "$(t "Cho niri tự chạy shell")"
if [ "$DRY" = 1 ]; then echo "[dry-run] $(t "ghi %1 + include" "$cfg/niri/sell-autostart.kdl")"
else
    # the fragment always (a config linked in later — e.g. by hoangducdt-dot — includes it already);
    # the include only into a config that exists
    mkdir -p "$cfg/niri"
    # through scripts/run.sh (no GTK in the shell, the icon theme passed — 4.16 M#2), by the config
    # link (follows the install wherever it is); run.sh adds -n: never a second shell
    printf '// Hoàng Đức Sell (scripts/install.sh): chạy shell khi niri khởi động\nspawn-at-startup "%s"\n' "$cfg/quickshell/hoangducdt/scripts/run.sh" > "$cfg/niri/sell-autostart.kdl"
    # niri not started yet on this account: its own default config first (what niri would write
    # at its first start), so the shell's includes go into it now
    # (not when hoangducdt-dot runs this — --progress: it links its own config right after)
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
    # another network manager in charge: NetworkManager would fight it (the network can drop)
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
# what is still to do, last (not lost in pacman's output)
rc=0
if [ ${#REQ_MISSING[@]} -gt 0 ]; then echo; echo "!! $(t "Chưa cài được: %1 — cài tay rồi chạy lại install.sh" "${REQ_MISSING[*]}")" >&2; rc=1; fi
if [ -n "${NIRI_WARN:-}" ]; then echo; echo "!! $(t "Shell chưa tự chạy cùng niri: %1" "$NIRI_WARN")" >&2; rc=1; fi
# (the login-screen / boot-splash buttons need them — audit 4 R1#M2)
if [ ${#HELPER_FAIL[@]} -gt 0 ]; then echo; echo "!! $(t "Chưa cài được trợ giúp hệ thống (màn đăng nhập / khởi động): %1 — chạy lại install.sh" "${HELPER_FAIL[*]}")" >&2; rc=1; fi
if [ -n "$LED_FAIL" ]; then echo; echo "!! $(t "Chưa cài được quy tắc udev đèn bàn phím: %1 — chạy lại install.sh" "$LED_FAIL")" >&2; rc=1; fi
if [ -n "$OD_WARN" ]; then echo; echo "!! $(t "%1: %2" "$od_names" "$OD_WARN")" >&2; rc=1; fi
[ $rc = 0 ] && say "$(t "Xong. Đăng nhập niri (hoặc chạy: %1)." "$cfg/quickshell/hoangducdt/scripts/run.sh")"
exit $rc
