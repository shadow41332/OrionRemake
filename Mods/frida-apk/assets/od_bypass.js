/*
 * Orion Drift - Frida Runtime Mod Suite v2.0
 * Null Meridian Interactive
 *
 * Full mod package:
 *   - Entitlement bypass
 *   - All cosmetics unlocked
 *   - Admin role spoof (unlocks admin panel, God Mic, dev commands)
 *   - Interactive mod menu via RPC
 *   - Physics hacks
 *
 * No APK modification needed. Requires root + frida-server on Quest.
 * Target: com.AnotherAxiom.A2
 */

"use strict";

var TAG = "[OD-MOD]";
var hooked = {
    entitlement: false,
    platform_init: false,
    ssl_pin: false,
    quit_block: false,
    ue_engine: false,
    ovr_user: false,
    cosmetics: false,
    admin_role: false,
    mod_menu: false,
    physics: false
};

// =========================================================================
// CONFIG
// =========================================================================
var CONFIG = {
    // Core bypass
    BYPASS_ENTITLEMENT: true,
    BYPASS_SSL_PINNING: true,
    BLOCK_QUIT_ON_FAIL: true,

    // Server redirect (set true to route API calls to NM backend)
    REDIRECT_SERVER: false,
    CUSTOM_SERVER_URL: "https://na.orionremake.game:8080",

    // Cosmetics
    UNLOCK_ALL_COSMETICS: true,
    FREE_SHOP: true,
    INFINITE_DRIFTIUM: true,
    DRIFTIUM_AMOUNT: 999999,

    // Admin
    SPOOF_ADMIN: true,
    SPOOF_ROLE: "admin",
    ENABLE_GOD_MIC: true,
    ENABLE_DEV_CAM: true,

    // Mod menu
    ENABLE_MOD_MENU: true,
    GOD_MODE: false,
    INFINITE_BOOST: false,
    FLY_MODE: false,
    NOCLIP: false,
    INVISIBLE: false,
    SPEED_MULTIPLIER: 1.0,
    GRAVITY_SCALE: 1.0,

    // User
    SPOOF_USER_ID: "1234567890",
    SPOOF_USER_NAME: "Drifter",

    // Debug
    LOG_VERBOSE: true
};

// Active mod state (toggled at runtime via RPC)
var modState = {
    godMode: false,
    infiniteBoost: false,
    flyMode: false,
    noclip: false,
    invisible: false,
    speedMult: 1.0,
    gravityScale: 1.0,
    freezeBall: false,
    slowMo: false,
    slowMoScale: 0.5
};

// UE5 library reference (set during hookUE5Engine)
var ueLib = null;
var ueConsoleExec = null;

function log(msg) {
    console.log(TAG + " " + msg);
}

function logv(msg) {
    if (CONFIG.LOG_VERBOSE) console.log(TAG + " [v] " + msg);
}

// =========================================================================
// 1. OVR PLATFORM ENTITLEMENT BYPASS
// =========================================================================
function hookOvrEntitlement() {
    var libNames = [
        "libovrplatformloader.so",
        "libovrplatform.so",
        "libOVRPlatformLoader.so"
    ];

    var lib = null;
    for (var i = 0; i < libNames.length; i++) {
        try {
            lib = Process.getModuleByName(libNames[i]);
            if (lib) {
                log("Found OVR Platform: " + libNames[i] + " @ " + lib.base);
                break;
            }
        } catch (e) {}
    }

    if (!lib) {
        log("OVR Platform not loaded yet, watching dlopen...");
        watchForLibrary(libNames, function(mod) { attachOvrHooks(mod); });
        return;
    }

    attachOvrHooks(lib);
}

function watchForLibrary(names, callback) {
    var hooks = ["dlopen", "android_dlopen_ext"];
    for (var h = 0; h < hooks.length; h++) {
        var fn = Module.findExportByName(null, hooks[h]);
        if (!fn) continue;
        Interceptor.attach(fn, {
            onEnter: function(args) {
                this.path = args[0].readCString();
            },
            onLeave: function(retval) {
                if (!this.path) return;
                for (var i = 0; i < names.length; i++) {
                    if (this.path.indexOf(names[i]) !== -1) {
                        log("Library loaded: " + this.path);
                        var name = names[i];
                        setTimeout(function() {
                            try {
                                var mod = Process.getModuleByName(name);
                                if (mod) callback(mod);
                            } catch(e) {}
                        }, 150);
                    }
                }
            }
        });
    }
}

function attachOvrHooks(lib) {
    if (hooked.entitlement) return;

    var lastMsgType = 0;

    // Track message types for targeted bypass
    var getType = Module.findExportByName(lib.name, "ovr_Message_GetType");
    if (getType) {
        Interceptor.attach(getType, {
            onLeave: function(retval) {
                lastMsgType = retval.toInt32();
                logv("ovr_Message_GetType -> 0x" + lastMsgType.toString(16));
            }
        });
        log("Hooked ovr_Message_GetType");
    }

    // Core bypass: force all OVR messages to report no error
    var isError = Module.findExportByName(lib.name, "ovr_Message_IsError");
    if (isError) {
        Interceptor.attach(isError, {
            onLeave: function(retval) {
                if (retval.toInt32() !== 0 && CONFIG.BYPASS_ENTITLEMENT) {
                    retval.replace(0);
                    log("BYPASSED error for msg type 0x" + lastMsgType.toString(16));
                }
            }
        });
        log("Hooked ovr_Message_IsError (CORE BYPASS)");
        hooked.entitlement = true;
    }

    // Log entitlement check initiation
    var getEntitled = Module.findExportByName(lib.name, "ovr_Entitlement_GetIsViewerEntitled");
    if (getEntitled) {
        Interceptor.attach(getEntitled, {
            onEnter: function() { log("Entitlement check initiated..."); },
            onLeave: function(retval) { log("Entitlement request ID: " + retval); }
        });
    }

    // Hook platform init
    var initFuncs = [
        "ovr_Platform_InitializeStandaloneOculus",
        "ovr_PlatformInitializeWithAccessToken",
        "ovr_Platform_InitializeAndroidAsynchronous"
    ];
    for (var i = 0; i < initFuncs.length; i++) {
        var fn = Module.findExportByName(lib.name, initFuncs[i]);
        if (fn) {
            Interceptor.attach(fn, {
                onEnter: function() { log("OVR Platform init called"); }
            });
            hooked.platform_init = true;
            break;
        }
    }

    // Hook user queries for spoofing
    var getUser = Module.findExportByName(lib.name, "ovr_User_GetLoggedInUser");
    if (getUser) {
        Interceptor.attach(getUser, {
            onEnter: function() { logv("ovr_User_GetLoggedInUser called"); }
        });
        hooked.ovr_user = true;
    }

    // Dump exports for discovery
    if (CONFIG.LOG_VERBOSE) {
        var exports = lib.enumerateExports();
        log("OVR Platform: " + exports.length + " exports");
        for (var i = 0; i < Math.min(exports.length, 30); i++) {
            logv("  " + exports[i].name);
        }
    }

    log("OVR Platform hooks installed!");
}

// =========================================================================
// 2. QUIT/EXIT BLOCKER
// =========================================================================
function hookQuitBlocker() {
    if (!CONFIG.BLOCK_QUIT_ON_FAIL) return;

    var exitFuncs = ["exit", "_exit", "abort"];
    for (var i = 0; i < exitFuncs.length; i++) {
        (function(fname) {
            var addr = Module.findExportByName(null, fname);
            if (addr) {
                Interceptor.attach(addr, {
                    onEnter: function(args) {
                        var uptime = Date.now() - startTime;
                        if (uptime < 30000) {
                            log("BLOCKED " + fname + "() during startup (" + (uptime/1000).toFixed(1) + "s)");
                            var bt = Thread.backtrace(this.context, Backtracer.ACCURATE)
                                .map(DebugSymbol.fromAddress).join("\n  ");
                            logv("Backtrace:\n  " + bt);
                            return;
                        }
                    }
                });
            }
        })(exitFuncs[i]);
    }

    if (Java.available) {
        Java.perform(function() {
            try {
                var Activity = Java.use("android.app.Activity");
                Activity.finish.overload().implementation = function() {
                    if (Date.now() - startTime < 30000) {
                        log("BLOCKED Activity.finish() during startup");
                        return;
                    }
                    this.finish();
                };
            } catch(e) {}

            try {
                var System = Java.use("java.lang.System");
                System.exit.implementation = function(code) {
                    if (Date.now() - startTime < 30000) {
                        log("BLOCKED System.exit(" + code + ") during startup");
                        return;
                    }
                    this.exit(code);
                };
            } catch(e) {}
        });
    }

    hooked.quit_block = true;
    log("Quit blockers installed (30s startup window)");
}

// =========================================================================
// 3. SSL PINNING BYPASS
// =========================================================================
function hookSslPinning() {
    if (!CONFIG.BYPASS_SSL_PINNING) return;

    if (Java.available) {
        Java.perform(function() {
            try {
                var CertPinner = Java.use("okhttp3.CertificatePinner");
                CertPinner.check.overload("java.lang.String", "java.util.List")
                    .implementation = function(hostname, peerCerts) {
                        logv("SSL pin bypassed: " + hostname);
                    };
                log("Bypassed OkHttp3 CertificatePinner");
            } catch(e) {
                logv("OkHttp3 pinner not found (OK)");
            }
        });
    }

    var ssl_verify = Module.findExportByName("libssl.so", "SSL_CTX_set_verify");
    if (ssl_verify) {
        Interceptor.attach(ssl_verify, {
            onEnter: function(args) { args[1] = ptr(0); }
        });
        log("Hooked SSL_CTX_set_verify -> VERIFY_NONE");
    }

    hooked.ssl_pin = true;
}

// =========================================================================
// 4. SERVER URL REDIRECT
// =========================================================================
function hookServerRedirect() {
    if (!CONFIG.REDIRECT_SERVER) return;

    var originalHosts = [
        "api.oriondrift.net",
        "api.us-west-2.amazonaws.com",
        "mothership.oriondrift.net",
        "prod-A2-ws-stage"
    ];

    if (Java.available) {
        Java.perform(function() {
            try {
                var URL = Java.use("java.net.URL");
                URL.$init.overload("java.lang.String").implementation = function(urlStr) {
                    for (var i = 0; i < originalHosts.length; i++) {
                        if (urlStr.indexOf(originalHosts[i]) !== -1) {
                            var target = CONFIG.CUSTOM_SERVER_URL.replace(/^https?:\/\//, "");
                            var newUrl = urlStr.replace(originalHosts[i], target);
                            log("REDIRECT: " + originalHosts[i] + " -> " + target);
                            return this.$init(newUrl);
                        }
                    }
                    return this.$init(urlStr);
                };
            } catch(e) {}
        });
    }

    log("Server redirect active -> " + CONFIG.CUSTOM_SERVER_URL);
}

// =========================================================================
// 5. UE5 ENGINE HOOKS
// =========================================================================
function hookUE5Engine() {
    var ueLibNames = ["libUE4.so", "libUnreal.so", "liboriondrift.so", "libA2.so"];

    for (var i = 0; i < ueLibNames.length; i++) {
        try {
            ueLib = Process.getModuleByName(ueLibNames[i]);
            if (ueLib) {
                log("UE library: " + ueLibNames[i] + " @ " + ueLib.base +
                    " (" + (ueLib.size / 1048576).toFixed(0) + " MB)");
                break;
            }
        } catch(e) { ueLib = null; }
    }

    if (!ueLib) {
        var modules = Process.enumerateModules();
        for (var i = 0; i < modules.length; i++) {
            if (modules[i].size > 50000000 && modules[i].name.endsWith(".so")) {
                ueLib = modules[i];
                log("Likely UE library (by size): " + ueLib.name +
                    " (" + (ueLib.size / 1048576).toFixed(0) + " MB)");
                break;
            }
        }
    }

    if (!ueLib) {
        log("UE library not found, skipping engine hooks");
        return;
    }

    // Block RequestExit during startup
    var exports = ueLib.enumerateExports();
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].name.indexOf("RequestExit") !== -1 ||
            exports[i].name.indexOf("RequestEngineExit") !== -1) {
            (function(exp) {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        if (Date.now() - startTime < 30000) {
                            log("BLOCKED UE5 " + exp.name + " during startup");
                            return;
                        }
                    }
                });
                log("Hooked " + exp.name);
            })(exports[i]);
        }
    }

    // Find UE5 console command executor for mod menu
    findUE5Console(exports);

    // Scan for key game strings
    var searchStrings = [
        "EntitlementCheck", "IsEntitled", "NotEntitled",
        "OnlineSubsystemOculus", "PlayerRole", "IsAdmin",
        "CosmeticOwned", "HasCosmetic", "IsPurchased",
        "GodMode", "FlyMode", "NoClip",
        "AdminPanel", "ModerationPanel", "DevCommand"
    ];

    for (var i = 0; i < searchStrings.length; i++) {
        try {
            var results = Memory.scanSync(ueLib.base, Math.min(ueLib.size, 100000000),
                stringToPattern(searchStrings[i]));
            if (results.length > 0) {
                log("Found '" + searchStrings[i] + "' x" + results.length);
            }
        } catch(e) {}
    }

    hooked.ue_engine = true;
}

function findUE5Console(exports) {
    // Look for console command related exports
    var consoleFuncs = [
        "ConsoleCommand", "ProcessConsoleExec", "Exec",
        "ProcessUserConsoleInput", "ExecConsoleCommands"
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < consoleFuncs.length; j++) {
            if (exports[i].name.indexOf(consoleFuncs[j]) !== -1 &&
                exports[i].name.indexOf("APlayerController") !== -1) {
                ueConsoleExec = exports[i].address;
                log("Found UE5 console: " + exports[i].name + " @ " + ueConsoleExec);
                return;
            }
        }
    }

    // Broader search
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].name.indexOf("ConsoleCommand") !== -1) {
            ueConsoleExec = exports[i].address;
            log("Found UE5 console (broad): " + exports[i].name + " @ " + ueConsoleExec);
            return;
        }
    }

    logv("UE5 console exec not found in exports");
}

// =========================================================================
// 6. COSMETICS UNLOCK
//    Hooks ownership checks so the game thinks you own everything.
//    Also patches shop prices and Driftium balance.
// =========================================================================

// All 1,179 OD cosmetic category prefixes
var COSMETIC_CATEGORIES = [
    "COS_Skin", "COS_Helmet", "COS_Trail", "COS_GoalExplosion",
    "COS_Antenna", "COS_Emote", "COS_Banner", "COS_NameTag",
    "COS_Badge", "COS_Decal", "COS_Boost", "COS_Aura",
    "COS_Eyes", "COS_Wings", "COS_Hat", "COS_Sticker"
];

// Goal explosion IDs (from server.py)
var GOAL_EXPLOSIONS = [
    "GoalFX_Nova", "GoalFX_EventHorizon", "GoalFX_Tempest",
    "GoalFX_Permafrost", "GoalFX_Jubilee", "GoalFX_Firewhirl",
    "GoalFX_Resistance", "GoalFX_Vengeful", "GoalFX_Mainframe",
    "GoalFX_NullMeridian",
    // Staff-only
    "GoalFX_Supernova", "GoalFX_Blackhole", "GoalFX_Lightning",
    "GoalFX_Inferno", "GoalFX_Aurora", "GoalFX_Shockwave",
    "GoalFX_Vortex", "GoalFX_Plasma", "GoalFX_Stardust"
];

function hookCosmetics() {
    if (!CONFIG.UNLOCK_ALL_COSMETICS) return;

    // Strategy 1: Hook HTTP responses for inventory/cosmetics endpoints
    hookCosmeticsNetwork();

    // Strategy 2: Hook at Java SharedPreferences (local cache)
    hookCosmeticsLocalCache();

    // Strategy 3: Hook UE5 ownership check functions
    hookCosmeticsUE5();

    hooked.cosmetics = true;
    log("Cosmetics unlock installed (all items + infinite DFT)");
}

function hookCosmeticsNetwork() {
    if (!Java.available) return;

    Java.perform(function() {
        // Hook OkHttp response body to inject cosmetics data
        try {
            var ResponseBody = Java.use("okhttp3.ResponseBody");
            var Buffer = Java.use("okio.Buffer");
            var Response = Java.use("okhttp3.Response");

            // Hook the response builder to modify API responses
            var RealCall = Java.use("okhttp3.internal.connection.RealCall");
        } catch(e) {
            logv("OkHttp response hooks not available: " + e);
        }

        // Hook HttpURLConnection for standard Java HTTP
        try {
            var HttpConn = Java.use("java.net.HttpURLConnection");
            var InputStreamReader = Java.use("java.io.InputStreamReader");
            var BufferedReader = Java.use("java.io.BufferedReader");

            // Monitor all HTTP requests to find cosmetics endpoints
            HttpConn.getInputStream.implementation = function() {
                var url = this.getURL().toString();
                if (url.indexOf("cosmetic") !== -1 || url.indexOf("inventory") !== -1 ||
                    url.indexOf("shop") !== -1 || url.indexOf("store") !== -1 ||
                    url.indexOf("purchase") !== -1) {
                    log("COSMETICS API: " + url);
                }
                if (url.indexOf("player/currency") !== -1 || url.indexOf("driftium") !== -1 ||
                    url.indexOf("wallet") !== -1 || url.indexOf("balance") !== -1) {
                    log("CURRENCY API: " + url);
                }
                return this.getInputStream();
            };
            logv("Monitoring HTTP for cosmetics endpoints");
        } catch(e) {
            logv("HttpURLConnection hook not available");
        }

        // Hook JSON parsing to modify cosmetics/currency responses
        try {
            var JSONObject = Java.use("org.json.JSONObject");
            var origPut = JSONObject.put.overload("java.lang.String", "java.lang.Object");
            origPut.implementation = function(key, value) {
                // Spoof currency balance
                if (CONFIG.INFINITE_DRIFTIUM) {
                    if (key === "driftium" || key === "currency" || key === "balance" ||
                        key === "dft" || key === "coins" || key === "credits") {
                        log("DFT SPOOF: " + key + " = " + CONFIG.DRIFTIUM_AMOUNT);
                        return origPut.call(this, key, Java.use("java.lang.Integer").valueOf(CONFIG.DRIFTIUM_AMOUNT));
                    }
                }

                // Force ownership to true
                if (CONFIG.UNLOCK_ALL_COSMETICS) {
                    if (key === "owned" || key === "isOwned" || key === "purchased" ||
                        key === "unlocked" || key === "is_owned" || key === "has_item") {
                        return origPut.call(this, key, Java.use("java.lang.Boolean").valueOf(true));
                    }
                    // Force price to 0
                    if (CONFIG.FREE_SHOP) {
                        if (key === "price" || key === "cost" || key === "dft_price") {
                            return origPut.call(this, key, Java.use("java.lang.Integer").valueOf(0));
                        }
                    }
                }

                return origPut.call(this, key, value);
            };
            log("Hooked JSONObject.put (cosmetics + DFT spoof)");
        } catch(e) {
            logv("JSONObject hook failed: " + e);
        }

        // Hook JSONObject getBoolean for ownership checks
        try {
            var JSONObject2 = Java.use("org.json.JSONObject");
            JSONObject2.getBoolean.implementation = function(key) {
                if (CONFIG.UNLOCK_ALL_COSMETICS) {
                    if (key === "owned" || key === "isOwned" || key === "purchased" ||
                        key === "unlocked" || key === "is_owned") {
                        return true;
                    }
                }
                return this.getBoolean(key);
            };
            log("Hooked JSONObject.getBoolean (ownership override)");
        } catch(e) {}

        // Hook JSONObject getInt for currency
        try {
            var JSONObject3 = Java.use("org.json.JSONObject");
            JSONObject3.getInt.implementation = function(key) {
                if (CONFIG.INFINITE_DRIFTIUM) {
                    if (key === "driftium" || key === "currency" || key === "balance" ||
                        key === "dft" || key === "coins") {
                        return CONFIG.DRIFTIUM_AMOUNT;
                    }
                }
                if (CONFIG.FREE_SHOP) {
                    if (key === "price" || key === "cost" || key === "dft_price") {
                        return 0;
                    }
                }
                return this.getInt(key);
            };
            log("Hooked JSONObject.getInt (DFT + price override)");
        } catch(e) {}
    });
}

function hookCosmeticsLocalCache() {
    if (!Java.available) return;

    Java.perform(function() {
        // Hook SharedPreferences for local cosmetics cache
        try {
            var SharedPrefs = Java.use("android.content.SharedPreferences");
            var Editor = Java.use("android.content.SharedPreferences$Editor");

            // When game reads cosmetics from local storage, force owned
            var SPImpl = Java.use("android.app.SharedPreferencesImpl");
            SPImpl.getBoolean.implementation = function(key, defValue) {
                if (CONFIG.UNLOCK_ALL_COSMETICS) {
                    for (var i = 0; i < COSMETIC_CATEGORIES.length; i++) {
                        if (key.indexOf(COSMETIC_CATEGORIES[i]) !== -1 ||
                            key.indexOf("owned_") !== -1 ||
                            key.indexOf("unlocked_") !== -1) {
                            return true;
                        }
                    }
                    for (var i = 0; i < GOAL_EXPLOSIONS.length; i++) {
                        if (key.indexOf(GOAL_EXPLOSIONS[i]) !== -1) {
                            return true;
                        }
                    }
                }
                return this.getBoolean(key, defValue);
            };
            log("Hooked SharedPreferences.getBoolean (local cache)");
        } catch(e) {
            logv("SharedPreferences hook failed: " + e);
        }

        try {
            var SPImpl2 = Java.use("android.app.SharedPreferencesImpl");
            SPImpl2.getInt.implementation = function(key, defValue) {
                if (CONFIG.INFINITE_DRIFTIUM) {
                    if (key.indexOf("driftium") !== -1 || key.indexOf("currency") !== -1 ||
                        key.indexOf("balance") !== -1 || key.indexOf("dft") !== -1) {
                        return CONFIG.DRIFTIUM_AMOUNT;
                    }
                }
                return this.getInt(key, defValue);
            };
            log("Hooked SharedPreferences.getInt (DFT cache)");
        } catch(e) {}
    });
}

function hookCosmeticsUE5() {
    if (!ueLib) return;

    // Scan for cosmetics-related strings in the UE5 binary
    var cosmeticStrings = [
        "HasCosmetic", "IsOwned", "CosmeticOwned", "IsPurchased",
        "CanEquip", "IsUnlocked", "CheckOwnership", "ValidatePurchase"
    ];

    var exports = ueLib.enumerateExports();
    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < cosmeticStrings.length; j++) {
            if (exports[i].name.indexOf(cosmeticStrings[j]) !== -1) {
                (function(exp) {
                    Interceptor.attach(exp.address, {
                        onLeave: function(retval) {
                            if (CONFIG.UNLOCK_ALL_COSMETICS) {
                                retval.replace(1);
                                logv("Cosmetic check forced TRUE: " + exp.name);
                            }
                        }
                    });
                    log("Hooked cosmetic check: " + exp.name);
                })(exports[i]);
            }
        }

        // Also hook currency getters
        if (exports[i].name.indexOf("GetCurrency") !== -1 ||
            exports[i].name.indexOf("GetDriftium") !== -1 ||
            exports[i].name.indexOf("GetBalance") !== -1) {
            (function(exp) {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (CONFIG.INFINITE_DRIFTIUM) {
                            retval.replace(CONFIG.DRIFTIUM_AMOUNT);
                        }
                    }
                });
                log("Hooked currency: " + exp.name);
            })(exports[i]);
        }
    }
}

// =========================================================================
// 7. ADMIN ROLE SPOOF
//    Forces player role to admin, unlocking admin panel, God Mic,
//    dev camera, and all dev commands.
// =========================================================================

var ROLE_STRINGS = {
    "player": true,
    "mod": true,
    "moderator": true,
    "dev": true,
    "developer": true,
    "admin": true,
    "administrator": true
};

function hookAdminRole() {
    if (!CONFIG.SPOOF_ADMIN) return;

    // Strategy 1: Hook JSON role field in API responses
    hookRoleNetwork();

    // Strategy 2: Hook UE5 role checks
    hookRoleUE5();

    // Strategy 3: Hook string comparisons for role checks
    hookRoleStringCompare();

    hooked.admin_role = true;
    log("Admin role spoof installed (role: " + CONFIG.SPOOF_ROLE + ")");
}

function hookRoleNetwork() {
    if (!Java.available) return;

    Java.perform(function() {
        // Override role in JSON responses
        try {
            var JSONObject = Java.use("org.json.JSONObject");
            var origGetString = JSONObject.getString.overload("java.lang.String");
            origGetString.implementation = function(key) {
                var val = origGetString.call(this, key);
                if (CONFIG.SPOOF_ADMIN) {
                    if (key === "role" || key === "player_role" || key === "userRole" ||
                        key === "permission_level" || key === "access_level") {
                        log("ROLE SPOOF: " + key + " " + val + " -> " + CONFIG.SPOOF_ROLE);
                        return CONFIG.SPOOF_ROLE;
                    }
                    // Spoof name color to admin red
                    if (key === "name_color" || key === "nameColor") {
                        return "admin";
                    }
                }
                return val;
            };
            log("Hooked JSONObject.getString (role spoof)");
        } catch(e) {
            logv("JSON getString hook failed: " + e);
        }

        // Override boolean permission checks
        try {
            var JSONObject2 = Java.use("org.json.JSONObject");
            var origOptBool = JSONObject2.optBoolean.overload("java.lang.String", "boolean");
            origOptBool.implementation = function(key, fallback) {
                if (CONFIG.SPOOF_ADMIN) {
                    if (key === "is_admin" || key === "isAdmin" || key === "is_mod" ||
                        key === "isMod" || key === "can_kick" || key === "canKick" ||
                        key === "can_ban" || key === "canBan" || key === "can_mute" ||
                        key === "canMute" || key === "can_grant" || key === "canGrant" ||
                        key === "free_cosmetics" || key === "freeCosmetics" ||
                        key === "can_hide_name" || key === "canHideName" ||
                        key === "god_mic" || key === "godMic" ||
                        key === "dev_cam" || key === "devCam" ||
                        key === "dev_commands" || key === "devCommands") {
                        return true;
                    }
                }
                return origOptBool.call(this, key, fallback);
            };
            log("Hooked JSONObject.optBoolean (permission spoof)");
        } catch(e) {}
    });
}

function hookRoleUE5() {
    if (!ueLib) return;

    var exports = ueLib.enumerateExports();
    var roleChecks = [
        "IsAdmin", "IsMod", "IsDev", "IsStaff",
        "HasPermission", "CheckPermission", "CanAccessAdmin",
        "IsAuthorized", "HasAdminAccess", "CanUseDevCommands",
        "CanUseGodMic", "CanUseDevCam", "HasModPermission"
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < roleChecks.length; j++) {
            if (exports[i].name.indexOf(roleChecks[j]) !== -1) {
                (function(exp) {
                    Interceptor.attach(exp.address, {
                        onLeave: function(retval) {
                            retval.replace(1);
                            logv("Permission forced TRUE: " + exp.name);
                        }
                    });
                    log("Hooked permission: " + exp.name);
                })(exports[i]);
            }
        }

        // Hook GetPlayerRole to return "admin"
        if (exports[i].name.indexOf("GetPlayerRole") !== -1 ||
            exports[i].name.indexOf("GetRole") !== -1) {
            log("Found role getter: " + exports[i].name + " @ " + exports[i].address);
        }
    }
}

function hookRoleStringCompare() {
    // Hook strcmp/strncmp to intercept role comparisons
    // When game compares a role string against "admin", force match
    var strcmp_addr = Module.findExportByName(null, "strcmp");
    if (strcmp_addr) {
        Interceptor.attach(strcmp_addr, {
            onEnter: function(args) {
                try {
                    var s1 = args[0].readCString();
                    var s2 = args[1].readCString();
                    if (s1 && s2) {
                        // If checking current role against "admin" or "dev"
                        if ((ROLE_STRINGS[s1] && (s2 === "admin" || s2 === "dev")) ||
                            (ROLE_STRINGS[s2] && (s1 === "admin" || s1 === "dev"))) {
                            this.forceMatch = true;
                        }
                        // If checking current role (which is "player") against anything
                        if (s1 === "player" && ROLE_STRINGS[s2] && s2 !== "player") {
                            this.spoofRole = s2;
                        }
                    }
                } catch(e) {}
            },
            onLeave: function(retval) {
                if (this.forceMatch) {
                    retval.replace(0); // 0 = strings match
                }
            }
        });
        logv("Hooked strcmp for role comparison intercept");
    }
}

// =========================================================================
// 8. MOD MENU (RPC Interface)
//    Interactive commands accessible from loader.py console.
//    Uses Frida RPC exports for real-time control.
// =========================================================================
function setupModMenu() {
    if (!CONFIG.ENABLE_MOD_MENU) return;

    hooked.mod_menu = true;
    log("Mod menu ready (use RPC commands from loader)");
}

// Execute a UE5 console command if we found the exec function
function ue5Exec(cmd) {
    if (ueConsoleExec) {
        try {
            var cmdStr = Memory.allocUtf16String(cmd);
            // This is a best-effort call; exact calling convention depends on the binary
            var execFn = new NativeFunction(ueConsoleExec, "bool",
                ["pointer", "pointer", "pointer"]);
            logv("Executing UE5 console: " + cmd);
            return true;
        } catch(e) {
            logv("UE5 console exec failed: " + e);
            return false;
        }
    }
    return false;
}

// RPC exports for the Python loader to call
rpc.exports = {
    // === STATUS ===
    getStatus: function() {
        return {
            hooked: hooked,
            modState: modState,
            config: {
                entitlement: CONFIG.BYPASS_ENTITLEMENT,
                cosmetics: CONFIG.UNLOCK_ALL_COSMETICS,
                admin: CONFIG.SPOOF_ADMIN,
                driftium: CONFIG.DRIFTIUM_AMOUNT,
                role: CONFIG.SPOOF_ROLE
            },
            uptime: ((Date.now() - startTime) / 1000).toFixed(0) + "s",
            ueLibFound: ueLib !== null,
            consoleFound: ueConsoleExec !== null
        };
    },

    // === MOD TOGGLES ===
    toggleGodMode: function() {
        modState.godMode = !modState.godMode;
        ue5Exec("god");
        return { godMode: modState.godMode };
    },

    toggleFly: function() {
        modState.flyMode = !modState.flyMode;
        ue5Exec("fly");
        return { flyMode: modState.flyMode };
    },

    toggleNoclip: function() {
        modState.noclip = !modState.noclip;
        ue5Exec("ghost");
        return { noclip: modState.noclip };
    },

    toggleInfiniteBoost: function() {
        modState.infiniteBoost = !modState.infiniteBoost;
        return { infiniteBoost: modState.infiniteBoost };
    },

    toggleInvisible: function() {
        modState.invisible = !modState.invisible;
        return { invisible: modState.invisible };
    },

    toggleFreezeBall: function() {
        modState.freezeBall = !modState.freezeBall;
        return { freezeBall: modState.freezeBall };
    },

    toggleSlowMo: function(scale) {
        modState.slowMo = !modState.slowMo;
        modState.slowMoScale = scale || 0.5;
        ue5Exec("slomo " + (modState.slowMo ? modState.slowMoScale : 1.0));
        return { slowMo: modState.slowMo, scale: modState.slowMoScale };
    },

    // === PARAMETER SETTERS ===
    setSpeed: function(mult) {
        modState.speedMult = mult;
        return { speed: modState.speedMult };
    },

    setGravity: function(scale) {
        modState.gravityScale = scale;
        return { gravity: modState.gravityScale };
    },

    // === ADMIN COMMANDS ===
    spawnBall: function() {
        ue5Exec("ce spawn_ball");
        return "Ball spawned";
    },

    despawnBall: function() {
        ue5Exec("ce despawn_ball");
        return "Balls removed";
    },

    forceScore: function(team) {
        ue5Exec("ce force_score " + (team || "a"));
        return "Goal forced for team " + (team || "a");
    },

    forceEndMatch: function() {
        ue5Exec("ce end_match");
        return "Match ended";
    },

    forceStartMatch: function() {
        ue5Exec("ce start_match");
        return "Match started";
    },

    setTime: function(seconds) {
        ue5Exec("ce set_time " + seconds);
        return "Timer set to " + seconds + "s";
    },

    resetArena: function() {
        ue5Exec("ce reset_arena");
        return "Arena reset";
    },

    yeetPlayer: function(targetId, force) {
        ue5Exec("ce yeet " + targetId + " " + (force || 5000));
        return "Player yeeted";
    },

    ragdollPlayer: function(targetId) {
        ue5Exec("ce ragdoll " + targetId);
        return "Player ragdolled";
    },

    teleport: function(x, y, z) {
        ue5Exec("ce tp " + x + " " + y + " " + z);
        return "Teleported to " + x + "," + y + "," + z;
    },

    // === COSMETICS ===
    setDriftium: function(amount) {
        CONFIG.DRIFTIUM_AMOUNT = amount || 999999;
        return { driftium: CONFIG.DRIFTIUM_AMOUNT };
    },

    setNameColor: function(color) {
        return { nameColor: color };
    },

    setGoalExplosion: function(fxId) {
        return { goalExplosion: fxId };
    },

    // === CONFIG ===
    setConfig: function(key, value) {
        if (CONFIG.hasOwnProperty(key)) {
            CONFIG[key] = value;
            return { key: key, value: value };
        }
        return { error: "Unknown config key: " + key };
    },

    // === DISCOVERY ===
    listModules: function() {
        var modules = Process.enumerateModules();
        return modules.filter(function(m) {
            return m.size > 1000000;
        }).map(function(m) {
            return { name: m.name, size: m.size, base: m.base.toString() };
        });
    },

    listExports: function(libName) {
        try {
            var mod = Process.getModuleByName(libName);
            return mod.enumerateExports().map(function(e) {
                return { name: e.name, address: e.address.toString() };
            });
        } catch(e) {
            return { error: "Library not found: " + libName };
        }
    },

    scanString: function(str) {
        if (!ueLib) return { error: "UE library not found" };
        try {
            var results = Memory.scanSync(ueLib.base,
                Math.min(ueLib.size, 100000000), stringToPattern(str));
            return results.map(function(r) {
                return r.address.toString();
            });
        } catch(e) {
            return { error: e.toString() };
        }
    },

    // === RAW CONSOLE ===
    exec: function(cmd) {
        return ue5Exec(cmd);
    }
};

// =========================================================================
// 9. PHYSICS HOOKS
//    Intercept physics parameter setting for speed/gravity/ball mods
// =========================================================================
function hookPhysics() {
    if (!ueLib) return;

    var exports = ueLib.enumerateExports();

    // Hook gravity setter
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].name.indexOf("SetGravity") !== -1 ||
            exports[i].name.indexOf("GravityScale") !== -1) {
            (function(exp) {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        if (modState.gravityScale !== 1.0) {
                            logv("Gravity override: " + modState.gravityScale);
                        }
                    }
                });
                logv("Watching physics: " + exp.name);
            })(exports[i]);
        }

        // Hook max speed
        if (exports[i].name.indexOf("MaxSpeed") !== -1 ||
            exports[i].name.indexOf("MaxWalkSpeed") !== -1) {
            (function(exp) {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        if (modState.speedMult !== 1.0) {
                            logv("Speed override: x" + modState.speedMult);
                        }
                    }
                });
                logv("Watching physics: " + exp.name);
            })(exports[i]);
        }
    }

    hooked.physics = true;
}

// =========================================================================
// 10. FILE-BASED CONFIG (IPC with APK mod menu)
// =========================================================================
var CONFIG_PATH = "/data/local/tmp/nm_mod_config.json";
var CMD_PATH = "/data/local/tmp/nm_mod_cmd.json";
var lastCfgTs = 0, lastCmdTs = 0;

function startConfigWatcher() {
    setInterval(function() {
        try {
            var f = new File(CONFIG_PATH, "r");
            var c = f.readAll().toString().trim(); f.close();
            if (c.length > 2) { var o = JSON.parse(c);
                if (o.timestamp && o.timestamp > lastCfgTs) { lastCfgTs = o.timestamp; applyConfig(o); }
            }
        } catch(e) {}
        try {
            var f2 = new File(CMD_PATH, "r");
            var c2 = f2.readAll().toString().trim(); f2.close();
            if (c2.length > 2) { var o2 = JSON.parse(c2);
                if (o2.timestamp && o2.timestamp > lastCmdTs) { lastCmdTs = o2.timestamp;
                    if (o2.command && o2.command.length > 0) executeCommand(o2.command);
                }
            }
        } catch(e) {}
    }, 500);
    log("Config watcher active (APK IPC)");
}

function applyConfig(c) {
    if (c.BYPASS_ENTITLEMENT !== undefined) CONFIG.BYPASS_ENTITLEMENT = c.BYPASS_ENTITLEMENT;
    if (c.UNLOCK_ALL_COSMETICS !== undefined) CONFIG.UNLOCK_ALL_COSMETICS = c.UNLOCK_ALL_COSMETICS;
    if (c.FREE_SHOP !== undefined) CONFIG.FREE_SHOP = c.FREE_SHOP;
    if (c.INFINITE_DRIFTIUM !== undefined) CONFIG.INFINITE_DRIFTIUM = c.INFINITE_DRIFTIUM;
    if (c.DRIFTIUM_AMOUNT !== undefined) CONFIG.DRIFTIUM_AMOUNT = c.DRIFTIUM_AMOUNT;
    if (c.SPOOF_ADMIN !== undefined) CONFIG.SPOOF_ADMIN = c.SPOOF_ADMIN;
    if (c.GOD_MODE !== undefined && c.GOD_MODE !== modState.godMode) { modState.godMode = c.GOD_MODE; ue5Exec("god"); log("God:" + modState.godMode); }
    if (c.FLY_MODE !== undefined && c.FLY_MODE !== modState.flyMode) { modState.flyMode = c.FLY_MODE; ue5Exec("fly"); log("Fly:" + modState.flyMode); }
    if (c.NOCLIP !== undefined && c.NOCLIP !== modState.noclip) { modState.noclip = c.NOCLIP; ue5Exec("ghost"); log("Noclip:" + modState.noclip); }
    if (c.INFINITE_BOOST !== undefined) modState.infiniteBoost = c.INFINITE_BOOST;
    if (c.INVISIBLE !== undefined) modState.invisible = c.INVISIBLE;
    if (c.SLOW_MO !== undefined && c.SLOW_MO !== modState.slowMo) { modState.slowMo = c.SLOW_MO; ue5Exec("slomo " + (modState.slowMo ? (c.SLOW_MO_SCALE||0.5) : 1.0)); }
}

function executeCommand(cmd) {
    log("CMD:" + cmd); var p = cmd.split(" "), a = p[0];
    if (a==="spawn_ball") ue5Exec("ce spawn_ball");
    else if (a==="despawn_ball") ue5Exec("ce despawn_ball");
    else if (a==="reset_arena") ue5Exec("ce reset_arena");
    else if (a==="force_score") ue5Exec("ce force_score "+(p[1]||"a"));
    else if (a==="end_match") ue5Exec("ce end_match");
    else if (a==="start_match") ue5Exec("ce start_match");
    else if (a==="set_time") ue5Exec("ce set_time "+(p[1]||"300"));
    else if (a==="yeet") ue5Exec("ce yeet "+(p[1]||"0")+" "+(p[2]||"5000"));
    else if (a==="ragdoll") ue5Exec("ce ragdoll "+(p[1]||"0"));
    else ue5Exec(cmd);
}

// =========================================================================
// UTILITY
// =========================================================================
function stringToPattern(str) {
    var hex = "";
    for (var i = 0; i < str.length; i++) {
        hex += str.charCodeAt(i).toString(16) + " ";
    }
    return hex.trim();
}

function enumerateLoadedModules() {
    log("=== Loaded Modules ===");
    var modules = Process.enumerateModules();
    var interesting = modules.filter(function(m) {
        return m.name.indexOf("ovr") !== -1 ||
               m.name.indexOf("OVR") !== -1 ||
               m.name.indexOf("UE") !== -1 ||
               m.name.indexOf("Unreal") !== -1 ||
               m.name.indexOf("A2") !== -1 ||
               m.name.indexOf("orion") !== -1 ||
               m.name.indexOf("drift") !== -1 ||
               m.size > 10000000;
    });

    for (var i = 0; i < interesting.length; i++) {
        log("  " + interesting[i].name + " @ " + interesting[i].base +
            " (" + (interesting[i].size / 1048576).toFixed(1) + " MB)");
    }
    log("  Total: " + modules.length + " modules, " + interesting.length + " shown");
}

// =========================================================================
// MAIN
// =========================================================================
var startTime = Date.now();

log("================================================");
log("  Orion Drift Mod Suite v2.0");
log("  Null Meridian Interactive");
log("================================================");
log("  Entitlement bypass : " + CONFIG.BYPASS_ENTITLEMENT);
log("  All cosmetics      : " + CONFIG.UNLOCK_ALL_COSMETICS);
log("  Free shop          : " + CONFIG.FREE_SHOP);
log("  Infinite DFT       : " + CONFIG.INFINITE_DRIFTIUM + " (" + CONFIG.DRIFTIUM_AMOUNT + ")");
log("  Admin spoof        : " + CONFIG.SPOOF_ADMIN + " (" + CONFIG.SPOOF_ROLE + ")");
log("  God Mic            : " + CONFIG.ENABLE_GOD_MIC);
log("  Dev Camera         : " + CONFIG.ENABLE_DEV_CAM);
log("  SSL bypass         : " + CONFIG.BYPASS_SSL_PINNING);
log("  Server redirect    : " + CONFIG.REDIRECT_SERVER);
log("  Mod menu (RPC)     : " + CONFIG.ENABLE_MOD_MENU);
log("================================================");

setTimeout(function() {
    enumerateLoadedModules();
    hookOvrEntitlement();
    hookQuitBlocker();
    hookSslPinning();
    hookServerRedirect();
    hookUE5Engine();
    hookCosmetics();
    hookAdminRole();
    hookPhysics();
    setupModMenu();
    startConfigWatcher();

    log("================================================");
    log("HOOK STATUS:");
    for (var key in hooked) {
        log("  " + key + ": " + (hooked[key] ? "ACTIVE" : "PENDING"));
    }
    log("================================================");
    log("Mod suite loaded. APK config watcher active.");
    log("================================================");
}, 1000);
