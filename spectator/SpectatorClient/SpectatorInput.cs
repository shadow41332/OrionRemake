using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace GameSpectator
{
    /// <summary>
    /// Every keyboard / mouse read lives here so the rest of the client works with the
    /// old Input Manager, the new Input System package, or "Both" in Player Settings.
    /// </summary>
    public static class SpectatorInput
    {
#if ENABLE_INPUT_SYSTEM
        // ---------- New Input System ----------
        public static Vector3 Move()
        {
            var k = Keyboard.current;
            if (k == null) return Vector3.zero;
            return new Vector3(
                (k.dKey.isPressed ? 1f : 0f) - (k.aKey.isPressed ? 1f : 0f),   // A / D  : left / right
                (k.eKey.isPressed ? 1f : 0f) - (k.qKey.isPressed ? 1f : 0f),   // Q / E  : down / up
                (k.wKey.isPressed ? 1f : 0f) - (k.sKey.isPressed ? 1f : 0f));  // W / S  : forward / back
        }

        public static bool Boost() { var k = Keyboard.current; return k != null && k.leftShiftKey.isPressed; }
        public static bool Slow() { var k = Keyboard.current; return k != null && k.leftCtrlKey.isPressed; }
        public static bool LookHeld() { var m = Mouse.current; return m != null && m.rightButton.isPressed; }

        public static Vector2 LookDelta()
        {
            var m = Mouse.current;
            return m == null ? Vector2.zero : m.delta.ReadValue() * 0.1f;
        }

        public static float Scroll()
        {
            var m = Mouse.current;
            return m == null ? 0f : m.scroll.ReadValue().y / 120f;
        }

        public static bool TogglePointerPressed() { var k = Keyboard.current; return k != null && k.tabKey.wasPressedThisFrame; }
        public static bool EscapePressed() { var k = Keyboard.current; return k != null && k.escapeKey.wasPressedThisFrame; }
        public static bool ToggleViewPressed() { var k = Keyboard.current; return k != null && k.vKey.wasPressedThisFrame; }
        public static bool ToggleHudPressed() { var k = Keyboard.current; return k != null && k.hKey.wasPressedThisFrame; }
        public static bool TogglePanelPressed() { var k = Keyboard.current; return k != null && k.f2Key.wasPressedThisFrame; }
#else
        // ---------- Legacy Input Manager ----------
        static float Axis(KeyCode positive, KeyCode negative)
        {
            return (Input.GetKey(positive) ? 1f : 0f) - (Input.GetKey(negative) ? 1f : 0f);
        }

        public static Vector3 Move()
        {
            // x: A / D (left / right)   y: Q / E (down / up)   z: W / S (forward / back)
            return new Vector3(Axis(KeyCode.D, KeyCode.A), Axis(KeyCode.E, KeyCode.Q), Axis(KeyCode.W, KeyCode.S));
        }

        public static bool Boost() { return Input.GetKey(KeyCode.LeftShift); }
        public static bool Slow() { return Input.GetKey(KeyCode.LeftControl); }
        public static bool LookHeld() { return Input.GetMouseButton(1); }
        public static Vector2 LookDelta() { return new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y")); }
        public static float Scroll() { return Input.mouseScrollDelta.y; }

        public static bool TogglePointerPressed() { return Input.GetKeyDown(KeyCode.Tab); }
        public static bool EscapePressed() { return Input.GetKeyDown(KeyCode.Escape); }
        public static bool ToggleViewPressed() { return Input.GetKeyDown(KeyCode.V); }
        public static bool ToggleHudPressed() { return Input.GetKeyDown(KeyCode.H); }
        public static bool TogglePanelPressed() { return Input.GetKeyDown(KeyCode.F2); }
#endif
    }
}
