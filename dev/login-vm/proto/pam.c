#define _GNU_SOURCE
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <linux/kd.h>
#include <linux/vt.h>
#include <pwd.h>
#include <security/pam_appl.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/ioctl.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>

enum { LINE = 1024 };
static FILE *peer;

static void say(const char *kind, const char *text) {
    fputs(kind, peer);
    for (const char *p = text; *p; p++) fputc(iscntrl((unsigned char)*p) ? ' ' : *p, peer);
    fputc('\n', peer);
    fflush(peer);
}

static void quit(const char *what) {
    say("failed ", what);
    exit(1);
}

static int hear(char *out) {
    if (!fgets(out, LINE, peer)) return 0;
    size_t n = strcspn(out, "\n");
    if (!out[n]) return 0;
    out[n] = 0;
    return 1;
}

static int converse(int n, const struct pam_message **msg, struct pam_response **resp, void *data) {
    (void)data;
    if (n <= 0 || n > PAM_MAX_NUM_MSG) return PAM_CONV_ERR;
    struct pam_response *r = calloc((size_t)n, sizeof *r);
    if (!r) return PAM_BUF_ERR;
    char line[LINE];
    for (int i = 0; i < n; i++) {
        int style = msg[i]->msg_style;
        if (style == PAM_TEXT_INFO) { say("info ", msg[i]->msg); continue; }
        if (style == PAM_ERROR_MSG) { say("error ", msg[i]->msg); continue; }
        say(style == PAM_PROMPT_ECHO_ON ? "ask " : "secret ", msg[i]->msg);
        int ok = hear(line);
        if (ok) r[i].resp = strdup(line);
        explicit_bzero(line, sizeof line);
        if (!ok || !r[i].resp) {
            for (int k = 0; k < i; k++) if (r[k].resp) { explicit_bzero(r[k].resp, strlen(r[k].resp)); free(r[k].resp); }
            free(r);
            return PAM_CONV_ERR;
        }
    }
    *resp = r;
    return PAM_SUCCESS;
}

static int good_name(const char *s) {
    if (!isalnum((unsigned char)*s)) return 0;
    for (; *s; s++) if (!isalnum((unsigned char)*s) && !strchr("._-", *s)) return 0;
    return 1;
}

static void read_exec(const char *session, char *cmd) {
    char path[LINE + 64], line[LINE];
    if (!good_name(session)) quit("bad session name");
    snprintf(path, sizeof path, "/usr/share/wayland-sessions/%s.desktop", session);
    FILE *f = fopen(path, "re");
    if (!f) quit("no such session");
    cmd[0] = 0;
    while (!cmd[0] && fgets(line, sizeof line, f))
        if (!strncmp(line, "Exec=", 5)) { line[strcspn(line, "\n")] = 0; strcpy(cmd, line + 5); }
    fclose(f);
    if (!cmd[0]) quit("session without Exec");
}

static int take_vt(int *number) {
    int lock = open("/run/sell-login-vt.lock", O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (lock < 0 || flock(lock, LOCK_EX)) quit("vt lock");
    int console = open("/dev/tty0", O_RDWR | O_NOCTTY | O_CLOEXEC);
    struct vt_stat used;
    if (console < 0 || ioctl(console, VT_GETSTATE, &used)) quit("vt state");
    for (*number = 7; *number < 16 && (used.v_state >> *number & 1); ++*number) { }
    if (*number == 16) quit("no free vt");
    char path[32];
    snprintf(path, sizeof path, "/dev/tty%d", *number);
    int fd = open(path, O_RDWR | O_NOCTTY);
    if (fd < 0) quit("open vt");
    close(console);
    close(lock);
    return fd;
}

static void put(pam_handle_t *pam, const char *format, ...) {
    char s[LINE];
    va_list a;
    va_start(a, format);
    vsnprintf(s, sizeof s, format, a);
    va_end(a);
    if (pam_putenv(pam, s) != PAM_SUCCESS) quit("environment");
}

static int activate(int number) {
    int console = open("/dev/tty0", O_RDWR | O_NOCTTY | O_CLOEXEC);
    return console < 0 || ioctl(console, VT_ACTIVATE, number) || ioctl(console, VT_WAITACTIVE, number);
}

static int reset(void) {
    int tty = open("/dev/tty1", O_RDWR | O_NOCTTY | O_CLOEXEC);
    struct vt_mode automatic = { .mode = VT_AUTO };
    return tty < 0 || ioctl(tty, KDSETMODE, KD_TEXT) || ioctl(tty, KDSKBMODE, K_UNICODE) || ioctl(tty, VT_SETMODE, &automatic) || ioctl(tty, TCFLSH, TCIFLUSH);
}

int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "reset")) return reset();
    if (argc == 2 && !strcmp(argv[1], "greeter")) return activate(1);
    char user[LINE], session[LINE], cmd[LINE];
    const char *who = NULL;
    peer = fdopen(dup(0), "r+");
    if (!peer) return 1;
    setvbuf(peer, NULL, _IONBF, 0);
    prctl(PR_SET_DUMPABLE, 0);
    if (!hear(user) || !hear(session)) return 1;
    read_exec(session, cmd);

    pam_handle_t *pam = NULL;
    struct pam_conv conv = { converse, NULL };
    int r = pam_start("sell-login", user, &conv, &pam);
    if (r != PAM_SUCCESS) quit("pam_start");
    r = pam_authenticate(pam, 0);
    if (r == PAM_SUCCESS) r = pam_acct_mgmt(pam, 0);
    if (r == PAM_NEW_AUTHTOK_REQD) r = pam_chauthtok(pam, PAM_CHANGE_EXPIRED_AUTHTOK);
    if (r != PAM_SUCCESS) { say("failed ", pam_strerror(pam, r)); pam_end(pam, r); return 1; }
    if (pam_get_item(pam, PAM_USER, (const void **)&who) != PAM_SUCCESS || !who) quit("user");
    struct passwd *pw = getpwnam(who);
    if (!pw || pw->pw_uid < 1000) quit("not a person's account");
    if (initgroups(pw->pw_name, pw->pw_gid) || setgid(pw->pw_gid)) quit("groups");
    if (pam_setcred(pam, PAM_ESTABLISH_CRED) != PAM_SUCCESS) quit("credentials");

    int number = 0, tty = take_vt(&number);
    char name[32];
    snprintf(name, sizeof name, "tty%d", number);
    if (getsid(0) != getpid() && setsid() < 0) quit("setsid");
    if (ioctl(tty, KDSETMODE, KD_TEXT) || ioctl(tty, TIOCSCTTY, 1)) quit("controlling tty");
    if (pam_set_item(pam, PAM_TTY, name) != PAM_SUCCESS) quit("tty");
    put(pam, "XDG_SEAT=seat0");
    put(pam, "XDG_VTNR=%d", number);
    put(pam, "XDG_SESSION_TYPE=wayland");
    put(pam, "XDG_SESSION_CLASS=user");
    put(pam, "USER=%s", pw->pw_name);
    put(pam, "LOGNAME=%s", pw->pw_name);
    put(pam, "HOME=%s", pw->pw_dir);
    put(pam, "SHELL=%s", pw->pw_shell);
    if ((r = pam_open_session(pam, 0)) != PAM_SUCCESS) { say("failed ", pam_strerror(pam, r)); pam_setcred(pam, PAM_DELETE_CRED); pam_end(pam, r); return 1; }
    say("done ", name);
    shutdown(0, SHUT_RDWR);
    fclose(peer);
    dup2(tty, 0);
    ioctl(tty, VT_ACTIVATE, number);

    pid_t child = fork();
    if (child == 0) {
        dup2(tty, 1);
        dup2(tty, 2);
        close(tty);
        char **env = pam_getenvlist(pam);
        if (setuid(pw->pw_uid) || setuid(0) == 0 || chdir(pw->pw_dir)) _exit(126);
        char run[LINE + 8], arg0[64];
        snprintf(run, sizeof run, "exec %s", cmd);
        snprintf(arg0, sizeof arg0, "-%s", basename(pw->pw_shell));
        execle(pw->pw_shell, arg0, "-c", run, (char *)NULL, env);
        _exit(127);
    }
    int status = 0;
    while (child > 0 && waitpid(child, &status, 0) < 0 && errno == EINTR) { }
    pam_close_session(pam, 0);
    pam_setcred(pam, PAM_DELETE_CRED);
    pam_end(pam, PAM_SUCCESS);
    return child < 0;
}
