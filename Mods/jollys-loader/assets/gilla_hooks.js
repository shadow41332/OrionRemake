/*
 * Jollys Loader - Server-Sided Tags Addon
 * Null Meridian Interactive
 *
 * Runs AFTER truffle_menu.js (TruffleLoader base).
 * TruffleLoader handles detection bypass, mod menu, etc.
 * This addon ONLY adds server-sided tags (Mod/Owner/Dev/Staff).
 */

'use strict';

(function waitForIl2Cpp() {
    var attempts = 0;
    var maxAttempts = 300;

    var timer = setInterval(function() {
        attempts++;
        if (typeof Il2Cpp !== 'undefined' && Il2Cpp.perform) {
            clearInterval(timer);
            console.log('[tags] Il2Cpp found, hooking tags');
            startTags();
        } else if (attempts >= maxAttempts) {
            clearInterval(timer);
            console.log('[tags] Il2Cpp not found');
        }
    }, 200);
})();

function startTags() {

Il2Cpp.perform(function() {

    var img;
    try {
        img = Il2Cpp.domain.assembly("Assembly-CSharp").image;
    } catch (e) {
        console.log('[tags] Assembly-CSharp not found');
        return;
    }

    function cls(name) {
        try { return img.class(name); } catch (e) { return null; }
    }

    var hooks = 0;

    // GillaOwnerWatch: force owner/staff status
    var ow = cls("GillaOwnerWatch");
    if (ow) {
        var methods = [
            ["CheckStaff", 1], ["get_NotOwner", 0], ["OwnerBoardOn", 0],
            ["LookAtMe", 0], ["LookAtOthers", 1], ["Seen", 3],
            ["Caught", 1], ["SendNow", 2], ["Enforce", 1]
        ];
        for (var i = 0; i < methods.length; i++) {
            try {
                ow.method(methods[i][0], methods[i][1]).implementation = function() { return 0; };
                hooks++;
            } catch (e) {}
        }
    }

    // NameTitles: VIP title
    var nt = cls("NameTitles");
    if (nt) {
        try { nt.method("get_OwnsVip", 0).implementation = function() { return true; }; hooks++; } catch (e) {}
    }

    // GillaServerPanel: VIP panel
    var sp = cls("GillaServerPanel");
    if (sp) {
        try { sp.method("get_YouAreVip", 0).implementation = function() { return true; }; hooks++; } catch (e) {}
    }

    console.log('[tags] DONE: ' + hooks + ' tag hooks (server-sided)');

}); // end Il2Cpp.perform

} // end startTags
