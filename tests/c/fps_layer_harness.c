#include <stdlib.h>
static int fail_alloc;
static void *test_realloc(void *p, size_t n) { return fail_alloc ? NULL : realloc(p, n); }
#define realloc test_realloc
#include "../../native/fps-layer/sell_fps.c"
#include <string.h>

static void *table;
static int destroyed;
static VKAPI_ATTR VkResult VKAPI_CALL fake_create_instance(const VkInstanceCreateInfo *ci, const VkAllocationCallbacks *a, VkInstance *out) { (void)ci; (void)a; *out = (VkInstance)&table; return VK_SUCCESS; }
static VKAPI_ATTR void VKAPI_CALL fake_destroy_instance(VkInstance i, const VkAllocationCallbacks *a) { (void)i; (void)a; destroyed++; }
static VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL fake_gipa(VkInstance i, const char *name) {
    (void)i;
    if (!strcmp(name, "vkCreateInstance")) return (PFN_vkVoidFunction)fake_create_instance;
    if (!strcmp(name, "vkDestroyInstance")) return (PFN_vkVoidFunction)fake_destroy_instance;
    return NULL;
}
static struct sc *seen(VkSwapchainKHR h) { for (int i = 0; i < MAX_SC; i++) if (scs[i].h == h) return &scs[i]; return NULL; }

int main(int argc, char **argv) {
    VkSwapchainKHR sc = (VkSwapchainKHR)(uintptr_t)0x1234;
    VkPresentInfoKHR info = { .sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR, .swapchainCount = 1, .pSwapchains = &sc };
    unsigned long long t = 10000000000ull, step = 16666667ull;
    if (argc > 1 && !strcmp(argv[1], "idle")) {
        for (int i = 0; i < 180; i++) { tick_at(&info, VK_SUCCESS, t); t += step; }
        t += 5000000000ull;
        for (int i = 0; i < 60; i++) { tick_at(&info, VK_SUCCESS, t); t += step; }
    }
    if (argc > 3 && !strcmp(argv[1], "wanted")) return (int[]){ 10, 11, 0 }[verdict(argv[2], argv[3], getenv)];
    if (argc > 1 && !strcmp(argv[1], "negotiate")) {
        VkNegotiateLayerInterface v = { .sType = LAYER_NEGOTIATE_INTERFACE_STRUCT, .loaderLayerInterfaceVersion = 2 };
        return vkNegotiateLoaderLayerInterfaceVersion(&v) == VK_SUCCESS && v.pfnGetInstanceProcAddr ? 0 : 10;
    }
    if (argc > 1 && !strcmp(argv[1], "tables")) {
        for (uintptr_t i = 1; i <= 100; i++) {
            struct inst *a = inst_slot(); if (!a) { puts("no instance slot"); return 1; } a->key = (void *)i;
            struct dev *b = dev_slot(); if (!b) { puts("no device slot"); return 1; } b->key = (void *)(i + 1000);
        }
        for (uintptr_t i = 1; i <= 100; i++)
            if (!inst_find((void *)i) || !dev_find((void *)(i + 1000))) { printf("lost %lu\n", (unsigned long)i); return 1; }
        return 0;
    }
    if (argc > 1 && !strcmp(argv[1], "gipa")) {
        if (vkGetInstanceProcAddr(VK_NULL_HANDLE, "vkQueuePresentKHR")) { puts("device function for NULL"); return 1; }
        if (vkGetInstanceProcAddr(VK_NULL_HANDLE, "vkDestroyDevice")) { puts("device function for NULL"); return 1; }
        if (!vkGetInstanceProcAddr(VK_NULL_HANDLE, "vkCreateInstance")) { puts("no vkCreateInstance"); return 1; }
        if (!vkGetInstanceProcAddr(VK_NULL_HANDLE, "vkGetInstanceProcAddr")) { puts("no vkGetInstanceProcAddr"); return 1; }
        return 0;
    }
    if (argc > 1 && !strcmp(argv[1], "results")) {
        VkSwapchainKHR two[2] = { (VkSwapchainKHR)(uintptr_t)0xa, (VkSwapchainKHR)(uintptr_t)0xb };
        VkResult each[2] = { VK_SUCCESS, VK_ERROR_OUT_OF_DATE_KHR };
        VkPresentInfoKHR p = { .sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR, .swapchainCount = 2, .pSwapchains = two, .pResults = each };
        tick_at(&p, VK_ERROR_OUT_OF_DATE_KHR, t);
        if (!seen(two[0]) || seen(two[0])->last != t) { puts("a good present on the second swapchain's call was not counted"); return 1; }
        if (seen(two[1])) { puts("a failed present was counted"); return 1; }
        each[1] = VK_SUBOPTIMAL_KHR;
        tick_at(&p, VK_SUBOPTIMAL_KHR, t + step);
        if (!seen(two[1]) || seen(two[1])->last != t + step) { puts("a suboptimal present was not counted"); return 1; }
        p.pResults = NULL;
        tick_at(&p, VK_ERROR_DEVICE_LOST, t + 2 * step);
        if (seen(two[0])->last != t + step) { puts("a lost device was counted"); return 1; }
        return 0;
    }
    if (argc > 1 && !strcmp(argv[1], "oom")) {
        VkLayerInstanceLink link = { .pfnNextGetInstanceProcAddr = fake_gipa };
        VkLayerInstanceCreateInfo li = { .sType = VK_STRUCTURE_TYPE_LOADER_INSTANCE_CREATE_INFO, .function = VK_LAYER_LINK_INFO, .u.pLayerInfo = &link };
        VkInstanceCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pNext = &li };
        VkInstance got = VK_NULL_HANDLE;
        fail_alloc = 1;
        VkResult r = sell_CreateInstance(&ci, NULL, &got);
        if (r != VK_ERROR_OUT_OF_HOST_MEMORY || destroyed != 1) { printf("no slot: result %d, destroyed %d\n", (int)r, destroyed); return 1; }
        return 0;
    }
    usleep(200000);
    return 0;
}
