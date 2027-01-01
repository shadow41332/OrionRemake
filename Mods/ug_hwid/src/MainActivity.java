package com.nm.ugbypass;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableString;
import android.text.style.ForegroundColorSpan;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileWriter;
import java.io.InputStreamReader;
import java.util.Random;
import java.util.UUID;

public class MainActivity extends Activity {
    private static final String TAG = "UGUnbanner";
    private static final String UG_PKG = "com.ContinuumXR.UG";
    private static final int ORANGE = 0xFFFF6600;
    private static final int BG = 0xFF0D0D1A;
    private static final int CARD = 0xFF1A1A2E;
    private static final int TEXT = 0xFFE0E0E0;
    private static final int GREEN = 0xFF00CC66;
    private static final int RED = 0xFFFF3344;

    private TextView logView;
    private Button btnBypass;
    private Button btnReboot;
    private Handler handler;
    private String newHwid;
    private String newSerial;
    private String newAndroidId;
    private String newBuildId;
    private String newFingerprint;
    private boolean bypassDone = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handler = new Handler(Looper.getMainLooper());
        generateIds();
        buildUI();
        appendLog("UG Unbanner v1.0 | Null Meridian", ORANGE);
        appendLog("Target: " + UG_PKG, TEXT);
        appendLog("New HWID: " + newHwid, TEXT);
        appendLog("New Serial: " + newSerial, TEXT);
        appendLog("", TEXT);
        appendLog("Tap UNBAN to spoof device identity and clear ban data.", TEXT);
        appendLog("After unbanning, tap REBOOT to make changes persistent.", TEXT);
        appendLog("", TEXT);
        checkRoot();
    }

    private void generateIds() {
        Random r = new Random();
        newHwid = UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase();
        newSerial = randomHex(r, 16).toUpperCase();
        newAndroidId = randomHex(r, 16);
        newBuildId = "OPR1." + (170000 + r.nextInt(9999)) + "." + String.format("%03d", r.nextInt(999));
        newFingerprint = "oculus/hollywood/hollywood:" +
            "13/OPR1." + (170000 + r.nextInt(9999)) + "." + String.format("%03d", r.nextInt(999)) +
            "/V" + (53000000 + r.nextInt(999999)) + ":" +
            "user/release-keys";
    }

    private String randomHex(Random r, int len) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < len; i++) sb.append("0123456789abcdef".charAt(r.nextInt(16)));
        return sb.toString();
    }

    private void buildUI() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setPadding(40, 30, 40, 30);

        TextView title = new TextView(this);
        title.setText("UG UNBANNER");
        title.setTextColor(ORANGE);
        title.setTextSize(28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 10, 0, 5);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Null Meridian | Device Ban Bypass for UG");
        sub.setTextColor(0xFFAAAAAA);
        sub.setTextSize(13);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, 0, 0, 20);
        root.addView(sub);

        LinearLayout btnRow = new LinearLayout(this);
        btnRow.setOrientation(LinearLayout.HORIZONTAL);
        btnRow.setGravity(Gravity.CENTER);
        btnRow.setPadding(0, 0, 0, 16);

        btnBypass = makeButton("UNBAN", ORANGE);
        btnBypass.setOnClickListener(v -> runBypass());
        btnRow.addView(btnBypass);

        btnReboot = makeButton("REBOOT", 0xFF4444FF);
        btnReboot.setEnabled(false);
        btnReboot.setAlpha(0.4f);
        btnReboot.setOnClickListener(v -> confirmReboot());
        btnRow.addView(btnReboot);

        Button btnLaunch = makeButton("LAUNCH UG", GREEN);
        btnLaunch.setOnClickListener(v -> launchUG());
        btnRow.addView(btnLaunch);

        root.addView(btnRow);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        scroll.setLayoutParams(scrollLp);

        logView = new TextView(this);
        logView.setTextColor(TEXT);
        logView.setTextSize(12);
        logView.setTypeface(Typeface.MONOSPACE);
        logView.setPadding(20, 16, 20, 16);
        logView.setBackgroundColor(CARD);

        scroll.addView(logView);
        root.addView(scroll);

        setContentView(root);
    }

    private Button makeButton(String text, int color) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(14);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setAllCaps(false);
        btn.setBackgroundColor(color);
        btn.setPadding(36, 16, 36, 16);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(12, 0, 12, 0);
        btn.setLayoutParams(lp);
        return btn;
    }

    private void appendLog(String msg, int color) {
        handler.post(() -> {
            SpannableString s = new SpannableString(msg + "\n");
            s.setSpan(new ForegroundColorSpan(color), 0, s.length(), 0);
            logView.append(s);
        });
    }

    private void checkRoot() {
        new Thread(() -> {
            try {
                Process p = Runtime.getRuntime().exec("su -c id");
                BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream()));
                String line = br.readLine();
                p.waitFor();
                if (line != null && line.contains("uid=0")) {
                    appendLog("[OK] Root access confirmed", GREEN);
                } else {
                    appendLog("[FAIL] No root access. Install Magisk/KernelSU first.", RED);
                    handler.post(() -> {
                        btnBypass.setEnabled(false);
                        btnBypass.setAlpha(0.4f);
                    });
                }
            } catch (Exception e) {
                appendLog("[FAIL] Root check failed: " + e.getMessage(), RED);
                handler.post(() -> {
                    btnBypass.setEnabled(false);
                    btnBypass.setAlpha(0.4f);
                });
            }
        }).start();
    }

    private void runBypass() {
        btnBypass.setEnabled(false);
        btnBypass.setAlpha(0.5f);
        appendLog("", TEXT);
        appendLog("=== STARTING UG UNBAN ===", ORANGE);

        new Thread(() -> {
            try {
                appendLog("[1/6] Force-stopping UG...", TEXT);
                suExec("am force-stop " + UG_PKG);
                Thread.sleep(500);
                appendLog("  Done", GREEN);

                appendLog("[2/6] Clearing UG app data...", TEXT);
                suExec("pm clear " + UG_PKG);
                Thread.sleep(300);
                appendLog("  Done", GREEN);

                appendLog("[3/6] Deleting ban cache files...", TEXT);
                deleteBanFiles();
                appendLog("  Done", GREEN);

                appendLog("[4/6] Spoofing device properties via resetprop...", TEXT);
                spoofProperties();
                appendLog("  Done", GREEN);

                appendLog("[5/6] Writing persistent HWID to /data/adb/...", TEXT);
                writePersistentHwid();
                appendLog("  Done", GREEN);

                appendLog("[6/6] Writing build.prop overrides...", TEXT);
                writeBuildProp();
                appendLog("  Done", GREEN);

                appendLog("", TEXT);
                appendLog("=== UNBAN COMPLETE ===", GREEN);
                appendLog("New HWID: " + newHwid, ORANGE);
                appendLog("New Serial: " + newSerial, ORANGE);
                appendLog("", TEXT);
                appendLog("REBOOT is required to make HWID persistent.", ORANGE);
                appendLog("After reboot, launch UG. Device will appear as new.", TEXT);

                bypassDone = true;
                handler.post(() -> {
                    btnReboot.setEnabled(true);
                    btnReboot.setAlpha(1.0f);
                });

            } catch (Exception e) {
                appendLog("[ERROR] " + e.getMessage(), RED);
                handler.post(() -> {
                    btnBypass.setEnabled(true);
                    btnBypass.setAlpha(1.0f);
                });
            }
        }).start();
    }

    private void spoofProperties() throws Exception {
        String[] props = {
            "ro.serialno", newSerial,
            "ro.boot.serialno", newSerial,
            "ro.build.serial", newSerial,
            "ro.product.serial", newSerial,
            "ro.meserialno", newSerial,

            "ro.oculus.deviceid", newHwid,
            "ro.oculus.hwid", newHwid,
            "ro.oculus.serial", newSerial,

            "persist.oculus.deviceid", newHwid,
            "persist.oculus.hwid", newHwid,
            "persist.oculus.serial", newSerial,

            "persist.sys.hwid", newHwid,
            "persist.sys.device_id", newHwid,
            "persist.sys.oculus.deviceid", newHwid,
            "persist.sys.oculus.serial", newSerial,

            "ro.build.fingerprint", newFingerprint,
            "ro.build.display.id", newBuildId,
            "ro.build.id", newBuildId,
            "ro.build.version.incremental", "V" + newHwid.substring(0, 8),
        };

        StringBuilder cmd = new StringBuilder();
        for (int i = 0; i < props.length; i += 2) {
            cmd.append("resetprop -n ").append(props[i]).append(" '").append(props[i + 1]).append("'; ");
            appendLog("  " + props[i] + " = " + props[i + 1], 0xFF888888);
        }
        suExec(cmd.toString());
    }

    private void deleteBanFiles() throws Exception {
        String[] paths = {
            "/data/data/" + UG_PKG + "/shared_prefs/",
            "/data/data/" + UG_PKG + "/cache/",
            "/data/data/" + UG_PKG + "/files/",
            "/data/adb/ug/",
            "/data/adb/hwid/",
            "/data/local/tmp/ug_ban*",
            "/sdcard/Android/data/" + UG_PKG + "/",
        };
        StringBuilder cmd = new StringBuilder();
        for (String path : paths) {
            cmd.append("rm -rf ").append(path).append(" 2>/dev/null; ");
        }
        cmd.append("rm -f /data/local/tmp/hwid_build.prop 2>/dev/null; ");
        suExec(cmd.toString());
    }

    private void writePersistentHwid() throws Exception {
        String cmd = "mkdir -p /data/adb/hwid && " +
            "echo '" + newHwid + "' > /data/adb/hwid/current_hwid.txt && " +
            "echo '" + newSerial + "' > /data/adb/hwid/current_serial.txt && " +
            "echo '" + newAndroidId + "' > /data/adb/hwid/current_android_id.txt && " +
            "echo 'ug' > /data/adb/hwid/target_game.txt && " +
            "chmod -R 700 /data/adb/hwid";
        suExec(cmd);
    }

    private void writeBuildProp() throws Exception {
        String propContent =
            "ro.serialno=" + newSerial + "\n" +
            "ro.boot.serialno=" + newSerial + "\n" +
            "ro.build.serial=" + newSerial + "\n" +
            "ro.product.serial=" + newSerial + "\n" +
            "ro.oculus.deviceid=" + newHwid + "\n" +
            "ro.oculus.hwid=" + newHwid + "\n" +
            "ro.oculus.serial=" + newSerial + "\n" +
            "ro.build.fingerprint=" + newFingerprint + "\n" +
            "ro.build.display.id=" + newBuildId + "\n";

        String cmd = "cat > /data/local/tmp/hwid_build.prop << 'NMEOF'\n" +
            propContent + "NMEOF\n" +
            "if [ -f /system/build.prop ]; then " +
            "  cp /system/build.prop /data/local/tmp/build.prop.bak 2>/dev/null; " +
            "fi";
        suExec(cmd);
    }

    private String suExec(String command) throws Exception {
        Process p = Runtime.getRuntime().exec("su");
        DataOutputStream os = new DataOutputStream(p.getOutputStream());
        os.writeBytes(command + "\n");
        os.writeBytes("exit\n");
        os.flush();

        BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream()));
        BufferedReader er = new BufferedReader(new InputStreamReader(p.getErrorStream()));
        StringBuilder output = new StringBuilder();
        String line;
        while ((line = br.readLine()) != null) output.append(line).append("\n");
        while ((line = er.readLine()) != null) output.append(line).append("\n");

        p.waitFor();
        String result = output.toString().trim();
        if (!result.isEmpty()) Log.d(TAG, result);
        return result;
    }

    private void confirmReboot() {
        new AlertDialog.Builder(this)
            .setTitle("Reboot Device")
            .setMessage("Reboot now to make the HWID change persistent?\n\nAfter reboot, your Quest will appear as a completely new device to UG servers.")
            .setPositiveButton("Reboot", (d, w) -> {
                try {
                    suExec("reboot");
                } catch (Exception e) {
                    appendLog("[ERROR] Reboot failed: " + e.getMessage(), RED);
                }
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    private void launchUG() {
        if (!bypassDone) {
            appendLog("[WARN] Run UNBAN first before launching UG!", RED);
            return;
        }
        appendLog("Launching UG...", ORANGE);
        try {
            suExec("am start -n " + UG_PKG + "/com.unity3d.player.UnityPlayerActivity");
            appendLog("UG launched. Check headset.", GREEN);
        } catch (Exception e) {
            appendLog("[ERROR] Launch failed: " + e.getMessage(), RED);
        }
    }
}
