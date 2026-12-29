using UnityEngine;

namespace GameSpectator
{
    /// <summary>
    /// Lightweight HUD: REC indicator, room / players / ping / FPS, control hints, and a small
    /// panel for typing a room code (opens automatically when you are connected but not in a room;
    /// F2 toggles it; H hides the overlay). The overlay only does work on Repaint events and its
    /// text is rebuilt 4 times a second, so it costs almost nothing.
    /// </summary>
    [DisallowMultipleComponent]
    public class SpectatorHud : MonoBehaviour
    {
        /// <summary>True while the room-code text box has keyboard focus (movement keys are ignored).</summary>
        public static bool TextInputActive { get; private set; }
        /// <summary>True while the room panel is open (cursor stays free).</summary>
        public static bool PanelOpen { get; private set; }

        [HideInInspector] public SpectatorNetwork network;
        [HideInInspector] public SpectatorPerformance performance;
        [HideInInspector] public SpectatorCameraController controller;

        public bool showOverlay = true;
        public bool showControls = true;

        const string RoomFieldName = "roomField";

        GUIStyle label;
        GUIStyle title;
        string roomInput = "";
        string overlayText = "";
        string statusText = "";
        bool panelOpen;
        int pendingPanel = -1;       // -1 none, 0 close, 1 open (applied in Update, never mid-OnGUI)
        float fpsTimer;
        int fpsFrames;
        float fps;

        void Start()
        {
            if (network != null)
            {
                roomInput = network.roomName;
                network.StatusChanged += OnNetworkStatus;
                OnNetworkStatus(network.State, network.Status);
            }
        }

        void OnDestroy()
        {
            if (network != null) network.StatusChanged -= OnNetworkStatus;
            PanelOpen = false;
            TextInputActive = false;
        }

        void OnNetworkStatus(SpectatorConnectionState state, string text)
        {
            statusText = text;
            if (!SpectatorNetwork.NetworkAvailable) return;
            bool wantPanel = state == SpectatorConnectionState.Connected
                          || state == SpectatorConnectionState.Failed
                          || state == SpectatorConnectionState.Disconnected;
            pendingPanel = wantPanel ? 1 : 0;
        }

        void SetPanel(bool open)
        {
            panelOpen = open;
            PanelOpen = open;
            if (!open) TextInputActive = false;
        }

        void Update()
        {
            if (SpectatorInput.ToggleHudPressed() && !TextInputActive) showOverlay = !showOverlay;
            if (SpectatorNetwork.NetworkAvailable && SpectatorInput.TogglePanelPressed()) pendingPanel = panelOpen ? 0 : 1;

            if (pendingPanel >= 0)
            {
                SetPanel(pendingPanel == 1);
                pendingPanel = -1;
            }

            fpsTimer += Time.unscaledDeltaTime;
            fpsFrames++;
            if (fpsTimer >= 0.25f)
            {
                fps = fpsFrames / fpsTimer;
                fpsFrames = 0;
                fpsTimer = 0f;
                RebuildText();
            }
        }

        void RebuildText()
        {
            string room = network != null ? network.CurrentRoom : "-";
            int players = network != null ? network.PlayerCount : 0;
            int ping = network != null ? network.PingMs : 0;
            int q = performance != null ? performance.QualityLevel : 3;
            float speed = controller != null ? controller.moveSpeed : 0f;
            overlayText = "ROOM " + room + "    PLAYERS " + players + "    PING " + ping + " ms\n"
                        + "FPS " + Mathf.RoundToInt(fps) + "    QUALITY " + q + "/3    SPEED " + speed.ToString("0.0") + "\n"
                        + statusText;
        }

        // ------------------------------------------------------------------ drawing

        void EnsureStyles()
        {
            if (label != null) return;
            label = new GUIStyle(GUI.skin.label);
            label.fontStyle = FontStyle.Bold;
            label.wordWrap = false;
            title = new GUIStyle(GUI.skin.label);
            title.fontStyle = FontStyle.Bold;
            title.alignment = TextAnchor.MiddleCenter;
        }

        void OnGUI()
        {
            EnsureStyles();
            int fs = Mathf.RoundToInt(Mathf.Clamp(Screen.height / 55f, 11f, 22f));
            label.fontSize = fs;
            title.fontSize = fs + 2;

            // The panel needs every event type (clicks, typing). Keep it consistent between Layout and Repaint.
            if (panelOpen) DrawPanel(fs);

            if (!showOverlay || Event.current.type != EventType.Repaint) return;
            DrawOverlay(fs);
        }

        void DrawOverlay(int fs)
        {
            float pad = fs * 0.9f;
            float line = fs * 1.35f;

            // REC light
            bool blink = (Time.unscaledTime % 1.2f) < 0.7f;
            if (blink)
            {
                Color old = GUI.color;
                GUI.color = new Color(1f, 0.1f, 0.1f, 1f);
                GUI.DrawTexture(new Rect(pad, pad + fs * 0.25f, fs * 0.8f, fs * 0.8f), Texture2D.whiteTexture);
                GUI.color = old;
            }
            Text(new Rect(pad + fs * 1.3f, pad, 600f, line), "REC   SPECTATOR CAM", Color.white);
            Text(new Rect(pad, pad + line, 900f, line * 3.2f), overlayText, new Color(0.85f, 0.95f, 1f));

            if (showControls)
            {
                string help = "W/S forward/back   A/D left/right   Q/E down/up   Shift fast   Ctrl slow   Wheel speed\n"
                            + "Hold RMB or Tab: look   V: robot view   H: hide HUD   F2: room code";
                Text(new Rect(pad, Screen.height - pad - line * 2.2f, Screen.width - pad * 2f, line * 2.4f), help, new Color(1f, 1f, 1f, 0.75f));
            }
        }

        void DrawPanel(int fs)
        {
            float w = fs * 24f;
            float h = fs * 12.5f;
            Rect r = new Rect((Screen.width - w) * 0.5f, (Screen.height - h) * 0.5f, w, h);
            GUI.Box(r, GUIContent.none);

            GUILayout.BeginArea(new Rect(r.x + fs, r.y + fs * 0.7f, w - fs * 2f, h - fs * 1.4f));
            GUILayout.Label("WATCH A ROOM", title);
            GUILayout.Space(fs * 0.4f);
            GUILayout.Label("Room code / name", label);

            GUI.SetNextControlName(RoomFieldName);
            roomInput = GUILayout.TextField(roomInput, 40, GUILayout.Height(fs * 1.8f));

            Event e = Event.current;
            bool enterPressed = e.type == EventType.KeyDown
                             && (e.keyCode == KeyCode.Return || e.keyCode == KeyCode.KeypadEnter)
                             && GUI.GetNameOfFocusedControl() == RoomFieldName;

            GUILayout.Space(fs * 0.4f);
            GUILayout.BeginHorizontal();
            bool join = GUILayout.Button("Join", GUILayout.Height(fs * 1.9f));
            bool random = GUILayout.Button("Random room", GUILayout.Height(fs * 1.9f));
            GUILayout.EndHorizontal();

            GUILayout.Space(fs * 0.3f);
            GUILayout.Label(statusText, label);
            GUILayout.EndArea();

            TextInputActive = GUI.GetNameOfFocusedControl() == RoomFieldName;

            if (network == null) return;
            if (enterPressed || join)
            {
                e.Use();
                GUI.FocusControl(null);
                network.joinRandomIfBlank = false;
                network.SwitchRoom(roomInput);
            }
            else if (random)
            {
                GUI.FocusControl(null);
                network.joinRandomIfBlank = true;
                network.SwitchRoom("");
            }
        }

        void Text(Rect rect, string text, Color color)
        {
            Color old = label.normal.textColor;
            label.normal.textColor = new Color(0f, 0f, 0f, 0.85f);
            GUI.Label(new Rect(rect.x + 1.5f, rect.y + 1.5f, rect.width, rect.height), text, label);
            label.normal.textColor = color;
            GUI.Label(rect, text, label);
            label.normal.textColor = old;
        }
    }
}
