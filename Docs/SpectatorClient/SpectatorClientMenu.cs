#if UNITY_EDITOR
using GameSpectator;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class SpectatorClientMenu
{
    [MenuItem("Tools/Spectator Client/Add To Current Scene")]
    static void AddFromTools() { AddToScene(); }

    [MenuItem("GameObject/Spectator Client", false, 20)]
    static void AddFromHierarchy() { AddToScene(); }

    [MenuItem("Tools/Spectator Client/Setup Help")]
    static void ShowHelp()
    {
        EditorUtility.DisplayDialog(
            "Spectator Client - setup",
            "1. Open a COPY of your map scene. Remove the player rig, player spawner and your game's camera.\n" +
            "2. Tools > Spectator Client > Add To Current Scene.\n" +
            "3. Install Photon PUN 2 if it is not in the project (the networking part compiles automatically once it is).\n" +
            "4. If your game signs in with PlayFab: Project Settings > Player > Scripting Define Symbols, add SPECTATOR_PLAYFAB.\n" +
            "5. Optional: type the room name on the SpectatorNetwork component, or enter it in the in-game panel (F2).\n" +
            "6. Press Play, or File > Build Settings > Windows to make a standalone spectator app.\n\n" +
            "Controls: W/S forward/back, A/D left/right, Q/E down/up, Shift fast, Ctrl slow, wheel speed, " +
            "hold right mouse or Tab to look, V robot view, H hide HUD, F2 room code.",
            "OK");
    }

    static void AddToScene()
    {
#if UNITY_2023_1_OR_NEWER
        SpectatorClient existing = Object.FindFirstObjectByType<SpectatorClient>();
#else
        SpectatorClient existing = Object.FindObjectOfType<SpectatorClient>();
#endif
        if (existing != null)
        {
            Selection.activeGameObject = existing.gameObject;
            EditorGUIUtility.PingObject(existing);
            return;
        }

        var go = new GameObject("SpectatorClient");
        Undo.RegisterCreatedObjectUndo(go, "Add Spectator Client");
        go.AddComponent<SpectatorClient>();   // RequireComponent adds the rest

        SceneView view = SceneView.lastActiveSceneView;
        if (view != null) go.transform.SetPositionAndRotation(view.camera.transform.position, view.camera.transform.rotation);

        Selection.activeGameObject = go;
        EditorSceneManager.MarkSceneDirty(go.scene);
    }
}
#endif
