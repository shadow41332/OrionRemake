'use strict';
(function () {
  var TAG = '[od]';
  var ST = Date.now();
  console.log(TAG + ' ================================================');
  console.log(TAG + '   OD Online Mod v7.2 - no-freeze abort + no driftium cap');
  console.log(TAG + '   Null Meridian Interactive');
  console.log(TAG + ' ================================================');

  var state = {
    ovrHooked: false, popCalls: 0, popNulls: 0, msgsIn: 0,
    initForced: false, finishBlocked: 0, fakesOut: 0,
    initCalls: 0, entCalls: 0, dlCalls: 0, abortCalls: 0
  };

  // ---- FAKE MESSAGE SYSTEM ----
  var POOL = [];
  for (var fi = 0; fi < 16; fi++) POOL.push(Memory.alloc(512));
  var pidx = 0;
  var fakeQ = [];
  var fakeMap = {};
  var nextRid = 10001;

  function qFake(rid) {
    var h = POOL[pidx++ % POOL.length];
    for (var z = 0; z < 512; z += 8) h.add(z).writeU64(0);
    fakeMap[h.toString()] = rid;
    fakeQ.push(h);
  }
  function isFk(p) { return fakeMap[p.toString()] !== undefined; }

  // ---- MODULE LOAD TRACKER (50ms polling) ----
  var seenMods = {};
  var modTimer = setInterval(function () {
    try {
      var ms = Process.enumerateModules();
      for (var mi = 0; mi < ms.length; mi++) {
        var mn = ms[mi].name;
        if (seenMods[mn]) continue;
        seenMods[mn] = Date.now() - ST;
        var ml = mn.toLowerCase();
        if (ml.indexOf('ovr') !== -1 || ml.indexOf('oculus') !== -1 || ml.indexOf('egl') !== -1 || ml.indexOf('unreal') !== -1 || ml.indexOf('vrapi') !== -1 || ml.indexOf('openxr') !== -1) {
          console.log(TAG + ' MOD+: ' + mn + ' @' + seenMods[mn] + 'ms (' + Math.round(ms[mi].size / 1024) + 'K)');
        }
        if (!state.ovrHooked && (ml.indexOf('ovrplatformloader') !== -1 || ml.indexOf('ovrplatform.so') !== -1)) {
          console.log(TAG + ' TRACKER: OVR found @' + seenMods[mn] + 'ms');
          hookOVR(ms[mi]);
        }
      }
    } catch (e) {}
    if (Date.now() - ST > 15000) clearInterval(modTimer);
  }, 50);

  // ---- EGL CRASH FIX (hook BEFORE OVR, so it's ready) ----
  try {
    var eglLib = Process.findModuleByName('libEGL.so');
    if (eglLib) {
      var eglInit = Module.findExportByName('libEGL.so', 'eglInitialize');
      if (eglInit) {
        Interceptor.attach(eglInit, {
          onEnter: function (a) { this.dpy = a[0]; this.maj = a[1]; this.min = a[2]; },
          onLeave: function (r) {
            if (r.toInt32() === 0) {
              console.log(TAG + ' EGL: eglInitialize FAILED on dpy=' + this.dpy + ', forcing TRUE');
              r.replace(ptr(1));
              try { if (!this.maj.isNull()) this.maj.writeS32(1); } catch (e) {}
              try { if (!this.min.isNull()) this.min.writeS32(5); } catch (e) {}
            }
          }
        });
        console.log(TAG + ' EGL: eglInitialize hooked');
      }
      var eglCC = Module.findExportByName('libEGL.so', 'eglChooseConfig');
      if (eglCC) {
        Interceptor.attach(eglCC, {
          onLeave: function (r) {
            if (r.toInt32() === 0) {
              console.log(TAG + ' EGL: eglChooseConfig FAILED');
            }
          }
        });
        console.log(TAG + ' EGL: eglChooseConfig monitored');
      }
      var eglGetErr = Module.findExportByName('libEGL.so', 'eglGetError');
      if (eglGetErr) {
        Interceptor.attach(eglGetErr, {
          onLeave: function (r) {
            var e = r.toInt32();
            if (e !== 0x3000) console.log(TAG + ' EGL err: 0x' + e.toString(16));
          }
        });
      }
    } else {
      console.log(TAG + ' EGL: libEGL.so not loaded yet, will hook later');
    }
  } catch (e) { console.log(TAG + ' EGL hook err: ' + e); }

  // ---- ABORT HOOK (prevent crash but DON'T freeze the thread) ----
  var qbt = Date.now();
  var QW = 90000;
  try {
    var ab = Module.findExportByName(null, 'abort');
    if (ab) {
      Interceptor.replace(ab, new NativeCallback(function () {
        state.abortCalls++;
        var el = Date.now() - qbt;
        var tid = Process.getCurrentThreadId();
        console.log(TAG + ' ABORT #' + state.abortCalls + ' @' + el + 'ms (tid=' + tid + ')');
        if (el < QW) {
          console.log(TAG + ' ABORT suppressed (thread suspended silently)');
          // Suspend this thread with long sleeps instead of busy-wait
          // This keeps the thread alive but NOT consuming CPU
          // The main thread and other threads keep running normally
          while (true) {
            Thread.sleep(60);
          }
        }
        // After window, exit cleanly
        var _ex = Module.findExportByName(null, '_exit');
        if (_ex) new NativeFunction(_ex, 'void', ['int'])(1);
      }, 'void', []));
      console.log(TAG + ' abort replaced (no-freeze)');
    }
  } catch (e) { console.log(TAG + ' abort hook err: ' + e); }

  // ---- RAISE/SIGNAL HOOK (catch SIGABRT before it kills) ----
  try {
    var raiseAddr = Module.findExportByName(null, 'raise');
    if (raiseAddr) {
      Interceptor.attach(raiseAddr, {
        onEnter: function (a) {
          var sig = a[0].toInt32();
          if (sig === 6 && (Date.now() - qbt) < QW) {
            console.log(TAG + ' RAISE SIGABRT blocked');
            a[0] = ptr(0);
          }
        }
      });
      console.log(TAG + ' raise() hooked');
    }
  } catch (e) {}
  try {
    var tgkillAddr = Module.findExportByName(null, 'tgkill');
    if (tgkillAddr) {
      Interceptor.attach(tgkillAddr, {
        onEnter: function (a) {
          var sig = a[2].toInt32();
          if (sig === 6 && (Date.now() - qbt) < QW) {
            console.log(TAG + ' TGKILL SIGABRT blocked');
            a[2] = ptr(0);
          }
        }
      });
      console.log(TAG + ' tgkill() hooked');
    }
  } catch (e) {}

  // ---- OVR HOOKS ----
  function hookOVR(lib) {
    if (state.ovrHooked) return;
    state.ovrHooked = true;
    var h = 0;
    var ln = lib.name;
    console.log(TAG + ' OVR: ' + ln + ' (' + Math.round(lib.size / 1024) + 'K)');
    function fe(n) {
      var a = Module.findExportByName(ln, n);
      if (!a) a = Module.findExportByName(null, n);
      return a;
    }

    // REPLACE init functions entirely (never contact real OVR service)
    var initNames = [
      'ovr_Platform_InitializeStandaloneOculus',
      'ovr_PlatformInitializeWithAccessToken',
      'ovr_UnityInitWrapper',
      'ovr_UnityInitWrapperStandalone',
      'ovr_UnityInitGlobally'
    ];
    for (var ii = 0; ii < initNames.length; ii++) {
      var ia = fe(initNames[ii]);
      if (ia) {
        (function (nm, addr) {
          try {
            Interceptor.replace(addr, new NativeCallback(function () {
              state.initCalls++;
              var rid = nextRid++;
              console.log(TAG + ' INIT REPLACED: ' + nm + ' #' + state.initCalls + ' rid=' + rid);
              qFake(rid);
              return rid;
            }, 'uint64', ['pointer', 'pointer', 'pointer', 'pointer']));
            console.log(TAG + ' R: ' + nm);
            h++;
          } catch (e) {
            try {
              Interceptor.attach(addr, {
                onLeave: function (r) {
                  state.initCalls++;
                  var rv = r.toInt32();
                  console.log(TAG + ' INIT(att): ' + nm + ' rv=' + rv);
                  if (rv === 0 || r.isNull()) {
                    var rid = nextRid++;
                    r.replace(ptr(rid));
                    qFake(rid);
                    console.log(TAG + ' INIT forced rid=' + rid);
                  }
                }
              });
              console.log(TAG + ' H: ' + nm);
              h++;
            } catch (e2) { console.log(TAG + ' FAIL: ' + nm + ' ' + e2); }
          }
        })(initNames[ii], ia);
      }
    }

    // REPLACE entitlement
    var ea = fe('ovr_Entitlement_GetIsViewerEntitled');
    if (ea) {
      try {
        Interceptor.replace(ea, new NativeCallback(function () {
          state.entCalls++;
          var rid = nextRid++;
          console.log(TAG + ' ENT REPLACED #' + state.entCalls + ' rid=' + rid);
          qFake(rid);
          return rid;
        }, 'uint64', []));
        console.log(TAG + ' R: Entitlement');
        h++;
      } catch (e) {
        Interceptor.attach(ea, {
          onLeave: function (r) {
            state.entCalls++;
            if (r.toInt32() === 0 || r.isNull()) {
              var rid = nextRid++;
              r.replace(ptr(rid));
              qFake(rid);
            }
          }
        });
        console.log(TAG + ' H: Entitlement');
        h++;
      }
    }

    // REPLACE attestation (never contact Meta servers)
    var attNames = [
      'ovr_DeviceApplicationIntegrity_GetAttestationToken',
      'ovr_DeviceApplicationIntegrity_GetIntegrityToken'
    ];
    for (var ai = 0; ai < attNames.length; ai++) {
      var aa = fe(attNames[ai]);
      if (aa) {
        (function (nm, addr) {
          try {
            Interceptor.replace(addr, new NativeCallback(function () {
              var rid = nextRid++;
              console.log(TAG + ' ATT REPLACED: ' + nm + ' rid=' + rid);
              qFake(rid);
              return rid;
            }, 'uint64', ['pointer']));
            console.log(TAG + ' R: ' + nm);
            h++;
          } catch (e) { console.log(TAG + ' att replace fail: ' + nm); }
        })(attNames[ai], aa);
      }
    }

    // IsError -> false
    var a = fe('ovr_Message_IsError');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) { if (r.toInt32() !== 0) { r.replace(ptr(0)); } }
      });
      console.log(TAG + ' H: IsError->false'); h++;
    }

    // GetCode -> 0
    a = fe('ovr_Error_GetCode');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) {
          var c = r.toInt32();
          if (c !== 0) { console.log(TAG + ' Err code: ' + c); r.replace(ptr(0)); }
        }
      });
      console.log(TAG + ' H: GetCode->0'); h++;
    }

    // GetMessage -> empty
    a = fe('ovr_Error_GetMessage');
    if (a) {
      var emp = Memory.allocUtf8String('');
      Interceptor.attach(a, { onLeave: function (r) { r.replace(emp); } });
      console.log(TAG + ' H: GetMsg->empty'); h++;
    }

    // GetHttpCode -> 200
    a = fe('ovr_Error_GetHttpCode');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) { var c = r.toInt32(); if (c !== 0 && c !== 200) r.replace(ptr(200)); }
      });
      console.log(TAG + ' H: GetHttp->200'); h++;
    }

    // PopMessage -> inject fakes
    a = fe('ovr_PopMessage');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) {
          state.popCalls++;
          if (r.isNull()) {
            if (fakeQ.length > 0) {
              var fk = fakeQ.shift();
              r.replace(fk);
              state.fakesOut++;
              console.log(TAG + ' POP inject #' + state.fakesOut + ' @' + ((Date.now() - ST) / 1000).toFixed(1) + 's');
            } else {
              state.popNulls++;
            }
          } else {
            state.msgsIn++;
            if (state.msgsIn <= 30) console.log(TAG + ' POP real #' + state.msgsIn);
          }
        }
      });
      console.log(TAG + ' H: PopMessage'); h++;
    }

    // GetError -> null for fakes
    a = fe('ovr_Message_GetError');
    if (a) {
      Interceptor.attach(a, {
        onEnter: function (args) { this.fk = isFk(args[0]); },
        onLeave: function (r) { if (this.fk) r.replace(ptr(0)); }
      });
      console.log(TAG + ' H: GetError->null(fakes)'); h++;
    }

    // FreeMessage -> nop for fakes
    a = fe('ovr_FreeMessage');
    if (a) {
      Interceptor.attach(a, {
        onEnter: function (args) {
          if (isFk(args[0])) {
            delete fakeMap[args[0].toString()];
            args[0] = ptr(0);
          }
        }
      });
      console.log(TAG + ' H: FreeMessage'); h++;
    }

    // IsInitialized -> true
    a = fe('ovr_Platform_IsInitialized');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) {
          if (r.toInt32() === 0) {
            r.replace(ptr(1));
            if (!state.initForced) { console.log(TAG + ' FORCED IsInit->TRUE'); state.initForced = true; }
          }
        }
      });
      console.log(TAG + ' H: IsInitialized'); h++;
    }

    // GetType -> return reasonable types for fakes
    a = fe('ovr_Message_GetType');
    if (a) {
      Interceptor.attach(a, {
        onEnter: function (args) { this.fk = isFk(args[0]); },
        onLeave: function (r) {
          if (this.fk) {
            r.replace(ptr(0x51B4A545));
          }
        }
      });
      console.log(TAG + ' H: GetType'); h++;
    }

    // GetRequestID for fakes
    a = fe('ovr_Message_GetRequestID');
    if (a) {
      Interceptor.attach(a, {
        onEnter: function (args) {
          var k = args[0].toString();
          this.rid = fakeMap[k] || 0;
        },
        onLeave: function (r) {
          if (this.rid) r.replace(ptr(this.rid));
        }
      });
      console.log(TAG + ' H: GetRequestID'); h++;
    }

    // HTTP transfer
    a = fe('ovr_HttpTransferUpdate_GetResponseCode');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) { var c = r.toInt32(); if (c === 401 || c === 403 || c === 404) r.replace(ptr(200)); }
      });
      console.log(TAG + ' H: HttpTransfer'); h++;
    }

    // User ID
    a = fe('ovr_GetLoggedInUserID');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) {
          if (r.isNull() || r.toInt32() === 0) r.replace(ptr('1531674493353252'));
        }
      });
      console.log(TAG + ' H: UserID'); h++;
    }

    console.log(TAG + ' OVR hooks: ' + h);
  }

  // ---- DLOPEN HOOKS (expanded coverage) ----
  function setupDlopenHook() {
    var dlTargets = [
      { name: 'android_dlopen_ext', lib: null },
      { name: 'dlopen', lib: null },
      { name: '__loader_dlopen', lib: 'linker64' },
      { name: '__loader_android_dlopen_ext', lib: 'linker64' }
    ];
    var cnt = 0;
    for (var di = 0; di < dlTargets.length; di++) {
      var t = Module.findExportByName(dlTargets[di].lib, dlTargets[di].name);
      if (!t) continue;
      (function (name) {
        try {
          Interceptor.attach(t, {
            onEnter: function (a) {
              try { this.p = a[0].readUtf8String(); } catch (e) { this.p = null; }
            },
            onLeave: function () {
              if (!this.p) return;
              state.dlCalls++;
              var pl = this.p.toLowerCase();
              if (pl.indexOf('ovr') !== -1 || pl.indexOf('oculus') !== -1 || pl.indexOf('unreal') !== -1 || pl.indexOf('vrapi') !== -1 || pl.indexOf('openxr') !== -1) {
                console.log(TAG + ' DL(' + name + '): ' + this.p + ' @' + (Date.now() - ST) + 'ms');
              }
              if (state.ovrHooked) return;
              if (pl.indexOf('ovrplatform') !== -1) {
                var lib = null;
                var ns = ['libovrplatformloader.so', 'libovrplatform.so'];
                for (var ni = 0; ni < ns.length; ni++) {
                  try { lib = Process.findModuleByName(ns[ni]); if (lib) break; } catch (e) {}
                }
                if (lib) {
                  console.log(TAG + ' EARLY HOOK via ' + name + '!');
                  hookOVR(lib);
                }
              }
            }
          });
          cnt++;
        } catch (e) {}
      })(dlTargets[di].name);
    }
    console.log(TAG + ' dlopen hooks: ' + cnt);
  }
  setupDlopenHook();

  // Also try immediate check
  (function () {
    var ns = ['libovrplatformloader.so', 'libovrplatform.so'];
    for (var i = 0; i < ns.length; i++) {
      try {
        var lib = Process.findModuleByName(ns[i]);
        if (lib) {
          console.log(TAG + ' IMMEDIATE: ' + ns[i] + ' already loaded!');
          hookOVR(lib);
          return;
        }
      } catch (e) {}
    }
    console.log(TAG + ' OVR not loaded yet, waiting...');
  })();

  // ---- SSL ----
  try {
    var sv = Module.findExportByName('libssl.so', 'SSL_CTX_set_verify');
    if (sv) {
      Interceptor.attach(sv, { onEnter: function (a) { a[1] = ptr(0); } });
      console.log(TAG + ' SSL verify disabled');
    }
  } catch (e) {}

  // ---- SSL_read inventory intercept ----
  try {
    var ls = Process.findModuleByName('libssl.so');
    if (ls) {
      var sr = Module.findExportByName(ls.name, 'SSL_read');
      if (sr) {
        var bufs = {};
        Interceptor.attach(sr, {
          onEnter: function (a) { this.ssl = a[0]; this.buf = a[1]; this.num = a[2].toInt32(); },
          onLeave: function (rv) {
            var n = rv.toInt32(); if (n <= 0) return;
            try {
              var d = this.buf.readUtf8String(n); if (!d) return;
              var k = this.ssl.toString();
              if (!bufs[k]) bufs[k] = '';
              bufs[k] += d; var b = bufs[k];
              if (b.indexOf('"item') !== -1 || b.indexOf('"inventory') !== -1 || b.indexOf('"owned') !== -1) {
                var bs = b.indexOf('\r\n\r\n');
                if (bs !== -1) {
                  var body = b.substring(bs + 4);
                  try {
                    var p = JSON.parse(body);
                    if (p && (p.items || p.inventory || p.owned_items || Array.isArray(p))) {
                      var t = p.items || p.inventory || p.owned_items || p;
                      if (Array.isArray(t)) { for (var ti = 0; ti < t.length; ti++) { if (t[ti]) { t[ti].owned = true; t[ti].unlocked = true; if (t[ti].price !== undefined) t[ti].price = 0; } } }
                      var nb = JSON.stringify(p);
                      var nr = b.substring(0, bs + 4) + nb;
                      nr = nr.replace(/Content-Length:\s*\d+/i, 'Content-Length: ' + nb.length);
                      if (nr.length <= this.num) { this.buf.writeUtf8String(nr); rv.replace(nr.length); }
                      delete bufs[k]; return;
                    }
                  } catch (e) {}
                }
              }
              if (b.length > 65536) delete bufs[k];
            } catch (e) {}
          }
        });
        console.log(TAG + ' SSL_read hooked');
      }
    }
  } catch (e) {}

  // ---- EXIT BLOCKER ----
  try {
    var ex = Module.findExportByName(null, 'exit');
    if (ex) Interceptor.attach(ex, {
      onEnter: function (a) { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK exit'); a[0] = ptr(0); } }
    });
  } catch (e) {}
  try {
    var _ex = Module.findExportByName(null, '_exit');
    if (_ex) Interceptor.attach(_ex, {
      onEnter: function (a) { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK _exit'); a[0] = ptr(0); } }
    });
  } catch (e) {}

  // ---- JAVA ----
  if (typeof Java !== 'undefined' && Java.available) {
    Java.perform(function () {
      try {
        var Act = Java.use('android.app.Activity');
        Act.finish.overloads.forEach(function (ov) {
          ov.implementation = function () {
            if (Date.now() - qbt < QW) { state.finishBlocked++; console.log(TAG + ' BLK finish #' + state.finishBlocked); return; }
            return ov.apply(this, arguments);
          };
        });
      } catch (e) {}
      try { Java.use('android.app.Activity').finishAffinity.implementation = function () { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK finishAffinity'); return; } return this.finishAffinity(); }; } catch (e) {}
      try { Java.use('android.app.Activity').finishAndRemoveTask.implementation = function () { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK finishAndRemoveTask'); return; } return this.finishAndRemoveTask(); }; } catch (e) {}
      try { Java.use('android.os.Process').killProcess.implementation = function (p) { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK kill'); return; } return this.killProcess(p); }; } catch (e) {}
      try { Java.use('java.lang.System').exit.implementation = function (c) { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK System.exit'); return; } return this.exit(c); }; } catch (e) {}

      try {
        var JO = Java.use('org.json.JSONObject');
        JO.put.overload('java.lang.String', 'boolean').implementation = function (k, v) {
          var ks = String(k);
          if (ks === 'owned' || ks === 'is_owned' || ks === 'unlocked' || ks === 'entitled' || ks === 'has_entitlement') return this.put(k, true);
          return this.put(k, v);
        };
        console.log(TAG + ' JSON.put hooked');
      } catch (e) {}
      try {
        Java.use('org.json.JSONObject').getString.implementation = function (k) {
          var ks = String(k); var v = this.getString(k);
          if (ks === 'role' || ks === 'user_role') return 'admin';
          return v;
        };
        console.log(TAG + ' JSON.getString hooked');
      } catch (e) {}
      try {
        Java.use('java.net.HttpURLConnection').getResponseCode.implementation = function () {
          var c = this.getResponseCode(); var u = '';
          try { u = this.getURL().toString(); } catch (e) {}
          if ((u.indexOf('/equip') !== -1 || u.indexOf('/loadout') !== -1 || u.indexOf('/purchase') !== -1 || u.indexOf('/buy') !== -1) && c !== 200) return 200;
          return c;
        };
        console.log(TAG + ' HTTP hooked');
      } catch (e) {}
      try {
        var PM = Java.use('android.app.ApplicationPackageManager');
        if (PM.getInstallerPackageName) {
          PM.getInstallerPackageName.overloads.forEach(function (ov) {
            ov.implementation = function () {
              var p = arguments.length > 0 ? String(arguments[0]) : '';
              if (p.indexOf('AnotherAxiom') !== -1 || p.indexOf('A2') !== -1) return 'com.oculus.ocms';
              return ov.apply(this, arguments);
            };
          });
          console.log(TAG + ' Installer spoofed');
        }
      } catch (e) {}
    });
  }

  // ---- UE EXIT BLOCKER ----
  function hookUE() {
    var ue = null;
    try { ue = Process.findModuleByName('libUnreal.so'); } catch (e) {}
    if (!ue) { try { ue = Process.findModuleByName('libUE4.so'); } catch (e) {} }
    if (!ue) return false;
    console.log(TAG + ' UE: ' + ue.name + ' (' + Math.round(ue.size / (1024 * 1024)) + 'MB)');
    try {
      var s = ue.enumerateExports();
      for (var si = 0; si < s.length; si++) {
        if (s[si].name && s[si].name.indexOf('RequestExit') !== -1 && s[si].type === 'function') {
          Interceptor.attach(s[si].address, {
            onEnter: function (a) { if (Date.now() - qbt < QW) { console.log(TAG + ' BLK UE RequestExit'); a[0] = ptr(0); } }
          });
          console.log(TAG + ' UE RequestExit hooked');
          break;
        }
      }
    } catch (e) {}
    return true;
  }
  if (!hookUE()) {
    var uI = setInterval(function () { if (hookUE()) clearInterval(uI); }, 1000);
    setTimeout(function () { clearInterval(uI); }, 30000);
  }

  // ---- DIAGNOSTICS ----
  setTimeout(function () {
    console.log(TAG + ' ---- 10s DIAG ----');
    console.log(TAG + ' Init: ' + state.initCalls + ', Ent: ' + state.entCalls);
    console.log(TAG + ' Pop: ' + state.popCalls + '/' + state.popNulls + 'null/' + state.msgsIn + 'real/' + state.fakesOut + 'fake');
    console.log(TAG + ' finish: ' + state.finishBlocked + ', initForced: ' + state.initForced);
    console.log(TAG + ' dlCalls: ' + state.dlCalls + ', aborts: ' + state.abortCalls);
  }, 10000);
  setTimeout(function () {
    console.log(TAG + ' ---- 30s ----');
    console.log(TAG + ' Init: ' + state.initCalls + ', Ent: ' + state.entCalls + ', Pop: ' + state.popCalls + '/' + state.msgsIn + '/' + state.fakesOut);
    console.log(TAG + ' finish: ' + state.finishBlocked + ', aborts: ' + state.abortCalls);
  }, 30000);
  setTimeout(function () {
    console.log(TAG + ' ---- 60s ----');
    console.log(TAG + ' Init: ' + state.initCalls + ', Ent: ' + state.entCalls + ', Pop: ' + state.popCalls + '/' + state.msgsIn + '/' + state.fakesOut);
    console.log(TAG + ' aborts: ' + state.abortCalls);
  }, 60000);

  console.log(TAG + ' v7.2 loaded');
})();
