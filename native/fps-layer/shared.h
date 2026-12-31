#pragma once
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>

#define RETRY_NS 2000000000ull

enum { NOT, APP, GAME };

static int sock = -1;
static unsigned long long last_try;

static unsigned long long now_ns(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (unsigned long long)t.tv_sec * 1000000000ull + (unsigned long long)t.tv_nsec;
}

static int conf_path(char *out, size_t n, const char *name) {
    const char *x = getenv("XDG_CONFIG_HOME"), *h = getenv("HOME");
    if (x && *x) return snprintf(out, n, "%s/hoangducdt/%s", x, name) < (int)n;
    return h && *h && snprintf(out, n, "%s/.config/hoangducdt/%s", h, name) < (int)n;
}
static int listed(const char *file, const char *name) {
    char path[4096], line[256];
    if (!conf_path(path, sizeof path, file)) return -1;
    FILE *f = fopen(path, "re");
    if (!f) return -1;
    int found = 0;
    while (!found && fgets(line, sizeof line, f)) {
        char *s = line; while (isspace((unsigned char)*s)) s++;
        size_t n = strlen(s); while (n && isspace((unsigned char)s[n - 1])) s[--n] = 0;
        found = n && (!strcmp(s, "*") || !strcasecmp(s, name));
    }
    fclose(f);
    return found;
}
static int marked(char *(*env)(const char *)) {
    static const char *const marks[] = { "SteamGameId", "SteamAppId", "WINEPREFIX", "WINELOADER", "LUTRIS_GAME_UUID", "HEROIC_APP_NAME" };
    for (size_t i = 0; i < sizeof marks / sizeof *marks; i++) { const char *v = env(marks[i]); if (v && *v) return 1; }
    return 0;
}
static int installed(const char *file) {
    static const char *const roots[] = { "/usr/", "/opt/", "/app/", "/nix/", "/snap/", "/var/lib/", "/tmp/.mount_" };
    if (*file != '/') return 1;
    for (size_t i = 0; i < sizeof roots / sizeof *roots; i++) if (!strncmp(file, roots[i], strlen(roots[i]))) return 1;
    return 0;
}
static int verdict(const char *name, const char *file, char *(*env)(const char *)) {
    const char *off = env("SELL_FPS");
    if (off && !strcmp(off, "0")) return NOT;
    if (listed("fps-layer.exclude", name)) return NOT;
    if (marked(env) || listed("fps-layer.games", name) == 1) return GAME;
    return installed(file) ? NOT : APP;
}

static void sock_open(unsigned long long now) {
    if (sock >= 0 || now - last_try < RETRY_NS) return;
    last_try = now;
    const char *home = getenv("HOME");
    if (!home || !*home) return;
    struct sockaddr_un a = { .sun_family = AF_UNIX };
    if (snprintf(a.sun_path, sizeof a.sun_path, "%s/.local/state/hoangducdt/fps.sock", home) >= (int)sizeof a.sun_path) return;
    int s = socket(AF_UNIX, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if (s < 0) return;
    if (connect(s, (struct sockaddr *)&a, sizeof a) != 0 && errno != EINPROGRESS) { close(s); return; }
    sock = s;
}
static void send_line(const char *buf, size_t len) {
    ssize_t n = send(sock, buf, len, MSG_NOSIGNAL | MSG_DONTWAIT);
    if (n == (ssize_t)len) return;
    if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) return;
    close(sock);
    sock = -1;
}
