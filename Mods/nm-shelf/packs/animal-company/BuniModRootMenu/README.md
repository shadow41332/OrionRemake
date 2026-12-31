# BuniMod - Animal Company (root, run.sh)

Root-loaded mod for Animal Company (`woosterGames.animalCompany`), packed the same way as the
LethalApeRootMenu pack: a root shell runs `run.sh`, which stages the ARM64
injector and the payload, starts the game, and loads `libbunimod.so` into it.

## Files
- `run.sh` - root launcher (stages injector, plants payload, starts Animal Company, injects)
- `libs/buni_injector` - ARM64 ptrace injector
- `libs/libbunimod.so` - ARM64 payload (binary only; no source in this pack)

## Install on the headset
1. Copy the whole `BuniModRootMenu` folder to `/sdcard/Download/BuniModRootMenu`.
2. In Termux (or any root shell):
   `su -c "sh /sdcard/Download/BuniModRootMenu/run.sh"`
3. Wait for `INJECTION OK - BUNIMOD LOADED`.

Use `--manual` to start the game yourself after ARMED. Logs:
`/data/local/tmp/BuniModRootMenu.run.log` and `/data/local/tmp/S1lentsMenu.log`.
