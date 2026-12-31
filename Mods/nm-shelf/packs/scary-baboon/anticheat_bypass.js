// NM Scary Baboon Anti-Cheat Bypass Layer
// Loaded alongside JKL Mod Menu (ScaryBaboonRootMenu)
// Targets: Silverback, CodeStage, CodeIntegrity, DeviceIntegrity
"use strict";

var TAG = "[NM-SB-AC]";

// === SILVERBACK NATIVE BYPASS ===
// libsilverback.so (4.2MB) is the main anti-cheat native lib
// It checks: /proc/self/maps, TracerPid, root files, injected libs
function bypassSilverback() {
    var lib = Process.findModuleByName("libsilverback.so");
    if (!lib) {
        console.log(TAG + " [SB] libsilverback.so not loaded");
        return false;
    }

    console.log(TAG + " [SB] Found libsilverback.so at " + lib.base + " (" + lib.size + " bytes)");

    var exports = lib.enumerateExports();
    console.log(TAG + " [SB] " + exports.length + " exports found");

    // Hook all exported functions that look like check/verify/detect
    for (var i = 0; i < exports.length; i++) {
        var exp = exports[i];
        var name = exp.name.toLowerCase();

        // Log all exports for analysis
        if (exports.length < 20) {
            console.log(TAG + " [SB]   " + exp.name);
        }

        // Hook any check/verify/detect/scan functions to return success
        if (name.indexOf("check") !== -1 || name.indexOf("verify") !== -1 ||
            name.indexOf("detect") !== -1 || name.indexOf("scan") !== -1 ||
            name.indexOf("integrity") !== -1 || name.indexOf("validate") !== -1) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        // Most check functions return 0 for clean, non-zero for detected
                        retval.replace(0);
                    }
                });
                console.log(TAG + " [SB] Hooked: " + exp.name + " -> return 0");
            } catch(e) {}
        }
    }

    // If Silverback has JNI exports (JNI_OnLoad, Java_*), hook those too
    for (var j = 0; j < exports.length; j++) {
        if (exports[j].name.indexOf("Java_") === 0) {
            console.log(TAG + " [SB] JNI: " + exports[j].name);
        }
    }

    // Hook Silverback's probable init function
    // Most native AC libs initialize via JNI_OnLoad or a named init
    var jniOnLoad = Module.findExportByName("libsilverback.so", "JNI_OnLoad");
    if (jniOnLoad) {
        console.log(TAG + " [SB] Has JNI_OnLoad, monitoring init");
    }

    return true;
}

// === HOOK /proc/self/maps READS (Silverback's primary detection) ===
// Silverback reads /proc/self/maps to find injected libraries
function hookProcMaps() {
    var readPtr = Module.findExportByName("libc.so", "read");
    if (!readPtr) return;

    // Track which FDs point to /proc/self/maps
    var mapsFds = {};

    var openPtr = Module.findExportByName("libc.so", "open");
    if (openPtr) {
        Interceptor.attach(openPtr, {
            onEnter: function(args) {
                try {
                    var path = args[0].readCString();
                    if (path && path.indexOf("/proc/self/maps") !== -1) {
                        this.isMaps = true;
                    }
                } catch(e) {}
            },
            onLeave: function(retval) {
                if (this.isMaps && retval.toInt32() >= 0) {
                    mapsFds[retval.toInt32()] = true;
                }
            }
        });
    }

    // Filter reads from /proc/self/maps to hide Frida and injected libs
    Interceptor.attach(readPtr, {
        onEnter: function(args) {
            this.fd = args[0].toInt32();
            this.buf = args[1];
            this.size = args[2].toInt32();
            this.isMapsRead = mapsFds[this.fd] || false;
        },
        onLeave: function(retval) {
            if (this.isMapsRead && retval.toInt32() > 0) {
                try {
                    var content = this.buf.readCString(retval.toInt32());
                    if (content) {
                        // Remove lines containing Frida, injected libs, or our payloads
                        var lines = content.split("\n");
                        var filtered = [];
                        for (var i = 0; i < lines.length; i++) {
                            var line = lines[i];
                            if (line.indexOf("frida") !== -1 ||
                                line.indexOf("linjector") !== -1 ||
                                line.indexOf("gadget") !== -1 ||
                                line.indexOf("scarybaboon") !== -1 ||
                                line.indexOf("nm_root") !== -1 ||
                                line.indexOf("nm_stage") !== -1 ||
                                line.indexOf("/zz/") !== -1) {
                                continue;  // Skip this line
                            }
                            filtered.push(line);
                        }
                        var result = filtered.join("\n");
                        this.buf.writeUtf8String(result);
                        retval.replace(result.length);
                    }
                } catch(e) {}
            }
        }
    });

    console.log(TAG + " [MAPS] /proc/self/maps filter active");
}

// === CODESTAGE ANTI-CHEAT BYPASS (IL2CPP runtime hooks) ===
// CodeStage Anti-Cheat Toolkit has: InjectionDetector, SpeedHackDetector,
// WallHackDetector, TimeCheatingDetector, ObscuredCheatingDetector, CodeHashGenerator
function bypassCodeStage() {
    try {
        var domainGet = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_domain_get"), 'pointer', []);
        var domainAsm = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_domain_get_assemblies"), 'pointer', ['pointer', 'pointer']);
        var asmImage = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_assembly_get_image"), 'pointer', ['pointer']);
        var imgCount = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class_count"), 'int', ['pointer']);
        var imgClass = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_image_get_class"), 'pointer', ['pointer', 'int']);
        var clsName = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_class_get_name"), 'pointer', ['pointer']);
        var clsNs = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_class_get_namespace"), 'pointer', ['pointer']);
        var clsMethods = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_class_get_methods"), 'pointer', ['pointer', 'pointer']);
        var methName = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_method_get_name"), 'pointer', ['pointer']);
        var methPtr = new NativeFunction(
            Module.getExportByName("libil2cpp.so", "il2cpp_compile_method"), 'pointer', ['pointer']);

        var domain = domainGet();
        var szBuf = Memory.alloc(4);
        var asms = domainAsm(domain, szBuf);
        var asmN = szBuf.readU32();

        var acClasses = [];
        for (var a = 0; a < asmN; a++) {
            var asm = asms.add(a * Process.pointerSize).readPointer();
            var img = asmImage(asm);
            if (img.isNull()) continue;
            var cc = imgCount(img);
            for (var c = 0; c < cc; c++) {
                var klass = imgClass(img, c);
                if (klass.isNull()) continue;
                var np = clsName(klass);
                if (np.isNull()) continue;
                var name = np.readCString();
                var nsPtr = clsNs(klass);
                var ns = nsPtr.isNull() ? "" : nsPtr.readCString();

                // Find CodeStage detectors and Silverback managed classes
                if ((ns && ns.indexOf("CodeStage") !== -1) ||
                    (ns && ns.indexOf("MonkeyX.Security") !== -1) ||
                    (name && (name.indexOf("Detector") !== -1 || name === "Silverback" ||
                     name === "SilverbackRunner" || name === "CodeIntegrityService"))) {

                    // Find and hook StartDetection / Dispose methods
                    var iterBuf = Memory.alloc(Process.pointerSize);
                    iterBuf.writePointer(ptr(0));
                    var method;
                    while (!(method = clsMethods(klass, iterBuf)).isNull()) {
                        var mnPtr = methName(method);
                        if (mnPtr.isNull()) continue;
                        var mn = mnPtr.readCString();

                        if (mn === "StartDetection" || mn === "Start" ||
                            mn === "Initialize" || mn === "Init" ||
                            mn === "RunCheck" || mn === "Check" ||
                            mn === "OnDetected" || mn === "Detected") {
                            try {
                                // Compile the method to get its native address
                                var nativeAddr = methPtr(method);
                                if (!nativeAddr.isNull()) {
                                    // NOP it (ARM64 ret)
                                    Memory.protect(nativeAddr, 4, "rwx");
                                    nativeAddr.writeU32(0xD65F03C0);
                                    console.log(TAG + " [CS] NOP'd " + (ns ? ns + "." : "") + name + "." + mn);
                                }
                            } catch(e) {
                                console.log(TAG + " [CS] Hook fail: " + name + "." + mn + ": " + e.message);
                            }
                        }
                    }
                    acClasses.push((ns ? ns + "." : "") + name);
                }
            }
        }

        console.log(TAG + " [CS] Processed " + acClasses.length + " anti-cheat classes");
        return acClasses.length > 0;
    } catch(e) {
        console.log(TAG + " [CS] " + e.message);
        return false;
    }
}

// === OVR DEVICE INTEGRITY BYPASS ===
function bypassOVR() {
    var lib = Process.findModuleByName("libovrplatformloader.so");
    if (!lib) return false;
    var exports = lib.enumerateExports();
    var n = 0;
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].name.indexOf("DeviceApplicationIntegrity") !== -1) {
            if (exports[i].name.indexOf("GetAttestationToken") !== -1 ||
                exports[i].name.indexOf("GetIntegrityToken") !== -1) {
                Interceptor.attach(exports[i].address, {
                    onLeave: function(r) { r.replace(ptr(0)); }
                });
                n++;
            }
        }
    }
    if (n) console.log(TAG + " [OVR] " + n + " integrity hooks");
    return n > 0;
}

// === PTRACE DETECTION BYPASS ===
// Silverback likely checks TracerPid in /proc/self/status
function bypassPtrace() {
    var ptrace = Module.findExportByName("libc.so", "ptrace");
    if (ptrace) {
        Interceptor.attach(ptrace, {
            onEnter: function(args) {
                var req = args[0].toInt32();
                // PTRACE_TRACEME = 0, used for anti-debug
                if (req === 0) {
                    this.antiDebug = true;
                }
            },
            onLeave: function(retval) {
                if (this.antiDebug) {
                    // Return 0 (success) to fake being untraced
                    retval.replace(0);
                }
            }
        });
        console.log(TAG + " [PTRACE] Anti-debug bypass active");
    }
}

// === MAIN ===
console.log(TAG + " === Scary Baboon Anti-Cheat Bypass v1.0 ===");

// Immediate native hooks
hookProcMaps();
bypassPtrace();

// Wait for game libs to load
var sbDone = false;
var csDone = false;
var ovrDone = false;

var timer = setInterval(function() {
    if (!sbDone && Process.findModuleByName("libsilverback.so")) {
        sbDone = bypassSilverback();
    }
    if (!csDone && Process.findModuleByName("libil2cpp.so")) {
        // Wait 5 seconds for IL2CPP to fully init
        setTimeout(function() {
            csDone = bypassCodeStage();
        }, 5000);
        csDone = true; // prevent re-entry during timeout
    }
    if (!ovrDone && Process.findModuleByName("libovrplatformloader.so")) {
        ovrDone = bypassOVR();
    }
    if (sbDone && csDone && ovrDone) {
        clearInterval(timer);
        console.log(TAG + " [+] ALL ANTI-CHEAT BYPASSED");
    }
}, 500);

setTimeout(function() {
    clearInterval(timer);
    console.log(TAG + " [+] Bypass complete (SB:" + sbDone + " CS:" + csDone + " OVR:" + ovrDone + ")");
}, 60000);
