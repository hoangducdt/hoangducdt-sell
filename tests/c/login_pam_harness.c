#define main helper_main
#define SESSIONS "sessions"
#define OWN_SESSIONS "own"
#define KEEP "keep"
#define MODE "mode"
#define CARDS "cards"
#define MODPROBE "./modprobe"
#define GRAPHICS_SECONDS 1
#define LASTING 1
#include "../../login/pam/sell-login-pam.c"
#undef main

static struct pam_response *answers;

static int ask(int style, const char *text) {
    struct pam_message m = { style, text };
    const struct pam_message *list[1] = { &m };
    return converse(1, list, &answers, NULL);
}

int main(int argc, char **argv) {
    if (argc < 2) return 64;
    if (!strcmp(argv[1], "lasts")) {
        int status;
        pid_t child = fork();
        if (!child) { usleep((unsigned)atoi(argv[2]) * 1000); _exit(0); }
        puts(lasts(child, &status) ? "lasted" : "ended");
        return 0;
    }
    if (!strcmp(argv[1], "session")) {
        struct session s;
        if (!find_session(argv[2], &s)) { puts("refused"); return 0; }
        printf("%s|%s\n", s.command, s.desktops);
    } else if (!strcmp(argv[1], "setting")) {
        char v[LINE];
        puts(read_setting(argv[2], argv[3], v) ? v : "missing");
    } else if (!strcmp(argv[1], "name")) {
        puts(good_name(argv[2]) ? "good" : "bad");
    } else if (!strcmp(argv[1], "vt")) {
        printf("%d\n", free_vt((unsigned)strtoul(argv[2], NULL, 0)));
    } else if (!strcmp(argv[1], "once")) {
        int first = once(argv[2]);
        printf("%d%d\n", first, once(argv[2]));
    } else if (!strcmp(argv[1], "stamp")) {
        printf("%d%d\n", stamp(argv[2], argv[3]), stamp(argv[2], argv[3]));
    } else if (!strcmp(argv[1], "trouble")) {
        printf("%d\n", trouble());
    } else if (!strcmp(argv[1], "graphics")) {
        printf("%d\n", prepare_graphics());
    } else if (!strcmp(argv[1], "good")) {
        mark_good();
    } else if (!strcmp(argv[1], "cores")) {
        struct rlimit before, hidden, after;
        getrlimit(RLIMIT_CORE, &before);
        hide_memory();
        getrlimit(RLIMIT_CORE, &hidden);
        allow_cores();
        getrlimit(RLIMIT_CORE, &after);
        printf("%d %d %d\n", prctl(PR_GET_DUMPABLE), (int)hidden.rlim_cur, after.rlim_cur == before.rlim_cur);
    } else if (!strcmp(argv[1], "silent")) {
        struct termios how;
        int far = posix_openpt(O_RDWR | O_NOCTTY), near = far < 0 || grantpt(far) || unlockpt(far) ? -1 : open(ptsname(far), O_RDWR | O_NOCTTY);
        int ok = silent(near) && !tcgetattr(near, &how);
        printf("%d %d\n", ok, ok && (how.c_lflag & ECHO));
    } else if (!strcmp(argv[1], "plain")) {
        plain(argv[2]);
        printf("%s|\n", argv[2]);
    } else if (!strcmp(argv[1], "talk")) {
        peer = 0;
        int r = ask(PAM_PROMPT_ECHO_OFF, "Password:\nfailed fake");
        fprintf(stderr, "%d %s\n", r, r == PAM_SUCCESS ? answers[0].resp : "-");
        if (r == PAM_SUCCESS) { forget(answers, 1); ask(PAM_ERROR_MSG, "no\033[2J"); fprintf(stderr, "%d\n", still_there()); forget(answers, 1); }
    } else return 64;
    return 0;
}
