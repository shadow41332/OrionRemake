"""BuildTraining.py - UE5 Python Editor Script
Training Room / Practice Mode
Run via Tools > Execute Python Script in UE 5.9

Null Meridian Interactive - Comp Build
"""

import unreal
import math

ELL = unreal.EditorLevelLibrary
V = unreal.Vector
R = unreal.Rotator

def log(msg):
    unreal.log(f"[BuildTraining] {msg}")

# ===========================================================================
# 1. TRAINING ARENA SHELL - Smaller practice arena
# ===========================================================================
def build_training_arena():
    log("--- Section 1: Training Arena Shell ---")

    parts = [
        {"name": "Train_Floor",       "pos": V(0, 0, -50),     "scale": V(80, 50, 1),  "note": "Training arena floor, same material as comp arena"},
        {"name": "Train_Ceiling",     "pos": V(0, 0, 800),     "scale": V(80, 50, 1),  "note": "Training arena ceiling"},
        {"name": "Train_WallN",       "pos": V(0, 2500, 400),  "scale": V(80, 1, 8),   "note": "North wall"},
        {"name": "Train_WallS",       "pos": V(0, -2500, 400), "scale": V(80, 1, 8),   "note": "South wall"},
        {"name": "Train_WallE",       "pos": V(4000, 0, 400),  "scale": V(1, 50, 8),   "note": "East wall"},
        {"name": "Train_WallW",       "pos": V(-4000, 0, 400), "scale": V(1, 50, 8),   "note": "West wall"},
        {"name": "Train_GoalA",       "pos": V(-3800, 0, 200), "scale": V(1, 8, 4),    "note": "Training goal A (left side)"},
        {"name": "Train_GoalB",       "pos": V(3800, 0, 200),  "scale": V(1, 8, 4),    "note": "Training goal B (right side)"},
    ]

    for part in parts:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, part["pos"])
        a.set_actor_label(part["name"])
        a.set_actor_scale3d(part["scale"])
        a.tags = [part["note"]]

    log(f"  Placed training arena ({len(parts)} pieces)")

# ===========================================================================
# 2. BALL LAUNCHER - Shoots balls at you for practice
# ===========================================================================
def build_ball_launcher():
    log("--- Section 2: Ball Launcher ---")

    launchers = [
        {"name": "Launcher_Front",    "pos": V(2000, 0, 200),    "rot": R(0, 180, 0), "note": "Front launcher, shoots straight at player"},
        {"name": "Launcher_Left",     "pos": V(0, 1500, 200),    "rot": R(0, -90, 0), "note": "Left side launcher, cross shots"},
        {"name": "Launcher_Right",    "pos": V(0, -1500, 200),   "rot": R(0, 90, 0),  "note": "Right side launcher, cross shots"},
        {"name": "Launcher_High",     "pos": V(1500, 0, 600),    "rot": R(-30, 180, 0), "note": "High launcher, lob shots for aerial practice"},
        {"name": "Launcher_Random",   "pos": V(-1000, 0, 400),   "rot": R(0, 0, 0),   "note": "Random launcher, varies direction and speed each shot"},
    ]

    for launcher in launchers:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, launcher["pos"])
        a.set_actor_label(launcher["name"])
        a.set_actor_rotation(launcher["rot"])
        a.tags = [launcher["note"], "VR interact to toggle on/off, speed slider"]

    ctrl = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(-2000, 0, 100))
    ctrl.set_actor_label("Launcher_ControlPanel")
    ctrl.tags = [
        "Launcher control panel (VR interact):",
        "Speed slider: Slow / Medium / Fast / Insane",
        "Frequency slider: 1s / 2s / 3s / 5s between shots",
        "Pattern: Single / Burst(3) / Random / Sequence",
        "Active launchers: toggle each on/off",
        "Start/Stop all button",
    ]

    log(f"  Placed {len(launchers)} ball launchers + control panel")

# ===========================================================================
# 3. TARGET WALL - Hit targets for accuracy practice
# ===========================================================================
def build_target_wall():
    log("--- Section 3: Target Wall ---")

    target_wall = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(3000, 0, 300))
    target_wall.set_actor_label("Target_Wall")
    target_wall.set_actor_scale3d(V(1, 15, 6))
    target_wall.tags = ["Target wall backdrop, dark material"]

    rows = 3
    cols = 5
    for r in range(rows):
        for c in range(cols):
            y = (c - cols // 2) * 200
            z = 150 + r * 200
            target = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(2950, y, z))
            target.set_actor_label(f"Target_R{r}_C{c}")
            target.set_actor_scale3d(V(0.5, 1.5, 1.5))
            target.tags = [
                "Hit target: glows on hit, tracks accuracy %",
                "Scoring: center=3pts, ring=2pts, edge=1pt",
                "Resets after 2 seconds",
            ]

    score_display = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(2900, 0, 650))
    score_display.set_actor_label("Target_ScoreDisplay")
    score_display.tags = ["Accuracy display: hits/total, accuracy %, best streak, high score"]

    log(f"  Placed target wall ({rows * cols} targets + score display)")

# ===========================================================================
# 4. BOOST PAD COURSE - Practice boost pad timing
# ===========================================================================
def build_boost_course():
    log("--- Section 4: Boost Pad Course ---")

    pads = []
    for i in range(8):
        angle = (math.pi / 4) * i
        x = 1500 * math.cos(angle)
        y = 1500 * math.sin(angle)
        pad = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, -40))
        pad.set_actor_label(f"TrainBoost_{i}")
        pad.set_actor_scale3d(V(3, 3, 0.5))
        pad.tags = ["Boost pad: triggers speed burst on contact", f"Pad {i+1} of 8 in circuit"]
        pads.append(pad)

    timer_start = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(1500, 0, 0))
    timer_start.set_actor_label("BoostCourse_StartLine")
    timer_start.tags = ["Start/finish line for boost course lap timer", "Best lap display"]

    log(f"  Placed boost course ({len(pads)} pads + start line)")

# ===========================================================================
# 5. PRACTICE DUMMY BOT - AI opponent for 1v1 practice
# ===========================================================================
def build_practice_bot():
    log("--- Section 5: Practice Dummy Bot ---")

    bot_elements = [
        {"name": "PracticeBot_Pawn",      "pos": V(1000, 0, 0),
         "note": "AI practice bot: basic goalie AI, blocks shots on goal, difficulty adjustable"},
        {"name": "PracticeBot_Difficulty", "pos": V(-2000, 500, 100),
         "note": "Difficulty selector panel: Easy (slow reactions) / Medium / Hard (fast, good positioning) / Pro (reads your shots)"},
        {"name": "PracticeBot_ModeSelect", "pos": V(-2000, 500, 200),
         "note": "Bot mode: Goalie (guards goal) / Striker (takes shots at you) / Mirror (copies your moves delayed)"},
    ]

    for elem in bot_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed practice bot (3 elements)")

# ===========================================================================
# 6. STATS TRACKER - Training session stats
# ===========================================================================
def build_stats_tracker():
    log("--- Section 6: Stats Tracker ---")

    stats = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(-2500, 0, 100))
    stats.set_actor_label("Train_StatsBoard")
    stats.set_actor_scale3d(V(3, 0.5, 3))
    stats.tags = [
        "Training stats board (UMG render target):",
        "Session stats: time spent, balls hit, goals scored, accuracy %",
        "Best records: fastest goal, highest accuracy, longest streak",
        "Hit force chart: bar graph of your hit forces over time",
        "Comparison: your stats vs average ranked player",
        "Reset stats button",
    ]

    log("  Placed stats tracker board")

# ===========================================================================
# 7. TUTORIAL SEQUENCE - New player walkthrough
# ===========================================================================
def build_tutorial():
    log("--- Section 7: Tutorial Sequence ---")

    tutorial_steps = [
        {"name": "Tutorial_Step1_Move",    "pos": V(-3000, -1000, 100),
         "note": "Step 1: MOVEMENT. 'Use your thumbstick to move. Look around with your head.' Arrow guides on floor."},
        {"name": "Tutorial_Step2_Hit",     "pos": V(-3000, -500, 100),
         "note": "Step 2: HIT THE BALL. 'Swing your hand at the ball to hit it. Faster swing = more force.' Ball on pedestal."},
        {"name": "Tutorial_Step3_Goal",    "pos": V(-3000, 0, 100),
         "note": "Step 3: SCORE A GOAL. 'Hit the ball into the glowing goal.' Goal highlighted with particle guide."},
        {"name": "Tutorial_Step4_Boost",   "pos": V(-3000, 500, 100),
         "note": "Step 4: BOOST PADS. 'Roll over boost pads for speed bursts.' Boost pad with arrow trail."},
        {"name": "Tutorial_Step5_Defense", "pos": V(-3000, 1000, 100),
         "note": "Step 5: DEFEND. 'Block shots by positioning yourself in front of the goal.' Bot shoots at your goal."},
        {"name": "Tutorial_Complete",      "pos": V(-3000, 1500, 100),
         "note": "TUTORIAL COMPLETE. 'You are ready to drift!' Portal to queue terminal."},
    ]

    for step in tutorial_steps:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, step["pos"])
        a.set_actor_label(step["name"])
        a.tags = [step["note"]]

    log(f"  Placed tutorial sequence ({len(tutorial_steps)} steps)")

# ===========================================================================
# 8. TRAINING AMBIENCE
# ===========================================================================
def build_training_ambience():
    log("--- Section 8: Training Ambience ---")

    amb_elements = [
        {"name": "Train_Light_Main",   "pos": V(0, 0, 750),   "note": "Main overhead light, clean white, brighter than comp arena"},
        {"name": "Train_Light_Goals",  "pos": V(0, 0, 400),   "note": "Goal accent lights, blue on A side, red on B side"},
        {"name": "Train_Music",        "pos": V(0, 0, 0),     "note": "Training music loop, chill/focus ambient, lower energy than match music"},
        {"name": "Train_HitSounds",    "pos": V(0, 0, 0),     "note": "Audio: satisfying hit sounds, target ding, goal chime, accuracy combo beeps"},
        {"name": "Train_ExitPortal",   "pos": V(-3500, 0, 0), "note": "Portal back to Station hub"},
    ]

    for elem in amb_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log(f"  Placed training ambience ({len(amb_elements)} elements)")

# ===========================================================================
# MAIN
# ===========================================================================
def main():
    log("=" * 60)
    log("BUILDING TRAINING ROOM - Null Meridian Comp Build")
    log("=" * 60)

    build_training_arena()   # 1. Arena shell
    build_ball_launcher()    # 2. Ball launchers
    build_target_wall()      # 3. Target wall
    build_boost_course()     # 4. Boost pad course
    build_practice_bot()     # 5. Practice bot
    build_stats_tracker()    # 6. Stats tracker
    build_tutorial()         # 7. Tutorial
    build_training_ambience()# 8. Ambience

    log("=" * 60)
    log("TRAINING BUILD COMPLETE")
    log("Total sections: 8")
    log("Save this level as: TrainingRoom")
    log("=" * 60)

main()
