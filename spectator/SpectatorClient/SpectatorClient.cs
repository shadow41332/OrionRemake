using UnityEngine;

namespace GameSpectator
{
    /// <summary>
    /// The only component you need to add. Adding it to an empty GameObject automatically adds the
    /// controller, astronaut bot, network, performance governor and HUD (RequireComponent), creates
    /// the camera if you did not assign one, and wires everything together.
    ///
    /// Menu shortcut: Tools > Spectator Client > Add To Current Scene.
    /// </summary>
    [DefaultExecutionOrder(-200)]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(SpectatorCameraController))]
    [RequireComponent(typeof(AstronautCameraBot))]
    [RequireComponent(typeof(SpectatorNetwork))]
    [RequireComponent(typeof(SpectatorPerformance))]
    [RequireComponent(typeof(SpectatorHud))]
    public class SpectatorClient : MonoBehaviour
    {
        [Header("Camera (optional - one is created if empty)")]
        public Camera spectatorCamera;
        [Range(40f, 110f)] public float fieldOfView = 75f;
        [Tooltip("Shorter = faster on weak GPUs. Raise it for big maps.")]
        public float farClip = 250f;

        [Header("Start position (optional)")]
        public Transform spawnPoint;

        public SpectatorCameraController Controller { get; private set; }
        public AstronautCameraBot Bot { get; private set; }
        public SpectatorNetwork Network { get; private set; }
        public SpectatorPerformance Performance { get; private set; }
        public SpectatorHud Hud { get; private set; }

        void Awake()
        {
            Controller = GetComponent<SpectatorCameraController>();
            Bot = GetComponent<AstronautCameraBot>();
            Network = GetComponent<SpectatorNetwork>();
            Performance = GetComponent<SpectatorPerformance>();
            Hud = GetComponent<SpectatorHud>();

            if (spawnPoint != null)
            {
                transform.SetPositionAndRotation(spawnPoint.position, spawnPoint.rotation);
                Controller.ResetLook();
            }

            if (spectatorCamera == null)
            {
                var camObject = new GameObject("SpectatorCamera");
                camObject.tag = "MainCamera";
                spectatorCamera = camObject.AddComponent<Camera>();
            }

            Transform ct = spectatorCamera.transform;
            ct.SetParent(transform, false);
            ct.localPosition = Vector3.zero;
            ct.localRotation = Quaternion.identity;

            spectatorCamera.enabled = true;
            spectatorCamera.fieldOfView = fieldOfView;
            spectatorCamera.nearClipPlane = 0.05f;
            spectatorCamera.farClipPlane = farClip;
            spectatorCamera.allowHDR = false;

            if (spectatorCamera.GetComponent<AudioListener>() == null)
                spectatorCamera.gameObject.AddComponent<AudioListener>();

            DisableOtherListenersAndWarnAboutCameras();

            Bot.cam = spectatorCamera;
            Bot.controller = Controller;
            Performance.cam = spectatorCamera;
            Hud.network = Network;
            Hud.performance = Performance;
            Hud.controller = Controller;
        }

        void DisableOtherListenersAndWarnAboutCameras()
        {
#if UNITY_2023_1_OR_NEWER
            AudioListener[] listeners = FindObjectsByType<AudioListener>(FindObjectsSortMode.None);
#else
            AudioListener[] listeners = FindObjectsOfType<AudioListener>();
#endif
            for (int i = 0; i < listeners.Length; i++)
                if (listeners[i].gameObject != spectatorCamera.gameObject) listeners[i].enabled = false;

            Camera[] all = Camera.allCameras;
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i] != spectatorCamera && all[i].targetTexture == null)
                {
                    Debug.LogWarning("[SpectatorClient] Another active camera ('" + all[i].name +
                                     "') renders to the screen. Remove your game's player camera from the spectator scene.", all[i]);
                }
            }
        }
    }
}
