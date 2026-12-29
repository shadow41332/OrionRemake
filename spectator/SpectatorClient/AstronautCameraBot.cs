using UnityEngine;
using UnityEngine.Rendering;

namespace GameSpectator
{
    /// <summary>
    /// Builds a small astronaut-style camera robot entirely from Unity primitives at runtime
    /// (helmet, gold visor, camera lens, backpack, thrusters, blinking antenna light).
    /// No models, textures or prefabs are needed. Shared meshes, no colliders, no shadows.
    /// V toggles between first person (robot hidden) and a chase view that shows the robot.
    /// </summary>
    [DisallowMultipleComponent]
    public class AstronautCameraBot : MonoBehaviour
    {
        public Camera cam;
        public SpectatorCameraController controller;

        [Tooltip("Start in the chase view so the robot is visible.")]
        public bool thirdPerson;
        public Vector3 chaseOffset = new Vector3(0f, 0.6f, -2.8f);
        public float chasePitch = 10f;
        public float scale = 1f;

        Transform visual;
        Transform glowL;
        Transform glowR;
        Renderer tipRenderer;
        Material[] materials;

        static Mesh sphereMesh;
        static Mesh cubeMesh;
        static Mesh cylinderMesh;
        static Material baseMaterial;

        void Awake()
        {
            BuildVisual();
            ApplyView();
        }

        void OnDestroy()
        {
            if (materials == null) return;
            for (int i = 0; i < materials.Length; i++)
                if (materials[i] != null) Destroy(materials[i]);
        }

        void LateUpdate()
        {
            if (SpectatorInput.ToggleViewPressed())
            {
                thirdPerson = !thirdPerson;
                ApplyView();
            }

            float dt = Time.unscaledDeltaTime;

            if (cam != null)
            {
                Transform ct = cam.transform;
                Vector3 targetPos = thirdPerson ? chaseOffset * scale : Vector3.zero;
                Quaternion targetRot = Quaternion.Euler(thirdPerson ? chasePitch : 0f, 0f, 0f);
                float k = 1f - Mathf.Exp(-12f * dt);
                ct.localPosition = Vector3.Lerp(ct.localPosition, targetPos, k);
                ct.localRotation = Quaternion.Slerp(ct.localRotation, targetRot, k);
            }

            if (!thirdPerson || visual == null) return;   // nothing to animate while hidden

            Vector3 world = controller != null ? controller.Velocity : Vector3.zero;
            Vector3 local = transform.InverseTransformDirection(world);

            // Hover bob + lean into the direction of travel.
            float bob = Mathf.Sin(Time.unscaledTime * 1.7f) * 0.025f;
            visual.localPosition = new Vector3(0f, bob, 0f);

            Quaternion lean = Quaternion.Euler(
                Mathf.Clamp(local.z * 1.5f, -14f, 14f),
                0f,
                Mathf.Clamp(-local.x * 2f, -18f, 18f));
            visual.localRotation = Quaternion.Slerp(visual.localRotation, lean, 1f - Mathf.Exp(-8f * dt));

            // Thruster glow grows with speed.
            float g = 0.05f + Mathf.Clamp01(world.magnitude / 20f) * 0.12f;
            Vector3 gs = new Vector3(g, g, g);
            glowL.localScale = gs;
            glowR.localScale = gs;

            // Antenna light blinks once a second.
            tipRenderer.enabled = (Time.unscaledTime % 1f) < 0.6f;
        }

        void ApplyView()
        {
            if (visual != null) visual.gameObject.SetActive(thirdPerson);
        }

        // ------------------------------------------------------------------ build

        void BuildVisual()
        {
            CacheMeshes();

            var root = new GameObject("AstronautBot");
            visual = root.transform;
            visual.SetParent(transform, false);
            visual.localScale = Vector3.one * scale;

            Material suit = Mat(new Color(0.93f, 0.94f, 0.96f), 0.55f, 0.0f);
            Material grey = Mat(new Color(0.62f, 0.64f, 0.68f), 0.40f, 0.4f);
            Material dark = Mat(new Color(0.08f, 0.09f, 0.11f), 0.50f, 0.3f);
            Material gold = Mat(new Color(0.95f, 0.72f, 0.25f), 0.95f, 0.9f);
            Material lens = Mat(new Color(0.02f, 0.05f, 0.12f), 1.00f, 0.8f);
            Material orange = Mat(new Color(1.00f, 0.45f, 0.08f), 0.40f, 0.0f);
            Material red = Mat(new Color(1.00f, 0.05f, 0.05f), 0.20f, 0.0f);
            materials = new[] { suit, grey, dark, gold, lens, orange, red };

            // Head: helmet, gold visor, camera lens (forward is +Z).
            Part("Helmet", sphereMesh, suit, new Vector3(0f, 0f, 0f), new Vector3(0.52f, 0.50f, 0.52f), Vector3.zero);
            Part("Visor", sphereMesh, gold, new Vector3(0f, 0f, 0.17f), new Vector3(0.40f, 0.30f, 0.30f), Vector3.zero);
            Part("LensRing", cylinderMesh, dark, new Vector3(0f, 0f, 0.33f), new Vector3(0.17f, 0.03f, 0.17f), new Vector3(90f, 0f, 0f));
            Part("LensGlass", sphereMesh, lens, new Vector3(0f, 0f, 0.355f), new Vector3(0.12f, 0.12f, 0.06f), Vector3.zero);

            // Side pods + antenna with blinking light.
            Part("EarL", cylinderMesh, grey, new Vector3(-0.27f, 0f, 0f), new Vector3(0.17f, 0.03f, 0.17f), new Vector3(0f, 0f, 90f));
            Part("EarR", cylinderMesh, grey, new Vector3(0.27f, 0f, 0f), new Vector3(0.17f, 0.03f, 0.17f), new Vector3(0f, 0f, 90f));
            Part("Antenna", cylinderMesh, grey, new Vector3(0.14f, 0.30f, -0.08f), new Vector3(0.016f, 0.12f, 0.016f), Vector3.zero);
            Transform tip = Part("AntennaTip", sphereMesh, red, new Vector3(0.14f, 0.43f, -0.08f), new Vector3(0.06f, 0.06f, 0.06f), Vector3.zero);
            tipRenderer = tip.GetComponent<Renderer>();

            // Body.
            Part("Neck", cylinderMesh, grey, new Vector3(0f, -0.25f, 0f), new Vector3(0.38f, 0.025f, 0.38f), Vector3.zero);
            Part("Torso", sphereMesh, suit, new Vector3(0f, -0.46f, 0f), new Vector3(0.42f, 0.34f, 0.34f), Vector3.zero);
            Part("ChestPanel", cubeMesh, dark, new Vector3(0f, -0.44f, 0.16f), new Vector3(0.16f, 0.10f, 0.04f), Vector3.zero);
            Part("Backpack", cubeMesh, grey, new Vector3(0f, -0.40f, -0.26f), new Vector3(0.34f, 0.40f, 0.16f), Vector3.zero);
            Part("BackpackBand", cubeMesh, orange, new Vector3(0f, -0.22f, -0.345f), new Vector3(0.35f, 0.05f, 0.02f), Vector3.zero);

            // Thrusters.
            Part("ThrusterL", cylinderMesh, dark, new Vector3(-0.09f, -0.66f, -0.26f), new Vector3(0.09f, 0.06f, 0.09f), Vector3.zero);
            Part("ThrusterR", cylinderMesh, dark, new Vector3(0.09f, -0.66f, -0.26f), new Vector3(0.09f, 0.06f, 0.09f), Vector3.zero);
            glowL = Part("GlowL", sphereMesh, orange, new Vector3(-0.09f, -0.74f, -0.26f), new Vector3(0.08f, 0.08f, 0.08f), Vector3.zero);
            glowR = Part("GlowR", sphereMesh, orange, new Vector3(0.09f, -0.74f, -0.26f), new Vector3(0.08f, 0.08f, 0.08f), Vector3.zero);
        }

        Transform Part(string partName, Mesh mesh, Material mat, Vector3 pos, Vector3 partScale, Vector3 euler)
        {
            var go = new GameObject(partName);
            Transform t = go.transform;
            t.SetParent(visual, false);
            t.localPosition = pos;
            t.localEulerAngles = euler;
            t.localScale = partScale;

            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = mat;
            r.shadowCastingMode = ShadowCastingMode.Off;
            r.receiveShadows = false;
            r.lightProbeUsage = LightProbeUsage.Off;
            r.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return t;
        }

        static Material Mat(Color c, float smoothness, float metallic)
        {
            Material m;
            if (baseMaterial != null && baseMaterial.shader != null && baseMaterial.shader.isSupported)
                m = new Material(baseMaterial);                      // inherits the project's pipeline (Built-in / URP / HDRP)
            else
                m = new Material(Shader.Find("Sprites/Default"));    // always-included fallback

            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
            if (m.HasProperty("_Color")) m.SetColor("_Color", c);
            if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", smoothness);
            if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", smoothness);
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", metallic);
            return m;
        }

        static void CacheMeshes()
        {
            if (sphereMesh != null && cubeMesh != null && cylinderMesh != null && baseMaterial != null) return;
            sphereMesh = Grab(PrimitiveType.Sphere, true);
            cubeMesh = Grab(PrimitiveType.Cube, false);
            cylinderMesh = Grab(PrimitiveType.Cylinder, false);
        }

        static Mesh Grab(PrimitiveType type, bool takeMaterial)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.SetActive(false);
            Mesh m = go.GetComponent<MeshFilter>().sharedMesh;
            if (takeMaterial) baseMaterial = go.GetComponent<MeshRenderer>().sharedMaterial;
            Destroy(go);
            return m;
        }
    }
}
