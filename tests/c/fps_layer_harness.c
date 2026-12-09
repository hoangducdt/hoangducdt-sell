// Drives native/fps-layer/sell_fps.c's frame clock with made-up times (tests/fps-layer.test.js):
//   harness <scenario>   idle: 3 s of 60 FPS, 5 s without a frame, 1 s of 60 FPS again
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
    usleep(200000);   // let the reader take the last lines
    return 0;
}
