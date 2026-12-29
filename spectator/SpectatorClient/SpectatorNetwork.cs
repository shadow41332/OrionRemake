using System;
using UnityEngine;
#if PHOTON_UNITY_NETWORKING
using Photon.Pun;
using Photon.Realtime;
#endif
#if PHOTON_UNITY_NETWORKING && SPECTATOR_PLAYFAB
using PlayFab;
using PlayFab.ClientModels;
#endif

namespace GameSpectator
{
    public enum SpectatorConnectionState
    {
        Idle,
        Authenticating,
        Connecting,
        Connected,      // on the master server, not in a room yet
        JoiningRoom,
        InRoom,
        Disconnected,
        Failed
    }

    /// <summary>
    /// Connects to your game servers and joins a room as a silent observer.
    /// Uses Photon PUN 2 (compiles automatically when PUN 2 is in the project, via the
    /// PHOTON_UNITY_NETWORKING define). Optional PlayFab login is enabled by adding the
    /// scripting define SPECTATOR_PLAYFAB.
    /// The spectator never instantiates anything and sends no gameplay data.
    /// It tags itself with the custom player property "spectator" so your game code can ignore it.
    /// </summary>
#if PHOTON_UNITY_NETWORKING
    public class SpectatorNetwork : MonoBehaviourPunCallbacks
#else
    public class SpectatorNetwork : MonoBehaviour
#endif
    {
        public const string SpectatorPropertyKey = "spectator";

#if PHOTON_UNITY_NETWORKING
        public const bool NetworkAvailable = true;
#else
        public const bool NetworkAvailable = false;
#endif

        [Header("Connection")]
        public bool autoConnect = true;
        public bool autoReconnect = true;
        public float retryDelay = 3f;
        [Tooltip("Must match the PhotonNetwork.GameVersion your game uses. Leave empty to keep the project default.")]
        public string gameVersion = "";
        [Tooltip("Optional region code (us, usw, eu, asia...). Leave empty to use PhotonServerSettings.")]
        public string fixedRegion = "";
        [Tooltip("Optional. Leave empty to use the App Id in PhotonServerSettings.")]
        public string photonAppIdOverride = "";
        public string spectatorNickname = "SPECTATOR";

        [Header("Room")]
        [Tooltip("Room name / code to watch. Leave empty to type it into the in-game panel (F2).")]
        public string roomName = "";
        [Tooltip("If the room name is empty, join any random room instead of waiting for a code.")]
        public bool joinRandomIfBlank = false;

        [Header("PlayFab (only used when SPECTATOR_PLAYFAB is defined)")]
        [Tooltip("Leave empty to use a per-device id.")]
        public string playFabCustomId = "";
        public bool playFabCreateAccount = true;

        public event Action<SpectatorConnectionState, string> StatusChanged;

        public SpectatorConnectionState State { get; private set; }
        public string Status { get; private set; }
        public int PlayerCount { get; private set; }
        public string CurrentRoom { get; private set; }

        public int PingMs
        {
            get
            {
#if PHOTON_UNITY_NETWORKING
                return PhotonNetwork.IsConnected ? PhotonNetwork.GetPing() : 0;
#else
                return 0;
#endif
            }
        }

        bool userDisconnected;

        void Awake()
        {
            State = SpectatorConnectionState.Idle;
            Status = "Not connected";
            CurrentRoom = "-";
        }

        void Start()
        {
            if (autoConnect) Connect();
        }

        void OnApplicationQuit()
        {
            userDisconnected = true;
#if PHOTON_UNITY_NETWORKING
            if (PhotonNetwork.IsConnected) PhotonNetwork.Disconnect();
#endif
        }

        // ------------------------------------------------------------ public API

        public void Connect()
        {
            userDisconnected = false;
            CancelInvoke();
#if PHOTON_UNITY_NETWORKING
            if (PhotonNetwork.IsConnected)
            {
                if (!PhotonNetwork.InRoom && PhotonNetwork.IsConnectedAndReady) JoinTarget();
                return;
            }
#if SPECTATOR_PLAYFAB
            BeginPlayFabLogin();
#else
            ConnectPhoton();
#endif
#else
            SetState(SpectatorConnectionState.Failed,
                "Photon PUN 2 not found. Install it (see README) or hook your own netcode into SpectatorNetwork.cs. Free-fly still works.");
#endif
        }

        public void Disconnect()
        {
            userDisconnected = true;
            CancelInvoke();
#if PHOTON_UNITY_NETWORKING
            if (PhotonNetwork.IsConnected) PhotonNetwork.Disconnect();
            else SetState(SpectatorConnectionState.Disconnected, "Disconnected.");
#endif
        }

        /// <summary>Watch a different room (leaves the current one first).</summary>
        public void SwitchRoom(string newRoom)
        {
            roomName = newRoom == null ? "" : newRoom;
            CancelInvoke(nameof(RetryJoin));
#if PHOTON_UNITY_NETWORKING
            if (PhotonNetwork.InRoom)
            {
                PhotonNetwork.LeaveRoom();   // OnConnectedToMaster fires afterwards and joins the new target
                return;
            }
            if (PhotonNetwork.IsConnectedAndReady) JoinTarget();
            else Connect();
#else
            Connect();
#endif
        }

        // ------------------------------------------------------------ internals

        void SetState(SpectatorConnectionState s, string text)
        {
            State = s;
            Status = text;
            Action<SpectatorConnectionState, string> handler = StatusChanged;
            if (handler != null) handler(s, text);
        }

        void RetryJoin()
        {
#if PHOTON_UNITY_NETWORKING
            if (!userDisconnected && PhotonNetwork.IsConnectedAndReady && !PhotonNetwork.InRoom) JoinTarget();
#endif
        }

#if PHOTON_UNITY_NETWORKING
        string ResolveAppId()
        {
            if (!string.IsNullOrEmpty(photonAppIdOverride)) return photonAppIdOverride;
            return PhotonNetwork.PhotonServerSettings.AppSettings.AppIdRealtime;
        }

        void ConnectPhoton()
        {
            SetState(SpectatorConnectionState.Connecting, "Connecting to game servers...");

            PhotonNetwork.AutomaticallySyncScene = false;
            PhotonNetwork.NickName = spectatorNickname;
            if (!string.IsNullOrEmpty(gameVersion)) PhotonNetwork.GameVersion = gameVersion;
            PhotonNetwork.SendRate = 4;   // spectator sends nothing; keep the send loop cheap

            bool started;
            if (string.IsNullOrEmpty(photonAppIdOverride) && string.IsNullOrEmpty(fixedRegion))
            {
                started = PhotonNetwork.ConnectUsingSettings();
            }
            else
            {
                // Work on a copy so we never edit your PhotonServerSettings asset.
                AppSettings s = PhotonNetwork.PhotonServerSettings.AppSettings.CopyTo(new AppSettings());
                if (!string.IsNullOrEmpty(photonAppIdOverride)) s.AppIdRealtime = photonAppIdOverride;
                if (!string.IsNullOrEmpty(fixedRegion)) s.FixedRegion = fixedRegion;
                started = PhotonNetwork.ConnectUsingSettings(s);
            }

            if (!started)
                SetState(SpectatorConnectionState.Failed, "Could not start the connection. Check the App Id in PhotonServerSettings.");
        }

        void JoinTarget()
        {
            string target = roomName == null ? "" : roomName.Trim();
            if (target.Length == 0)
            {
                if (!joinRandomIfBlank)
                {
                    SetState(SpectatorConnectionState.Connected, "Connected. Enter a room code to watch (F2).");
                    return;
                }
                SetState(SpectatorConnectionState.JoiningRoom, "Joining a random room...");
                PhotonNetwork.JoinRandomRoom();
                return;
            }
            SetState(SpectatorConnectionState.JoiningRoom, "Joining room " + target + "...");
            PhotonNetwork.JoinRoom(target);
        }

        void RecountPlayers()
        {
            int n = 0;
            if (PhotonNetwork.InRoom)
            {
                Player[] list = PhotonNetwork.PlayerList;
                for (int i = 0; i < list.Length; i++)
                {
                    var props = list[i].CustomProperties;
                    if (props == null || !props.ContainsKey(SpectatorPropertyKey)) n++;   // spectators are not counted
                }
            }
            PlayerCount = n;
        }

        void HandleJoinFailure(short code, string message)
        {
            string why = code == 32765 ? "room is full"
                       : code == 32758 ? "room not found"
                       : code == 32764 ? "room is closed"
                       : message;
            SetState(SpectatorConnectionState.Connected, "Could not join: " + why + ". Retrying...");
            if (!userDisconnected) Invoke(nameof(RetryJoin), retryDelay);
        }

        // ---- Photon callbacks ----

        public override void OnConnectedToMaster()
        {
            if (userDisconnected) return;
            JoinTarget();
        }

        public override void OnJoinedRoom()
        {
            CurrentRoom = PhotonNetwork.CurrentRoom.Name;
            PhotonNetwork.LocalPlayer.SetCustomProperties(
                new ExitGames.Client.Photon.Hashtable { { SpectatorPropertyKey, true } });
            RecountPlayers();
            SetState(SpectatorConnectionState.InRoom, "Watching room " + CurrentRoom);
        }

        public override void OnLeftRoom()
        {
            CurrentRoom = "-";
            PlayerCount = 0;
            if (!userDisconnected) SetState(SpectatorConnectionState.Connecting, "Switching room...");
        }

        public override void OnJoinRoomFailed(short returnCode, string message) { HandleJoinFailure(returnCode, message); }
        public override void OnJoinRandomFailed(short returnCode, string message) { HandleJoinFailure(returnCode, message); }

        public override void OnPlayerEnteredRoom(Player newPlayer) { RecountPlayers(); }
        public override void OnPlayerLeftRoom(Player otherPlayer) { RecountPlayers(); }
        public override void OnPlayerPropertiesUpdate(Player targetPlayer, ExitGames.Client.Photon.Hashtable changedProps) { RecountPlayers(); }

        public override void OnCustomAuthenticationFailed(string debugMessage)
        {
            SetState(SpectatorConnectionState.Failed, "Authentication failed: " + debugMessage);
        }

        public override void OnDisconnected(DisconnectCause cause)
        {
            CurrentRoom = "-";
            PlayerCount = 0;

            if (userDisconnected)
            {
                SetState(SpectatorConnectionState.Disconnected, "Disconnected.");
                return;
            }

            bool fatal = cause == DisconnectCause.CustomAuthenticationFailed
                      || cause == DisconnectCause.InvalidAuthentication
                      || cause == DisconnectCause.MaxCcuReached;

            if (autoReconnect && !fatal)
            {
                SetState(SpectatorConnectionState.Disconnected, "Disconnected (" + cause + "). Reconnecting...");
                Invoke(nameof(Connect), retryDelay);
            }
            else
            {
                SetState(fatal ? SpectatorConnectionState.Failed : SpectatorConnectionState.Disconnected,
                         "Disconnected (" + cause + ").");
            }
        }
#endif

#if PHOTON_UNITY_NETWORKING && SPECTATOR_PLAYFAB
        // ---- PlayFab -> Photon custom authentication ----
        string playFabId;

        void BeginPlayFabLogin()
        {
            SetState(SpectatorConnectionState.Authenticating, "Signing in to PlayFab...");
            string id = string.IsNullOrEmpty(playFabCustomId)
                ? "SPECTATOR_" + SystemInfo.deviceUniqueIdentifier
                : playFabCustomId;

            PlayFabClientAPI.LoginWithCustomID(
                new LoginWithCustomIDRequest { CustomId = id, CreateAccount = playFabCreateAccount },
                result =>
                {
                    playFabId = result.PlayFabId;
                    RequestPhotonToken();
                },
                error => SetState(SpectatorConnectionState.Failed, "PlayFab login failed: " + error.GenerateErrorReport()));
        }

        void RequestPhotonToken()
        {
            PlayFabClientAPI.GetPhotonAuthenticationToken(
                new GetPhotonAuthenticationTokenRequest { PhotonApplicationId = ResolveAppId() },
                result =>
                {
                    var auth = new AuthenticationValues { AuthType = CustomAuthenticationType.Custom };
                    auth.AddAuthParameter("username", playFabId);
                    auth.AddAuthParameter("token", result.PhotonCustomAuthenticationToken);
                    PhotonNetwork.AuthValues = auth;
                    ConnectPhoton();
                },
                error => SetState(SpectatorConnectionState.Failed, "PlayFab Photon token failed: " + error.GenerateErrorReport()));
        }
#endif
    }
}
