/*
 * Gilla - Staff Cosmetics Unlock + NM Mods
 * Null Meridian Interactive
 *
 * Drop into /data/adb/gilla/scripts/ alongside TruffleLoader.
 * The watch.sh watcher bundles it automatically on next inject.
 *
 * Target: com.playgilla.gilla (Unity/IL2CPP)
 * Hooks IL2CPP methods to unlock all staff/dev cosmetics,
 * spoof roles, and add extra mod features.
 */
'use strict';

var TAG = '[NM-GILLA]';
var il2cppBase = null;
var il2cppMod = null;
var gameAssemblyBase = null;
var gameAssemblyMod = null;

function log(msg) { console.log(TAG + ' ' + msg); }
function logv(msg) { console.log(TAG + ' [v] ' + msg); }

// =========================================================================
// IL2CPP HELPERS
// =========================================================================

function findIl2cpp() {
    var mods = Process.enumerateModules();
    for (var i = 0; i < mods.length; i++) {
        if (mods[i].name === 'libil2cpp.so') {
            il2cppBase = mods[i].base;
            il2cppMod = mods[i];
            log('Found libil2cpp.so @ ' + il2cppBase + ' (' +
                (mods[i].size / 1048576).toFixed(1) + ' MB)');
        }
        if (mods[i].name.indexOf('GameAssembly') !== -1 ||
            mods[i].name.indexOf('libunity') !== -1) {
            gameAssemblyBase = mods[i].base;
            gameAssemblyMod = mods[i];
            log('Found ' + mods[i].name + ' @ ' + gameAssemblyBase);
        }
    }
    return il2cppBase !== null;
}

function il2cppExport(name) {
    if (!il2cppMod) return null;
    var exp = il2cppMod.findExportByName(name);
    return exp;
}

// =========================================================================
// 1. STAFF/DEV ROLE SPOOF
//    Hook role-checking methods to return staff/admin privileges
// =========================================================================

function hookStaffRole() {
    log('Setting up staff role hooks...');

    if (!il2cppMod) return;
    var exports = il2cppMod.enumerateExports();
    var roleHits = 0;

    var staffPatterns = [
        'IsStaff', 'IsDev', 'IsAdmin', 'IsModerator',
        'HasStaffAccess', 'HasDevAccess', 'HasAdminAccess',
        'IsCreator', 'IsDeveloper', 'HasPermission',
        'get_IsStaff', 'get_IsDev', 'get_IsAdmin',
        'get_IsCreator', 'get_IsDeveloper', 'get_IsModerator',
        'CanAccessStaffPanel', 'CanAccessDevPanel',
        'CheckStaffStatus', 'CheckDevStatus',
        'HasRole', 'GetRole', 'get_Role',
        'IsAuthorized', 'HasPrivilege'
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < staffPatterns.length; j++) {
            if (exports[i].name.indexOf(staffPatterns[j]) !== -1) {
                (function(exp) {
                    try {
                        Interceptor.attach(exp.address, {
                            onLeave: function(retval) {
                                retval.replace(1);
                            }
                        });
                        roleHits++;
                        logv('Staff hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i]);
            }
        }
    }
    log('Staff role hooks installed: ' + roleHits + ' methods');
}

// =========================================================================
// 2. COSMETIC OWNERSHIP HOOKS
//    Force all cosmetics (including staff-exclusive) to show as owned
// =========================================================================

function hookCosmeticOwnership() {
    log('Setting up cosmetic ownership hooks...');

    if (!il2cppMod) return;
    var exports = il2cppMod.enumerateExports();
    var cosmeticHits = 0;

    var ownershipPatterns = [
        'IsOwned', 'IsUnlocked', 'IsPurchased', 'HasItem',
        'get_IsOwned', 'get_IsUnlocked', 'get_IsPurchased',
        'HasCosmetic', 'OwnsCosmetic', 'HasSkin', 'OwnsSkin',
        'IsItemOwned', 'IsItemUnlocked', 'HasUnlocked',
        'CanEquip', 'CanUse', 'IsAvailable', 'IsAccessible',
        'get_Owned', 'get_Unlocked', 'get_Purchased',
        'CheckOwnership', 'VerifyOwnership',
        'HasBadge', 'HasTitle', 'HasEmote', 'HasTrail',
        'HasEffect', 'HasAccessory', 'HasOutfit',
        'IsStaffCosmetic', 'IsDevCosmetic',
        'IsExclusive', 'IsLimited', 'IsRare',
        'get_IsStaffExclusive', 'get_IsDevOnly'
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < ownershipPatterns.length; j++) {
            if (exports[i].name.indexOf(ownershipPatterns[j]) !== -1) {
                (function(exp, pattern) {
                    try {
                        Interceptor.attach(exp.address, {
                            onLeave: function(retval) {
                                // For "IsStaffCosmetic"/"IsExclusive" type checks,
                                // we want them to return false (not exclusive)
                                // so the item shows in normal shop.
                                // For "IsOwned" etc., force true.
                                if (pattern.indexOf('Exclusive') !== -1 ||
                                    pattern.indexOf('IsStaff') !== -1 ||
                                    pattern.indexOf('IsDev') !== -1 ||
                                    pattern.indexOf('IsLimited') !== -1) {
                                    retval.replace(0);
                                } else {
                                    retval.replace(1);
                                }
                            }
                        });
                        cosmeticHits++;
                        logv('Cosmetic hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i], ownershipPatterns[j]);
            }
        }
    }

    // Hook price/cost getters to return 0
    var pricePatterns = ['GetPrice', 'get_Price', 'GetCost', 'get_Cost',
                         'get_CurrencyCost', 'GetCurrencyPrice'];
    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < pricePatterns.length; j++) {
            if (exports[i].name.indexOf(pricePatterns[j]) !== -1) {
                (function(exp) {
                    try {
                        Interceptor.attach(exp.address, {
                            onLeave: function(retval) {
                                retval.replace(0);
                            }
                        });
                        cosmeticHits++;
                        logv('Price hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i]);
            }
        }
    }

    log('Cosmetic hooks installed: ' + cosmeticHits + ' methods');
}

// =========================================================================
// 3. JAVA-LAYER HOOKS (SharedPreferences + JSON response manipulation)
//    Works alongside IL2CPP hooks for double coverage
// =========================================================================

function hookJavaLayer() {
    if (typeof Java === 'undefined' || !Java.available) return;

    Java.perform(function() {
        log('Installing Java-layer hooks...');

        // Hook SharedPreferences for cached cosmetic data
        try {
            var SP = Java.use('android.content.SharedPreferences');
        } catch(e) {}

        // Hook JSONObject for API response manipulation
        try {
            var JSONObject = Java.use('org.json.JSONObject');

            // getString - intercept role/ownership fields
            JSONObject.getString.implementation = function(key) {
                var val = this.getString(key);
                var k = String(key).toLowerCase();

                // Role spoofing
                if (k === 'role' || k === 'user_role' || k === 'player_role' ||
                    k === 'account_role' || k === 'access_level') {
                    logv('JSON role override: ' + key + ' = staff');
                    return 'staff';
                }

                // Staff tier
                if (k === 'tier' || k === 'account_tier' || k === 'membership') {
                    return 'staff';
                }

                return val;
            };

            // getBoolean - intercept ownership/staff flags
            JSONObject.getBoolean.implementation = function(key) {
                var val = this.getBoolean(key);
                var k = String(key).toLowerCase();

                if (k.indexOf('owned') !== -1 || k.indexOf('unlocked') !== -1 ||
                    k.indexOf('purchased') !== -1 || k.indexOf('staff') !== -1 ||
                    k.indexOf('dev') !== -1 || k.indexOf('admin') !== -1 ||
                    k.indexOf('creator') !== -1 || k.indexOf('vip') !== -1 ||
                    k.indexOf('premium') !== -1) {
                    return true;
                }

                // Anti-ban flags
                if (k.indexOf('banned') !== -1 || k.indexOf('suspended') !== -1 ||
                    k.indexOf('restricted') !== -1) {
                    return false;
                }

                return val;
            };

            // optBoolean - same but with default
            var optBoolOverloads = JSONObject.optBoolean.overloads;
            for (var i = 0; i < optBoolOverloads.length; i++) {
                (function(over) {
                    over.implementation = function() {
                        var key = arguments[0];
                        var k = String(key).toLowerCase();
                        if (k.indexOf('owned') !== -1 || k.indexOf('unlocked') !== -1 ||
                            k.indexOf('staff') !== -1 || k.indexOf('dev') !== -1 ||
                            k.indexOf('admin') !== -1 || k.indexOf('premium') !== -1 ||
                            k.indexOf('vip') !== -1) {
                            return true;
                        }
                        return over.apply(this, arguments);
                    };
                })(optBoolOverloads[i]);
            }

            // getInt - override currency/balance
            JSONObject.getInt.implementation = function(key) {
                var val = this.getInt(key);
                var k = String(key).toLowerCase();

                if (k.indexOf('balance') !== -1 || k.indexOf('coins') !== -1 ||
                    k.indexOf('currency') !== -1 || k.indexOf('gems') !== -1 ||
                    k.indexOf('tokens') !== -1 || k.indexOf('credits') !== -1) {
                    return 999999;
                }

                if (k.indexOf('price') !== -1 || k.indexOf('cost') !== -1) {
                    return 0;
                }

                if (k.indexOf('level') !== -1 || k.indexOf('xp') !== -1) {
                    return val > 0 ? val : 100;
                }

                return val;
            };

            log('Java JSON hooks installed');
        } catch(e) {
            log('JSON hooks failed: ' + e);
        }

        // Hook network responses for cosmetic/inventory endpoints
        try {
            var URL = Java.use('java.net.URL');
            var HttpURLConnection = Java.use('java.net.HttpURLConnection');
        } catch(e) {}
    });
}

// =========================================================================
// 4. IL2CPP METHOD SCANNER
//    Scan for specific method signatures related to cosmetics/roles
// =========================================================================

function scanIl2cppMethods() {
    if (!il2cppMod) return;

    log('Scanning IL2CPP for cosmetic/role methods...');
    var exports = il2cppMod.enumerateExports();
    var found = {
        cosmetic: [],
        role: [],
        currency: [],
        inventory: [],
        shop: [],
        monster: [],
        gameplay: []
    };

    for (var i = 0; i < exports.length; i++) {
        var n = exports[i].name;

        // Cosmetic-related
        if (n.match(/[Cc]osmetic|[Ss]kin|[Oo]utfit|[Aa]ccessor|[Hh]at|[Gg]love/)) {
            found.cosmetic.push(n);
        }
        // Role-related
        if (n.match(/[Rr]ole|[Ss]taff|[Aa]dmin|[Dd]ev|[Mm]od(?:erator)?|[Cc]reator/)) {
            found.role.push(n);
        }
        // Currency
        if (n.match(/[Cc]urrency|[Cc]oin|[Gg]em|[Tt]oken|[Cc]redit|[Bb]alance|[Ww]allet/)) {
            found.currency.push(n);
        }
        // Inventory
        if (n.match(/[Ii]nventory|[Oo]wn|[Uu]nlock|[Pp]urchas|[Hh]as[A-Z]/)) {
            found.inventory.push(n);
        }
        // Shop
        if (n.match(/[Ss]hop|[Ss]tore|[Pp]rice|[Cc]ost|[Bb]uy/)) {
            found.shop.push(n);
        }
        // Monster mode (SS = Scary Strangers)
        if (n.match(/[Mm]onster|[Cc]reature|[Ss]cary|[Ss]tranger|[Ss]pawn[A-Z]|[Bb]ecome/)) {
            found.monster.push(n);
        }
        // Gameplay
        if (n.match(/[Hh]ealth|[Dd]amage|[Kk]ill|[Dd]eath|[Rr]espawn|[Ii]nvincib/)) {
            found.gameplay.push(n);
        }
    }

    for (var cat in found) {
        if (found[cat].length > 0) {
            log('Found ' + found[cat].length + ' ' + cat + ' methods:');
            for (var j = 0; j < Math.min(found[cat].length, 10); j++) {
                logv('  ' + found[cat][j]);
            }
            if (found[cat].length > 10) {
                logv('  ... and ' + (found[cat].length - 10) + ' more');
            }
        }
    }

    return found;
}

// =========================================================================
// 5. GAMEPLAY MODS (unkillable, become monster, etc.)
// =========================================================================

function hookGameplay() {
    if (!il2cppMod) return;

    log('Setting up gameplay hooks...');
    var exports = il2cppMod.enumerateExports();
    var hits = 0;

    // Unkillable - hook death/damage functions
    var deathPatterns = [
        'TakeDamage', 'ApplyDamage', 'OnDeath', 'Die', 'Kill',
        'ReceiveDamage', 'ProcessDamage', 'DealDamage',
        'get_IsDead', 'get_Health', 'SetHealth',
        'OnKilled', 'OnPlayerDeath', 'PlayerDeath'
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < deathPatterns.length; j++) {
            if (exports[i].name.indexOf(deathPatterns[j]) !== -1) {
                var pattern = deathPatterns[j];
                (function(exp, pat) {
                    try {
                        if (pat === 'get_IsDead') {
                            Interceptor.attach(exp.address, {
                                onLeave: function(retval) { retval.replace(0); }
                            });
                        } else if (pat === 'get_Health' || pat === 'SetHealth') {
                            Interceptor.attach(exp.address, {
                                onLeave: function(retval) { retval.replace(999); }
                            });
                        } else if (pat.indexOf('Damage') !== -1) {
                            Interceptor.attach(exp.address, {
                                onEnter: function(args) {
                                    // Set damage to 0
                                    if (args.length > 1) {
                                        try { args[1] = ptr(0); } catch(e) {}
                                    }
                                }
                            });
                        }
                        hits++;
                        logv('Gameplay hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i], pattern);
            }
        }
    }

    // Monster mode - hook monster spawning/becoming
    var monsterPatterns = [
        'BecomeMonster', 'SpawnAsMonster', 'SetMonster',
        'CanBecomeMonster', 'get_IsMonster', 'SetRole',
        'AssignRole', 'ForceRole', 'SelectMonster'
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < monsterPatterns.length; j++) {
            if (exports[i].name.indexOf(monsterPatterns[j]) !== -1) {
                (function(exp, pat) {
                    try {
                        if (pat === 'CanBecomeMonster') {
                            Interceptor.attach(exp.address, {
                                onLeave: function(retval) { retval.replace(1); }
                            });
                        }
                        hits++;
                        logv('Monster hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i], monsterPatterns[j]);
            }
        }
    }

    log('Gameplay hooks installed: ' + hits + ' methods');
}

// =========================================================================
// 6. ANTI-BAN / SAFETY
// =========================================================================

function hookAntiBan() {
    if (!il2cppMod) return;

    var exports = il2cppMod.enumerateExports();
    var banPatterns = [
        'ReportPlayer', 'SendReport', 'BanCheck', 'IsBanned',
        'get_IsBanned', 'CheckBan', 'ValidateIntegrity',
        'AntiCheat', 'DetectCheat', 'CheatDetect',
        'SendAnalytics', 'TrackEvent', 'LogEvent'
    ];

    for (var i = 0; i < exports.length; i++) {
        for (var j = 0; j < banPatterns.length; j++) {
            if (exports[i].name.indexOf(banPatterns[j]) !== -1) {
                (function(exp, pat) {
                    try {
                        if (pat === 'IsBanned' || pat === 'get_IsBanned') {
                            Interceptor.attach(exp.address, {
                                onLeave: function(retval) { retval.replace(0); }
                            });
                        } else if (pat.indexOf('Report') !== -1 ||
                                   pat.indexOf('Analytics') !== -1 ||
                                   pat.indexOf('Track') !== -1 ||
                                   pat.indexOf('LogEvent') !== -1) {
                            Interceptor.attach(exp.address, {
                                onEnter: function() { return; }
                            });
                        } else if (pat.indexOf('Cheat') !== -1) {
                            Interceptor.attach(exp.address, {
                                onLeave: function(retval) { retval.replace(0); }
                            });
                        }
                        logv('Anti-ban hook: ' + exp.name);
                    } catch(e) {}
                })(exports[i], banPatterns[j]);
            }
        }
    }
}

// =========================================================================
// INIT
// =========================================================================

log('================================================');
log('  Gilla Staff Cosmetics + NM Mods');
log('  Null Meridian Interactive');
log('================================================');

setTimeout(function() {
    if (!findIl2cpp()) {
        log('Waiting for IL2CPP...');
        var waitTimer = setInterval(function() {
            if (findIl2cpp()) {
                clearInterval(waitTimer);
                runHooks();
            }
        }, 1000);
        setTimeout(function() { clearInterval(waitTimer); }, 30000);
    } else {
        runHooks();
    }
}, 2000);

function runHooks() {
    var methods = scanIl2cppMethods();
    hookStaffRole();
    hookCosmeticOwnership();
    hookJavaLayer();
    hookGameplay();
    hookAntiBan();

    log('================================================');
    log('NM mods loaded. Staff cosmetics unlocked.');
    log('================================================');
}
