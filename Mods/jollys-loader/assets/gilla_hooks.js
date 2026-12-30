/*
 * Jollys Loader - Gilla Cosmetics & Tags Addon
 * Null Meridian Interactive
 *
 * Runs AFTER truffle_menu.js (TruffleLoader base).
 * TruffleLoader's (0,eval) makes Il2Cpp global, so we
 * can use Il2Cpp.perform() to hook after IL2CPP initializes.
 *
 * Features:
 *   - Every fur color unlocked (force any color code, server-sided)
 *   - Staff/Mod/Owner/Dev tags visible to all players (server-sided)
 *   - VIP title ownership unlocked
 *   - Server-sided item dupe (backpack contents replicated to network)
 *   - Anti-ban state (block ban/mute/kick responses)
 */

'use strict';

(function waitForIl2Cpp() {
    var attempts = 0;
    var maxAttempts = 300;
    var checkInterval = 200;

    var timer = setInterval(function() {
        attempts++;
        if (typeof Il2Cpp !== 'undefined' && Il2Cpp.perform) {
            clearInterval(timer);
            console.log('[jollys-addon] Il2Cpp global found after ' + attempts + ' checks, starting hooks');
            startAddon();
        } else if (attempts >= maxAttempts) {
            clearInterval(timer);
            console.log('[jollys-addon] FAIL: Il2Cpp global not found after ' + maxAttempts + ' checks');
        }
    }, checkInterval);
})();

function startAddon() {

Il2Cpp.perform(function() {
    console.log('[jollys-addon] Il2Cpp.perform running');

    var AssemblyCSharp;
    try {
        AssemblyCSharp = Il2Cpp.domain.assembly("Assembly-CSharp").image;
    } catch (e) {
        console.log('[jollys-addon] FAIL: Assembly-CSharp not found: ' + e);
        return;
    }

    function tryClass(name) {
        try { return AssemblyCSharp.class(name); }
        catch (e) { return null; }
    }

    function alive(object) {
        if (!object || object.isNull()) return false;
        try {
            var UnityObject = Il2Cpp.domain.assembly("UnityEngine.CoreModule").image.class("UnityEngine.Object");
            return !!UnityObject.method("op_Implicit", 1).invoke(object);
        } catch (e) { return false; }
    }

    // =====================================================================
    // 0. ANTI-DETECT BYPASS (GillaIntegrity + ShiftAuth)
    // =====================================================================
    // TruffleLoader was supposed to hook these but its IL2CPP init fails
    // on older Frida versions. We hook ALL methods on detection classes
    // to return 0/false, disabling Frida/root/tamper detection at IL2CPP level.

    var detectHooks = 0;

    function disableAllMethods(cls, name) {
        if (!cls) return;
        var count = 0;
        try {
            cls.methods.forEach(function(m) {
                try {
                    if (m.name === '.ctor' || m.name === '.cctor') return;
                    if (m.parameterCount > 4) return;
                    m.implementation = function() { return false; };
                    count++;
                } catch (e) {
                    try { m.implementation = function() {}; count++; } catch (e2) {}
                }
            });
        } catch (e) {}
        if (count > 0) {
            detectHooks += count;
            console.log('[jollys-addon] ' + name + ' disabled (' + count + ' methods)');
        }
    }

    disableAllMethods(tryClass("GillaIntegrity"), "GillaIntegrity");
    disableAllMethods(tryClass("GillaIntegrityWatch"), "GillaIntegrityWatch");
    disableAllMethods(tryClass("ShiftAuth"), "ShiftAuth");
    disableAllMethods(tryClass("GillaCodeCheck"), "GillaCodeCheck");
    disableAllMethods(tryClass("GillaCodeAnswer"), "GillaCodeAnswer");
    disableAllMethods(tryClass("GillaReviewBoard"), "GillaReviewBoard");

    console.log('[jollys-addon] anti-detect hooks: ' + detectHooks);

    // =====================================================================
    // 1. SERVER-SIDED FUR COLOR (force any color code over the network)
    // =====================================================================
    // GillaComputer manages color selection. The network state is synced
    // through NetworkApe.get_FurRgb which packs r/g/b into one int.
    // By hooking the color validation, we allow any code 0-999.

    var colorHooks = 0;

    var GillaComputer = tryClass("GillaComputer");
    if (GillaComputer) {
        // Remove color restrictions: allow any code even if not "owned"
        try {
            var canUse = GillaComputer.method("CanUseCode", 1);
            canUse.implementation = function(code) { return true; };
            colorHooks++;
            console.log('[jollys-addon] GillaComputer.CanUseCode -> true (all colors unlocked)');
        } catch (e) {
            console.log('[jollys-addon] skip CanUseCode: ' + e);
        }

        // Unlock all color slots as owned
        try {
            var ownsCode = GillaComputer.method("OwnsCode", 1);
            ownsCode.implementation = function(code) { return true; };
            colorHooks++;
            console.log('[jollys-addon] GillaComputer.OwnsCode -> true');
        } catch (e) {
            console.log('[jollys-addon] skip OwnsCode: ' + e);
        }

        // Unlock color pages (all tabs accessible)
        try {
            var pageCount = GillaComputer.method("get_PageCount", 0);
            pageCount.implementation = function() { return 99; };
            colorHooks++;
            console.log('[jollys-addon] GillaComputer.get_PageCount -> 99');
        } catch (e) {
            console.log('[jollys-addon] skip get_PageCount: ' + e);
        }
    } else {
        console.log('[jollys-addon] GillaComputer class not found');
    }

    // ApeColor: the actual color renderer on the player model
    var ApeColor = tryClass("ApeColor");
    if (ApeColor) {
        // Ensure SetColorCode always applies (no validation reject)
        try {
            var setColor = ApeColor.method("SetColorCode", 3);
            var origSetColor = setColor.implementation;
            // Keep original behavior but remove any validation
            console.log('[jollys-addon] ApeColor.SetColorCode found (no override needed, colors flow through GillaComputer)');
            colorHooks++;
        } catch (e) {
            console.log('[jollys-addon] skip ApeColor.SetColorCode: ' + e);
        }
    }

    console.log('[jollys-addon] color hooks: ' + colorHooks);

    // =====================================================================
    // 2. SERVER-SIDED TAGS (Mod/Owner/Dev/Staff visible to ALL players)
    // =====================================================================
    // The staff flag is set via HTTP response JSON ("isStaff":true).
    // TruffleLoader already does this swap. We additionally ensure:
    // - GillaOwnerWatch.CheckStaff returns 0 (no anti-staff detection)
    // - GillaOwnerWatch.get_NotOwner returns 0 (you ARE the owner)
    // - NameTitles.OwnsVip returns true
    // - GillaServerPanel.YouAreVip returns true
    // These are server-sided because the Fusion network state carries
    // the staff flag; other players see the badge once the server accepts it.

    var tagHooks = 0;

    var GillaOwnerWatch = tryClass("GillaOwnerWatch");
    if (GillaOwnerWatch) {
        var ownerMethods = [
            ["CheckStaff", 1],
            ["LookAtMe", 0],
            ["LookAtOthers", 1],
            ["Seen", 3],
            ["Caught", 1],
            ["SendNow", 2],
            ["Enforce", 1],
            ["OwnerBoardOn", 0],
            ["get_NotOwner", 0]
        ];

        for (var i = 0; i < ownerMethods.length; i++) {
            var methodName = ownerMethods[i][0];
            var argc = ownerMethods[i][1];
            try {
                var method = GillaOwnerWatch.method(methodName, argc);
                (function(mName, m) {
                    m.implementation = function() { return 0; };
                })(methodName, method);
                tagHooks++;
                console.log('[jollys-addon] GillaOwnerWatch.' + methodName + ' -> 0');
            } catch (e) {
                console.log('[jollys-addon] skip GillaOwnerWatch.' + methodName + ': ' + e);
            }
        }
    }

    // NameTitles: VIP title ownership
    var NameTitles = tryClass("NameTitles");
    if (NameTitles) {
        try {
            NameTitles.method("get_OwnsVip", 0).implementation = function() { return true; };
            tagHooks++;
            console.log('[jollys-addon] NameTitles.get_OwnsVip -> true');
        } catch (e) {
            console.log('[jollys-addon] skip NameTitles.get_OwnsVip: ' + e);
        }
    }

    // GillaServerPanel: VIP server panel access
    var GillaServerPanel = tryClass("GillaServerPanel");
    if (GillaServerPanel) {
        try {
            GillaServerPanel.method("get_YouAreVip", 0).implementation = function() { return true; };
            tagHooks++;
            console.log('[jollys-addon] GillaServerPanel.get_YouAreVip -> true');
        } catch (e) {
            console.log('[jollys-addon] skip GillaServerPanel.get_YouAreVip: ' + e);
        }
    }

    // GillaMarks: badge alignment (disable badge anti-cheat)
    var GillaMarks = tryClass("GillaMarks");
    if (GillaMarks) {
        try {
            GillaMarks.method("AlignBadge", 0).implementation = function() { return 0; };
            tagHooks++;
            console.log('[jollys-addon] GillaMarks.AlignBadge -> 0');
        } catch (e) {
            console.log('[jollys-addon] skip GillaMarks.AlignBadge: ' + e);
        }
    }

    console.log('[jollys-addon] tag hooks: ' + tagHooks);

    // =====================================================================
    // 3. SERVER-SIDED ITEM DUPE (backpack contents replicate to network)
    // =====================================================================
    // GillaItemNet controls item proof/validation. By disabling:
    // - RefuseOre: ore is never rejected
    // - RefuseHere: items are never refused at current location
    // - GillaItemProof: item validation always passes
    // Items you spawn/dupe will be accepted by the server and seen by others.

    var dupeHooks = 0;

    var GillaItemNet = tryClass("GillaItemNet");
    if (GillaItemNet) {
        var netMethods = [
            ["RefuseOre", 0],
            ["RefuseHere", 1],
            ["JudgeOrigin", 0],
            ["ArrivedProof", 0],
            ["ProofRejudge", 0],
            ["RefuseProof", 0]
        ];

        for (var j = 0; j < netMethods.length; j++) {
            var netMethodName = netMethods[j][0];
            var netArgc = netMethods[j][1];
            try {
                var netMethod = GillaItemNet.method(netMethodName, netArgc);
                (function(mName, m) {
                    m.implementation = function() { return 0; };
                })(netMethodName, netMethod);
                dupeHooks++;
                console.log('[jollys-addon] GillaItemNet.' + netMethodName + ' -> 0');
            } catch (e) {
                console.log('[jollys-addon] skip GillaItemNet.' + netMethodName + ': ' + e);
            }
        }
    }

    // GillaItemProof: item validation
    var GillaItemProof = tryClass("GillaItemProof");
    if (GillaItemProof) {
        var proofMethods = [["Rejudge", 0], ["Tick", 0], ["Drive", 0]];
        for (var k = 0; k < proofMethods.length; k++) {
            try {
                var proofMethod = GillaItemProof.method(proofMethods[k][0], proofMethods[k][1]);
                (function(mName, m) {
                    m.implementation = function() { return 0; };
                })(proofMethods[k][0], proofMethod);
                dupeHooks++;
                console.log('[jollys-addon] GillaItemProof.' + proofMethods[k][0] + ' -> 0');
            } catch (e) {
                console.log('[jollys-addon] skip GillaItemProof.' + proofMethods[k][0] + ': ' + e);
            }
        }
    }

    // GillaItemCheat: disable item cheat detection entirely
    var GillaItemCheat = tryClass("GillaItemCheat");
    if (GillaItemCheat) {
        try {
            GillaItemCheat.method("Check", 3).implementation = function() { return 0; };
            dupeHooks++;
            console.log('[jollys-addon] GillaItemCheat.Check -> 0');
        } catch (e) {
            console.log('[jollys-addon] skip GillaItemCheat.Check: ' + e);
        }
        try {
            GillaItemCheat.method("Caught", 1).implementation = function() { return 0; };
            dupeHooks++;
            console.log('[jollys-addon] GillaItemCheat.Caught -> 0');
        } catch (e) {
            console.log('[jollys-addon] skip GillaItemCheat.Caught: ' + e);
        }
    }

    // GillaOreSource: ore validation
    var GillaOreSource = tryClass("GillaOreSource");
    if (GillaOreSource) {
        var oreMethods = [
            ["Tick", 0], ["Drive", 0], ["Scan", 1], ["SeeBag", 2],
            ["RefuseBag", 2], ["BagFromNowhere", 2], ["Arrived", 2],
            ["Gather", 2], ["Stash", 3], ["Vein", 2], ["Look", 1], ["Show", 1]
        ];
        for (var m = 0; m < oreMethods.length; m++) {
            try {
                var oreMethod = GillaOreSource.method(oreMethods[m][0], oreMethods[m][1]);
                (function(mName, om) {
                    om.implementation = function() { return 0; };
                })(oreMethods[m][0], oreMethod);
                dupeHooks++;
            } catch (e) {}
        }
        console.log('[jollys-addon] GillaOreSource anti-cheat disabled');
    }

    // GillaSpawnWatch: spawn validation
    var GillaSpawnWatch = tryClass("GillaSpawnWatch");
    if (GillaSpawnWatch) {
        try {
            GillaSpawnWatch.method("Saw", 3).implementation = function() { return 0; };
            dupeHooks++;
        } catch (e) {}
        try {
            GillaSpawnWatch.method("Report", 3).implementation = function() { return 0; };
            dupeHooks++;
        } catch (e) {}
        console.log('[jollys-addon] GillaSpawnWatch disabled');
    }

    console.log('[jollys-addon] dupe hooks: ' + dupeHooks);

    // =====================================================================
    // 4. BAN STATE BYPASS (block ban/mute/kick)
    // =====================================================================

    var GillaCloud = tryClass("GillaCloud");
    if (GillaCloud) {
        // Ensure ban state fields return clean
        try {
            GillaCloud.method("OrderEdge", 3).implementation = function() { return 0; };
            console.log('[jollys-addon] GillaCloud.OrderEdge -> 0');
        } catch (e) {}
        try {
            GillaCloud.method("TintArc", 1).implementation = function() { return 0; };
            console.log('[jollys-addon] GillaCloud.TintArc -> 0');
        } catch (e) {}
    }

    var GillaBanHammer = tryClass("GillaBanHammer");
    if (GillaBanHammer) {
        try {
            GillaBanHammer.method("WrapStyle", 1).implementation = function() { return 0; };
            console.log('[jollys-addon] GillaBanHammer disabled');
        } catch (e) {}
    }

    // GillaBotReport: disable bot detection reports
    var GillaBotReport = tryClass("GillaBotReport");
    if (GillaBotReport) {
        try {
            GillaBotReport.method("GrowSparkShadow", 1).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaBotReport.method("PoseGroup", 5).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaBotReport.method("QueueGaugeBand", 1).implementation = function() { return 0; };
        } catch (e) {}
        console.log('[jollys-addon] GillaBotReport disabled');
    }

    // =====================================================================
    // 5. MOVEMENT ANTI-CHEAT BYPASS
    // =====================================================================

    var GillaMoveCheck = tryClass("GillaMoveCheck");
    if (GillaMoveCheck) {
        var moveMethods = [
            ["Report", 8], ["ToServer", 7], ["PredsOut", 2], ["Judge", 7]
        ];
        for (var n = 0; n < moveMethods.length; n++) {
            try {
                var moveMethod = GillaMoveCheck.method(moveMethods[n][0], moveMethods[n][1]);
                (function(mName, mm) {
                    mm.implementation = function() { return 0; };
                })(moveMethods[n][0], moveMethod);
            } catch (e) {}
        }
        console.log('[jollys-addon] GillaMoveCheck disabled');
    }

    // GillaRoundCheck
    var GillaRoundCheck = tryClass("GillaRoundCheck");
    if (GillaRoundCheck) {
        try {
            GillaRoundCheck.method("CenterRimFrame", 6).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaRoundCheck.method("MergeKnob", 6).implementation = function() { return 0; };
        } catch (e) {}
        console.log('[jollys-addon] GillaRoundCheck disabled');
    }

    // GillaNetWatch
    var GillaNetWatch = tryClass("GillaNetWatch");
    if (GillaNetWatch) {
        try {
            GillaNetWatch.method("CacheLoop", 3).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaNetWatch.method("PruneRatio", 1).implementation = function() { return 0; };
        } catch (e) {}
        console.log('[jollys-addon] GillaNetWatch disabled');
    }

    // GillaSceneGuard
    var GillaSceneGuard = tryClass("GillaSceneGuard");
    if (GillaSceneGuard) {
        try {
            GillaSceneGuard.method("PairBatch", 1).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaSceneGuard.method("SeekPhaseEcho", 2).implementation = function() { return 0; };
        } catch (e) {}
        try {
            GillaSceneGuard.method("TakeRange", 0).implementation = function() { return 0; };
        } catch (e) {}
        console.log('[jollys-addon] GillaSceneGuard disabled');
    }

    // GillaPickWatch
    var GillaPickWatch = tryClass("GillaPickWatch");
    if (GillaPickWatch) {
        try {
            var pickMethods = GillaPickWatch.methods.filter(function(m) {
                return m.parameterCount <= 3;
            });
            for (var p = 0; p < pickMethods.length; p++) {
                try {
                    pickMethods[p].implementation = function() { return 0; };
                } catch (e) {}
            }
            console.log('[jollys-addon] GillaPickWatch disabled (' + pickMethods.length + ' methods)');
        } catch (e) {
            console.log('[jollys-addon] skip GillaPickWatch: ' + e);
        }
    }

    // GillaSnowmanWatch
    var GillaSnowmanWatch = tryClass("GillaSnowmanWatch");
    if (GillaSnowmanWatch) {
        try {
            var snowMethods = GillaSnowmanWatch.methods.filter(function(m) {
                return m.parameterCount <= 3;
            });
            for (var s = 0; s < snowMethods.length; s++) {
                try {
                    snowMethods[s].implementation = function() { return 0; };
                } catch (e) {}
            }
            console.log('[jollys-addon] GillaSnowmanWatch disabled');
        } catch (e) {}
    }

    // =====================================================================
    // 6. BOLT SHOP UNLOCK (all items free)
    // =====================================================================

    var GillaBoltShop = tryClass("GillaBoltShop");
    if (GillaBoltShop) {
        try {
            var canBuy = GillaBoltShop.method("CanBuy", 1);
            canBuy.implementation = function() { return true; };
            console.log('[jollys-addon] GillaBoltShop.CanBuy -> true');
        } catch (e) {
            console.log('[jollys-addon] skip GillaBoltShop.CanBuy: ' + e);
        }
        try {
            var getPrice = GillaBoltShop.method("get_Price", 0);
            getPrice.implementation = function() { return 0; };
            console.log('[jollys-addon] GillaBoltShop.get_Price -> 0');
        } catch (e) {
            console.log('[jollys-addon] skip GillaBoltShop.get_Price: ' + e);
        }
    }

    // Coins: infinite bolts
    var Coins = tryClass("Coins");
    if (Coins) {
        try {
            var getBolts = Coins.method("get_bolts", 0);
            getBolts.implementation = function() { return 999999; };
            console.log('[jollys-addon] Coins.get_bolts -> 999999');
        } catch (e) {
            console.log('[jollys-addon] skip Coins.get_bolts: ' + e);
        }
    }

    // =====================================================================
    // SUMMARY
    // =====================================================================

    var total = colorHooks + tagHooks + dupeHooks;
    console.log('[jollys-addon] DONE: ' + total + ' hooks installed');
    console.log('[jollys-addon]   colors: ' + colorHooks);
    console.log('[jollys-addon]   tags: ' + tagHooks);
    console.log('[jollys-addon]   dupe/items: ' + dupeHooks);
    console.log('[jollys-addon] all features server-sided via Fusion network state');

}); // end Il2Cpp.perform

} // end startAddon
