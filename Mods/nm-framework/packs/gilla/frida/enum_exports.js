'use strict';
// Enumerate libil2cpp.so exports to find the obfuscated bridge function
(function() {
  var timer = setInterval(function() {
    var mod = Process.findModuleByName('libil2cpp.so');
    if (!mod) return;
    clearInterval(timer);

    console.log('[enum] libil2cpp.so base=' + mod.base + ' size=' + mod.size);

    // Get all exports
    var exports = mod.enumerateExports();
    console.log('[enum] total exports: ' + exports.length);

    // Log non-standard exports (not il2cpp_ prefixed, not _Z mangled)
    var custom = [];
    var il2cppApi = [];
    for (var i = 0; i < exports.length; i++) {
      var e = exports[i];
      if (e.name.indexOf('il2cpp_') === 0) {
        il2cppApi.push(e.name);
      } else if (e.name.indexOf('_Z') !== 0 && e.name.indexOf('__') !== 0 && e.type === 'function') {
        custom.push(e.name);
      }
    }

    console.log('[enum] il2cpp_ API exports: ' + il2cppApi.length);
    // Print first 20 il2cpp API exports to see what's available
    for (var j = 0; j < Math.min(il2cppApi.length, 30); j++) {
      console.log('[enum] api: ' + il2cppApi[j]);
    }

    console.log('[enum] custom/obfuscated exports: ' + custom.length);
    for (var k = 0; k < custom.length; k++) {
      console.log('[enum] custom: ' + custom[k]);
    }

    // Check specifically for igLaZeHPvFz
    var found = false;
    for (var m = 0; m < exports.length; m++) {
      if (exports[m].name === 'igLaZeHPvFz') {
        console.log('[enum] FOUND igLaZeHPvFz at ' + exports[m].address);
        found = true;
      }
    }
    if (!found) {
      console.log('[enum] igLaZeHPvFz NOT FOUND - was renamed in this build');
    }

    // Look for exports with similar pattern (mixed case, 8-15 chars, no underscores)
    console.log('[enum] --- candidates (mixed case, no underscore, 8-15 chars) ---');
    for (var n = 0; n < exports.length; n++) {
      var name = exports[n].name;
      if (name.length >= 8 && name.length <= 15 && name.indexOf('_') === -1 &&
          name.indexOf('.') === -1 && /[a-z]/.test(name) && /[A-Z]/.test(name) &&
          exports[n].type === 'function') {
        console.log('[enum] candidate: ' + name + ' at ' + exports[n].address);
      }
    }

    console.log('[enum] DONE');
  }, 200);

  setTimeout(function() { clearInterval(timer); }, 30000);
})();
