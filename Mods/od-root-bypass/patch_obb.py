#!/usr/bin/env python3
"""
OD OBB Patcher v2 - runs on Chromebook, patches Quest OBB remotely.
Only transfers ~3 MB over USB (not the full 2.78 GB OBB).

How it works:
  1. Reads the ZIP end-of-central-directory from the OBB tail
  2. Reads the existing central directory
  3. Builds new ZIP entries for the pak mod files
  4. Pushes the new data (~3 MB) to Quest
  5. Truncates OBB at old central directory, appends new data
  6. Restores file ownership

Usage:
  python3 Mods/od-root-bypass/patch_obb.py
"""

import subprocess, struct, os, sys, zlib, time

OBB = "/sdcard/Android/obb/com.AnotherAxiom.A2/main.101077954.com.AnotherAxiom.A2.obb"
BACKUP = "/sdcard/Android/obb/com.AnotherAxiom.A2/main.101077954.com.AnotherAxiom.A2.obb.backup"
ZIP_PREFIX = "A2/Content/Paks/"
QUEST_TMP = "/data/local/tmp"

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PAK_DIR = os.path.join(SCRIPT_DIR, "everyending")
LOCAL_TMP = "/tmp"


def adb(*args, timeout=30):
    r = subprocess.run(["adb"] + list(args), capture_output=True, timeout=timeout)
    return r

def sh(cmd, timeout=30):
    r = subprocess.run(
        ["adb", "shell", f"su -c '{cmd}'"],
        capture_output=True, timeout=timeout
    )
    return r.stdout.decode("utf-8", errors="replace").strip()

def sh_raw(cmd, timeout=30):
    r = subprocess.run(
        ["adb", "shell", f"su -c '{cmd}'"],
        capture_output=True, timeout=timeout
    )
    return r.stdout

def filesize(path):
    out = sh(f"stat -c %s \"{path}\"")
    return int(out)

def quest_pull(quest_path, local_path, timeout=30):
    r = adb("pull", quest_path, local_path, timeout=timeout)
    if r.returncode != 0:
        raise RuntimeError(f"adb pull failed: {r.stderr.decode()}")

def quest_push(local_path, quest_path, timeout=60):
    r = adb("push", local_path, quest_path, timeout=timeout)
    if r.returncode != 0:
        raise RuntimeError(f"adb push failed: {r.stderr.decode()}")

def quest_read_tail(path, num_bytes):
    """Read the last N bytes of a file on Quest."""
    tmp_q = f"{QUEST_TMP}/_obb_tail"
    tmp_l = f"{LOCAL_TMP}/_obb_tail"
    sh(f"tail -c {num_bytes} \"{path}\" > \"{tmp_q}\"", timeout=60)
    quest_pull(tmp_q, tmp_l)
    sh(f"rm -f \"{tmp_q}\"")
    with open(tmp_l, "rb") as f:
        return f.read()

def quest_read_at(path, offset, length):
    """Read bytes from a specific offset in a file on Quest."""
    tmp_q = f"{QUEST_TMP}/_obb_rd"
    tmp_l = f"{LOCAL_TMP}/_obb_rd"
    bs = 65536
    skip_blocks = offset // bs
    extra = offset % bs
    need_bytes = length + extra
    need_blocks = (need_bytes + bs - 1) // bs
    sh(
        f"dd if=\"{path}\" of=\"{tmp_q}\" bs={bs} skip={skip_blocks} count={need_blocks} 2>/dev/null",
        timeout=120,
    )
    quest_pull(tmp_q, tmp_l)
    sh(f"rm -f \"{tmp_q}\"")
    with open(tmp_l, "rb") as f:
        data = f.read()
    return data[extra : extra + length]


# --- ZIP format helpers ---

def find_eocd(tail_data, file_size, tail_size):
    sig = b"\x50\x4b\x05\x06"
    pos = tail_data.rfind(sig)
    if pos < 0:
        raise RuntimeError("EOCD signature not found in OBB tail")
    abs_offset = file_size - tail_size + pos
    eocd = tail_data[pos:]
    if len(eocd) < 22:
        raise RuntimeError("EOCD record too short")
    fields = struct.unpack_from("<IHHHHIIH", eocd, 0)
    return {
        "offset": abs_offset,
        "entries_this_disk": fields[3],
        "entries_total": fields[4],
        "cd_size": fields[5],
        "cd_offset": fields[6],
        "comment": eocd[22 : 22 + fields[7]] if fields[7] else b"",
    }

def make_local_header(fname_bytes, data, crc):
    hdr = struct.pack(
        "<IHHHHHIIIHH",
        0x04034B50,
        20,
        0,
        0,
        0,
        0x5521,
        crc,
        len(data),
        len(data),
        len(fname_bytes),
        0,
    )
    return hdr + fname_bytes + data

def make_cd_entry(fname_bytes, data_len, crc, local_offset):
    entry = struct.pack(
        "<IHHHHHHIIIHHHHHII",
        0x02014B50,
        20,
        20,
        0,
        0,
        0,
        0x5521,
        crc,
        data_len,
        data_len,
        len(fname_bytes),
        0,
        0,
        0,
        0,
        0x00000020,
        local_offset,
    )
    return entry + fname_bytes

def make_eocd(total_entries, cd_size, cd_offset, comment=b""):
    return struct.pack(
        "<IHHHHIIH",
        0x06054B50,
        0,
        0,
        total_entries,
        total_entries,
        cd_size,
        cd_offset,
        len(comment),
    ) + comment


def main():
    print("=" * 50)
    print("  OD OBB Patcher v2")
    print("  Runs on Chromebook, patches Quest remotely")
    print("=" * 50)

    # --- preflight ---
    r = adb("devices")
    devs = r.stdout.decode()
    if "device" not in devs.split("\n", 1)[-1]:
        print("[!] No Quest connected. Plug it in and authorize adb.")
        sys.exit(1)
    print("[+] Quest connected")

    uid = sh("id")
    if "uid=0" not in uid:
        print("[!] Root not available via su")
        sys.exit(1)
    print("[+] Root OK")

    pak_files = []
    for f in sorted(os.listdir(PAK_DIR)):
        if f.endswith((".pak", ".ucas", ".utoc")):
            pak_files.append((f, os.path.join(PAK_DIR, f)))
    if not pak_files:
        print(f"[!] No pak files in {PAK_DIR}")
        sys.exit(1)
    print(f"[+] {len(pak_files)} pak files to inject:")
    for name, path in pak_files:
        print(f"    {name}  ({os.path.getsize(path):,} bytes)")

    # --- read OBB structure ---
    print("\n=== Reading OBB structure ===")
    size = filesize(OBB)
    print(f"  Size: {size:,} bytes ({size / 1024 / 1024:.1f} MB)")

    tail_len = min(1024, size)
    tail = quest_read_tail(OBB, tail_len)
    eocd = find_eocd(tail, size, tail_len)
    print(f"  EOCD at:       {eocd['offset']:,}")
    print(f"  CD offset:     {eocd['cd_offset']:,}")
    print(f"  CD size:       {eocd['cd_size']:,} bytes")
    print(f"  Total entries: {eocd['entries_total']}")

    print("  Reading central directory...")
    cd_data = quest_read_at(OBB, eocd["cd_offset"], eocd["cd_size"])
    if len(cd_data) < eocd["cd_size"]:
        print(f"  [!] Got {len(cd_data)} bytes, expected {eocd['cd_size']}")
        sys.exit(1)
    print(f"  Got {len(cd_data):,} bytes")

    already = False
    for name, _ in pak_files:
        zname = (ZIP_PREFIX + name).encode("utf-8")
        if zname in cd_data:
            already = True
            print(f"  [!] {ZIP_PREFIX}{name} already in OBB")
    if already:
        ans = input("  Paks already present. Patch again? [y/N] ").strip().lower()
        if ans != "y":
            print("  Aborted.")
            return

    # --- build patch blob ---
    print("\n=== Building patch data ===")
    write_at = eocd["cd_offset"]
    new_local = b""
    new_cd = b""
    count = 0

    for name, path in pak_files:
        zname = (ZIP_PREFIX + name).encode("utf-8")
        with open(path, "rb") as f:
            data = f.read()
        crc = zlib.crc32(data) & 0xFFFFFFFF
        local_off = write_at + len(new_local)
        new_local += make_local_header(zname, data, crc)
        new_cd += make_cd_entry(zname, len(data), crc, local_off)
        count += 1
        print(f"  {ZIP_PREFIX}{name}: {len(data):,} bytes, CRC {crc:08x}")

    new_cd_offset = write_at + len(new_local)
    full_cd = cd_data + new_cd
    full_cd_size = len(full_cd)
    total_entries = eocd["entries_total"] + count
    new_eocd = make_eocd(total_entries, full_cd_size, new_cd_offset, eocd["comment"])

    blob = new_local + full_cd + new_eocd
    expected_size = write_at + len(blob)
    print(f"\n  Patch blob:    {len(blob):,} bytes")
    print(f"  New entries:   {total_entries}")
    print(f"  Expected size: {expected_size:,} bytes")

    # --- backup ---
    print("\n=== Applying patch ===")
    bk = sh(f"ls \"{BACKUP}\" 2>/dev/null")
    if "No such" in bk or not bk:
        print("  Creating backup (2.78 GB, takes about a minute)...")
        sh(f"cp \"{OBB}\" \"{BACKUP}\"", timeout=600)
        bk_size = filesize(BACKUP)
        if bk_size != size:
            print(f"  [!] Backup size mismatch ({bk_size} vs {size})")
            sys.exit(1)
        print("  Backup OK")
    else:
        print("  Backup already exists")

    # --- push blob ---
    blob_local = os.path.join(LOCAL_TMP, "obb_patch_blob.bin")
    blob_quest = f"{QUEST_TMP}/obb_patch_blob.bin"
    with open(blob_local, "wb") as f:
        f.write(blob)
    print(f"  Pushing {len(blob):,} bytes to Quest...")
    quest_push(blob_local, blob_quest)

    # --- truncate + append ---
    print(f"  Truncating OBB to {write_at:,} bytes...")
    trunc_out = sh(f"truncate -s {write_at} \"{OBB}\" 2>&1")
    trunc_size = filesize(OBB)
    if trunc_size != write_at:
        print(f"  [!] Truncate failed (got {trunc_size}, want {write_at})")
        if "not found" in trunc_out.lower():
            print("  truncate command not available on Quest.")
            print("  Trying dd fallback...")
            sh(
                f"dd if=\"{BACKUP}\" of=\"{OBB}\" bs=65536 count={write_at // 65536} 2>/dev/null",
                timeout=600,
            )
            remainder = write_at % 65536
            if remainder:
                done = (write_at // 65536) * 65536
                sh(
                    f"dd if=\"{BACKUP}\" of=\"{OBB}\" bs=1 skip={done} seek={done} count={remainder} conv=notrunc 2>/dev/null",
                    timeout=120,
                )
            trunc_size = filesize(OBB)
            if trunc_size != write_at:
                print(f"  [!] dd fallback also failed ({trunc_size})")
                print("  Restoring backup...")
                sh(f"cp \"{BACKUP}\" \"{OBB}\"", timeout=600)
                sys.exit(1)
        else:
            print("  Restoring backup...")
            sh(f"cp \"{BACKUP}\" \"{OBB}\"", timeout=600)
            sys.exit(1)

    print("  Appending patch data...")
    sh(f"cat \"{blob_quest}\" >> \"{OBB}\"", timeout=120)

    final = filesize(OBB)
    if final != expected_size:
        print(f"  [!] Final size wrong: {final:,} (expected {expected_size:,})")
        print("  Restoring backup...")
        sh(f"cp \"{BACKUP}\" \"{OBB}\"", timeout=600)
        sys.exit(1)

    # --- restore ownership ---
    sh(f"chown u0_a162:ext_obb_rw \"{OBB}\"")
    sh(f"chmod 660 \"{OBB}\"")

    # --- cleanup ---
    sh(f"rm -f \"{blob_quest}\"")
    try:
        os.remove(blob_local)
    except OSError:
        pass

    print(f"\n  SUCCESS!")
    print(f"  Original:  {size:,} bytes")
    print(f"  Patched:   {final:,} bytes")
    print(f"  Added:     {final - size:,} bytes ({count} files)")

    print(f"\n{'=' * 50}")
    print("  OBB patched! Launch OD and test.")
    print("  Every Ending menu: LEFT thumbstick click")
    print()
    print("  To undo: run restore_obb.sh")
    print("  Backup:  " + BACKUP)
    print("=" * 50)


if __name__ == "__main__":
    main()
