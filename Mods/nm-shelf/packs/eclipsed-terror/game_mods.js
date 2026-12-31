// NM Eclipsed Terror - OVR Bypass + IL2CPP Runtime Scanner
// Package: com.deez.eclipsedterrorv1
"use strict";

var TAG = "[NM-ECLIPSEDTERROR]";

function hookOVR() {
    var lib = Process.findModuleByName("libovrplatformloader.so");
    if (!lib) return false;
    var exports = lib.enumerateExports();
    var n = 0;
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].name.indexOf("DeviceApplicationIntegrity") !== -1 &&
            (exports[i].name.indexOf("GetAttestationToken") !== -1 ||
             exports[i].name.indexOf("GetIntegrityToken") !== -1)) {
            Interceptor.attach(exports[i].address, {
                onLeave: function(r) { r.replace(ptr(0)); }
            });
            n++;
        }
    }
    if (n) console.log(TAG + " [OVR] " + n + " integrity hooks");
    return n > 0;
}

function scanClasses() {
    try {
        var fn = {
            dg: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_domain_get"), 'pointer', []),
            da: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_domain_get_assemblies"), 'pointer', ['pointer', 'pointer']),
            ai: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_assembly_get_image"), 'pointer', ['pointer']),
            ic: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class_count"), 'int', ['pointer']),
            ig: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class"), 'pointer', ['pointer', 'int']),
            cn: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_class_get_name"), 'pointer', ['pointer']),
        };
        var d = fn.dg(); var sb = Memory.alloc(4);
        var asms = fn.da(d, sb); var n = sb.readU32();
        var kw = ["Cheat","Anti","Security","Ban","Integrity","Speed","Teleport",
                  "God","Fly","Noclip","Staff","Admin","Console","Unlock",
                  "Cosmetic","Currency","Shop","Purchase","Mod","Debug"];
        var hits = [];
        for (var a = 0; a < n; a++) {
            var asm = asms.add(a * Process.pointerSize).readPointer();
            var img = fn.ai(asm); if (img.isNull()) continue;
            var cc = fn.ic(img);
            for (var c = 0; c < cc; c++) {
                var k = fn.ig(img, c); if (k.isNull()) continue;
                var np = fn.cn(k); if (np.isNull()) continue;
                var nm = np.readCString(); if (!nm) continue;
                for (var w = 0; w < kw.length; w++) {
                    if (nm.indexOf(kw[w]) !== -1) { hits.push(nm); break; }
                }
            }
        }
        console.log(TAG + " [SCAN] " + hits.length + " classes:");
        for (var h = 0; h < hits.length; h++) console.log(TAG + "   " + hits[h]);
    } catch(e) { console.log(TAG + " [SCAN] " + e.message); }
}

hookOVR();
var ready = false;
var t = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so") && !ready) {
        ready = true;
        setTimeout(function() { scanClasses(); hookOVR(); console.log(TAG + " [+] ACTIVE"); }, 5000);
        clearInterval(t);
    }
}, 500);
setTimeout(function() { if (!ready) clearInterval(t); }, 60000);
Java.perform(function() { console.log(TAG + " [+] Java hooks"); });
