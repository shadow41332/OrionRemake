'use strict';
// NM Root Hide - Java-layer root/Frida detection bypass
// Hides: su, Magisk, KernelSU, Frida files, debugger, root packages
// Native Frida hiding is handled by anti_cheat_kill.js NOPing the detection methods

(function () {
  if (typeof Java === 'undefined' || !Java.available) return;

  var seen = {};
  function once(t) { if (seen[t]) return false; seen[t] = true; return true; }

  var ROOT_PATHS = [
    '/su', '/system/bin/su', '/system/xbin/su', '/sbin/su',
    '/data/local/xbin/su', '/data/local/bin/su', '/system/sd/xbin/su',
    '/system/bin/failsafe/su', '/data/local/su', '/su/bin/su',
    '/vendor/bin/su', '/cache/su', '/data/su',
    '/system/app/Superuser.apk', '/system/etc/init.d/99SuperSUDaemon',
    '/dev/com.koushikdutta.superuser.daemon/', '/system/xbin/daemonsu',
    '/data/adb', '/data/adb/magisk', '/data/adb/modules', '/sbin/.magisk',
    '/debug_ramdisk', '/data/magisk', '/data/magisk.img', '/init.magisk.rc',
    '/system/bin/magisk', '/system/bin/magiskpolicy', '/system/bin/sush',
    '/system/xbin/magisk', '/vendor/bin/magisk', '/cache/.disable_magisk',
    '/data/user/0/com.topjohnwu.magisk', '/data/user_de/0/com.topjohnwu.magisk',
    '/data/user/0/io.github.huskydg.magisk', '/data/user/0/com.kingroot.kinguser',
    '/data/adb/ksu', '/data/adb/ksud', '/data/adb/lspd'
  ];

  var ROOT_PKGS = [
    'com.koushikdutta.superuser', 'com.thirdparty.superuser',
    'eu.chainfire.supersu', 'com.noshufou.android.su',
    'com.topjohnwu.magisk', 'me.weishu.kernelsu', 'com.sukisu.nova',
    'tir.am.isu', 'io.github.vvb2060.magisk', 'com.formyhm.hideroot',
    'io.github.huskydg.magisk', 'com.kingroot.kinguser',
    'com.kingoapp.root', 'com.devadvance.rootcloak',
    'com.devadvance.rootcloakplus', 'com.dimonvideo.luckypatcher',
    'com.chelpus.lackypatch', 'com.zachspong.temprootremovejb',
    'com.ramdroid.appquarantine', 'com.ramdroid.appquarantinepro',
    'com.koushikdutta.rommanager', 'com.koushikdutta.rommanager.license',
    'com.noshufou.android.su.elite', 'com.ku.superuser'
  ];

  var ROOT_DIRS = { '/system/bin': 1, '/system/xbin': 1, '/sbin': 1, '/vendor/bin': 1 };
  var ROOT_ENTRY = { su: 1, magisk: 1, magiskpolicy: 1, magiskinit: 1, magiskboot: 1, sush: 1, supolicy: 1, daemonsu: 1, ksud: 1, ksu: 1, '.magisk': 1 };

  function isRootPath(p) {
    if (!p) return false;
    var s = String(p);
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      var r = ROOT_PATHS[i];
      if (s === r || s.indexOf(r + '/') === 0 || s.indexOf(r + '.') === 0) return true;
    }
    var lower = s.toLowerCase();
    if (lower.indexOf('frida') !== -1 || lower.indexOf('linjector') !== -1) return true;
    if (lower.indexOf('/data/local/tmp/nm_') !== -1) return true;
    return false;
  }

  function isRootCmd(c) {
    if (!c) return false;
    var s = String(c).toLowerCase();
    return s.indexOf('su -c') !== -1 || s.indexOf('which su') !== -1 ||
           s.indexOf('/su') !== -1 || s.indexOf('superuser') !== -1 ||
           s.indexOf('magisk') !== -1 || s.indexOf('kernelsu') !== -1 ||
           s.indexOf('ksud') !== -1 || s.indexOf('zygisk') !== -1 ||
           s.indexOf('frida') !== -1;
  }

  function isRootPkg(p) { return p && ROOT_PKGS.indexOf(String(p)) !== -1; }

  Java.perform(function () {
    var silent;
    try {
      var Rt = Java.use('java.lang.Runtime');
      silent = Rt.getRuntime().exec(Java.array('java.lang.String', ['/system/bin/true']));
    } catch (e) { silent = null; }

    // File.exists
    try {
      var F = Java.use('java.io.File');
      F.exists.implementation = function () {
        try {
          var p = this.getAbsolutePath();
          if (isRootPath(p)) { if (once('e:' + p)) console.log('[nm-hide] file: ' + p); return false; }
        } catch (e) {}
        return this.exists.call(this);
      };
      var origList = F.list.overload();
      origList.implementation = function () {
        var r = origList.call(this);
        try {
          var d = String(this.getAbsolutePath());
          if (r && ROOT_DIRS[d]) {
            var k = [];
            for (var i = 0; i < r.length; i++) if (!ROOT_ENTRY[String(r[i])]) k.push(r[i]);
            if (k.length !== r.length) return Java.array('java.lang.String', k);
          }
        } catch (e) {}
        return r;
      };
    } catch (e) {}

    // Runtime.exec
    try {
      var Rt2 = Java.use('java.lang.Runtime');
      Rt2.exec.overloads.forEach(function (ov) {
        ov.implementation = function () {
          var a = arguments[0], t = '';
          try { t = a && a.getClass().isArray() ? Array.prototype.join.call(a, ' ') : String(a || ''); } catch (e) {}
          if (isRootCmd(t)) { if (once('x:' + t)) console.log('[nm-hide] exec: ' + t.slice(0, 80)); return silent || ov.apply(this, arguments); }
          return ov.apply(this, arguments);
        };
      });
    } catch (e) {}

    // ProcessBuilder.start
    try {
      var PB = Java.use('java.lang.ProcessBuilder');
      PB.start.implementation = function () {
        var t = ''; try { t = String(this.command()); } catch (e) {}
        if (isRootCmd(t)) { if (once('pb:' + t)) console.log('[nm-hide] builder: ' + t.slice(0, 80)); return silent || this.start.call(this); }
        return this.start.call(this);
      };
    } catch (e) {}

    // Build properties
    try {
      var B = Java.use('android.os.Build');
      B.TAGS.value = 'release-keys';
      B.TYPE.value = 'user';
    } catch (e) {}

    // SystemProperties
    try {
      var SP = Java.use('android.os.SystemProperties');
      var spoof = {
        'ro.debuggable': '0', 'ro.secure': '1', 'ro.build.tags': 'release-keys',
        'ro.build.type': 'user', 'service.adb.root': '0', 'init.svc.adbd': 'stopped',
        'ro.build.selinux': '1', 'ro.boot.verifiedbootstate': 'green',
        'ro.boot.flash.locked': '1', 'ro.boot.vbmeta.device_state': 'locked',
        'ro.magisk.version': '', 'ro.magisk.hide': '0'
      };
      SP.get.overloads.forEach(function (ov) {
        if (ov.argumentTypes.length !== 1) return;
        ov.implementation = function (k) {
          var s = String(k);
          if (spoof.hasOwnProperty(s)) return spoof[s];
          if (s.indexOf('ro.magisk') === 0 || s.indexOf('persist.magisk') === 0 || s.indexOf('init.svc.zygisk') === 0) return '';
          return ov.call(this, k);
        };
      });
    } catch (e) {}

    // PackageManager
    try {
      var PM = Java.use('android.app.ApplicationPackageManager');
      PM.getPackageInfo.overloads.forEach(function (ov) {
        ov.implementation = function () {
          var p = arguments.length > 0 ? String(arguments[0]) : '';
          if (isRootPkg(p)) { var NNF = Java.use('android.content.pm.PackageManager$NameNotFoundException'); throw NNF.$new(p); }
          return ov.apply(this, arguments);
        };
      });
      PM.getInstalledPackages.overloads.forEach(function (ov) {
        ov.implementation = function () {
          var r = ov.apply(this, arguments);
          try {
            var AL = Java.use('java.util.ArrayList'), out = AL.$new(), it = r.iterator(), ch = false;
            while (it.hasNext()) { var o = it.next(); try { if (isRootPkg(o.packageName.value)) { ch = true; continue; } } catch (e) {} out.add(o); }
            if (ch) return out;
          } catch (e) {}
          return r;
        };
      });
      PM.getInstalledApplications.overloads.forEach(function (ov) {
        ov.implementation = function () {
          var r = ov.apply(this, arguments);
          try {
            var AL = Java.use('java.util.ArrayList'), out = AL.$new(), it = r.iterator(), ch = false;
            while (it.hasNext()) { var o = it.next(); try { if (isRootPkg(o.packageName.value)) { ch = true; continue; } } catch (e) {} out.add(o); }
            if (ch) return out;
          } catch (e) {}
          return r;
        };
      });
      PM.getApplicationInfo.overloads.forEach(function (ov) {
        ov.implementation = function () {
          var p = arguments.length > 0 ? String(arguments[0]) : '';
          if (isRootPkg(p)) { var NNF = Java.use('android.content.pm.PackageManager$NameNotFoundException'); throw NNF.$new(p); }
          return ov.apply(this, arguments);
        };
      });
    } catch (e) {}

    // UnixFileSystem.checkAccess
    try {
      var UFS = Java.use('java.io.UnixFileSystem');
      UFS.checkAccess.implementation = function (f, a) {
        try { if (isRootPath(String(f))) return false; } catch (e) {}
        return this.checkAccess.call(this, f, a);
      };
    } catch (e) {}

    // Debug
    try {
      var D = Java.use('android.os.Debug');
      D.isDebuggerConnected.implementation = function () { return false; };
      D.waitingForDebugger.implementation = function () { return false; };
    } catch (e) {}

    console.log('[nm-hide] root hiding active');
  });
})();
