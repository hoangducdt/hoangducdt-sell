#define _GNU_SOURCE
#include <gbm.h>
#include <signal.h>
#include <poll.h>
#include <sys/prctl.h>
#include <sys/sysmacros.h>
#include <wayland-client.h>
#include "ext-foreign-toplevel-list-v1.h"
#include "ext-image-capture-source-v1.h"
#include "ext-image-copy-capture-v1.h"
#include "linux-dmabuf-v1.h"
#include "outside.h"

#define MAX_MODS 128
#define TRIES 20

typedef struct ext_foreign_toplevel_handle_v1 toplevel;
typedef struct ext_foreign_toplevel_list_v1 toplevels;
typedef struct ext_image_copy_capture_session_v1 session;
typedef struct ext_image_copy_capture_frame_v1 copy;

static struct wl_display *display;
static struct zwp_linux_dmabuf_v1 *dmabuf;
static toplevels *list;
static struct ext_foreign_toplevel_image_capture_source_manager_v1 *sources;
static struct ext_image_copy_capture_manager_v1 *captures;
static const char *wanted;
static toplevel *window;
static struct win counted;

static struct { uint32_t w, h, format; uint64_t mods[MAX_MODS]; unsigned n; dev_t card; } asked, given;
static int settled, over, state;
static uint64_t shown;
static struct gbm_device *card;
static struct gbm_bo *bo;
static struct wl_buffer *buffer;

static void named(void *d, toplevel *t, const char *id) { (void)d; if (!strcmp(id, wanted)) window = t; else ext_foreign_toplevel_handle_v1_destroy(t); }
static void closed(void *d, toplevel *t) { (void)d; if (t == window) over = 1; }
static void nothing(void *d, toplevel *t) { (void)d; (void)t; }
static void text(void *d, toplevel *t, const char *s) { (void)d; (void)t; (void)s; }
static const struct ext_foreign_toplevel_handle_v1_listener on_toplevel = { .closed = closed, .done = nothing, .title = text, .app_id = text, .identifier = named };
static void appeared(void *d, toplevels *l, toplevel *t) { (void)d; (void)l; ext_foreign_toplevel_handle_v1_add_listener(t, &on_toplevel, NULL); }
static void finished(void *d, toplevels *l) { (void)d; (void)l; }
static const struct ext_foreign_toplevel_list_v1_listener on_list = { .toplevel = appeared, .finished = finished };

static void offered(void *d, struct wl_registry *r, uint32_t name, const char *what, uint32_t version) {
    (void)d;
    if (!strcmp(what, zwp_linux_dmabuf_v1_interface.name) && version >= 3) dmabuf = wl_registry_bind(r, name, &zwp_linux_dmabuf_v1_interface, 3);
    if (!strcmp(what, ext_foreign_toplevel_image_capture_source_manager_v1_interface.name)) sources = wl_registry_bind(r, name, &ext_foreign_toplevel_image_capture_source_manager_v1_interface, 1);
    if (!strcmp(what, ext_image_copy_capture_manager_v1_interface.name)) captures = wl_registry_bind(r, name, &ext_image_copy_capture_manager_v1_interface, 1);
    if (!strcmp(what, ext_foreign_toplevel_list_v1_interface.name)) {
        list = wl_registry_bind(r, name, &ext_foreign_toplevel_list_v1_interface, 1);
        ext_foreign_toplevel_list_v1_add_listener(list, &on_list, NULL);
    }
}
static void withdrawn(void *d, struct wl_registry *r, uint32_t name) { (void)d; (void)r; (void)name; }
static const struct wl_registry_listener on_registry = { .global = offered, .global_remove = withdrawn };

static void renew(void) { if (settled) { settled = 0; asked.n = 0; asked.format = 0; } }
static void size(void *d, session *s, uint32_t w, uint32_t h) { (void)d; (void)s; renew(); asked.w = w; asked.h = h; }
static void shm(void *d, session *s, uint32_t f) { (void)d; (void)s; (void)f; renew(); }
static void device(void *d, session *s, struct wl_array *a) { (void)d; (void)s; renew(); if (a->size == sizeof asked.card) memcpy(&asked.card, a->data, sizeof asked.card); }
static void format(void *d, session *s, uint32_t f, struct wl_array *a) {
    (void)d; (void)s;
    renew();
    if (asked.format) return;
    asked.format = f;
    const uint64_t *m = a->data;
    for (size_t i = 0; i < a->size / sizeof *m && asked.n < MAX_MODS; i++) asked.mods[asked.n++] = m[i];
}
static void done(void *d, session *s) { (void)d; (void)s; settled = 1; }
static void stopped(void *d, session *s) { (void)d; (void)s; over = 1; }
static const struct ext_image_copy_capture_session_v1_listener on_session = { .buffer_size = size, .shm_format = shm, .dmabuf_device = device, .dmabuf_format = format, .done = done, .stopped = stopped };

static void turned(void *d, copy *f, uint32_t t) { (void)d; (void)f; (void)t; }
static void damaged(void *d, copy *f, int32_t x, int32_t y, int32_t w, int32_t h) { (void)d; (void)f; (void)x; (void)y; (void)w; (void)h; }
static void when(void *d, copy *f, uint32_t hi, uint32_t lo, uint32_t ns) { (void)d; (void)f; shown = (((uint64_t)hi << 32) | lo) * 1000000ull + ns / 1000; }
static void ready(void *d, copy *f) { (void)d; (void)f; state = 1; }
static void failed(void *d, copy *f, uint32_t why) { (void)d; (void)f; (void)why; state = 2; }
static const struct ext_image_copy_capture_frame_v1_listener on_copy = { .transform = turned, .damage = damaged, .presentation_time = when, .ready = ready, .failed = failed };

static int make_buffer(void) {
    if (buffer && asked.w == given.w && asked.h == given.h && asked.format == given.format && asked.card == given.card
        && asked.n == given.n && !memcmp(asked.mods, given.mods, asked.n * sizeof *asked.mods)) return 1;
    if (buffer) wl_buffer_destroy(buffer);
    if (bo) gbm_bo_destroy(bo);
    buffer = NULL;
    bo = NULL;
    if (!asked.format || !asked.n || !asked.w || !asked.h) return 0;
    if (!card || asked.card != given.card) {
        char path[64];
        snprintf(path, sizeof path, "/dev/dri/renderD%u", minor(asked.card) < 128 ? minor(asked.card) + 128 : minor(asked.card));
        int fd = open(path, O_RDWR | O_CLOEXEC);
        if (card) { int old = gbm_device_get_fd(card); gbm_device_destroy(card); close(old); card = NULL; }
        if (fd < 0) return 0;
        if (!(card = gbm_create_device(fd))) { close(fd); return 0; }
    }
    given = asked;
    bo = gbm_bo_create_with_modifiers2(card, asked.w, asked.h, asked.format, asked.mods, asked.n, GBM_BO_USE_RENDERING);
    if (!bo) return 0;
    struct zwp_linux_buffer_params_v1 *p = zwp_linux_dmabuf_v1_create_params(dmabuf);
    uint64_t mod = gbm_bo_get_modifier(bo);
    for (int i = 0; i < gbm_bo_get_plane_count(bo); i++) {
        int fd = gbm_bo_get_fd_for_plane(bo, i);
        if (fd < 0) { zwp_linux_buffer_params_v1_destroy(p); return 0; }
        zwp_linux_buffer_params_v1_add(p, fd, (uint32_t)i, gbm_bo_get_offset(bo, i), gbm_bo_get_stride_for_plane(bo, i), (uint32_t)(mod >> 32), (uint32_t)mod);
        close(fd);
    }
    buffer = zwp_linux_buffer_params_v1_create_immed(p, (int32_t)asked.w, (int32_t)asked.h, asked.format, 0);
    zwp_linux_buffer_params_v1_destroy(p);
    return 1;
}

int main(int argc, char **argv) {
    if (argc == 3 && !strcmp(argv[1], "explain")) return explain(atoi(argv[2]));
    if (argc != 4) { fputs("usage: sell-fps-wayland WINDOW PID FULLSCREEN(0|1)\n", stderr); return 64; }
    prctl(PR_SET_PDEATHSIG, SIGTERM);
    wanted = argv[1];
    counted.id = (unsigned)strtoul(argv[1], NULL, 10);
    counted.who = look(atoi(argv[2]));
    if (counted.who.kind == NOT || (counted.who.kind == APP && strcmp(argv[3], "1"))) return 3;
    display = wl_display_connect(NULL);
    if (!display) { fputs("no Wayland compositor\n", stderr); return 4; }
    wl_registry_add_listener(wl_display_get_registry(display), &on_registry, NULL);
    for (int i = 0; i < 3; i++) if (wl_display_roundtrip(display) < 0) return 4;
    if (!dmabuf || !list || !sources || !captures) { fputs("the compositor cannot capture one window\n", stderr); return 5; }
    if (!window) return 3;
    session *s = ext_image_copy_capture_manager_v1_create_session(captures, ext_foreign_toplevel_image_capture_source_manager_v1_create_source(sources, window), 0);
    ext_image_copy_capture_session_v1_add_listener(s, &on_session, NULL);
    for (int bad = 0; !over && bad < TRIES;) {
        while (!settled && !over) if (wl_display_dispatch(display) < 0) return 4;
        if (over) break;
        if (!make_buffer()) { fputs("no buffer on the graphics card\n", stderr); return 6; }
        copy *f = ext_image_copy_capture_session_v1_create_frame(s);
        ext_image_copy_capture_frame_v1_add_listener(f, &on_copy, NULL);
        ext_image_copy_capture_frame_v1_attach_buffer(f, buffer);
        ext_image_copy_capture_frame_v1_capture(f);
        state = 0;
        shown = 0;
        while (!state && !over) if (wl_display_dispatch(display) < 0) return 4;
        ext_image_copy_capture_frame_v1_destroy(f);
        if (state == 1) { bad = 0; frame(&counted, shown ? shown : now_ns() / 1000); }
        if (state == 2) { bad++; usleep(50000); if (wl_display_roundtrip(display) < 0) return 4; }
    }
    return over ? 0 : 7;
}
