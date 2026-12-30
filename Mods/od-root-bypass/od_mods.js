'use strict';
(function () {
  var TAG = '[mods]';
  console.log(TAG + ' attaching to running game...');

  // heartbeat
  var hb = 0;
  setInterval(function () {
    hb++;
    console.log(TAG + ' alive ' + hb + ' (' + (hb * 10) + 's)');
  }, 10000);

  if (typeof Java === 'undefined' || !Java.available) {
    console.log(TAG + ' no java available');
    return;
  }

  Java.perform(function () {
    // ALL COSMETICS OWNED
    try {
      Java.use('org.json.JSONObject').put.overload('java.lang.String', 'boolean').implementation = function (k, v) {
        var ks = String(k);
        if (ks === 'owned' || ks === 'is_owned' || ks === 'unlocked' || ks === 'entitled' || ks === 'has_entitlement')
          return this.put(k, true);
        return this.put(k, v);
      };
      console.log(TAG + ' cosmetics unlocked');
    } catch (e) { console.log(TAG + ' cosm err: ' + e); }

    // ROLE = MODERATOR (yellow name tag)
    try {
      Java.use('org.json.JSONObject').getString.implementation = function (k) {
        var ks = String(k);
        var v = this.getString(k);
        if (ks === 'role' || ks === 'user_role') return 'moderator';
        return v;
      };
      console.log(TAG + ' role=moderator (yellow tag)');
    } catch (e) { console.log(TAG + ' role err: ' + e); }

    // HTTP fix for equip/purchase
    try {
      Java.use('java.net.HttpURLConnection').getResponseCode.implementation = function () {
        var c = this.getResponseCode();
        var u = '';
        try { u = this.getURL().toString(); } catch (e) {}
        if ((u.indexOf('/equip') !== -1 || u.indexOf('/loadout') !== -1 || u.indexOf('/purchase') !== -1) && c !== 200) return 200;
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

    console.log(TAG + ' all mods active');
  });
})();
