#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <linux/kd.h>
#include <linux/vt.h>
#include <locale.h>
#include <poll.h>
#include <pwd.h>
#include <security/pam_appl.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/ioctl.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <syslog.h>
#include <systemd/sd-daemon.h>
#include <systemd/sd-journal.h>
#include <systemd/sd-login.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

enum { LINE = 1024, FIRST_VT = 7, LAST_VT = 15, GREETER_VT = 1, FIRST_PERSON = 1000, ANSWER_SECONDS = 180, QUESTIONS = 32 };

#ifndef SESSIONS
#define SESSIONS "/usr/share/wayland-sessions"
#endif
#ifndef OWN_SESSIONS
#define OWN_SESSIONS "/usr/lib/hoangducdt/login/sessions"
#endif
#ifndef STATE
#define STATE "/run/sell-login-pam"
#endif
#ifndef UNLOCK
#define UNLOCK "/run/sell-login-unlock"
#endif
#ifndef MODE
#define MODE "/run/sell-login/mode"
#endif
#ifndef KEEP
#define KEEP "/var/lib/sell-login-ctl"
#endif
#define CONTROL_MINOR "255"
#define SAFE "sell-safe"
#ifndef CONFIG
#define CONFIG "/etc/sell-login.conf"
#endif

#ifndef LASTING
#define LASTING 10
#endif
#ifndef CARDS
#define CARDS "/proc/driver/nvidia/gpus"
#endif
#ifndef MODPROBE
#define MODPROBE "/usr/bin/nvidia-modprobe"
#endif
#ifndef GRAPHICS_SECONDS
#define GRAPHICS_SECONDS 4
#endif

struct session {
    char command[LINE];
    char desktops[LINE];
};

static int peer = -1;
static int peer_gone;
static int asked;
static struct rlimit cores;

static void say(const char *kind, const char *text) {
    char line[LINE * 2];
    if (peer < 0 || peer_gone) return;
    int n = snprintf(line, sizeof line - 1, "%s %s", kind, text ? text : "");
    if (n < 0) return;
    if ((size_t)n > sizeof line - 2) n = sizeof line - 2;
    for (int i = 0; i < n; i++) if ((unsigned char)line[i] < 32 || line[i] == 127) line[i] = ' ';
    line[n++] = '\n';
    for (int at = 0; at < n;) {
        ssize_t w = send(peer, line + at, (size_t)(n - at), MSG_NOSIGNAL);
        if (w < 0 && errno == EINTR) continue;
        if (w <= 0) { peer_gone = 1; return; }
        at += (int)w;
    }
}

static int hear(char *out) {
    size_t n = 0;
    while (peer >= 0 && !peer_gone) {
        char c;
        ssize_t r = recv(peer, &c, 1, 0);
        if (r < 0 && errno == EINTR) continue;
        if (r != 1 || n + 1 >= LINE || !c) break;
        if (c == '\n') { out[n] = 0; return 1; }
        out[n++] = c;
    }
    explicit_bzero(out, LINE);
    peer_gone = 1;
    return 0;
}

static int still_there(void) {
    struct pollfd p = { .fd = peer, .events = POLLRDHUP };
    if (peer < 0) return 1;
    return !peer_gone && poll(&p, 1, 0) == 0;
}

static void forget(struct pam_response *r, int n) {
    for (int i = 0; i < n; i++) if (r[i].resp) {
        explicit_bzero(r[i].resp, strlen(r[i].resp));
        free(r[i].resp);
    }
    free(r);
}

static int converse(int n, const struct pam_message **msg, struct pam_response **resp, void *data) {
    (void)data;
    if (n <= 0 || n > PAM_MAX_NUM_MSG) return PAM_CONV_ERR;
    struct pam_response *r = calloc((size_t)n, sizeof *r);
    if (!r) return PAM_BUF_ERR;
    for (int i = 0; i < n; i++) {
        char line[LINE];
        int style = msg[i]->msg_style, ok = 1;
        if (style == PAM_TEXT_INFO) say("info", msg[i]->msg);
        else if (style == PAM_ERROR_MSG) say("error", msg[i]->msg);
        else if (style == PAM_PROMPT_ECHO_ON || style == PAM_PROMPT_ECHO_OFF) {
            say(style == PAM_PROMPT_ECHO_ON ? "ask" : "secret", msg[i]->msg);
            ok = ++asked <= QUESTIONS && hear(line);
            if (ok) ok = (r[i].resp = strdup(line)) != NULL;
            explicit_bzero(line, sizeof line);
        } else ok = 0;
        if (!ok) { forget(r, n); return PAM_CONV_ERR; }
    }
    *resp = r;
    return PAM_SUCCESS;
}

static int good_name(const char *s) {
    if (!*s || *s == '.' || *s == '-' || strlen(s) > 128) return 0;
    for (; *s; s++)
        if (!((*s >= 'a' && *s <= 'z') || (*s >= 'A' && *s <= 'Z') || (*s >= '0' && *s <= '9') || strchr("._-", *s))) return 0;
    return 1;
}

static int plain_command(const char *exec, char *out) {
    size_t n = 0;
    for (const char *p = exec; *p; p++) {
        if (*p == '%') {
            if (p[1] == '%') p++;
            else { if (p[1]) p++; continue; }
        }
        if (n + 1 >= LINE) return 0;
        out[n++] = *p;
    }
    while (n && out[n - 1] == ' ') n--;
    out[n] = 0;
    return n > 0;
}

static int read_session(const char *folder, const char *name, struct session *s) {
    char path[LINE], line[LINE];
    int inside = 0, broken = 0;
    memset(s, 0, sizeof *s);
    if (!good_name(name) || snprintf(path, sizeof path, "%s/%s.desktop", folder, name) >= (int)sizeof path) return 0;
    FILE *f = fopen(path, "re");
    if (!f) return 0;
    while (fgets(line, sizeof line, f)) {
        size_t n = strcspn(line, "\r\n");
        if (!line[n] && !feof(f)) { broken = 1; break; }
        line[n] = 0;
        if (*line == '[') inside = !strcmp(line, "[Desktop Entry]");
        else if (inside && !strncmp(line, "Exec=", 5) && !s->command[0]) broken |= !plain_command(line + 5, s->command);
        else if (inside && !strncmp(line, "DesktopNames=", 13)) {
            strcpy(s->desktops, line + 13);
            for (char *p = s->desktops; *p; p++) if (*p == ';') *p = p[1] ? ':' : 0;
        }
    }
    fclose(f);
    return !broken && s->command[0];
}

static int find_session(const char *name, struct session *s) {
    return read_session(OWN_SESSIONS, name, s) || read_session(SESSIONS, name, s);
}

static int read_setting(const char *path, const char *key, char *out) {
    char line[LINE];
    int found = 0;
    size_t k = strlen(key);
    FILE *f = fopen(path, "re");
    if (!f) return 0;
    while (fgets(line, sizeof line, f)) {
        line[strcspn(line, "\r\n")] = 0;
        if (!strncmp(line, key, k) && line[k] == '=') { strcpy(out, line + k + 1); found = 1; }
    }
    fclose(f);
    return found && out[0];
}

static int real_shell(const char *shell) {
    int found = 0;
    setusershell();
    for (char *s = getusershell(); s && !found; s = getusershell()) found = !strcmp(s, shell);
    endusershell();
    return found && !strstr(shell, "nologin") && !access(shell, X_OK);
}

static int activate(int number, int wait) {
    int console = open("/dev/tty0", O_RDWR | O_NOCTTY | O_CLOEXEC);
    if (console < 0) return 0;
    int ok = !ioctl(console, VT_ACTIVATE, number) && (!wait || !ioctl(console, VT_WAITACTIVE, number));
    close(console);
    return ok;
}

static int silent(int tty) {
    struct termios how;
    if (tcgetattr(tty, &how)) return 0;
    how.c_lflag &= ~(tcflag_t)(ECHO | ECHONL);
    return !tcsetattr(tty, TCSAFLUSH, &how);
}

static int reset_greeter_vt(void) {
    int tty = open("/dev/tty1", O_RDWR | O_NOCTTY | O_CLOEXEC);
    struct vt_mode automatic = { .mode = VT_AUTO };
    if (tty < 0) return 0;
    silent(tty);
    int ok = !ioctl(tty, KDSETMODE, KD_TEXT) & !ioctl(tty, KDSKBMODE, K_UNICODE) & !ioctl(tty, VT_SETMODE, &automatic) & !ioctl(tty, TCFLSH, TCIFLUSH);
    close(tty);
    return ok;
}

static int free_vt(unsigned used) {
    for (int n = FIRST_VT; n <= LAST_VT; n++) if (!(used >> n & 1)) return n;
    return 0;
}

static int take_vt(int *number) {
    struct vt_stat now;
    char path[32];
    int fd = -1;
    int lock = open(STATE "/vt.lock", O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW, 0600);
    int console = open("/dev/tty0", O_RDWR | O_NOCTTY | O_CLOEXEC);
    if (lock >= 0 && console >= 0 && !flock(lock, LOCK_EX) && !ioctl(console, VT_GETSTATE, &now) && (*number = free_vt(now.v_state))) {
        snprintf(path, sizeof path, "/dev/tty%d", *number);
        fd = open(path, O_RDWR | O_NOCTTY | O_CLOEXEC);
    }
    if (console >= 0) close(console);
    if (lock >= 0) close(lock);
    return fd;
}

enum { ANYONE = 0 };

static int seat_session(uid_t uid, char *id, size_t size, unsigned *vt) {
    char **list = NULL;
    unsigned wanted = *vt;
    int n = uid == ANYONE ? sd_get_sessions(&list) : sd_uid_get_sessions(uid, 0, &list), found = 0;
    for (int i = 0; i < n; i++) {
        char *seat = NULL, *class = NULL, *state = NULL, *type = NULL;
        unsigned number = 0;
        if (!found && sd_session_get_seat(list[i], &seat) >= 0 && !strcmp(seat, "seat0")
            && sd_session_get_class(list[i], &class) >= 0 && !strcmp(class, "user")
            && sd_session_get_type(list[i], &type) >= 0 && (!strcmp(type, "wayland") || !strcmp(type, "x11"))
            && sd_session_get_state(list[i], &state) >= 0 && strcmp(state, "closing")
            && sd_session_get_vt(list[i], &number) >= 0 && number > 0 && (!wanted || number == wanted) && good_name(list[i])
            && snprintf(id, size, "%s", list[i]) < (int)size) {
            *vt = number;
            found = 1;
        }
        free(seat);
        free(class);
        free(state);
        free(type);
        free(list[i]);
    }
    free(list);
    return found;
}

static int stamp(const char *folder, const char *id) {
    struct timespec now;
    char path[LINE], fresh[LINE], text[64];
    if (!good_name(id) || clock_gettime(CLOCK_BOOTTIME, &now)) return 0;
    if (mkdir(folder, 0755) && errno != EEXIST) return 0;
    if (snprintf(path, sizeof path, "%s/%s", folder, id) >= (int)sizeof path
        || snprintf(fresh, sizeof fresh, "%s/%s.new", folder, id) >= (int)sizeof fresh) return 0;
    int n = snprintf(text, sizeof text, "%lld.%02ld\n", (long long)now.tv_sec, now.tv_nsec / 10000000);
    unlink(fresh);
    int fd = open(fresh, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0644);
    if (fd < 0) return 0;
    int ok = !fchmod(fd, 0644) && write(fd, text, (size_t)n) == n;
    ok &= !close(fd);
    return ok && !rename(fresh, path);
}

static void mark_good(void) {
    int fd = open(KEEP "/good", O_WRONLY | O_CREAT | O_CLOEXEC | O_NOFOLLOW, 0600);
    if (fd < 0) return;
    close(fd);
    unlink(KEEP "/failures");
}

static int from_rescue(void) {
    struct ucred who = { 0 };
    socklen_t size = sizeof who;
    char link[64], program[LINE];
    if (peer < 0) return 0;
    if (getsockopt(peer, SOL_SOCKET, SO_PEERCRED, &who, &size)) return 1;
    snprintf(link, sizeof link, "/proc/%d/exe", (int)who.pid);
    ssize_t n = readlink(link, program, sizeof program - 1);
    if (n < 0) return 1;
    program[n] = 0;
    return !!strstr(program, "sell-login-rescue");
}

static int lasts(pid_t child, int *status) {
    struct timespec moment = { .tv_nsec = 100000000 };
    for (int i = 0; i < LASTING * 10; i++) {
        if (waitpid(child, status, WNOHANG) == child) return 0;
        nanosleep(&moment, NULL);
    }
    return waitpid(child, status, WNOHANG) != child;
}

static void hide_memory(void) {
    struct rlimit none;
    prctl(PR_SET_DUMPABLE, 0);
    if (getrlimit(RLIMIT_CORE, &cores)) return;
    none = cores;
    none.rlim_cur = 0;
    setrlimit(RLIMIT_CORE, &none);
}

static void allow_cores(void) {
    struct rlimit now;
    if (!getrlimit(RLIMIT_CORE, &now) && !now.rlim_cur && now.rlim_max == cores.rlim_max) setrlimit(RLIMIT_CORE, &cores);
}

static void own_log(const char *name) {
    int fd = sd_journal_stream_fd(name, LOG_INFO, 0);
    if (fd < 0) fd = open("/dev/null", O_WRONLY | O_CLOEXEC);
    if (fd < 0) _exit(126);
    dup2(fd, 1);
    dup2(fd, 2);
}

static int put(pam_handle_t *pam, const char *name, const char *value) {
    char s[LINE + 64];
    if (snprintf(s, sizeof s, "%s=%s", name, value) >= (int)sizeof s) return 0;
    return pam_putenv(pam, s) == PAM_SUCCESS;
}

static int put_defaults(pam_handle_t *pam, const struct passwd *pw, const struct session *s, const char *name, int vt) {
    static const char *const locale[] = { "LANG", "LANGUAGE", "LC_CTYPE", "LC_MESSAGES", "LC_TIME", "LC_NUMERIC", "LC_COLLATE", "LC_MONETARY", "LC_PAPER", "LC_MEASUREMENT" };
    char number[16];
    snprintf(number, sizeof number, "%d", vt);
    for (size_t i = 0; i < sizeof locale / sizeof *locale; i++) {
        const char *v = getenv(locale[i]);
        if (v && !put(pam, locale[i], v)) return 0;
    }
    if (s->desktops[0] && !put(pam, "XDG_CURRENT_DESKTOP", s->desktops)) return 0;
    return put(pam, "PATH", "/usr/local/sbin:/usr/local/bin:/usr/bin")
        && put(pam, "XDG_SEAT", "seat0") && put(pam, "XDG_VTNR", number)
        && put(pam, "XDG_SESSION_TYPE", "wayland") && put(pam, "XDG_SESSION_CLASS", "user")
        && put(pam, "XDG_SEAT_PATH", "/org/freedesktop/DisplayManager/Seat0")
        && put(pam, "DESKTOP_SESSION", name) && put(pam, "XDG_SESSION_DESKTOP", name)
        && put(pam, "USER", pw->pw_name) && put(pam, "LOGNAME", pw->pw_name)
        && put(pam, "HOME", pw->pw_dir) && put(pam, "SHELL", pw->pw_shell);
}

static void start_session(pam_handle_t *pam, const struct passwd *pw, const char *name, const char *command, int tty) {
    char run[LINE + 8], shell[256];
    const char *base = strrchr(pw->pw_shell, '/');
    char **env = pam_getenvlist(pam);
    sigset_t none;
    sigemptyset(&none);
    sigprocmask(SIG_SETMASK, &none, NULL);
    for (int s = 1; s < NSIG; s++) signal(s, SIG_DFL);
    dup2(tty, 0);
    close_range(3, ~0U, CLOSE_RANGE_CLOEXEC);
    allow_cores();
    if (!env || setresgid(pw->pw_gid, pw->pw_gid, pw->pw_gid) || setresuid(pw->pw_uid, pw->pw_uid, pw->pw_uid)) _exit(126);
    if (setuid(0) != -1 || chdir(pw->pw_dir)) _exit(126);
    own_log(name);
    snprintf(run, sizeof run, "exec %s", command);
    snprintf(shell, sizeof shell, "-%s", base ? base + 1 : pw->pw_shell);
    if (!strcmp(name, SAFE)) execle("/bin/sh", "sh", "-c", run, (char *)NULL, env);
    else execle(pw->pw_shell, shell, "-c", run, (char *)NULL, env);
    _exit(127);
}

static int in_front(void) {
    struct vt_stat now = { 0 };
    int console = open("/dev/tty0", O_RDWR | O_NOCTTY | O_CLOEXEC);
    if (console < 0) return 0;
    int ok = !ioctl(console, VT_GETSTATE, &now);
    close(console);
    return ok ? now.v_active : 0;
}

static int finish(pam_handle_t *pam, int result, const char *why) {
    say("failed", why);
    if (why) fprintf(stderr, "sell-login-pam: %s\n", why);
    if (pam) pam_end(pam, result);
    return 1;
}

static void plain(char *line) {
    char *to = line;
    for (const char *c = line; *c && *c != '\n'; c++) {
        if (*c == 27 && c[1] == '[') {
            for (c += 2; *c && (*c < '@' || *c > '~'); c++) { }
            if (!*c) break;
        } else *to++ = (unsigned char)*c < ' ' || *c == 127 ? ' ' : *c;
    }
    *to = 0;
}

static int show_log(pam_handle_t *pam, const struct passwd *pw) {
    int ends[2], status = 0, shown = 0;
    char line[LINE];
    if (pipe2(ends, O_CLOEXEC)) return finish(pam, PAM_SYSTEM_ERR, "could not read the log");
    fflush(NULL);
    pid_t child = fork();
    if (child == 0) {
        char *env[] = { "PATH=/usr/bin", "LANG=C.UTF-8", NULL };
        dup2(ends[1], 1);
        dup2(ends[1], 2);
        close_range(3, ~0U, CLOSE_RANGE_CLOEXEC);
        if (initgroups(pw->pw_name, pw->pw_gid) || setresgid(pw->pw_gid, pw->pw_gid, pw->pw_gid)
            || setresuid(pw->pw_uid, pw->pw_uid, pw->pw_uid) || setuid(0) != -1) _exit(126);
        execle("/usr/bin/journalctl", "journalctl", "-q", "-b", "--no-pager", "-o", "cat", "-n", "200", "_SYSTEMD_UNIT=sell-login.service",
               "+", "UNIT=sell-login.service", "+", "UNIT=sell-greeter.service", "+", "UNIT=sell-login-rescue.service",
               "+", "_COMM=sell-greeter", "+", "_COMM=niri", "+", "_COMM=qs", (char *)NULL, env);
        _exit(127);
    }
    close(ends[1]);
    FILE *in = fdopen(ends[0], "r");
    while (child > 0 && in && fgets(line, sizeof line, in)) {
        plain(line);
        say("log", line);
        shown++;
    }
    if (in) fclose(in);
    else close(ends[0]);
    while (child > 0 && waitpid(child, &status, 0) < 0 && errno == EINTR) { }
    if (!shown) return finish(pam, PAM_PERM_DENIED, "this account cannot read the log");
    pam_end(pam, PAM_SUCCESS);
    say("done", "log");
    return 0;
}

static int sign_in(const char *service, const char *user, const char *session) {
    struct session s;
    struct pam_conv conv = { converse, NULL };
    pam_handle_t *pam = NULL;
    const void *who = NULL;
    struct passwd person, *pw = NULL;
    char id[LINE], name[32];
    static char fields[16384];
    unsigned old_vt = 0;

    int log = peer >= 0 && !strcmp(session, ":log");
    if (!log && !find_session(session, &s)) return finish(NULL, 0, "this session is not installed");
    int r = pam_start(service, user, &conv, &pam);
    if (r != PAM_SUCCESS) return finish(NULL, r, "PAM did not start");
    r = pam_set_item(pam, PAM_TTY, "tty1");
    if (r == PAM_SUCCESS) r = pam_authenticate(pam, 0);
    if (r == PAM_SUCCESS) r = pam_acct_mgmt(pam, 0);
    if (r == PAM_NEW_AUTHTOK_REQD) r = pam_chauthtok(pam, PAM_CHANGE_EXPIRED_AUTHTOK);
    if (r != PAM_SUCCESS) return finish(pam, r, pam_strerror(pam, r));
    if (!still_there()) return finish(pam, PAM_ABORT, "cancelled");
    if (pam_get_item(pam, PAM_USER, &who) != PAM_SUCCESS || !who
        || getpwnam_r(who, &person, fields, sizeof fields, &pw) || !pw)
        return finish(pam, PAM_USER_UNKNOWN, "unknown user");
    if (pw->pw_uid < FIRST_PERSON || !real_shell(pw->pw_shell)) return finish(pam, PAM_PERM_DENIED, "this account cannot sign in here");

    if (log) return show_log(pam, pw);

    if (seat_session(pw->pw_uid, id, sizeof id, &old_vt)) {
        if (peer < 0) return finish(pam, PAM_ABORT, "already signed in");
        if (!stamp(UNLOCK, id) || !activate((int)old_vt, 0)) return finish(pam, PAM_SYSTEM_ERR, "could not go back to the session");
        pam_end(pam, PAM_SUCCESS);
        say("done", id);
        return 0;
    }

    if (initgroups(pw->pw_name, pw->pw_gid) || setgid(pw->pw_gid)) return finish(pam, PAM_SYSTEM_ERR, "could not set the groups");
    prctl(PR_SET_DUMPABLE, 0);
    r = pam_setcred(pam, PAM_ESTABLISH_CRED);
    if (r != PAM_SUCCESS) return finish(pam, r, pam_strerror(pam, r));

    int number = 0, tty = take_vt(&number);
    snprintf(name, sizeof name, "tty%d", number);
    if (tty < 0 || (getsid(0) != getpid() && setsid() < 0) || ioctl(tty, KDSETMODE, KD_TEXT) || ioctl(tty, TIOCSCTTY, 1)
        || pam_set_item(pam, PAM_TTY, name) != PAM_SUCCESS || !put_defaults(pam, pw, &s, session, number)) {
        pam_setcred(pam, PAM_DELETE_CRED);
        return finish(pam, PAM_SYSTEM_ERR, "no screen for the session");
    }
    r = pam_open_session(pam, 0);
    if (r != PAM_SUCCESS) {
        pam_setcred(pam, PAM_DELETE_CRED);
        return finish(pam, r, pam_strerror(pam, r));
    }
    fflush(NULL);
    pid_t child = fork();
    if (child == 0) start_session(pam, pw, session, s.command, tty);
    signal(SIGTERM, SIG_IGN);
    signal(SIGHUP, SIG_IGN);
    signal(SIGINT, SIG_IGN);
    activate(number, 0);
    int rescued = from_rescue();
    say(child < 0 ? "failed" : "done", child < 0 ? "the session did not start" : pam_getenv(pam, "XDG_SESSION_ID"));
    if (peer >= 0) { shutdown(peer, SHUT_RDWR); dup2(tty, 0); peer = -1; }
    sd_notify(1, "READY=1");
    close(tty);
    int status = 0, over = 0;
    if (child > 0) {
        if (!lasts(child, &status)) over = 1;
        else if (!rescued) mark_good();
    }
    while (child > 0 && !over && waitpid(child, &status, 0) < 0 && errno == EINTR) { }
    if (status) fprintf(stderr, "sell-login-pam: the session ended with status %d\n", status);
    int seen = in_front() == number;
    pam_close_session(pam, 0);
    pam_setcred(pam, PAM_DELETE_CRED);
    pam_end(pam, PAM_SUCCESS);
    if (seen) activate(GREETER_VT, 0);
    return child < 0;
}

static int remember_vt(void) {
    int vt = in_front();
    if (vt < FIRST_VT) return 0;
    if (mkdir(STATE, 0700) && errno != EEXIST) return 0;
    FILE *f = fopen(STATE "/previous-vt", "we");
    if (!f) return 0;
    fprintf(f, "VT=%d\n", vt);
    return !fclose(f);
}

static int trouble(void) {
    char mode[8] = "";
    int fd = open(MODE, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
    if (fd < 0) return 0;
    ssize_t n = read(fd, mode, sizeof mode - 1);
    close(fd);
    return n > 0 && !strncmp(mode, "basic", 5);
}

static int text_console_in_use(void) {
    char path[32];
    int vt = in_front(), mode = KD_GRAPHICS;
    if (vt <= GREETER_VT || vt >= FIRST_VT) return 0;
    snprintf(path, sizeof path, "/dev/tty%d", vt);
    int fd = open(path, O_RDWR | O_NOCTTY | O_CLOEXEC);
    if (fd < 0) return 0;
    int ok = !ioctl(fd, KDGETMODE, &mode);
    close(fd);
    return ok && mode == KD_TEXT;
}

static int to_front(int repairing) {
    remember_vt();
    return (repairing && text_console_in_use()) || activate(GREETER_VT, 1);
}

static int go_back(void) {
    char id[LINE], text[LINE];
    unsigned vt = read_setting(STATE "/previous-vt", "VT", text) ? (unsigned)strtoul(text, NULL, 10) : 0;
    int found = vt && seat_session(ANYONE, id, sizeof id, &vt);
    if (!found) { vt = 0; found = seat_session(ANYONE, id, sizeof id, &vt); }
    if (!found || !activate((int)vt, 0)) return finish(NULL, 0, "no session to go back to");
    say("done", id);
    return 0;
}

static int once(const char *path) {
    int fd = open(path, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0600);
    if (fd >= 0) close(fd);
    return fd >= 0;
}

static int at_boot(void) {
    char user[LINE], session[LINE];
    if (!read_setting(CONFIG, "AutoLoginUser", user) || !read_setting(CONFIG, "AutoLoginSession", session) || !once(STATE "/autologin-used")) {
        sd_notify(0, "READY=1");
        return 0;
    }
    return sign_in("sell-login-autologin", user, session);
}

static int from_socket(void) {
    char user[LINE], session[LINE];
    struct timeval limit = { .tv_sec = ANSWER_SECONDS };
    peer = fcntl(0, F_DUPFD_CLOEXEC, 3);
    if (peer < 0 || setsockopt(peer, SOL_SOCKET, SO_RCVTIMEO, &limit, sizeof limit)
        || setsockopt(peer, SOL_SOCKET, SO_SNDTIMEO, &limit, sizeof limit)) return 1;
    if (!hear(user)) return 0;
    if (!strcmp(user, ":back")) return go_back();
    if (!hear(session)) return 0;
    if (!good_name(user)) return finish(NULL, 0, "bad user name");
    return sign_in("sell-login", user, session);
}

static void make_device_files(const char *option, const char *minor, time_t until) {
    time_t left = until - time(NULL);
    if (left <= 0) return;
    pid_t child = fork();
    if (!child) {
        char *const none[] = { NULL };
        alarm((unsigned)left);
        execle(MODPROBE, MODPROBE, option, minor, (char *)NULL, none);
        _exit(127);
    }
    while (child > 0 && waitpid(child, NULL, 0) < 0 && errno == EINTR);
}

static int card_minor(const char *card, char *out) {
    char path[LINE], line[LINE];
    unsigned minor;
    int found = 0;
    if (snprintf(path, sizeof path, CARDS "/%s/information", card) >= (int)sizeof path) return 0;
    FILE *f = fopen(path, "re");
    if (!f) return 0;
    while (!found && fgets(line, sizeof line, f)) found = sscanf(line, "Device Minor: %3u", &minor) == 1;
    fclose(f);
    if (found) snprintf(out, 16, "%u", minor);
    return found;
}

static int prepare_graphics(void) {
    DIR *cards = opendir(CARDS);
    if (!cards) return 0;
    time_t until = time(NULL) + GRAPHICS_SECONDS;
    struct dirent *card;
    char minor[16];
    int found = 0;
    while ((card = readdir(cards))) {
        if (card->d_name[0] == '.' || !card_minor(card->d_name, minor)) continue;
        make_device_files("-c", minor, until);
        found++;
    }
    closedir(cards);
    if (found) {
        make_device_files("-c", CONTROL_MINOR, until);
        make_device_files("-m", NULL, until);
    }
    return found;
}

int main(int argc, char **argv) {
    hide_memory();
    umask(022);
    setlocale(LC_CTYPE, "");
    setlocale(LC_MESSAGES, "");
    if (argc == 1) return from_socket();
    if (argc != 2) return 64;
    if (!strcmp(argv[1], "boot")) return at_boot();
    if (!strcmp(argv[1], "graphics")) { prepare_graphics(); return 0; }
    if (!strcmp(argv[1], "front")) return !to_front(trouble());
    if (!strcmp(argv[1], "front-for-repair")) return !to_front(1);
    if (!strcmp(argv[1], "reset")) return !reset_greeter_vt();
    return 64;
}
