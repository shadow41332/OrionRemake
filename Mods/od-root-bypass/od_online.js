'use strict';
(function () {
  var TAG = '[od]';
  console.log(TAG + ' v8.2 - java mods only, zero native hooks');

  // heartbeat to prove process is alive
  var hb = 0;
  var hbi = setInterval(function () {
    hb++;
    console.log(TAG + ' alive ' + hb + ' (' + (hb * 5) + 's)');
    if (hb >= 60) clearInterval(hbi);
  }, 5000);

  // wait 3s for game startup, then apply java mods
  setTimeout(function () {
    if (typeof Java === 'undefined' || !Java.available) {
      console.log(TAG + ' no java');
      return;
    }
    Java.perform(function () {
      // ALL COSMETICS OWNED
      try {
        var JSO = Java.use('org.json.JSONObject');
        JSO.put.overload('java.lang.String', 'boolean').implementation = function (k, v) {
          var ks = String(k);
          if (ks === 'owned' || ks === 'is_owned' || ks === 'unlocked' || ks === 'entitled' || ks === 'has_entitlement')
            return this.put(k, true);
          return this.put(k, v);
        };
        console.log(TAG + ' cosmetics unlocked');
      } catch (e) { console.log(TAG + ' cosm err: ' + e); }

      // ROLE = MODERATOR (yellow name tag)
      try {
        var JSO2 = Java.use('org.json.JSONObject');
        JSO2.getString.implementation = function (k) {
          var ks = String(k);
          var v = this.getString(k);
          if (ks === 'role' || ks === 'user_role') return 'moderator';
          return v;
        };
        console.log(TAG + ' role=moderator (yellow tag)');
      } catch (e) { console.log(TAG + ' role err: ' + e); }

      // Installer spoof (look like Meta Store)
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
  }, 3000);

  console.log(TAG + ' v8.2 ready (mods in 3s)');
})();
