using UnityEngine;

namespace GameSpectator
{
    /// <summary>
    /// Free-fly spectator movement.
    ///   W / S : forward / back          A / D : left / right
    ///   Q / E : down / up               Shift : fast      Ctrl : slow     Wheel : change speed
    ///   Hold right mouse button (or press Tab to lock the cursor) to look around.
    /// Uses unscaled time, so it keeps working if the game sets Time.timeScale to 0.
    /// </summary>
    [DisallowMultipleComponent]
    public class SpectatorCameraController : MonoBehaviour
    {
        [Header("Movement")]
        [Tooltip("Base speed in meters per second. The mouse wheel changes it at runtime.")]
        public float moveSpeed = 6f;
        public float boostMultiplier = 3f;
        public float slowMultiplier = 0.25f;
        public float minSpeed = 0.5f;
        public float maxSpeed = 80f;
        [Tooltip("Higher = snappier, lower = floatier.")]
        public float responsiveness = 10f;

        [Header("Look")]
        public float lookSensitivity = 1.5f;
        public float maxPitch = 89f;
        public bool invertY;

        /// <summary>Current velocity in world space (used by the astronaut bot for tilting / thrusters).</summary>
        public Vector3 Velocity { get; private set; }

        float yaw;
        float pitch;
        bool stickyLook;
        bool cursorLocked;

        void OnEnable() { ResetLook(); }
        void OnDisable() { ApplyCursor(false); }

        /// <summary>Call after teleporting / rotating the rig from code.</summary>
        public void ResetLook()
        {
            Vector3 e = transform.eulerAngles;
            yaw = e.y;
            pitch = e.x > 180f ? e.x - 360f : e.x;
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            bool typing = SpectatorHud.TextInputActive;

            if (!typing)
            {
                if (SpectatorInput.TogglePointerPressed()) stickyLook = !stickyLook;
                if (SpectatorInput.EscapePressed()) stickyLook = false;
            }
            if (SpectatorHud.PanelOpen) stickyLook = false;

            bool wantLook = !typing && (stickyLook || SpectatorInput.LookHeld());
            if (wantLook != cursorLocked) ApplyCursor(wantLook);

            if (wantLook)
            {
                Vector2 d = SpectatorInput.LookDelta() * lookSensitivity;
                yaw += d.x;
                pitch = Mathf.Clamp(pitch + (invertY ? d.y : -d.y), -maxPitch, maxPitch);
                transform.rotation = Quaternion.Euler(pitch, yaw, 0f);
            }

            Vector3 input = typing ? Vector3.zero : SpectatorInput.Move();

            if (!typing && !SpectatorHud.PanelOpen)
            {
                float scroll = SpectatorInput.Scroll();
                if (scroll != 0f) moveSpeed = Mathf.Clamp(moveSpeed * (1f + 0.15f * scroll), minSpeed, maxSpeed);
            }

            float speed = moveSpeed;
            if (SpectatorInput.Boost()) speed *= boostMultiplier;
            else if (SpectatorInput.Slow()) speed *= slowMultiplier;

            Vector3 wish = transform.right * input.x + transform.forward * input.z + Vector3.up * input.y;
            if (wish.sqrMagnitude > 1f) wish.Normalize();

            Velocity = Vector3.Lerp(Velocity, wish * speed, 1f - Mathf.Exp(-responsiveness * dt));
            if (Velocity.sqrMagnitude > 0.0001f) transform.position += Velocity * dt;
        }

        void OnApplicationFocus(bool focus)
        {
            if (focus && cursorLocked) Cursor.lockState = CursorLockMode.Locked;
        }

        void ApplyCursor(bool lockIt)
        {
            cursorLocked = lockIt;
            Cursor.lockState = lockIt ? CursorLockMode.Locked : CursorLockMode.None;
            Cursor.visible = !lockIt;
        }
    }
}
