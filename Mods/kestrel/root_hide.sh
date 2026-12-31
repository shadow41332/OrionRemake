#!/system/bin/sh
# NM Root Hide - mount-based root concealment
# Source this before launching a game: . /path/to/root_hide.sh
# Call nm_hide before launch, nm_unhide after injection

NM_HIDDEN=0
NM_MOUNTS=""

nm_hide() {
    [ "$NM_HIDDEN" = "1" ] && return
    
    # Hide su binaries
    for f in /system/bin/su /system/xbin/su /sbin/su /sbin/magisk /sbin/magiskinit; do
        if [ -e "$f" ]; then
            mount --bind /dev/null "$f" 2>/dev/null && NM_MOUNTS="$NM_MOUNTS $f"
        fi
    done
    
    # Hide Magisk data directories
    for d in /data/adb/magisk /data/adb/modules; do
        if [ -d "$d" ]; then
            mkdir -p /dev/nm_empty 2>/dev/null
            mount --bind /dev/nm_empty "$d" 2>/dev/null && NM_MOUNTS="$NM_MOUNTS $d"
        fi
    done
    
    # Hide Magisk from /proc mounts view (fake props)
    resetprop ro.debuggable 0 2>/dev/null
    resetprop ro.secure 1 2>/dev/null
    resetprop ro.build.tags release-keys 2>/dev/null
    resetprop ro.build.selinux 1 2>/dev/null
    
    NM_HIDDEN=1
}

nm_unhide() {
    [ "$NM_HIDDEN" = "0" ] && return
    
    # Reverse order unmount
    for m in $NM_MOUNTS; do
        umount -l "$m" 2>/dev/null
    done
    
    rmdir /dev/nm_empty 2>/dev/null
    NM_MOUNTS=""
    NM_HIDDEN=0
}

# Trap to always clean up
trap nm_unhide EXIT
