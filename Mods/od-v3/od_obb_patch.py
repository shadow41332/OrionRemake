#!/usr/bin/env python3
"""
od_obb_patch.py - Same-size OBB patcher for Orion Drift v1.0.85682
Replaces droppable entries with mod pak containers + zero pad.
OBB stays at exactly 2,782,964,180 bytes.

Usage:
  python3 -I od_obb_patch.py <obb_path> <pak_dir> [--list] [--restore <sidecar>]
"""
import struct, os, sys, shutil, zlib, time

STOCK_SIZE   = 2782964180
VERSION_CODE = 101077954
EOCD_SIG     = b"PK\x05\x06"
CD_SIG       = b"PK\x01\x02"
LH_SIG       = b"PK\x03\x04"
PAD_NAME     = "A2/Content/pad.bin"

# entries safe to drop (spectator web UI, camera docs, replays)
# stage 1: spectator web UI (~22 entries, frees ~3.5MB)
# stage 2: also camera documentation (~94 entries)
# stage 3: also replays and all cameras
DROP_STAGE1 = [
    "Spectator", "spectator", "SpectatorUI", "spectator_ui",
    "WebUI", "webui", "web_ui", "WebView", "webview",
    "A2/Plugins/Web", "A2/Content/Web",
]
DROP_STAGE2 = DROP_STAGE1 + [
    "CamDoc", "camdoc", "Camera/Doc", "camera_doc",
    "CameraDoc", "cameradoc",
]
DROP_STAGE3 = DROP_STAGE2 + [
    "Replay", "replay", "Camera/", "Cameras/",
    "A2/Content/Replay", "A2/Content/Camera",
    "A2/Content/Movies/",
]
DROP_PATTERNS = DROP_STAGE1  # start conservative

def find_eocd(f):
    """Find EOCD record by scanning backward."""
    f.seek(0, 2)
    fsize = f.tell()
    # EOCD is at least 22 bytes, scan last 65557 bytes
    scan_start = max(0, fsize - 65557)
    f.seek(scan_start)
    buf = f.read()
    # find last occurrence of EOCD signature
    pos = buf.rfind(EOCD_SIG)
    if pos < 0:
        raise ValueError("No EOCD found")
    abs_pos = scan_start + pos
    return abs_pos, fsize

def parse_eocd(f, eocd_pos):
    """Parse EOCD record."""
    f.seek(eocd_pos)
    sig = f.read(4)
    assert sig == EOCD_SIG
    disk_num, disk_cd, entries_disk, entries_total = struct.unpack("<HHHH", f.read(8))
    cd_size, cd_offset = struct.unpack("<II", f.read(8))
    comment_len = struct.unpack("<H", f.read(2))[0]
    comment = f.read(comment_len)
    return {
        "entries": entries_total,
        "cd_size": cd_size,
        "cd_offset": cd_offset,
        "comment": comment,
        "comment_len": comment_len,
    }

def parse_central_directory(f, cd_offset, num_entries):
    """Parse all central directory entries."""
    entries = []
    f.seek(cd_offset)
    for _ in range(num_entries):
        pos = f.tell()
        sig = f.read(4)
        if sig != CD_SIG:
            raise ValueError(f"Bad CD sig at {pos}: {sig.hex()}")
        fields = struct.unpack("<HHHHHHIIIHHHHHII", f.read(42))
        ver_made, ver_need, flags, comp, mtime, mdate, crc32, comp_size, uncomp_size, \
            fn_len, extra_len, comment_len, disk_start, int_attr, ext_attr, lh_offset = fields
        name = f.read(fn_len).decode("utf-8", errors="replace")
        extra = f.read(extra_len)
        comment = f.read(comment_len)
        entries.append({
            "name": name,
            "ver_made": ver_made,
            "ver_need": ver_need,
            "flags": flags,
            "compression": comp,
            "mtime": mtime,
            "mdate": mdate,
            "crc32": crc32,
            "comp_size": comp_size,
            "uncomp_size": uncomp_size,
            "fn_len": fn_len,
            "extra": extra,
            "comment": comment,
            "disk_start": disk_start,
            "int_attr": int_attr,
            "ext_attr": ext_attr,
            "lh_offset": lh_offset,
        })
    return entries

def read_local_header(f, offset):
    """Read local file header at offset, return (header_bytes, data_offset, data_size)."""
    f.seek(offset)
    sig = f.read(4)
    assert sig == LH_SIG, f"Bad LH sig at {offset}: {sig.hex()}"
    fields = struct.unpack("<HHHHHIIIHH", f.read(26))
    ver_need, flags, comp, mtime, mdate, crc32, comp_size, uncomp_size, fn_len, extra_len = fields
    # total header size
    hdr_size = 30 + fn_len + extra_len
    data_offset = offset + hdr_size
    data_size = comp_size
    return hdr_size, data_offset, data_size

def entry_total_size(f, entry):
    """Total bytes this entry occupies (local header + data)."""
    hdr_size, _, data_size = read_local_header(f, entry["lh_offset"])
    return hdr_size + data_size

def should_drop(name):
    """Check if entry name matches drop patterns."""
    lower = name.lower()
    for pat in DROP_PATTERNS:
        if pat.lower() in lower:
            return True
    return False

def make_local_header(name, data, compression=0):
    """Build a local file header + data for a stored entry."""
    name_bytes = name.encode("utf-8")
    crc = zlib.crc32(data) & 0xFFFFFFFF
    hdr = LH_SIG
    hdr += struct.pack("<HHHHH", 20, 0, compression, 0, 0)  # ver, flags, comp, mtime, mdate
    hdr += struct.pack("<III", crc, len(data), len(data))     # crc, comp_size, uncomp_size
    hdr += struct.pack("<HH", len(name_bytes), 0)             # fn_len, extra_len
    hdr += name_bytes
    return hdr, crc

def make_cd_entry(name, crc, size, lh_offset, ext_attr=0x81A40000):
    """Build a central directory entry."""
    name_bytes = name.encode("utf-8")
    entry = CD_SIG
    entry += struct.pack("<HHHHH", 0x0314, 20, 0, 0, 0)       # ver_made(Unix 3.0), ver_need, flags, comp, mtime
    entry += struct.pack("<H", 0)                               # mdate
    entry += struct.pack("<III", crc, size, size)               # crc, comp_size, uncomp_size
    entry += struct.pack("<HHH", len(name_bytes), 0, 0)        # fn_len, extra_len, comment_len
    entry += struct.pack("<HH", 0, 0)                           # disk_start, int_attr
    entry += struct.pack("<I", ext_attr)                        # ext_attr
    entry += struct.pack("<I", lh_offset)                       # local header offset
    entry += name_bytes
    return entry

def list_entries(obb_path):
    """List all OBB entries with sizes and drop status."""
    with open(obb_path, "rb") as f:
        eocd_pos, fsize = find_eocd(f)
        eocd = parse_eocd(f, eocd_pos)
        entries = parse_central_directory(f, eocd["cd_offset"], eocd["entries"])

    print(f"OBB: {obb_path}")
    print(f"Size: {fsize:,} bytes (stock: {STOCK_SIZE:,})")
    print(f"Entries: {len(entries)}")
    print(f"CD offset: {eocd['cd_offset']:,}")
    print(f"EOCD comment: {eocd['comment']!r}")
    print()

    total_drop = 0
    drop_count = 0
    print(f"{'DROP':>4}  {'SIZE':>12}  NAME")
    print("-" * 70)
    for e in sorted(entries, key=lambda x: x["lh_offset"]):
        drop = should_drop(e["name"])
        marker = " YES" if drop else "    "
        size = e["comp_size"]
        if drop:
            total_drop += size
            drop_count += 1
        print(f"{marker}  {size:>12,}  {e['name']}")

    print()
    print(f"Droppable: {drop_count} entries, {total_drop:,} bytes of data")
    print(f"(plus local headers, ~{drop_count * 80:,} bytes overhead)")

def patch_obb(obb_path, pak_dir, out_path=None):
    """Patch OBB: drop entries, add mods, pad to stock size."""
    if out_path is None:
        out_path = obb_path

    # collect mod files
    mod_files = []
    for fn in sorted(os.listdir(pak_dir)):
        if fn.endswith((".pak", ".ucas", ".utoc")):
            fpath = os.path.join(pak_dir, fn)
            mod_files.append((fn, fpath, os.path.getsize(fpath)))
    if not mod_files:
        print("[!] No .pak/.ucas/.utoc files in " + pak_dir)
        return False

    mod_total = sum(s for _, _, s in mod_files)
    print(f"[+] {len(mod_files)} mod files, {mod_total:,} bytes total")
    for fn, _, sz in mod_files:
        print(f"    {fn} ({sz:,})")

    # parse OBB
    with open(obb_path, "rb") as f:
        eocd_pos, fsize = find_eocd(f)
        eocd = parse_eocd(f, eocd_pos)
        entries = parse_central_directory(f, eocd["cd_offset"], eocd["entries"])

    stock_cd_offset = eocd["cd_offset"]
    print(f"[+] OBB: {fsize:,} bytes, {len(entries)} entries")
    print(f"    CD at: {stock_cd_offset:,}")

    if fsize != STOCK_SIZE:
        print(f"[!] OBB is not stock size ({STOCK_SIZE:,}). Restore stock first.")
        return False

    # sort entries by position
    entries_sorted = sorted(entries, key=lambda e: e["lh_offset"])

    # need enough space for mods + their local headers + pad header
    need = mod_total + len(mod_files) * 200 + 200

    # try progressive drop stages
    drop = []
    keep = []
    for stage_name, patterns in [("stage1", DROP_STAGE1), ("stage2", DROP_STAGE2), ("stage3", DROP_STAGE3)]:
        drop = []
        keep = []
        for e in entries_sorted:
            name_lower = e["name"].lower()
            matched = any(pat.lower() in name_lower for pat in patterns)
            if matched:
                drop.append(e)
            else:
                keep.append(e)

        if drop:
            with open(obb_path, "rb") as f2:
                freed = sum(entry_total_size(f2, e) for e in drop)
            if freed >= need:
                print(f"[+] {stage_name}: {len(drop)} entries, {freed:,} bytes freed (need {need:,})")
                break
            else:
                print(f"[*] {stage_name}: {len(drop)} entries, {freed:,} bytes (need more)")

    if not drop:
        # fallback: drop largest non-essential entries
        print("[*] No pattern matches. Trying size-based drop...")
        candidates = [e for e in entries_sorted
                      if "/Content/Paks/" not in e["name"]
                      and not e["name"].endswith((".pak", ".ucas", ".utoc", ".sig"))]
        candidates.sort(key=lambda e: e["comp_size"], reverse=True)
        freed = 0
        for c in candidates:
            if freed >= need:
                break
            drop.append(c)
            with open(obb_path, "rb") as f2:
                freed += entry_total_size(f2, c)
        keep = [e for e in entries_sorted if e not in drop]

    if not drop:
        print("[!] Cannot find entries to drop")
        return False

    # calculate freed space
    with open(obb_path, "rb") as f:
        drop_total = 0
        for e in drop:
            drop_total += entry_total_size(f, e)

    print(f"[+] Dropping {len(drop)} entries ({drop_total:,} bytes)")
    for e in drop:
        print(f"    {e['name']} ({e['comp_size']:,})")

    # build mod entry names (under A2/Content/Paks/)
    pak_prefix = "A2/Content/Paks/"
    mod_entries_data = []
    for fn, fpath, sz in mod_files:
        arcname = pak_prefix + fn
        with open(fpath, "rb") as mf:
            data = mf.read()
        hdr, crc = make_local_header(arcname, data)
        mod_entries_data.append({
            "name": arcname,
            "hdr": hdr,
            "data": data,
            "crc": crc,
            "size": sz,
        })

    # calculate new layout
    # kept entries get compacted (no gaps)
    # then mod entries, then pad entry, then CD, then EOCD

    # first, calculate the total bytes of kept entries
    kept_bytes = 0
    with open(obb_path, "rb") as f:
        for e in keep:
            kept_bytes += entry_total_size(f, e)

    mod_bytes = sum(len(m["hdr"]) + len(m["data"]) for m in mod_entries_data)

    # new CD entries
    new_cd_entries = []
    # kept entries (offsets will be rewritten)
    # mod entries
    # pad entry

    # pad entry: fills remaining space in data section
    # data section must end at stock_cd_offset (same CD position)
    # but new CD might be different size, so we need to adjust

    # calculate new CD size
    # each CD entry = 46 + name_len
    new_cd_size = 0
    for e in keep:
        new_cd_size += 46 + len(e["name"].encode("utf-8")) + len(e.get("extra", b"")) + len(e.get("comment", b""))
    for m in mod_entries_data:
        new_cd_size += 46 + len(m["name"].encode("utf-8"))
    # pad entry CD
    new_cd_size += 46 + len(PAD_NAME.encode("utf-8"))

    new_entry_count = len(keep) + len(mod_entries_data) + 1  # +1 for pad

    # EOCD with comment to reach stock size
    # EOCD = 22 bytes + comment
    # total = data_section + new_cd_size + 22 + comment_len = STOCK_SIZE
    # data_section = kept_bytes + mod_bytes + pad_entry_total
    # pad_entry_total = 30 + len(PAD_NAME) + pad_data_len

    pad_hdr_overhead = 30 + len(PAD_NAME.encode("utf-8"))

    # solve for pad_data_len and comment_len
    # kept_bytes + mod_bytes + pad_hdr_overhead + pad_data_len + new_cd_size + 22 + comment_len = STOCK_SIZE
    # we want CD at the same offset: stock_cd_offset
    # so data section = stock_cd_offset
    # kept_bytes + mod_bytes + pad_hdr_overhead + pad_data_len = stock_cd_offset

    pad_data_len = stock_cd_offset - kept_bytes - mod_bytes - pad_hdr_overhead
    if pad_data_len < 0:
        print(f"[!] Mod data too large. Need {-pad_data_len:,} more bytes of droppable space.")
        print(f"    kept={kept_bytes:,} mod={mod_bytes:,} pad_hdr={pad_hdr_overhead}")
        print(f"    target cd_offset={stock_cd_offset:,}")
        return False

    # now calculate EOCD comment to fill the tail
    # actual file end = stock_cd_offset + new_cd_size + 22 + comment_len
    # must equal STOCK_SIZE
    comment_len_needed = STOCK_SIZE - stock_cd_offset - new_cd_size - 22
    if comment_len_needed < 0:
        # CD too big, need to shrink pad to give CD more room
        # move CD earlier: new_cd_offset = STOCK_SIZE - new_cd_size - 22 - min_comment
        min_comment = len(f" {VERSION_CODE}".encode("utf-8"))
        new_cd_offset = STOCK_SIZE - new_cd_size - 22 - min_comment
        pad_data_len = new_cd_offset - kept_bytes - mod_bytes - pad_hdr_overhead
        if pad_data_len < 0:
            print(f"[!] Cannot fit: CD too large and no pad room")
            return False
        comment_len_needed = min_comment
        stock_cd_offset = new_cd_offset  # use adjusted offset
        print(f"[*] Adjusted CD offset to {new_cd_offset:,}")

    # build EOCD comment: space-padded version code
    base_comment = f" {VERSION_CODE}".encode("utf-8")
    if comment_len_needed < len(base_comment):
        eocd_comment = base_comment[:comment_len_needed]
    else:
        eocd_comment = base_comment + b"\x00" * (comment_len_needed - len(base_comment))

    print(f"[+] Layout:")
    print(f"    Kept entries:  {kept_bytes:,} bytes ({len(keep)} entries)")
    print(f"    Mod entries:   {mod_bytes:,} bytes ({len(mod_entries_data)} entries)")
    print(f"    Pad entry:     {pad_hdr_overhead + pad_data_len:,} bytes (data: {pad_data_len:,})")
    print(f"    CD:            {new_cd_size:,} bytes ({new_entry_count} entries)")
    print(f"    EOCD:          {22 + len(eocd_comment):,} bytes")
    total = kept_bytes + mod_bytes + pad_hdr_overhead + pad_data_len + new_cd_size + 22 + len(eocd_comment)
    print(f"    Total:         {total:,} bytes (stock: {STOCK_SIZE:,})")

    if total != STOCK_SIZE:
        print(f"[!] Size mismatch: {total:,} != {STOCK_SIZE:,}")
        return False

    # save sidecar (backup of dropped region)
    sidecar_path = obb_path + ".ORIONOB3"
    if not os.path.exists(sidecar_path):
        print(f"[+] Saving sidecar: {sidecar_path}")
        with open(obb_path, "rb") as f, open(sidecar_path, "wb") as sf:
            # save: magic + stock EOCD + all dropped entry data positions + data
            sf.write(b"ORIONOB3")
            sf.write(struct.pack("<Q", fsize))  # original size
            sf.write(struct.pack("<I", len(drop)))  # drop count
            for e in drop:
                hdr_size, data_off, data_size = read_local_header(f, e["lh_offset"])
                total_entry = hdr_size + data_size
                sf.write(struct.pack("<QI", e["lh_offset"], total_entry))
                f.seek(e["lh_offset"])
                sf.write(f.read(total_entry))
            # save original CD + EOCD
            f.seek(eocd["cd_offset"])
            tail = f.read()
            sf.write(struct.pack("<I", len(tail)))
            sf.write(tail)
        print(f"    Saved {os.path.getsize(sidecar_path):,} bytes")

    # write patched OBB
    tmp_path = obb_path + ".patching"
    print(f"[+] Writing patched OBB...")
    t0 = time.time()

    with open(obb_path, "rb") as src, open(tmp_path, "wb") as dst:
        offset = 0

        # write kept entries (compacted, no gaps)
        for e in keep:
            hdr_size, data_off, data_size = read_local_header(src, e["lh_offset"])
            total_entry = hdr_size + data_size
            e["new_lh_offset"] = offset
            src.seek(e["lh_offset"])
            # copy in chunks
            remaining = total_entry
            while remaining > 0:
                chunk = min(remaining, 1048576)  # 1MB chunks
                dst.write(src.read(chunk))
                remaining -= chunk
            offset += total_entry

        # write mod entries
        for m in mod_entries_data:
            m["lh_offset"] = offset
            dst.write(m["hdr"])
            dst.write(m["data"])
            offset += len(m["hdr"]) + len(m["data"])

        # write pad entry
        pad_lh_offset = offset
        pad_data = b"\x00" * pad_data_len
        pad_crc = zlib.crc32(pad_data) & 0xFFFFFFFF
        pad_hdr, _ = make_local_header(PAD_NAME, pad_data)
        # recalculate with actual crc
        dst.write(pad_hdr)
        dst.write(pad_data)
        offset += len(pad_hdr) + pad_data_len

        assert offset == stock_cd_offset, f"Data section end {offset} != CD offset {stock_cd_offset}"

        # write central directory
        cd_start = offset
        for e in keep:
            name_bytes = e["name"].encode("utf-8")
            entry_data = CD_SIG
            entry_data += struct.pack("<HH", e["ver_made"], e["ver_need"])
            entry_data += struct.pack("<HHH", e["flags"], e["compression"], e["mtime"])
            entry_data += struct.pack("<H", e["mdate"])
            entry_data += struct.pack("<III", e["crc32"], e["comp_size"], e["uncomp_size"])
            entry_data += struct.pack("<HHH", len(name_bytes), len(e["extra"]), len(e["comment"]))
            entry_data += struct.pack("<HH", e["disk_start"], e["int_attr"])
            entry_data += struct.pack("<I", e["ext_attr"])
            entry_data += struct.pack("<I", e["new_lh_offset"])
            entry_data += name_bytes
            entry_data += e["extra"]
            entry_data += e["comment"]
            dst.write(entry_data)

        for m in mod_entries_data:
            dst.write(make_cd_entry(m["name"], m["crc"], m["size"], m["lh_offset"]))

        # pad CD entry
        dst.write(make_cd_entry(PAD_NAME, pad_crc, pad_data_len, pad_lh_offset, 0x81A40000))

        cd_end = dst.tell()
        actual_cd_size = cd_end - cd_start

        # write EOCD
        eocd_data = EOCD_SIG
        eocd_data += struct.pack("<HHHH", 0, 0, new_entry_count, new_entry_count)
        eocd_data += struct.pack("<II", actual_cd_size, cd_start)
        eocd_data += struct.pack("<H", len(eocd_comment))
        eocd_data += eocd_comment
        dst.write(eocd_data)

    elapsed = time.time() - t0
    result_size = os.path.getsize(tmp_path)
    print(f"[+] Written in {elapsed:.1f}s: {result_size:,} bytes")

    if result_size != STOCK_SIZE:
        print(f"[!] Size mismatch! {result_size:,} != {STOCK_SIZE:,}")
        print(f"    Removing bad file")
        os.remove(tmp_path)
        return False

    # verify zip structure
    import zipfile
    try:
        with zipfile.ZipFile(tmp_path, "r") as z:
            bad = z.testzip()
            if bad:
                print(f"[!] Corrupt entry: {bad}")
                os.remove(tmp_path)
                return False
            names = z.namelist()
            mod_found = [n for n in names if n.startswith(pak_prefix)]
            print(f"[+] Valid zip: {len(names)} entries")
            print(f"    Mod entries: {len(mod_found)}")
            for n in mod_found:
                info = z.getinfo(n)
                print(f"      {n} ({info.file_size:,})")
    except Exception as ex:
        print(f"[!] Zip verify failed: {ex}")
        os.remove(tmp_path)
        return False

    # replace original
    if out_path == obb_path:
        os.replace(tmp_path, obb_path)
    else:
        shutil.move(tmp_path, out_path)

    print(f"[+] PATCHED size={result_size} entries={len(names)} added={len(mod_entries_data)} dropped={len(drop)} pad={pad_data_len}")
    return True

def restore_obb(obb_path, sidecar_path=None):
    """Restore stock OBB from sidecar."""
    if sidecar_path is None:
        for ext in (".ORIONOB3", ".ORIONOB2", ".ORIONOB1"):
            p = obb_path + ext
            if os.path.exists(p):
                sidecar_path = p
                break
    if not sidecar_path or not os.path.exists(sidecar_path):
        # check for .original backup
        orig = obb_path + ".original"
        if os.path.exists(orig):
            print(f"[+] Restoring from .original backup")
            shutil.copy2(orig, obb_path)
            print(f"[+] Restored: {os.path.getsize(obb_path):,} bytes")
            return True
        print("[!] No sidecar or backup found")
        return False

    print(f"[+] Restoring from {sidecar_path}")
    with open(sidecar_path, "rb") as sf:
        magic = sf.read(8)
        if magic == b"ORIONOB3":
            orig_size = struct.unpack("<Q", sf.read(8))[0]
            drop_count = struct.unpack("<I", sf.read(4))[0]
            # read dropped entries
            drops = []
            for _ in range(drop_count):
                offset, total = struct.unpack("<QI", sf.read(12))
                data = sf.read(total)
                drops.append((offset, data))
            # read original tail (CD + EOCD)
            tail_len = struct.unpack("<I", sf.read(4))[0]
            tail = sf.read(tail_len)

            # write back
            with open(obb_path, "r+b") as f:
                for offset, data in drops:
                    f.seek(offset)
                    f.write(data)
                # write tail
                f.seek(orig_size - tail_len)
                f.write(tail)
                f.truncate(orig_size)
            print(f"[+] Restored: {os.path.getsize(obb_path):,} bytes")
            return True
        else:
            print(f"[!] Unknown sidecar format: {magic!r}")
            return False

def main():
    args = sys.argv[1:]
    if not args or "--help" in args or "-h" in args:
        print(__doc__)
        sys.exit(0)

    obb_path = args[0]

    if "--list" in args:
        list_entries(obb_path)
        return

    if "--restore" in args:
        idx = args.index("--restore")
        sidecar = args[idx + 1] if idx + 1 < len(args) else None
        restore_obb(obb_path, sidecar)
        return

    if len(args) < 2:
        print("Usage: python3 -I od_obb_patch.py <obb_path> <pak_dir> [--list] [--restore]")
        sys.exit(1)

    pak_dir = args[1]
    if not os.path.isdir(pak_dir):
        print(f"[!] Not a directory: {pak_dir}")
        sys.exit(1)

    ok = patch_obb(obb_path, pak_dir)
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
