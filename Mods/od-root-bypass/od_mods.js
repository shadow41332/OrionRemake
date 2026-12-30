'use strict';
(function () {
  var TAG = '[mods]';
  console.log(TAG + ' attaching to running OD (native + java hooks)...');

  var hb = 0;
  setInterval(function () {
    hb++;
    console.log(TAG + ' heartbeat ' + hb + ' (' + (hb * 10) + 's)');
  }, 10000);

  // ── Find the UE4 game library ──
  var ueLib = null;
  var ueLibNames = ['libUnreal.so', 'libUE4.so', 'libUE5.so'];
  for (var i = 0; i < ueLibNames.length; i++) {
    try {
      ueLib = Process.getModuleByName(ueLibNames[i]);
      if (ueLib) {
        console.log(TAG + ' found ' + ueLibNames[i] + ' base=' + ueLib.base + ' size=' + ueLib.size);
        break;
      }
    } catch (e) {}
  }

  if (!ueLib) {
    var mods = Process.enumerateModules();
    for (var m = 0; m < mods.length; m++) {
      if (mods[m].size > 50000000) {
        console.log(TAG + ' large module: ' + mods[m].name + ' size=' + mods[m].size);
        if (!ueLib) ueLib = mods[m];
      }
    }
  }

  if (!ueLib) {
    console.log(TAG + ' WARNING: no UE library found, native hooks skipped');
  } else {
    var exports = ueLib.enumerateExports();
    console.log(TAG + ' ' + ueLib.name + ': ' + exports.length + ' exports');

    // Log interesting exports for debugging
    var interesting = [];
    for (var i = 0; i < exports.length; i++) {
      var n = exports[i].name;
      if (n.indexOf('Boost') !== -1 || n.indexOf('boost') !== -1 ||
          n.indexOf('Speed') !== -1 || n.indexOf('speed') !== -1 ||
          n.indexOf('Thruster') !== -1 || n.indexOf('thruster') !== -1 ||
          n.indexOf('Fuel') !== -1 || n.indexOf('fuel') !== -1 ||
          n.indexOf('Cosmetic') !== -1 || n.indexOf('Owned') !== -1 ||
          n.indexOf('Role') !== -1 || n.indexOf('Admin') !== -1 ||
          n.indexOf('Permission') !== -1 || n.indexOf('Entitle') !== -1 ||
          n.indexOf('MaxWalk') !== -1 || n.indexOf('MaxFly') !== -1 ||
          n.indexOf('Gravity') !== -1 || n.indexOf('Movement') !== -1 ||
          n.indexOf('Velocity') !== -1 || n.indexOf('Jump') !== -1) {
        interesting.push(n);
      }
    }
    console.log(TAG + ' interesting exports found: ' + interesting.length);
    for (var i = 0; i < Math.min(interesting.length, 40); i++) {
      console.log(TAG + '   ' + interesting[i]);
    }

    var hooked = 0;

    // ── INFINITE BOOST: hook drain/consume functions ──
    var boostDrain = ['ConsumeBoost', 'DrainBoost', 'UseBoost', 'BoostFuel',
      'DecrementBoost', 'ReduceBoost', 'SpendBoost', 'BoostDrain',
      'ConsumeFuel', 'DrainFuel', 'UseFuel', 'SpendFuel',
      'ThrusterDrain', 'ConsumeThruster', 'DecrementThruster'];
    for (var i = 0; i < exports.length; i++) {
      for (var j = 0; j < boostDrain.length; j++) {
        if (exports[i].name.indexOf(boostDrain[j]) !== -1) {
          (function (exp) {
            Interceptor.attach(exp.address, {
              onEnter: function (args) {
                if (args.length > 1) try { args[1] = ptr(0); } catch (e) {}
              }
            });
            console.log(TAG + ' HOOKED boost drain: ' + exp.name);
            hooked++;
          })(exports[i]);
        }
      }
    }

    // ── INFINITE BOOST: getters return max ──
    var boostGet = ['GetBoostAmount', 'GetBoostFuel', 'GetBoostLevel',
      'GetBoostPercent', 'GetFuelAmount', 'GetFuelLevel',
      'GetThrusterFuel', 'GetThrusterAmount', 'GetCurrentBoost',
      'GetRemainingBoost', 'GetRemainingFuel'];
    for (var i = 0; i < exports.length; i++) {
      for (var j = 0; j < boostGet.length; j++) {
        if (exports[i].name.indexOf(boostGet[j]) !== -1) {
          (function (exp) {
            Interceptor.attach(exp.address, {
              onLeave: function (retval) { retval.replace(100); }
            });
            console.log(TAG + ' HOOKED boost getter: ' + exp.name);
            hooked++;
          })(exports[i]);
        }
      }
    }

    // ── SPEED BOOST: multiply max speed ──
    var speedNames = ['MaxSpeed', 'MaxWalkSpeed', 'MaxFlySpeed',
      'MovementSpeed', 'SetMaxSpeed', 'SetMovementSpeed'];
    for (var i = 0; i < exports.length; i++) {
      for (var j = 0; j < speedNames.length; j++) {
        if (exports[i].name.indexOf(speedNames[j]) !== -1) {
          (function (exp) {
            Interceptor.attach(exp.address, {
              onEnter: function (args) {
                if (args.length > 1) {
                  try {
                    var buf = Memory.alloc(4);
                    buf.writeFloat(800.0);
                    args[1] = buf;
                  } catch (e) {}
                }
              }
            });
            console.log(TAG + ' HOOKED speed: ' + exp.name);
            hooked++;
          })(exports[i]);
        }
      }
    }

    // ── COSMETICS: force ownership true ──
    var cosmeticNames = ['HasCosmetic', 'IsOwned', 'CosmeticOwned', 'IsPurchased',
      'CanEquip', 'IsUnlocked', 'CheckOwnership', 'HasItem', 'IsEntitled'];
    for (var i = 0; i < exports.length; i++) {
      for (var j = 0; j < cosmeticNames.length; j++) {
        if (exports[i].name.indexOf(cosmeticNames[j]) !== -1) {
          (function (exp) {
            Interceptor.attach(exp.address, {
              onLeave: function (retval) { retval.replace(1); }
            });
            console.log(TAG + ' HOOKED cosmetic: ' + exp.name);
            hooked++;
          })(exports[i]);
        }
      }
    }

    // ── PERMISSIONS: force admin/mod checks true ──
    var permNames = ['IsAdmin', 'IsMod', 'IsDev', 'IsStaff', 'HasPermission',
      'CanAccessAdmin', 'CanUseGodMic', 'CanUseDevCam', 'CanKick', 'CanBan'];
    for (var i = 0; i < exports.length; i++) {
      for (var j = 0; j < permNames.length; j++) {
        if (exports[i].name.indexOf(permNames[j]) !== -1) {
          (function (exp) {
            Interceptor.attach(exp.address, {
              onLeave: function (retval) { retval.replace(1); }
            });
            console.log(TAG + ' HOOKED permission: ' + exp.name);
            hooked++;
          })(exports[i]);
        }
      }
    }

    console.log(TAG + ' native export hooks installed: ' + hooked);

    // ── MEMORY SCAN for known OD physics constants ──
    console.log(TAG + ' scanning for physics constants...');
    var constants = [
      { val: 550.0, name: 'Gravity' },
      { val: 275.0, name: 'ThrusterBegin' },
      { val: 2000.0, name: 'MaxBallSpeed' },
      { val: 0.7, name: 'BallBounciness' }
    ];
    for (var k = 0; k < constants.length; k++) {
      try {
        var sb = Memory.alloc(4);
        sb.writeFloat(constants[k].val);
        var hex = Array.from(new Uint8Array(sb.readByteArray(4)))
          .map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(' ');
        var scanLen = Math.min(ueLib.size, 80000000);
        var results = Memory.scanSync(ueLib.base, scanLen, hex);
        if (results.length > 0 && results.length < 100) {
          console.log(TAG + ' found ' + constants[k].name + '=' + constants[k].val + ' at ' + results.length + ' locs');
        }
      } catch (e) {}
    }

    // Print first 50 exports for reverse engineering if 0 hooks found
    if (hooked === 0) {
      console.log(TAG + ' no matching exports. first 50:');
      for (var i = 0; i < Math.min(exports.length, 50); i++) {
        console.log(TAG + '   [' + i + '] ' + exports[i].name);
      }
    }
  }

  // ── JAVA HOOKS (fallback for API-level stuff) ──
  if (typeof Java !== 'undefined' && Java.available) {
    Java.perform(function () {
      try {
        Java.use('android.app.ApplicationPackageManager')
          .getInstallerPackageName.overloads.forEach(function (ov) {
            ov.implementation = function () {
              var p = arguments.length > 0 ? String(arguments[0]) : '';
              if (p.indexOf('AnotherAxiom') !== -1 || p.indexOf('A2') !== -1) return 'com.oculus.ocms';
              return ov.apply(this, arguments);
            };
          });
        console.log(TAG + ' installer spoof active');
      } catch (e) {}

      try {
        Java.use('java.net.HttpURLConnection').getResponseCode.implementation = function () {
          var c = this.getResponseCode();
          var u = '';
          try { u = this.getURL().toString(); } catch (e) {}
          if ((u.indexOf('/equip') !== -1 || u.indexOf('/loadout') !== -1 || u.indexOf('/purchase') !== -1) && c !== 200) return 200;
          return c;
        };
        console.log(TAG + ' HTTP response fix active');
      } catch (e) {}

      try {
        Java.use('org.json.JSONObject').getString.implementation = function (k) {
          var ks = String(k);
          var v = this.getString(k);
          if (ks === 'role' || ks === 'user_role') return 'moderator';
          return v;
        };
        console.log(TAG + ' role=moderator (yellow tag)');
      } catch (e) {}

      try {
        Java.use('org.json.JSONObject').put.overload('java.lang.String', 'boolean').implementation = function (k, v) {
          var ks = String(k);
          if (ks === 'owned' || ks === 'is_owned' || ks === 'unlocked' || ks === 'entitled') return this.put(k, true);
          return this.put(k, v);
        };
        console.log(TAG + ' cosmetics ownership spoof active');
      } catch (e) {}

      console.log(TAG + ' java hooks done');
    });
  }

  console.log(TAG + ' mod setup complete');
})();
