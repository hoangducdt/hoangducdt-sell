#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
NetworkManager's global DNS: one DNS for every connection (wired, every Wi-Fi network, new ones too).
  nm-dns.sh set <servers> <0|1|2>   (root, via pkexec) writes /etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf
      servers: comma-separated, NetworkManager's connection form — an IPv4 / IPv6 address, "IP#name"
      for DNS over TLS (at most 32). 0|1|2: DNS over TLS no | opportunistic | yes, every connection's
      default; with 0 the names are dropped.
      and /etc/systemd/resolved.conf.d/zz-hoangducdt-dns.conf: NetworkManager's systemd-resolved
      plugin (the usual setup) passes no global DNS on, so without it resolved used its built-in
      fallback list, no DNS over TLS (audit 11 R4#1). The NetworkManager file stays: it stops each
      connection from pushing the router's DNS down to resolved.
  nm-dns.sh clear                   (root) removes both: each network's own DNS again
The system installer (hoangducdt-dot, Wired network) writes the same file. A file there that neither
wrote (first line not "# hoangducdt…") is never touched. Called by the DNS switch (network popup,
Settings → Network; lib/globaldns.js). NM_DNS_CONF / RESOLVED_DNS_CONF / NM_DNS_NO_RELOAD: tests only
(pkexec drops the environment, so the real call always uses the system path).
EOF
}

CONF=${NM_DNS_CONF:-/etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf}
RCONF=${RESOLVED_DNS_CONF:-/etc/systemd/resolved.conf.d/zz-hoangducdt-dns.conf}
MARK="# hoangducdt: DNS for every connection (Settings → Network / hoangducdt-dot). Delete to go back to each network's own."
die() { echo "nm-dns: $*" >&2; exit 1; }

owned() {
    [ -e "$1" ] || [ -L "$1" ] || return 0
    local first
    [ -f "$1" ] && ! [ -L "$1" ] && IFS= read -r first < "$1" && [[ "$first" == "# hoangducdt"* ]]
}
ours() {
    owned "$CONF" || die "$CONF was not written by the shell or the installer: left as it is"
    owned "$RCONF" || die "$RCONF was not written by the shell or the installer: left as it is"
}
put() {
    mkdir -p -- "$(dirname -- "$1")"
    printf '%s' "$2" > "$1.new"
    chmod 644 -- "$1.new"
    mv -f -- "$1.new" "$1"
}
reload() {
    [ -z "${NM_DNS_NO_RELOAD:-}" ] || return 0
    nmcli general reload conf
    systemctl try-reload-or-restart systemd-resolved.service || true
}

V4='(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}'
NAME='[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?'
valid_v4() {
    local o
    [[ "$1" =~ ^$V4$ ]] || return 1
    for o in ${1//./ }; do [ "$((10#$o))" -le 255 ] || return 1; done
}
valid_v6() {
    local ip=$1 head tail g part n=0 cut=0
    [[ "$ip" =~ ^[0-9A-Fa-f:]+$ ]] || return 1
    head=$ip; tail=""
    if [[ "$ip" == *::* ]]; then
        head=${ip%%::*}; tail=${ip#*::}; cut=1
        [[ "$tail" != *::* ]] || return 1
    fi
    local IFS=:
    for part in "$head" "$tail"; do
        [ -n "$part" ] || continue
        [[ "$part" != :* && "$part" != *: ]] || return 1
        for g in $part; do [[ "$g" =~ ^[0-9A-Fa-f]{1,4}$ ]] || return 1; n=$((n + 1)); done
    done
    [ "$n" -ge 1 ] || return 1
    if [ "$cut" = 1 ]; then [ "$n" -le 7 ]; else [ "$n" -eq 8 ]; fi
}
uri() {
    local s=$1 tls=$2 ip name=""
    ip=${s%%#*}; [ "$ip" != "$s" ] && name=${s#*#}
    valid_v4 "$ip" || valid_v6 "$ip" || return 1
    [ -z "$name" ] || [[ "$name" =~ ^$NAME$ ]] || return 1
    if [ -n "$name" ] && [ "$tls" != 0 ]; then
        [[ "$ip" == *:* ]] && ip="[$ip]"
        printf 'dns+tls://%s#%s' "$ip" "$name"
    else
        printf '%s' "$ip"
    fi
}

case "${1:-}" in
set)
    servers=${2:-}; tls=${3:-}
    [[ "$tls" =~ ^[012]$ ]] || die "DNS over TLS mode: 0, 1 or 2"
    [ -n "$servers" ] || die "no server"
    [[ "$servers" != *$'\n'* ]] || die "bad server list"
    IFS=, read -r -a list <<< "$servers"
    [ "${#list[@]}" -le 32 ] || die "at most 32 servers"
    out="" rdns=""
    for s in "${list[@]}"; do
        u=$(uri "$s" "$tls") || die "bad server: $s"
        out+="${out:+,}$u"
        if [ "$tls" = 0 ]; then rdns+="${rdns:+ }${s%%#*}"; else rdns+="${rdns:+ }$s"; fi
    done
    modes=(no opportunistic yes)
    ours
    put "$CONF" "$(printf '%s\n[global-dns-domain-*]\nservers=%s\n\n[connection-hoangducdt-dns]\nconnection.dns-over-tls=%s' "$MARK" "$out" "$tls")"$'\n'
    put "$RCONF" "$(printf '%s\n[Resolve]\nDNS=%s\nDNSOverTLS=%s\nDomains=~.\nFallbackDNS=' "$MARK" "$rdns" "${modes[$tls]}")"$'\n'
    reload
    ;;
clear)
    { [ -e "$CONF" ] || [ -L "$CONF" ] || [ -e "$RCONF" ] || [ -L "$RCONF" ]; } || exit 0
    ours
    rm -f -- "$CONF" "$RCONF"
    reload
    ;;
*) usage; exit 2 ;;
esac
