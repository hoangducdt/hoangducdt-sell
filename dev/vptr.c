// vptr: a virtual pointer for ONE Wayland compositor (the one in WAYLAND_DISPLAY).
//   vptr W H  cmd...   cmds: m X Y (absolute move)  c [l|r|m] (click)  d X Y (press, drag to, release)
//                            p / u (press / release left: hold, slow drags with m and w)
//                            s N (scroll N notches, + = down)  w MS (wait)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <time.h>
#include <wayland-client.h>
#include "wlr-virtual-pointer-unstable-v1.h"
static struct zwlr_virtual_pointer_manager_v1 *mgr;
static struct wl_seat *seat;
static void reg(void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
    if (!strcmp(i, zwlr_virtual_pointer_manager_v1_interface.name)) mgr = wl_registry_bind(r, n, &zwlr_virtual_pointer_manager_v1_interface, 1);
    else if (!strcmp(i, wl_seat_interface.name)) seat = wl_registry_bind(r, n, &wl_seat_interface, 1);
}
static void rem(void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener rl = { reg, rem };
static uint32_t now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000 + t.tv_nsec / 1000000; }
int main(int argc, char **argv) {
    if (argc < 3) { fprintf(stderr, "usage: vptr W H cmds...\n"); return 2; }
    struct wl_display *dpy = wl_display_connect(NULL);
    if (!dpy) { fprintf(stderr, "no display\n"); return 1; }
    struct wl_registry *r = wl_display_get_registry(dpy);
    wl_registry_add_listener(r, &rl, NULL);
    wl_display_roundtrip(dpy);
    if (!mgr) { fprintf(stderr, "no virtual pointer manager\n"); return 1; }
    struct zwlr_virtual_pointer_v1 *p = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(mgr, seat);
    uint32_t W = atoi(argv[1]), H = atoi(argv[2]);
    for (int i = 3; i < argc; i++) {
        const char *c = argv[i];
        if (!strcmp(c, "m") && i + 2 < argc) {
            zwlr_virtual_pointer_v1_motion_absolute(p, now(), atoi(argv[i+1]), atoi(argv[i+2]), W, H);
            zwlr_virtual_pointer_v1_frame(p); i += 2;
        } else if (!strcmp(c, "c")) {
            uint32_t b = 0x110;   // BTN_LEFT
            if (i + 1 < argc && (argv[i+1][0] == 'l' || argv[i+1][0] == 'r' || argv[i+1][0] == 'm') && argv[i+1][1] == 0) {
                b = argv[i+1][0] == 'r' ? 0x111 : argv[i+1][0] == 'm' ? 0x112 : 0x110; i++;
            }
            zwlr_virtual_pointer_v1_button(p, now(), b, 1); zwlr_virtual_pointer_v1_frame(p);
            wl_display_roundtrip(dpy); usleep(60000);
            zwlr_virtual_pointer_v1_button(p, now(), b, 0); zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "d") && i + 2 < argc) {
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, 1); zwlr_virtual_pointer_v1_frame(p);
            wl_display_roundtrip(dpy); usleep(80000);
            zwlr_virtual_pointer_v1_motion_absolute(p, now(), atoi(argv[i+1]), atoi(argv[i+2]), W, H);
            zwlr_virtual_pointer_v1_frame(p); wl_display_roundtrip(dpy); usleep(80000);
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, 0); zwlr_virtual_pointer_v1_frame(p); i += 2;
        } else if (!strcmp(c, "p") || !strcmp(c, "u")) {
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, c[0] == 'p'); zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "s") && i + 1 < argc) {
            int n = atoi(argv[++i]);
            zwlr_virtual_pointer_v1_axis_source(p, 0);
            zwlr_virtual_pointer_v1_axis_discrete(p, now(), 0, wl_fixed_from_int(15 * n), n);
            zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "w") && i + 1 < argc) {
            wl_display_roundtrip(dpy); usleep(atoi(argv[++i]) * 1000);
        } else { fprintf(stderr, "bad cmd %s\n", c); return 2; }
        wl_display_roundtrip(dpy);
    }
    zwlr_virtual_pointer_v1_destroy(p);
    wl_display_roundtrip(dpy);
    return 0;
}
