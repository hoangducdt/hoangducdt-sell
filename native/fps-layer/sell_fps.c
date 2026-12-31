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
#include <strings.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <time.h>
#include <unistd.h>

#define SEND_EVERY_NS 100000000ull
#define WARMUP_NS 2000000000ull
#define PAUSE_NS 1000000000ull
#define RETRY_NS 2000000000ull
#define MAX_FT 4000
#define MAX_SC 8
#define SELL_EXPORT __attribute__((visibility("default")))

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static int sock = -1;
static unsigned long long last_try;
static char comm[64];

static void *key_of(const void *h) { return *(void **)h; }

static unsigned long long now_ns(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (unsigned long long)t.tv_sec * 1000000000ull + (unsigned long long)t.tv_nsec;
}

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
static int marked(void) {
    static const char *const marks[] = { "SteamGameId", "SteamAppId", "WINEPREFIX", "WINELOADER", "LUTRIS_GAME_UUID", "HEROIC_APP_NAME" };
    for (size_t i = 0; i < sizeof marks / sizeof *marks; i++) { const char *v = getenv(marks[i]); if (v && *v) return 1; }
    return 0;
}
static int installed(const char *file) {
    static const char *const roots[] = { "/usr/", "/opt/", "/app/", "/nix/", "/snap/", "/var/lib/", "/tmp/.mount_" };
    if (*file != '/') return 1;
    for (size_t i = 0; i < sizeof roots / sizeof *roots; i++) if (!strncmp(file, roots[i], strlen(roots[i]))) return 1;
    return 0;
}
static int wanted(const char *name, const char *file) {
    const char *off = getenv("SELL_FPS");
    if (off && !strcmp(off, "0")) return 0;
    if (listed("fps-layer.exclude", name)) return 0;
    return marked() || listed("fps-layer.games", name) == 1 || !installed(file);
}
static int measured(void) {
    char file[4096];
    ssize_t n = readlink("/proc/self/exe", file, sizeof file - 1);
    file[n > 0 ? n : 0] = 0;
    FILE *f = fopen("/proc/self/comm", "re");
    if (f) { if (fgets(comm, sizeof comm, f)) comm[strcspn(comm, "\n")] = 0; fclose(f); }
    for (char *c = comm; *c; c++) if (*c == '\r') *c = ' ';
    return wanted(comm, file);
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

struct sc { VkSwapchainKHR h; unsigned id; unsigned long long first, last, flushed; unsigned n; unsigned ft[MAX_FT]; };
static struct sc scs[MAX_SC];
static unsigned next_id = 1;

static struct sc *sc_get(VkSwapchainKHR h, unsigned long long now) {
    struct sc *old = &scs[0];
    for (int i = 0; i < MAX_SC; i++) {
        if (scs[i].h == h) return &scs[i];
        if (scs[i].last < old->last) old = &scs[i];
    }
    memset(old, 0, sizeof *old);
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

static int shown(VkResult r) { return r == VK_SUCCESS || r == VK_SUBOPTIMAL_KHR; }

static void tick_at(const VkPresentInfoKHR *info, VkResult all, unsigned long long now) {
    if (!info || !info->swapchainCount) return;
    pthread_mutex_lock(&lock);
    for (uint32_t i = 0; i < info->swapchainCount; i++) {
        if (!shown(info->pResults ? info->pResults[i] : all)) continue;
        struct sc *s = sc_get(info->pSwapchains[i], now);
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

static VKAPI_ATTR VkResult VKAPI_CALL sell_QueuePresentKHR(VkQueue q, const VkPresentInfoKHR *info) {
    pthread_mutex_lock(&lock);
    struct dev *d = dev_find(key_of(q));
    PFN_vkQueuePresentKHR next = d ? d->present : NULL;
    pthread_mutex_unlock(&lock);
    if (!next) return VK_ERROR_DEVICE_LOST;
    VkResult r = next(q, info);
    tick_at(info, r, now_ns());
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
    PFN_vkDestroyInstance destroy = (PFN_vkDestroyInstance)gipa(*out, "vkDestroyInstance");
    pthread_mutex_lock(&lock);
    struct inst *slot = inst_slot();
    if (slot) { slot->key = key_of(*out); slot->handle = *out; slot->gipa = gipa; slot->destroy = destroy; }
    pthread_mutex_unlock(&lock);
    if (!slot) {
        if (destroy) destroy(*out, a);
        *out = VK_NULL_HANDLE;
        return VK_ERROR_OUT_OF_HOST_MEMORY;
    }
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
    pthread_mutex_lock(&lock);
    struct inst *owner = inst_find(key_of(pd));
    VkInstance ih = owner ? owner->handle : VK_NULL_HANDLE;
    pthread_mutex_unlock(&lock);
    PFN_vkCreateDevice create = (PFN_vkCreateDevice)gipa(ih, "vkCreateDevice");
    if (!create) return VK_ERROR_INITIALIZATION_FAILED;
    VkResult r = create(pd, ci, a, out);
    if (r != VK_SUCCESS) return r;
    PFN_vkDestroyDevice destroy = (PFN_vkDestroyDevice)gdpa(*out, "vkDestroyDevice");
    pthread_mutex_lock(&lock);
    struct dev *slot = dev_slot();
    if (slot) {
        slot->key = key_of(*out); slot->gdpa = gdpa; slot->destroy = destroy;
        slot->present = (PFN_vkQueuePresentKHR)gdpa(*out, "vkQueuePresentKHR");
    }
    pthread_mutex_unlock(&lock);
    if (!slot) {
        if (destroy) destroy(*out, a);
        *out = VK_NULL_HANDLE;
        return VK_ERROR_OUT_OF_HOST_MEMORY;
    }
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
    if (!measured()) return VK_ERROR_INITIALIZATION_FAILED;
    if (v->loaderLayerInterfaceVersion > 2) v->loaderLayerInterfaceVersion = 2;
    v->pfnGetInstanceProcAddr = vkGetInstanceProcAddr;
    v->pfnGetDeviceProcAddr = vkGetDeviceProcAddr;
    v->pfnGetPhysicalDeviceProcAddr = NULL;
    return VK_SUCCESS;
}
