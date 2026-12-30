'use strict';
(function () {
  var TAG = '[mods]';
  console.log(TAG + ' v3.0 (multi-SSL + OVR IAP + traffic log)');

  var hb = 0;
  setInterval(function () { hb++; console.log(TAG + ' hb' + hb); }, 30000);

  // ══════════════════════════════════════════════════════════
  // 1. Hook SSL_read in EVERY module that exports it
  //    libssl.so is Android system SSL, but UE5/libcurl may
  //    use libsslx.so or another bundled copy
  // ══════════════════════════════════════════════════════════

  var allMods = Process.enumerateModules();
  var sslHookCount = 0;
  var trafficLog = [];

  function hookSSLInModule(mod) {
    var fn = mod.findExportByName('SSL_read');
    if (!fn) fn = mod.findExportByName('SSL_read_ex');
    if (!fn) return false;

    var label = mod.name;
    Interceptor.attach(fn, {
      onEnter: function (args) {
        this.buf = args[1];
        this.maxLen = args[2].toInt32();
      },
      onLeave: function (retval) {
        var n = retval.toInt32();
        if (n <= 0) return;
        try {
          var data = this.buf.readUtf8String(n);
          if (!data || data.length < 10) return;

          // Log first 200 chars of every SSL read for diagnostics
          if (trafficLog.length < 50) {
            var preview = data.substring(0, 200).replace(/[\r\n]+/g, ' ');
            trafficLog.push('[' + label + '] ' + preview);
            console.log(TAG + ' SSL[' + label + '] ' + data.length + 'b: ' + data.substring(0, 120).replace(/[\r\n]+/g, ' '));
          }

          var modified = patchResponse(data);
          if (modified !== null && modified !== data) {
            var enc = Memory.allocUtf8String(modified);
            var writeLen = Math.min(modified.length, this.maxLen);
            Memory.copy(this.buf, enc, writeLen);
            retval.replace(writeLen);
          }
        } catch (e) {}
      }
    });
    sslHookCount++;
    console.log(TAG + ' SSL_read hooked in ' + label);
    return true;
  }

  for (var i = 0; i < allMods.length; i++) {
    try { hookSSLInModule(allMods[i]); } catch (e) {}
  }
  console.log(TAG + ' SSL hooks installed: ' + sslHookCount);

  // Also hook libcurl's internal read if available
  for (var i = 0; i < allMods.length; i++) {
    if (allMods[i].name.toLowerCase().indexOf('libcurl') !== -1) {
      var curlMod = allMods[i];
      console.log(TAG + ' libcurl found: ' + curlMod.name + ' (' + curlMod.size + ')');
      var curlExports = curlMod.enumerateExports();
      console.log(TAG + ' libcurl exports: ' + curlExports.length);
      for (var j = 0; j < Math.min(curlExports.length, 30); j++) {
        console.log(TAG + '   curl: ' + curlExports[j].name);
      }
      break;
    }
  }

  function patchResponse(data) {
    // Skip tiny or obviously binary data
    if (data.length < 20) return null;
    if (data.charCodeAt(0) < 20 && data.charCodeAt(0) !== 10 && data.charCodeAt(0) !== 13) return null;

    // Find any JSON object in the data
    var jsonStart = data.indexOf('{');
    if (jsonStart === -1) return null;

    // Look for the last matching brace
    var depth = 0;
    var jsonEnd = -1;
    for (var i = jsonStart; i < data.length; i++) {
      if (data.charAt(i) === '{') depth++;
      else if (data.charAt(i) === '}') { depth--; if (depth === 0) { jsonEnd = i; break; } }
    }
    if (jsonEnd === -1) return null;

    var jsonStr = data.substring(jsonStart, jsonEnd + 1);
    var obj;
    try { obj = JSON.parse(jsonStr); } catch (e) { return null; }

    var before = JSON.stringify(obj);
    deepPatch(obj);
    var after = JSON.stringify(obj);

    if (before === after) return null;

    console.log(TAG + ' PATCHED response (' + after.length + 'b)');
    return data.substring(0, jsonStart) + after + data.substring(jsonEnd + 1);
  }

  function deepPatch(obj) {
    if (!obj || typeof obj !== 'object') return;

    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) deepPatch(obj[i]);
      return;
    }

    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = obj[k];

      // Ownership: force true
      if ((k === 'owned' || k === 'is_owned' || k === 'isOwned' ||
           k === 'purchased' || k === 'isPurchased' || k === 'unlocked' ||
           k === 'isUnlocked' || k === 'entitled' || k === 'isEntitled' ||
           k === 'acquired' || k === 'has_item' || k === 'hasItem') && v === false) {
        obj[k] = true;
      }

      // Role: force moderator
      if ((k === 'role' || k === 'userRole' || k === 'user_role' ||
           k === 'staffRole' || k === 'staff_role') && typeof v === 'string') {
        var lv = v.toLowerCase();
        if (lv !== 'moderator' && lv !== 'admin' && lv !== 'dev' && lv !== 'owner') {
          obj[k] = 'moderator';
        }
      }

      // Name color: force yellow
      if ((k === 'nameColor' || k === 'name_color' || k === 'chatColor') && typeof v === 'string') {
        obj[k] = '#FFFF00';
      }

      // Currency: max out
      if ((k === 'driftium' || k === 'balance' || k === 'currency' || k === 'coins') &&
          typeof v === 'number' && v < 999999) {
        obj[k] = 999999;
      }

      // Price: zero
      if ((k === 'price' || k === 'cost' || k === 'driftiumCost' || k === 'driftium_cost') &&
          typeof v === 'number' && v > 0) {
        obj[k] = 0;
      }

      // Quantity: max
      if ((k === 'quantity' || k === 'amount') && typeof v === 'number' && v >= 0 && v < 999) {
        obj[k] = 999;
      }

      // Recurse
      if (typeof v === 'object' && v !== null) deepPatch(v);
    }
  }

  // ══════════════════════════════════════════════════════════
  // 2. OVR PLATFORM: hook ALL useful functions
  //    1331 exports available
  // ══════════════════════════════════════════════════════════

  var ovrMod = null;
  for (var i = 0; i < allMods.length; i++) {
    if (allMods[i].name === 'libovrplatformloader.so') { ovrMod = allMods[i]; break; }
  }

  if (ovrMod) {
    var ovrExp = ovrMod.enumerateExports();
    console.log(TAG + ' OVR: ' + ovrExp.length + ' exports');

    // Categorize OVR exports
    var categories = {
      entitle: [], purchase: [], iap: [], user: [],
      identity: [], integrity: [], message: [], error: []
    };

    for (var i = 0; i < ovrExp.length; i++) {
      var n = ovrExp[i].name;
      if (n.indexOf('Entitle') !== -1 || n.indexOf('entitle') !== -1) categories.entitle.push(ovrExp[i]);
      if (n.indexOf('Purchase') !== -1 || n.indexOf('purchase') !== -1) categories.purchase.push(ovrExp[i]);
      if (n.indexOf('IAP') !== -1 || n.indexOf('Iap') !== -1) categories.iap.push(ovrExp[i]);
      if (n.indexOf('User_Get') !== -1 || n.indexOf('GetUser') !== -1 || n.indexOf('Viewer') !== -1) categories.user.push(ovrExp[i]);
      if (n.indexOf('Identity') !== -1) categories.identity.push(ovrExp[i]);
      if (n.indexOf('Integrity') !== -1 || n.indexOf('Attest') !== -1) categories.integrity.push(ovrExp[i]);
      if (n.indexOf('IsError') !== -1) categories.error.push(ovrExp[i]);
    }

    console.log(TAG + ' OVR entitlement: ' + categories.entitle.length);
    console.log(TAG + ' OVR purchase: ' + categories.purchase.length);
    console.log(TAG + ' OVR IAP: ' + categories.iap.length);
    console.log(TAG + ' OVR user: ' + categories.user.length);
    console.log(TAG + ' OVR identity: ' + categories.identity.length);
    console.log(TAG + ' OVR integrity: ' + categories.integrity.length);
    console.log(TAG + ' OVR error: ' + categories.error.length);

    // Log all purchase/IAP/entitlement function names
    var logCats = ['entitle', 'purchase', 'iap', 'user', 'identity'];
    for (var c = 0; c < logCats.length; c++) {
      var cat = categories[logCats[c]];
      for (var j = 0; j < Math.min(cat.length, 15); j++) {
        console.log(TAG + ' OVR.' + logCats[c] + ': ' + cat[j].name);
      }
    }

    // Hook entitlement: always entitled
    for (var i = 0; i < categories.entitle.length; i++) {
      var n = categories.entitle[i].name;
      if (n.indexOf('GetIsViewerEntitled') !== -1) {
        try {
          Interceptor.attach(categories.entitle[i].address, {
            onLeave: function (r) { r.replace(1); }
          });
          console.log(TAG + ' OVR: entitlement bypassed');
        } catch (e) {}
      }
    }

    // Hook error: suppress platform errors
    for (var i = 0; i < categories.error.length; i++) {
      try {
        Interceptor.attach(categories.error[i].address, {
          onLeave: function (r) { r.replace(0); }
        });
      } catch (e) {}
    }
    if (categories.error.length > 0) console.log(TAG + ' OVR: ' + categories.error.length + ' error checks suppressed');

    // Hook purchase functions: log what gets called
    for (var i = 0; i < categories.purchase.length; i++) {
      (function (exp) {
        try {
          Interceptor.attach(exp.address, {
            onEnter: function () {
              console.log(TAG + ' OVR CALL: ' + exp.name);
            }
          });
        } catch (e) {}
      })(categories.purchase[i]);
    }

    // Hook IAP functions: log and modify
    for (var i = 0; i < categories.iap.length; i++) {
      (function (exp) {
        try {
          Interceptor.attach(exp.address, {
            onEnter: function () {
              console.log(TAG + ' OVR IAP CALL: ' + exp.name);
            }
          });
        } catch (e) {}
      })(categories.iap[i]);
    }

    // Hook integrity checks to prevent anti-tamper
    for (var i = 0; i < categories.integrity.length; i++) {
      (function (exp) {
        try {
          Interceptor.attach(exp.address, {
            onEnter: function () {
              console.log(TAG + ' OVR INTEGRITY CALL: ' + exp.name);
            }
          });
        } catch (e) {}
      })(categories.integrity[i]);
    }

    // Hook user functions to see identity flow
    for (var i = 0; i < categories.user.length; i++) {
      (function (exp) {
        try {
          Interceptor.attach(exp.address, {
            onEnter: function () {
              console.log(TAG + ' OVR USER CALL: ' + exp.name);
            }
          });
        } catch (e) {}
      })(categories.user[i]);
    }
  }

  // ══════════════════════════════════════════════════════════
  // 3. JAVA HOOKS (fallback)
  // ══════════════════════════════════════════════════════════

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
        console.log(TAG + ' java: installer spoof');
      } catch (e) {}

      // Hook optString and getString for role
      var jsonHooks = ['getString', 'optString'];
      for (var h = 0; h < jsonHooks.length; h++) {
        try {
          Java.use('org.json.JSONObject')[jsonHooks[h]].overloads.forEach(function (ov) {
            ov.implementation = function () {
              var key = arguments.length > 0 ? String(arguments[0]) : '';
              var result = ov.apply(this, arguments);
              if (key === 'role' || key === 'userRole' || key === 'user_role') return 'moderator';
              if (key === 'nameColor' || key === 'name_color') return '#FFFF00';
              return result;
            };
          });
        } catch (e) {}
      }

      // Hook optBoolean and getBoolean for ownership
      var boolHooks = ['getBoolean', 'optBoolean'];
      for (var h = 0; h < boolHooks.length; h++) {
        try {
          Java.use('org.json.JSONObject')[boolHooks[h]].overloads.forEach(function (ov) {
            ov.implementation = function () {
              var key = arguments.length > 0 ? String(arguments[0]) : '';
              if (key === 'owned' || key === 'is_owned' || key === 'unlocked' ||
                  key === 'entitled' || key === 'purchased' || key === 'isStaff') return true;
              return ov.apply(this, arguments);
            };
          });
        } catch (e) {}
      }

      console.log(TAG + ' java hooks done');
    });
  }

  // ══════════════════════════════════════════════════════════
  // 4. TRAFFIC DUMP: after 10s, print what SSL saw
  // ══════════════════════════════════════════════════════════

  setTimeout(function () {
    console.log(TAG + ' === TRAFFIC DUMP (' + trafficLog.length + ' reads) ===');
    for (var i = 0; i < trafficLog.length; i++) {
      console.log(TAG + ' T' + i + ': ' + trafficLog[i].substring(0, 150));
    }
    console.log(TAG + ' === END DUMP ===');
  }, 10000);

  console.log(TAG + ' v3.0 init complete (ssl hooks: ' + sslHookCount + ')');
})();
