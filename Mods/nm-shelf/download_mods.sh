#!/bin/bash
# NM Mod Shelf - Download mod binaries from kernel-launcher releases
# Run this once after cloning to get the native injectors and payloads
set -e
TAG="[NM-DL]"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PACKS="$SCRIPT_DIR/packs"
REPO="stripesvr/kernel-launcher"
BASE="https://github.com/$REPO/releases/download"

log() { echo "$TAG $1"; }

log "=== Downloading mod binaries from kernel-launcher ==="

download_zip() {
    local GAME="$1"
    local VERSION="$2"
    local DEST="$PACKS/$GAME"
    local URL="$BASE/${GAME}-v${VERSION}/mods-${VERSION}.zip"
    local TMP="/tmp/nm_mod_dl_$GAME.zip"

    log "  $GAME v$VERSION..."
    if curl -sL --max-time 120 -o "$TMP" "$URL" 2>/dev/null; then
        # Extract only the libs/ directory (binaries)
        unzip -o "$TMP" "*/libs/*" -d "$DEST" 2>/dev/null || true
        rm -f "$TMP"
        # Check if we got the files
        if find "$DEST" -name "*_injector" -o -name "*.so" 2>/dev/null | grep -q .; then
            log "    OK"
        else
            log "    WARNING: no binaries extracted"
        fi
    else
        log "    FAILED: download error"
    fi
}

# Download from kernel-launcher releases
download_zip "gorilla-tag" "1.0.3"
download_zip "scary-baboon" "1.0.2"
download_zip "animal-company" "1.0.2"
download_zip "animal-rivals" "1.0.0"
download_zip "lethal-ape" "1.0.0"

log ""
log "=== Done ==="
log "Now run: bash install_nm_shelf.sh"
