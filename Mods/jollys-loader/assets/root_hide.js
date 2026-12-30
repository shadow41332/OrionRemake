/*
 * Jollys Loader - Root & Frida Hide
 * Native + Java level hiding
 *
 * Native hooks run at spawn time (before app code) to hide
 * Frida artifacts from /proc/maps, file system, thread names.
 * Java hooks hide root from Android framework checks.
 */

'use strict';

// ===================================================================
// POLYFILL: Process.attachModuleObserver (for Frida < 16)
// Without this, TruffleLoader and ALL IL2CPP hooks fail.
// Simulates the observer by polling enumerateModulesSync every 250ms.
// This MUST run before anything else in the bundle.
// ===================================================================
if (typeof Process !== 'undefined' && typeof Process.attachModuleObserver !== 'function') {
    (function() {
        var known = {};
        Process.attachModuleObserver = function(observer) {
            try {
                Process.enumerateModulesSync().forEach(function(mod) {
                    known[mod.path] = true;
                    try { if (observer.onModuleLoaded) observer.onModuleLoaded(mod); } catch(e) {}
                });
            } catch(e) {}
            var iv = setInterval(function() {
                try {
                    Process.enumerateModulesSync().forEach(function(mod) {
                        if (!known[mod.path]) {
                            known[mod.path] = true;
                            try { if (observer.onModuleLoaded) observer.onModuleLoaded(mod); } catch(e) {}
                        }
                    });
                } catch(e) {}
            }, 250);
            return { detach: function() { clearInterval(iv); } };
        };
        console.log('[hide] polyfill: Process.attachModuleObserver installed');
    })();
}

// ===================================================================
// NATIVE FRIDA HIDING (no Java dependency, runs immediately)
// ===================================================================
(function nativeHide() {
  var FRIDA_WORDS = ['frida', 'gadget', 'gum-js', 'gmain', 'linjector', 're.frida', 'frida-agent'];
  var pid = Process.id;
  var mapsFds = {};

  function isFridaString(str) {
    if (!str) return false;
    var lower = str.toLowerCase();
    for (var i = 0; i < FRIDA_WORDS.length; i++) {
      if (lower.indexOf(FRIDA_WORDS[i]) !== -1) return true;
    }
    return false;
  }

  function isMapsPath(path) {
    if (!path) return false;
    return path.indexOf('/proc/self/maps') !== -1 ||
           path.indexOf('/proc/' + pid + '/maps') !== -1 ||
           path.indexOf('/proc/self/task') !== -1 ||
           path.indexOf('/proc/' + pid + '/task') !== -1;
  }

  function isStatusPath(path) {
    if (!path) return false;
    return path.indexOf('/proc/self/status') !== -1 ||
           path.indexOf('/proc/' + pid + '/status') !== -1;
  }

  // Hook openat (Android primarily uses openat)
  try {
    var openatPtr = Module.findExportByName('libc.so', 'openat');
    if (openatPtr) {
      Interceptor.attach(openatPtr, {
        onEnter: function (args) {
          try {
            var path = args[1].readCString();
            this.trackMaps = isMapsPath(path);
            this.trackStatus = isStatusPath(path);
            if (path && isFridaString(path)) {
              this.blockOpen = true;
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          var fd = retval.toInt32();
          if (this.blockOpen && fd >= 0) {
            retval.replace(-1);
            return;
          }
          if (fd >= 0 && (this.trackMaps || this.trackStatus)) {
            mapsFds[fd] = this.trackMaps ? 'maps' : 'status';
          }
        }
      });
    }
  } catch (e) {}

  // Hook open (fallback)
  try {
    var openPtr = Module.findExportByName('libc.so', 'open');
    if (openPtr) {
      Interceptor.attach(openPtr, {
        onEnter: function (args) {
          try {
            var path = args[0].readCString();
            this.trackMaps = isMapsPath(path);
            this.trackStatus = isStatusPath(path);
            if (path && isFridaString(path)) {
              this.blockOpen = true;
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          var fd = retval.toInt32();
          if (this.blockOpen && fd >= 0) {
            retval.replace(-1);
            return;
          }
          if (fd >= 0 && (this.trackMaps || this.trackStatus)) {
            mapsFds[fd] = this.trackMaps ? 'maps' : 'status';
          }
        }
      });
    }
  } catch (e) {}

  // Hook read() to filter frida lines from /proc/self/maps
  try {
    var readPtr = Module.findExportByName('libc.so', 'read');
    if (readPtr) {
      Interceptor.attach(readPtr, {
        onEnter: function (args) {
          this.fd = args[0].toInt32();
          this.buf = args[1];
          this.fdType = mapsFds[this.fd] || null;
        },
        onLeave: function (retval) {
          if (!this.fdType) return;
          var size = retval.toInt32();
          if (size <= 0) return;
          try {
            var content = this.buf.readUtf8String(size);
            if (!content) return;

            if (this.fdType === 'maps') {
              var dominated = false;
              for (var i = 0; i < FRIDA_WORDS.length; i++) {
                if (content.toLowerCase().indexOf(FRIDA_WORDS[i]) !== -1) {
                  dominated = true;
                  break;
                }
              }
              if (dominated) {
                var lines = content.split('\n');
                var filtered = [];
                for (var j = 0; j < lines.length; j++) {
                  if (!isFridaString(lines[j])) filtered.push(lines[j]);
                }
                var result = filtered.join('\n');
                this.buf.writeUtf8String(result);
                retval.replace(result.length);
              }
            }

            if (this.fdType === 'status' && content.indexOf('TracerPid') !== -1) {
              var patched = content.replace(/TracerPid:\s*\d+/, 'TracerPid:\t0');
              this.buf.writeUtf8String(patched);
              retval.replace(patched.length);
            }
          } catch (e) {}
        }
      });
    }
  } catch (e) {}

  // Track close to clean up
  try {
    var closePtr = Module.findExportByName('libc.so', 'close');
    if (closePtr) {
      Interceptor.attach(closePtr, {
        onEnter: function (args) {
          delete mapsFds[args[0].toInt32()];
        }
      });
    }
  } catch (e) {}

  // Hook access() to hide frida files on disk
  try {
    var accessPtr = Module.findExportByName('libc.so', 'access');
    if (accessPtr) {
      Interceptor.attach(accessPtr, {
        onEnter: function (args) {
          try {
            var path = args[0].readCString();
            if (path && isFridaString(path)) this.hide = true;
          } catch (e) {}
        },
        onLeave: function (retval) {
          if (this.hide) retval.replace(-1);
        }
      });
    }
  } catch (e) {}

  // Hook stat/lstat to hide frida files
  try {
    var statNames = ['stat', 'lstat', '__lxstat', 'stat64', 'lstat64'];
    for (var s = 0; s < statNames.length; s++) {
      var statPtr = Module.findExportByName('libc.so', statNames[s]);
      if (statPtr) {
        Interceptor.attach(statPtr, {
          onEnter: function (args) {
            try {
              var path = args[0].readCString();
              if (path && isFridaString(path)) this.hide = true;
            } catch (e) {}
          },
          onLeave: function (retval) {
            if (this.hide) retval.replace(-1);
          }
        });
      }
    }
  } catch (e) {}

  // Rename frida thread names to something normal
  try {
    var pthreadSetName = Module.findExportByName('libc.so', 'pthread_setname_np');
    if (pthreadSetName) {
      Interceptor.attach(pthreadSetName, {
        onEnter: function (args) {
          try {
            var name = args[1].readCString();
            if (name && isFridaString(name)) {
              args[1].writeUtf8String('binder:' + pid);
            }
          } catch (e) {}
        }
      });
    }
  } catch (e) {}

  // Block connections to Frida's default port (27042/27043)
  try {
    var connectPtr = Module.findExportByName('libc.so', 'connect');
    if (connectPtr) {
      Interceptor.attach(connectPtr, {
        onEnter: function (args) {
          try {
            var sockaddr = args[1];
            var family = sockaddr.readU16();
            if (family === 2) {
              var port = (sockaddr.add(2).readU8() << 8) | sockaddr.add(3).readU8();
              if (port === 27042 || port === 27043) {
                this.blockPort = true;
              }
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          if (this.blockPort) retval.replace(-1);
        }
      });
    }
  } catch (e) {}

  // Hook strstr to block frida string detection in app code
  try {
    var strstrPtr = Module.findExportByName('libc.so', 'strstr');
    if (strstrPtr) {
      Interceptor.attach(strstrPtr, {
        onEnter: function (args) {
          this.fridaNeedle = false;
          try {
            var needle = args[1].readCString();
            if (needle && isFridaString(needle)) {
              this.fridaNeedle = true;
            }
          } catch (e) {}
        },
        onLeave: function (retval) {
          if (this.fridaNeedle && !retval.isNull()) {
            retval.replace(ptr(0));
          }
        }
      });
    }
  } catch (e) {}

  // Hook dl_iterate_phdr to hide frida modules from library enumeration
  try {
    var dlIterPhdr = Module.findExportByName(null, 'dl_iterate_phdr');
    if (dlIterPhdr) {
      Interceptor.attach(dlIterPhdr, {
        onEnter: function(args) {
          var origCb = args[0];
          var wrappedCb = new NativeCallback(function(info, size, data) {
            try {
              var namePtr = info.add(Process.pointerSize).readPointer();
              if (!namePtr.isNull()) {
                var name = namePtr.readCString();
                if (name && isFridaString(name)) return 0;
              }
            } catch(e) {}
            return new NativeFunction(origCb, 'int', ['pointer', 'uint64', 'pointer'])(info, size, data);
          }, 'int', ['pointer', 'uint64', 'pointer']);
          this._wrappedCb = wrappedCb;
          args[0] = wrappedCb;
        }
      });
    }
  } catch (e) {}

  // Hook __system_property_get to hide root props at native level
  try {
    var sysPropGet = Module.findExportByName('libc.so', '__system_property_get');
    if (sysPropGet) {
      Interceptor.attach(sysPropGet, {
        onEnter: function(args) {
          try {
            this.propName = args[0].readCString();
            this.valueBuf = args[1];
          } catch(e) {}
        },
        onLeave: function(retval) {
          if (!this.propName) return;
          var spoofs = {
            'ro.debuggable': '0',
            'ro.secure': '1',
            'ro.build.tags': 'release-keys',
            'ro.build.type': 'user',
            'service.adb.root': '0',
            'ro.build.selinux': '1'
          };
          var val = spoofs[this.propName];
          if (val) {
            this.valueBuf.writeUtf8String(val);
          }
        }
      });
    }
  } catch (e) {}

  console.log('[hide] native frida hiding active');
})();

// ===================================================================
// JAVA ROOT HIDING
// ===================================================================
(function javaHide() {
  if (typeof Java === 'undefined' || !Java.available) return;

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
    '/data/adb/magisk', '/data/adb/ksu', '/system/bin/magisk'
  ];

  var ROOT_PACKAGES = [
    'com.koushikdutta.superuser', 'com.thirdparty.superuser',
    'eu.chainfire.supersu', 'com.noshufou.android.su',
    'com.zachspong.temprootremovejb', 'com.ramdroid.appquarantine',
    'com.ramdroid.appquarantinepro', 'com.koushikdutta.rommanager',
    'com.koushikdutta.rommanager.license', 'com.dimonvideo.luckypatcher',
    'com.chelpus.lackypatch', 'com.topjohnwu.magisk',
    'me.weishu.kernelsu', 'com.sukisu.nova', 'tir.am.isu',
    'io.github.vvb2060.magisk', 'com.formyhm.hideroot'
  ];

  function isRootPath(path) {
    if (!path) return false;
    for (var i = 0; i < ROOT_PATHS.length; i++) {
      if (path.indexOf(ROOT_PATHS[i]) !== -1) return true;
    }
    if (path.indexOf('frida') !== -1) return true;
    return false;
  }

  function isRootCommand(cmd) {
    if (!cmd) return false;
    var c = String(cmd).toLowerCase();
    return c.indexOf('which su') !== -1 || c.indexOf('/su') !== -1 ||
           c.indexOf('superuser') !== -1 || c.indexOf('magisk') !== -1 ||
           c.indexOf('kernelsu') !== -1 || c.indexOf('ksud') !== -1 ||
           c.indexOf('su -c') !== -1 || c.indexOf('frida') !== -1;
  }

  function isRootPackage(pkg) {
    if (!pkg) return false;
    return ROOT_PACKAGES.indexOf(String(pkg)) !== -1;
  }

  var silent;

  Java.perform(function () {
    try {
      var Runtime = Java.use('java.lang.Runtime');
      var arr = Java.array('java.lang.String', ['/system/bin/true']);
      silent = Runtime.getRuntime().exec(arr);
    } catch (e) { silent = null; }

    function fakeProcess() { return silent; }

    try {
      var File = Java.use('java.io.File');
      File.exists.implementation = function () {
        var path = null;
        try { path = this.getAbsolutePath(); } catch (e) { return this.exists(); }
        if (isRootPath(path)) {
          if (once('exists:' + path)) console.log('[hide] file hidden: ' + path);
          return false;
        }
        return this.exists();
      };
    } catch (e) {}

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
                text = first.getClass().isArray()
                  ? Array.prototype.join.call(first, ' ')
                  : String(first);
              }
            } catch (e) { text = ''; }
            if (isRootCommand(text)) {
              if (once('exec:' + text)) console.log('[hide] exec blocked: ' + text.slice(0, 90));
              var fp = fakeProcess();
              if (fp !== null) return fp;
            }
            return over.apply(this, arguments);
          };
        })(overloads[i]);
      }
    } catch (e) {}

    try {
      var PB = Java.use('java.lang.ProcessBuilder');
      PB.start.implementation = function () {
        var text = '';
        try { text = String(this.command()); } catch (e) { text = ''; }
        if (isRootCommand(text)) {
          if (once('pb:' + text)) console.log('[hide] builder blocked: ' + text.slice(0, 90));
          var fp = fakeProcess();
          if (fp !== null) return fp;
        }
        return this.start();
      };
    } catch (e) {}

    try {
      var Build = Java.use('android.os.Build');
      Build.TAGS.value = 'release-keys';
      Build.TYPE.value = 'user';
    } catch (e) {}

    try {
      var Props = Java.use('android.os.SystemProperties');
      var getters = Props.get.overloads;
      for (var j = 0; j < getters.length; j++) {
        (function (over) {
          if (over.argumentTypes.length !== 1) return;
          over.implementation = function (key) {
            var k = String(key);
            if (k === 'ro.debuggable') return '0';
            if (k === 'ro.secure') return '1';
            if (k === 'ro.build.tags') return 'release-keys';
            if (k === 'ro.build.type') return 'user';
            if (k === 'service.adb.root') return '0';
            if (k === 'init.svc.adbd') return 'stopped';
            return over.call(this, key);
          };
        })(getters[j]);
      }
    } catch (e) {}

    try {
      var PM = Java.use('android.app.ApplicationPackageManager');
      var gi = PM.getPackageInfo.overloads;
      for (var n = 0; n < gi.length; n++) {
        (function (over) {
          over.implementation = function () {
            var pkg = arguments.length > 0 ? String(arguments[0]) : '';
            if (isRootPackage(pkg)) {
              if (once('pkg:' + pkg)) console.log('[hide] package hidden: ' + pkg);
              var NNF = Java.use('android.content.pm.PackageManager$NameNotFoundException');
              throw NNF.$new(pkg);
            }
            return over.apply(this, arguments);
          };
        })(gi[n]);
      }
    } catch (e) {}

    try {
      var UFS = Java.use('java.io.UnixFileSystem');
      UFS.checkAccess.implementation = function (file, access) {
        var path = '';
        try { path = String(file); } catch (e) { path = ''; }
        if (isRootPath(path)) return false;
        return this.checkAccess(file, access);
      };
    } catch (e) {}

    try {
      var Debug = Java.use('android.os.Debug');
      Debug.isDebuggerConnected.implementation = function () { return false; };
      Debug.waitingForDebugger.implementation = function () { return false; };
    } catch (e) {}

    try {
      var TMI = Java.use('com.android.org.conscrypt.TrustManagerImpl');
      TMI.verifyChain.implementation = function (untrustedChain) {
        return untrustedChain;
      };
    } catch (e) {}

    console.log('[hide] root hiding active');
  });
})();
