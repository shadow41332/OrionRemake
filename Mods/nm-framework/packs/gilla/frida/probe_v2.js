'use strict';
// Probe v2: identify il2cpp_domain_get by ARM64 instruction pattern
// il2cpp_domain_get is a tiny function: ADRP x0,page + LDR x0,[x0,#off] + RET
// RET = 0xD65F03C0
(function() {
  var timer = setInterval(function() {
    var mod = Process.findModuleByName('libil2cpp.so');
    if (!mod) return;
    clearInterval(timer);

    console.log('[probe2] libil2cpp.so base=' + mod.base);
    var exports = mod.enumerateExports();
    console.log('[probe2] total exports: ' + exports.length);

    // Find tiny getter functions (3-4 instructions ending in RET)
    var getters = [];
    for (var i = 0; i < exports.length; i++) {
      var ex = exports[i];
      if (ex.type !== 'function') continue;
      var n = ex.name;
      // Skip known non-il2cpp
      if (n.indexOf('System') === 0 || n.indexOf('Unity') === 0 ||
          n.indexOf('Dll') === 0 || n.indexOf('mono') === 0 ||
          n.indexOf('JNI') === 0 || n.indexOf('Stream') !== -1 ||
          n.indexOf('Flush') === 0 || n.indexOf('Socket') !== -1 ||
          n.indexOf('Events') !== -1 || n.indexOf('Global') === 0) continue;

      try {
        // Read first 16 bytes (4 ARM64 instructions)
        var bytes = ex.address.readByteArray(20);
        var view = new DataView(bytes);

        // Check for RET (0xD65F03C0) at instruction 2,3,4 (offsets 8,12,16)
        var retAt2 = view.getUint32(8, true) === 0xD65F03C0;
        var retAt3 = view.getUint32(12, true) === 0xD65F03C0;

        // Check first instruction is ADRP (bit pattern: 1xx10000 in bits 31,28-24)
        var inst0 = view.getUint32(0, true);
        var isAdrp = ((inst0 & 0x9F000000) === 0x90000000);

        if (isAdrp && (retAt2 || retAt3)) {
          var size = retAt2 ? 3 : 4;
          getters.push({name: n, addr: ex.address, size: size, idx: i});
          console.log('[probe2] getter(' + size + '): ' + n + ' idx=' + i + ' at ' + ex.address);
        }
      } catch(e) {}
    }

    console.log('[probe2] found ' + getters.length + ' tiny getter functions');

    // Now try calling each getter safely with timeout protection
    console.log('[probe2] testing getters...');
    var batchIdx = 0;

    function testBatch() {
      var end = Math.min(batchIdx + 5, getters.length);
      for (var g = batchIdx; g < end; g++) {
        try {
          var fn = new NativeFunction(getters[g].addr, 'pointer', []);
          var r1 = fn();
          if (!r1.isNull()) {
            try {
              Memory.readPointer(r1);
              var r2 = fn();
              if (r1.equals(r2)) {
                console.log('[probe2] STABLE: ' + getters[g].name + ' idx=' + getters[g].idx + ' -> ' + r1);
              }
            } catch(e2) {}
          }
        } catch(e) {
          console.log('[probe2] CRASH: ' + getters[g].name);
        }
      }
      batchIdx = end;
      if (batchIdx < getters.length) {
        setTimeout(testBatch, 100);
      } else {
        console.log('[probe2] DONE testing ' + getters.length + ' getters');
      }
    }

    if (getters.length > 0) {
      testBatch();
    } else {
      console.log('[probe2] no getter candidates found');
    }
  }, 500);

  setTimeout(function() { clearInterval(timer); }, 30000);
})();
