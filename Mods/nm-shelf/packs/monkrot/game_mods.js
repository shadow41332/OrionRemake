// NM MonkRot Mod - Entitlement Bypass + IL2CPP Scanner
// Game: com.shiftworksvr.monkrot (Unity IL2CPP, Scotland2)
"use strict";

var TAG = "[NM-MONKROT]";

// OVR entitlement bypass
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

// IL2CPP class scanner for anti-cheat and admin classes
function scan() {
    try {
        var fn = {
            domainGet: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_domain_get"), 'pointer', []),
            domainAsm: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_domain_get_assemblies"), 'pointer', ['pointer', 'pointer']),
            asmImage: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_assembly_get_image"), 'pointer', ['pointer']),
            imgCount: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class_count"), 'int', ['pointer']),
            imgClass: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class"), 'pointer', ['pointer', 'int']),
            clsName: new NativeFunction(Module.getExportByName("libil2cpp.so", "il2cpp_class_get_name"), 'pointer', ['pointer']),
        };

        var domain = fn.domainGet();
        var szBuf = Memory.alloc(4);
        var asms = fn.domainAsm(domain, szBuf);
        var asmN = szBuf.readU32();

        var kw = ["Cheat", "Anti", "Security", "Ban", "Integrity", "Mod",
                  "Speed", "Teleport", "God", "Fly", "Noclip", "Staff",
                  "Admin", "Console", "Unlock", "Cosmetic", "Currency",
                  "Shop", "Purchase", "Scotland"];
        var hits = [];

        for (var a = 0; a < asmN; a++) {
            var asm = asms.add(a * Process.pointerSize).readPointer();
            var img = fn.asmImage(asm);
            if (img.isNull()) continue;
            var cc = fn.imgCount(img);
            for (var c = 0; c < cc; c++) {
                var k = fn.imgClass(img, c);
                if (k.isNull()) continue;
                var np = fn.clsName(k);
                if (np.isNull()) continue;
                var nm = np.readCString();
                if (!nm) continue;
                for (var w = 0; w < kw.length; w++) {
                    if (nm.indexOf(kw[w]) !== -1) { hits.push(nm); break; }
                }
            }
        }

        console.log(TAG + " [SCAN] " + hits.length + " interesting classes:");
        for (var h = 0; h < hits.length; h++) console.log(TAG + "   " + hits[h]);
    } catch(e) {
        console.log(TAG + " [SCAN] " + e.message);
    }
}

hookOVR();

var ready = false;
var t = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so") && !ready) {
        ready = true;
        setTimeout(function() {
            scan();
            hookOVR();
            console.log(TAG + " [+] MONKROT MOD ACTIVE");
        }, 5000);
        clearInterval(t);
    }
}, 500);
setTimeout(function() { if (!ready) clearInterval(t); }, 60000);

Java.perform(function() { console.log(TAG + " [+] Java hooks"); });
