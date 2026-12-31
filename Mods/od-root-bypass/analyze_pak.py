#!/usr/bin/env python3 -I
"""
OD Pak Asset Analyzer
Extracts asset paths from the game's IoStore TOC (.utoc) to find
cosmetics, kiosk, inventory, and movement assets for modding.
Runs on Chromebook against the pulled OBB.
"""
import struct, os, sys, zipfile, io, tempfile

OBB_PATH = os.path.expanduser("~/obb_patch_work/main.101077954.com.AnotherAxiom.A2.obb.original")
UTOC_NAME = "A2/Content/Paks/A2-Android_ASTC.utoc"
PAK_NAME = "A2/Content/Paks/A2-Android_ASTC.pak"

KEYWORDS = [
    "cosmetic", "kiosk", "customize", "customization", "inventory",
    "unlock", "equip", "outfit", "skin", "hat", "emote", "badge",
    "speed", "movement", "boost", "sprint", "locomotion", "teleport",
    "voice", "mic", "audio", "moderator", "admin", "role", "nametag",
    "pawn", "character", "player", "vrpawn",
    "menu", "ui", "widget", "hud",
]

def read_fstring(data, offset):
    if offset + 4 > len(data):
        return "", offset
    length = struct.unpack_from("<i", data, offset)[0]
    offset += 4
    if length == 0:
        return "", offset
    if length < 0:
        char_count = -length
        end = offset + char_count * 2
        if end > len(data):
            return "", end
        s = data[offset:end].decode("utf-16-le", errors="replace").rstrip("\x00")
        return s, end
    else:
        end = offset + length
        if end > len(data):
            return "", end
        s = data[offset:end].decode("utf-8", errors="replace").rstrip("\x00")
        return s, end


def parse_utoc_directory(data, dir_offset, dir_size):
    """Parse the IoStore directory index from the utoc."""
    buf = data[dir_offset:dir_offset + dir_size]
    if len(buf) < dir_size:
        print(f"  [!] Directory index truncated: {len(buf)} < {dir_size}")
        return []

    pos = 0
    mount_point, pos = read_fstring(buf, pos)
    print(f"  Mount point: {mount_point!r}")

    # Directory entries
    if pos + 4 > len(buf):
        return []
    num_dirs = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    print(f"  Directory entries: {num_dirs}")

    dirs = []
    for _ in range(num_dirs):
        if pos + 16 > len(buf):
            break
        name_idx, first_child, next_sibling, first_file = struct.unpack_from("<IIII", buf, pos)
        dirs.append((name_idx, first_child, next_sibling, first_file))
        pos += 16

    # File entries
    if pos + 4 > len(buf):
        return []
    num_files = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    print(f"  File entries: {num_files}")

    files = []
    for _ in range(num_files):
        if pos + 12 > len(buf):
            break
        name_idx, next_file, user_data = struct.unpack_from("<III", buf, pos)
        files.append((name_idx, next_file, user_data))
        pos += 12

    # String table
    if pos + 4 > len(buf):
        return []
    num_strings = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    print(f"  String table: {num_strings} entries")

    strings = []
    for _ in range(num_strings):
        s, pos = read_fstring(buf, pos)
        strings.append(s)

    def get_str(idx):
        if 0 <= idx < len(strings):
            return strings[idx]
        return f"<{idx}>"

    # Traverse directory tree to build full paths
    assets = []

    def traverse_files(file_idx, path_prefix):
        idx = file_idx
        sentinel = 0xFFFFFFFF
        visited = set()
        while idx != sentinel and idx < len(files):
            if idx in visited:
                break
            visited.add(idx)
            name_idx, next_file, chunk_idx = files[idx]
            name = get_str(name_idx)
            full_path = path_prefix + name
            assets.append((full_path, chunk_idx))
            idx = next_file

    def traverse_dirs(dir_idx, path_prefix):
        idx = dir_idx
        sentinel = 0xFFFFFFFF
        visited = set()
        while idx != sentinel and idx < len(dirs):
            if idx in visited:
                break
            visited.add(idx)
            name_idx, first_child, next_sibling, first_file = dirs[idx]
            name = get_str(name_idx)
            current_path = path_prefix + name + "/" if name else path_prefix
            traverse_files(first_file, current_path)
            traverse_dirs(first_child, current_path)
            idx = next_sibling

    # Start from root (directory 0)
    if dirs:
        name_idx, first_child, next_sibling, first_file = dirs[0]
        root_name = get_str(name_idx)
        root_path = mount_point
        traverse_files(first_file, root_path)
        traverse_dirs(first_child, root_path)

    return assets


def parse_utoc(data):
    """Parse IoStore TOC header and extract asset list."""
    if len(data) < 144:
        print("[!] UTOC too small")
        return []

    magic = data[0:16]
    expected = b"-==-" * 4
    # Different UE5 versions have different magic
    print(f"  Magic: {magic[:16].hex()}")

    # Parse header fields
    pos = 16
    version = struct.unpack_from("<I", data, pos)[0]; pos += 4
    print(f"  Version: {version}")

    # Skip reserved
    pos += 4  # reserved

    header_size = struct.unpack_from("<I", data, pos)[0]; pos += 4
    entry_count = struct.unpack_from("<I", data, pos)[0]; pos += 4
    compressed_block_count = struct.unpack_from("<I", data, pos)[0]; pos += 4
    compressed_block_entry_size = struct.unpack_from("<I", data, pos)[0]; pos += 4
    compression_method_count = struct.unpack_from("<I", data, pos)[0]; pos += 4
    compression_method_length = struct.unpack_from("<I", data, pos)[0]; pos += 4
    compression_block_size = struct.unpack_from("<I", data, pos)[0]; pos += 4
    directory_index_size = struct.unpack_from("<I", data, pos)[0]; pos += 4
    partition_count = struct.unpack_from("<I", data, pos)[0]; pos += 4

    print(f"  Header size: {header_size}")
    print(f"  Entries: {entry_count}")
    print(f"  Compressed blocks: {compressed_block_count}")
    print(f"  Compressed block entry size: {compressed_block_entry_size}")
    print(f"  Compression methods: {compression_method_count}")
    print(f"  Compression method name length: {compression_method_length}")
    print(f"  Directory index size: {directory_index_size}")
    print(f"  Partitions: {partition_count}")

    # Calculate offsets after header
    chunk_ids_offset = header_size
    chunk_ids_size = entry_count * 12  # FIoChunkId is 12 bytes

    offlen_offset = chunk_ids_offset + chunk_ids_size
    offlen_size = entry_count * 10  # 5 bytes offset + 5 bytes length packed, actually uint64+uint32 = 10? No.
    # Actually FIoOffsetAndLength might be different sizes per version
    # Version 1-2: 10 bytes each (5+5 packed)
    # Version 3+: 10 bytes each
    offlen_size = entry_count * 10

    # Perfect hash seeds (version 3+)
    # Read from header
    pos_after_partition = 16 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4  # 60
    # ContainerId (8 bytes), EncryptionKeyGuid (16 bytes), ContainerFlags (1 byte)
    # Reserved (1+2 bytes), PerfectHashSeedsCount (4 bytes), PartitionSize (8 bytes)
    # TocChunksWithoutPerfectHashCount (4 bytes), padding (48 bytes)
    # This is getting complex, let me try to find the directory index by scanning

    comp_block_offset = offlen_offset + offlen_size
    comp_block_size = compressed_block_count * compressed_block_entry_size

    comp_names_offset = comp_block_offset + comp_block_size
    comp_names_size = compression_method_count * compression_method_length

    dir_index_offset = comp_names_offset + comp_names_size

    # For version 3+, there are perfect hash seeds between entries and directory
    # Try to adjust
    if version >= 3:
        # Read perfect hash seeds count from header
        # It's at header offset 76 (after ContainerId, EncryptionKeyGuid, Flags, Reserved)
        phs_count_offset = 16 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 4 + 8 + 16 + 1 + 1 + 2
        if phs_count_offset + 4 <= len(data):
            perfect_hash_seeds_count = struct.unpack_from("<I", data, phs_count_offset)[0]
            print(f"  Perfect hash seeds: {perfect_hash_seeds_count}")
        else:
            perfect_hash_seeds_count = 0

        # Partition size (8 bytes) and chunks without perfect hash (4 bytes)
        partition_size_offset = phs_count_offset + 4
        if partition_size_offset + 12 <= len(data):
            partition_size = struct.unpack_from("<Q", data, partition_size_offset)[0]
            chunks_without_hash = struct.unpack_from("<I", data, partition_size_offset + 8)[0]
            print(f"  Partition size: {partition_size}")
            print(f"  Chunks without perfect hash: {chunks_without_hash}")
        else:
            chunks_without_hash = 0

        # Perfect hash seeds array comes after chunk metas (after offlen)
        # Actually the layout after header is:
        # 1. ChunkIds (entry_count * 12)
        # 2. ChunkOffsetAndLengths (entry_count * 10)
        # 3. PerfectHashSeeds (perfect_hash_seeds_count * 4) [version 3+]
        # 4. ChunksWithoutPerfectHash (chunks_without_hash * 4) [version 3+]
        # 5. CompressedBlocks
        # 6. CompressionMethodNames
        # 7. DirectoryIndex
        # 8. ChunkMetas

        perfect_hash_size = perfect_hash_seeds_count * 4
        without_hash_size = chunks_without_hash * 4

        comp_block_offset = offlen_offset + offlen_size + perfect_hash_size + without_hash_size
        comp_block_size = compressed_block_count * compressed_block_entry_size
        comp_names_offset = comp_block_offset + comp_block_size
        comp_names_size = compression_method_count * compression_method_length
        dir_index_offset = comp_names_offset + comp_names_size

    print(f"\n  Directory index at offset: {dir_index_offset}")
    print(f"  Directory index size: {directory_index_size}")

    if dir_index_offset + directory_index_size > len(data):
        print(f"  [!] Directory extends past file end ({len(data)})")
        # Try scanning for the mount point string as fallback
        return scan_for_paths(data)

    return parse_utoc_directory(data, dir_index_offset, directory_index_size)


def scan_for_paths(data):
    """Fallback: scan binary for UE5 asset path strings."""
    print("\n  Fallback: scanning for asset paths in binary...")
    paths = set()
    # Look for strings starting with "../../../" (common UE mount point)
    # or containing known path segments
    i = 0
    while i < len(data) - 20:
        # Check for FString length prefix followed by ASCII path
        if i + 4 <= len(data):
            length = struct.unpack_from("<i", data, i)[0]
            if 10 < length < 512:
                end = i + 4 + length
                if end <= len(data):
                    try:
                        s = data[i+4:end].decode("utf-8", errors="strict").rstrip("\x00")
                        if "/" in s and not any(c < " " for c in s if c != "\x00"):
                            if any(seg in s.lower() for seg in ["content", "game", "blueprint", "widget"]):
                                paths.add(s)
                    except (UnicodeDecodeError, ValueError):
                        pass
        i += 1
        if i % 1000000 == 0:
            sys.stdout.write(f"\r  Scanned {i // 1000000}MB / {len(data) // 1000000}MB")
            sys.stdout.flush()
    print()
    return [(p, -1) for p in sorted(paths)]


def try_strings_approach(data):
    """Quick approach: use string scanning for .uasset paths."""
    print("\n=== Quick string scan for asset names ===")
    paths = []
    # Search for null-terminated strings that look like UE paths
    i = 0
    current = bytearray()
    while i < len(data):
        b = data[i]
        if 32 <= b < 127:
            current.append(b)
        else:
            if len(current) > 15:
                s = current.decode("ascii", errors="replace")
                if ("/" in s and
                    any(x in s.lower() for x in ["content/", "game/", ".uasset", ".uexp"])):
                    paths.append(s)
            current = bytearray()
        i += 1
        if i % 2000000 == 0:
            sys.stdout.write(f"\r  Scanned {i // 1000000}MB / {len(data) // 1000000}MB")
            sys.stdout.flush()
    print()
    # Deduplicate
    return sorted(set(paths))


def main():
    print("=" * 60)
    print("  OD Pak Asset Analyzer")
    print("=" * 60)

    if not os.path.exists(OBB_PATH):
        # Try the non-original version
        alt = OBB_PATH.replace(".original", "")
        if os.path.exists(alt):
            print(f"[*] Using patched OBB (no .original found)")
            obb_path = alt
        else:
            print(f"[!] OBB not found at {OBB_PATH}")
            print(f"    Run patch_obb.sh first to pull the OBB, or set OBB_PATH")
            sys.exit(1)
    else:
        obb_path = OBB_PATH

    print(f"[+] OBB: {obb_path}")
    obb_size = os.path.getsize(obb_path)
    print(f"    Size: {obb_size:,} bytes")

    # Extract .utoc from the OBB ZIP
    print(f"\n=== Extracting {UTOC_NAME} ===")
    with zipfile.ZipFile(obb_path, "r") as z:
        names = z.namelist()
        if UTOC_NAME not in names:
            print(f"[!] {UTOC_NAME} not in OBB")
            # List pak-related files
            for n in names:
                if n.endswith((".pak", ".ucas", ".utoc", ".sig")):
                    print(f"    {n}")
            sys.exit(1)

        info = z.getinfo(UTOC_NAME)
        print(f"  Size: {info.file_size:,} bytes")
        utoc_data = z.read(UTOC_NAME)
        print(f"  Extracted: {len(utoc_data):,} bytes")

    # Parse UTOC
    print(f"\n=== Parsing IoStore TOC ===")
    assets = parse_utoc(utoc_data)

    if not assets:
        print("\n[!] UTOC parsing returned no assets. Trying string scan...")
        raw_paths = try_strings_approach(utoc_data)
        if raw_paths:
            print(f"\n  Found {len(raw_paths)} path strings")
            assets = [(p, -1) for p in raw_paths]
        else:
            print("[!] No assets found")
            sys.exit(1)

    # Print results
    print(f"\n{'=' * 60}")
    print(f"  Total assets: {len(assets)}")
    print(f"{'=' * 60}")

    # Save full list
    out_dir = os.path.dirname(obb_path) or "."
    all_path = os.path.join(out_dir, "od_assets_all.txt")
    with open(all_path, "w") as f:
        for path, chunk in sorted(assets):
            f.write(f"{path}\n")
    print(f"\n  Full list: {all_path}")

    # Filter for interesting assets
    print(f"\n=== Mod-relevant assets ===")
    interesting = []
    for path, chunk in sorted(assets):
        lower = path.lower()
        for kw in KEYWORDS:
            if kw in lower:
                interesting.append((path, chunk, kw))
                break

    if interesting:
        match_path = os.path.join(out_dir, "od_assets_modding.txt")
        with open(match_path, "w") as f:
            for path, chunk, kw in interesting:
                line = f"[{kw}] {path}"
                f.write(line + "\n")
                print(f"  {line}")
        print(f"\n  Filtered list: {match_path}")
        print(f"  Matches: {len(interesting)}")
    else:
        print("  No keyword matches found in asset paths.")
        print("  Printing first 50 assets:")
        for path, chunk in sorted(assets)[:50]:
            print(f"    {path}")

    # Summary
    print(f"\n{'=' * 60}")
    print(f"  ANALYSIS COMPLETE")
    print(f"{'=' * 60}")
    print(f"  Total assets:    {len(assets)}")
    print(f"  Mod-relevant:    {len(interesting)}")
    print(f"  Full list:       {all_path}")
    print()
    print("  Next steps:")
    print("  1. Review the mod-relevant assets above")
    print("  2. Identify which assets to override (cosmetics, kiosk, etc)")
    print("  3. Extract those assets from the pak")
    print("  4. Modify and repack into a mod pak")


if __name__ == "__main__":
    main()
