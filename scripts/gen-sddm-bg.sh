#!/usr/bin/env bash
# Generate the login theme's own background video (sddm/hoangducdt/default.mp4) from scratch: a slow
# field of overlapping waves in violet / blue, periodic in time so the 20 s video loops seamlessly.
# No footage or third-party image. Needs ffmpeg (libx264).
#   scripts/gen-sddm-bg.sh [out.mp4]
set -euo pipefail
out="${1:-$(dirname "$0")/../sddm/hoangducdt/default.mp4}"
L=20   # loop length (s)
# v in [-3, 3] → u in [0, 1]; P = phase, one turn per loop
P="(2*PI*T/$L)"
V="(sin(X/55+2*sin($P))+sin(Y/40-1.5*cos($P))+sin((X+Y)/85+$P))"
U="(($V+3)/6)"
ffmpeg -v error -y -f lavfi -i "color=c=black:s=480x270:r=30:d=$L" -vf "geq=r='12+110*pow($U\,2.2)':g='8+40*pow($U\,1.6)':b='30+150*$U',scale=1920:1080:flags=bicubic,gblur=sigma=6,noise=alls=3:allf=t,format=yuv420p" \
    -c:v libx264 -preset slow -crf 24 -tune grain -movflags +faststart -an "$out"
echo "wrote $out"
