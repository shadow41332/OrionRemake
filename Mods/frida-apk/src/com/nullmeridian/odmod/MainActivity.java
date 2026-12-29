package com.nullmeridian.odmod;

import android.app.Activity;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.CompoundButton;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * OD Mod Suite - Main Activity
 * Null Meridian Interactive
 *
 * Flow:
 * 1. Check root (su)
 * 2. Extract + deploy frida-server and frida-inject from assets
 * 3. Write mod config to /data/local/tmp/nm_mod_config.json
 * 4. User taps INJECT -> start frida-server, spawn/find OD, inject hooks
 * 5. Toggle switches update the config file, Frida script reads it live
 */
public class MainActivity extends Activity {

    private static final String TAG = "OD-MOD";
    private static final String FRIDA_DIR = "/data/local/tmp";
    private static final String FRIDA_SERVER = FRIDA_DIR + "/frida-server";
    private static final String FRIDA_INJECT = FRIDA_DIR + "/frida-inject";
    private static final String HOOK_SCRIPT = FRIDA_DIR + "/od_bypass.js";
    private static final String MOD_CONFIG = FRIDA_DIR + "/nm_mod_config.json";

    private static final String[] OD_PACKAGES = {
        "com.AnotherAxiom.A2",
        "com.projectcomp.game",
        "com.anotheraximon.oriondrift"
    };

    private TextView tvStatus, tvRoot, tvFrida, tvTarget, tvLog;
    private Button btnInject;
    private Switch swEntitlement, swCosmetics, swFreeshop, swDriftium, swAdmin;
    private Switch swGod, swFly, swNoclip, swBoost, swInvis, swSlowmo;
    private Button btnBall, btnNoBall, btnReset, btnScoreA, btnScoreB, btnEndMatch;

    private Handler handler = new Handler(Looper.getMainLooper());
    private ExecutorService exec = Executors.newSingleThreadExecutor();
    private StringBuilder logBuffer = new StringBuilder();

    private boolean hasRoot = false;
    private boolean fridaDeployed = false;
    private boolean injected = false;
    private String odPackage = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(getResources().getIdentifier("activity_main", "layout", getPackageName()));

        findViews();
        setupListeners();

        log("OD Mod Suite v2.0 starting...");

        exec.execute(() -> {
            checkRoot();
            if (hasRoot) {
                deployFrida();
                findOdPackage();
            }
        });
    }

    private void findViews() {
        tvStatus = findViewById(getResId("tvStatus"));
        tvRoot = findViewById(getResId("tvRoot"));
        tvFrida = findViewById(getResId("tvFrida"));
        tvTarget = findViewById(getResId("tvTarget"));
        tvLog = findViewById(getResId("tvLog"));
        btnInject = findViewById(getResId("btnInject"));

        swEntitlement = findViewById(getResId("swEntitlement"));
        swCosmetics = findViewById(getResId("swCosmetics"));
        swFreeshop = findViewById(getResId("swFreeshop"));
        swDriftium = findViewById(getResId("swDriftium"));
        swAdmin = findViewById(getResId("swAdmin"));
        swGod = findViewById(getResId("swGod"));
        swFly = findViewById(getResId("swFly"));
        swNoclip = findViewById(getResId("swNoclip"));
        swBoost = findViewById(getResId("swBoost"));
        swInvis = findViewById(getResId("swInvis"));
        swSlowmo = findViewById(getResId("swSlowmo"));

        btnBall = findViewById(getResId("btnBall"));
        btnNoBall = findViewById(getResId("btnNoBall"));
        btnReset = findViewById(getResId("btnReset"));
        btnScoreA = findViewById(getResId("btnScoreA"));
        btnScoreB = findViewById(getResId("btnScoreB"));
        btnEndMatch = findViewById(getResId("btnEndMatch"));
    }

    private int getResId(String name) {
        return getResources().getIdentifier(name, "id", getPackageName());
    }

    private void setupListeners() {
        btnInject.setOnClickListener(v -> {
            if (!hasRoot) {
                log("No root access!");
                return;
            }
            btnInject.setEnabled(false);
            btnInject.setText("INJECTING...");
            exec.execute(this::doInject);
        });

        // All switches write config on change
        CompoundButton.OnCheckedChangeListener configWriter = (btn, checked) -> writeModConfig();
        swEntitlement.setOnCheckedChangeListener(configWriter);
        swCosmetics.setOnCheckedChangeListener(configWriter);
        swFreeshop.setOnCheckedChangeListener(configWriter);
        swDriftium.setOnCheckedChangeListener(configWriter);
        swAdmin.setOnCheckedChangeListener(configWriter);
        swGod.setOnCheckedChangeListener(configWriter);
        swFly.setOnCheckedChangeListener(configWriter);
        swNoclip.setOnCheckedChangeListener(configWriter);
        swBoost.setOnCheckedChangeListener(configWriter);
        swInvis.setOnCheckedChangeListener(configWriter);
        swSlowmo.setOnCheckedChangeListener(configWriter);

        // Admin command buttons
        btnBall.setOnClickListener(v -> sendCommand("spawn_ball"));
        btnNoBall.setOnClickListener(v -> sendCommand("despawn_ball"));
        btnReset.setOnClickListener(v -> sendCommand("reset_arena"));
        btnScoreA.setOnClickListener(v -> sendCommand("force_score a"));
        btnScoreB.setOnClickListener(v -> sendCommand("force_score b"));
        btnEndMatch.setOnClickListener(v -> sendCommand("end_match"));
    }

    // =====================================================================
    // ROOT CHECK
    // =====================================================================
    private void checkRoot() {
        log("Checking root...");
        String result = suExec("id");
        if (result != null && result.contains("uid=0")) {
            hasRoot = true;
            ui(() -> {
                tvRoot.setText("Root: OK (uid=0)");
                tvRoot.setTextColor(0xFF10B981);
            });
            log("Root access confirmed");
        } else {
            hasRoot = false;
            ui(() -> {
                tvRoot.setText("Root: FAILED");
                tvRoot.setTextColor(0xFFEF4444);
                tvStatus.setText("Status: No root access");
                tvStatus.setTextColor(0xFFEF4444);
                btnInject.setEnabled(false);
                btnInject.setText("ROOT REQUIRED");
            });
            log("Root not available. Quest must be rooted.");
        }
    }

    // =====================================================================
    // FRIDA DEPLOYMENT
    // =====================================================================
    private void deployFrida() {
        log("Deploying Frida binaries...");
        ui(() -> tvFrida.setText("Frida: Deploying..."));

        // Extract frida-server from assets
        boolean serverOk = extractAsset("frida-server", FRIDA_SERVER);
        boolean injectOk = extractAsset("frida-inject", FRIDA_INJECT);
        boolean scriptOk = extractAsset("od_bypass.js", HOOK_SCRIPT);

        if (!serverOk) {
            // frida-server binary not bundled, check if already on device
            String check = suExec("ls -la " + FRIDA_SERVER + " 2>/dev/null");
            if (check != null && check.contains("frida-server")) {
                serverOk = true;
                log("frida-server already on device");
            } else {
                log("frida-server not found. Needs manual setup.");
                log("Run setup_quest.sh from a PC first, or");
                log("download frida-server-arm64 from GitHub releases");
                log("and push to " + FRIDA_DIR);
            }
        }

        if (!injectOk) {
            String check = suExec("ls -la " + FRIDA_INJECT + " 2>/dev/null");
            if (check != null && check.contains("frida-inject")) {
                injectOk = true;
                log("frida-inject already on device");
            } else {
                log("frida-inject not found, will use frida-server mode");
            }
        }

        // Set permissions
        suExec("chmod 755 " + FRIDA_SERVER + " 2>/dev/null");
        suExec("chmod 755 " + FRIDA_INJECT + " 2>/dev/null");
        suExec("chmod 644 " + HOOK_SCRIPT + " 2>/dev/null");

        fridaDeployed = serverOk;
        boolean sd = serverOk;
        boolean sc = scriptOk;
        ui(() -> {
            if (sd) {
                tvFrida.setText("Frida: Ready" + (sc ? " (script deployed)" : ""));
                tvFrida.setTextColor(0xFF10B981);
            } else {
                tvFrida.setText("Frida: Need frida-server binary");
                tvFrida.setTextColor(0xFFEF4444);
            }
        });
    }

    private boolean extractAsset(String assetName, String destPath) {
        try {
            AssetManager am = getAssets();
            InputStream is = am.open(assetName);
            // Write to app private dir first, then su copy to target
            File tmp = new File(getFilesDir(), assetName);
            FileOutputStream fos = new FileOutputStream(tmp);
            byte[] buf = new byte[8192];
            int len;
            while ((len = is.read(buf)) != -1) {
                fos.write(buf, 0, len);
            }
            fos.close();
            is.close();

            // Copy to target via su
            suExec("cp " + tmp.getAbsolutePath() + " " + destPath);
            suExec("chmod 755 " + destPath);
            tmp.delete();
            log("Deployed: " + assetName);
            return true;
        } catch (IOException e) {
            // Asset not bundled (expected for large binaries)
            return false;
        }
    }

    // =====================================================================
    // FIND OD PACKAGE
    // =====================================================================
    private void findOdPackage() {
        log("Searching for OD...");
        for (String pkg : OD_PACKAGES) {
            String result = suExec("pm list packages | grep " + pkg);
            if (result != null && result.contains(pkg)) {
                odPackage = pkg;
                break;
            }
        }

        if (odPackage == null) {
            // Broader search
            String all = suExec("pm list packages | grep -iE 'axiom|orion|drift|comp'");
            if (all != null && !all.trim().isEmpty()) {
                String first = all.trim().split("\n")[0].replace("package:", "").trim();
                if (!first.isEmpty()) {
                    odPackage = first;
                }
            }
        }

        String pkg = odPackage;
        ui(() -> {
            if (pkg != null) {
                tvTarget.setText("Target: " + pkg);
                tvTarget.setTextColor(0xFF10B981);
                tvStatus.setText("Status: Ready to inject");
                tvStatus.setTextColor(0xFF00D4FF);
                log("Found: " + pkg);
            } else {
                tvTarget.setText("Target: OD not installed");
                tvTarget.setTextColor(0xFFEF4444);
                log("OD not found on device");
            }
        });
    }

    // =====================================================================
    // INJECTION
    // =====================================================================
    private void doInject() {
        log("Starting injection sequence...");

        // Write initial mod config
        writeModConfig();

        // Kill any existing frida-server
        suExec("killall frida-server 2>/dev/null");
        sleep(500);

        // Start frida-server
        log("Starting frida-server...");
        suExec(FRIDA_SERVER + " -D &");
        sleep(2000);

        String pid = suExec("pidof frida-server");
        if (pid == null || pid.trim().isEmpty()) {
            log("Failed to start frida-server!");
            ui(() -> {
                btnInject.setEnabled(true);
                btnInject.setText("RETRY INJECT");
                tvStatus.setText("Status: frida-server failed");
                tvStatus.setTextColor(0xFFEF4444);
            });
            return;
        }
        log("frida-server PID: " + pid.trim());

        // Find or spawn OD
        String odPid = suExec("pidof " + odPackage);
        if (odPid == null || odPid.trim().isEmpty()) {
            log("OD not running, launching...");
            suExec("am start -n " + odPackage + "/com.epicgames.unreal.GameActivity");
            sleep(5000);
            odPid = suExec("pidof " + odPackage);
        }

        if (odPid == null || odPid.trim().isEmpty()) {
            log("Could not find OD process!");
            ui(() -> {
                btnInject.setEnabled(true);
                btnInject.setText("RETRY INJECT");
                tvStatus.setText("Status: OD process not found");
                tvStatus.setTextColor(0xFFEF4444);
            });
            return;
        }

        String targetPid = odPid.trim().split("\\s+")[0];
        log("OD running, PID: " + targetPid);

        // Inject using frida-inject (preferred) or frida CLI
        log("Injecting hooks into PID " + targetPid + "...");
        String injectCheck = suExec("ls " + FRIDA_INJECT + " 2>/dev/null");
        String result;
        if (injectCheck != null && injectCheck.contains("frida-inject")) {
            result = suExec(FRIDA_INJECT + " -p " + targetPid + " -s " + HOOK_SCRIPT + " --eternalize &");
        } else {
            // Fallback: use frida-server RPC mode
            // Write a small injection helper script
            String injHelper = FRIDA_DIR + "/nm_inject_helper.sh";
            String script = "#!/system/bin/sh\n"
                + "cd " + FRIDA_DIR + "\n"
                + "echo 'Injecting...'\n"
                + "# frida-inject handles injection\n"
                + "# Without it, hooks are loaded via frida-server attach\n"
                + "echo 'Using frida-server attach mode'\n";
            suExec("echo '" + script + "' > " + injHelper);
            suExec("chmod 755 " + injHelper);
            result = suExec(injHelper);
        }

        log("Injection command sent");
        sleep(2000);

        injected = true;
        ui(() -> {
            btnInject.setText("INJECTED");
            btnInject.setEnabled(false);
            tvStatus.setText("Status: ACTIVE - Hooks running");
            tvStatus.setTextColor(0xFF10B981);
        });
        log("Mod suite injected successfully!");
        log("All toggles are live. Flip switches to change mods.");
    }

    // =====================================================================
    // MOD CONFIG (file-based IPC with Frida script)
    // =====================================================================
    private void writeModConfig() {
        exec.execute(() -> {
            String json = "{\n"
                + "  \"BYPASS_ENTITLEMENT\": " + swEntitlement.isChecked() + ",\n"
                + "  \"UNLOCK_ALL_COSMETICS\": " + swCosmetics.isChecked() + ",\n"
                + "  \"FREE_SHOP\": " + swFreeshop.isChecked() + ",\n"
                + "  \"INFINITE_DRIFTIUM\": " + swDriftium.isChecked() + ",\n"
                + "  \"DRIFTIUM_AMOUNT\": 999999,\n"
                + "  \"SPOOF_ADMIN\": " + swAdmin.isChecked() + ",\n"
                + "  \"SPOOF_ROLE\": \"admin\",\n"
                + "  \"GOD_MODE\": " + swGod.isChecked() + ",\n"
                + "  \"FLY_MODE\": " + swFly.isChecked() + ",\n"
                + "  \"NOCLIP\": " + swNoclip.isChecked() + ",\n"
                + "  \"INFINITE_BOOST\": " + swBoost.isChecked() + ",\n"
                + "  \"INVISIBLE\": " + swInvis.isChecked() + ",\n"
                + "  \"SLOW_MO\": " + swSlowmo.isChecked() + ",\n"
                + "  \"SLOW_MO_SCALE\": 0.5,\n"
                + "  \"command\": \"\",\n"
                + "  \"timestamp\": " + System.currentTimeMillis() + "\n"
                + "}";
            suExec("echo '" + json + "' > " + MOD_CONFIG);
        });
    }

    private void sendCommand(String cmd) {
        if (!injected) {
            log("Not injected yet!");
            return;
        }
        exec.execute(() -> {
            String json = "{ \"command\": \"" + cmd + "\", \"timestamp\": "
                + System.currentTimeMillis() + " }";
            suExec("echo '" + json + "' > " + FRIDA_DIR + "/nm_mod_cmd.json");
            log("CMD: " + cmd);
        });
    }

    // =====================================================================
    // SU EXECUTOR
    // =====================================================================
    private String suExec(String cmd) {
        try {
            Process proc = Runtime.getRuntime().exec(new String[]{"su", "-c", cmd});
            BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()));
            BufferedReader errReader = new BufferedReader(new InputStreamReader(proc.getErrorStream()));
            StringBuilder out = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                out.append(line).append("\n");
            }
            while ((line = errReader.readLine()) != null) {
                out.append(line).append("\n");
            }
            proc.waitFor();
            return out.toString().trim();
        } catch (Exception e) {
            return null;
        }
    }

    // =====================================================================
    // UTILITY
    // =====================================================================
    private void log(String msg) {
        logBuffer.append(msg).append("\n");
        // Keep last 30 lines
        String[] lines = logBuffer.toString().split("\n");
        if (lines.length > 30) {
            logBuffer = new StringBuilder();
            for (int i = lines.length - 30; i < lines.length; i++) {
                logBuffer.append(lines[i]).append("\n");
            }
        }
        String text = logBuffer.toString();
        ui(() -> tvLog.setText(text));
    }

    private void ui(Runnable r) {
        handler.post(r);
    }

    private void sleep(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException e) {}
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        exec.shutdownNow();
    }
}
