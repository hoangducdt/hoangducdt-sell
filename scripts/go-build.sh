#!/usr/bin/env bash

go_build_safe() {
    local src=$1 cache=$2 out=$3 pkg=$4 err=$5 go=${GO:-go} proxy ok=1 p
    local -a parts
    proxy=$(cd "$src" && "$go" env GOPROXY 2>/dev/null || true)
    IFS=',|' read -r -a parts <<< "$proxy"
    for p in "${parts[@]}"; do [[ "$p" =~ ^(https://[A-Za-z0-9._~:/@%+-]+|direct|off)$ ]] || ok=0; done
    { [ "$ok" = 1 ] && [ "${#parts[@]}" -gt 0 ] && [[ "$proxy" != *$'\n'* ]]; } || proxy=""
    (cd "$src" && env GOENV=off GOFLAGS= GOPROXY="$proxy" GOTOOLCHAIN=local GOSUMDB=sum.golang.org GOPRIVATE= GOINSECURE= GONOSUMDB= \
        GOMODCACHE="$cache/mod" GOCACHE="$cache/build" GOPATH="$cache/path" \
        CGO_ENABLED=0 "$go" build -modcacherw -trimpath -o "$out" "$pkg") 2>"$err"
}
