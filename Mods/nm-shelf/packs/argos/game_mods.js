// NM ARGOS Mod - Staff Console Unlock + Anti-Cheat Bypass
// Game: com.villanstudios.ARGOS "Evo 1.3" (Unity 6, IL2CPP)
// Scotland2 v0.1.4 already installed, metadata ENCRYPTED
"use strict";

var TAG = "[NM-ARGOS]";

// === OCULUS ENTITLEMENT BYPASS ===
// Hook OVR Platform entitlement/integrity at native level
function hookOculusPlatform() {
    var ovrlib = Process.findModuleByName("libovrplatformloader.so");
    if (!ovrlib) return false;

    // Scan exports for entitlement/integrity functions
    var exports = ovrlib.enumerateExports();
    for (var i = 0; i < exports.length; i++) {
        var exp = exports[i];

        // ovr_Entitlement_GetIsViewerEntitled -> return success (request ID)
        if (exp.name === "ovr_Entitlement_GetIsViewerEntitled") {
            Interceptor.attach(exp.address, {
                onLeave: function(retval) {
                    // Don't modify, the callback result matters more
                    console.log(TAG + " [OVR] Entitlement check called");
                }
            });
        }

        // ovr_DeviceApplicationIntegrity functions -> stub
        if (exp.name.indexOf("DeviceApplicationIntegrity") !== -1) {
            console.log(TAG + " [OVR] Found: " + exp.name);
            if (exp.name.indexOf("GetAttestationToken") !== -1 ||
                exp.name.indexOf("GetIntegrityToken") !== -1) {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        console.log(TAG + " [OVR] Integrity token requested (stubbed)");
                    },
                    onLeave: function(retval) {
                        // Return 0 (no request ID = silently fails)
                        retval.replace(ptr(0));
                    }
                });
            }
        }
    }
    console.log(TAG + " [OVR] Platform hooks installed");
    return true;
}

// === IL2CPP RUNTIME CLASS SCANNER ===
// Since metadata is encrypted, we scan at runtime using IL2CPP API exports
function findIL2CPPMethod(className, methodName) {
    try {
        var il2cpp = Process.findModuleByName("libil2cpp.so");
        if (!il2cpp) return null;

        // Try to find il2cpp_class_from_name and related exports
        var classFromName = Module.findExportByName("libil2cpp.so", "il2cpp_class_from_name");
        var domainGet = Module.findExportByName("libil2cpp.so", "il2cpp_domain_get");
        var domainAssemblies = Module.findExportByName("libil2cpp.so", "il2cpp_domain_get_assemblies");
        var assemblyImage = Module.findExportByName("libil2cpp.so", "il2cpp_assembly_get_image");
        var classGetMethods = Module.findExportByName("libil2cpp.so", "il2cpp_class_get_methods");
        var methodGetName = Module.findExportByName("libil2cpp.so", "il2cpp_method_get_name");
        var imageGetClassCount = Module.findExportByName("libil2cpp.so", "il2cpp_image_get_class_count");
        var imageGetClass = Module.findExportByName("libil2cpp.so", "il2cpp_image_get_class");
        var classGetName = Module.findExportByName("libil2cpp.so", "il2cpp_class_get_name");
        var classGetNamespace = Module.findExportByName("libil2cpp.so", "il2cpp_class_get_namespace");

        if (!domainGet || !domainAssemblies || !assemblyImage || !classGetName) {
            console.log(TAG + " [IL2CPP] Missing API exports, trying pattern scan");
            return null;
        }

        var domainGetFn = new NativeFunction(domainGet, 'pointer', []);
        var domainAssembliesFn = new NativeFunction(domainAssemblies, 'pointer', ['pointer', 'pointer']);
        var assemblyImageFn = new NativeFunction(assemblyImage, 'pointer', ['pointer']);
        var imageGetClassCountFn = new NativeFunction(imageGetClassCount, 'int', ['pointer']);
        var imageGetClassFn = new NativeFunction(imageGetClass, 'pointer', ['pointer', 'int']);
        var classGetNameFn = new NativeFunction(classGetName, 'pointer', ['pointer']);
        var classGetNamespaceFn = new NativeFunction(classGetNamespace, 'pointer', ['pointer']);
        var classGetMethodsFn = new NativeFunction(classGetMethods, 'pointer', ['pointer', 'pointer']);
        var methodGetNameFn = new NativeFunction(methodGetName, 'pointer', ['pointer']);

        var domain = domainGetFn();
        if (domain.isNull()) return null;

        var sizePtr = Memory.alloc(4);
        var assemblies = domainAssembliesFn(domain, sizePtr);
        var asmCount = sizePtr.readU32();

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

                if (name === className) {
                    console.log(TAG + " [IL2CPP] Found class: " + className);
                    // Now find the method
                    var iterPtr = Memory.alloc(Process.pointerSize);
                    iterPtr.writePointer(ptr(0));
                    var method;
                    while (!(method = classGetMethodsFn(klass, iterPtr)).isNull()) {
                        var mNamePtr = methodGetNameFn(method);
                        if (!mNamePtr.isNull()) {
                            var mName = mNamePtr.readCString();
                            if (mName === methodName) {
                                console.log(TAG + " [IL2CPP] Found method: " + className + "." + methodName);
                                return method;
                            }
                        }
                    }
                    console.log(TAG + " [IL2CPP] Class found but method '" + methodName + "' not found");
                    return null;
                }
            }
        }
        console.log(TAG + " [IL2CPP] Class '" + className + "' not found");
        return null;
    } catch(e) {
        console.log(TAG + " [IL2CPP] Scanner error: " + e.message);
        return null;
    }
}

// === SCAN FOR STAFF CONSOLE CLASSES ===
function scanStaffClasses() {
    try {
        var il2cpp = Process.findModuleByName("libil2cpp.so");
        if (!il2cpp) return;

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

        var staffClasses = [];
        var totalClasses = 0;

        for (var a = 0; a < asmCount; a++) {
            var assembly = assemblies.add(a * Process.pointerSize).readPointer();
            var image = assemblyImageFn(assembly);
            if (image.isNull()) continue;

            var classCount = imageGetClassCountFn(image);
            for (var c = 0; c < classCount; c++) {
                var klass = imageGetClassFn(image, c);
                if (klass.isNull()) continue;
                totalClasses++;

                var namePtr = classGetNameFn(klass);
                if (namePtr.isNull()) continue;
                var name = namePtr.readCString();

                if (name && (name.indexOf("Staff") !== -1 ||
                    name.indexOf("God") !== -1 ||
                    name.indexOf("Teleport") !== -1 ||
                    name.indexOf("Console") !== -1 ||
                    name.indexOf("Cheat") !== -1 ||
                    name.indexOf("Debug") !== -1 ||
                    name.indexOf("Argos") === 0)) {
                    staffClasses.push(name);
                }
            }
        }

        console.log(TAG + " [SCAN] Total classes: " + totalClasses);
        console.log(TAG + " [SCAN] Staff/admin classes found: " + staffClasses.length);
        for (var s = 0; s < staffClasses.length; s++) {
            console.log(TAG + " [SCAN]   " + staffClasses[s]);
        }
    } catch(e) {
        console.log(TAG + " [SCAN] Error: " + e.message);
    }
}

// === DISABLE FRAME SPY / PERF WATCH (speed hack detection) ===
function disableTimingChecks() {
    try {
        var il2cpp = Process.findModuleByName("libil2cpp.so");
        if (!il2cpp) return;

        // These classes monitor frame timing for speed hacks
        // We need to find and NOP their update/check methods
        // Will be done via IL2CPP scanner once we enumerate methods
        console.log(TAG + " [TIMING] Timing check bypass ready (needs class scan)");
    } catch(e) {}
}

// === MAIN ===
// Try to hook OVR platform immediately
hookOculusPlatform();

// Wait for IL2CPP to fully init then scan
var il2cppReady = false;
var scanTimer = setInterval(function() {
    var il2cpp = Process.findModuleByName("libil2cpp.so");
    if (il2cpp && !il2cppReady) {
        il2cppReady = true;
        // Give IL2CPP time to fully initialize the runtime
        setTimeout(function() {
            console.log(TAG + " [+] IL2CPP loaded, scanning classes...");
            scanStaffClasses();
            disableTimingChecks();
            console.log(TAG + " [+] ARGOS MOD ACTIVE");
        }, 5000);
        clearInterval(scanTimer);
    }
}, 500);

// Timeout after 60s
setTimeout(function() {
    if (!il2cppReady) {
        clearInterval(scanTimer);
        console.log(TAG + " [!] IL2CPP not loaded after 60s");
    }
}, 60000);

Java.perform(function() {
    console.log(TAG + " [+] Java hooks active");
});
