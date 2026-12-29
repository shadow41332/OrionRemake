using UnityEngine;

namespace GameSpectator
{
    /// <summary>
    /// Keeps the spectator light on laptops and mid-range PCs:
    ///  - caps the frame rate (less heat / fan noise / battery drain)
    ///  - drops to a few FPS while the window is in the background (networking keeps running)
    ///  - turns off physics simulation (a spectator never needs it)
    ///  - adaptive quality: steps resolution scale, LOD bias, shadow distance and pixel lights down
    ///    when frame time misses the target, and back up when there is headroom.
    /// It never raises quality above what your project's Quality settings already specify.
    /// </summary>
    [DisallowMultipleComponent]
    public class SpectatorPerformance : MonoBehaviour
    {
        [Header("Frame rate")]
        public int targetFrameRate = 60;
        [Tooltip("Frame rate while the window is not focused.")]
        public int backgroundFrameRate = 10;
        [Tooltip("Off = capped by targetFrameRate (lowest power). On = follow the monitor refresh rate.")]
        public bool vSync = false;

        [Header("Savings")]
        public bool disablePhysics = true;
        public bool adaptiveQuality = true;
        [Range(0, 3)] public int startQuality = 3;

        [HideInInspector] public Camera cam;

        public int QualityLevel { get; private set; }
        public float FrameMs { get; private set; }

        // Tier 0 = lowest, 3 = your project's own settings.
        static readonly float[] ScaleTier = { 0.60f, 0.75f, 0.90f, 1.00f };
        static readonly float[] LodTier = { 0.50f, 0.75f, 1.00f, 1.00f };
        static readonly float[] ShadowTier = { 0.00f, 0.30f, 0.60f, 1.00f };
        static readonly int[] LightTier = { 0, 1, 2, int.MaxValue };

        float origLodBias;
        float origShadowDistance;
        int origPixelLights;

        float ema;
        float nextCheck;
        float lastChange;
        int drops;
        bool hasFocus = true;

        void Awake()
        {
            Application.runInBackground = true;   // keep the network connection alive when alt-tabbed
            QualitySettings.vSyncCount = vSync ? 1 : 0;
            Application.targetFrameRate = vSync ? -1 : targetFrameRate;

            origLodBias = QualitySettings.lodBias;
            origShadowDistance = QualitySettings.shadowDistance;
            origPixelLights = QualitySettings.pixelLightCount;

            if (disablePhysics)
            {
#if UNITY_2022_2_OR_NEWER
                Physics.simulationMode = SimulationMode.Script;
#else
                Physics.autoSimulation = false;
#endif
            }
        }

        void Start()
        {
            ApplyTier(startQuality);
        }

        void OnDestroy()
        {
            QualitySettings.lodBias = origLodBias;
            QualitySettings.shadowDistance = origShadowDistance;
            QualitySettings.pixelLightCount = origPixelLights;
            ScalableBufferManager.ResizeBuffers(1f, 1f);
        }

        void OnApplicationFocus(bool focus)
        {
            hasFocus = focus;
            if (!vSync) Application.targetFrameRate = focus ? targetFrameRate : backgroundFrameRate;
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            if (dt <= 0f) return;

            ema = ema <= 0f ? dt : Mathf.Lerp(ema, dt, 0.05f);
            FrameMs = ema * 1000f;

            if (!adaptiveQuality || !hasFocus) return;
            float now = Time.unscaledTime;
            if (now < 5f || now < nextCheck) return;   // ignore loading hitches, check every 2 s
            nextCheck = now + 2f;

            float budget = 1f / Mathf.Max(20, targetFrameRate);

            if (ema > budget * 1.25f && QualityLevel > 0)
            {
                ApplyTier(QualityLevel - 1);
                drops++;
                lastChange = now;
                ema = 0f;
            }
            else if (ema < budget * 1.08f && QualityLevel < startQuality
                     && now - lastChange > Mathf.Min(120f, 12f * (1 + drops)))
            {
                ApplyTier(QualityLevel + 1);
                lastChange = now;
                ema = 0f;
            }
        }

        void ApplyTier(int level)
        {
            level = Mathf.Clamp(level, 0, ScaleTier.Length - 1);
            QualityLevel = level;

            QualitySettings.lodBias = origLodBias * LodTier[level];
            QualitySettings.shadowDistance = origShadowDistance * ShadowTier[level];
            QualitySettings.pixelLightCount = Mathf.Min(origPixelLights, LightTier[level]);

            // Dynamic resolution only takes effect on platforms / pipelines that support it
            // (DX12, Vulkan, Metal; URP with Dynamic Resolution enabled). Elsewhere it is a no-op.
            if (cam != null) cam.allowDynamicResolution = true;
            ScalableBufferManager.ResizeBuffers(ScaleTier[level], ScaleTier[level]);
        }
    }
}
