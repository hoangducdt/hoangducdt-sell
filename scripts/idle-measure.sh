#!/usr/bin/env bash
# Đo shell lúc rảnh (chỉ đọc /proc): CPU % (theo tick) và Pss_Anon/Pss_File/RSS của tiến trình qs.
#   scripts/idle-measure.sh [giây=600] [chu kỳ=30] [pid]   → TSV ra stdout, dòng tóm tắt cuối
# Không chạm vào chuột/phím trong lúc đo. pid mặc định: tiến trình `qs` (shell) đầu tiên.
set -euo pipefail
dur=${1:-600} step=${2:-30}
pid=${3:-$(pgrep -x qs | head -1)}
[ -n "$pid" ] && [ -r "/proc/$pid/stat" ] || { echo "không thấy tiến trình qs" >&2; exit 1; }
hz=$(getconf CLK_TCK)
ticks() { awk '{print $14+$15}' "/proc/$pid/stat"; }
kb() { awk -v k="$1:" '$1==k{print $2}' "/proc/$pid/smaps_rollup"; }
printf 't_s\tcpu_pct\tpss_anon_mb\tpss_file_mb\trss_mb\n'
t0=$(date +%s) c0=$(ticks) cp=$c0 tp=$t0 a0=$(kb Pss_Anon) a=$a0 max=0
while :; do
    sleep "$step"
    now=$(date +%s) c=$(ticks)
    pct=$(awk -v d=$((c - cp)) -v s=$((now - tp)) -v hz="$hz" 'BEGIN{printf "%.2f", (s > 0) ? 100*d/hz/s : 0}')
    a=$(kb Pss_Anon)
    printf '%s\t%s\t%s\t%s\t%s\n' $((now - t0)) "$pct" $((a / 1024)) $(($(kb Pss_File) / 1024)) $(($(kb Rss) / 1024))
    max=$(awk -v a="$max" -v b="$pct" 'BEGIN{print (b > a) ? b : a}')
    cp=$c tp=$now
    [ $((now - t0)) -ge "$dur" ] && break
done
avg=$(awk -v d=$((c - c0)) -v s=$((now - t0)) -v hz="$hz" 'BEGIN{printf "%.2f", 100*d/hz/s}')
printf '# pid %s · %ss · CPU tb %s%% (max %s%%) · Pss_Anon %s→%s MB (%+d MB)\n' "$pid" $((now - t0)) "$avg" "$max" $((a0 / 1024)) $((a / 1024)) $(((a - a0) / 1024))
