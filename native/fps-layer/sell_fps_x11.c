#define _GNU_SOURCE
#include <poll.h>
#include <xcb/present.h>
#include <xcb/res.h>
#include <xcb/xcb.h>
#include "shared.h"

#define FLUSH_US 100000ull
#define WARMUP_US 2000000ull
#define PAUSE_US 1000000ull
#define MAX_FT 4000
#define ENV_MAX (4u << 20)

struct program { int pid, ppid, kind; char comm[64]; };
struct win { xcb_window_t id; struct program who; uint64_t first, last, flushed; unsigned same, n, *ft; };

static xcb_connection_t *x;
static xcb_window_t root;
static uint8_t present_op;
static struct win *wins;
static size_t nwins, room;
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

static int owner(xcb_window_t w) {
    xcb_res_client_id_spec_t spec = { .client = w, .mask = XCB_RES_CLIENT_ID_MASK_LOCAL_CLIENT_PID };
    xcb_res_query_client_ids_reply_t *r = xcb_res_query_client_ids_reply(x, xcb_res_query_client_ids(x, 1, &spec), NULL);
    if (!r) return 0;
    int pid = 0;
    for (xcb_res_client_id_value_iterator_t i = xcb_res_query_client_ids_ids_iterator(r); i.rem; xcb_res_client_id_value_next(&i))
        if (i.data->spec.mask & XCB_RES_CLIENT_ID_MASK_LOCAL_CLIENT_PID && xcb_res_client_id_value_value_length(i.data) > 0) pid = (int)*xcb_res_client_id_value_value(i.data);
    free(r);
    return pid;
}
static struct win *find(xcb_window_t id) {
    for (size_t i = 0; i < nwins; i++) if (wins[i].id == id) return &wins[i];
    return NULL;
}
static void watch(xcb_window_t id) {
    const uint32_t mask = XCB_EVENT_MASK_SUBSTRUCTURE_NOTIFY;
    xcb_change_window_attributes(x, id, XCB_CW_EVENT_MASK, &mask);
}
static void follow(xcb_window_t id, struct program who) {
    if (find(id)) return;
    if (nwins == room) {
        struct win *more = realloc(wins, (room + 32) * sizeof *more);
        if (!more) return;
        wins = more;
        room += 32;
    }
    wins[nwins++] = (struct win){ .id = id, .who = who };
    watch(id);
    xcb_present_select_input(x, xcb_generate_id(x), id, XCB_PRESENT_EVENT_MASK_COMPLETE_NOTIFY);
    xcb_query_tree_reply_t *t = xcb_query_tree_reply(x, xcb_query_tree(x, id), NULL);
    if (!t) return;
    for (int i = 0; i < xcb_query_tree_children_length(t); i++) follow(xcb_query_tree_children(t)[i], who);
    free(t);
}
static void meet(xcb_window_t id) {
    int pid = owner(id);
    if (pid <= 0 || pid == getpid()) return;
    struct program who = look(pid);
    if (who.kind != NOT) follow(id, who);
}
static void forget(xcb_window_t id) {
    struct win *w = find(id);
    if (!w) return;
    free(w->ft);
    *w = wins[--nwins];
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

static void heard(const xcb_generic_event_t *e) {
    switch (e->response_type & 0x7f) {
    case XCB_CREATE_NOTIFY: {
        const xcb_create_notify_event_t *c = (const void *)e;
        struct win *up = find(c->parent);
        if (up) follow(c->window, up->who);
        else if (c->parent == root) meet(c->window);
        break;
    }
    case XCB_DESTROY_NOTIFY: forget(((const xcb_destroy_notify_event_t *)e)->window); break;
    case XCB_GE_GENERIC: {
        const xcb_present_complete_notify_event_t *p = (const void *)e;
        if (p->extension != present_op || p->event_type != XCB_PRESENT_COMPLETE_NOTIFY || p->kind != XCB_PRESENT_COMPLETE_KIND_PIXMAP) break;
        struct win *w = find(p->window);
        if (w) frame(w, p->ust ? p->ust : now_ns() / 1000);
        break;
    }
    }
}

#ifndef SELL_FPS_HARNESS
int main(int argc, char **argv) {
    if (argc == 3 && !strcmp(argv[1], "explain")) {
        struct program p = look(atoi(argv[2]));
        printf("%s %d %s\n", p.kind == GAME ? "game" : p.kind == APP ? "app" : "not", p.ppid, p.comm);
        return 0;
    }
    x = xcb_connect(NULL, NULL);
    if (xcb_connection_has_error(x)) { fputs("no X server\n", stderr); return 4; }
    const xcb_query_extension_reply_t *present = xcb_get_extension_data(x, &xcb_present_id), *res = xcb_get_extension_data(x, &xcb_res_id);
    if (!present || !present->present || !res || !res->present) { fputs("no Present / X-Resource extension\n", stderr); return 5; }
    present_op = present->major_opcode;
    free(xcb_present_query_version_reply(x, xcb_present_query_version(x, 1, 2), NULL));
    free(xcb_res_query_version_reply(x, xcb_res_query_version(x, 1, 2), NULL));
    root = xcb_setup_roots_iterator(xcb_get_setup(x)).data->root;
    watch(root);
    xcb_query_tree_reply_t *t = xcb_query_tree_reply(x, xcb_query_tree(x, root), NULL);
    for (int i = 0; t && i < xcb_query_tree_children_length(t); i++) meet(xcb_query_tree_children(t)[i]);
    free(t);
    struct pollfd wait = { .fd = xcb_get_file_descriptor(x), .events = POLLIN };
    while (!xcb_connection_has_error(x)) {
        for (xcb_generic_event_t *e; (e = xcb_poll_for_event(x)); free(e)) heard(e);
        xcb_flush(x);
        if (poll(&wait, 1, -1) < 0 && errno != EINTR) break;
    }
    return 4;
}
#endif
