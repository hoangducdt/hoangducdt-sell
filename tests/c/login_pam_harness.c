#define main helper_main
#define SESSIONS "sessions"
#define OWN_SESSIONS "own"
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
