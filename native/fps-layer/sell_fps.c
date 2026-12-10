// VK_LAYER_SELL_fps_x86_64 / _x86 — the Game HUD's frame clock (docs/5.72-game-hud.md).
//
// A Vulkan implicit layer that draws nothing: it times each vkQueuePresentKHR and, every ~100 ms,
// sends the frametimes to sell over a unix socket (~/.local/state/hoangducdt/fps.sock), one line per swapchain:
//   "v1 <pid> <ppid> <swapchain> <ft_us,ft_us,…> <comm>\n"      (lib/gamehud.js parseLine)
// Loaded only when the game has SELL_FPS=1 (manifest enable_environment). It never blocks the game:
// the socket is non-blocking, a full or missing reader drops the numbers, a reconnect is tried at
// most every 2 s, and a process named in ~/.config/hoangducdt/fps-layer.exclude is left alone.
// Built by scripts/fps-layer-build.sh.
#define _GNU_SOURCE
#include <vulkan/vulkan.h>
#include <vulkan/vk_layer.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>

#define SEND_EVERY_NS 100000000ull   // 100 ms
#define WARMUP_NS 2000000000ull      // send only once presents have run 2 s without a pause (apps that draw now and then stay silent)
#define PAUSE_NS 1000000000ull       // no present for 1 s = a pause (a shorter hitch in a game still counts, as in MangoHud)
#define RETRY_NS 2000000000ull       // reconnect at most every 2 s
#define MAX_FT 4000                  // per line (lib/gamehud.js MAX_FT 4096)
#define MAX_SC 8
#define SELL_EXPORT __attribute__((visibility("default")))   // newer vk_layer.h no longer defines VK_LAYER_EXPORT

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static int excluded = -1;            // -1: not read yet
static int sock = -1;
static unsigned long long last_try;
static char comm[64];

static void *key_of(const void *h) { return *(void **)h; }   // the loader's dispatch pointer: same for a device and its queues

static unsigned long long now_ns(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (unsigned long long)t.tv_sec * 1000000000ull + (unsigned long long)t.tv_nsec;
}

// ── instances and devices we were created for ───────────────────────────────────────────────
// (growing tables: a game making many instances / devices must find every one of them again — an
// object not kept here would answer its calls with NULL)
struct inst { void *key; VkInstance handle; PFN_vkGetInstanceProcAddr gipa; PFN_vkDestroyInstance destroy; };
struct dev { void *key; PFN_vkGetDeviceProcAddr gdpa; PFN_vkDestroyDevice destroy; PFN_vkQueuePresentKHR present; };
static struct inst *insts;
static struct dev *devs;
static size_t ninst, ndev;

static struct inst *inst_find(void *key) {
    for (size_t i = 0; i < ninst; i++) if (insts[i].key == key) return &insts[i];
    return NULL;
}
static struct dev *dev_find(void *key) {
    for (size_t i = 0; i < ndev; i++) if (devs[i].key == key) return &devs[i];
    return NULL;
}
// a free entry (one let go, else a new one); NULL only when memory runs out
static struct inst *inst_slot(void) {
    struct inst *s = inst_find(NULL);
    if (s) return s;
    struct inst *n = realloc(insts, (ninst + 8) * sizeof *n);
    if (!n) return NULL;
    memset(n + ninst, 0, 8 * sizeof *n);
    insts = n; ninst += 8;
    return &insts[ninst - 8];
}
static struct dev *dev_slot(void) {
    struct dev *s = dev_find(NULL);
    if (s) return s;
    struct dev *n = realloc(devs, (ndev + 8) * sizeof *n);
    if (!n) return NULL;
    memset(n + ndev, 0, 8 * sizeof *n);
    devs = n; ndev += 8;
    return &devs[ndev - 8];
}

// ── which process we are; is it on the exclude list ──────────────────────────────────────────
static void read_identity(void) {
    FILE *f = fopen("/proc/self/comm", "r");
    if (f) { if (fgets(comm, sizeof comm, f)) comm[strcspn(comm, "\n")] = 0; fclose(f); }
    for (char *c = comm; *c; c++) if (*c == '\n' || *c == '\r') *c = ' ';
    excluded = 0;
    char path[4096];
    const char *x = getenv("XDG_CONFIG_HOME"), *h = getenv("HOME");
    if (x && *x) snprintf(path, sizeof path, "%s/hoangducdt/fps-layer.exclude", x);
    else if (h && *h) snprintf(path, sizeof path, "%s/.config/hoangducdt/fps-layer.exclude", h);
    else return;
    f = fopen(path, "r");
    if (!f) return;
    char line[256];
    while (fgets(line, sizeof line, f)) {
        line[strcspn(line, "\r\n")] = 0;
        char *s = line; while (isspace((unsigned char)*s)) s++;
        size_t n = strlen(s); while (n && isspace((unsigned char)s[n - 1])) s[--n] = 0;
        if (n && strcasecmp(s, comm) == 0) { excluded = 1; break; }
    }
    fclose(f);
}

// ── the socket to sell ───────────────────────────────────────────────────────────────────────
static void sock_open(unsigned long long now) {
    if (sock >= 0 || now - last_try < RETRY_NS) return;
    last_try = now;
    // under $HOME, not $XDG_RUNTIME_DIR: Steam's container (pressure-vessel) shows the game only a
    // few chosen sockets of /run/user/<uid>, but the whole home folder (5.72.2, checked with a Proton game)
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
    if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) return;   // reader busy: drop this batch
    close(sock);                                                        // gone, or half a line went out
    sock = -1;
}

// ── frame timing, per swapchain ──────────────────────────────────────────────────────────────
struct sc { VkSwapchainKHR h; unsigned id; unsigned long long first, last, flushed; unsigned n; unsigned ft[MAX_FT]; };
static struct sc scs[MAX_SC];
static unsigned next_id = 1;

static struct sc *sc_get(VkSwapchainKHR h, unsigned long long now) {
    struct sc *old = &scs[0];
    for (int i = 0; i < MAX_SC; i++) {
        if (scs[i].h == h) return &scs[i];
        if (scs[i].last < old->last) old = &scs[i];
    }
    memset(old, 0, sizeof *old);           // a new swapchain takes the slot used longest ago
    old->h = h; old->id = next_id++; old->first = old->flushed = now;
    return old;
}

static void flush(struct sc *s, unsigned long long now) {
    s->flushed = now;
    if (!s->n) return;
    sock_open(now);
    if (sock >= 0) {
        static char buf[MAX_FT * 11 + 256];
        size_t len = (size_t)snprintf(buf, 128, "v1 %d %d %u ", (int)getpid(), (int)getppid(), s->id);
        for (unsigned i = 0; i < s->n; i++) len += (size_t)snprintf(buf + len, 12, i ? ",%u" : "%u", s->ft[i]);
        len += (size_t)snprintf(buf + len, sizeof buf - len, " %s\n", comm);
        if (len < sizeof buf) send_line(buf, len);
    }
    s->n = 0;
}

// one present at `now` (ns) — tests/c/fps_layer_harness.c drives it with made-up times
static void tick_at(const VkPresentInfoKHR *info, unsigned long long now) {
    if (!info || !info->swapchainCount) return;
    pthread_mutex_lock(&lock);
    if (excluded < 0) read_identity();
    if (!excluded) {
        struct sc *s = sc_get(info->pSwapchains[0], now);
        // a pause (an app drawing only when something changes, a game's loading stall): the 2 s of
        // continuous presenting start again, and the gap is not a frame
        if (s->last && now - s->last > PAUSE_NS) { s->first = s->flushed = now; s->n = 0; s->last = 0; }
        if (s->last) {
            unsigned long long d = (now - s->last) / 1000ull;
            if (s->n < MAX_FT && d > 0 && d < 100000000ull) s->ft[s->n++] = (unsigned)d;
        }
        s->last = now;
        if (now - s->first < WARMUP_NS) s->n = 0;
        else if (now - s->flushed >= SEND_EVERY_NS) flush(s, now);
    }
    pthread_mutex_unlock(&lock);
}

// ── the hooks ────────────────────────────────────────────────────────────────────────────────
static VKAPI_ATTR VkResult VKAPI_CALL sell_QueuePresentKHR(VkQueue q, const VkPresentInfoKHR *info) {
    pthread_mutex_lock(&lock);
    struct dev *d = dev_find(key_of(q));
    PFN_vkQueuePresentKHR next = d ? d->present : NULL;
    pthread_mutex_unlock(&lock);
    if (!next) return VK_ERROR_DEVICE_LOST;
    VkResult r = next(q, info);
    tick_at(info, now_ns());
    return r;
}

static VKAPI_ATTR VkResult VKAPI_CALL sell_CreateInstance(const VkInstanceCreateInfo *ci, const VkAllocationCallbacks *a, VkInstance *out) {
    VkLayerInstanceCreateInfo *li = (VkLayerInstanceCreateInfo *)ci->pNext;
    while (li && !(li->sType == VK_STRUCTURE_TYPE_LOADER_INSTANCE_CREATE_INFO && li->function == VK_LAYER_LINK_INFO))
        li = (VkLayerInstanceCreateInfo *)li->pNext;
    if (!li) return VK_ERROR_INITIALIZATION_FAILED;
    PFN_vkGetInstanceProcAddr gipa = li->u.pLayerInfo->pfnNextGetInstanceProcAddr;
    li->u.pLayerInfo = li->u.pLayerInfo->pNext;
    PFN_vkCreateInstance create = (PFN_vkCreateInstance)gipa(VK_NULL_HANDLE, "vkCreateInstance");
    if (!create) return VK_ERROR_INITIALIZATION_FAILED;
    VkResult r = create(ci, a, out);
    if (r != VK_SUCCESS) return r;
    pthread_mutex_lock(&lock);
    struct inst *slot = inst_slot();
    if (slot) { slot->key = key_of(*out); slot->handle = *out; slot->gipa = gipa; slot->destroy = (PFN_vkDestroyInstance)gipa(*out, "vkDestroyInstance"); }
    pthread_mutex_unlock(&lock);
    return VK_SUCCESS;
}

static VKAPI_ATTR void VKAPI_CALL sell_DestroyInstance(VkInstance i, const VkAllocationCallbacks *a) {
    pthread_mutex_lock(&lock);
    struct inst *s = inst_find(key_of(i));
    PFN_vkDestroyInstance next = s ? s->destroy : NULL;
    if (s) memset(s, 0, sizeof *s);
    pthread_mutex_unlock(&lock);
    if (next) next(i, a);
}

static VKAPI_ATTR VkResult VKAPI_CALL sell_CreateDevice(VkPhysicalDevice pd, const VkDeviceCreateInfo *ci, const VkAllocationCallbacks *a, VkDevice *out) {
    VkLayerDeviceCreateInfo *li = (VkLayerDeviceCreateInfo *)ci->pNext;
    while (li && !(li->sType == VK_STRUCTURE_TYPE_LOADER_DEVICE_CREATE_INFO && li->function == VK_LAYER_LINK_INFO))
        li = (VkLayerDeviceCreateInfo *)li->pNext;
    if (!li) return VK_ERROR_INITIALIZATION_FAILED;
    PFN_vkGetInstanceProcAddr gipa = li->u.pLayerInfo->pfnNextGetInstanceProcAddr;
    PFN_vkGetDeviceProcAddr gdpa = li->u.pLayerInfo->pfnNextGetDeviceProcAddr;
    li->u.pLayerInfo = li->u.pLayerInfo->pNext;
    // asked of the next layer with the instance the physical device belongs to (same dispatch key):
    // a layer below may answer NULL for a NULL instance
    pthread_mutex_lock(&lock);
    struct inst *owner = inst_find(key_of(pd));
    VkInstance ih = owner ? owner->handle : VK_NULL_HANDLE;
    pthread_mutex_unlock(&lock);
    PFN_vkCreateDevice create = (PFN_vkCreateDevice)gipa(ih, "vkCreateDevice");
    if (!create) return VK_ERROR_INITIALIZATION_FAILED;
    VkResult r = create(pd, ci, a, out);
    if (r != VK_SUCCESS) return r;
    pthread_mutex_lock(&lock);
    struct dev *slot = dev_slot();
    if (slot) {
        slot->key = key_of(*out); slot->gdpa = gdpa;
        slot->destroy = (PFN_vkDestroyDevice)gdpa(*out, "vkDestroyDevice");
        slot->present = (PFN_vkQueuePresentKHR)gdpa(*out, "vkQueuePresentKHR");
    }
    pthread_mutex_unlock(&lock);
    return VK_SUCCESS;
}

static VKAPI_ATTR void VKAPI_CALL sell_DestroyDevice(VkDevice d, const VkAllocationCallbacks *a) {
    pthread_mutex_lock(&lock);
    struct dev *s = dev_find(key_of(d));
    PFN_vkDestroyDevice next = s ? s->destroy : NULL;
    if (s) memset(s, 0, sizeof *s);
    pthread_mutex_unlock(&lock);
    if (next) next(d, a);
}

SELL_EXPORT VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vkGetDeviceProcAddr(VkDevice d, const char *name);

static PFN_vkVoidFunction own(const char *name, int instance_level) {
    if (!strcmp(name, "vkGetDeviceProcAddr")) return (PFN_vkVoidFunction)vkGetDeviceProcAddr;
    if (!strcmp(name, "vkQueuePresentKHR")) return (PFN_vkVoidFunction)sell_QueuePresentKHR;
    if (!strcmp(name, "vkDestroyDevice")) return (PFN_vkVoidFunction)sell_DestroyDevice;
    if (!instance_level) return NULL;
    if (!strcmp(name, "vkCreateInstance")) return (PFN_vkVoidFunction)sell_CreateInstance;
    if (!strcmp(name, "vkDestroyInstance")) return (PFN_vkVoidFunction)sell_DestroyInstance;
    if (!strcmp(name, "vkCreateDevice")) return (PFN_vkVoidFunction)sell_CreateDevice;
    return NULL;
}

SELL_EXPORT VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vkGetInstanceProcAddr(VkInstance i, const char *name) {
    if (!strcmp(name, "vkGetInstanceProcAddr")) return (PFN_vkVoidFunction)vkGetInstanceProcAddr;
    // no instance: only the global commands (the spec: anything else is undefined)
    if (!i) return !strcmp(name, "vkCreateInstance") ? (PFN_vkVoidFunction)sell_CreateInstance : NULL;
    PFN_vkVoidFunction f = own(name, 1);
    if (f) return f;
    pthread_mutex_lock(&lock);
    struct inst *s = inst_find(key_of(i));
    PFN_vkGetInstanceProcAddr next = s ? s->gipa : NULL;
    pthread_mutex_unlock(&lock);
    return next ? next(i, name) : NULL;
}

SELL_EXPORT VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vkGetDeviceProcAddr(VkDevice d, const char *name) {
    PFN_vkVoidFunction f = own(name, 0);
    if (f) return f;
    pthread_mutex_lock(&lock);
    struct dev *s = dev_find(key_of(d));
    PFN_vkGetDeviceProcAddr next = s ? s->gdpa : NULL;
    pthread_mutex_unlock(&lock);
    return next ? next(d, name) : NULL;
}

SELL_EXPORT VKAPI_ATTR VkResult VKAPI_CALL vkNegotiateLoaderLayerInterfaceVersion(VkNegotiateLayerInterface *v) {
    if (!v || v->sType != LAYER_NEGOTIATE_INTERFACE_STRUCT) return VK_ERROR_INITIALIZATION_FAILED;
    if (v->loaderLayerInterfaceVersion > 2) v->loaderLayerInterfaceVersion = 2;
    v->pfnGetInstanceProcAddr = vkGetInstanceProcAddr;
    v->pfnGetDeviceProcAddr = vkGetDeviceProcAddr;
    v->pfnGetPhysicalDeviceProcAddr = NULL;
    return VK_SUCCESS;
}
