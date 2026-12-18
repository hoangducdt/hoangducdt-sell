#!/usr/bin/env bash
# NetworkManager's global DNS: one DNS for every connection (wired, every Wi-Fi network, new ones too).
#   nm-dns.sh set <servers> <0|1|2>   (root, via pkexec) writes /etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf
#       servers: comma-separated, NetworkManager's connection form — an IPv4 / IPv6 address, "IP#name"
#       for DNS over TLS (at most 32). 0|1|2: DNS over TLS no | opportunistic | yes, every connection's
#       default; with 0 the names are dropped.
#   nm-dns.sh clear                   (root) removes it: each network's own DNS again
# The system installer (hoangducdt-dot, Wired network) writes the same file. A file there that neither
# wrote (first line not "# hoangducdt…") is never touched. Called by the DNS switch (network popup,
# Settings → Network; lib/globaldns.js). NM_DNS_CONF / NM_DNS_NO_RELOAD: tests only (pkexec drops the
# environment, so the real call always uses the system path).
set -euo pipefail

CONF=${NM_DNS_CONF:-/etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf}
MARK="# hoangducdt: DNS for every connection (Settings → Network / hoangducdt-dot). Delete to go back to each network's own."
die() { echo "nm-dns: $*" >&2; exit 1; }

# ours: nothing there yet, or a regular file the shell / the installer wrote
ours() {
    [ -e "$CONF" ] || [ -L "$CONF" ] || return 0
    local first
    [ -f "$CONF" ] && ! [ -L "$CONF" ] && IFS= read -r first < "$CONF" && [[ "$first" == "# hoangducdt"* ]]
}
reload() { [ -n "${NM_DNS_NO_RELOAD:-}" ] || nmcli general reload conf; }

V4='([0-9]{1,3}\.){3}[0-9]{1,3}'
V6='[0-9A-Fa-f]{0,4}(:[0-9A-Fa-f]{0,4}){2,7}'
NAME='[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?'
# one server, NetworkManager's connection form → its URI in the global section ("" = refused)
uri() {
    local s=$1 tls=$2 ip name=""
    ip=${s%%#*}; [ "$ip" != "$s" ] && name=${s#*#}
    [[ "$ip" =~ ^($V4|$V6)$ ]] || return 1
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
    out=""
    for s in "${list[@]}"; do
        u=$(uri "$s" "$tls") || die "bad server: $s"
        out+="${out:+,}$u"
    done
    ours || die "$CONF was not written by the shell or the installer: left as it is"
    mkdir -p -- "$(dirname -- "$CONF")"
    printf '%s\n[global-dns-domain-*]\nservers=%s\n\n[connection-hoangducdt-dns]\nconnection.dns-over-tls=%s\n' "$MARK" "$out" "$tls" > "$CONF.new"
    chmod 644 -- "$CONF.new"
    mv -f -- "$CONF.new" "$CONF"
    reload
    ;;
clear)
    [ -e "$CONF" ] || [ -L "$CONF" ] || exit 0
    ours || die "$CONF was not written by the shell or the installer: left as it is"
    rm -f -- "$CONF"
    reload
    ;;
*) sed -n '2,11p' "$0"; exit 2 ;;
esac
