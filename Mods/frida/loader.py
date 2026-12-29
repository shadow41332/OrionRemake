#!/usr/bin/env python3
"""
Orion Drift Frida Mod Loader v2.0
Null Meridian Interactive

Injects the mod suite into Orion Drift on a rooted Quest.
Includes interactive mod menu for real-time control.

Usage:
  python3 loader.py                    # Attach to running OD + mod menu
  python3 loader.py --spawn            # Launch OD with injection
  python3 loader.py --list             # List running processes
  python3 loader.py --discover         # Discover OD libraries
  python3 loader.py --script custom.js # Use custom hook script
"""

import sys
import os
import time
import argparse
import subprocess
import json
import readline

OD_PACKAGES = [
    "com.AnotherAxiom.A2",
    "com.projectcomp.game",
    "com.anotheraximon.oriondrift",
    "com.anotheraximom.a2",
]

DEFAULT_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "od_bypass.js")

# ANSI colors
C_RESET = "\033[0m"
C_BOLD = "\033[1m"
C_RED = "\033[31m"
C_GREEN = "\033[32m"
C_YELLOW = "\033[33m"
C_CYAN = "\033[36m"
C_ORANGE = "\033[38;5;208m"
C_GRAY = "\033[90m"
C_MAGENTA = "\033[35m"


def banner():
    print(f"""
{C_ORANGE}{C_BOLD}  ╔══════════════════════════════════════╗
  ║   ORION DRIFT MOD SUITE v2.0        ║
  ║   Null Meridian Interactive          ║
  ╚══════════════════════════════════════╝{C_RESET}
""")


def check_frida():
    try:
        import frida
        return frida
    except ImportError:
        print(f"{C_RED}[!] Frida not installed.{C_RESET}")
        print(f"    Run: {C_CYAN}pip3 install frida frida-tools{C_RESET}")
        sys.exit(1)


def check_adb():
    try:
        result = subprocess.run(
            ["adb", "devices"], capture_output=True, text=True, timeout=5
        )
        lines = result.stdout.strip().split("\n")[1:]
        devices = [l.split("\t")[0] for l in lines if "device" in l]
        if not devices:
            print(f"{C_RED}[!] No ADB devices found.{C_RESET}")
            print("    Connect Quest via USB, enable developer mode.")
            sys.exit(1)
        print(f"{C_GREEN}[+] ADB device: {devices[0]}{C_RESET}")
        return devices[0]
    except FileNotFoundError:
        print(f"{C_RED}[!] adb not found. Install android-tools-adb.{C_RESET}")
        sys.exit(1)


def check_frida_server():
    result = subprocess.run(
        ["adb", "shell", "su -c 'ls /data/local/tmp/frida-server* 2>/dev/null'"],
        capture_output=True, text=True, timeout=5
    )
    if "frida-server" not in result.stdout:
        print(f"{C_RED}[!] frida-server not on Quest. Run: ./setup_quest.sh{C_RESET}")
        return False

    result = subprocess.run(
        ["adb", "shell", "su -c 'pidof frida-server'"],
        capture_output=True, text=True, timeout=5
    )
    if not result.stdout.strip():
        print(f"{C_YELLOW}[*] Starting frida-server...{C_RESET}")
        subprocess.Popen(
            ["adb", "shell", "su -c '/data/local/tmp/frida-server -D &'"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        time.sleep(2)
        result = subprocess.run(
            ["adb", "shell", "su -c 'pidof frida-server'"],
            capture_output=True, text=True, timeout=5
        )
        if result.stdout.strip():
            print(f"{C_GREEN}[+] frida-server running (PID: {result.stdout.strip()}){C_RESET}")
            return True
        else:
            print(f"{C_RED}[!] Failed to start frida-server.{C_RESET}")
            return False
    else:
        print(f"{C_GREEN}[+] frida-server running (PID: {result.stdout.strip()}){C_RESET}")
        return True


def find_od_package():
    for pkg in OD_PACKAGES:
        result = subprocess.run(
            ["adb", "shell", f"pm list packages | grep -i '{pkg}'"],
            capture_output=True, text=True, timeout=5
        )
        if result.stdout.strip():
            found = result.stdout.strip().replace("package:", "")
            print(f"{C_GREEN}[+] Found: {found}{C_RESET}")
            return found

    print(f"{C_YELLOW}[*] Searching for OD package...{C_RESET}")
    result = subprocess.run(
        ["adb", "shell", "pm list packages"],
        capture_output=True, text=True, timeout=5
    )
    pkgs = result.stdout.strip().split("\n")
    candidates = [
        p.replace("package:", "")
        for p in pkgs
        if any(kw in p.lower() for kw in ["axiom", "orion", "drift", "comp", "a2"])
    ]
    if candidates:
        print(f"{C_YELLOW}[*] Possible: {candidates}{C_RESET}")
        return candidates[0]
    return None


def list_processes(frida):
    device = frida.get_usb_device(timeout=5)
    print(f"\n{C_CYAN}Device: {device.name}{C_RESET}\n")
    for proc in device.enumerate_processes():
        if any(kw in proc.name.lower() for kw in ["axiom", "orion", "drift", "comp", "a2", "unreal"]):
            print(f"  {C_GREEN}** {proc.pid:6d}  {proc.name}{C_RESET}")


def discover_libraries(frida, package):
    print(f"\n{C_CYAN}[*] Discovering libraries in {package}...{C_RESET}")
    device = frida.get_usb_device(timeout=5)
    try:
        session = device.attach(package)
    except Exception as e:
        print(f"{C_RED}[!] Cannot attach: {e}{C_RESET}")
        return

    script = session.create_script("""
    var mods = Process.enumerateModules().filter(function(m) {
        return m.name.indexOf('ovr') !== -1 || m.name.indexOf('OVR') !== -1 ||
               m.name.indexOf('UE') !== -1 || m.name.indexOf('Unreal') !== -1 ||
               m.name.indexOf('A2') !== -1 || m.name.indexOf('platform') !== -1 ||
               m.size > 10000000;
    }).map(function(m) { return {name: m.name, base: m.base.toString(), size: m.size}; });

    var ovrExports = [];
    ['libovrplatformloader.so','libovrplatform.so','libOVRPlatformLoader.so'].forEach(function(n) {
        try {
            var exp = Process.getModuleByName(n).enumerateExports();
            ovrExports.push({lib: n, exports: exp.map(function(e) { return e.name; })});
        } catch(e) {}
    });

    send({modules: mods, ovr: ovrExports});
    """)

    data = {}
    def on_msg(msg, _):
        nonlocal data
        if msg["type"] == "send":
            data = msg["payload"]
    script.on("message", on_msg)
    script.load()
    time.sleep(2)

    if "modules" in data:
        print(f"\n{C_BOLD}Key Libraries:{C_RESET}")
        for m in data["modules"]:
            mb = m["size"] / (1024 * 1024)
            print(f"  {m['name']:40s} @ {m['base']}  ({mb:.1f} MB)")

    if "ovr" in data:
        for ovr in data["ovr"]:
            print(f"\n{C_BOLD}OVR Exports ({ovr['lib']}):{C_RESET}")
            for name in ovr["exports"][:60]:
                print(f"  {C_GRAY}{name}{C_RESET}")

    session.detach()


def on_message(message, data):
    if message["type"] == "send":
        print(f"{C_GRAY}[FRIDA]{C_RESET} {message['payload']}")
    elif message["type"] == "error":
        print(f"{C_RED}[ERROR] {message['description']}{C_RESET}")


# =========================================================================
# INTERACTIVE MOD MENU
# =========================================================================

MENU_HELP = f"""
{C_ORANGE}{C_BOLD}=== OD MOD MENU ==={C_RESET}

{C_BOLD}Toggles:{C_RESET}
  {C_CYAN}god{C_RESET}          Toggle god mode (invincible)
  {C_CYAN}fly{C_RESET}          Toggle fly mode
  {C_CYAN}noclip{C_RESET}       Toggle noclip (walk through walls)
  {C_CYAN}boost{C_RESET}        Toggle infinite boost
  {C_CYAN}invis{C_RESET}        Toggle invisibility
  {C_CYAN}freeze{C_RESET}       Toggle freeze ball
  {C_CYAN}slowmo [s]{C_RESET}   Toggle slow motion (default 0.5x)

{C_BOLD}Params:{C_RESET}
  {C_CYAN}speed [x]{C_RESET}    Set speed multiplier (e.g. speed 3.0)
  {C_CYAN}gravity [x]{C_RESET}  Set gravity scale (e.g. gravity 0.3)
  {C_CYAN}dft [n]{C_RESET}      Set Driftium amount

{C_BOLD}Admin:{C_RESET}
  {C_CYAN}ball{C_RESET}         Spawn a driftball
  {C_CYAN}noball{C_RESET}       Remove all balls
  {C_CYAN}score [a/b]{C_RESET}  Force goal for team
  {C_CYAN}start{C_RESET}        Force start match
  {C_CYAN}end{C_RESET}          Force end match
  {C_CYAN}time [s]{C_RESET}     Set match timer (seconds)
  {C_CYAN}reset{C_RESET}        Reset arena
  {C_CYAN}yeet [id] [f]{C_RESET} Launch a player
  {C_CYAN}ragdoll [id]{C_RESET} Ragdoll a player
  {C_CYAN}tp [x y z]{C_RESET}   Teleport to coordinates

{C_BOLD}Info:{C_RESET}
  {C_CYAN}status{C_RESET}       Show hook status and mod state
  {C_CYAN}modules{C_RESET}      List loaded libraries
  {C_CYAN}exports [lib]{C_RESET} List exports of a library
  {C_CYAN}scan [str]{C_RESET}   Scan UE5 binary for string
  {C_CYAN}exec [cmd]{C_RESET}   Execute raw UE5 console command

{C_BOLD}Other:{C_RESET}
  {C_CYAN}menu{C_RESET}         Show this menu
  {C_CYAN}quit{C_RESET}         Detach and exit
"""


def run_mod_menu(script_obj):
    rpc = script_obj.exports_sync

    print(MENU_HELP)
    print(f"{C_GREEN}Mod menu active. Type 'menu' for commands.{C_RESET}\n")

    while True:
        try:
            raw = input(f"{C_ORANGE}OD-MOD>{C_RESET} ").strip()
            if not raw:
                continue

            parts = raw.split()
            cmd = parts[0].lower()
            args = parts[1:]

            # Toggles
            if cmd == "god":
                r = rpc.toggle_god_mode()
                state = r.get("godMode", False) if isinstance(r, dict) else r
                print(f"  God Mode: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "fly":
                r = rpc.toggle_fly()
                state = r.get("flyMode", False) if isinstance(r, dict) else r
                print(f"  Fly Mode: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "noclip":
                r = rpc.toggle_noclip()
                state = r.get("noclip", False) if isinstance(r, dict) else r
                print(f"  Noclip: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "boost":
                r = rpc.toggle_infinite_boost()
                state = r.get("infiniteBoost", False) if isinstance(r, dict) else r
                print(f"  Infinite Boost: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "invis":
                r = rpc.toggle_invisible()
                state = r.get("invisible", False) if isinstance(r, dict) else r
                print(f"  Invisible: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "freeze":
                r = rpc.toggle_freeze_ball()
                state = r.get("freezeBall", False) if isinstance(r, dict) else r
                print(f"  Freeze Ball: {C_GREEN if state else C_RED}{state}{C_RESET}")

            elif cmd == "slowmo":
                scale = float(args[0]) if args else 0.5
                r = rpc.toggle_slow_mo(scale)
                if isinstance(r, dict):
                    print(f"  Slow Mo: {C_GREEN if r.get('slowMo') else C_RED}{r.get('slowMo')}{C_RESET} (scale: {r.get('scale', scale)})")
                else:
                    print(f"  Slow Mo toggled")

            # Parameters
            elif cmd == "speed":
                mult = float(args[0]) if args else 1.0
                r = rpc.set_speed(mult)
                print(f"  Speed: {C_CYAN}{mult}x{C_RESET}")

            elif cmd == "gravity":
                scale = float(args[0]) if args else 1.0
                r = rpc.set_gravity(scale)
                print(f"  Gravity: {C_CYAN}{scale}x{C_RESET}")

            elif cmd == "dft":
                amount = int(args[0]) if args else 999999
                r = rpc.set_driftium(amount)
                print(f"  Driftium: {C_CYAN}{amount}{C_RESET}")

            # Admin commands
            elif cmd == "ball":
                print(f"  {rpc.spawn_ball()}")

            elif cmd == "noball":
                print(f"  {rpc.despawn_ball()}")

            elif cmd == "score":
                team = args[0] if args else "a"
                print(f"  {rpc.force_score(team)}")

            elif cmd == "start":
                print(f"  {rpc.force_start_match()}")

            elif cmd == "end":
                print(f"  {rpc.force_end_match()}")

            elif cmd == "time":
                secs = int(args[0]) if args else 300
                print(f"  {rpc.set_time(secs)}")

            elif cmd == "reset":
                print(f"  {rpc.reset_arena()}")

            elif cmd == "yeet":
                target = args[0] if args else "0"
                force = int(args[1]) if len(args) > 1 else 5000
                print(f"  {rpc.yeet_player(target, force)}")

            elif cmd == "ragdoll":
                target = args[0] if args else "0"
                print(f"  {rpc.ragdoll_player(target)}")

            elif cmd == "tp":
                if len(args) >= 3:
                    print(f"  {rpc.teleport(float(args[0]), float(args[1]), float(args[2]))}")
                else:
                    print(f"  {C_RED}Usage: tp x y z{C_RESET}")

            # Info
            elif cmd == "status":
                s = rpc.get_status()
                if isinstance(s, dict):
                    print(f"\n  {C_BOLD}Hook Status:{C_RESET}")
                    for k, v in s.get("hooked", {}).items():
                        color = C_GREEN if v else C_RED
                        print(f"    {k:20s} {color}{v}{C_RESET}")
                    print(f"\n  {C_BOLD}Mod State:{C_RESET}")
                    for k, v in s.get("modState", {}).items():
                        print(f"    {k:20s} {C_CYAN}{v}{C_RESET}")
                    print(f"\n  Uptime: {s.get('uptime', '?')}")
                    print(f"  UE lib found: {s.get('ueLibFound', False)}")
                    print(f"  Console found: {s.get('consoleFound', False)}")
                else:
                    print(f"  {s}")

            elif cmd == "modules":
                mods = rpc.list_modules()
                if isinstance(mods, list):
                    print(f"\n  {C_BOLD}Large Libraries:{C_RESET}")
                    for m in mods:
                        mb = m.get("size", 0) / (1024 * 1024)
                        print(f"    {m['name']:40s} {mb:.1f} MB")
                else:
                    print(f"  {mods}")

            elif cmd == "exports":
                if args:
                    exps = rpc.list_exports(args[0])
                    if isinstance(exps, list):
                        for e in exps[:50]:
                            print(f"    {C_GRAY}{e.get('name', '')}{C_RESET}")
                        if len(exps) > 50:
                            print(f"    ... and {len(exps) - 50} more")
                    else:
                        print(f"  {exps}")
                else:
                    print(f"  {C_RED}Usage: exports libname.so{C_RESET}")

            elif cmd == "scan":
                if args:
                    results = rpc.scan_string(" ".join(args))
                    if isinstance(results, list):
                        print(f"  Found {len(results)} result(s)")
                        for addr in results[:20]:
                            print(f"    {C_GRAY}{addr}{C_RESET}")
                    else:
                        print(f"  {results}")
                else:
                    print(f"  {C_RED}Usage: scan SearchString{C_RESET}")

            elif cmd == "exec":
                if args:
                    r = rpc.exec(" ".join(args))
                    print(f"  Exec result: {r}")
                else:
                    print(f"  {C_RED}Usage: exec <console command>{C_RESET}")

            elif cmd == "menu" or cmd == "help":
                print(MENU_HELP)

            elif cmd in ("quit", "exit", "q"):
                print(f"{C_YELLOW}[*] Detaching...{C_RESET}")
                return

            else:
                print(f"  {C_RED}Unknown command: {cmd}. Type 'menu' for help.{C_RESET}")

        except (ValueError, TypeError) as e:
            print(f"  {C_RED}Bad argument: {e}{C_RESET}")
        except Exception as e:
            if "script has been destroyed" in str(e).lower():
                print(f"\n{C_RED}[!] Game process ended.{C_RESET}")
                return
            print(f"  {C_RED}Error: {e}{C_RESET}")


# =========================================================================
# INJECTION
# =========================================================================

def inject(frida, package, script_path, spawn=False):
    device = frida.get_usb_device(timeout=5)
    print(f"\n{C_CYAN}Device: {device.name}{C_RESET}")

    if not os.path.exists(script_path):
        print(f"{C_RED}[!] Script not found: {script_path}{C_RESET}")
        sys.exit(1)

    with open(script_path, "r") as f:
        script_code = f.read()

    if spawn:
        print(f"{C_YELLOW}[*] Spawning {package}...{C_RESET}")
        pid = device.spawn([package])
        print(f"{C_GREEN}[+] PID: {pid}{C_RESET}")
        session = device.attach(pid)
        script_obj = session.create_script(script_code)
        script_obj.on("message", on_message)
        script_obj.load()
        print(f"{C_YELLOW}[*] Resuming process...{C_RESET}")
        device.resume(pid)
    else:
        print(f"{C_YELLOW}[*] Attaching to {package}...{C_RESET}")
        try:
            session = device.attach(package)
        except Exception as e:
            print(f"{C_RED}[!] Cannot attach: {e}{C_RESET}")
            print(f"    Try {C_CYAN}--spawn{C_RESET} to launch it fresh.")
            sys.exit(1)
        script_obj = session.create_script(script_code)
        script_obj.on("message", on_message)
        script_obj.load()

    print(f"{C_GREEN}[+] Injection successful!{C_RESET}")

    # Wait for hooks to install
    time.sleep(2)

    # Launch interactive mod menu
    try:
        run_mod_menu(script_obj)
    except KeyboardInterrupt:
        print(f"\n{C_YELLOW}[*] Interrupted{C_RESET}")

    print(f"{C_YELLOW}[*] Detaching...{C_RESET}")
    session.detach()
    print(f"{C_GREEN}[+] Done.{C_RESET}")


# =========================================================================
# MAIN
# =========================================================================

def main():
    parser = argparse.ArgumentParser(description="OD Mod Loader - Null Meridian")
    parser.add_argument("--spawn", action="store_true", help="Spawn OD with injection")
    parser.add_argument("--list", action="store_true", help="List processes")
    parser.add_argument("--discover", action="store_true", help="Discover libraries")
    parser.add_argument("--script", default=DEFAULT_SCRIPT, help="Hook script path")
    parser.add_argument("--package", default=None, help="Override package name")
    parser.add_argument("--no-menu", action="store_true", help="Skip mod menu (just inject)")
    parser.add_argument("--skip-server-check", action="store_true")
    args = parser.parse_args()

    banner()

    frida = check_frida()
    check_adb()

    if not args.skip_server_check:
        if not check_frida_server():
            sys.exit(1)

    if args.list:
        list_processes(frida)
        return

    package = args.package or find_od_package()
    if not package:
        print(f"{C_RED}[!] OD not found on device.{C_RESET}")
        sys.exit(1)

    if args.discover:
        discover_libraries(frida, package)
        return

    inject(frida, package, args.script, spawn=args.spawn)


if __name__ == "__main__":
    main()
