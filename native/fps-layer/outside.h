#pragma once
#include "shared.h"
#include <stdint.h>

#define FLUSH_US 100000ull
#define WARMUP_US 2000000ull
#define PAUSE_US 1000000ull
#define MAX_FT 4000
#define ENV_MAX (4u << 20)

struct program { int pid, ppid, kind; char comm[64]; };
struct win { unsigned id; struct program who; uint64_t first, last, flushed; unsigned same, n, *ft; };

static char *environ_of;
static size_t environ_len;

static size_t slurp(int pid, const char *what, char *out, size_t max) {
    char path[64];
    out[0] = 0;
    snprintf(path, sizeof path, "/proc/%d/%s", pid, what);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return 0;
    size_t len = 0;
    for (ssize_t n; len < max - 1 && (n = read(fd, out + len, max - 1 - len)) > 0;) len += (size_t)n;
    close(fd);
    out[len] = 0;
    return len;
}
static char *their_env(const char *name) {
    size_t n = strlen(name);
    for (char *p = environ_of; p < environ_of + environ_len; p += strlen(p) + 1)
        if (!strncmp(p, name, n) && p[n] == '=') return p + n + 1;
    return NULL;
}
static struct program look(int pid) {
    struct program p = { .pid = pid };
    char path[64], file[4096], stat[1024];
    slurp(pid, "comm", p.comm, sizeof p.comm);
    p.comm[strcspn(p.comm, "\n")] = 0;
    for (char *c = p.comm; *c; c++) if (*c == '\r') *c = ' ';
    snprintf(path, sizeof path, "/proc/%d/exe", pid);
    ssize_t n = readlink(path, file, sizeof file - 1);
    file[n > 0 ? n : 0] = 0;
    slurp(pid, "stat", stat, sizeof stat);
    char *end = strrchr(stat, ')');
    if (end) sscanf(end + 1, " %*c %d", &p.ppid);
    environ_of = malloc(ENV_MAX);
    if (!environ_of) return p;
    environ_len = slurp(pid, "environ", environ_of, ENV_MAX);
    p.kind = verdict(p.comm, file, their_env);
    free(environ_of);
    environ_of = NULL;
    environ_len = 0;
    return p;
}

static void flush(struct win *w, uint64_t at) {
    static char buf[MAX_FT * 11 + 256];
    w->flushed = at;
    if (!w->n) return;
    sock_open(now_ns());
    if (sock >= 0) {
        size_t len = (size_t)snprintf(buf, 128, "v2 x%c %d %d %u ", w->who.kind == APP ? 'a' : 'g', w->who.pid, w->who.ppid, w->id);
        for (unsigned i = 0; i < w->n; i++) len += (size_t)snprintf(buf + len, 12, i ? ",%u" : "%u", w->ft[i]);
        len += (size_t)snprintf(buf + len, sizeof buf - len, " %s\n", w->who.comm);
        if (len < sizeof buf) send_line(buf, len);
    }
    w->n = 0;
}
static void frame(struct win *w, uint64_t at) {
    if (!w->ft && !(w->ft = malloc(MAX_FT * sizeof *w->ft))) return;
    if (!w->last || at > w->last + PAUSE_US) { w->first = w->flushed = w->last = at; w->n = w->same = 0; return; }
    if (at <= w->last) { w->same++; return; }
    unsigned each = (unsigned)((at - w->last) / (w->same + 1));
    if (each) for (unsigned i = 0; i <= w->same && w->n < MAX_FT; i++) w->ft[w->n++] = each;
    w->same = 0;
    w->last = at;
    if (at - w->first < WARMUP_US) w->n = 0;
    else if (at - w->flushed >= FLUSH_US) flush(w, at);
}
static int explain(int pid) {
    struct program p = look(pid);
    printf("%s %d %s\n", p.kind == GAME ? "game" : p.kind == APP ? "app" : "not", p.ppid, p.comm);
    return 0;
}
