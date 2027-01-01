'use strict';
(function () {
  var TAG = '[NM-GILLA]';
  var hooked = 0;
  var il2cpp = null;

  // ================================================================
  // CONFIG - all toggles, polled from file for runtime control
  // ================================================================
  var MODS = {
    owner_menu: true,
    mod_menu: true,
    staff_door: true,
    staff_role: true,
    all_cosmetics: true,
    all_bundles: true,
    free_shop: true,
    inf_currency: true,
    godmode: true,
    long_arms: true,
    pull_mod: true,
    speed_boost: true,
    fly_mode: true,
    noclip: false,
    teleport: false,
    monster_mode: false,
    all_maps: true,
    custom_holdable: true,
    anti_ban: true,
    root_hide: true
  };

  var SETTINGS = {
    arm_length: 1.6,
    pull_force: 2.5,
    speed_mult: 2.0,
    fly_speed: 12.0,
    teleport_dist: 15.0
  };

  var CONFIG_PATH = '/data/adb/gillamod/gilla_config.json';
  function pollConfig() {
    try {
      var f = new File(CONFIG_PATH, 'r');
      var data = f.readAllText(); f.close();
      var parsed = JSON.parse(data);
      Object.keys(parsed).forEach(function (k) {
        if (MODS.hasOwnProperty(k)) MODS[k] = parsed[k];
        if (SETTINGS.hasOwnProperty(k)) SETTINGS[k] = parsed[k];
      });
    } catch (e) {}
  }
  setInterval(pollConfig, 1000);

  // ================================================================
  // IL2CPP API Resolution
  // ================================================================
  var il2cpp_domain_get, il2cpp_domain_get_assemblies, il2cpp_assembly_get_image;
  var il2cpp_class_from_name, il2cpp_class_get_methods, il2cpp_method_get_name;
  var il2cpp_class_get_method_from_name, il2cpp_string_new;
  var il2cpp_class_get_fields, il2cpp_field_get_name, il2cpp_field_get_offset;
  var il2cpp_object_get_class, il2cpp_class_get_name, il2cpp_class_get_namespace;
  var il2cpp_image_get_class_count, il2cpp_image_get_class;
  var il2cpp_compile_method;

  function resolveIL2CPP() {
    il2cpp = Process.findModuleByName('libil2cpp.so');
    if (!il2cpp) return false;
    function e(n) { return il2cpp.getExportByName(n); }

    il2cpp_domain_get = new NativeFunction(e('il2cpp_domain_get'), 'pointer', []);
    il2cpp_domain_get_assemblies = new NativeFunction(e('il2cpp_domain_get_assemblies'), 'pointer', ['pointer', 'pointer']);
    il2cpp_assembly_get_image = new NativeFunction(e('il2cpp_assembly_get_image'), 'pointer', ['pointer']);
    il2cpp_class_from_name = new NativeFunction(e('il2cpp_class_from_name'), 'pointer', ['pointer', 'pointer', 'pointer']);
    il2cpp_class_get_methods = new NativeFunction(e('il2cpp_class_get_methods'), 'pointer', ['pointer', 'pointer']);
    il2cpp_method_get_name = new NativeFunction(e('il2cpp_method_get_name'), 'pointer', ['pointer']);
    il2cpp_class_get_method_from_name = new NativeFunction(e('il2cpp_class_get_method_from_name'), 'pointer', ['pointer', 'pointer', 'int']);
    il2cpp_string_new = new NativeFunction(e('il2cpp_string_new'), 'pointer', ['pointer']);
    il2cpp_class_get_fields = new NativeFunction(e('il2cpp_class_get_fields'), 'pointer', ['pointer', 'pointer']);
    il2cpp_field_get_name = new NativeFunction(e('il2cpp_field_get_name'), 'pointer', ['pointer']);
    il2cpp_field_get_offset = new NativeFunction(e('il2cpp_field_get_offset'), 'int', ['pointer']);
    il2cpp_object_get_class = new NativeFunction(e('il2cpp_object_get_class'), 'pointer', ['pointer']);
    il2cpp_class_get_name = new NativeFunction(e('il2cpp_class_get_name'), 'pointer', ['pointer']);
    il2cpp_class_get_namespace = new NativeFunction(e('il2cpp_class_get_namespace'), 'pointer', ['pointer']);
    il2cpp_image_get_class_count = new NativeFunction(e('il2cpp_image_get_class_count'), 'int', ['pointer']);
    il2cpp_image_get_class = new NativeFunction(e('il2cpp_image_get_class'), 'pointer', ['pointer', 'int']);
    var compilePtr = e('il2cpp_compile_method');
    if (compilePtr) il2cpp_compile_method = new NativeFunction(compilePtr, 'pointer', ['pointer']);

    console.log(TAG + ' IL2CPP API resolved');
    return true;
  }

  function findImage(assemblyName) {
    var domain = il2cpp_domain_get();
    var sizePtr = Memory.alloc(4);
    var assemblies = il2cpp_domain_get_assemblies(domain, sizePtr);
    var count = sizePtr.readU32();
    var imgNameFn = new NativeFunction(
      il2cpp.getExportByName('il2cpp_image_get_name'), 'pointer', ['pointer']);
    for (var i = 0; i < count; i++) {
      var asm = assemblies.add(i * Process.pointerSize).readPointer();
      var img = il2cpp_assembly_get_image(asm);
      var name = imgNameFn(img).readUtf8String();
      if (name && name.indexOf(assemblyName) !== -1) return img;
    }
    return null;
  }

  function findClass(image, namespace, className) {
    var ns = Memory.allocUtf8String(namespace);
    var cn = Memory.allocUtf8String(className);
    return il2cpp_class_from_name(image, ns, cn);
  }

  function findMethod(klass, methodName, argCount) {
    var mn = Memory.allocUtf8String(methodName);
    return il2cpp_class_get_method_from_name(klass, mn, argCount);
  }

  function getMethodPtr(methodInfo) {
    if (!methodInfo || methodInfo.isNull()) return null;
    return methodInfo.readPointer();
  }

  function listMethods(klass) {
    var iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(ptr(0));
    var methods = [];
    var m;
    while (!(m = il2cpp_class_get_methods(klass, iter)).isNull()) {
      var name = il2cpp_method_get_name(m).readUtf8String();
      methods.push({ name: name, info: m, ptr: m.readPointer() });
    }
    return methods;
  }

  function listFields(klass) {
    var iter = Memory.alloc(Process.pointerSize);
    iter.writePointer(ptr(0));
    var fields = [];
    var f;
    while (!(f = il2cpp_class_get_fields(klass, iter)).isNull()) {
      var name = il2cpp_field_get_name(f).readUtf8String();
      var offset = il2cpp_field_get_offset(f);
      fields.push({ name: name, offset: offset, field: f });
    }
    return fields;
  }

  // ================================================================
  // 1. ROOT / FRIDA / MOD HIDING (comprehensive)
  // ================================================================
  function installRootHide() {
    console.log(TAG + ' Installing root hide...');
    var libc = Process.findModuleByName('libc.so');

    var HIDE_PATHS = [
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
      '/data/adb/ksu', '/data/adb/ap', '/dev/sukisu', '/data/adb/sukisu',
      '/data/local/tmp/frida', '/data/local/tmp/re.frida.server',
      '/data/local/tmp/frida-inject', '/data/local/tmp/frida-server',
      '/data/adb/gillamod', '/data/adb/gilla'
    ];
    var HIDE_SUBS = ['/magisk', '/frida', '/sukisu', '/ksu', 'supersu', 'busybox',
                     '/nm_root', '/nm_stage', '/gillamod', 'nullmod', '/zz/',
                     'anomaly', 'com.anomaly', 'com.nm.gilla', 'linjector',
                     'gadget', 'gum-js', 'rootbeer', 'suclone', 'resetprop',
                     'ksud', 'apatch', 'magiskinit'];

    function shouldHide(path) {
      if (!path) return false;
      for (var i = 0; i < HIDE_PATHS.length; i++) if (path === HIDE_PATHS[i]) return true;
      for (var j = 0; j < HIDE_SUBS.length; j++) if (path.indexOf(HIDE_SUBS[j]) !== -1) return true;
      return false;
    }

    // native access()
    try {
      Interceptor.attach(libc.getExportByName('access'), {
        onEnter: function (a) { var p = a[0].readCString(); if (shouldHide(p)) this.block = true; },
        onLeave: function (r) { if (this.block) r.replace(-1); }
      }); hooked++;
    } catch (e) {}

    // native stat/lstat/fstatat
    ['stat', 'lstat', 'fstatat'].forEach(function (fn) {
      try {
        var p = libc.getExportByName(fn);
        if (p) {
          Interceptor.attach(p, {
            onEnter: function (a) {
              var idx = (fn === 'fstatat') ? 1 : 0;
              try { var path = a[idx].readCString(); if (shouldHide(path)) this.block = true; } catch (e) {}
            },
            onLeave: function (r) { if (this.block) r.replace(-1); }
          }); hooked++;
        }
      } catch (e) {}
    });

    // native open/openat - block root files, flag proc reads
    function hookOpenFn(name, idx) {
      try {
        var p = libc.getExportByName(name);
        if (p) {
          Interceptor.attach(p, {
            onEnter: function (a) {
              try {
                var path = a[idx].readCString();
                if (shouldHide(path)) this.block = true;
              } catch (e) {}
            },
            onLeave: function (r) { if (this.block) r.replace(-1); }
          }); hooked++;
        }
      } catch (e) {}
    }
    hookOpenFn('open', 0);
    hookOpenFn('openat', 1);

    // native fopen - block root files
    try {
      Interceptor.attach(libc.getExportByName('fopen'), {
        onEnter: function (a) { var p = a[0].readCString(); if (shouldHide(p)) this.block = true; },
        onLeave: function (r) { if (this.block) r.replace(ptr(0)); }
      }); hooked++;
    } catch (e) {}

    // /proc/self/maps filter (hide Frida, injected libs, our mods)
    try {
      var mapsFds = {};
      Interceptor.attach(libc.getExportByName('open'), {
        onEnter: function (a) {
          try { var p = a[0].readCString(); if (p && p.indexOf('/proc/self/maps') !== -1) this.isMaps = true; } catch (e) {}
        },
        onLeave: function (r) { if (this.isMaps && r.toInt32() >= 0) mapsFds[r.toInt32()] = true; }
      });
      Interceptor.attach(libc.getExportByName('read'), {
        onEnter: function (a) {
          this.fd = a[0].toInt32(); this.buf = a[1]; this.isMapsRd = mapsFds[this.fd] || false;
        },
        onLeave: function (r) {
          if (this.isMapsRd && r.toInt32() > 0) {
            try {
              var content = this.buf.readCString(r.toInt32());
              if (content) {
                var lines = content.split('\n');
                var out = [];
                for (var i = 0; i < lines.length; i++) {
                  var l = lines[i];
                  if (l.indexOf('frida') !== -1 || l.indexOf('linjector') !== -1 ||
                      l.indexOf('gadget') !== -1 || l.indexOf('gilla') !== -1 ||
                      l.indexOf('nm_root') !== -1 || l.indexOf('nm_stage') !== -1 ||
                      l.indexOf('/zz/') !== -1 || l.indexOf('gillamod') !== -1) continue;
                  out.push(l);
                }
                var res = out.join('\n');
                this.buf.writeUtf8String(res);
                r.replace(res.length);
              }
            } catch (e) {}
          }
        }
      });
      hooked++;
    } catch (e) {}

    // /proc/self/mountinfo + mounts + status + net/tcp filtering
    try {
      var procFds = {};
      var procPaths = ['/proc/self/mountinfo', '/proc/self/mounts', '/proc/mounts',
                       '/proc/self/status', '/proc/self/net/tcp', '/proc/self/net/tcp6'];
      Interceptor.attach(libc.getExportByName('openat'), {
        onEnter: function (a) {
          try {
            var p = a[1].readCString();
            if (p) for (var pi = 0; pi < procPaths.length; pi++) {
              if (p.indexOf(procPaths[pi]) !== -1) { this.procType = procPaths[pi]; break; }
            }
          } catch (e) {}
        },
        onLeave: function (r) {
          if (this.procType && r.toInt32() >= 0) procFds[r.toInt32()] = this.procType;
        }
      });
      Interceptor.attach(libc.getExportByName('read'), {
        onEnter: function (a) {
          this.fd2 = a[0].toInt32(); this.buf2 = a[1]; this.pType = procFds[this.fd2] || null;
        },
        onLeave: function (r) {
          if (this.pType && r.toInt32() > 0) {
            try {
              var content = this.buf2.readCString(r.toInt32());
              if (!content) return;
              var lines = content.split('\n');
              var out = [];
              for (var i = 0; i < lines.length; i++) {
                var l = lines[i];
                if (this.pType.indexOf('mount') !== -1) {
                  if (l.indexOf('magisk') !== -1 || l.indexOf('/adb/') !== -1 ||
                      l.indexOf('ksu') !== -1 || l.indexOf('sukisu') !== -1 ||
                      l.indexOf('frida') !== -1 || l.indexOf('gilla') !== -1) continue;
                } else if (this.pType.indexOf('status') !== -1) {
                  if (l.indexOf('TracerPid') !== -1) { out.push('TracerPid:\t0'); continue; }
                } else if (this.pType.indexOf('tcp') !== -1) {
                  if (l.indexOf('6A69') !== -1 || l.indexOf('69A2') !== -1) continue;
                }
                out.push(l);
              }
              var res = out.join('\n');
              this.buf2.writeUtf8String(res);
              r.replace(res.length);
            } catch (e) {}
          }
        }
      });
      hooked++;
    } catch (e) {}

    // /proc/self/task/*/comm filter (hide Frida thread names)
    try {
      var fridaThreads = ['gum-js-loop', 'gmain', 'gdbus', 'frida', 'linjector',
                          'pool-frida', 'frida-gadget', 'frida-server'];
      Interceptor.attach(libc.getExportByName('openat'), {
        onEnter: function (a) {
          try {
            var p = a[1].readCString();
            if (p && p.indexOf('/task/') !== -1 && p.indexOf('/comm') !== -1) this.isComm = true;
          } catch (e) {}
        },
        onLeave: function (r) { if (this.isComm && r.toInt32() >= 0) this.commFd = r.toInt32(); }
      });
      Interceptor.attach(libc.getExportByName('read'), {
        onEnter: function (a) { this.fd3 = a[0].toInt32(); this.buf3 = a[1]; },
        onLeave: function (r) {
          if (r.toInt32() > 0) {
            try {
              var name = this.buf3.readCString(r.toInt32()).trim();
              for (var i = 0; i < fridaThreads.length; i++) {
                if (name.indexOf(fridaThreads[i]) !== -1) {
                  var fake = 'Gilla\n';
                  this.buf3.writeUtf8String(fake);
                  r.replace(fake.length);
                  return;
                }
              }
            } catch (e) {}
          }
        }
      });
      hooked++;
    } catch (e) {}

    // ptrace anti-debug bypass
    try {
      Interceptor.attach(libc.getExportByName('ptrace'), {
        onEnter: function (a) { if (a[0].toInt32() === 0) this.ad = true; },
        onLeave: function (r) { if (this.ad) r.replace(0); }
      }); hooked++;
    } catch (e) {}

    // readlink for /proc/self/exe (spoof to original binary)
    try {
      Interceptor.attach(libc.getExportByName('readlink'), {
        onEnter: function (a) {
          try { var p = a[0].readCString(); if (p && p.indexOf('/proc/self/exe') !== -1) this.isSelfExe = true; } catch (e) {}
        },
        onLeave: function (r) {}
      });
    } catch (e) {}

    // Java layer root hiding
    Java.perform(function () {
      // Build props
      try {
        var Build = Java.use('android.os.Build');
        Build.TAGS.value = 'release-keys';
        Build.TYPE.value = 'user';
        Build.FINGERPRINT.value = Build.FINGERPRINT.value.replace('userdebug', 'user').replace('test-keys', 'release-keys');
      } catch (e) {}

      // System properties
      try {
        var SP = Java.use('android.os.SystemProperties');
        var propMap = {
          'ro.build.tags': 'release-keys', 'ro.build.type': 'user',
          'ro.debuggable': '0', 'ro.secure': '1',
          'ro.boot.verifiedbootstate': 'green', 'ro.boot.flash.locked': '1',
          'ro.boot.vbmeta.device_state': 'locked',
          'ro.boot.veritymode': 'enforcing',
          'persist.sys.usb.config': 'none'
        };
        var propHide = ['magisk', 'su.', 'kernelsu', 'sukisu', 'apatch', 'supersu',
                        'persist.magisk', 'init.svc.magisk', 'init.svc.su'];
        SP.get.overload('java.lang.String').implementation = function (k) {
          if (propMap[k] !== undefined) return propMap[k];
          for (var i = 0; i < propHide.length; i++) if (k.indexOf(propHide[i]) !== -1) return '';
          return this.get(k);
        };
        SP.get.overload('java.lang.String', 'java.lang.String').implementation = function (k, d) {
          if (propMap[k] !== undefined) return propMap[k];
          for (var i = 0; i < propHide.length; i++) if (k.indexOf(propHide[i]) !== -1) return d;
          return this.get(k, d);
        };
      } catch (e) {}

      // File.exists hiding
      try {
        var File = Java.use('java.io.File');
        File.exists.implementation = function () {
          var p = this.getAbsolutePath();
          if (shouldHide(p)) return false;
          return this.exists();
        };
      } catch (e) {}

      // Runtime.exec hiding
      try {
        var Rt = Java.use('java.lang.Runtime');
        Rt.exec.overload('java.lang.String').implementation = function (cmd) {
          if (cmd && (cmd === 'su' || cmd.indexOf('which su') !== -1 || cmd.indexOf('magisk') !== -1 || cmd.indexOf('busybox') !== -1)) {
            throw Java.use('java.io.IOException').$new('Permission denied');
          }
          return this.exec(cmd);
        };
        Rt.exec.overload('[Ljava.lang.String;', '[Ljava.lang.String;', 'java.io.File').implementation = function (cmd, env, dir) {
          if (cmd && cmd.length > 0) {
            var c = cmd[0];
            if (c === 'su' || c === 'which' || c.indexOf('busybox') !== -1 || c.indexOf('magisk') !== -1) {
              throw Java.use('java.io.IOException').$new('Permission denied');
            }
          }
          return this.exec(cmd, env, dir);
        };
      } catch (e) {}

      // ProcessBuilder hiding
      try {
        var PB = Java.use('java.lang.ProcessBuilder');
        PB.start.implementation = function () {
          var cmds = this.command();
          if (cmds && cmds.size() > 0) {
            var c = cmds.get(0).toString();
            if (c === 'su' || c.indexOf('magisk') !== -1 || c.indexOf('getprop') !== -1) {
              throw Java.use('java.io.IOException').$new('Permission denied');
            }
          }
          return this.start();
        };
      } catch (e) {}

      // Package manager hiding
      var rootPkgs = [
        'com.topjohnwu.magisk', 'io.github.vvb2060.magisk', 'io.github.huskydg.magisk',
        'com.singularity.magisk', 'com.sukisu.ultra', 'io.github.sukisu.ultra',
        'com.sukisu.manager', 'me.weishu.kernelsu', 'com.rifsxd.ksunext',
        'eu.chainfire.supersu', 'com.buffter.quest3sroot',
        'com.topjohnwu.magisk.lite', 'me.weishu.exp',
        'com.koushikdutta.superuser', 'com.kingroot.kinguser',
        'com.kingo.root', 'com.smedialink.oneclickroot',
        'com.zhiqupk.root.global', 'com.alephzain.framaroot',
        'com.noshufou.android.su', 'com.thirdparty.superuser',
        'com.yellowes.su', 'com.anomaly.loader', 'com.nm.gilla'
      ];
      try {
        var PM = Java.use('android.app.ApplicationPackageManager');
        PM.getPackageInfo.overload('java.lang.String', 'int').implementation = function (pkg, flags) {
          for (var i = 0; i < rootPkgs.length; i++) {
            if (pkg === rootPkgs[i]) throw Java.use('android.content.pm.PackageManager$NameNotFoundException').$new(pkg);
          }
          return this.getPackageInfo(pkg, flags);
        };
      } catch (e) {}

      try {
        var PM2 = Java.use('android.app.ApplicationPackageManager');
        PM2.getInstalledPackages.overload('int').implementation = function (flags) {
          var list = this.getInstalledPackages(flags);
          var filtered = Java.use('java.util.ArrayList').$new();
          for (var i = 0; i < list.size(); i++) {
            var p = list.get(i);
            var hide = false;
            for (var j = 0; j < rootPkgs.length; j++) { if (p.packageName.value === rootPkgs[j]) { hide = true; break; } }
            if (!hide) filtered.add(p);
          }
          return filtered;
        };
      } catch (e) {}

      try {
        var PM3 = Java.use('android.app.ApplicationPackageManager');
        PM3.getInstalledApplications.overload('int').implementation = function (flags) {
          var list = this.getInstalledApplications(flags);
          var filtered = Java.use('java.util.ArrayList').$new();
          for (var i = 0; i < list.size(); i++) {
            var a = list.get(i);
            var hide = false;
            for (var j = 0; j < rootPkgs.length; j++) { if (a.packageName.value === rootPkgs[j]) { hide = true; break; } }
            if (!hide) filtered.add(a);
          }
          return filtered;
        };
      } catch (e) {}

      // File.list / File.listFiles hiding (filter root dirs from directory listings)
      try {
        var rootDirs = ['su', 'magisk', 'frida', 'ksu', 'sukisu', 'busybox', 'daemonsu', 'gilla'];
        var JFile = Java.use('java.io.File');
        JFile.list.overload().implementation = function () {
          var r = this.list();
          if (r === null) return r;
          var out = [];
          for (var i = 0; i < r.length; i++) {
            var hide = false;
            for (var d = 0; d < rootDirs.length; d++) { if (r[i].indexOf(rootDirs[d]) !== -1) { hide = true; break; } }
            if (!hide) out.push(r[i]);
          }
          return out;
        };
        JFile.listFiles.overload().implementation = function () {
          var r = this.listFiles();
          if (r === null) return r;
          var list = Java.use('java.util.ArrayList').$new();
          for (var i = 0; i < r.length; i++) {
            var name = r[i].getName();
            var hide = false;
            for (var d = 0; d < rootDirs.length; d++) { if (name.indexOf(rootDirs[d]) !== -1) { hide = true; break; } }
            if (!hide) list.add(r[i]);
          }
          return list.toArray(Java.array('java.io.File', []));
        };
      } catch (e) {}

      // Debug detection bypass
      try { Java.use('android.os.Debug').isDebuggerConnected.implementation = function () { return false; }; } catch (e) {}
      try { Java.use('android.os.Debug').waitingForDebugger.implementation = function () { return false; }; } catch (e) {}

      // Settings.Secure bypass
      try {
        var Sec = Java.use('android.provider.Settings$Secure');
        Sec.getString.implementation = function (r, n) {
          if (n === 'adb_enabled') return '0';
          if (n === 'development_settings_enabled') return '0';
          return this.getString(r, n);
        };
      } catch (e) {}

      // Installer name spoof
      try {
        var PM4 = Java.use('android.app.ApplicationPackageManager');
        PM4.getInstallerPackageName.implementation = function (pkg) { return 'com.android.vending'; };
      } catch (e) {}

      console.log(TAG + ' Java root hide applied');
    });

    console.log(TAG + ' Root hide: ' + hooked + ' native hooks');
  }

  // ================================================================
  // 2. ANTI-CHEAT BYPASS (Silverback, CodeStage, all detectors)
  // ================================================================
  function bypassSilverback() {
    var sb = Process.findModuleByName('libsilverback.so');
    if (!sb) {
      var dlopen = Module.getExportByName('android_dlopen_ext');
      if (dlopen) {
        Interceptor.attach(dlopen, {
          onEnter: function (a) {
            try { var p = a[0].readCString(); if (p && p.indexOf('silverback') !== -1) this.isSB = true; } catch (e) {}
          },
          onLeave: function (r) { if (this.isSB) setTimeout(patchSilverback, 500); }
        });
      }
      return;
    }
    patchSilverback();
  }

  function patchSilverback() {
    var sb = Process.findModuleByName('libsilverback.so');
    if (!sb) return;
    console.log(TAG + ' Silverback at ' + sb.base + ' (' + sb.size + ' bytes)');
    var exports = sb.enumerateExports();
    var n = 0;
    for (var i = 0; i < exports.length; i++) {
      var name = exports[i].name.toLowerCase();
      if (exports[i].name.indexOf('Java_') === 0 || name.indexOf('check') !== -1 ||
          name.indexOf('verify') !== -1 || name.indexOf('detect') !== -1 ||
          name.indexOf('scan') !== -1 || name.indexOf('integrity') !== -1 ||
          name.indexOf('init') !== -1 || name.indexOf('start') !== -1) {
        try {
          Interceptor.attach(exports[i].address, {
            onLeave: function (r) { r.replace(ptr(0)); }
          }); n++;
        } catch (e) {}
      }
    }
    console.log(TAG + ' Silverback: patched ' + n + '/' + exports.length);
  }

  function bypassCodeStageIL2CPP() {
    if (!il2cpp) return;
    console.log(TAG + ' CodeStage bypass via IL2CPP...');

    var domain = il2cpp_domain_get();
    var sizePtr = Memory.alloc(4);
    var asms = il2cpp_domain_get_assemblies(domain, sizePtr);
    var asmN = sizePtr.readU32();
    var acCount = 0;

    for (var a = 0; a < asmN; a++) {
      var asm = asms.add(a * Process.pointerSize).readPointer();
      var img = il2cpp_assembly_get_image(asm);
      if (img.isNull()) continue;
      var cc = il2cpp_image_get_class_count(img);
      for (var c = 0; c < cc; c++) {
        var klass = il2cpp_image_get_class(img, c);
        if (klass.isNull()) continue;
        var namePtr = il2cpp_class_get_name(klass);
        if (namePtr.isNull()) continue;
        var name = namePtr.readCString();
        var nsPtr = il2cpp_class_get_namespace(klass);
        var ns = nsPtr.isNull() ? '' : nsPtr.readCString();

        var isAC = (ns && (ns.indexOf('CodeStage') !== -1 || ns.indexOf('Silverback') !== -1 || ns.indexOf('MonkeyX') !== -1)) ||
                   (name && (name.indexOf('Detector') !== -1 || name.indexOf('AntiCheat') !== -1 ||
                    name === 'Silverback' || name === 'SilverbackRunner' ||
                    name === 'CodeIntegrityService' || name === 'SecurityManager' ||
                    name.indexOf('InjectionDetector') !== -1 || name.indexOf('SpeedHackDetector') !== -1 ||
                    name.indexOf('WallHackDetector') !== -1 || name.indexOf('TimeCheating') !== -1 ||
                    name.indexOf('ObscuredCheating') !== -1 || name.indexOf('CheatDetect') !== -1 ||
                    name === 'AppSafety' || name === 'SafetyCheck' || name === 'IntegrityCheck'));

        if (isAC) {
          var iter = Memory.alloc(Process.pointerSize);
          iter.writePointer(ptr(0));
          var method;
          while (!(method = il2cpp_class_get_methods(klass, iter)).isNull()) {
            var mn = il2cpp_method_get_name(method).readCString();
            if (mn === 'StartDetection' || mn === 'Start' || mn === 'Initialize' ||
                mn === 'Init' || mn === 'RunCheck' || mn === 'Check' ||
                mn === 'OnDetected' || mn === 'Detected' || mn === 'Dispose' ||
                mn === 'StopDetection' || mn === 'Report' || mn === 'SendReport' ||
                mn === 'OnCheatingDetected' || mn === 'OnInjectionDetected') {
              try {
                var addr;
                if (il2cpp_compile_method) {
                  addr = il2cpp_compile_method(method);
                } else {
                  addr = method.readPointer();
                }
                if (addr && !addr.isNull()) {
                  Memory.protect(addr, 4, 'rwx');
                  addr.writeU32(0xD65F03C0); // ARM64 RET
                  acCount++;
                  console.log(TAG + ' NOP: ' + (ns ? ns + '.' : '') + name + '.' + mn);
                }
              } catch (e) {}
            }
          }
        }
      }
    }
    console.log(TAG + ' CodeStage: NOP\'d ' + acCount + ' methods');
  }

  function bypassCodeStageExports() {
    if (!il2cpp) return;
    var exports = il2cpp.enumerateExports();
    var n = 0;
    for (var i = 0; i < exports.length; i++) {
      var name = exports[i].name;
      if (name.indexOf('CodeStage') !== -1 || name.indexOf('AntiCheat') !== -1 ||
          name.indexOf('InjectionDetector') !== -1 || name.indexOf('SpeedHack') !== -1 ||
          name.indexOf('WallHack') !== -1 || name.indexOf('TimeCheating') !== -1 ||
          name.indexOf('ObscuredCheating') !== -1 || name.indexOf('CodeHash') !== -1 ||
          name.indexOf('CheatDetect') !== -1 || name.indexOf('AppSafety') !== -1 ||
          name.indexOf('SafetyCheck') !== -1 || name.indexOf('IntegrityCheck') !== -1) {
        try {
          Interceptor.attach(exports[i].address, {
            onLeave: function (r) { r.replace(ptr(0)); }
          }); n++;
        } catch (e) {}
      }
    }
    console.log(TAG + ' CodeStage exports: ' + n);
  }

  // OVR integrity + entitlement bypass
  function bypassOVR() {
    var ovrFuncs = [
      'ovr_Entitlement_GetIsViewerEntitled',
      'ovr_Entitlement_IsViewerEntitled',
      'ovr_Platform_IsEntitled',
      'ovr_DeviceApplicationIntegrity_GetAttestationToken',
      'ovr_DeviceApplicationIntegrity_GetIntegrityToken'
    ];
    var n = 0;
    for (var i = 0; i < ovrFuncs.length; i++) {
      try {
        var addr = Module.getExportByName(ovrFuncs[i]);
        if (addr) {
          if (ovrFuncs[i].indexOf('Entitlement') !== -1) {
            Interceptor.attach(addr, { onLeave: function (r) {} });
            console.log(TAG + ' OVR tracked: ' + ovrFuncs[i]);
          } else {
            Interceptor.attach(addr, { onLeave: function (r) { r.replace(ptr(1)); } });
            console.log(TAG + ' OVR bypassed: ' + ovrFuncs[i]);
          }
          n++;
        }
      } catch (e) {}
    }

    // Java layer entitlement
    Java.perform(function () {
      try {
        var bridge = Java.use('com.oculus.platform.internal.OVRBridge');
        if (bridge.nativeIsEntitled) {
          bridge.nativeIsEntitled.implementation = function () { return true; };
          console.log(TAG + ' OVR Java entitlement bypassed');
        }
      } catch (e) {}
    });
    console.log(TAG + ' OVR: ' + n + ' hooks');
  }

  // ================================================================
  // 3. BROAD IL2CPP EXPORT SCAN (staff, cosmetics, currency, combat)
  // ================================================================
  function scanExports() {
    if (!il2cpp) return;
    var exports = il2cpp.enumerateExports();
    console.log(TAG + ' Scanning ' + exports.length + ' IL2CPP exports...');
    var h = 0;

    for (var i = 0; i < exports.length; i++) {
      var name = exports[i].name;
      var addr = exports[i].address;

      // --- STAFF / ROLE / OWNER / MOD ---
      if (name.match(/IsStaff|IsDev|IsAdmin|IsModerator|IsOwner|HasPermission|GetUserRole|GetPermissionLevel|IsVIP|HasModAccess|CanAccessModRoom|HasModAccess|IsModRoomUnlocked|CanEnterModRoom|CanEnterStaffRoom|IsStaffRoom/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.staff_role || MODS.owner_menu || MODS.mod_menu) {
                if (name.match(/GetUserRole|GetPermissionLevel/i)) r.replace(ptr(99));
                else r.replace(ptr(1));
              }
            }
          }); h++;
          console.log(TAG + ' Role: ' + name);
        } catch (e) {}
      }

      // --- COSMETICS / BUNDLES / UNLOCK ---
      if (name.match(/IsOwned|IsUnlocked|IsPurchased|HasItem|IsItemOwned|HasCosmetic|IsCosmeticUnlocked|IsBundleOwned|HasBundle|IsBundleUnlocked/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.all_cosmetics || MODS.all_bundles) r.replace(ptr(1));
            }
          }); h++;
        } catch (e) {}
      }

      // Staff exclusive / restricted items -> NOT exclusive
      if (name.match(/IsExclusive|IsStaffCosmetic|IsDevOnly|IsRestricted|IsStaffOnly|IsLevelLocked|IsTimeLocked|HasCooldown/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.all_cosmetics || MODS.staff_role) r.replace(ptr(0));
            }
          }); h++;
        } catch (e) {}
      }

      // --- CURRENCY / SHOP ---
      if (name.match(/GetPrice|GetCost|GetItemPrice/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.free_shop) r.replace(ptr(0)); }
          }); h++;
        } catch (e) {}
      }
      if (name.match(/GetBalance|GetCurrency|GetCoins|GetGold|GetMoney|GetCredits/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.inf_currency) r.replace(ptr(999999)); }
          }); h++;
        } catch (e) {}
      }
      if (name.match(/CanAfford|HasEnough/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.free_shop || MODS.inf_currency) r.replace(ptr(1)); }
          }); h++;
        } catch (e) {}
      }

      // --- GOD MODE ---
      if (name.match(/TakeDamage|ApplyDamage|ReceiveDamage|DealDamageToSelf|OnHit/i)) {
        try {
          Interceptor.attach(addr, {
            onEnter: function (a) { if (MODS.godmode) { try { a[1] = ptr(0); } catch (e) {} } }
          }); h++;
        } catch (e) {}
      }
      if (name.match(/get_Health|GetHealth|get_CurrentHealth|get_MaxHealth/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.godmode) r.replace(ptr(999)); }
          }); h++;
        } catch (e) {}
      }
      if (name.match(/get_IsDead|IsDead|IsKilled|get_IsAlive/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.godmode) {
                if (name.match(/IsAlive/i)) r.replace(ptr(1));
                else r.replace(ptr(0));
              }
            }
          }); h++;
        } catch (e) {}
      }

      // --- MONSTER MODE ---
      if (name.match(/CanBecomeMonster|IsMonsterAvailable|CanTransform|CanPickMonster/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.monster_mode) r.replace(ptr(1)); }
          }); h++;
        } catch (e) {}
      }

      // --- BAN / REPORT BLOCKING ---
      if (name.match(/ReportPlayer|SendReport|SubmitReport|SendAnalytics|TrackEvent|SendTelemetry/i)) {
        try {
          Interceptor.attach(addr, {
            onEnter: function () { if (MODS.anti_ban) this.block = true; },
            onLeave: function (r) { if (this.block) r.replace(ptr(0)); }
          }); h++;
        } catch (e) {}
      }
      if (name.match(/IsBanned|IsBlocked|IsSuspended|CheatDetect|IsCheat|IsFlagged/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.anti_ban) r.replace(ptr(0)); }
          }); h++;
        } catch (e) {}
      }

      // --- LEVEL / RESTRICTION BYPASS ---
      if (name.match(/GetLevel|GetPlayerLevel|get_Level|get_XP|GetXP/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.owner_menu) r.replace(ptr(100)); }
          }); h++;
        } catch (e) {}
      }

      // --- MAP ACCESS ---
      if (name.match(/IsMapLocked|IsMapAvailable|CanAccessMap|IsMapUnlocked|IsMapRestricted/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.all_maps) {
                if (name.match(/IsMapLocked|IsMapRestricted/i)) r.replace(ptr(0));
                else r.replace(ptr(1));
              }
            }
          }); h++;
        } catch (e) {}
      }

      // --- MOVEMENT: SPEED ---
      if (name.match(/get_Speed|get_MoveSpeed|get_MaxSpeed|get_WalkSpeed|get_RunSpeed|get_SprintSpeed|GetSpeed|GetMoveSpeed/i)) {
        try {
          (function (expName) {
            Interceptor.attach(addr, {
              onLeave: function (r) {
                if (MODS.speed_boost) {
                  var raw = r.toInt32();
                  var buf = Memory.alloc(4);
                  buf.writeU32(raw >>> 0);
                  var fval = buf.readFloat();
                  if (fval > 0.1 && fval < 200) {
                    fval *= SETTINGS.speed_mult;
                    buf.writeFloat(fval);
                    r.replace(ptr(buf.readU32()));
                  }
                }
              }
            });
          })(name);
          h++;
        } catch (e) {}
      }

      // --- MOVEMENT: FLY ---
      if (name.match(/CanFly|IsFlying|get_IsGrounded|IsGrounded/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.fly_mode) {
                if (name.match(/IsGrounded|get_IsGrounded/i)) r.replace(ptr(0));
                else r.replace(ptr(1));
              }
            }
          }); h++;
        } catch (e) {}
      }

      // --- STREAK / COOLDOWN BYPASS ---
      if (name.match(/get_Streak|GetStreak|RecoverStreak|CanRecoverStreak|IsStreakExpired/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) {
              if (MODS.owner_menu) {
                if (name.match(/IsStreakExpired/i)) r.replace(ptr(0));
                else if (name.match(/CanRecover/i)) r.replace(ptr(1));
              }
            }
          }); h++;
        } catch (e) {}
      }

      // --- VIP SERVER ACCESS ---
      if (name.match(/IsVIP|HasVIPAccess|CanCreateVIP|IsVIPServer|HasServerAccess/i)) {
        try {
          Interceptor.attach(addr, {
            onLeave: function (r) { if (MODS.owner_menu || MODS.staff_role) r.replace(ptr(1)); }
          }); h++;
        } catch (e) {}
      }
    }

    console.log(TAG + ' Export scan: ' + h + ' hooks from ' + exports.length + ' exports');
  }

  // ================================================================
  // 4. IL2CPP RUNTIME MODS (movement, arms, pull, holdable)
  // ================================================================
  function applyIL2CPPMods() {
    console.log(TAG + ' Applying IL2CPP runtime mods...');

    var image = findImage('Assembly-CSharp');
    if (!image || image.isNull()) {
      console.log(TAG + ' Assembly-CSharp not found, scanning all assemblies...');
      image = findImage('Gilla');
      if (!image || image.isNull()) {
        console.log(TAG + ' No game assembly found, using export-only mode');
        return;
      }
    }
    console.log(TAG + ' Game assembly found');

    // Discover all classes in the assembly
    var cc = il2cpp_image_get_class_count(image);
    console.log(TAG + ' Classes in assembly: ' + cc);

    var targetClasses = [
      'GorillaLocomotion', 'Player', 'PlayerController', 'NetworkPlayer',
      'VRPlayer', 'VRRig', 'GorillaTagger', 'Rig', 'LocalPlayer',
      'CosmeticManager', 'UnlockManager', 'StoreManager', 'ShopManager',
      'AntiCheat', 'AntiCheatManager', 'SecurityManager', 'BanSystem', 'BanCheck',
      'GameManager', 'LobbyManager', 'RoomManager', 'ServerManager',
      'MonsterManager', 'HuntManager', 'GameMode',
      'Holdable', 'HoldableObject', 'TransferrableObject', 'EquipmentManager',
      'VersionCheck', 'CosmeticData', 'CosmeticSource', 'UnlockNode', 'StoreItem', 'ShopItem',
      'PlayerMovement', 'CharacterController', 'Locomotion', 'MovementController',
      'ArmLength', 'HandController', 'GripController', 'PullController'
    ];

    for (var t = 0; t < targetClasses.length; t++) {
      for (var ci = 0; ci < cc; ci++) {
        var klass = il2cpp_image_get_class(image, ci);
        if (klass.isNull()) continue;
        var namePtr = il2cpp_class_get_name(klass);
        if (namePtr.isNull()) continue;
        var className = namePtr.readCString();
        if (className !== targetClasses[t]) continue;

        var nsPtr = il2cpp_class_get_namespace(klass);
        var ns = nsPtr.isNull() ? '' : nsPtr.readCString();
        console.log(TAG + ' Found: ' + (ns ? ns + '.' : '') + className);

        // Log all methods and fields for tuning
        var methods = listMethods(klass);
        for (var mi = 0; mi < methods.length; mi++) {
          console.log(TAG + '   M: ' + className + '.' + methods[mi].name);
        }
        var fields = listFields(klass);
        for (var fi = 0; fi < fields.length; fi++) {
          console.log(TAG + '   F: ' + className + '.' + fields[fi].name + ' @' + fields[fi].offset);
        }

        // --- Hook specific methods by class ---
        for (var mi2 = 0; mi2 < methods.length; mi2++) {
          var mn = methods[mi2].name;
          var mptr = methods[mi2].ptr;

          // BAN SYSTEM
          if (className === 'BanSystem' || className === 'BanCheck') {
            if (mn === 'get_IsBanned' || mn === 'IsBanned' || mn === 'CheckBan') {
              try {
                Interceptor.attach(mptr, { onLeave: function (r) { r.replace(ptr(0)); } });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> false');
              } catch (e) {}
            }
          }

          // VERSION CHECK
          if (className === 'VersionCheck') {
            if (mn === 'get_IsValid' || mn === 'IsValid' || mn === 'CheckVersion') {
              try {
                Interceptor.attach(mptr, { onLeave: function (r) { r.replace(ptr(1)); } });
                console.log(TAG + ' HOOKED: VersionCheck.' + mn + ' -> true');
              } catch (e) {}
            }
          }

          // COSMETIC UNLOCK
          if (className === 'CosmeticData' || className === 'CosmeticSource' ||
              className === 'UnlockNode' || className === 'StoreItem' || className === 'ShopItem') {
            if (mn.match(/get_IsUnlocked|get_IsOwned|IsOwned|IsUnlocked|get_CanAfford|CanAfford/)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) { if (MODS.all_cosmetics || MODS.all_bundles) r.replace(ptr(1)); }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> true');
              } catch (e) {}
            }
          }

          // ANTI-CHEAT CLASSES
          if (className === 'AntiCheat' || className === 'AntiCheatManager' || className === 'SecurityManager') {
            try {
              if (il2cpp_compile_method) {
                var compiled = il2cpp_compile_method(methods[mi2].info);
                if (compiled && !compiled.isNull()) {
                  Memory.protect(compiled, 4, 'rwx');
                  compiled.writeU32(0xD65F03C0); // ARM64 RET
                  console.log(TAG + ' NOP: ' + className + '.' + mn);
                }
              }
            } catch (e) {}
          }

          // MOVEMENT MODS: arm length, pull, speed
          if (className === 'Player' || className === 'GorillaLocomotion' ||
              className === 'VRRig' || className === 'VRPlayer' || className === 'LocalPlayer' ||
              className === 'PlayerMovement' || className === 'Locomotion') {

            // LONG ARMS: hook arm scale / hand distance getters
            if (mn.match(/get_ArmLength|get_ArmScale|get_HandScale|get_ArmMultiplier|get_ReachDistance|get_MaxReach/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) {
                    if (MODS.long_arms) {
                      var buf = Memory.alloc(4);
                      buf.writeFloat(SETTINGS.arm_length);
                      r.replace(ptr(buf.readU32()));
                    }
                  }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> arm_length');
              } catch (e) {}
            }

            // SPEED BOOST: multiply movement speed
            if (mn.match(/get_Speed|get_MoveSpeed|get_MaxSpeed|get_WalkSpeed|get_RunSpeed|get_SprintSpeed/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) {
                    if (MODS.speed_boost) {
                      var raw = r.toInt32();
                      var buf = Memory.alloc(4);
                      buf.writeU32(raw >>> 0);
                      var fval = buf.readFloat();
                      if (fval > 0.1 && fval < 200) {
                        fval *= SETTINGS.speed_mult;
                        buf.writeFloat(fval);
                        r.replace(ptr(buf.readU32()));
                      }
                    }
                  }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> speed_mult');
              } catch (e) {}
            }

            // FLY MODE
            if (mn.match(/get_IsGrounded|IsGrounded|CanFly|get_UseGravity|get_Gravity/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) {
                    if (MODS.fly_mode) {
                      if (mn.match(/IsGrounded|UseGravity|Gravity/i)) r.replace(ptr(0));
                      else r.replace(ptr(1));
                    }
                  }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> fly');
              } catch (e) {}
            }

            // NOCLIP
            if (mn.match(/CheckCollision|OnCollision|get_HasCollider/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) { if (MODS.noclip) r.replace(ptr(0)); }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> noclip');
              } catch (e) {}
            }

            // PULL MOD: hook grab/pull force
            if (mn.match(/get_PullForce|get_GrabForce|get_SwingForce|get_ClimbSpeed|get_GripStrength/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) {
                    if (MODS.pull_mod) {
                      var buf = Memory.alloc(4);
                      buf.writeFloat(SETTINGS.pull_force);
                      r.replace(ptr(buf.readU32()));
                    }
                  }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> pull_force');
              } catch (e) {}
            }
          }

          // HOLDABLE / EQUIPMENT
          if (className === 'Holdable' || className === 'HoldableObject' ||
              className === 'TransferrableObject' || className === 'EquipmentManager') {
            if (mn.match(/get_CanGrab|CanPickUp|IsAvailable|get_IsEnabled|get_CanEquip|get_IsOwned/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) { if (MODS.custom_holdable) r.replace(ptr(1)); }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> holdable');
              } catch (e) {}
            }
          }

          // GAME / LOBBY / ROOM
          if (className === 'GameManager' || className === 'LobbyManager' ||
              className === 'RoomManager' || className === 'ServerManager') {
            if (mn.match(/IsMapLocked|get_IsMapAvailable|CanAccessMap|IsLevelLocked|get_IsPrivate|get_IsVIP/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) {
                    if (MODS.all_maps || MODS.owner_menu) {
                      if (mn.match(/IsLocked|IsPrivate/i)) r.replace(ptr(0));
                      else r.replace(ptr(1));
                    }
                  }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn);
              } catch (e) {}
            }
          }

          // MONSTER / HUNT
          if (className === 'MonsterManager' || className === 'HuntManager' || className === 'GameMode') {
            if (mn.match(/CanBecomeMonster|IsMonsterAvailable|CanTransform|CanPickMonster|get_IsMonster|ForceMonster/i)) {
              try {
                Interceptor.attach(mptr, {
                  onLeave: function (r) { if (MODS.monster_mode) r.replace(ptr(1)); }
                });
                console.log(TAG + ' HOOKED: ' + className + '.' + mn + ' -> monster');
              } catch (e) {}
            }
          }
        }
      }
    }

    console.log(TAG + ' IL2CPP runtime mods applied');
  }

  // ================================================================
  // 5. JAVA JSON RESPONSE MANIPULATION (server-side role/cosmetic spoofing)
  // ================================================================
  function hookJavaJSON() {
    Java.perform(function () {
      try {
        var JO = Java.use('org.json.JSONObject');

        JO.getString.overload('java.lang.String').implementation = function (key) {
          var val = this.getString(key);
          var lk = key.toLowerCase();
          if (MODS.staff_role || MODS.owner_menu) {
            if (lk === 'role' || lk === 'user_role' || lk === 'permission_level') return 'owner';
            if (lk === 'display_role' || lk === 'badge') return 'Owner';
          }
          return val;
        };

        JO.getBoolean.overload('java.lang.String').implementation = function (key) {
          var val = this.getBoolean(key);
          var lk = key.toLowerCase();
          if (MODS.staff_role && (lk === 'is_staff' || lk === 'is_dev' || lk === 'is_admin' || lk === 'is_mod' || lk === 'is_owner')) return true;
          if (MODS.all_cosmetics && (lk === 'is_owned' || lk === 'is_unlocked' || lk === 'is_purchased' || lk === 'has_item' || lk === 'is_bundle_owned')) return true;
          if (MODS.staff_door && (lk === 'can_access_mod_room' || lk === 'mod_room_access' || lk === 'has_mod_access' || lk === 'staff_door' || lk === 'can_enter_staff_room')) return true;
          if (MODS.anti_ban && (lk === 'is_banned' || lk === 'is_suspended' || lk === 'is_flagged')) return false;
          if (MODS.all_maps && (lk === 'is_map_locked' || lk === 'is_restricted')) return false;
          return val;
        };

        JO.getInt.overload('java.lang.String').implementation = function (key) {
          var val = this.getInt(key);
          var lk = key.toLowerCase();
          if (MODS.free_shop && (lk === 'price' || lk === 'cost')) return 0;
          if (MODS.inf_currency && (lk === 'balance' || lk === 'coins' || lk === 'currency' || lk === 'gold' || lk === 'credits')) return 999999;
          if (MODS.staff_role && (lk === 'permission_level' || lk === 'role_level')) return 99;
          if (MODS.owner_menu && (lk === 'level' || lk === 'player_level')) return 100;
          return val;
        };

        console.log(TAG + ' Java JSON hooks installed');
      } catch (e) {
        console.log(TAG + ' Java JSON hooks skipped: ' + e.message);
      }

      // SSL pinning bypass for server comms
      try {
        var TM = Java.use('com.android.org.conscrypt.TrustManagerImpl');
        TM.checkTrustedRecursive.implementation = function () { return Java.use('java.util.ArrayList').$new(); };
      } catch (e) {}
      try {
        var CP = Java.use('okhttp3.CertificatePinner');
        CP.check.overload('java.lang.String', 'java.util.List').implementation = function () { return; };
      } catch (e) {}
    });
  }

  // ================================================================
  // 6. BROAD CLASS SCAN FOR MOVEMENT MODS (GorillaLocomotion pattern)
  // ================================================================
  function scanMovementClasses() {
    if (!il2cpp) return;
    console.log(TAG + ' Scanning movement classes...');

    var domain = il2cpp_domain_get();
    var sizePtr = Memory.alloc(4);
    var asms = il2cpp_domain_get_assemblies(domain, sizePtr);
    var asmN = sizePtr.readU32();
    var movHooks = 0;

    for (var a = 0; a < asmN; a++) {
      var asm = asms.add(a * Process.pointerSize).readPointer();
      var img = il2cpp_assembly_get_image(asm);
      if (img.isNull()) continue;
      var cc = il2cpp_image_get_class_count(img);

      for (var c = 0; c < cc; c++) {
        var klass = il2cpp_image_get_class(img, c);
        if (klass.isNull()) continue;
        var namePtr = il2cpp_class_get_name(klass);
        if (namePtr.isNull()) continue;
        var name = namePtr.readCString();

        // Find any class with arm/hand/grab/pull/locomotion in name
        if (!name.match(/Arm|Hand|Grab|Pull|Locomotion|Swing|Climb|Grip|Reach|VRHand|Controller/i)) continue;

        var methods = listMethods(klass);
        for (var mi = 0; mi < methods.length; mi++) {
          var mn = methods[mi].name;

          // ARM LENGTH
          if (mn.match(/get_ArmLength|get_ArmScale|get_HandScale|get_ArmMultiplier|get_ReachDistance|get_MaxReach|get_HandDistance|get_FingerLength/i)) {
            try {
              Interceptor.attach(methods[mi].ptr, {
                onLeave: function (r) {
                  if (MODS.long_arms) {
                    var buf = Memory.alloc(4);
                    buf.writeFloat(SETTINGS.arm_length);
                    r.replace(ptr(buf.readU32()));
                  }
                }
              });
              movHooks++;
              console.log(TAG + ' ARM: ' + name + '.' + mn);
            } catch (e) {}
          }

          // PULL FORCE
          if (mn.match(/get_PullForce|get_GrabForce|get_SwingForce|get_ClimbSpeed|get_GripStrength|get_PullSpeed|get_GrabStrength/i)) {
            try {
              Interceptor.attach(methods[mi].ptr, {
                onLeave: function (r) {
                  if (MODS.pull_mod) {
                    var buf = Memory.alloc(4);
                    buf.writeFloat(SETTINGS.pull_force);
                    r.replace(ptr(buf.readU32()));
                  }
                }
              });
              movHooks++;
              console.log(TAG + ' PULL: ' + name + '.' + mn);
            } catch (e) {}
          }

          // SPEED
          if (mn.match(/get_Speed|get_MoveSpeed|get_MaxSpeed|get_WalkSpeed|get_SprintSpeed|get_RunSpeed/i)) {
            try {
              Interceptor.attach(methods[mi].ptr, {
                onLeave: function (r) {
                  if (MODS.speed_boost) {
                    var raw = r.toInt32();
                    var buf = Memory.alloc(4);
                    buf.writeU32(raw >>> 0);
                    var fval = buf.readFloat();
                    if (fval > 0.1 && fval < 200) {
                      fval *= SETTINGS.speed_mult;
                      buf.writeFloat(fval);
                      r.replace(ptr(buf.readU32()));
                    }
                  }
                }
              });
              movHooks++;
              console.log(TAG + ' SPEED: ' + name + '.' + mn);
            } catch (e) {}
          }
        }
      }
    }
    console.log(TAG + ' Movement scan: ' + movHooks + ' hooks');
  }

  // ================================================================
  // MAIN INIT
  // ================================================================
  console.log(TAG + ' ========================================');
  console.log(TAG + ' Null Meridian - Gilla Root Mod v1.0');
  console.log(TAG + ' by Jolly / Null Meridian Interactive');
  console.log(TAG + ' ========================================');

  // Phase 1: Immediate (before game libs load)
  installRootHide();
  bypassOVR();

  // Phase 2: Wait for game libs
  var sbDone = false;
  var il2cppDone = false;
  var phase2Timer = setInterval(function () {
    // Silverback
    if (!sbDone && Process.findModuleByName('libsilverback.so')) {
      sbDone = true;
      bypassSilverback();
    }
    // IL2CPP
    if (!il2cppDone && Process.findModuleByName('libil2cpp.so')) {
      il2cppDone = true;
      clearInterval(phase2Timer);
      console.log(TAG + ' libil2cpp.so loaded, waiting for init...');
      setTimeout(function () {
        if (!resolveIL2CPP()) {
          console.log(TAG + ' IL2CPP resolve failed');
          return;
        }
        // Phase 3: Full IL2CPP mods
        bypassCodeStageIL2CPP();
        bypassCodeStageExports();
        scanExports();
        applyIL2CPPMods();
        scanMovementClasses();
        hookJavaJSON();
        console.log(TAG + ' ========================================');
        console.log(TAG + ' ALL MODS ACTIVE');
        console.log(TAG + ' Staff: ' + MODS.staff_role + ' | Owner: ' + MODS.owner_menu);
        console.log(TAG + ' Cosmetics: ' + MODS.all_cosmetics + ' | Bundles: ' + MODS.all_bundles);
        console.log(TAG + ' GodMode: ' + MODS.godmode + ' | LongArms: ' + MODS.long_arms);
        console.log(TAG + ' Speed: ' + MODS.speed_boost + ' | Pull: ' + MODS.pull_mod);
        console.log(TAG + ' Fly: ' + MODS.fly_mode + ' | Monster: ' + MODS.monster_mode);
        console.log(TAG + ' AntiCheat: REMOVED | RootHide: ON');
        console.log(TAG + ' ========================================');
      }, 8000);
    }
  }, 500);

  // Safety timeout
  setTimeout(function () {
    clearInterval(phase2Timer);
    if (!il2cppDone) {
      console.log(TAG + ' TIMEOUT: IL2CPP never loaded, export-only mode');
      if (il2cpp) { scanExports(); hookJavaJSON(); }
    }
  }, 60000);

})();
