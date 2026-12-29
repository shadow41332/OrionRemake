/*
 * Jollys Loader - Gilla Hook Script
 * Null Meridian Interactive
 *
 * IL2CPP hooks for Gilla (com.playgilla.gilla)
 * Config driven via /data/local/tmp/jl_gilla_config.json
 */

'use strict';

// =========================================================================
// FRIDA ANTI-DETECTION (must run FIRST)
// Gilla has anti-cheat ("FRIDA IS STILL RUNNING") that detects Frida
// by scanning /proc/self/maps, checking files, and port scanning.
// =========================================================================
(function hideFromAntiCheat() {
    var mapsFds = {};

    // Hook open/openat to track /proc/self/maps file descriptors
    var openPtr = Module.findExportByName("libc.so", "open");
    var openatPtr = Module.findExportByName("libc.so", "openat");

    if (openPtr) {
        Interceptor.attach(openPtr, {
            onEnter: function(args) {
                try { this.path = args[0].readCString(); } catch(e) { this.path = null; }
            },
            onLeave: function(retval) {
                if (this.path && this.path.indexOf("/proc/") !== -1 &&
                    this.path.indexOf("/maps") !== -1) {
                    var fd = retval.toInt32();
                    if (fd >= 0) mapsFds[fd] = true;
                }
            }
        });
    }
    if (openatPtr) {
        Interceptor.attach(openatPtr, {
            onEnter: function(args) {
                try { this.path = args[1].readCString(); } catch(e) { this.path = null; }
            },
            onLeave: function(retval) {
                if (this.path && this.path.indexOf("/proc/") !== -1 &&
                    this.path.indexOf("/maps") !== -1) {
                    var fd = retval.toInt32();
                    if (fd >= 0) mapsFds[fd] = true;
                }
            }
        });
    }

    // Filter frida strings from /proc/self/maps reads
    var readPtr = Module.findExportByName("libc.so", "read");
    if (readPtr) {
        Interceptor.attach(readPtr, {
            onEnter: function(args) {
                this.fd = args[0].toInt32();
                this.buf = args[1];
                this.isMaps = mapsFds[this.fd] || false;
            },
            onLeave: function(retval) {
                if (!this.isMaps) return;
                var len = retval.toInt32();
                if (len <= 0) return;
                try {
                    var content = this.buf.readCString(len);
                    if (content.indexOf("frida") !== -1 ||
                        content.indexOf("gadget") !== -1 ||
                        content.indexOf("gmain") !== -1 ||
                        content.indexOf("linjector") !== -1) {
                        var lines = content.split("\n");
                        var filtered = [];
                        for (var i = 0; i < lines.length; i++) {
                            var line = lines[i].toLowerCase();
                            if (line.indexOf("frida") === -1 &&
                                line.indexOf("gadget") === -1 &&
                                line.indexOf("gmain") === -1 &&
                                line.indexOf("linjector") === -1) {
                                filtered.push(lines[i]);
                            }
                        }
                        var clean = filtered.join("\n");
                        this.buf.writeUtf8String(clean);
                        retval.replace(ptr(clean.length));
                    }
                } catch(e) {}
            }
        });
    }

    // Hide frida files from access() checks
    var accessPtr = Module.findExportByName("libc.so", "access");
    if (accessPtr) {
        Interceptor.attach(accessPtr, {
            onEnter: function(args) {
                try {
                    var path = args[0].readCString();
                    if (path && (path.indexOf("frida") !== -1 ||
                        path.indexOf("re.frida") !== -1)) {
                        args[0] = Memory.allocUtf8String("/nonexistent_path_hide");
                    }
                } catch(e) {}
            }
        });
    }

    // Hide "frida" from strstr searches
    var strstrPtr = Module.findExportByName("libc.so", "strstr");
    if (strstrPtr) {
        Interceptor.attach(strstrPtr, {
            onEnter: function(args) {
                try { this.needle = args[1].readCString(); } catch(e) { this.needle = null; }
            },
            onLeave: function(retval) {
                if (this.needle && !retval.isNull()) {
                    var n = this.needle.toLowerCase();
                    if (n === "frida" || n === "gadget" || n === "gmain" ||
                        n === "linjector" || n.indexOf("frida") !== -1) {
                        retval.replace(ptr(0));
                    }
                }
            }
        });
    }

    // Block anti-cheat detection threads from guard module
    var pthreadCreate = Module.findExportByName("libc.so", "pthread_create");
    if (pthreadCreate) {
        Interceptor.attach(pthreadCreate, {
            onEnter: function(args) {
                try {
                    var funcAddr = args[2];
                    var mod = Process.findModuleByAddress(funcAddr);
                    if (mod && (mod.name.indexOf("guard") !== -1 ||
                        mod.name.indexOf("Guard") !== -1)) {
                        console.log("[JL] Blocked anti-cheat thread from: " + mod.name);
                        args[2] = new NativeCallback(function() { return null; }, "pointer", ["pointer"]);
                    }
                } catch(e) {}
            }
        });
    }

    // Java layer anti-detection
    if (Java.available) {
        Java.perform(function() {
            try {
                var File = Java.use("java.io.File");
                File.exists.implementation = function() {
                    var path = this.getAbsolutePath();
                    if (path.indexOf("frida") !== -1 || path.indexOf("re.frida") !== -1) {
                        return false;
                    }
                    return this.exists();
                };
            } catch(e) {}

            try {
                var Socket = Java.use("java.net.Socket");
                Socket.$init.overload("java.lang.String", "int").implementation = function(host, port) {
                    if (port === 27042 || port === 27043) {
                        console.log("[JL] Blocked frida port check: " + port);
                        throw Java.use("java.net.ConnectException").$new("Connection refused");
                    }
                    return this.$init(host, port);
                };
            } catch(e) {}
        });
    }

    console.log("[JL] Anti-Frida detection bypass installed");
})();

const CONFIG_PATH = "/data/local/tmp/jl_gilla_config.json";
const CMD_PATH = "/data/local/tmp/jl_gilla_config_cmd.json";

var config = {
    STAFF_ROLE_SPOOF: true,
    UNLOCK_ALL_COSMETICS: true,
    FREE_SHOP: true,
    UNKILLABLE: true,
    BECOME_MONSTER: false,
    ANTI_BAN: true,
    ROOT_HIDE: true,
    OWNER_MOD_ROOM: true,
    OWNER_ROLE: true,
    OWNER_BYPASS_ALL: true,
    OWNER_INFINITE_CURRENCY: true,
    command: "",
    timestamp: 0
};

var lastConfigTs = 0;
var lastCmdTs = 0;

function readConfig() {
    try {
        var f = new File(CONFIG_PATH, "r");
        var data = f.readAllText();
        f.close();
        var parsed = JSON.parse(data);
        if (parsed.timestamp && parsed.timestamp !== lastConfigTs) {
            lastConfigTs = parsed.timestamp;
            Object.keys(parsed).forEach(function(k) {
                if (config.hasOwnProperty(k)) config[k] = parsed[k];
            });
        }
    } catch (e) {}
}

function readCommands() {
    try {
        var f = new File(CMD_PATH, "r");
        var data = f.readAllText();
        f.close();
        var parsed = JSON.parse(data);
        if (parsed.timestamp && parsed.timestamp !== lastCmdTs) {
            lastCmdTs = parsed.timestamp;
            if (parsed.command && parsed.command.length > 0) {
                handleCommand(parsed.command);
            }
        }
    } catch (e) {}
}

function handleCommand(cmd) {
    console.log("[JL] Owner command: " + cmd);
    switch (cmd) {
        case "kick_all":
            console.log("[JL] Kick all triggered (needs server-side)");
            break;
        case "ban_player":
            console.log("[JL] Ban player triggered (needs server-side)");
            break;
        case "give_all_items":
            console.log("[JL] Give all items triggered");
            break;
    }
}

// Config poll timer
setInterval(function() {
    readConfig();
    readCommands();
}, 500);

// =================================================================
// IL2CPP EXPORT HOOKS
// =================================================================

var il2cpp = Process.getModuleByName("libil2cpp.so");
if (!il2cpp) {
    console.log("[JL] libil2cpp.so not found, waiting...");
} else {
    console.log("[JL] libil2cpp.so base: " + il2cpp.base);
    console.log("[JL] Scanning exports...");

    var hookCount = 0;

    il2cpp.enumerateExports().forEach(function(exp) {
        var name = exp.name;

        // =====================================================
        // STAFF / ROLE SPOOF
        // =====================================================
        if (name.match(/IsStaff|IsDev|IsAdmin|IsModerator|HasPermission|IsOwner|GetUserRole|GetPermissionLevel/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.STAFF_ROLE_SPOOF || config.OWNER_ROLE) {
                            if (name.match(/GetUserRole|GetPermissionLevel/i)) {
                                retval.replace(ptr(99));
                            } else {
                                retval.replace(ptr(1));
                            }
                        }
                    }
                });
                hookCount++;
                console.log("[JL] Hooked role: " + name);
            } catch (e) {}
        }

        // Mod room access
        if (name.match(/CanAccessModRoom|HasModAccess|IsModRoomUnlocked|CanEnterModRoom/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.OWNER_MOD_ROOM) retval.replace(ptr(1));
                    }
                });
                hookCount++;
                console.log("[JL] Hooked mod room: " + name);
            } catch (e) {}
        }

        // =====================================================
        // COSMETIC OWNERSHIP
        // =====================================================
        if (name.match(/IsOwned|IsUnlocked|IsPurchased|HasItem|IsItemOwned|HasCosmetic|IsCosmeticUnlocked/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.UNLOCK_ALL_COSMETICS) retval.replace(ptr(1));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // Staff exclusive items
        if (name.match(/IsExclusive|IsStaffCosmetic|IsDevOnly|IsRestricted|IsStaffOnly/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.UNLOCK_ALL_COSMETICS) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // =====================================================
        // CURRENCY / SHOP
        // =====================================================
        if (name.match(/GetPrice|GetCost|GetItemPrice/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.FREE_SHOP) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/GetBalance|GetCurrency|GetCoins|GetGold|GetMoney/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.OWNER_INFINITE_CURRENCY) retval.replace(ptr(999999));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/CanAfford|HasEnough/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.FREE_SHOP || config.OWNER_INFINITE_CURRENCY) retval.replace(ptr(1));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // =====================================================
        // UNKILLABLE / GOD MODE
        // =====================================================
        if (name.match(/TakeDamage|ApplyDamage|ReceiveDamage|DealDamage/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        if (config.UNKILLABLE) {
                            if (args.length > 1) {
                                try { args[1] = ptr(0); } catch(e) {}
                            }
                        }
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/get_Health|GetHealth|get_CurrentHealth/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.UNKILLABLE) retval.replace(ptr(999));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/get_IsDead|IsDead|IsKilled/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.UNKILLABLE) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // =====================================================
        // MONSTER MODE
        // =====================================================
        if (name.match(/CanBecomeMonster|IsMonsterAvailable|CanTransform/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.BECOME_MONSTER) retval.replace(ptr(1));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // =====================================================
        // ANTI-BAN
        // =====================================================
        if (name.match(/ReportPlayer|SendReport|SubmitReport|SendAnalytics|TrackEvent/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onEnter: function(args) {
                        if (config.ANTI_BAN) this.block = true;
                    },
                    onLeave: function(retval) {
                        if (this.block) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/IsBanned|IsBlocked|IsSuspended|CheatDetect|IsCheat/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.ANTI_BAN) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        // =====================================================
        // RESTRICTION BYPASS (Owner)
        // =====================================================
        if (name.match(/IsRestricted|IsLocked|IsTimeLocked|HasCooldown|IsCooldownActive|IsLevelLocked/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.OWNER_BYPASS_ALL) retval.replace(ptr(0));
                    }
                });
                hookCount++;
            } catch (e) {}
        }

        if (name.match(/GetLevel|GetPlayerLevel|get_Level/i)) {
            try {
                Interceptor.attach(exp.address, {
                    onLeave: function(retval) {
                        if (config.OWNER_BYPASS_ALL) retval.replace(ptr(100));
                    }
                });
                hookCount++;
            } catch (e) {}
        }
    });

    console.log("[JL] Hooked " + hookCount + " IL2CPP exports");

    // =====================================================
    // JAVA LAYER HOOKS (JSON responses, permissions)
    // =====================================================
    try {
        Java.perform(function() {
            // JSONObject hooks for server response manipulation
            var JSONObject = Java.use("org.json.JSONObject");

            JSONObject.getString.overload("java.lang.String").implementation = function(key) {
                var val = this.getString(key);
                if (config.STAFF_ROLE_SPOOF || config.OWNER_ROLE) {
                    var lk = key.toLowerCase();
                    if (lk === "role" || lk === "user_role" || lk === "permission_level") {
                        return "owner";
                    }
                    if (lk === "display_role" || lk === "badge") {
                        return "Owner";
                    }
                    if (lk === "username" || lk === "display_name") {
                        return val;
                    }
                }
                return val;
            };

            JSONObject.getBoolean.overload("java.lang.String").implementation = function(key) {
                var val = this.getBoolean(key);
                var lk = key.toLowerCase();
                if (config.STAFF_ROLE_SPOOF && (lk === "is_staff" || lk === "is_dev" || lk === "is_admin" || lk === "is_mod" || lk === "is_owner")) {
                    return true;
                }
                if (config.UNLOCK_ALL_COSMETICS && (lk === "is_owned" || lk === "is_unlocked" || lk === "is_purchased" || lk === "has_item")) {
                    return true;
                }
                if (config.OWNER_MOD_ROOM && (lk === "can_access_mod_room" || lk === "mod_room_access" || lk === "has_mod_access")) {
                    return true;
                }
                if (config.ANTI_BAN && (lk === "is_banned" || lk === "is_suspended")) {
                    return false;
                }
                return val;
            };

            JSONObject.getInt.overload("java.lang.String").implementation = function(key) {
                var val = this.getInt(key);
                var lk = key.toLowerCase();
                if (config.FREE_SHOP && (lk === "price" || lk === "cost")) {
                    return 0;
                }
                if (config.OWNER_INFINITE_CURRENCY && (lk === "balance" || lk === "coins" || lk === "currency" || lk === "gold")) {
                    return 999999;
                }
                if ((config.STAFF_ROLE_SPOOF || config.OWNER_ROLE) && (lk === "permission_level" || lk === "role_level")) {
                    return 99;
                }
                return val;
            };

            console.log("[JL] Java JSON hooks installed");
        });
    } catch (e) {
        console.log("[JL] Java hooks skipped: " + e.message);
    }
}

console.log("[JL] Jollys Loader - Gilla hooks loaded");
console.log("[JL] Config poll active (500ms)");
