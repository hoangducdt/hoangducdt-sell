#define _GNU_SOURCE
#include <poll.h>
#include <xcb/present.h>
#include <xcb/res.h>
#include <xcb/xcb.h>
#include "outside.h"

static xcb_connection_t *x;
static xcb_window_t root;
static uint8_t present_op;
static struct win *wins;
static size_t nwins, room;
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
    if (argc == 3 && !strcmp(argv[1], "explain")) return explain(atoi(argv[2]));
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
