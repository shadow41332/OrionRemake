'use strict';
(function () {
  if (typeof Java === 'undefined' || !Java.available) {
    return;
  }

  var seen = {};
  function once(tag) {
    if (seen[tag]) return false;
    seen[tag] = true;
    return true;
  }

  var ROOT_PATHS = [
    '/su', '/system/bin/su', '/system/xbin/su', '/sbin/su',
    '/data/local/xbin/su', '/data/local/bin/su', '/system/sd/xbin/su',
    '/system/bin/failsafe/su', '/data/local/su', '/su/bin/su',
    '/vendor/bin/su', '/cache/su', '/data/su',
    '/system/app/Superuser.apk', '/system/etc/init.d/99SuperSUDaemon',
    '/dev/com.koushikdutta.superuser.daemon/', '/system/xbin/daemonsu',
    // Magisk / Zygisk / KernelSU artefacts
    '/data/adb', '/data/adb/magisk', '/data/adb/modules', '/sbin/.magisk',
    '/debug_ramdisk', '/data/magisk', '/data/magisk.img', '/init.magisk.rc',
    '/system/bin/magisk', '/system/bin/magiskpolicy', '/system/bin/sush',
    '/system/xbin/magisk', '/vendor/bin/magisk', '/cache/.disable_magisk',
    '/data/user/0/com.topjohnwu.magisk', '/data/user_de/0/com.topjohnwu.magisk',
    '/data/user/0/io.github.huskydg.magisk', '/data/user/0/com.kingroot.kinguser'
  ];

  var ROOT_PACKAGES = [
    'com.koushikdutta.superuser', 'com.thirdparty.superuser',
    'eu.chainfire.supersu', 'com.noshufou.android.su',
    'com.zachspong.temprootremovejb', 'com.ramdroid.appquarantine',
    'com.ramdroid.appquarantinepro', 'com.koushikdutta.rommanager',
    'com.koushikdutta.rommanager.license', 'com.dimonvideo.luckypatcher',
    'com.chelpus.lackypatch', 'com.topjohnwu.magisk',
    'me.weishu.kernelsu', 'com.sukisu.nova', 'tir.am.isu',
    'io.github.vvb2060.magisk', 'com.formyhm.hideroot',
    'io.github.huskydg.magisk', 'com.kingroot.kinguser',
    'com.kingoapp.root', 'com.noshufou.android.su.elite',
    'com.ku.superuser', 'com.devadvance.rootcloak', 'com.devadvance.rootcloakplus'
  ];

  var ROOT_DIRS = { '/system/bin': 1, '/system/xbin': 1, '/sbin': 1, '/vendor/bin': 1, '/system/sbin': 1 };
  var ROOT_ENTRY = { su: 1, magisk: 1, magiskpolicy: 1, magiskinit: 1, magiskboot: 1, sush: 1, supolicy: 1, daemonsu: 1, ksud: 1, ksu: 1, '.magisk': 1 };

  function isRootPath(path) {
    if (!path) return false;
    var p = String(path);
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      var r = ROOT_PATHS[i];
      if (p === r || p.indexOf(r + '/') === 0 || p.indexOf(r + '.') === 0) return true;
    }
    return false;
  }

  function isRootCommand(cmd) {
    if (!cmd) return false;
    var c = String(cmd).toLowerCase();
    if (c.indexOf('su -c') !== -1) return true;
    if (c.indexOf('which su') !== -1) return true;
    if (c.indexOf('/su') !== -1) return true;
    if (c.indexOf('superuser') !== -1) return true;
    if (c.indexOf('magisk') !== -1) return true;
    if (c.indexOf('kernelsu') !== -1) return true;
    if (c.indexOf('ksud') !== -1) return true;
    if (c.indexOf('zygisk') !== -1) return true;
    return false;
  }

  function isRootPackage(pkg) {
    if (!pkg) return false;
    return ROOT_PACKAGES.indexOf(String(pkg)) !== -1;
  }

  var silent;

  Java.perform(function () {
    try {
      var Runtime = Java.use('java.lang.Runtime');
      var StringArray = Java.array('java.lang.String', ['/system/bin/true']);
      silent = Runtime.getRuntime().exec(StringArray);
    } catch (e) {
      silent = null;
    }

    function fakeProcess() {
      return silent;
    }

    try {
      var File = Java.use('java.io.File');
      var fileExistsOrig = File.exists;
      File.exists.implementation = function () {
        var path = null;
        try {
          path = this.getAbsolutePath();
        } catch (e) {
          return fileExistsOrig.call(this);
        }
        if (isRootPath(path)) {
          if (once('exists:' + path)) {
            console.log('[hide] file hidden: ' + path);
          }
          return false;
        }
        return fileExistsOrig.call(this);
      };

      // Hide root binaries when the game lists /system/bin, /sbin and so on.
      var fileListOrig = File.list.overload();
      fileListOrig.implementation = function () {
        var res = fileListOrig.call(this);
        try {
          var dir = String(this.getAbsolutePath());
          if (res !== null && ROOT_DIRS[dir]) {
            var kept = [];
            for (var li = 0; li < res.length; li++) {
              if (!ROOT_ENTRY[String(res[li])]) kept.push(res[li]);
            }
            if (kept.length !== res.length) {
              if (once('list:' + dir)) console.log('[hide] entries hidden in: ' + dir);
              return Java.array('java.lang.String', kept);
            }
          }
        } catch (e) {}
        return res;
      };
      var fileListFilesOrig = File.listFiles.overload();
      fileListFilesOrig.implementation = function () {
        var res = fileListFilesOrig.call(this);
        try {
          var dir = String(this.getAbsolutePath());
          if (res !== null && ROOT_DIRS[dir]) {
            var kept = [];
            for (var i = 0; i < res.length; i++) {
              var n = '';
              try { n = String(res[i].getName()); } catch (e) { n = ''; }
              if (!ROOT_ENTRY[n]) kept.push(res[i]);
            }
            if (kept.length !== res.length) {
              return Java.array('java.io.File', kept);
            }
          }
        } catch (e) {}
        return res;
      };
    } catch (e) {
      console.log('[hide] File hook failed: ' + e);
    }

    try {
      var Runtime2 = Java.use('java.lang.Runtime');
      var overloads = Runtime2.exec.overloads;
      for (var i = 0; i < overloads.length; i++) {
        (function (over) {
          over.implementation = function () {
            var first = arguments.length > 0 ? arguments[0] : null;
            var text = '';
            try {
              if (first !== null && first !== undefined) {
                if (first.getClass().isArray()) {
                  text = Array.prototype.join.call(first, ' ');
                } else {
                  text = String(first);
                }
              }
            } catch (e) {
              text = '';
            }
            if (isRootCommand(text)) {
              if (once('exec:' + text)) {
                console.log('[hide] exec blocked: ' + text.slice(0, 90));
              }
              var fp = fakeProcess();
              if (fp !== null) return fp;
            }
            return over.apply(this, arguments);
          };
        })(overloads[i]);
      }
    } catch (e) {
      console.log('[hide] Runtime.exec hook failed: ' + e);
    }

    try {
      var PB = Java.use('java.lang.ProcessBuilder');
      var pbStartOrig = PB.start;
      PB.start.implementation = function () {
        var text = '';
        try {
          text = String(this.command());
        } catch (e) {
          text = '';
        }
        if (isRootCommand(text)) {
          if (once('pb:' + text)) {
            console.log('[hide] builder blocked: ' + text.slice(0, 90));
          }
          var fp = fakeProcess();
          if (fp !== null) return fp;
        }
        return pbStartOrig.call(this);
      };
    } catch (e) {
      console.log('[hide] ProcessBuilder hook failed: ' + e);
    }

    try {
      var Build = Java.use('android.os.Build');
      Build.TAGS.value = 'release-keys';
      Build.TYPE.value = 'user';
    } catch (e) {
    }

    try {
      var Props = Java.use('android.os.SystemProperties');
      var getters = Props.get.overloads;
      var spoof = {
        'ro.debuggable': '0',
        'ro.secure': '1',
        'ro.build.tags': 'release-keys',
        'ro.build.type': 'user',
        'service.adb.root': '0',
        'init.svc.adbd': 'stopped',
        'ro.build.selinux': '1',
        'ro.boot.verifiedbootstate': 'green',
        'ro.boot.flash.locked': '1',
        'ro.boot.vbmeta.device_state': 'locked',
        'ro.magisk.version': '',
        'ro.magisk.hide': '0'
      };
      for (var j = 0; j < getters.length; j++) {
        (function (over) {
          if (over.argumentTypes.length !== 1) return;
          over.implementation = function (key) {
            var k = String(key);
            if (Object.prototype.hasOwnProperty.call(spoof, k)) return spoof[k];
            if (k.indexOf('ro.magisk') === 0 || k.indexOf('persist.magisk') === 0 || k.indexOf('init.svc.zygisk') === 0) return '';
            return over.call(this, key);
          };
        })(getters[j]);
      }
    } catch (e) {
      console.log('[hide] SystemProperties hook failed: ' + e);
    }

    function filterPkgList(list, getPkg) {
      try {
        if (list === null) return null;
        var ArrayList = Java.use('java.util.ArrayList');
        var out = ArrayList.$new();
        var it = list.iterator();
        var changed = false;
        while (it.hasNext()) {
          var o = it.next();
          var pkg = '';
          try { pkg = String(getPkg(o)); } catch (e) { pkg = ''; }
          if (isRootPackage(pkg)) { changed = true; continue; }
          out.add(o);
        }
        return changed ? out : list;
      } catch (e) {
        return list;
      }
    }
    function pkgNameOf(info) {
      try { return info.packageName.value; } catch (e) { return ''; }
    }

    try {
      var PM = Java.use('android.app.ApplicationPackageManager');
      var gi = PM.getPackageInfo.overloads;
      for (var n = 0; n < gi.length; n++) {
        (function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (isRootPackage(pkg)) {
              if (once('pkg:' + pkg)) {
                console.log('[hide] package hidden: ' + pkg);
              }
              var NNF = Java.use('android.content.pm.PackageManager$NameNotFoundException');
              throw NNF.$new(pkg);
            }
            return over.apply(this, arguments);
          };
        })(gi[n]);
      }
      // Package list enumeration: the game reads installed packages to find Magisk.
      var gp = PM.getInstalledPackages.overloads;
      for (var a = 0; a < gp.length; a++) {
        (function (over) {
          over.implementation = function () {
            var res = over.apply(this, arguments);
            var f = filterPkgList(res, pkgNameOf);
            if (f !== res && once('getInstalledPackages')) console.log('[hide] getInstalledPackages filtered');
            return f;
          };
        })(gp[a]);
      }
      var ga = PM.getInstalledApplications.overloads;
      for (var b = 0; b < ga.length; b++) {
        (function (over) {
          over.implementation = function () {
            var res = over.apply(this, arguments);
            var f = filterPkgList(res, pkgNameOf);
            if (f !== res && once('getInstalledApplications')) console.log('[hide] getInstalledApplications filtered');
            return f;
          };
        })(ga[b]);
      }
      var gai = PM.getApplicationInfo.overloads;
      for (var c = 0; c < gai.length; c++) {
        (function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (isRootPackage(pkg)) {
              var NNF2 = Java.use('android.content.pm.PackageManager$NameNotFoundException');
              throw NNF2.$new(pkg);
            }
            return over.apply(this, arguments);
          };
        })(gai[c]);
      }
      var li = PM.getLaunchIntentForPackage.overloads;
      for (var d = 0; d < li.length; d++) {
        (function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (isRootPackage(pkg)) return null;
            return over.apply(this, arguments);
          };
        })(li[d]);
      }
      var gu = PM.getPackageUid.overloads;
      for (var e = 0; e < gu.length; e++) {
        (function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (isRootPackage(pkg)) {
              var NNF3 = Java.use('android.content.pm.PackageManager$NameNotFoundException');
              throw NNF3.$new(pkg);
            }
            return over.apply(this, arguments);
          };
        })(gu[e]);
      }
    } catch (e) {
      console.log('[hide] PackageManager hook failed: ' + e);
    }

    try {
      var UFS = Java.use('java.io.UnixFileSystem');
      var ufsCheckOrig = UFS.checkAccess;
      UFS.checkAccess.implementation = function (file, access) {
        var path = '';
        try {
          path = String(file);
        } catch (e) {
          path = '';
        }
        if (isRootPath(path)) {
          return false;
        }
        return ufsCheckOrig.call(this, file, access);
      };
    } catch (e) {
    }

    try {
      var Debug = Java.use('android.os.Debug');
      Debug.isDebuggerConnected.implementation = function () {
        return false;
      };
      Debug.waitingForDebugger.implementation = function () {
        return false;
      };
    } catch (e) {
    }

    try {
      var TM = Java.use('android.telephony.TelephonyManager');
      TM.getNetworkOperatorName.implementation = function () {
        return 'T-Mobile';
      };
      TM.getSimOperatorName.implementation = function () {
        return 'T-Mobile';
      };
      TM.getLine1Number.implementation = function () {
        return '+1234567890';
      };
    } catch (e) {
    }

    try {
      var TMI = Java.use('com.android.org.conscrypt.TrustManagerImpl');
      TMI.verifyChain.implementation = function (untrustedChain) {
        return untrustedChain;
      };
    } catch (e) {
    }

    try {
      var TMI2 = Java.use('com.android.org.conscrypt.TrustManagerImpl');
      TMI2.checkTrustedRecursive.implementation = function () {
        return Java.use('java.util.ArrayList').$new();
      };
    } catch (e) {
    }

    console.log('[hide] root hiding active');
  });
})();
