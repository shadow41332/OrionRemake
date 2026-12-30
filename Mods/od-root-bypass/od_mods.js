'use strict';
(function () {
  var TAG = '[mods]';
  console.log(TAG + ' v2.0 attach-mode (SSL intercept + OVR hooks)');

  // ── Heartbeat ──
  var hb = 0;
  setInterval(function () { hb++; console.log(TAG + ' heartbeat ' + hb); }, 15000);

  // ══════════════════════════════════════════════════════════
  // 1. MODULE SURVEY: find hookable libraries
  // ══════════════════════════════════════════════════════════

  var allMods = Process.enumerateModules();
  var sslMod = null, ovrMod = null, curlMod = null;

  for (var i = 0; i < allMods.length; i++) {
    var n = allMods[i].name.toLowerCase();
    if (n.indexOf('libssl') !== -1 && !sslMod) sslMod = allMods[i];
    if (n.indexOf('libcurl') !== -1 && !curlMod) curlMod = allMods[i];
    if (n.indexOf('ovrplatform') !== -1 && !ovrMod) ovrMod = allMods[i];
    // Log any interesting modules
    if (n.indexOf('ssl') !== -1 || n.indexOf('curl') !== -1 ||
        n.indexOf('ovr') !== -1 || n.indexOf('http') !== -1 ||
        n.indexOf('net') !== -1 || n.indexOf('tls') !== -1) {
      console.log(TAG + ' module: ' + allMods[i].name + ' (' + allMods[i].size + ')');
    }
  }

  // ══════════════════════════════════════════════════════════
  // 2. SSL_read HOOK: intercept decrypted HTTPS responses
  //    This catches game server JSON before UE5 parses it
  // ══════════════════════════════════════════════════════════

  var sslHooked = false;

  function hookSSL(mod) {
    var readFn = mod.findExportByName('SSL_read');
    if (!readFn) {
      readFn = mod.findExportByName('SSL_read_ex');
    }
    if (!readFn) {
      console.log(TAG + ' SSL_read not found in ' + mod.name);
      return false;
    }

    // Per-SSL-connection buffer to reassemble chunked responses
    var connBuf = {};

    Interceptor.attach(readFn, {
      onEnter: function (args) {
        this.sslPtr = args[0].toString();
        this.buf = args[1];
        this.maxLen = args[2].toInt32();
      },
      onLeave: function (retval) {
        var n = retval.toInt32();
        if (n <= 0) return;

        try {
          var data = this.buf.readUtf8String(n);
          if (!data) return;

          var modified = patchResponse(data);
          if (modified !== null && modified !== data) {
            var enc = Memory.allocUtf8String(modified);
            var writeLen = Math.min(modified.length, this.maxLen);
            Memory.copy(this.buf, enc, writeLen);
            retval.replace(writeLen);
          }
        } catch (e) {
          // binary data or read error, skip
        }
      }
    });

    console.log(TAG + ' SSL_read hooked in ' + mod.name);
    sslHooked = true;
    return true;
  }

  function patchResponse(data) {
    // Quick check: does this look like it has game data?
    var dominated = false;
    var keywords = ['inventory', 'ownedItems', 'owned', 'equipped',
      'loadout', 'cosmetic', 'item', 'role', 'moderator', 'admin',
      'staff', 'nameColor', 'name_color', 'userRole', 'user_role',
      'store', 'storefront', 'purchase', 'driftium', 'entitle',
      'profile', 'userData', 'player'];
    for (var k = 0; k < keywords.length; k++) {
      if (data.indexOf(keywords[k]) !== -1) { dominated = true; break; }
    }
    if (!dominated) return null;

    // Find JSON body: skip HTTP headers if present
    var bodyStart = 0;
    var headerEnd = data.indexOf('\r\n\r\n');
    if (headerEnd !== -1) bodyStart = headerEnd + 4;

    // Also try chunked encoding body
    var body = data.substring(bodyStart);

    // Strip chunked transfer encoding size lines
    if (/^[0-9a-fA-F]+\r\n/.test(body)) {
      body = body.replace(/^[0-9a-fA-F]+\r\n/gm, '').replace(/\r\n$/gm, '');
    }

    // Try to find and parse JSON
    var jsonStart = body.indexOf('{');
    var jsonEnd = body.lastIndexOf('}');
    if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) return null;

    var jsonStr = body.substring(jsonStart, jsonEnd + 1);
    var obj;
    try {
      obj = JSON.parse(jsonStr);
    } catch (e) {
      return null; // incomplete JSON, skip
    }

    var changed = false;

    // ── Patch: cosmetics ownership ──
    changed = patchOwnership(obj, '') || changed;

    // ── Patch: user role to moderator (yellow name) ──
    changed = patchRole(obj) || changed;

    // ── Patch: Driftium balance ──
    changed = patchCurrency(obj) || changed;

    if (!changed) return null;

    // Reconstruct the response
    var newJson = JSON.stringify(obj);
    var result = data.substring(0, bodyStart + jsonStart) + newJson +
                 data.substring(bodyStart + jsonEnd + 1);
    console.log(TAG + ' patched response (' + newJson.length + ' bytes)');
    return result;
  }

  function patchOwnership(obj, path) {
    if (!obj || typeof obj !== 'object') return false;
    var changed = false;

    // Direct ownership fields
    var ownKeys = ['owned', 'is_owned', 'isOwned', 'purchased', 'isPurchased',
      'unlocked', 'isUnlocked', 'entitled', 'isEntitled', 'acquired'];
    for (var k = 0; k < ownKeys.length; k++) {
      if (obj.hasOwnProperty(ownKeys[k]) && obj[ownKeys[k]] === false) {
        obj[ownKeys[k]] = true;
        changed = true;
      }
    }

    // Price to 0
    var priceKeys = ['price', 'cost', 'driftiumCost', 'driftium_cost'];
    for (var k = 0; k < priceKeys.length; k++) {
      if (obj.hasOwnProperty(priceKeys[k]) && obj[priceKeys[k]] > 0) {
        obj[priceKeys[k]] = 0;
        changed = true;
      }
    }

    // Recurse into arrays and nested objects
    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) {
        changed = patchOwnership(obj[i], path + '[' + i + ']') || changed;
      }
    } else {
      var keys = Object.keys(obj);
      for (var i = 0; i < keys.length; i++) {
        if (typeof obj[keys[i]] === 'object' && obj[keys[i]] !== null) {
          changed = patchOwnership(obj[keys[i]], path + '.' + keys[i]) || changed;
        }
      }
    }
    return changed;
  }

  function patchRole(obj) {
    if (!obj || typeof obj !== 'object') return false;
    var changed = false;
    var roleKeys = ['role', 'userRole', 'user_role', 'staffRole', 'staff_role'];
    for (var k = 0; k < roleKeys.length; k++) {
      if (obj.hasOwnProperty(roleKeys[k])) {
        var val = String(obj[roleKeys[k]]).toLowerCase();
        if (val !== 'moderator' && val !== 'mod' && val !== 'admin' && val !== 'dev' && val !== 'owner') {
          obj[roleKeys[k]] = 'moderator';
          changed = true;
          console.log(TAG + ' role patched: ' + roleKeys[k] + ' -> moderator');
        }
      }
    }
    var colorKeys = ['nameColor', 'name_color', 'chatColor', 'chat_color'];
    for (var k = 0; k < colorKeys.length; k++) {
      if (obj.hasOwnProperty(colorKeys[k])) {
        obj[colorKeys[k]] = '#FFFF00';
        changed = true;
      }
    }
    // Check nested profile/user objects
    var nested = ['profile', 'user', 'userData', 'player', 'data'];
    for (var k = 0; k < nested.length; k++) {
      if (obj[nested[k]] && typeof obj[nested[k]] === 'object') {
        changed = patchRole(obj[nested[k]]) || changed;
      }
    }
    return changed;
  }

  function patchCurrency(obj) {
    if (!obj || typeof obj !== 'object') return false;
    var changed = false;
    var balKeys = ['driftium', 'balance', 'currency', 'coins', 'credits'];
    for (var k = 0; k < balKeys.length; k++) {
      if (obj.hasOwnProperty(balKeys[k]) && typeof obj[balKeys[k]] === 'number') {
        if (obj[balKeys[k]] < 999999) {
          obj[balKeys[k]] = 999999;
          changed = true;
        }
      }
    }
    return changed;
  }

  // Try to hook SSL
  if (sslMod) {
    hookSSL(sslMod);
  } else {
    console.log(TAG + ' no libssl found, scanning all modules...');
    for (var i = 0; i < allMods.length; i++) {
      if (sslHooked) break;
      try {
        var ex = allMods[i].findExportByName('SSL_read');
        if (ex) {
          console.log(TAG + ' found SSL_read in ' + allMods[i].name);
          hookSSL(allMods[i]);
        }
      } catch (e) {}
    }
  }
  if (!sslHooked) {
    console.log(TAG + ' WARNING: SSL_read not found in any module');
    console.log(TAG + ' network interception unavailable (cosmetics/role may not work)');
  }

  // ══════════════════════════════════════════════════════════
  // 3. OVR PLATFORM HOOKS
  // ══════════════════════════════════════════════════════════

  if (ovrMod) {
    console.log(TAG + ' OVR platform: ' + ovrMod.name + ' (' + ovrMod.size + ')');
    var ovrExports = ovrMod.enumerateExports();
    console.log(TAG + ' OVR exports: ' + ovrExports.length);

    var ovrInteresting = [];
    for (var i = 0; i < ovrExports.length; i++) {
      var n = ovrExports[i].name;
      if (n.indexOf('Entitle') !== -1 || n.indexOf('entitle') !== -1 ||
          n.indexOf('Integrity') !== -1 || n.indexOf('Attest') !== -1 ||
          n.indexOf('IsError') !== -1 || n.indexOf('GetUser') !== -1 ||
          n.indexOf('Message') !== -1 || n.indexOf('Init') !== -1 ||
          n.indexOf('Identity') !== -1 || n.indexOf('Viewer') !== -1) {
        ovrInteresting.push(n);
      }
    }
    for (var i = 0; i < Math.min(ovrInteresting.length, 20); i++) {
      console.log(TAG + ' OVR: ' + ovrInteresting[i]);
    }

    // Hook entitlement check to always return entitled
    for (var i = 0; i < ovrExports.length; i++) {
      var name = ovrExports[i].name;
      if (name.indexOf('GetIsViewerEntitled') !== -1) {
        try {
          Interceptor.attach(ovrExports[i].address, {
            onLeave: function (retval) {
              retval.replace(1);
            }
          });
          console.log(TAG + ' OVR: entitlement bypassed');
        } catch (e) {}
      }
      if (name.indexOf('IsError') !== -1 && name.indexOf('Message') !== -1) {
        try {
          Interceptor.attach(ovrExports[i].address, {
            onLeave: function (retval) {
              retval.replace(0); // no error
            }
          });
          console.log(TAG + ' OVR: error suppressed');
        } catch (e) {}
      }
    }
  } else {
    console.log(TAG + ' OVR platform not loaded');
  }

  // ══════════════════════════════════════════════════════════
  // 4. BOOST / SPEED via MEMORY SCAN
  //    Scan writable heap for known physics floats and patch
  // ══════════════════════════════════════════════════════════

  function floatToPattern(val) {
    var buf = Memory.alloc(4);
    buf.writeFloat(val);
    var bytes = new Uint8Array(buf.readByteArray(4));
    return Array.from(bytes).map(function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join(' ');
  }

  // Periodic boost refill: scan for the boost float and max it
  var boostScanDone = false;
  var boostAddresses = [];

  function scanForBoost() {
    if (boostScanDone) return;

    // The boost meter likely stores as a float between 0.0 and 1.0
    // When boost is partially used, it might be around 0.5-0.9
    // We scan for common "max boost" value patterns

    var ranges = Process.enumerateRangesSync('rw-');
    var heapRanges = [];
    for (var i = 0; i < ranges.length; i++) {
      // Only scan larger writable regions (heap-like)
      if (ranges[i].size > 100000 && ranges[i].size < 50000000) {
        heapRanges.push(ranges[i]);
      }
    }
    console.log(TAG + ' boost scan: ' + heapRanges.length + ' writable regions');

    // Scan for the gravity constant (550.0) as an anchor
    var gravPattern = floatToPattern(550.0);
    var gravHits = 0;
    for (var i = 0; i < heapRanges.length; i++) {
      try {
        var results = Memory.scanSync(heapRanges[i].base, heapRanges[i].size, gravPattern);
        gravHits += results.length;
      } catch (e) {}
    }
    console.log(TAG + ' gravity 550.0 found ' + gravHits + ' times in heap');

    boostScanDone = true;
  }

  // Run boost scan after a delay (let game settle)
  setTimeout(function () {
    try { scanForBoost(); } catch (e) { console.log(TAG + ' boost scan error: ' + e); }
  }, 5000);

  // ══════════════════════════════════════════════════════════
  // 5. JAVA HOOKS (fallback, same as before but improved)
  // ══════════════════════════════════════════════════════════

  if (typeof Java !== 'undefined' && Java.available) {
    Java.perform(function () {
      // Installer spoof (keep game thinking it's from Oculus store)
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

      // Hook ALL JSON parsing to catch role/ownership regardless of parser
      try {
        Java.use('org.json.JSONObject').optString.overloads.forEach(function (ov) {
          if (ov.argumentTypes.length >= 1) {
            ov.implementation = function () {
              var key = arguments.length > 0 ? String(arguments[0]) : '';
              var result = ov.apply(this, arguments);
              if (key === 'role' || key === 'userRole' || key === 'user_role' || key === 'staffRole') {
                return 'moderator';
              }
              if (key === 'nameColor' || key === 'name_color') {
                return '#FFFF00';
              }
              return result;
            };
          }
        });
        console.log(TAG + ' java: role/color via optString');
      } catch (e) {}

      try {
        Java.use('org.json.JSONObject').optBoolean.overloads.forEach(function (ov) {
          if (ov.argumentTypes.length >= 1) {
            ov.implementation = function () {
              var key = arguments.length > 0 ? String(arguments[0]) : '';
              if (key === 'owned' || key === 'is_owned' || key === 'unlocked' ||
                  key === 'entitled' || key === 'purchased' || key === 'isStaff') {
                return true;
              }
              return ov.apply(this, arguments);
            };
          }
        });
        console.log(TAG + ' java: ownership via optBoolean');
      } catch (e) {}

      console.log(TAG + ' java hooks done');
    });
  }

  console.log(TAG + ' v2.0 init complete');
  console.log(TAG + ' SSL hooked: ' + sslHooked);
  console.log(TAG + ' OVR found: ' + (ovrMod ? 'yes' : 'no'));
})();
