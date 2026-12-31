# Seralyth Menu 5.0.1 - Gorilla Tag Quest root launcher (run.sh)

Root-loaded Frida menu for Gorilla Tag (`com.AnotherAxiom.GorillaTag`) on a rooted
ARM64 Meta Quest, packed in the same layout as BigScaryRootMenu / GillaRootMenu:
a `libs/` payload kit, an on-device injector, and a `run.sh` that launches the
game for you from a root shell on the headset (no PC needed). The APK is not changed.

The menu is the **ported-only Seralyth Menu 5.0.1 Quest port**: **26 categories and
912 buttons**, and every button is wired live. The not-ported buttons, label
placeholders, leftover buttons and empty categories are removed (from 51
categories / 1904 buttons).

The zip is a pack: a pack launcher starts its `run.sh` as root. `SeralythRootMenu.zip`
has a small `run.sh` at the zip root that starts `SeralythRootMenu/run.sh` in the
folder next to it, so a launcher can run `run.sh` from the unpack root or from the
pack folder. The project zip `seralyth-menu-quest-android.zip` has the same layout:
a root `run.sh` and `seralyth-menu-quest-android/run.sh` (same launcher, uses the
`android/` payload).

## Files
- `run.sh` - on-headset launcher (Magisk `su`): works with this pack's `libs/` payload and with the project's `android/` payload; stages the files, launches Gorilla Tag, waits for the load delay and `libil2cpp.so`, injects the menu
- `libs/seralyth_injector` - ARM64 on-device injector (official `frida-inject` 17.18.0), with `seralyth_injector.sha256` and `FRIDA-COPYING.txt`
- `libs/libseralyth.js` - payload: bundled `frida-il2cpp-bridge` + compiled Seralyth Quest menu (`seralyth.ts`, `ext/*.ts`, ported-only `seralyth_buttons.ts`, `seralyth_themes.ts`)
- `src/` - source: `seralyth.ts`, `seralyth_buttons.ts` (26 categories, 912 buttons), `seralyth_themes.ts` (65 themes), `ext/*.ts` (23 modules + `api.ts`), `frida-il2cpp-bridge.js`, `package.json`
- `build.sh` - rebuilds `libs/libseralyth.js` from `src/` (needs Node and esbuild; `npm install` in `src/` installs esbuild, or use `npx esbuild`) and re-fetches the injector if it is missing
- `LICENSE`, `THIRD_PARTY_NOTICES.md` - GPL-3.0 and third-party credits

## Install on the headset
1. Copy the whole `SeralythRootMenu` folder to `/sdcard/Download/SeralythRootMenu`, or
   unzip `SeralythRootMenu.zip` there, or let your pack launcher install it.
2. In Termux (or any root shell):
   `su -c "sh /sdcard/Download/SeralythRootMenu/run.sh"`
3. Wait for `INJECTION OK - MENU IS LIVE`.
4. In game tap **Secondary (Y)** on your **left hand** to open the menu; tap it again to close.
   Touch a button with the orange pointer sphere on your right hand. (`Menu Toggle Button` in Menu
   Settings is on by default; turn it off to hold the button instead.)

Use `--manual` to open Gorilla Tag yourself (run.sh waits up to 90 s for the game
process; raise it with `--wait SEC`; it then lets the game load for the default
20 s). Other options: `--launch-delay SEC` (default 20 when the game was not
already running, 0 when it was already running), `--wait SEC` (default 90),
`--runtime qjs|v8` (default qjs), `--foreground` (keep logs visible; Ctrl-C
unloads), `--force`, `-h` / `--help`.

Logs: `/data/local/tmp/SeralythRootMenu.log` (injector output) and
`/data/local/tmp/SeralythRootMenu.run.log`. Menu runtime files are staged in
`/data/local/tmp/seralyth-menu-quest`.

## Notes
- Needs a rooted headset with a working `su` (Magisk or KernelSU) and Gorilla Tag
  installed. `run.sh` does not root the device. Modding Gorilla Tag can cause
  crashes, data loss, or account sanctions.
- `run.sh` waits for the load delay (20 s by default when the game was not already
  running) and then for the game to map `libil2cpp.so` before it injects, because
  the menu needs the IL2CPP runtime to be up.
- Do not start `frida-server` for this launch method. Run `run.sh` again each time
  Gorilla Tag starts a new process; restart the game before reinjecting.
- Everything runs on the headset: `frida-inject -p <pid> -s <agent> -R qjs -e`
  loads the payload into the running game and leaves it there, then exits.
- Ported-only catalog: every menu button has a live handler. Seralyth's not-ported
  buttons (952, including the Detected Mods entry), 4 label placeholders, 1 leftover
  button (Hide Macros) and 25 categories with no ported buttons were removed; the
  remaining 26 categories keep
  Seralyth's names, button text, tooltips, order and the 65 themes. Griefing, crash,
  spoof, bypass and report-evasion mods are not ported.
- Build the payload on a computer with `bash build.sh` (from this folder) after
  editing files in `src/`; the output is `libs/libseralyth.js`.
