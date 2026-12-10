# Changelog

## 1.2.7

- Background Grok CLI update works on BusyBox. `mktemp` now gets a template that ends in `XXXXXX`. The `.sh` suffix made it fail with `Invalid argument`, so the installer never downloaded.

## 1.2.6

- Plain mouse drag copies to the browser clipboard. The terminal page now handles OSC 52, which ttyd 1.7.7 dropped. Option+drag selects on a Mac. Shift+drag still works when the browser blocks the clipboard.
- nginx on 7681 admits only Home Assistant ingress (and localhost). Other add-ons on the Docker network get 403. Publishing port 7681 still opens that port to anyone who can reach it.

## 1.2.3

- Fix blank terminal under HA ingress: WebSocket proxy no longer closes early
- Add proxy logging (visible in addon log)
- More robust HTML inject (full body read)
- Wait for ttyd to bind before starting the proxy

## 1.2.2

- Pass ttyd WebSockets through raw so the terminal stops loading blank

## 1.2.1

- Fix mobile bar missing under Home Assistant ingress (script is inlined)

## 1.2.0

- Bottom bar: Mic, Paste, Esc, Tab, Ctrl-C, Enter
- Mic inserts one final transcript (no iPhone dictation doubling)

## 1.1.0

Personal fork of BONOBOGAMES/agent-terminal 1.0.3, rebranded and brought
in line with Claude Terminal 2.5.1–2.5.4 reliability fixes.

## 1.0.0

- Initial Grok Terminal release
