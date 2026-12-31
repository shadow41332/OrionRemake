#!/system/bin/sh
# NM Aggressive Root Hide v2
NM_HIDDEN=0
NM_BIND_LIST=""

nm_hide() {
    [ "$NM_HIDDEN" = "1" ] && return

    # Props - fake stock unrooted device
    resetprop ro.debuggable 0 2>/dev/null
    resetprop ro.secure 1 2>/dev/null
    resetprop ro.build.tags release-keys 2>/dev/null
    resetprop ro.build.type user 2>/dev/null
    resetprop ro.build.selinux 1 2>/dev/null
    resetprop ro.boot.vbmeta.device_state locked 2>/dev/null
    resetprop ro.boot.verifiedbootstate green 2>/dev/null
    resetprop ro.boot.flash.locked 1 2>/dev/null
    resetprop ro.boot.veritymode enforcing 2>/dev/null
    resetprop sys.oem_unlock_allowed 0 2>/dev/null
    resetprop --delete init.svc.magisk_service 2>/dev/null
    resetprop --delete init.svc.magisk_pfs 2>/dev/null
    resetprop --delete persist.magisk.hide 2>/dev/null

    # Hide su binaries
    for f in /system/bin/su /system/xbin/su /sbin/su /system/bin/.ext/.su \
             /system/app/Superuser.apk /system/etc/.installed_su_daemon; do
        [ -e "$f" ] && mount --bind /dev/null "$f" 2>/dev/null && NM_BIND_LIST="$NM_BIND_LIST $f"
    done

    # Hide Magisk dirs/bins
    mkdir -p /dev/.nm_empty 2>/dev/null
    for f in /sbin/magisk /sbin/magiskinit /data/adb/magisk /data/adb/modules /sbin/.magisk; do
        if [ -d "$f" ]; then
            mount --bind /dev/.nm_empty "$f" 2>/dev/null && NM_BIND_LIST="$NM_BIND_LIST $f"
        elif [ -e "$f" ]; then
            mount --bind /dev/null "$f" 2>/dev/null && NM_BIND_LIST="$NM_BIND_LIST $f"
        fi
    done

    # Hide busybox
    for f in /system/bin/busybox /system/xbin/busybox /sbin/busybox; do
        [ -e "$f" ] && mount --bind /dev/null "$f" 2>/dev/null && NM_BIND_LIST="$NM_BIND_LIST $f"
    done

    # Hide root manager packages from pm list
    for pkg in com.topjohnwu.magisk io.github.vvb2060.magisk me.weishu.kernelsu \
               com.noshufou.android.su eu.chainfire.supersu; do
        pm hide "$pkg" 2>/dev/null
    done

    NM_HIDDEN=1
}

nm_unhide() {
    [ "$NM_HIDDEN" = "0" ] && return
    for m in $NM_BIND_LIST; do umount -l "$m" 2>/dev/null; done
    for pkg in com.topjohnwu.magisk io.github.vvb2060.magisk; do pm unhide "$pkg" 2>/dev/null; done
    rmdir /dev/.nm_empty 2>/dev/null
    NM_BIND_LIST=""
    NM_HIDDEN=0
}

trap nm_unhide EXIT
