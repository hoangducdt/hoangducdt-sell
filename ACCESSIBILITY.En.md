<div align="right">
  <a href="ACCESSIBILITY.md"><img src="https://img.shields.io/badge/Ngôn%20Ngữ:-Tiếng%20Việt-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="Tiếng Việt" /></a>
  <a href="ACCESSIBILITY.En.md"><img src="https://img.shields.io/badge/Language:-English-blue?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="English" /></a>
  <a href="ACCESSIBILITY.Zh.md"><img src="https://img.shields.io/badge/语言：-中文-red?style=flat-square&logo=GoogleTranslate&logoColor=white" alt="中文" /></a>
</div>

# Accessibility — Hoàng Đức Sell

## Goals

The shell should work for as many people as possible: readable text, motion that can be turned off, everyday
tasks that can be done from the keyboard. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the reference for contrast; the project has **not**
had an independent accessibility audit and does not claim conformance to any standard.

## What is supported

Turn these on in **Settings → Appearance → Accessibility** or with the **Accessibility** tile in the system panel:

- **Large text**: text in the shell and in GTK apps goes up to at least 1.25×. The shell's interface scale and font size can also be set separately.
- **High contrast**: text on the shell's surfaces reaches at least 7:1, and frosted glass is removed. With it off, text still reaches at least 4.5:1.
- **Reduce motion**: instant transitions; decorative motion, video wallpapers and niri's animations stop.
- **Orca screen reader**: toggle with `Mod+Alt+S`; needs the `orca` package (Settings has an Install button).

Other tools:

- **Magnifier** (`Mod+Alt+Z`): 1–12× zoom on a frozen picture of the screen, with inverted colours and more contrast.
- **Dictation** (`Mod+Alt+V`): speak, and the text is typed into the current window.
- **On-screen keyboard**: open it from the system panel or the chip on the bar; needs the `wtype` package.
- **Mono audio**: merges both channels for people who listen with one ear.
- **Keyboard**: the launcher, window switcher, session menu, shortcut sheet and wallpaper picker have key controls; shortcuts can be changed in Settings.

## Environment

CachyOS / Arch with niri and Quickshell as listed under [Requirements](README.En.md#requirements). The targeted
screen reader is Orca. Contrast has automated tests; everything else is checked by hand.

## Known limitations

- The shell's own interface **does not expose names and roles** to screen readers yet: Orca can read apps that support it, but does not read the shell's bar, panels and Settings correctly.
- Many buttons on the bar, in panels and in Settings only respond to a mouse or touch; they cannot be reached with Tab yet.
- Toggling Orca and the on-screen keyboard have only been tried with stand-ins for `orca` and `wtype`; **not verified** with the real ones.
- High contrast applies to the shell only and does not change other apps. Qt apps may not follow large text.
- The magnifier enlarges a still picture; it does not follow the live screen.
- **The login screen (SDDM, Sell's own login manager) and the lock screen** do not expose names and roles to screen readers either, and no screen reader runs there: someone who needs Orca to log in should keep the system's default login manager and turn off automatic screen locking. SDDM's on-screen keyboard can be turned on in Settings → Login.

## Reporting a barrier

If something is unusable for you, open an [accessibility issue](https://github.com/hoangducdt/hoangducdt-sell/issues/new?template=accessibility.yml).
Please include what you wanted to do, where you got stuck, and the assistive tool you use (name, version).
Vietnamese, English and Chinese are all fine; you do not need to say anything about your health.

The maintainers review these reports; this is a volunteer project, so no fix date is promised.

## When contributing

- Take colours, font sizes and animation durations from `Theme`, so that large text, high contrast and reduced motion take effect.
- Do not convey information by colour alone: add an icon or text.
- New parts should be usable from the keyboard and close with Esc.
- When an accessibility feature changes, update this document in the same commit.
