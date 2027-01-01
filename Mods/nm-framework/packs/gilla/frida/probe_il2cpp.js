'use strict';
// Probe obfuscated il2cpp exports to find il2cpp_domain_get
// Strategy: il2cpp_domain_get takes 0 args, returns a stable non-null pointer
(function() {
  var timer = setInterval(function() {
    var mod = Process.findModuleByName('libil2cpp.so');
    if (!mod) return;
    clearInterval(timer);

    console.log('[probe] libil2cpp.so base=' + mod.base + ' size=' + mod.size);

    // First check symbols (might have il2cpp_ names even if not exported)
    try {
      var syms = mod.enumerateSymbols();
      console.log('[probe] total symbols: ' + syms.length);
      var il2cppSyms = [];
      for (var s = 0; s < syms.length; s++) {
        if (syms[s].name.indexOf('il2cpp_') === 0) {
          il2cppSyms.push(syms[s]);
        }
      }
      console.log('[probe] il2cpp_ symbols found: ' + il2cppSyms.length);
      for (var si = 0; si < Math.min(il2cppSyms.length, 50); si++) {
        console.log('[probe] sym: ' + il2cppSyms[si].name + ' at ' + il2cppSyms[si].address);
      }
      if (il2cppSyms.length > 50) {
        console.log('[probe] ... and ' + (il2cppSyms.length - 50) + ' more');
      }
    } catch(e) {
      console.log('[probe] enumerateSymbols failed: ' + e);
    }

    // Now probe obfuscated exports
    var exports = mod.enumerateExports();
    var candidates = [];
    for (var i = 0; i < exports.length; i++) {
      var ex = exports[i];
      var n = ex.name;
      // Match Gilla's obfuscation pattern: mixed case, 11 chars, may have underscores
      if (n.length >= 8 && n.length <= 15 && ex.type === 'function' &&
          n.indexOf('System') === -1 && n.indexOf('Unity') === -1 &&
          n.indexOf('Dll') === -1 && n.indexOf('mono') === -1 &&
          n.indexOf('JNI') === -1 && n.indexOf('Stream') === -1 &&
          n.indexOf('Flush') === -1 && n.indexOf('Socket') === -1 &&
          n.indexOf('Events') === -1 && n.indexOf('Globalization') === -1) {
        candidates.push(ex);
      }
    }
    console.log('[probe] filtered candidates: ' + candidates.length);

    // Try calling each as il2cpp_domain_get() -> pointer
    // il2cpp_domain_get returns same value on repeat calls
    var found = [];
    for (var c = 0; c < candidates.length; c++) {
      try {
        var fn = new NativeFunction(candidates[c].address, 'pointer', []);
        var r1 = fn();
        if (r1.isNull()) continue;
        var r2 = fn();
        if (!r1.equals(r2)) continue;
        // Check if result points to readable memory
        try {
          Memory.readPointer(r1);
          found.push({name: candidates[c].name, addr: candidates[c].address, result: r1});
          console.log('[probe] MATCH: ' + candidates[c].name + ' at ' + candidates[c].address + ' -> ' + r1);
        } catch(me) {
          // Not readable, skip
        }
      } catch(e) {
        // Crashed or wrong signature, skip
      }
    }

    console.log('[probe] total matches (stable non-null pointer): ' + found.length);

    // For each match, try using result as domain with il2cpp_domain_get_assemblies pattern
    // il2cpp_domain_get_assemblies(domain, &size) -> pointer
    if (found.length > 0) {
      console.log('[probe] testing assemblies resolution...');
      var sizePtr = Memory.alloc(8);
      for (var f = 0; f < found.length; f++) {
        // Try each other candidate as il2cpp_domain_get_assemblies(domain, &size)
        for (var a = 0; a < candidates.length; a++) {
          if (candidates[a].name === found[f].name) continue;
          try {
            var asmFn = new NativeFunction(candidates[a].address, 'pointer', ['pointer', 'pointer']);
            sizePtr.writeU64(0);
            var asmResult = asmFn(found[f].result, sizePtr);
            var asmCount = sizePtr.readU32();
            if (!asmResult.isNull() && asmCount > 0 && asmCount < 500) {
              console.log('[probe] ASSEMBLIES FOUND! domain_get=' + found[f].name +
                         ' assemblies=' + candidates[a].name + ' count=' + asmCount);

              // Try to get image from first assembly
              var firstAsm = asmResult.readPointer();
              for (var gi = 0; gi < candidates.length; gi++) {
                if (candidates[gi].name === found[f].name || candidates[gi].name === candidates[a].name) continue;
                try {
                  var imgFn = new NativeFunction(candidates[gi].address, 'pointer', ['pointer']);
                  var imgResult = imgFn(firstAsm);
                  if (!imgResult.isNull()) {
                    try {
                      Memory.readPointer(imgResult);
                      // Try to get class count from image
                      for (var cc = 0; cc < candidates.length; cc++) {
                        try {
                          var cntFn = new NativeFunction(candidates[cc].address, 'uint32', ['pointer']);
                          var cnt = cntFn(imgResult);
                          if (cnt > 100 && cnt < 50000) {
                            console.log('[probe] CLASS COUNT! image_fn=' + candidates[gi].name +
                                       ' count_fn=' + candidates[cc].name + ' classes=' + cnt);
                          }
                        } catch(e4) {}
                      }
                    } catch(e3) {}
                  }
                } catch(e2) {}
              }
            }
          } catch(e) {}
        }
      }
    }

    console.log('[probe] DONE');
  }, 500);

  setTimeout(function() { clearInterval(timer); }, 60000);
})();
