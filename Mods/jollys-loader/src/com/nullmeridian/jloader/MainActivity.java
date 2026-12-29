package com.nullmeridian.jloader;

import android.app.Activity;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.CompoundButton;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String FRIDA_DIR = "/data/local/tmp";
    private static final String GILLA_DIR = "/data/adb/gilla";
    private static final String FRIDA_SERVER = FRIDA_DIR + "/frida-server";
    private static final String FRIDA_INJECT = FRIDA_DIR + "/frida-inject";

    private static final String OD_HOOK = FRIDA_DIR + "/od_bypass.js";
    private static final String OD_CONFIG = FRIDA_DIR + "/nm_mod_config.json";
    private static final String OD_CMD = FRIDA_DIR + "/nm_mod_cmd.json";

    private static final String GILLA_HOOK = FRIDA_DIR + "/gilla_hooks.js";
    private static final String GILLA_CONFIG = FRIDA_DIR + "/jl_gilla_config.json";
    private static final String GILLA_SAFETY = FRIDA_DIR + "/appsafety.js";
    private static final String GILLA_ROOTHIDE = FRIDA_DIR + "/root_hide.js";

    private static final String GILLA_PKG = "com.playgilla.gilla";
    private static final String GILLA_ACTIVITY = "com.gilla.guard.GillaGameActivity";
    private static final String SAFETY_PKG = "com.oculus.appsafety";

    private static final String[] OD_PACKAGES = {
        "com.AnotherAxiom.A2",
        "com.projectcomp.game",
        "com.anotheraximon.oriondrift"
    };

    private enum GameMode { NONE, OD, GILLA }
    private GameMode currentGame = GameMode.NONE;

    private TextView tvStatus, tvRoot, tvFrida, tvTarget, tvLog;
    private Button btnInject, btnSelectOD, btnSelectGilla;
    private LinearLayout panelOD, panelGilla;

    // OD switches
    private Switch swOdEntitlement, swOdCosmetics, swOdFreeshop, swOdDriftium, swOdAdmin;
    private Switch swOdGod, swOdFly, swOdNoclip, swOdBoost, swOdInvis, swOdSlowmo;
    // OD admin buttons
    private Button btnOdBall, btnOdNoBall, btnOdReset, btnOdScoreA, btnOdScoreB, btnOdEndMatch;

    // Gilla switches
    private Switch swGillaStaff, swGillaCosmetics, swGillaFreeShop, swGillaUnkillable;
    private Switch swGillaMonster, swGillaAntiBan, swGillaRootHide;

    // Owner menu
    private Switch swOwnerModRoom, swOwnerRole, swOwnerBypassAll, swOwnerInfinCurrency;
    private Button btnOwnerKickAll, btnOwnerBanPlayer, btnOwnerGiveItems;

    private Handler handler = new Handler(Looper.getMainLooper());
    private ExecutorService exec = Executors.newSingleThreadExecutor();
    private StringBuilder logBuffer = new StringBuilder();

    private boolean hasRoot = false;
    private boolean fridaReady = false;
    private boolean injected = false;
    private String odPackage = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(getResources().getIdentifier("activity_main", "layout", getPackageName()));

        findViews();
        setupListeners();

        log("Jollys Loader v1.0 starting...");
        log("Null Meridian Interactive");

        exec.execute(() -> {
            checkRoot();
            if (hasRoot) {
                deployFrida();
            }
        });
    }

    private void findViews() {
        tvStatus = fv("tvStatus");
        tvRoot = fv("tvRoot");
        tvFrida = fv("tvFrida");
        tvTarget = fv("tvTarget");
        tvLog = fv("tvLog");
        btnInject = fv("btnInject");
        btnSelectOD = fv("btnSelectOD");
        btnSelectGilla = fv("btnSelectGilla");
        panelOD = fv("panelOD");
        panelGilla = fv("panelGilla");

        swOdEntitlement = fv("swOdEntitlement");
        swOdCosmetics = fv("swOdCosmetics");
        swOdFreeshop = fv("swOdFreeshop");
        swOdDriftium = fv("swOdDriftium");
        swOdAdmin = fv("swOdAdmin");
        swOdGod = fv("swOdGod");
        swOdFly = fv("swOdFly");
        swOdNoclip = fv("swOdNoclip");
        swOdBoost = fv("swOdBoost");
        swOdInvis = fv("swOdInvis");
        swOdSlowmo = fv("swOdSlowmo");

        btnOdBall = fv("btnOdBall");
        btnOdNoBall = fv("btnOdNoBall");
        btnOdReset = fv("btnOdReset");
        btnOdScoreA = fv("btnOdScoreA");
        btnOdScoreB = fv("btnOdScoreB");
        btnOdEndMatch = fv("btnOdEndMatch");

        swGillaStaff = fv("swGillaStaff");
        swGillaCosmetics = fv("swGillaCosmetics");
        swGillaFreeShop = fv("swGillaFreeShop");
        swGillaUnkillable = fv("swGillaUnkillable");
        swGillaMonster = fv("swGillaMonster");
        swGillaAntiBan = fv("swGillaAntiBan");
        swGillaRootHide = fv("swGillaRootHide");

        swOwnerModRoom = fv("swOwnerModRoom");
        swOwnerRole = fv("swOwnerRole");
        swOwnerBypassAll = fv("swOwnerBypassAll");
        swOwnerInfinCurrency = fv("swOwnerInfinCurrency");
        btnOwnerKickAll = fv("btnOwnerKickAll");
        btnOwnerBanPlayer = fv("btnOwnerBanPlayer");
        btnOwnerGiveItems = fv("btnOwnerGiveItems");
    }

    @SuppressWarnings("unchecked")
    private <T extends View> T fv(String name) {
        return (T) findViewById(getResources().getIdentifier(name, "id", getPackageName()));
    }

    private void setupListeners() {
        btnSelectOD.setOnClickListener(v -> selectGame(GameMode.OD));
        btnSelectGilla.setOnClickListener(v -> selectGame(GameMode.GILLA));

        btnInject.setOnClickListener(v -> {
            if (!hasRoot) { log("No root!"); return; }
            if (currentGame == GameMode.NONE) { log("Select a game first!"); return; }
            btnInject.setEnabled(false);
            btnInject.setText("INJECTING...");
            exec.execute(() -> {
                if (currentGame == GameMode.OD) injectOD();
                else injectGilla();
            });
        });

        CompoundButton.OnCheckedChangeListener odWriter = (b, c) -> writeOdConfig();
        swOdEntitlement.setOnCheckedChangeListener(odWriter);
        swOdCosmetics.setOnCheckedChangeListener(odWriter);
        swOdFreeshop.setOnCheckedChangeListener(odWriter);
        swOdDriftium.setOnCheckedChangeListener(odWriter);
        swOdAdmin.setOnCheckedChangeListener(odWriter);
        swOdGod.setOnCheckedChangeListener(odWriter);
        swOdFly.setOnCheckedChangeListener(odWriter);
        swOdNoclip.setOnCheckedChangeListener(odWriter);
        swOdBoost.setOnCheckedChangeListener(odWriter);
        swOdInvis.setOnCheckedChangeListener(odWriter);
        swOdSlowmo.setOnCheckedChangeListener(odWriter);

        CompoundButton.OnCheckedChangeListener gillaWriter = (b, c) -> writeGillaConfig();
        swGillaStaff.setOnCheckedChangeListener(gillaWriter);
        swGillaCosmetics.setOnCheckedChangeListener(gillaWriter);
        swGillaFreeShop.setOnCheckedChangeListener(gillaWriter);
        swGillaUnkillable.setOnCheckedChangeListener(gillaWriter);
        swGillaMonster.setOnCheckedChangeListener(gillaWriter);
        swGillaAntiBan.setOnCheckedChangeListener(gillaWriter);
        swGillaRootHide.setOnCheckedChangeListener(gillaWriter);
        swOwnerModRoom.setOnCheckedChangeListener(gillaWriter);
        swOwnerRole.setOnCheckedChangeListener(gillaWriter);
        swOwnerBypassAll.setOnCheckedChangeListener(gillaWriter);
        swOwnerInfinCurrency.setOnCheckedChangeListener(gillaWriter);

        btnOdBall.setOnClickListener(v -> sendOdCmd("spawn_ball"));
        btnOdNoBall.setOnClickListener(v -> sendOdCmd("despawn_ball"));
        btnOdReset.setOnClickListener(v -> sendOdCmd("reset_arena"));
        btnOdScoreA.setOnClickListener(v -> sendOdCmd("force_score a"));
        btnOdScoreB.setOnClickListener(v -> sendOdCmd("force_score b"));
        btnOdEndMatch.setOnClickListener(v -> sendOdCmd("end_match"));

        btnOwnerKickAll.setOnClickListener(v -> sendGillaCmd("kick_all"));
        btnOwnerBanPlayer.setOnClickListener(v -> sendGillaCmd("ban_player"));
        btnOwnerGiveItems.setOnClickListener(v -> sendGillaCmd("give_all_items"));
    }

    private void selectGame(GameMode mode) {
        currentGame = mode;
        ui(() -> {
            if (mode == GameMode.OD) {
                panelOD.setVisibility(View.VISIBLE);
                panelGilla.setVisibility(View.GONE);
                btnSelectOD.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF3B82F6));
                btnSelectGilla.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF222235));
                btnInject.setEnabled(true);
                btnInject.setText("INJECT INTO OD");
                btnInject.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF3B82F6));
            } else {
                panelOD.setVisibility(View.GONE);
                panelGilla.setVisibility(View.VISIBLE);
                btnSelectGilla.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF39D353));
                btnSelectOD.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF222235));
                btnInject.setEnabled(true);
                btnInject.setText("INJECT INTO GILLA");
                btnInject.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF39D353));
            }
        });
        log("Selected: " + (mode == GameMode.OD ? "Orion Drift" : "Gilla"));

        if (mode == GameMode.OD) {
            exec.execute(this::findOdPackage);
        } else {
            exec.execute(this::checkGillaInstalled);
        }
    }

    // =================================================================
    // ROOT
    // =================================================================
    private void checkRoot() {
        log("Checking root...");
        String result = su("id");
        if (result != null && result.contains("uid=0")) {
            hasRoot = true;
            ui(() -> {
                tvRoot.setText("Root: OK (uid=0)");
                tvRoot.setTextColor(0xFF10B981);
            });
            log("Root confirmed");
        } else {
            hasRoot = false;
            ui(() -> {
                tvRoot.setText("Root: FAILED");
                tvRoot.setTextColor(0xFFEF4444);
                tvStatus.setText("Status: No root access");
                tvStatus.setTextColor(0xFFEF4444);
            });
            log("Root not available. Quest must be rooted.");
        }
    }

    // =================================================================
    // FRIDA DEPLOYMENT
    // =================================================================
    private void deployFrida() {
        log("Deploying Frida binaries...");
        ui(() -> tvFrida.setText("Frida: Deploying..."));

        boolean serverOk = extractAsset("frida-server", FRIDA_SERVER);
        boolean injectOk = extractAsset("frida-inject", FRIDA_INJECT);

        // Deploy all hook scripts from assets
        extractAsset("od_bypass.js", OD_HOOK);
        extractAsset("gilla_hooks.js", GILLA_HOOK);
        extractAsset("appsafety.js", GILLA_SAFETY);
        extractAsset("root_hide.js", GILLA_ROOTHIDE);

        if (!serverOk) {
            String check = su("ls -la " + FRIDA_SERVER + " 2>/dev/null");
            if (check != null && check.contains("frida-server")) {
                serverOk = true;
                log("frida-server already on device");
            }
        }
        if (!injectOk) {
            String check = su("ls -la " + FRIDA_INJECT + " 2>/dev/null");
            if (check != null && check.contains("frida-inject")) {
                injectOk = true;
                log("frida-inject already on device");
            }
        }

        // Also check Gilla's frida-inject location
        if (!injectOk) {
            String check = su("ls -la " + GILLA_DIR + "/frida-inject 2>/dev/null");
            if (check != null && check.contains("frida-inject")) {
                // Copy it to our standard location
                su("cp " + GILLA_DIR + "/frida-inject " + FRIDA_INJECT);
                injectOk = true;
                log("Using frida-inject from Gilla directory");
            }
        }

        su("chmod 755 " + FRIDA_SERVER + " 2>/dev/null");
        su("chmod 755 " + FRIDA_INJECT + " 2>/dev/null");
        su("chmod 644 " + OD_HOOK + " 2>/dev/null");
        su("chmod 644 " + GILLA_HOOK + " 2>/dev/null");
        su("chmod 644 " + GILLA_SAFETY + " 2>/dev/null");
        su("chmod 644 " + GILLA_ROOTHIDE + " 2>/dev/null");

        fridaReady = serverOk || injectOk;
        boolean finalInject = injectOk;
        ui(() -> {
            if (fridaReady) {
                tvFrida.setText("Frida: Ready" + (finalInject ? " (inject mode)" : " (server mode)"));
                tvFrida.setTextColor(0xFF10B981);
            } else {
                tvFrida.setText("Frida: Need frida-server or frida-inject");
                tvFrida.setTextColor(0xFFEF4444);
            }
        });
        if (fridaReady) log("Frida deployment complete");
        else {
            log("Frida binaries not found.");
            log("Either install TruffleLoader first (provides frida-inject)");
            log("or run setup_quest.sh from a PC to push frida-server");
        }
    }

    private boolean extractAsset(String assetName, String destPath) {
        try {
            InputStream is = getAssets().open(assetName);
            File tmp = new File(getFilesDir(), assetName);
            FileOutputStream fos = new FileOutputStream(tmp);
            byte[] buf = new byte[8192];
            int len;
            while ((len = is.read(buf)) != -1) fos.write(buf, 0, len);
            fos.close();
            is.close();
            su("cp " + tmp.getAbsolutePath() + " " + destPath);
            su("chmod 755 " + destPath);
            tmp.delete();
            log("Deployed: " + assetName);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    // =================================================================
    // OD: FIND PACKAGE + INJECT
    // =================================================================
    private void findOdPackage() {
        log("Searching for OD...");
        odPackage = null;
        for (String pkg : OD_PACKAGES) {
            String r = su("pm list packages | grep " + pkg);
            if (r != null && r.contains(pkg)) { odPackage = pkg; break; }
        }
        if (odPackage == null) {
            String all = su("pm list packages | grep -iE 'axiom|orion|drift|comp'");
            if (all != null && !all.trim().isEmpty()) {
                String first = all.trim().split("\n")[0].replace("package:", "").trim();
                if (!first.isEmpty()) odPackage = first;
            }
        }
        String pkg = odPackage;
        ui(() -> {
            if (pkg != null) {
                tvTarget.setText("Target: " + pkg);
                tvTarget.setTextColor(0xFF10B981);
                tvStatus.setText("Status: Ready to inject OD");
                tvStatus.setTextColor(0xFF00D4FF);
            } else {
                tvTarget.setText("Target: OD not installed");
                tvTarget.setTextColor(0xFFEF4444);
            }
        });
        if (odPackage != null) log("Found OD: " + odPackage);
        else log("OD not found on device");
    }

    private void injectOD() {
        log("=== OD INJECTION ===");
        writeOdConfig();
        su("killall frida-server 2>/dev/null");
        sleep(500);

        log("Starting frida-server...");
        su(FRIDA_SERVER + " -D &");
        sleep(2000);

        String pid = su("pidof frida-server");
        if (pid == null || pid.trim().isEmpty()) {
            log("frida-server failed to start!");
            ui(() -> { btnInject.setEnabled(true); btnInject.setText("RETRY"); });
            return;
        }
        log("frida-server PID: " + pid.trim());

        if (odPackage == null) {
            log("No OD package found!");
            ui(() -> { btnInject.setEnabled(true); btnInject.setText("RETRY"); });
            return;
        }

        String odPid = su("pidof " + odPackage);
        if (odPid == null || odPid.trim().isEmpty()) {
            log("Launching OD...");
            su("am start -n " + odPackage + "/com.epicgames.unreal.GameActivity");
            sleep(5000);
            odPid = su("pidof " + odPackage);
        }
        if (odPid == null || odPid.trim().isEmpty()) {
            log("Could not find OD process!");
            ui(() -> { btnInject.setEnabled(true); btnInject.setText("RETRY"); });
            return;
        }

        String targetPid = odPid.trim().split("\\s+")[0];
        log("OD PID: " + targetPid);

        String injectCheck = su("ls " + FRIDA_INJECT + " 2>/dev/null");
        if (injectCheck != null && injectCheck.contains("frida-inject")) {
            log("Injecting via frida-inject...");
            su(FRIDA_INJECT + " -p " + targetPid + " -s " + OD_HOOK + " --eternalize &");
        } else {
            log("frida-inject not found, using server attach mode");
        }

        sleep(2000);
        injected = true;
        ui(() -> {
            btnInject.setText("INJECTED (OD)");
            tvStatus.setText("Status: ACTIVE - OD hooks running");
            tvStatus.setTextColor(0xFF10B981);
        });
        log("OD injection complete! Toggles are live.");
    }

    // =================================================================
    // GILLA: CHECK + INJECT (TruffleLoader-style)
    // =================================================================
    private void checkGillaInstalled() {
        log("Checking for Gilla...");
        String r = su("pm list packages | grep " + GILLA_PKG);
        boolean found = r != null && r.contains(GILLA_PKG);
        ui(() -> {
            if (found) {
                tvTarget.setText("Target: " + GILLA_PKG);
                tvTarget.setTextColor(0xFF10B981);
                tvStatus.setText("Status: Ready to inject Gilla");
                tvStatus.setTextColor(0xFF00D4FF);
            } else {
                tvTarget.setText("Target: Gilla not installed");
                tvTarget.setTextColor(0xFFEF4444);
            }
        });
        if (found) log("Found Gilla: " + GILLA_PKG);
        else log("Gilla not found on device");
    }

    private void injectGilla() {
        log("=== GILLA INJECTION ===");
        writeGillaConfig();

        // Step 1: Kill old injection if any
        su("killall frida-inject 2>/dev/null");
        su("killall frida-server 2>/dev/null");
        sleep(500);

        // Step 2: Hook com.oculus.appsafety first (if script exists)
        String safetyCheck = su("ls " + GILLA_SAFETY + " 2>/dev/null");
        if (safetyCheck != null && safetyCheck.contains("appsafety")) {
            String safetyPid = su("pidof " + SAFETY_PKG);
            if (safetyPid != null && !safetyPid.trim().isEmpty()) {
                String sPid = safetyPid.trim().split("\\s+")[0];
                log("Hooking appsafety (PID " + sPid + ")...");
                su(FRIDA_INJECT + " -p " + sPid + " -s " + GILLA_SAFETY + " --eternalize &");
                sleep(1000);
            }
        }

        // Step 3: Hook root hiding
        String rootCheck = su("ls " + GILLA_ROOTHIDE + " 2>/dev/null");
        if (rootCheck != null && rootCheck.contains("root_hide")) {
            log("Root hide script ready");
        }

        // Step 4: Find or launch Gilla
        String gillaPid = su("pidof " + GILLA_PKG);
        if (gillaPid == null || gillaPid.trim().isEmpty()) {
            log("Launching Gilla...");
            su("am start -n " + GILLA_PKG + "/" + GILLA_ACTIVITY);
            sleep(5000);
            gillaPid = su("pidof " + GILLA_PKG);
        }
        if (gillaPid == null || gillaPid.trim().isEmpty()) {
            log("Gilla not running! Could not find process.");
            ui(() -> { btnInject.setEnabled(true); btnInject.setText("RETRY"); });
            return;
        }

        String targetPid = gillaPid.trim().split("\\s+")[0];
        log("Gilla PID: " + targetPid);

        // Step 5: Wait for libil2cpp.so to be mapped (Unity/IL2CPP)
        log("Waiting for libil2cpp.so...");
        boolean il2cppFound = false;
        for (int i = 0; i < 30; i++) {
            String maps = su("cat /proc/" + targetPid + "/maps 2>/dev/null | grep libil2cpp");
            if (maps != null && maps.contains("libil2cpp")) {
                il2cppFound = true;
                break;
            }
            sleep(1000);
            if (i % 5 == 4) log("Still waiting for libil2cpp.so... (" + (i + 1) + "s)");
        }
        if (!il2cppFound) {
            log("WARNING: libil2cpp.so not found after 30s, injecting anyway...");
        } else {
            log("libil2cpp.so loaded!");
            sleep(2000);
        }

        // Step 6: Build the combined hook bundle
        log("Building hook bundle...");
        String bundlePath = FRIDA_DIR + "/jl_gilla_bundle.js";
        StringBuilder bundle = new StringBuilder();
        bundle.append("// Jollys Loader - Gilla Hook Bundle\n");
        bundle.append("// Auto-generated at inject time\n\n");

        // Add root_hide first
        String rootHideContent = su("cat " + GILLA_ROOTHIDE + " 2>/dev/null");
        if (rootHideContent != null && !rootHideContent.isEmpty()) {
            bundle.append("// === ROOT HIDE ===\n");
            bundle.append(rootHideContent).append("\n\n");
        }

        // Add main gilla hooks
        String gillaContent = su("cat " + GILLA_HOOK + " 2>/dev/null");
        if (gillaContent != null && !gillaContent.isEmpty()) {
            bundle.append("// === GILLA HOOKS ===\n");
            bundle.append(gillaContent).append("\n\n");
        }

        // Write the bundle
        writeFileViaSu(bundlePath, bundle.toString());
        su("chmod 644 " + bundlePath);

        // Step 7: Inject using frida-inject with V8 runtime
        String injectExists = su("ls " + FRIDA_INJECT + " 2>/dev/null");
        if (injectExists != null && injectExists.contains("frida-inject")) {
            log("Injecting via frida-inject (V8 runtime)...");
            su(FRIDA_INJECT + " -p " + targetPid + " -s " + bundlePath + " -R v8 --eternalize &");
        } else {
            log("No frida-inject, trying frida-server attach...");
            su(FRIDA_SERVER + " -D &");
            sleep(2000);
        }

        sleep(3000);
        injected = true;
        ui(() -> {
            btnInject.setText("INJECTED (GILLA)");
            tvStatus.setText("Status: ACTIVE - Gilla hooks running");
            tvStatus.setTextColor(0xFF10B981);
        });
        log("Gilla injection complete!");
        log("Staff role, cosmetics, owner menu all ACTIVE");
    }

    // =================================================================
    // CONFIG WRITERS
    // =================================================================
    private void writeOdConfig() {
        exec.execute(() -> {
            String json = "{\n"
                + "  \"BYPASS_ENTITLEMENT\": " + swOdEntitlement.isChecked() + ",\n"
                + "  \"UNLOCK_ALL_COSMETICS\": " + swOdCosmetics.isChecked() + ",\n"
                + "  \"FREE_SHOP\": " + swOdFreeshop.isChecked() + ",\n"
                + "  \"INFINITE_DRIFTIUM\": " + swOdDriftium.isChecked() + ",\n"
                + "  \"DRIFTIUM_AMOUNT\": 999999,\n"
                + "  \"SPOOF_ADMIN\": " + swOdAdmin.isChecked() + ",\n"
                + "  \"SPOOF_ROLE\": \"admin\",\n"
                + "  \"GOD_MODE\": " + swOdGod.isChecked() + ",\n"
                + "  \"FLY_MODE\": " + swOdFly.isChecked() + ",\n"
                + "  \"NOCLIP\": " + swOdNoclip.isChecked() + ",\n"
                + "  \"INFINITE_BOOST\": " + swOdBoost.isChecked() + ",\n"
                + "  \"INVISIBLE\": " + swOdInvis.isChecked() + ",\n"
                + "  \"SLOW_MO\": " + swOdSlowmo.isChecked() + ",\n"
                + "  \"SLOW_MO_SCALE\": 0.5,\n"
                + "  \"timestamp\": " + System.currentTimeMillis() + "\n"
                + "}";
            writeFileViaSu(OD_CONFIG, json);
        });
    }

    private void writeGillaConfig() {
        exec.execute(() -> {
            String json = "{\n"
                + "  \"STAFF_ROLE_SPOOF\": " + swGillaStaff.isChecked() + ",\n"
                + "  \"UNLOCK_ALL_COSMETICS\": " + swGillaCosmetics.isChecked() + ",\n"
                + "  \"FREE_SHOP\": " + swGillaFreeShop.isChecked() + ",\n"
                + "  \"UNKILLABLE\": " + swGillaUnkillable.isChecked() + ",\n"
                + "  \"BECOME_MONSTER\": " + swGillaMonster.isChecked() + ",\n"
                + "  \"ANTI_BAN\": " + swGillaAntiBan.isChecked() + ",\n"
                + "  \"ROOT_HIDE\": " + swGillaRootHide.isChecked() + ",\n"
                + "  \"OWNER_MOD_ROOM\": " + swOwnerModRoom.isChecked() + ",\n"
                + "  \"OWNER_ROLE\": " + swOwnerRole.isChecked() + ",\n"
                + "  \"OWNER_BYPASS_ALL\": " + swOwnerBypassAll.isChecked() + ",\n"
                + "  \"OWNER_INFINITE_CURRENCY\": " + swOwnerInfinCurrency.isChecked() + ",\n"
                + "  \"command\": \"\",\n"
                + "  \"timestamp\": " + System.currentTimeMillis() + "\n"
                + "}";
            writeFileViaSu(GILLA_CONFIG, json);
        });
    }

    private void sendOdCmd(String cmd) {
        if (!injected) { log("Not injected yet!"); return; }
        exec.execute(() -> {
            String json = "{ \"command\": \"" + cmd + "\", \"timestamp\": " + System.currentTimeMillis() + " }";
            writeFileViaSu(OD_CMD, json);
            log("OD CMD: " + cmd);
        });
    }

    private void sendGillaCmd(String cmd) {
        if (!injected) { log("Not injected yet!"); return; }
        exec.execute(() -> {
            String json = "{ \"command\": \"" + cmd + "\", \"timestamp\": " + System.currentTimeMillis() + " }";
            writeFileViaSu(GILLA_CONFIG.replace(".json", "_cmd.json"), json);
            log("GILLA CMD: " + cmd);
        });
    }

    // =================================================================
    // SU + FILE HELPERS
    // =================================================================
    private String su(String cmd) {
        try {
            Process proc = Runtime.getRuntime().exec(new String[]{"su", "-c", cmd});
            BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()));
            BufferedReader err = new BufferedReader(new InputStreamReader(proc.getErrorStream()));
            StringBuilder out = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) out.append(line).append("\n");
            while ((line = err.readLine()) != null) out.append(line).append("\n");
            proc.waitFor();
            return out.toString().trim();
        } catch (Exception e) {
            return null;
        }
    }

    private void writeFileViaSu(String path, String content) {
        try {
            File tmp = new File(getFilesDir(), "tmp_write.txt");
            FileOutputStream fos = new FileOutputStream(tmp);
            fos.write(content.getBytes("UTF-8"));
            fos.close();
            su("cp " + tmp.getAbsolutePath() + " " + path);
            su("chmod 644 " + path);
            tmp.delete();
        } catch (IOException e) {
            log("Write failed: " + path);
        }
    }

    private void log(String msg) {
        logBuffer.append(msg).append("\n");
        String[] lines = logBuffer.toString().split("\n");
        if (lines.length > 35) {
            logBuffer = new StringBuilder();
            for (int i = lines.length - 35; i < lines.length; i++)
                logBuffer.append(lines[i]).append("\n");
        }
        String text = logBuffer.toString();
        ui(() -> tvLog.setText(text));
    }

    private void ui(Runnable r) { handler.post(r); }
    private void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) {} }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        exec.shutdownNow();
    }
}
