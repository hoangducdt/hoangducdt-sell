// Drives native/fps-layer/sell_fps.c's frame clock with made-up times (tests/fps-layer.test.js):
//   harness <scenario>   idle: 3 s of 60 FPS, 5 s without a frame, 1 s of 60 FPS again
//                        tables: 100 instances / devices are all kept (5.73 M1: a fixed 16 lost the rest)
//                        gipa: vkGetInstanceProcAddr(NULL, …) gives global functions only (5.73 M3)
// Sends to $HOME/.local/state/hoangducdt/fps.sock like the layer in a game.
#include "../../native/fps-layer/sell_fps.c"
#include <string.h>

int main(int argc, char **argv) {
    VkSwapchainKHR sc = (VkSwapchainKHR)(uintptr_t)0x1234;
    VkPresentInfoKHR info = { .sType = VK_STRUCTURE_TYPE_PRESENT_INFO_KHR, .swapchainCount = 1, .pSwapchains = &sc };
    unsigned long long t = 10000000000ull, step = 16666667ull;
    if (argc > 1 && !strcmp(argv[1], "idle")) {
        for (int i = 0; i < 180; i++) { tick_at(&info, t); t += step; }
        t += 5000000000ull;
        for (int i = 0; i < 60; i++) { tick_at(&info, t); t += step; }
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
    usleep(200000);   // let the reader take the last lines
    return 0;
}
