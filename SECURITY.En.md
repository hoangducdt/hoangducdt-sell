<div align="right">
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="SECURITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="SECURITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Security policy — Hoàng Đức Sell

## Supported versions

Only the latest version on the `main` branch gets security fixes. Please update
(`git -C ~/.local/share/hoangducdt-sell pull --ff-only`) before reporting.

## Reporting privately

**Do not open a public issue for a security problem.** Use GitHub's private vulnerability reporting:

1. Go to the **Security** tab of the
   [hoangducdt-sell](https://github.com/hoangducdt/hoangducdt-sell/security) repo.
2. Choose **Report a vulnerability** (Security Advisories) and send the report.

Please include: the version (commit), steps to reproduce, the impact (who can do what), and a fix if
you have one in mind. English or Vietnamese are both fine.

## Scope

In scope:

- **The installer** `scripts/install.sh`: how it uses `sudo`, the packages it installs through
  `pacman`/`paru`, the files it writes.
- **The root helpers** in `/usr/lib/hoangducdt`: `sddm-install`, `plymouth-video`, `nm-dns`, `lan-name`, `firewall`, `autologin`, `lid`, `drives`, `docker-dir`, `printers`, `login-ctl`
  (copies of `scripts/sddm-install.sh`, `scripts/plymouth-video.sh`, `scripts/nm-dns.sh`, `scripts/lan-name.sh`, `scripts/firewall.sh`, `scripts/autologin.sh`, `scripts/lid.sh`, `scripts/drives.sh`, `scripts/docker-dir.sh`, `scripts/printers.sh`, `scripts/login-ctl.sh`) and how Settings calls them through `pkexec`.
- **Sell's login manager** (`login/`, only when installed): the C program with root that asks PAM and opens the session, the
  D-Bus service, the sign-in screen, the rescue screen, the PAM files, the polkit rules.
- **The polkit action** `org.hoangducdt.sell.policy` (`packages/polkit/`).
- **Scripts that write user configs**: `scripts/niri-cfg-write.sh`, `scripts/app-cfg-write.sh`,
  `scripts/niri-include.sh` and every place the shell writes into `~/.config`.
- **AI provider API keys** in the keyring (`secret-tool`) and their way to `curl`
  (`scripts/ai-request.sh`, `scripts/ai-models.sh`, `scripts/stt.sh`).
- **Cloud drives**: the `sell-onedrive` background program (OneDrive and Google Drive, code in `onedrive/`), the sign-in tokens it
  keeps, and how it mounts, uploads, downloads and deletes files.
- **Network access**: Microsoft Graph, Google Drive, requests to AI providers, weather, lyrics, the whisper model download.
- The AI tab reading files in its working folder (`scripts/ai-files.sh`) and the actions the AI
  proposes.

Out of scope: bugs in niri, Quickshell, Qt, SDDM, Plymouth or AUR packages (report them to that
project); someone who can already run commands as your account being able to change your config.

## Response

This project is maintained by one person in their spare time. The aim: acknowledge within about 7
days, assess within about 14 days, and fix serious problems as soon as possible. You will be told
when the fix is on `main`; the advisory is published after that, crediting you if you wish.

## Security design

- **Root only through root-owned helpers.** What Settings needs root for (login screen, boot video, DNS, network card name, firewall,
  automatic login, lid, drives) runs root-owned copies in `/usr/lib/hoangducdt`, each through its own polkit
  action (`auth_admin`) bound to that exact path. Settings never runs `pkexec bash` on a file the user
  can change; `pkexec` drops the environment, so the helpers always use the system paths. Every install / update run
  (`install.sh`, `--groups none` included) copies the helpers again when the installed ones differ from
  the repo, so a fix to them reaches machines already set up.
- **Safe config writes.** User files are written only through `scripts/niri-cfg-write.sh` (checked
  with `niri validate` on a copy before writing) and `scripts/app-cfg-write.sh` (syntax-checked,
  written only if the file is still what was read, under a lock). Every write is backed up to
  `~/.local/state/hoangducdt/*-backups`; symlinks are kept.
- **API keys never on a command line or in a config file.** Keys stay in the keyring, reach `curl`
  through a file descriptor (never visible in `/proc/*/cmdline`), and are sent only over `https://`
  (except to `localhost`).
- **Cloud drive tokens are readable by your account only.** The Google token is in the keyring (in a `0600` file for as long as the keyring refuses it); the OneDrive token is in a `0600`
  file in the daemon's state folder.
- **Downloads are checked.** The whisper model is checked against its sha256 before use.
- **Fingerprint unlock through PAM.** The lock screen uses the shell's own PAM file (`assets/pam/sell-fprint`) and does not edit `/etc/pam.d`; the password always works.
- **Colour templates are written only inside the home folder.** `scripts/template-write.sh` checks that the real path (symlinks followed) is inside `$HOME`; a file it did not write last time (compared by md5) is backed up before it is overwritten; the md5 list is locked while written.
- **External commands have time limits.** The Arch news is fetched over `https://` with a time limit; `agy` and `fprintd-list` run under `timeout`.
- **No secrets in the repo.** No user's key, token or password is committed. One deliberate exception: the Google desktop-app client
  in `onedrive/internal/auth/google_app.go`; Google does not treat this kind as a secret, and it opens no data until a user signs in. Your config and history live
  outside the repo (`~/.config/hoangducdt`, `~/.local/state/hoangducdt`).
- **Removable.** `scripts/install.sh --uninstall` removes every line the shell added to your configs;
  the backups let you put back each file.
