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
        CGO_ENABLED=0 "$go" build -modcacherw -trimpath -buildvcs=false -o "$out" "$pkg") 2>"$err"
}

go_tool() {
    local name=$1 src=$2 state=$3 bindir=$4 wait=$5 label=$6 self=$7 mode=build
    local bin=$bindir/$name version=$state/VERSION builderr=$state/build-error
    local gocache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/go go=${GO:-go}
    shift 7
    case ${1:-} in
        "") ;;
        --check) mode=check ;;
        --want) mode=want ;;
        --uninstall) mode=uninstall ;;
        *) echo "unknown argument: $1" >&2; exit 64 ;;
    esac

    want() {
        (cd "$src" && find . -type f \( -name '*.go' -o -name go.mod -o -name go.sum -o -name '*.py' \) -print0 \
            | LC_ALL=C sort -z | xargs -0 sha256sum; sha256sum < "$self"; sha256sum < "${BASH_SOURCE[0]}") | sha256sum | cut -d' ' -f1
    }
    failed() { mkdir -p "$state" && printf '%s\n' "$1" > "$builderr"; echo "$1"; exit "$2"; }

    if [ "$mode" = want ]; then want; exit 0; fi
    if [ "$mode" = check ]; then
        [ -x "$bin" ] || { echo missing; exit 2; }
        [ "$(cat "$version" 2>/dev/null)" = "$(want)" ] || { echo stale; exit 1; }
        echo ok; exit 0
    fi
    if [ "$mode" = uninstall ]; then
        rm -f "$bin" "$version" "$builderr"
        exit 0
    fi

    case $bin in *[[:space:]\"\\%]*) echo "unsupported path: $bin"; exit 65 ;; esac
    mkdir -p "$state"
    exec 9> "$state/.build.lock"
    flock -w "$wait" 9 || failed "another build of $label is running" 6
    if [ -x "$bin" ] && [ "$(cat "$version" 2>/dev/null)" = "$(want)" ]; then echo ok; exit 0; fi
    pre=${SELL_PREBUILT:-$src/../bin}/$name
    if [ -x "$pre" ] && [ "$(cat "$pre.version" 2>/dev/null)" = "$(want)" ]; then
        mkdir -p "$bindir"
        install -m 0755 "$pre" "$bindir/.$name.new"
        mv -f "$bindir/.$name.new" "$bin"
        rm -f "$builderr"
        want > "$version"
        echo ok
        exit 0
    fi
    command -v "$go" >/dev/null 2>&1 || failed "missing go" 4
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    if ! go_build_safe "$src" "$gocache" "$tmp/$name" . "$tmp/err"; then
        failed "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')" 5
    fi
    mkdir -p "$bindir"
    install -m 0755 "$tmp/$name" "$bindir/.$name.new"
    mv -f "$bindir/.$name.new" "$bin"
    rm -f "$builderr"
    want > "$version"
    echo ok
}
