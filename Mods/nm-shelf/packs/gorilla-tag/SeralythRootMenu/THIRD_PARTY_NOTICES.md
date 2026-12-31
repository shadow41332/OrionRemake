# Third-Party Notices

## Seralyth Menu 5.0.1

This package is an on-device Quest port of **Seralyth Menu 5.0.1** (`Seralyth-Menu-5.0.1.zip`).

| Field | Value |
|---|---|
| Upstream project | Seralyth Menu 5.0.1 |
| Upstream community | <https://discord.gg/seralyth> |
| Upstream license | GNU General Public License v3.0 (see `LICENSE`) |
| Files derived from upstream | `seralyth_buttons.ts` (generated from `Menu/Buttons.cs`), `seralyth_themes.ts` (extracted from `Mods/Settings.cs`) |

The button catalog is generated from Seralyth's `Menu/Buttons.cs` (full upstream catalog: 51 categories,
1904 buttons) and filtered by `scripts/prune-buttons.mjs` to the buttons that are wired on Quest (26 categories,
913 buttons, preserving Seralyth's button text, overlap text, tooltips, action keys and defaults). The theme
names, order and base colors are extracted from Seralyth's `Mods/Settings.cs`. Mod behaviors in `seralyth.ts`
follow the corresponding Seralyth C# mods where the Frida IL2CPP runtime can reproduce them on Quest.

## Frida injector

This distribution includes the official **Frida 17.18.0** `frida-inject` binary for Android ARM64.

| Field | Value |
|---|---|
| Upstream | [frida/frida](https://github.com/frida/frida) |
| Release asset | `frida-inject-17.18.0-android-arm64.xz` |
| Release URL | <https://github.com/frida/frida/releases/tag/17.18.0> |
| Published compressed SHA-256 | `a72de74276d914f6769b8b85f8dd287cbafa4527c42ae1c8dd87b0d23d261391` |
| Bundled uncompressed SHA-256 | `d8ce6fe18db97594d1c7a43be4f8fb405fc76f6a01470df34504bca6461328d0` |
| License | wxWindows Library Licence, Version 3.1 |

The full upstream license text is included at `android/vendor/FRIDA-COPYING.txt`.

## frida-il2cpp-bridge

The package bundles a modified build of [vfsfitvnm/frida-il2cpp-bridge](https://github.com/vfsfitvnm/frida-il2cpp-bridge)
as shipped in the Quest root-menu package this port is modelled on. Its provenance and licensing remain
as described by the original project.

## ii-menu-quest-tag-android packaging

The on-device launcher layout (`run-android.sh`, `android/run-on-device.sh`, `scripts/build-agent.sh`,
`scripts/check.sh`, `android/vendor/` Frida injector) follows the packaging of
`ii-menu-quest-tag-android.zip`, so this package can be installed and launched the same way.
