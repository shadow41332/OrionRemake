// NM Gilla Mod - Entitlement Bypass + IL2CPP Scanner
// Game: com.playgilla.gilla (Unity IL2CPP, Scotland2)
// Metadata is encrypted, using runtime IL2CPP scanning
"use strict";

var TAG = "[NM-GILLA]";

// === OCULUS ENTITLEMENT BYPASS (same as ARGOS) ===
function hookOculusPlatform() {
    var ovrlib = Process.findModuleByName("libovrplatformloader.so");
    if (!ovrlib) {
        console.log(TAG + " [OVR] Platform lib not found, trying later");
        return false;
    }
    var exports = ovrlib.enumerateExports();
    var hooked = 0;
    for (var i = 0; i < exports.length; i++) {
        var exp = exports[i];
        if (exp.name.indexOf("DeviceApplicationIntegrity") !== -1) {
            if (exp.name.indexOf("GetAttestationToken") !== -1 ||
                exp.name.indexOf("GetIntegrityToken") !== -1) {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) { retval.replace(ptr(0)); }
                });
                hooked++;
            }
        }
    }
    if (hooked > 0) console.log(TAG + " [OVR] Bypassed " + hooked + " integrity checks");
    return true;
}

// === IL2CPP RUNTIME SCANNER ===
function scanGameClasses() {
    try {
        var domainGet = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_domain_get"), 'pointer', []);
        var domainAssembliesFn = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_domain_get_assemblies"), 'pointer', ['pointer', 'pointer']);
        var assemblyImageFn = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_assembly_get_image"), 'pointer', ['pointer']);
        var imageGetClassCountFn = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class_count"), 'int', ['pointer']);
        var imageGetClassFn = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class"), 'pointer', ['pointer', 'int']);
        var classGetNameFn = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_class_get_name"), 'pointer', ['pointer']);

        var domain = domainGet();
        var sizePtr = Memory.alloc(4);
        var assemblies = domainAssembliesFn(domain, sizePtr);
        var asmCount = sizePtr.readU32();

        var interesting = [];
        var keywords = ["Cheat", "Anti", "Security", "Ban", "Integrity", "Mod",
                       "Speed", "Teleport", "God", "Fly", "Noclip", "Staff",
                       "Admin", "Console", "Debug", "Unlock", "Cosmetic",
                       "Currency", "Shop", "Purchase", "Reward"];

        for (var a = 0; a < asmCount; a++) {
            var assembly = assemblies.add(a * Process.pointerSize).readPointer();
            var image = assemblyImageFn(assembly);
            if (image.isNull()) continue;
            var classCount = imageGetClassCountFn(image);
            for (var c = 0; c < classCount; c++) {
                var klass = imageGetClassFn(image, c);
                if (klass.isNull()) continue;
                var namePtr = classGetNameFn(klass);
                if (namePtr.isNull()) continue;
                var name = namePtr.readCString();
                if (!name) continue;
                for (var k = 0; k < keywords.length; k++) {
                    if (name.indexOf(keywords[k]) !== -1) {
                        interesting.push(name);
                        break;
                    }
                }
            }
        }

        console.log(TAG + " [SCAN] Interesting classes: " + interesting.length);
        for (var i = 0; i < interesting.length; i++) {
            console.log(TAG + " [SCAN]   " + interesting[i]);
        }
    } catch(e) {
        console.log(TAG + " [SCAN] " + e.message);
    }
}

// Wait for IL2CPP runtime
hookOculusPlatform();

var ready = false;
var timer = setInterval(function() {
    if (Process.findModuleByName("libil2cpp.so") && !ready) {
        ready = true;
        setTimeout(function() {
            scanGameClasses();
            if (!hookOculusPlatform()) {
                console.log(TAG + " [OVR] Retrying platform hooks...");
                setTimeout(hookOculusPlatform, 3000);
            }
            console.log(TAG + " [+] GILLA MOD ACTIVE");
        }, 5000);
        clearInterval(timer);
    }
}, 500);

setTimeout(function() { if (!ready) clearInterval(timer); }, 60000);

Java.perform(function() {
    console.log(TAG + " [+] Java hooks active");
});
