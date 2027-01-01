'use strict';
(function () {
  var TAG = '[nm-anti]';
  console.log(TAG + ' NM Anti-Cheat Kill v4.0 (Frida 17.x, build 526036)');

  var ROOT_PATHS = [
    '/su', '/system/bin/su', '/system/xbin/su', '/sbin/su',
    '/data/local/xbin/su', '/data/local/bin/su', '/system/sd/xbin/su',
    '/system/bin/failsafe/su', '/data/local/su', '/su/bin/su',
    '/vendor/bin/su', '/cache/su', '/data/su',
    '/system/app/Superuser.apk', '/system/etc/init.d/99SuperSUDaemon',
    '/dev/com.koushikdutta.superuser.daemon', '/system/xbin/daemonsu',
    '/data/adb/magisk', '/data/adb/modules', '/sbin/.magisk',
    '/debug_ramdisk', '/data/magisk', '/data/magisk.img', '/init.magisk.rc',
    '/system/bin/magisk', '/system/bin/magiskpolicy', '/system/bin/sush',
    '/system/xbin/magisk', '/vendor/bin/magisk', '/cache/.disable_magisk',
    '/data/user/0/com.topjohnwu.magisk', '/data/user_de/0/com.topjohnwu.magisk',
    '/data/user/0/io.github.huskydg.magisk', '/data/user/0/com.kingroot.kinguser',
    '/data/adb/ksu', '/data/adb/ksud', '/data/adb/ap',
    '/data/adb/su', '/data/adb/sukisu'
  ];

  function isRootPath(path) {
    if (!path) return false;
    var p = String(path);
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      if (p === ROOT_PATHS[i] || p.indexOf(ROOT_PATHS[i] + '/') !== -1) return true;
    }
    if (p.indexOf('magisk') !== -1 || p.indexOf('supersu') !== -1 ||
        p.indexOf('superuser') !== -1 || p.indexOf('/su') !== -1 ||
        p.indexOf('frida') !== -1 || p.indexOf('xposed') !== -1) {
      if (p.indexOf('/data/adb/gilla') === -1 && p.indexOf('/data/adb/crimson') === -1) {
        return true;
      }
    }
    return false;
  }

  function isRootMount(line) {
    if (!line) return false;
    var l = String(line);
    return l.indexOf('magisk') !== -1 || l.indexOf('/sbin/.magisk') !== -1 ||
           l.indexOf('KSU') !== -1 || l.indexOf('kernelsu') !== -1 ||
           l.indexOf('sukisu') !== -1;
  }

  function isRootMap(line) {
    if (!line) return false;
    var l = String(line);
    return l.indexOf('magisk') !== -1 || l.indexOf('frida') !== -1 ||
           l.indexOf('xposed') !== -1 || l.indexOf('riru') !== -1 ||
           l.indexOf('zygisk') !== -1 || l.indexOf('lsposed') !== -1;
  }

  function resolveExport(modName, symName) {
    try {
      var m = Process.findModuleByName(modName);
      if (m) return m.getExportByName(symName);
    } catch (e) {}
    try {
      return Module.getExportByName(symName);
    } catch (e) {}
    return null;
  }

  var libc = Process.findModuleByName('libc.so');
  if (!libc) {
    console.log(TAG + ' libc.so not found, cannot hook native');
    return;
  }
  console.log(TAG + ' libc.so at ' + libc.base);

  var accessAddr = null;
  var openAddr = null;
  var fopenAddr = null;
  var statAddr = null;
  var lstatAddr = null;
  var readlinkAddr = null;
  var fgetsAddr = null;
  var strstrAddr = null;
  var openatAddr = null;

  try { accessAddr = libc.getExportByName('access'); } catch (e) {}
  try { openAddr = libc.getExportByName('open'); } catch (e) {}
  try { fopenAddr = libc.getExportByName('fopen'); } catch (e) {}
  try { statAddr = libc.getExportByName('__xstat64') || libc.getExportByName('stat'); } catch (e) {}
  try { statAddr = statAddr || libc.getExportByName('stat'); } catch (e) {}
  try { lstatAddr = libc.getExportByName('lstat'); } catch (e) {}
  try { readlinkAddr = libc.getExportByName('readlink'); } catch (e) {}
  try { fgetsAddr = libc.getExportByName('fgets'); } catch (e) {}
  try { strstrAddr = libc.getExportByName('strstr'); } catch (e) {}
  try { openatAddr = libc.getExportByName('openat'); } catch (e) {}

  var hookCount = 0;
  var seen = {};
  function logOnce(key, msg) {
    if (seen[key]) return;
    seen[key] = true;
    console.log(TAG + ' ' + msg);
  }

  if (accessAddr) {
    try {
      Interceptor.attach(accessAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('access:' + path, 'access hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' access hook failed: ' + e);
    }
  }

  if (openAddr) {
    try {
      Interceptor.attach(openAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('open:' + path, 'open hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' open hook failed: ' + e);
    }
  }

  if (openatAddr) {
    try {
      Interceptor.attach(openatAddr, {
        onEnter: function (args) {
          var path = args[1].readUtf8String();
          if (isRootPath(path)) {
            logOnce('openat:' + path, 'openat hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' openat hook failed: ' + e);
    }
  }

  if (fopenAddr) {
    try {
      Interceptor.attach(fopenAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('fopen:' + path, 'fopen hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(ptr(0));
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' fopen hook failed: ' + e);
    }
  }

  if (statAddr) {
    try {
      Interceptor.attach(statAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('stat:' + path, 'stat hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' stat hook failed: ' + e);
    }
  }

  if (lstatAddr) {
    try {
      Interceptor.attach(lstatAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('lstat:' + path, 'lstat hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' lstat hook failed: ' + e);
    }
  }

  if (readlinkAddr) {
    try {
      Interceptor.attach(readlinkAddr, {
        onEnter: function (args) {
          var path = args[0].readUtf8String();
          if (isRootPath(path)) {
            logOnce('readlink:' + path, 'readlink hidden: ' + path);
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(-1);
        }
      });
      hookCount++;
    } catch (e) {}
  }

  if (fgetsAddr) {
    try {
      Interceptor.attach(fgetsAddr, {
        onEnter: function (args) {
          this.buf = args[0];
        },
        onLeave: function (retval) {
          if (retval.isNull()) return;
          try {
            var line = this.buf.readUtf8String();
            if (isRootMount(line) || isRootMap(line)) {
              logOnce('fgets', 'fgets line filtered (magisk/frida ref)');
              this.buf.writeUtf8String('');
              retval.replace(ptr(0));
            }
          } catch (e) {}
        }
      });
      hookCount++;
    } catch (e) {
      console.log(TAG + ' fgets hook failed: ' + e);
    }
  }

  if (strstrAddr) {
    try {
      Interceptor.attach(strstrAddr, {
        onEnter: function (args) {
          try {
            var needle = args[1].readUtf8String();
            if (needle && (needle.indexOf('magisk') !== -1 || needle === 'su' ||
                needle.indexOf('supersu') !== -1 || needle.indexOf('frida') !== -1 ||
                needle.indexOf('xposed') !== -1 || needle.indexOf('zygisk') !== -1)) {
              logOnce('strstr:' + needle, 'strstr blocked: ' + needle);
              this.block = true;
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(ptr(0));
        }
      });
      hookCount++;
    } catch (e) {}
  }

  console.log(TAG + ' native hooks installed: ' + hookCount);

  var sysPropGetAddr = null;
  try {
    var libcutils = Process.findModuleByName('libcutils.so');
    if (libcutils) sysPropGetAddr = libcutils.getExportByName('__system_property_get');
  } catch (e) {}
  if (!sysPropGetAddr) {
    try { sysPropGetAddr = libc.getExportByName('__system_property_get'); } catch (e) {}
  }

  if (sysPropGetAddr) {
    var PROP_SPOOFS = {
      'ro.debuggable': '0',
      'ro.secure': '1',
      'ro.build.tags': 'release-keys',
      'ro.build.type': 'user',
      'service.adb.root': '0',
      'ro.boot.verifiedbootstate': 'green',
      'ro.boot.flash.locked': '1',
      'ro.boot.vbmeta.device_state': 'locked'
    };
    try {
      Interceptor.attach(sysPropGetAddr, {
        onEnter: function (args) {
          this.name = args[0].readUtf8String();
          this.valueBuf = args[1];
        },
        onLeave: function (retval) {
          var name = this.name;
          if (!name) return;
          if (PROP_SPOOFS[name] !== undefined) {
            this.valueBuf.writeUtf8String(PROP_SPOOFS[name]);
            logOnce('prop:' + name, 'prop spoofed: ' + name);
          } else if (name.indexOf('ro.magisk') === 0 || name.indexOf('persist.magisk') === 0 ||
                     name.indexOf('init.svc.zygisk') === 0) {
            this.valueBuf.writeUtf8String('');
            logOnce('prop:' + name, 'prop cleared: ' + name);
          }
        }
      });
      console.log(TAG + ' __system_property_get hooked');
    } catch (e) {
      console.log(TAG + ' prop hook failed: ' + e);
    }
  }

  var ptraceAddr = null;
  try { ptraceAddr = libc.getExportByName('ptrace'); } catch (e) {}
  if (ptraceAddr) {
    try {
      Interceptor.attach(ptraceAddr, {
        onEnter: function (args) {
          var req = args[0].toInt32();
          if (req === 0) {
            logOnce('ptrace', 'ptrace TRACEME blocked');
            this.block = true;
          }
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(0);
        }
      });
      console.log(TAG + ' ptrace hooked');
    } catch (e) {}
  }

  var il2cppHooked = false;
  var tryTimer = setInterval(function () {
    var il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) return;

    clearInterval(tryTimer);
    console.log(TAG + ' libil2cpp.so at ' + il2cpp.base + ' size=' + il2cpp.size);

    var exports = il2cpp.enumerateExports();
    console.log(TAG + ' il2cpp exports: ' + exports.length);

    var il2cppApi = {};
    var obfuscated = [];
    for (var i = 0; i < exports.length; i++) {
      var ex = exports[i];
      if (ex.name.indexOf('il2cpp_') === 0) {
        il2cppApi[ex.name] = ex.address;
      } else if (ex.type === 'function' && ex.name.indexOf('_Z') !== 0 &&
                 ex.name.indexOf('__') !== 0 && ex.name.indexOf('System') !== 0 &&
                 ex.name.indexOf('Unity') !== 0 && ex.name.indexOf('Globalization') !== 0 &&
                 ex.name.indexOf('mono_') !== 0) {
        obfuscated.push(ex);
      }
    }

    console.log(TAG + ' il2cpp_ api: ' + Object.keys(il2cppApi).length + ', obfuscated: ' + obfuscated.length);

    if (Object.keys(il2cppApi).length > 0) {
      console.log(TAG + ' il2cpp API not obfuscated, hooking directly');
      hookIl2cppAntiCheat(il2cppApi, il2cpp);
    } else {
      console.log(TAG + ' il2cpp API fully obfuscated, scanning for init patterns');
      scanAndHookObfuscated(obfuscated, il2cpp);
    }

    il2cppHooked = true;
  }, 200);
  setTimeout(function () { clearInterval(tryTimer); }, 30000);

  function hookIl2cppAntiCheat(api, mod) {
    if (api['il2cpp_string_new']) {
      try {
        Interceptor.attach(api['il2cpp_string_new'], {
          onEnter: function (args) {
            try {
              var str = args[0].readUtf8String();
              if (str && (str.indexOf('rooted') !== -1 || str.indexOf('THIS HEADSET') !== -1 ||
                  str.indexOf('Remove root') !== -1 || str.indexOf('Code U') !== -1 ||
                  str.indexOf('Magisk') !== -1 || str === 'su' ||
                  str.indexOf('banned') !== -1 || str.indexOf('cheat') !== -1)) {
                logOnce('il2cpp_str:' + str.substring(0, 30), 'il2cpp string intercepted: ' + str.substring(0, 60));
                args[0] = Memory.allocUtf8String('');
              }
            } catch (e) {}
          }
        });
        console.log(TAG + ' il2cpp_string_new hooked');
      } catch (e) {}
    }
  }

  function scanAndHookObfuscated(obfExports, mod) {
    for (var i = 0; i < obfExports.length; i++) {
      var ex = obfExports[i];
      try {
        var bytes = ex.address.readByteArray(16);
        if (bytes === null) continue;
        var arr = new Uint8Array(bytes);
        if (arr[0] === 0xff && arr[1] === 0x83 && arr[2] === 0x00 && arr[3] === 0xd1) {
          continue;
        }
      } catch (e) { continue; }
    }

    var strNewCandidates = [];
    for (var j = 0; j < obfExports.length; j++) {
      var exp = obfExports[j];
      try {
        var prologue = exp.address.readByteArray(8);
        if (prologue === null) continue;
        var p = new Uint8Array(prologue);
        if ((p[3] & 0x7f) === 0x6d || (p[3] & 0x7f) === 0x2d) {
          strNewCandidates.push(exp);
        }
      } catch (e) {}
    }

    console.log(TAG + ' scan: ' + strNewCandidates.length + ' STP-prologue candidates');

    hookIl2cppStrings(mod);
  }

  function hookIl2cppStrings(mod) {
    var base = mod.base;
    var size = mod.size;

    var searchPatterns = [
      { str: 'rooted', hex: '726f6f746564' },
      { str: 'THIS HEADSET', hex: '544849532048454144534554' },
      { str: 'Remove root', hex: '52656d6f766520726f6f74' },
      { str: 'Code U', hex: '436f64652055' },
      { str: 'Magisk', hex: '4d616769736b' },
      { str: 'cheat detected', hex: '636865617420646574656374' }
    ];

    for (var i = 0; i < searchPatterns.length; i++) {
      var pat = searchPatterns[i];
      try {
        var matches = Memory.scanSync(base, size, pat.hex);
        if (matches.length > 0) {
          console.log(TAG + ' found "' + pat.str + '" at ' + matches.length + ' locations in il2cpp');
          for (var m = 0; m < matches.length; m++) {
            try {
              Memory.protect(matches[m].address, matches[m].size, 'rw-');
              matches[m].address.writeByteArray(new Array(matches[m].size).fill(0x20));
              console.log(TAG + ' patched "' + pat.str + '" at ' + matches[m].address);
            } catch (e) {}
          }
        }
      } catch (e) {}
    }
  }

  var dlsymAddr = null;
  try { dlsymAddr = libc.getExportByName('dlsym'); } catch (e) {}
  if (!dlsymAddr) {
    try {
      var libdl = Process.findModuleByName('libdl.so');
      if (libdl) dlsymAddr = libdl.getExportByName('dlsym');
    } catch (e) {}
  }

  if (dlsymAddr) {
    try {
      Interceptor.attach(dlsymAddr, {
        onEnter: function (args) {
          try {
            var sym = args[1].readUtf8String();
            if (sym && (sym.indexOf('su_') === 0 || sym === 'magisk_get_version' ||
                sym.indexOf('xposed') !== -1 || sym.indexOf('riru') !== -1)) {
              logOnce('dlsym:' + sym, 'dlsym blocked: ' + sym);
              this.block = true;
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          if (this.block) retval.replace(ptr(0));
        }
      });
      console.log(TAG + ' dlsym hooked');
    } catch (e) {}
  }

  var dlopenAddr = null;
  try { dlopenAddr = libc.getExportByName('dlopen'); } catch (e) {}
  if (!dlopenAddr) {
    try {
      var libdl2 = Process.findModuleByName('libdl.so');
      if (libdl2) dlopenAddr = libdl2.getExportByName('dlopen');
    } catch (e) {}
  }

  if (dlopenAddr) {
    try {
      Interceptor.attach(dlopenAddr, {
        onEnter: function (args) {
          try {
            var path = args[0].readUtf8String();
            if (path) {
              logOnce('dlopen:' + path, 'dlopen: ' + path);
            }
          } catch (e) {}
        }
      });
      console.log(TAG + ' dlopen hooked');
    } catch (e) {}
  }

  var androidDlopenExtAddr = null;
  try {
    var linker = Process.findModuleByName('linker64');
    if (linker) {
      var linkerExports = linker.enumerateExports();
      for (var le = 0; le < linkerExports.length; le++) {
        if (linkerExports[le].name.indexOf('do_dlopen') !== -1 ||
            linkerExports[le].name.indexOf('android_dlopen_ext') !== -1) {
          androidDlopenExtAddr = linkerExports[le].address;
          break;
        }
      }
    }
  } catch (e) {}

  if (androidDlopenExtAddr) {
    try {
      Interceptor.attach(androidDlopenExtAddr, {
        onEnter: function (args) {
          try {
            var path = args[0].readUtf8String();
            if (path) logOnce('android_dlopen:' + path, 'android_dlopen: ' + path);
          } catch (e) {}
        }
      });
      console.log(TAG + ' android_dlopen_ext hooked');
    } catch (e) {}
  }

  console.log(TAG + ' v4.0 init complete, native root hiding active');
  console.log('[gilla-ondevice] ready=true');
})();
