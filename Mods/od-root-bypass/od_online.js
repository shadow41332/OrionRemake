'use strict';
(function () {
  var TAG = '[od]';
  var ST = Date.now();
  console.log(TAG + ' v8.1 - exit fix');

  var state = { ovrHooked: false, initCalls: 0, entCalls: 0, finishBlocked: 0, abortCalls: 0, fakesOut: 0 };
  var qbt = Date.now();
  var QW = 90000;

  // ---- FAKE MESSAGES (small pool) ----
  var POOL = [];
  for (var i = 0; i < 8; i++) POOL.push(Memory.alloc(512));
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

  // ---- EGL FIX ----
  try {
    var eglInit = Module.findExportByName('libEGL.so', 'eglInitialize');
    if (eglInit) {
      Interceptor.attach(eglInit, {
        onEnter: function (a) { this.maj = a[1]; this.min = a[2]; },
        onLeave: function (r) {
          if (r.toInt32() === 0) {
            console.log(TAG + ' EGL forced TRUE');
            r.replace(ptr(1));
            try { if (!this.maj.isNull()) this.maj.writeS32(1); } catch (e) {}
            try { if (!this.min.isNull()) this.min.writeS32(5); } catch (e) {}
          }
        }
      });
    }
  } catch (e) {}

  // ---- ABORT (return, don't sleep) ----
  try {
    var ab = Module.findExportByName(null, 'abort');
    if (ab) {
      Interceptor.replace(ab, new NativeCallback(function () {
        state.abortCalls++;
        console.log(TAG + ' BLOCKED abort #' + state.abortCalls);
        // just return, don't sleep (sleep causes ANR)
      }, 'void', []));
    }
  } catch (e) {}

  // Block raise/tgkill SIGABRT
  try {
    var ra = Module.findExportByName(null, 'raise');
    if (ra) Interceptor.attach(ra, { onEnter: function (a) { if (a[0].toInt32() === 6 && (Date.now() - qbt) < QW) a[0] = ptr(0); } });
  } catch (e) {}
  try {
    var tg = Module.findExportByName(null, 'tgkill');
    if (tg) Interceptor.attach(tg, { onEnter: function (a) { if (a[2].toInt32() === 6 && (Date.now() - qbt) < QW) a[2] = ptr(0); } });
  } catch (e) {}

  // ---- OVR HOOKS ----
  function hookOVR(lib) {
    if (state.ovrHooked) return;
    state.ovrHooked = true;
    var h = 0;
    var ln = lib.name;
    console.log(TAG + ' OVR: ' + ln);
    function fe(n) { return Module.findExportByName(ln, n) || Module.findExportByName(null, n); }

    // Replace init functions
    ['ovr_Platform_InitializeStandaloneOculus', 'ovr_PlatformInitializeWithAccessToken',
     'ovr_UnityInitWrapper', 'ovr_UnityInitWrapperStandalone', 'ovr_UnityInitGlobally'].forEach(function (nm) {
      var a = fe(nm);
      if (!a) return;
      try {
        Interceptor.replace(a, new NativeCallback(function () {
          state.initCalls++;
          var rid = nextRid++;
          console.log(TAG + ' INIT ' + nm + ' rid=' + rid);
          qFake(rid);
          return rid;
        }, 'uint64', ['pointer', 'pointer', 'pointer', 'pointer']));
        h++;
      } catch (e) {}
    });

    // Replace entitlement
    var ea = fe('ovr_Entitlement_GetIsViewerEntitled');
    if (ea) { try { Interceptor.replace(ea, new NativeCallback(function () { state.entCalls++; var rid = nextRid++; qFake(rid); return rid; }, 'uint64', [])); h++; } catch (e) {} }

    // Replace attestation
    ['ovr_DeviceApplicationIntegrity_GetAttestationToken', 'ovr_DeviceApplicationIntegrity_GetIntegrityToken'].forEach(function (nm) {
      var a = fe(nm);
      if (!a) return;
      try { Interceptor.replace(a, new NativeCallback(function () { var rid = nextRid++; qFake(rid); return rid; }, 'uint64', ['pointer'])); h++; } catch (e) {}
    });

    // IsError -> false
    var a = fe('ovr_Message_IsError');
    if (a) { Interceptor.attach(a, { onLeave: function (r) { if (r.toInt32() !== 0) r.replace(ptr(0)); } }); h++; }

    // Error code -> 0
    a = fe('ovr_Error_GetCode');
    if (a) { Interceptor.attach(a, { onLeave: function (r) { if (r.toInt32() !== 0) r.replace(ptr(0)); } }); h++; }

    // PopMessage -> inject fakes
    a = fe('ovr_PopMessage');
    if (a) {
      Interceptor.attach(a, {
        onLeave: function (r) {
          if (r.isNull() && fakeQ.length > 0) {
            r.replace(fakeQ.shift());
            state.fakesOut++;
            console.log(TAG + ' fake #' + state.fakesOut);
          }
        }
      });
      h++;
    }

    // GetError -> null for fakes
    a = fe('ovr_Message_GetError');
    if (a) { Interceptor.attach(a, { onEnter: function (a) { this.fk = isFk(a[0]); }, onLeave: function (r) { if (this.fk) r.replace(ptr(0)); } }); h++; }

    // FreeMessage -> nop for fakes
    a = fe('ovr_FreeMessage');
    if (a) { Interceptor.attach(a, { onEnter: function (a) { if (isFk(a[0])) { delete fakeMap[a[0].toString()]; a[0] = ptr(0); } } }); h++; }

    // IsInitialized -> true
    a = fe('ovr_Platform_IsInitialized');
    if (a) { Interceptor.attach(a, { onLeave: function (r) { if (r.toInt32() === 0) r.replace(ptr(1)); } }); h++; }

    // GetType
    a = fe('ovr_Message_GetType');
    if (a) { Interceptor.attach(a, { onEnter: function (a) { this.fk = isFk(a[0]); }, onLeave: function (r) { if (this.fk) r.replace(ptr(0x51B4A545)); } }); h++; }

    // GetRequestID
    a = fe('ovr_Message_GetRequestID');
    if (a) { Interceptor.attach(a, { onEnter: function (a) { this.rid = fakeMap[a[0].toString()] || 0; }, onLeave: function (r) { if (this.rid) r.replace(ptr(this.rid)); } }); h++; }

    // User ID
    a = fe('ovr_GetLoggedInUserID');
    if (a) { Interceptor.attach(a, { onLeave: function (r) { if (r.isNull() || r.toInt32() === 0) r.replace(ptr('1531674493353252')); } }); h++; }

    // HTTP transfer code
    a = fe('ovr_HttpTransferUpdate_GetResponseCode');
    if (a) { Interceptor.attach(a, { onLeave: function (r) { var c = r.toInt32(); if (c === 401 || c === 403 || c === 404) r.replace(ptr(200)); } }); h++; }

    console.log(TAG + ' OVR hooks: ' + h);
  }

  // ---- DLOPEN WATCH ----
  ['android_dlopen_ext', 'dlopen'].forEach(function (dn) {
    var d = Module.findExportByName(null, dn);
    if (!d) return;
    try {
      Interceptor.attach(d, {
        onEnter: function (a) { try { this.p = a[0].readUtf8String(); } catch (e) { this.p = null; } },
        onLeave: function () {
          if (!this.p || state.ovrHooked) return;
          if (this.p.toLowerCase().indexOf('ovrplatform') !== -1) {
            var lib = Process.findModuleByName('libovrplatformloader.so') || Process.findModuleByName('libovrplatform.so');
            if (lib) hookOVR(lib);
          }
        }
      });
    } catch (e) {}
  });

  // Immediate check
  try {
    var lib = Process.findModuleByName('libovrplatformloader.so') || Process.findModuleByName('libovrplatform.so');
    if (lib) { hookOVR(lib); } else { console.log(TAG + ' OVR not loaded, waiting...'); }
  } catch (e) {}

  // Fallback polling
  var poll = setInterval(function () {
    if (state.ovrHooked) { clearInterval(poll); return; }
    try {
      var lib = Process.findModuleByName('libovrplatformloader.so') || Process.findModuleByName('libovrplatform.so');
      if (lib) { hookOVR(lib); clearInterval(poll); }
    } catch (e) {}
  }, 50);
  setTimeout(function () { clearInterval(poll); }, 15000);

  // ---- SSL ----
  try {
    var sv = Module.findExportByName('libssl.so', 'SSL_CTX_set_verify');
    if (sv) Interceptor.attach(sv, { onEnter: function (a) { a[1] = ptr(0); } });
  } catch (e) {}

  // ---- EXIT BLOCKERS (must use replace, not attach!) ----
  try {
    var exAddr = Module.findExportByName(null, 'exit');
    if (exAddr) {
      var origExit = new NativeFunction(exAddr, 'void', ['int']);
      Interceptor.replace(exAddr, new NativeCallback(function (code) {
        if (Date.now() - qbt < QW) { console.log(TAG + ' BLOCKED exit(' + code + ')'); return; }
        origExit(code);
      }, 'void', ['int']));
    }
  } catch (e) {}
  try {
    var ex2Addr = Module.findExportByName(null, '_exit');
    if (ex2Addr) {
      var origExit2 = new NativeFunction(ex2Addr, 'void', ['int']);
      Interceptor.replace(ex2Addr, new NativeCallback(function (code) {
        if (Date.now() - qbt < QW) { console.log(TAG + ' BLOCKED _exit(' + code + ')'); return; }
        origExit2(code);
      }, 'void', ['int']));
    }
  } catch (e) {}

  // ---- JAVA MODS ----
  if (typeof Java !== 'undefined' && Java.available) {
    Java.perform(function () {
      // Block finish/kill
      try { Java.use('android.app.Activity').finish.overloads.forEach(function (ov) { ov.implementation = function () { if (Date.now() - qbt < QW) { state.finishBlocked++; console.log(TAG + ' BLK finish #' + state.finishBlocked); return; } return ov.apply(this, arguments); }; }); } catch (e) {}
      try { Java.use('android.app.Activity').finishAffinity.implementation = function () { if (Date.now() - qbt < QW) return; return this.finishAffinity(); }; } catch (e) {}
      try { Java.use('android.app.Activity').finishAndRemoveTask.implementation = function () { if (Date.now() - qbt < QW) return; return this.finishAndRemoveTask(); }; } catch (e) {}
      try { Java.use('android.os.Process').killProcess.implementation = function (p) { if (Date.now() - qbt < QW) return; return this.killProcess(p); }; } catch (e) {}
      try { Java.use('java.lang.System').exit.implementation = function (c) { if (Date.now() - qbt < QW) return; return this.exit(c); }; } catch (e) {}

      // ALL COSMETICS OWNED
      try {
        Java.use('org.json.JSONObject').put.overload('java.lang.String', 'boolean').implementation = function (k, v) {
          var ks = String(k);
          if (ks === 'owned' || ks === 'is_owned' || ks === 'unlocked' || ks === 'entitled' || ks === 'has_entitlement') return this.put(k, true);
          return this.put(k, v);
        };
        console.log(TAG + ' cosmetics unlocked');
      } catch (e) {}

      // ROLE = MODERATOR (yellow name tag)
      try {
        Java.use('org.json.JSONObject').getString.implementation = function (k) {
          var ks = String(k); var v = this.getString(k);
          if (ks === 'role' || ks === 'user_role') return 'moderator';
          return v;
        };
        console.log(TAG + ' role=moderator (yellow tag)');
      } catch (e) {}

      // HTTP fix for equip/purchase
      try {
        Java.use('java.net.HttpURLConnection').getResponseCode.implementation = function () {
          var c = this.getResponseCode(); var u = '';
          try { u = this.getURL().toString(); } catch (e) {}
          if ((u.indexOf('/equip') !== -1 || u.indexOf('/loadout') !== -1 || u.indexOf('/purchase') !== -1 || u.indexOf('/buy') !== -1) && c !== 200) return 200;
          return c;
        };
      } catch (e) {}

      // Installer spoof
      try {
        Java.use('android.app.ApplicationPackageManager').getInstallerPackageName.overloads.forEach(function (ov) {
          ov.implementation = function () {
            var p = arguments.length > 0 ? String(arguments[0]) : '';
            if (p.indexOf('AnotherAxiom') !== -1 || p.indexOf('A2') !== -1) return 'com.oculus.ocms';
            return ov.apply(this, arguments);
          };
        });
      } catch (e) {}
      console.log(TAG + ' java mods active');
    });
  }

  // ---- DIAGNOSTICS ----
  setTimeout(function () {
    console.log(TAG + ' ---- 10s ----');
    console.log(TAG + ' init:' + state.initCalls + ' ent:' + state.entCalls + ' fakes:' + state.fakesOut + ' finish:' + state.finishBlocked + ' abort:' + state.abortCalls + ' ovr:' + state.ovrHooked);
  }, 10000);
  setTimeout(function () {
    console.log(TAG + ' ---- 30s ----');
    console.log(TAG + ' init:' + state.initCalls + ' ent:' + state.entCalls + ' fakes:' + state.fakesOut + ' finish:' + state.finishBlocked + ' abort:' + state.abortCalls);
  }, 30000);

  console.log(TAG + ' v8.1 ready');
})();
