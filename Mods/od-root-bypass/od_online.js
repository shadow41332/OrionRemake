/*
 * OD Online Mod v4.0
 * Null Meridian Interactive
 *
 * Online mode: Quest is online via appsafety bypass hiding root from Meta.
 * No offline message replay needed. OVR auth works normally.
 * We just block attestation (detects root) and add mods.
 *
 * root_hide.js runs before this in the bundle (hides root + frida).
 */

'use strict';

var startTime = Date.now();
var ueLib = null;

function log(msg) { console.log('[od] ' + msg); }
function logv(msg) {}

// =========================================================================
// 1. OVR PLATFORM HOOKS (block attestation, let entitlement flow normally)
// =========================================================================
function hookOvrPlatform() {
  var ovrLib = null;
  try { ovrLib = Process.getModuleByName('libovrplatformloader.so'); } catch (e) {}
  if (!ovrLib) return false;

  log('OVR lib: ' + ovrLib.name + ' (' + (ovrLib.size / 1024).toFixed(0) + ' KB)');

  var attestFns = [
    'ovr_DeviceApplicationIntegrity_GetAttestationToken',
    'ovr_DeviceApplicationIntegrity_GetIntegrityToken',
    'ovr_Application_GetInstallerInfo'
  ];

  for (var i = 0; i < attestFns.length; i++) {
    var fn = Module.findExportByName(ovrLib.name, attestFns[i]);
    if (fn) {
      Interceptor.replace(fn, new NativeCallback(function () {
        return 0;
      }, 'uint64', ['pointer']));
      log('Blocked ' + attestFns[i]);
    }
  }

  // If entitlement fails even online, intercept the error response
  var ovrExports = ovrLib.enumerateExports();
  var entitleCount = 0;
  for (var j = 0; j < ovrExports.length; j++) {
    var name = ovrExports[j].name;
    if (name.indexOf('ovr_Message_IsError') !== -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onLeave: function (retval) {
            if (Date.now() - startTime < 30000) {
              retval.replace(0);
            }
          }
        });
      })(ovrExports[j]);
      entitleCount++;
      log('Hooked ' + name + ' (force no-error during startup)');
    }
  }

  log('OVR hooks: ' + (attestFns.length + entitleCount));
  return true;
}

// =========================================================================
// 2. QUIT BLOCKER (prevent early exit during startup)
// =========================================================================
function hookQuitBlocker() {
  if (!Java.available) return;
  Java.perform(function () {
    try {
      var Activity = Java.use('android.app.Activity');
      Activity.finish.implementation = function () {
        if (Date.now() - startTime < 30000) {
          log('BLOCKED Activity.finish');
          return;
        }
        this.finish();
      };
    } catch (e) {}
    try {
      var System = Java.use('java.lang.System');
      System.exit.implementation = function (code) {
        if (Date.now() - startTime < 30000) {
          log('BLOCKED System.exit(' + code + ')');
          return;
        }
        this.exit(code);
      };
    } catch (e) {}
  });
  log('Quit blockers active (30s window)');
}

// =========================================================================
// 3. SSL PINNING BYPASS
// =========================================================================
function hookSslPinning() {
  if (Java.available) {
    Java.perform(function () {
      try {
        var CertPinner = Java.use('okhttp3.CertificatePinner');
        CertPinner.check.overload('java.lang.String', 'java.util.List')
          .implementation = function () {};
        log('OkHttp3 SSL pin bypassed');
      } catch (e) {}
    });
  }

  var sslVerify = Module.findExportByName('libssl.so', 'SSL_CTX_set_verify');
  if (sslVerify) {
    Interceptor.attach(sslVerify, {
      onEnter: function (args) { args[1] = ptr(0); }
    });
    log('SSL_CTX_set_verify -> VERIFY_NONE');
  }
}

// =========================================================================
// 4. UE5 ENGINE HOOKS (cosmetics, admin, physics)
// =========================================================================
function hookUE5Engine() {
  var libNames = ['libUnreal.so', 'libUE4.so', 'liboriondrift.so', 'libA2.so'];
  for (var i = 0; i < libNames.length; i++) {
    try {
      ueLib = Process.getModuleByName(libNames[i]);
      if (ueLib) {
        log('UE library: ' + libNames[i] + ' (' + (ueLib.size / 1048576).toFixed(0) + ' MB)');
        break;
      }
    } catch (e) { ueLib = null; }
  }

  if (!ueLib) {
    var modules = Process.enumerateModules();
    for (var i = 0; i < modules.length; i++) {
      if (modules[i].size > 50000000 && modules[i].name.endsWith('.so')) {
        ueLib = modules[i];
        log('UE library (by size): ' + ueLib.name + ' (' + (ueLib.size / 1048576).toFixed(0) + ' MB)');
        break;
      }
    }
  }

  if (!ueLib) {
    log('UE library not found, skipping engine hooks');
    return;
  }

  var exports = ueLib.enumerateExports();
  var cosmeticHits = 0;
  var adminHits = 0;
  var exitHits = 0;
  var physicsHits = 0;

  for (var i = 0; i < exports.length; i++) {
    var name = exports[i].name;

    // Block early exits
    if (name.indexOf('RequestExit') !== -1 || name.indexOf('RequestEngineExit') !== -1) {
      (function (exp) {
        Interceptor.replace(exp.address, new NativeCallback(function () {
          if (Date.now() - startTime < 60000) {
            log('BLOCKED ' + exp.name);
            return;
          }
        }, 'void', []));
      })(exports[i]);
      exitHits++;
    }

    // Cosmetic ownership -> always true
    if (name.indexOf('HasCosmetic') !== -1 || name.indexOf('IsOwned') !== -1 ||
        name.indexOf('CosmeticOwned') !== -1 || name.indexOf('IsPurchased') !== -1 ||
        name.indexOf('CanEquip') !== -1 || name.indexOf('IsUnlocked') !== -1 ||
        name.indexOf('CheckOwnership') !== -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onLeave: function (retval) { retval.replace(1); }
        });
      })(exports[i]);
      cosmeticHits++;
    }

    // Admin/permission checks -> always true
    if (name.indexOf('IsAdmin') !== -1 || name.indexOf('IsMod') !== -1 ||
        name.indexOf('IsDev') !== -1 || name.indexOf('IsStaff') !== -1 ||
        name.indexOf('HasPermission') !== -1 || name.indexOf('CheckPermission') !== -1 ||
        name.indexOf('CanAccessAdmin') !== -1 || name.indexOf('IsAuthorized') !== -1 ||
        name.indexOf('CanUseGodMic') !== -1 || name.indexOf('CanUseDevCam') !== -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onLeave: function (retval) { retval.replace(1); }
        });
      })(exports[i]);
      adminHits++;
    }

    // Currency getters -> infinite
    if (name.indexOf('GetCurrency') !== -1 || name.indexOf('GetDriftium') !== -1 ||
        name.indexOf('GetBalance') !== -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onLeave: function (retval) { retval.replace(999999); }
        });
      })(exports[i]);
      cosmeticHits++;
    }

    // Boost -> infinite
    if ((name.indexOf('ConsumeBoost') !== -1 || name.indexOf('DrainBoost') !== -1 ||
         name.indexOf('UseBoost') !== -1) && name.indexOf('Get') === -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onEnter: function (args) {
            try { if (args.length > 1) args[1] = ptr(0); } catch (e) {}
          }
        });
      })(exports[i]);
      physicsHits++;
    }

    if (name.indexOf('GetBoost') !== -1 &&
        (name.indexOf('Amount') !== -1 || name.indexOf('Fuel') !== -1)) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onLeave: function (retval) { retval.replace(100); }
        });
      })(exports[i]);
      physicsHits++;
    }

    // Auth error UI -> block during startup
    if (name.indexOf('ShowError') !== -1 || name.indexOf('AuthFail') !== -1 ||
        name.indexOf('OnAuthFail') !== -1 || name.indexOf('EntitlementFail') !== -1 ||
        name.indexOf('QuitGame') !== -1 || name.indexOf('ShutdownGame') !== -1) {
      (function (exp) {
        Interceptor.attach(exp.address, {
          onEnter: function () {
            if (Date.now() - startTime < 60000) {
              log('BLOCKED UI: ' + exp.name);
            }
          },
          onLeave: function (retval) {
            if (Date.now() - startTime < 60000) retval.replace(0);
          }
        });
      })(exports[i]);
    }
  }

  log('UE5 hooks: exit=' + exitHits + ' cosmetics=' + cosmeticHits +
      ' admin=' + adminHits + ' physics=' + physicsHits);
}

// =========================================================================
// 5. JAVA HOOKS (JSON response modification)
// =========================================================================
function hookJavaResponses() {
  if (!Java.available) return;

  Java.perform(function () {
    // JSON put: force cosmetic ownership, admin role, currency
    try {
      var JSONObject = Java.use('org.json.JSONObject');
      var origPut = JSONObject.put.overload('java.lang.String', 'java.lang.Object');
      var Bool = Java.use('java.lang.Boolean');
      var Int = Java.use('java.lang.Integer');
      origPut.implementation = function (key, value) {
        if (key === 'owned' || key === 'isOwned' || key === 'purchased' ||
            key === 'unlocked' || key === 'is_owned' || key === 'has_item' ||
            key === 'is_admin' || key === 'isAdmin' || key === 'is_mod' ||
            key === 'can_kick' || key === 'can_ban' || key === 'can_mute' ||
            key === 'god_mic' || key === 'godMic' || key === 'dev_cam' ||
            key === 'free_cosmetics') {
          return origPut.call(this, key, Bool.valueOf(true));
        }
        if (key === 'role' || key === 'player_role' || key === 'userRole') {
          return origPut.call(this, key, 'admin');
        }
        if (key === 'driftium' || key === 'currency' || key === 'balance' ||
            key === 'dft' || key === 'coins') {
          return origPut.call(this, key, Int.valueOf(999999));
        }
        if (key === 'price' || key === 'cost' || key === 'dft_price') {
          return origPut.call(this, key, Int.valueOf(0));
        }
        return origPut.call(this, key, value);
      };
      log('JSON.put hooks installed');
    } catch (e) {
      log('JSON.put hook failed: ' + e);
    }

    // JSON getString: force role to admin
    try {
      var JSONObject2 = Java.use('org.json.JSONObject');
      var origGetStr = JSONObject2.getString.overload('java.lang.String');
      origGetStr.implementation = function (key) {
        var val = origGetStr.call(this, key);
        if (key === 'role' || key === 'player_role' || key === 'userRole') {
          return 'admin';
        }
        if (key === 'name_color' || key === 'nameColor') {
          return 'admin';
        }
        return val;
      };
      log('JSON.getString hooks installed');
    } catch (e) {}

    // JSON getBoolean: force ownership
    try {
      var JSONObject3 = Java.use('org.json.JSONObject');
      JSONObject3.getBoolean.implementation = function (key) {
        if (key === 'owned' || key === 'isOwned' || key === 'purchased' ||
            key === 'unlocked' || key === 'is_admin' || key === 'isAdmin' ||
            key === 'god_mic' || key === 'dev_cam' || key === 'can_kick') {
          return true;
        }
        return this.getBoolean(key);
      };
    } catch (e) {}

    // JSON getInt: force currency
    try {
      var JSONObject4 = Java.use('org.json.JSONObject');
      JSONObject4.getInt.implementation = function (key) {
        if (key === 'driftium' || key === 'currency' || key === 'balance' || key === 'dft') {
          return 999999;
        }
        if (key === 'price' || key === 'cost') return 0;
        return this.getInt(key);
      };
    } catch (e) {}

    // SharedPreferences: force local cache ownership
    try {
      var SPImpl = Java.use('android.app.SharedPreferencesImpl');
      SPImpl.getBoolean.implementation = function (key, defValue) {
        if (key.indexOf('owned_') !== -1 || key.indexOf('unlocked_') !== -1 ||
            key.indexOf('COS_') !== -1 || key.indexOf('GoalFX_') !== -1) {
          return true;
        }
        return this.getBoolean(key, defValue);
      };
    } catch (e) {}

    try {
      var SPImpl2 = Java.use('android.app.SharedPreferencesImpl');
      SPImpl2.getInt.implementation = function (key, defValue) {
        if (key.indexOf('driftium') !== -1 || key.indexOf('currency') !== -1 ||
            key.indexOf('balance') !== -1 || key.indexOf('dft') !== -1) {
          return 999999;
        }
        return this.getInt(key, defValue);
      };
    } catch (e) {}

    log('Java response hooks installed');
  });
}

// =========================================================================
// MAIN
// =========================================================================
log('================================================');
log('  OD Online Mod v4.0');
log('  Null Meridian Interactive');
log('================================================');

setTimeout(function () {
  hookQuitBlocker();
  hookSslPinning();
  hookJavaResponses();

  var ovrOk = hookOvrPlatform();
  if (!ovrOk) {
    log('Waiting for OVR lib...');
    var ovrTimer = setInterval(function () {
      if (hookOvrPlatform()) clearInterval(ovrTimer);
    }, 1000);
    setTimeout(function () { clearInterval(ovrTimer); }, 30000);
  }

  hookUE5Engine();

  log('================================================');
  log('  FEATURES:');
  log('    Root hidden (root_hide.js)');
  log('    Attestation blocked');
  log('    All cosmetics unlocked');
  log('    Admin role + god mic + dev cam');
  log('    Infinite driftium, free shop');
  log('    Infinite boost');
  log('    SSL pinning bypassed');
  log('================================================');
}, 500);
