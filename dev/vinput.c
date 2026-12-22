#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <unistd.h>
#include <time.h>
#include <sys/mman.h>
#include <wayland-client.h>
#include <xkbcommon/xkbcommon.h>
#include "wlr-virtual-pointer-unstable-v1.h"
#include "virtual-keyboard-unstable-v1.h"

static const char USAGE[] =
    "vinput: a virtual pointer + keyboard for ONE Wayland compositor (the one in WAYLAND_DISPLAY), for\n"
    "driving a UI in tests (niri, sway, Hyprland… anything with wlr-virtual-pointer / virtual-keyboard).\n"
    "Build: dev/vinput-build.sh [out dir]   (needs gcc, wayland-scanner, libwayland-client, libxkbcommon)\n"
    "\n"
    "  vinput W H  cmd...      W H = the size of the compositor's whole layout in logical pixels (all\n"
    "                          outputs: e.g. 2560+1920 wide side by side → 4480 1080); X Y are in that space\n"
    "  pointer:  m X Y   absolute move          c [l|r|m]  click (left by default)\n"
    "            d X Y   press, drag to, release            p / u  press / release left (hold, slow drags)\n"
    "            s N     scroll N notches (+ = down)\n"
    "  keyboard: k COMBO  press and release a key: an xkb keysym name with modifiers, e.g. Return,\n"
    "                     Escape, ctrl+a, ctrl+shift+t, super+Tab, alt+F4 (US layout)\n"
    "            h COMBO MS  the same, held for MS milliseconds\n"
    "            t TEXT   type text (ASCII on the US layout; other characters are skipped with a warning)\n"
    "  other:    w MS     wait MS milliseconds\n"
    "Not for niri binds: niri hands virtual-keyboard keys straight to the focused window (Mod+D… never fire);\n"
    "test a bind by calling the IPC it points to.\n"
    "Example: vinput 4480 1080 m 1200 600 c w 300 t \"hello\" k Return\n"
    "Careful: it acts on the real session in WAYLAND_DISPLAY — point it at a nested compositor for tests\n"
    "that must not touch the user's desktop.\n";

static struct zwlr_virtual_pointer_manager_v1 *pmgr;
static struct zwp_virtual_keyboard_manager_v1 *kmgr;
static struct wl_seat *seat;
static struct wl_display *dpy;
static void reg(void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
    if (!strcmp(i, zwlr_virtual_pointer_manager_v1_interface.name)) pmgr = wl_registry_bind(r, n, &zwlr_virtual_pointer_manager_v1_interface, 1);
    else if (!strcmp(i, zwp_virtual_keyboard_manager_v1_interface.name)) kmgr = wl_registry_bind(r, n, &zwp_virtual_keyboard_manager_v1_interface, 1);
    else if (!strcmp(i, wl_seat_interface.name)) seat = wl_registry_bind(r, n, &wl_seat_interface, 1);
}
static void rem(void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener rl = { reg, rem };
static uint32_t now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000 + t.tv_nsec / 1000000; }
static void sync_wait(int ms) { wl_display_roundtrip(dpy); usleep(ms * 1000); }

static struct zwp_virtual_keyboard_v1 *kb;
static struct xkb_keymap *keymap;
static uint32_t m_shift, m_ctrl, m_alt, m_super;
static int kb_init(void) {
    if (kb) return 1;
    if (!kmgr) { fprintf(stderr, "no virtual keyboard manager\n"); return 0; }
    struct xkb_context *ctx = xkb_context_new(XKB_CONTEXT_NO_FLAGS);
    struct xkb_rule_names names = { .layout = "us" };
    keymap = ctx ? xkb_keymap_new_from_names(ctx, &names, XKB_KEYMAP_COMPILE_NO_FLAGS) : NULL;
    if (!keymap) { fprintf(stderr, "no xkb keymap\n"); return 0; }
    char *s = xkb_keymap_get_as_string(keymap, XKB_KEYMAP_FORMAT_TEXT_V1);
    size_t len = strlen(s) + 1;
    int fd = memfd_create("vinput-keymap", MFD_CLOEXEC);
    if (fd < 0 || write(fd, s, len) != (ssize_t)len) { fprintf(stderr, "keymap fd failed\n"); return 0; }
    free(s);
    kb = zwp_virtual_keyboard_manager_v1_create_virtual_keyboard(kmgr, seat);
    zwp_virtual_keyboard_v1_keymap(kb, WL_KEYBOARD_KEYMAP_FORMAT_XKB_V1, fd, len);
    close(fd);
    m_shift = 1u << xkb_keymap_mod_get_index(keymap, XKB_MOD_NAME_SHIFT);
    m_ctrl = 1u << xkb_keymap_mod_get_index(keymap, XKB_MOD_NAME_CTRL);
    m_alt = 1u << xkb_keymap_mod_get_index(keymap, XKB_MOD_NAME_ALT);
    m_super = 1u << xkb_keymap_mod_get_index(keymap, XKB_MOD_NAME_LOGO);
    sync_wait(50);
    return 1;
}
static int find_key(xkb_keysym_t sym, uint32_t *code, int *shift) {
    for (xkb_keycode_t k = xkb_keymap_min_keycode(keymap); k <= xkb_keymap_max_keycode(keymap); k++)
        for (int lvl = 0; lvl < 2; lvl++) {
            const xkb_keysym_t *syms;
            int n = xkb_keymap_key_get_syms_by_level(keymap, k, 0, lvl, &syms);
            for (int j = 0; j < n; j++)
                if (syms[j] == sym) { *code = k - 8; *shift = lvl; return 1; }
        }
    return 0;
}
static int hold_ms;
static void key_tap(uint32_t code, uint32_t mods) {
    zwp_virtual_keyboard_v1_modifiers(kb, mods, 0, 0, 0);
    zwp_virtual_keyboard_v1_key(kb, now(), code, WL_KEYBOARD_KEY_STATE_PRESSED);
    sync_wait(20);
    if (hold_ms) sync_wait(hold_ms);
    zwp_virtual_keyboard_v1_key(kb, now(), code, WL_KEYBOARD_KEY_STATE_RELEASED);
    zwp_virtual_keyboard_v1_modifiers(kb, 0, 0, 0, 0);
    sync_wait(20);
}
static int key_combo(const char *combo) {
    char buf[128]; snprintf(buf, sizeof buf, "%s", combo);
    uint32_t mods = 0; char *last = buf, *plus;
    while ((plus = strchr(last, '+')) && plus[1]) {
        *plus = 0;
        if (!strcasecmp(last, "ctrl") || !strcasecmp(last, "control")) mods |= m_ctrl;
        else if (!strcasecmp(last, "shift")) mods |= m_shift;
        else if (!strcasecmp(last, "alt")) mods |= m_alt;
        else if (!strcasecmp(last, "super") || !strcasecmp(last, "logo") || !strcasecmp(last, "win")) mods |= m_super;
        else { fprintf(stderr, "unknown modifier %s\n", last); return 0; }
        last = plus + 1;
    }
    xkb_keysym_t sym = xkb_keysym_from_name(last, XKB_KEYSYM_NO_FLAGS);
    if (sym == XKB_KEY_NoSymbol) sym = xkb_keysym_from_name(last, XKB_KEYSYM_CASE_INSENSITIVE);
    uint32_t code; int shift;
    if (sym == XKB_KEY_NoSymbol || !find_key(sym, &code, &shift)) { fprintf(stderr, "unknown key %s\n", last); return 0; }
    key_tap(code, mods | (shift ? m_shift : 0));
    return 1;
}
static void type_text(const char *t) {
    for (const unsigned char *p = (const unsigned char *)t; *p; ) {
        uint32_t cp = *p; int n = 1;
        if (cp >= 0xF0) { cp &= 0x07; n = 4; } else if (cp >= 0xE0) { cp &= 0x0F; n = 3; } else if (cp >= 0xC0) { cp &= 0x1F; n = 2; }
        for (int i = 1; i < n && p[i]; i++) cp = (cp << 6) | (p[i] & 0x3F);
        p += n;
        uint32_t code; int shift;
        xkb_keysym_t sym = cp == '\n' ? XKB_KEY_Return : cp == '\t' ? XKB_KEY_Tab : xkb_utf32_to_keysym(cp);
        if (!find_key(sym, &code, &shift)) { fprintf(stderr, "skipped U+%04X (not on the US layout)\n", cp); continue; }
        key_tap(code, shift ? m_shift : 0);
    }
}

int main(int argc, char **argv) {
    if (argc < 3) { fputs(USAGE, stderr); return 2; }
    dpy = wl_display_connect(NULL);
    if (!dpy) { fprintf(stderr, "no display\n"); return 1; }
    struct wl_registry *r = wl_display_get_registry(dpy);
    wl_registry_add_listener(r, &rl, NULL);
    wl_display_roundtrip(dpy);
    if (!pmgr) { fprintf(stderr, "no virtual pointer manager\n"); return 1; }
    struct zwlr_virtual_pointer_v1 *p = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(pmgr, seat);
    uint32_t W = atoi(argv[1]), H = atoi(argv[2]);
    for (int i = 3; i < argc; i++) {
        const char *c = argv[i];
        if (!strcmp(c, "m") && i + 2 < argc) {
            zwlr_virtual_pointer_v1_motion_absolute(p, now(), atoi(argv[i+1]), atoi(argv[i+2]), W, H);
            zwlr_virtual_pointer_v1_frame(p); i += 2;
        } else if (!strcmp(c, "c")) {
            uint32_t b = 0x110;
            if (i + 1 < argc && (argv[i+1][0] == 'l' || argv[i+1][0] == 'r' || argv[i+1][0] == 'm') && argv[i+1][1] == 0) {
                b = argv[i+1][0] == 'r' ? 0x111 : argv[i+1][0] == 'm' ? 0x112 : 0x110; i++;
            }
            zwlr_virtual_pointer_v1_button(p, now(), b, 1); zwlr_virtual_pointer_v1_frame(p);
            sync_wait(60);
            zwlr_virtual_pointer_v1_button(p, now(), b, 0); zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "d") && i + 2 < argc) {
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, 1); zwlr_virtual_pointer_v1_frame(p);
            sync_wait(80);
            zwlr_virtual_pointer_v1_motion_absolute(p, now(), atoi(argv[i+1]), atoi(argv[i+2]), W, H);
            zwlr_virtual_pointer_v1_frame(p); sync_wait(80);
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, 0); zwlr_virtual_pointer_v1_frame(p); i += 2;
        } else if (!strcmp(c, "p") || !strcmp(c, "u")) {
            zwlr_virtual_pointer_v1_button(p, now(), 0x110, c[0] == 'p'); zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "s") && i + 1 < argc) {
            int n = atoi(argv[++i]);
            zwlr_virtual_pointer_v1_axis_source(p, 0);
            zwlr_virtual_pointer_v1_axis_discrete(p, now(), 0, wl_fixed_from_int(15 * n), n);
            zwlr_virtual_pointer_v1_frame(p);
        } else if (!strcmp(c, "k") && i + 1 < argc) {
            if (!kb_init() || !key_combo(argv[++i])) return 1;
        } else if (!strcmp(c, "h") && i + 2 < argc) {
            hold_ms = atoi(argv[i + 2]);
            if (!kb_init() || !key_combo(argv[i + 1])) return 1;
            hold_ms = 0; i += 2;
        } else if (!strcmp(c, "t") && i + 1 < argc) {
            if (!kb_init()) return 1;
            type_text(argv[++i]);
        } else if (!strcmp(c, "w") && i + 1 < argc) {
            sync_wait(atoi(argv[++i]));
        } else { fprintf(stderr, "bad cmd %s\n", c); return 2; }
        wl_display_roundtrip(dpy);
    }
    zwlr_virtual_pointer_v1_destroy(p);
    if (kb) zwp_virtual_keyboard_v1_destroy(kb);
    wl_display_roundtrip(dpy);
    return 0;
}
