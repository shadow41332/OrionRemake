#!/usr/bin/env python3
"""
OD OBB Patcher v3 - Same-size patching (like Patchbay)

The game verifies the OBB at launch: size must match exactly and CRCs
must be correct (bVerifyOBBOnStartUp). So we drop non-essential files
(camera docs, spectator UI, replays) to make room, inject the patch
pak files, then pad the rest with zeros so the total size is unchanged.

Runs on Chromebook. Pulls OBB from Quest, patches locally, pushes back.

Usage:
  python3 Mods/od-root-bypass/patch_obb.py
"""

import subprocess, struct, os, sys, zlib, time, shutil

OBB_QUEST = "/sdcard/Android/obb/com.AnotherAxiom.A2/main.101077954.com.AnotherAxiom.A2.obb"
PAK_PREFIX = "A2/Content/Paks/"
PAD_NAME = "A2/Content/pad.bin"

DROP_STAGES = [
    ("camera documentation", "A2/Content/Scripts/Cameras/Documentation/"),
    ("spectator web UI", "A2/Content/UI/Spectator/"),
    ("replays", "A2/Content/Replays/"),
]

CHUNK = 8 * 1024 * 1024
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PAK_DIR = os.path.join(SCRIPT_DIR, "everyending")
WORK_DIR = os.path.expanduser("~/obb_patch_work")


def adb(*args, timeout=30):
    return subprocess.run(["adb"] + list(args), capture_output=True, timeout=timeout)


def sh(cmd, timeout=30):
    r = subprocess.run(["adb", "shell", f"su -c '{cmd}'"], capture_output=True, timeout=timeout)
    return r.stdout.decode("utf-8", errors="replace").strip()


def read_central(fh, file_size):
    tail_len = min(file_size, 66000)
    fh.seek(file_size - tail_len)
    tail = fh.read(tail_len)
    eocd_pos = -1
    for i in range(tail_len - 22, -1, -1):
        if tail[i:i+4] == b"\x50\x4b\x05\x06":
            eocd_pos = i
            break
    if eocd_pos < 0:
        raise RuntimeError("Not a zip file (no EOCD)")
    count = struct.unpack_from("<H", tail, eocd_pos + 10)[0]
    cd_size = struct.unpack_from("<I", tail, eocd_pos + 12)[0]
    cd_offset = struct.unpack_from("<I", tail, eocd_pos + 16)[0]
    comment_len = struct.unpack_from("<H", tail, eocd_pos + 20)[0]
    comment = tail[eocd_pos + 22 : eocd_pos + 22 + comment_len]
    if count == 0xFFFF or cd_offset == 0xFFFFFFFF:
        raise RuntimeError("Zip64 not supported")
    fh.seek(cd_offset)
    cd = fh.read(cd_size)
    entries = []
    p = 0
    for _ in range(count):
        if struct.unpack_from("<I", cd, p)[0] != 0x02014B50:
            raise RuntimeError("Corrupt central directory")
        made_by = struct.unpack_from("<H", cd, p + 4)[0]
        needed = struct.unpack_from("<H", cd, p + 6)[0]
        flags = struct.unpack_from("<H", cd, p + 8)[0]
        method = struct.unpack_from("<H", cd, p + 10)[0]
        mod_time = struct.unpack_from("<H", cd, p + 12)[0]
        mod_date = struct.unpack_from("<H", cd, p + 14)[0]
        crc = struct.unpack_from("<I", cd, p + 16)[0]
        csize = struct.unpack_from("<I", cd, p + 20)[0]
        usize = struct.unpack_from("<I", cd, p + 24)[0]
        name_len = struct.unpack_from("<H", cd, p + 28)[0]
        extra_len = struct.unpack_from("<H", cd, p + 30)[0]
        comment_l = struct.unpack_from("<H", cd, p + 32)[0]
        int_attr = struct.unpack_from("<H", cd, p + 36)[0]
        ext_attr = struct.unpack_from("<I", cd, p + 38)[0]
        lho = struct.unpack_from("<I", cd, p + 42)[0]
        name = cd[p + 46 : p + 46 + name_len].decode("utf-8")
        entries.append({
            "made_by": made_by, "needed": needed, "flags": flags, "method": method,
            "time": mod_time, "date": mod_date, "crc": crc, "csize": csize, "size": usize,
            "int_attr": int_attr, "ext_attr": ext_attr, "lho": lho, "name": name,
        })
        p += 46 + name_len + extra_len + comment_l
    return entries, comment


def entry_cost(name, data_size):
    name_bytes = len(name.encode("utf-8"))
    return 30 + name_bytes + data_size + 46 + name_bytes


def plan(entries, target_size, patch_files, comment=b""):
    patch_cost = sum(entry_cost(PAK_PREFIX + f[0], f[1]) for f in patch_files)
    pad_overhead = 30 + len(PAD_NAME.encode("utf-8")) + 46 + len(PAD_NAME.encode("utf-8"))
    base_total = sum(entry_cost(e["name"], e["csize"]) for e in entries) + 22 + len(comment)
    slack = target_size - (base_total + patch_cost + pad_overhead)
    dropped = []
    for label, prefix in DROP_STAGES:
        if slack >= 0:
            break
        stage_entries = [e for e in entries if e["name"].startswith(prefix)]
        stage_bytes = sum(entry_cost(e["name"], e["csize"]) for e in stage_entries)
        dropped.append((label, prefix, len(stage_entries), stage_bytes))
        slack += stage_bytes
    return slack >= 0, slack, dropped


def main():
    print("=" * 50)
    print("  OD OBB Patcher v3 (same-size)")
    print("  Drops extras, injects paks, pads to match")
    print("=" * 50)

    # preflight
    r = adb("devices")
    devs = r.stdout.decode()
    if "device" not in devs.split("\n", 1)[-1]:
        print("[!] No Quest connected")
        sys.exit(1)
    print("[+] Quest connected")

    uid = sh("id")
    if "uid=0" not in uid:
        print("[!] No root")
        sys.exit(1)
    print("[+] Root OK")

    pak_files = []
    for f in sorted(os.listdir(PAK_DIR)):
        if f.endswith((".pak", ".ucas", ".utoc")):
            fpath = os.path.join(PAK_DIR, f)
            pak_files.append((f, os.path.getsize(fpath), fpath))
    if not pak_files:
        print(f"[!] No pak files in {PAK_DIR}")
        sys.exit(1)
    print(f"[+] {len(pak_files)} pak files to inject:")
    for name, sz, _ in pak_files:
        print(f"    {name} ({sz:,} bytes)")

    os.makedirs(WORK_DIR, exist_ok=True)
    base_path = os.path.join(WORK_DIR, "main.101077954.com.AnotherAxiom.A2.obb.original")
    out_path = os.path.join(WORK_DIR, "main.101077954.com.AnotherAxiom.A2.obb")

    if not os.path.exists(base_path):
        print("\n=== Pulling OBB from Quest ===")
        print("    ~2.8 GB over USB, expect 3-8 minutes...")
        r = adb("pull", OBB_QUEST, base_path, timeout=600)
        if r.returncode != 0:
            print(f"[!] Pull failed: {r.stderr.decode()}")
            sys.exit(1)
        print("[+] Pull complete")
        print("[+] Original backup saved")
    else:
        print(f"[+] Using existing backup: {base_path}")

    target_size = os.path.getsize(base_path)
    print(f"[+] OBB size: {target_size:,} bytes ({target_size / 1024 / 1024:.1f} MB)")

    # read central directory
    print("\n=== Reading OBB structure ===")
    with open(base_path, "rb") as fh:
        entries, comment = read_central(fh, target_size)
    print(f"  Entries: {len(entries)}")

    # check for existing patches
    patch_names = set(PAK_PREFIX + f[0] for f, _, _ in pak_files)
    existing = [e["name"] for e in entries if e["name"] in patch_names]
    if existing:
        print(f"  [!] Base OBB already contains patch files:")
        for n in existing:
            print(f"      {n}")
        print("  [!] Use an unpatched original OBB")
        sys.exit(1)

    # plan
    ok, slack, dropped = plan(entries, target_size, [(f, sz) for f, sz, _ in pak_files], comment)
    if not ok:
        print(f"  [!] Patches are {(-slack) / 1048576:.1f} MB too large")
        sys.exit(1)

    drop_prefixes = [prefix for _, prefix, _, _ in dropped]
    if dropped:
        print("  Dropping to make room:")
        for label, _, count, freed in dropped:
            print(f"    {label}: {count} files, {freed / 1024:.0f} KB freed")
    print(f"  Padding: {slack:,} bytes")

    kept = [e for e in entries if not any(e["name"].startswith(p) for p in drop_prefixes)]
    print(f"  Keeping {len(kept)} of {len(entries)} entries")

    # build patched OBB
    print("\n=== Building patched OBB ===")
    src = open(base_path, "rb")
    dst = open(out_path, "wb")
    cd_records = []
    pos = 0
    total_data = sum(e["csize"] for e in kept) + sum(sz for _, sz, _ in pak_files) + slack
    done_data = 0

    def write_buf(data):
        nonlocal pos
        dst.write(data)
        pos += len(data)

    def make_local(e, name_bytes):
        return struct.pack(
            "<IHHHHHIIIHH",
            0x04034B50, e["needed"], e["flags"] & ~8, e["method"],
            e["time"], e["date"], e["crc"], e["csize"], e["size"],
            len(name_bytes), 0
        ) + name_bytes

    def add_cd_record(e, offset):
        cd_records.append({**e, "flags": e["flags"] & ~8, "lho": offset})

    for i, e in enumerate(kept):
        name_bytes = e["name"].encode("utf-8")
        add_cd_record(e, pos)
        write_buf(make_local(e, name_bytes))
        # read original data from source file
        src.seek(e["lho"])
        lh = src.read(30)
        if struct.unpack_from("<I", lh, 0)[0] != 0x04034B50:
            raise RuntimeError(f"Corrupt local header for {e['name']}")
        orig_name_len = struct.unpack_from("<H", lh, 26)[0]
        orig_extra_len = struct.unpack_from("<H", lh, 28)[0]
        data_start = e["lho"] + 30 + orig_name_len + orig_extra_len
        src.seek(data_start)
        left = e["csize"]
        while left > 0:
            n = min(left, CHUNK)
            chunk = src.read(n)
            if len(chunk) != n:
                raise RuntimeError(f"Short read for {e['name']}")
            write_buf(chunk)
            left -= n
            done_data += n
        if (i + 1) % 50 == 0:
            pct = done_data / total_data * 100 if total_data else 0
            print(f"  Copied {i + 1}/{len(kept)} entries ({pct:.0f}%)")

    print(f"  Copied all {len(kept)} original entries")

    # add patch pak files
    new_date = ((2026 - 1980) << 9) | (10 << 5) | 17
    for name, sz, fpath in pak_files:
        zip_name = PAK_PREFIX + name
        name_bytes = zip_name.encode("utf-8")
        with open(fpath, "rb") as f:
            data = f.read()
        crc = zlib.crc32(data) & 0xFFFFFFFF
        e = {
            "made_by": 20, "needed": 20, "flags": 0, "method": 0,
            "time": 0, "date": new_date, "crc": crc, "csize": len(data),
            "size": len(data), "int_attr": 0, "ext_attr": 0, "name": zip_name,
        }
        add_cd_record(e, pos)
        write_buf(make_local(e, name_bytes))
        write_buf(data)
        done_data += len(data)
        print(f"  [add] {zip_name} ({len(data):,} bytes, CRC {crc:08x})")

    # add padding entry
    pad_data_size = slack
    if pad_data_size < 0:
        pad_data_size = 0
    name_bytes = PAD_NAME.encode("utf-8")
    pad_crc = 0
    left = pad_data_size
    zeros = bytes(min(CHUNK, max(pad_data_size, 1)))
    tmp_crc = 0
    l = pad_data_size
    while l > 0:
        n = min(l, len(zeros))
        tmp_crc = zlib.crc32(zeros[:n], tmp_crc) & 0xFFFFFFFF
        l -= n
    pad_crc = tmp_crc

    pad_entry = {
        "made_by": 20, "needed": 20, "flags": 0, "method": 0,
        "time": 0, "date": new_date, "crc": pad_crc, "csize": pad_data_size,
        "size": pad_data_size, "int_attr": 0, "ext_attr": 0, "name": PAD_NAME,
    }
    add_cd_record(pad_entry, pos)
    write_buf(make_local(pad_entry, name_bytes))
    left = pad_data_size
    while left > 0:
        n = min(left, len(zeros))
        write_buf(zeros[:n])
        left -= n
    print(f"  [pad] {PAD_NAME} ({pad_data_size:,} bytes)")

    # write central directory
    cd_start = pos
    for e in cd_records:
        name_bytes = e["name"].encode("utf-8")
        rec = struct.pack(
            "<IHHHHHHIIIHHHHHII",
            0x02014B50, e["made_by"], e["needed"], e["flags"], e["method"],
            e["time"], e["date"], e["crc"], e["csize"], e["size"],
            len(name_bytes), 0, 0, 0, e["int_attr"], e["ext_attr"], e["lho"],
        ) + name_bytes
        write_buf(rec)
    cd_size = pos - cd_start

    # write EOCD
    eocd = struct.pack(
        "<IHHHHIIH",
        0x06054B50, 0, 0, len(cd_records), len(cd_records),
        cd_size, cd_start, len(comment),
    ) + comment
    write_buf(eocd)

    src.close()
    dst.close()

    if pos != target_size:
        print(f"\n  [!] Size mismatch: built {pos:,}, expected {target_size:,}")
        print(f"  [!] Difference: {pos - target_size:+,} bytes")
        os.remove(out_path)
        sys.exit(1)

    print(f"\n  Built: {pos:,} bytes (matches original)")

    # verify patch files
    print("\n=== Verifying ===")
    with open(out_path, "rb") as fh:
        v_entries, _ = read_central(fh, pos)
        for name, sz, fpath in pak_files:
            zip_name = PAK_PREFIX + name
            found = [e for e in v_entries if e["name"] == zip_name]
            if not found:
                print(f"  [!] Missing: {zip_name}")
                sys.exit(1)
            e = found[0]
            fh.seek(e["lho"])
            lh = fh.read(30)
            orig_name_len = struct.unpack_from("<H", lh, 26)[0]
            orig_extra_len = struct.unpack_from("<H", lh, 28)[0]
            fh.seek(e["lho"] + 30 + orig_name_len + orig_extra_len)
            data = fh.read(e["csize"])
            actual_crc = zlib.crc32(data) & 0xFFFFFFFF
            if actual_crc != e["crc"]:
                print(f"  [!] CRC mismatch: {zip_name}")
                sys.exit(1)
            print(f"  OK: {zip_name}")
    print(f"  Entries: {len(v_entries)} (was {len(entries)})")

    # push to Quest
    print("\n=== Pushing patched OBB to Quest ===")
    print("    ~2.8 GB over USB, expect 3-8 minutes...")
    r = adb("push", out_path, OBB_QUEST, timeout=600)
    out = (r.stdout + r.stderr).decode()
    print(out.strip().split("\n")[-1] if out.strip() else "")
    if r.returncode != 0:
        print(f"[!] Push failed")
        sys.exit(1)
    print("[+] Push complete")

    # verify size on Quest
    quest_size = int(sh(f"stat -c %s \"{OBB_QUEST}\""))
    if quest_size != target_size:
        print(f"[!] Quest size mismatch: {quest_size:,} vs {target_size:,}")
        sys.exit(1)

    # restore ownership
    sh(f'chown u0_a162:ext_obb_rw "{OBB_QUEST}"')
    sh(f'chmod 660 "{OBB_QUEST}"')

    print(f"\n{'=' * 50}")
    print(f"  OBB patched successfully!")
    print(f"  Size: {target_size:,} bytes (unchanged)")
    print(f"  Entries: {len(v_entries)}")
    if dropped:
        print(f"  Dropped: {sum(c for _, _, c, _ in dropped)} non-essential files")
    print(f"  Added: {len(pak_files)} pak mod files + padding")
    print()
    print("  Launch OD now.")
    print("  Every Ending menu: LEFT thumbstick click")
    print()
    print("  To restore original:")
    print(f"    adb push {base_path} {OBB_QUEST}")
    print("=" * 50)


if __name__ == "__main__":
    main()
