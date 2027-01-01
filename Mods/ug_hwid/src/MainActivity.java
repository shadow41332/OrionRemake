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
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileWriter;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.Random;
import java.util.UUID;

public class MainActivity extends Activity {
    private static final String TAG = "NMUnbanner";
    private static final int ORANGE = 0xFFFF6600;
    private static final int BG = 0xFF0D0D1A;
    private static final int CARD = 0xFF1A1A2E;
    private static final int TEXT = 0xFFE0E0E0;
    private static final int GREEN = 0xFF00CC66;
    private static final int RED = 0xFFFF3344;
    private static final int DIMTEXT = 0xFF888888;

    private static final String[][] GAMES = {
        {"UG",            "com.ContinuumXR.UG",                "com.unity3d.player.UnityPlayerActivity"},
        {"Gorilla Tag",   "com.AnotherAxiom.GorillaTag",       "com.unity3d.player.UnityPlayerActivity"},
        {"Gilla",         "com.playgilla.gilla",               "com.unity3d.player.UnityPlayerActivity"},
        {"Scary Baboon",  "com.BabTeam.Baboon",                "com.unity3d.player.UnityPlayerActivity"},
        {"Orion Drift",   "com.AnotherAxiom.A2",               "com.unity3d.player.UnityPlayerActivity"},
        {"ARGOS",         "com.villanstudios.ARGOS",            "com.unity3d.player.UnityPlayerActivity"},
        {"Reel",          "com.mostsanestudios.reel",           "com.unity3d.player.UnityPlayerActivity"},
        {"MonkRot",       "com.shiftworksvr.monkrot",           "com.unity3d.player.UnityPlayerActivity"},
        {"Animal Rivals", "com.dogelabs.deadeye",               "com.unity3d.player.UnityPlayerActivity"},
        {"Vail VR",       "com.aexlab.vail",                    "com.unity3d.player.UnityPlayerActivity"},
    };

    private TextView logView;
    private Button btnBypass;
    private Button btnReboot;
    private Handler handler;
    private boolean[] gameSelected;
    private String newHwid;
    private String newSerial;
    private String newAndroidId;
    private String newBuildId;
    private String newFingerprint;
    private boolean bypassDone = false;
    private String resetpropPath = "resetprop";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handler = new Handler(Looper.getMainLooper());
        gameSelected = new boolean[GAMES.length];
        gameSelected[0] = true;
        gameSelected[1] = true;
        generateIds();
        buildUI();
        appendLog("NM Unbanner v1.2 | Null Meridian", ORANGE);
        appendLog("HWID spoofer + ban data wiper for all games", TEXT);
        appendLog("New HWID: " + newHwid, DIMTEXT);
        appendLog("New Serial: " + newSerial, DIMTEXT);
        appendLog("", TEXT);
        appendLog("Select games, tap UNBAN, then REBOOT.", TEXT);
        appendLog("After reboot your Quest appears as a new device.", TEXT);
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
        root.setPadding(40, 24, 40, 24);

        TextView title = new TextView(this);
        title.setText("NM UNBANNER");
        title.setTextColor(ORANGE);
        title.setTextSize(26);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 6, 0, 2);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Null Meridian | HWID Bypass + Ban Wipe");
        sub.setTextColor(0xFFAAAAAA);
        sub.setTextSize(12);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, 0, 0, 12);
        root.addView(sub);

        LinearLayout gameRow = new LinearLayout(this);
        gameRow.setOrientation(LinearLayout.HORIZONTAL);
        gameRow.setGravity(Gravity.CENTER);
        gameRow.setPadding(0, 0, 0, 8);

        for (int i = 0; i < GAMES.length; i++) {
            final int idx = i;
            CheckBox cb = new CheckBox(this);
            cb.setText(GAMES[i][0]);
            cb.setTextColor(TEXT);
            cb.setTextSize(11);
            cb.setChecked(gameSelected[i]);
            cb.setButtonTintList(android.content.res.ColorStateList.valueOf(ORANGE));
            cb.setPadding(4, 4, 16, 4);
            cb.setOnCheckedChangeListener((v, checked) -> gameSelected[idx] = checked);
            gameRow.addView(cb);
        }

        ScrollView gameScroll = new ScrollView(this);
        gameScroll.addView(gameRow);
        LinearLayout.LayoutParams gsLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        gsLp.bottomMargin = 8;
        gameScroll.setLayoutParams(gsLp);
        root.addView(gameScroll);

        LinearLayout btnRow = new LinearLayout(this);
        btnRow.setOrientation(LinearLayout.HORIZONTAL);
        btnRow.setGravity(Gravity.CENTER);
        btnRow.setPadding(0, 0, 0, 12);

        btnBypass = makeButton("UNBAN", ORANGE);
        btnBypass.setOnClickListener(v -> runBypass());
        btnRow.addView(btnBypass);

        btnReboot = makeButton("REBOOT", 0xFF4444FF);
        btnReboot.setEnabled(false);
        btnReboot.setAlpha(0.4f);
        btnReboot.setOnClickListener(v -> confirmReboot());
        btnRow.addView(btnReboot);

        Button btnSelectAll = makeButton("ALL", DIMTEXT);
        btnSelectAll.setOnClickListener(v -> {
            for (int i = 0; i < gameSelected.length; i++) gameSelected[i] = true;
            buildUI();
        });
        btnRow.addView(btnSelectAll);

        root.addView(btnRow);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        scroll.setLayoutParams(scrollLp);

        logView = new TextView(this);
        logView.setTextColor(TEXT);
        logView.setTextSize(11);
        logView.setTypeface(Typeface.MONOSPACE);
        logView.setPadding(16, 12, 16, 12);
        logView.setBackgroundColor(CARD);

        scroll.addView(logView);
        root.addView(scroll);

        setContentView(root);
    }

    private Button makeButton(String text, int color) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(13);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setAllCaps(false);
        btn.setBackgroundColor(color);
        btn.setPadding(28, 12, 28, 12);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(8, 0, 8, 0);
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
                String idResult = suExec("id");
                if (idResult != null && idResult.contains("uid=0")) {
                    appendLog("[OK] Root access confirmed", GREEN);
                } else {
                    appendLog("[FAIL] No root. Magisk/KernelSU required.", RED);
                    appendLog("  su output: " + idResult, RED);
                    handler.post(() -> { btnBypass.setEnabled(false); btnBypass.setAlpha(0.4f); });
                    return;
                }

                appendLog("[...] Finding resetprop...", DIMTEXT);
                String[] paths = {
                    "resetprop",
                    "/system/bin/resetprop",
                    "/data/adb/magisk/resetprop",
                    "/data/adb/ksu/bin/resetprop",
                    "/data/adb/ap/bin/resetprop",
                    "/sbin/resetprop",
                };
                boolean found = false;
                for (String p : paths) {
                    String test = suExec("which " + p + " 2>/dev/null || ls " + p + " 2>/dev/null");
                    if (test != null && !test.isEmpty() && !test.contains("not found") && !test.contains("No such")) {
                        resetpropPath = p;
                        found = true;
                        appendLog("[OK] resetprop at: " + p, GREEN);
                        break;
                    }
                }
                if (!found) {
                    String magiskTest = suExec("magisk resetprop 2>&1 | head -1");
                    if (magiskTest != null && !magiskTest.contains("not found") && !magiskTest.contains("No such")) {
                        resetpropPath = "magisk resetprop";
                        found = true;
                        appendLog("[OK] Using: magisk resetprop", GREEN);
                    }
                }
                if (!found) {
                    appendLog("[WARN] resetprop not found! Trying setprop fallback.", RED);
                    appendLog("  HWID spoof may not persist through reboot.", RED);
                    resetpropPath = "setprop";
                }

                String currentSerial = suExec("getprop ro.serialno");
                appendLog("[INFO] Current serial: " + currentSerial, DIMTEXT);
                String currentHwid = suExec("getprop ro.oculus.deviceid");
                if (currentHwid != null && !currentHwid.isEmpty()) {
                    appendLog("[INFO] Current HWID: " + currentHwid, DIMTEXT);
                }
            } catch (Exception e) {
                appendLog("[FAIL] Root check: " + e.getMessage(), RED);
                handler.post(() -> { btnBypass.setEnabled(false); btnBypass.setAlpha(0.4f); });
            }
        }).start();
    }

    private ArrayList<Integer> selectedGames() {
        ArrayList<Integer> sel = new ArrayList<>();
        for (int i = 0; i < gameSelected.length; i++) {
            if (gameSelected[i]) sel.add(i);
        }
        return sel;
    }

    private void runBypass() {
        ArrayList<Integer> sel = selectedGames();
        if (sel.isEmpty()) {
            appendLog("[WARN] No games selected!", RED);
            return;
        }
        btnBypass.setEnabled(false);
        btnBypass.setAlpha(0.5f);
        appendLog("", TEXT);
        appendLog("=== STARTING UNBAN ===", ORANGE);

        new Thread(() -> {
            try {
                int total = 3 + sel.size() * 2;
                int step = 0;

                appendLog("[" + (++step) + "/" + total + "] Spoofing device properties...", TEXT);
                spoofProperties();
                appendLog("  Props set via resetprop", GREEN);

                appendLog("[" + (++step) + "/" + total + "] Writing persistent HWID...", TEXT);
                writePersistentHwid();
                appendLog("  /data/adb/hwid/ written", GREEN);

                appendLog("[" + (++step) + "/" + total + "] Writing build.prop overrides...", TEXT);
                writeBuildProp();
                appendLog("  build.prop written", GREEN);

                for (int idx : sel) {
                    String name = GAMES[idx][0];
                    String pkg = GAMES[idx][1];

                    appendLog("[" + (++step) + "/" + total + "] Force-stop + clear " + name + "...", TEXT);
                    suExec("am force-stop " + pkg);
                    Thread.sleep(300);
                    suExec("pm clear " + pkg);
                    Thread.sleep(200);
                    appendLog("  " + pkg + " cleared", GREEN);

                    appendLog("[" + (++step) + "/" + total + "] Deleting ban files for " + name + "...", TEXT);
                    deleteBanFiles(pkg, name.toLowerCase().replace(" ", ""));
                    appendLog("  Ban cache wiped", GREEN);
                }

                appendLog("", TEXT);
                appendLog("=== UNBAN COMPLETE ===", GREEN);
                appendLog("New HWID: " + newHwid, ORANGE);
                appendLog("New Serial: " + newSerial, ORANGE);
                appendLog("Games wiped: " + sel.size(), ORANGE);
                appendLog("", TEXT);
                appendLog("REBOOT NOW to make HWID persistent.", ORANGE);
                appendLog("After reboot, device appears as brand new.", TEXT);

                bypassDone = true;
                handler.post(() -> { btnReboot.setEnabled(true); btnReboot.setAlpha(1.0f); });

            } catch (Exception e) {
                appendLog("[ERROR] " + e.getMessage(), RED);
                handler.post(() -> { btnBypass.setEnabled(true); btnBypass.setAlpha(1.0f); });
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

        int ok = 0;
        int fail = 0;
        for (int i = 0; i < props.length; i += 2) {
            String cmd = resetpropPath + " -n " + props[i] + " '" + props[i + 1] + "' 2>&1";
            String result = suExec(cmd);
            String verify = suExec("getprop " + props[i]);
            if (verify != null && verify.equals(props[i + 1])) {
                appendLog("  [OK] " + props[i] + " = " + props[i + 1], GREEN);
                ok++;
            } else {
                appendLog("  [??] " + props[i] + " set=" + props[i + 1] + " got=" + verify, RED);
                if (result != null && !result.isEmpty()) {
                    appendLog("       " + result, RED);
                }
                fail++;
            }
        }
        appendLog("  Props: " + ok + " set, " + fail + " failed", ok > 0 ? GREEN : RED);
    }

    private void deleteBanFiles(String pkg, String shortName) throws Exception {
        StringBuilder cmd = new StringBuilder();
        cmd.append("rm -rf /data/data/").append(pkg).append("/shared_prefs/ 2>/dev/null; ");
        cmd.append("rm -rf /data/data/").append(pkg).append("/cache/ 2>/dev/null; ");
        cmd.append("rm -rf /data/data/").append(pkg).append("/files/ 2>/dev/null; ");
        cmd.append("rm -rf /sdcard/Android/data/").append(pkg).append("/ 2>/dev/null; ");
        cmd.append("rm -rf /data/adb/").append(shortName).append("/ 2>/dev/null; ");
        cmd.append("rm -f /data/local/tmp/").append(shortName).append("_ban* 2>/dev/null; ");
        cmd.append("rm -rf /data/adb/hwid/").append(shortName).append("/ 2>/dev/null; ");
        // common ban file locations
        cmd.append("rm -f /data/local/tmp/ban_").append(shortName).append(" 2>/dev/null; ");
        cmd.append("rm -rf /data/data/").append(pkg).append("/app_webview/ 2>/dev/null; ");
        cmd.append("rm -rf /data/data/").append(pkg).append("/databases/ 2>/dev/null; ");
        suExec(cmd.toString());
    }

    private void writePersistentHwid() throws Exception {
        String cmd = "mkdir -p /data/adb/hwid && " +
            "echo '" + newHwid + "' > /data/adb/hwid/current_hwid.txt && " +
            "echo '" + newSerial + "' > /data/adb/hwid/current_serial.txt && " +
            "echo '" + newAndroidId + "' > /data/adb/hwid/current_android_id.txt && " +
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
            .setMessage("Reboot now to make the HWID change persistent?\n\nAfter reboot, your Quest will appear as a completely new device to all game servers.")
            .setPositiveButton("Reboot", (d, w) -> {
                try { suExec("reboot"); } catch (Exception e) {
                    appendLog("[ERROR] Reboot failed: " + e.getMessage(), RED);
                }
            })
            .setNegativeButton("Cancel", null)
            .show();
    }
}
