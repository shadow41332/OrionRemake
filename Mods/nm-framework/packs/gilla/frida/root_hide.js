'use strict';
// NM Root Hide - Frida Java-layer root/Frida detection bypass
// Hides: su, Magisk, KernelSU, Frida, debugger, root packages
// + Native-level Frida self-hiding (maps, threads, files)

// ============================================================
// NATIVE FRIDA HIDE (runs immediately, before Java.perform)
// ============================================================
(function () {
  var FRIDA_STRINGS = ['frida', 'gadget', 'gum-js-loop', 'gmain', 'gdbus',
    'linjector', 'pool-frida', 'frida-agent', 're.frida.server',
    'frida-inject', 'frida-server', 'gum-interceptor', 'gum-stalker',
    'frida-helper', 'frida_agent', 'libfrida', 'frida-gadget'];

  function isFridaLine(line) {
    var lower = line.toLowerCase();
    for (var i = 0; i < FRIDA_STRINGS.length; i++) {
      if (lower.indexOf(FRIDA_STRINGS[i]) !== -1) return true;
    }
    return false;
  }

  // Track file descriptors that point to sensitive /proc files
  var sensitiveOpenFds = {};
  var sensitiveFILEs = {};

  // Hook open/openat to track fds for /proc/self/maps
  try {
    ['open', 'openat'].forEach(function (fname) {
      var addr = Module.findExportByName('libc.so', fname);
      if (!addr) return;
      Interceptor.attach(addr, {
        onEnter: function (args) {
          var pathArg = fname === 'openat' ? args[1] : args[0];
          if (!pathArg.isNull()) this.path = pathArg.readCString();
        },
        onLeave: function (retval) {
          var fd = retval.toInt32();
          if (fd < 0 || !this.path) return;
          var p = this.path;
          if (p.indexOf('/proc/self/maps') !== -1 || p.indexOf('/proc/self/smaps') !== -1 ||
              p.indexOf('/proc/self/mountinfo') !== -1 || p.indexOf('/proc/self/mounts') !== -1) {
            sensitiveOpenFds[fd] = true;
          }
        }
      });
    });
  } catch (e) {}

  // Hook read() to filter frida lines from sensitive fds
  try {
    var readAddr = Module.findExportByName('libc.so', 'read');
    if (readAddr) {
      Interceptor.attach(readAddr, {
        onEnter: function (args) {
          this.fd = args[0].toInt32();
          this.buf = args[1];
          this.size = args[2].toInt32();
        },
        onLeave: function (retval) {
          var n = retval.toInt32();
          if (n <= 0 || !sensitiveOpenFds[this.fd]) return;
          try {
            var content = this.buf.readCString();
            if (!content || !isFridaLine(content)) return;
            // Filter out frida lines
            var lines = content.split('\n');
            var clean = [];
            for (var i = 0; i < lines.length; i++) {
              if (!isFridaLine(lines[i])) clean.push(lines[i]);
            }
            var result = clean.join('\n');
            this.buf.writeUtf8String(result);
            retval.replace(ptr(result.length));
          } catch (e) {}
        }
      });
    }
  } catch (e) {}

  // Hook fopen + fgets for FILE*-based reads
  try {
    var fopenPtr = Module.findExportByName('libc.so', 'fopen');
    var fgetsPtr = Module.findExportByName('libc.so', 'fgets');
    if (fopenPtr && fgetsPtr) {
      Interceptor.attach(fopenPtr, {
        onEnter: function (args) { this.path = args[0].readCString(); },
        onLeave: function (retval) {
          if (retval.isNull()) return;
          var p = this.path;
          if (p && (p.indexOf('/proc/self/maps') !== -1 || p.indexOf('/proc/self/smaps') !== -1 ||
              p.indexOf('/proc/self/mountinfo') !== -1)) {
            sensitiveFILEs[retval.toString()] = true;
          }
        }
      });
      Interceptor.attach(fgetsPtr, {
        onEnter: function (args) { this.buf = args[0]; this.fp = args[2]; },
        onLeave: function (retval) {
          if (retval.isNull()) return;
          if (sensitiveFILEs[this.fp.toString()]) {
            var line = this.buf.readCString();
            if (line && isFridaLine(line)) {
              this.buf.writeUtf8String('');
              retval.replace(ptr(0));
            }
          }
        }
      });
    }
  } catch (e) {}

  // Hook openat to hide /proc/self/task/*/comm containing frida thread names
  try {
    var readPtr = Module.findExportByName('libc.so', 'read');
    var openatPtr = Module.findExportByName('libc.so', 'openat');
    var commFds = {};
    if (openatPtr) {
      Interceptor.attach(openatPtr, {
        onEnter: function (args) {
          this.path = args[1].readCString();
        },
        onLeave: function (retval) {
          var p = this.path;
          if (p && p.indexOf('/task/') !== -1 && p.indexOf('/comm') !== -1) {
            commFds[retval.toInt32()] = true;
          }
        }
      });
    }
    if (readPtr) {
      Interceptor.attach(readPtr, {
        onEnter: function (args) { this.fd = args[0].toInt32(); this.buf = args[1]; },
        onLeave: function (retval) {
          if (commFds[this.fd] && retval.toInt32() > 0) {
            var name = this.buf.readCString();
            if (name && isFridaLine(name)) {
              this.buf.writeUtf8String('Thread-' + this.fd + '\n');
            }
          }
        }
      });
    }
  } catch (e) {}

  // Block connect() to Frida ports 27042/27043
  try {
    var connectPtr = Module.findExportByName('libc.so', 'connect');
    if (connectPtr) {
      Interceptor.attach(connectPtr, {
        onEnter: function (args) {
          var sockaddr = args[1];
          var family = sockaddr.readU16();
          if (family === 2) { // AF_INET
            var port = (sockaddr.add(2).readU8() << 8) | sockaddr.add(3).readU8();
            if (port === 27042 || port === 27043) {
              this.block = true;
            }
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(ptr(-1));
        }
      });
    }
  } catch (e) {}

  // Hide Frida files from access/stat
  try {
    var FRIDA_PATHS = ['/data/local/tmp/frida', '/data/local/tmp/re.frida',
      '/data/local/tmp/frida-server', '/data/local/tmp/linjector'];
    var accessPtr = Module.findExportByName('libc.so', 'access');
    if (accessPtr) {
      Interceptor.attach(accessPtr, {
        onEnter: function (args) {
          var p = args[0].readCString();
          if (p) {
            var lower = p.toLowerCase();
            for (var i = 0; i < FRIDA_PATHS.length; i++) {
              if (lower.indexOf(FRIDA_PATHS[i]) !== -1) {
                this.block = true;
                break;
              }
            }
            if (lower.indexOf('frida') !== -1) this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(ptr(-1));
        }
      });
    }
  } catch (e) {}

  console.log('[nm-hide] native frida hiding active');
})();

// ============================================================
// JAVA ROOT HIDE
// ============================================================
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

  var FRIDA_PATHS = [
    '/data/local/tmp/frida', '/data/local/tmp/re.frida.server',
    '/data/local/tmp/frida-server', '/data/local/tmp/linjector',
    '/data/local/tmp/app_process64', '/data/local/tmp/nm_gilla',
    '/data/local/tmp/nm_packs'
  ];

  function isRootPath(p) {
    if (!p) return false;
    var s = String(p);
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      var r = ROOT_PATHS[i];
      if (s === r || s.indexOf(r + '/') === 0 || s.indexOf(r + '.') === 0) return true;
    }
    // Frida-specific paths
    var lower = s.toLowerCase();
    if (lower.indexOf('frida') !== -1 || lower.indexOf('linjector') !== -1) return true;
    for (var j = 0; j < FRIDA_PATHS.length; j++) {
      if (s.indexOf(FRIDA_PATHS[j]) === 0) return true;
    }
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
      // File.list - filter root entries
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

    // Runtime.exec - block root commands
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

    // PackageManager - hide root packages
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
