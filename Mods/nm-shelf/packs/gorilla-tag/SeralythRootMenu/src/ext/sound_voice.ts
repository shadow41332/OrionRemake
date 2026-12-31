// Extension module: Sound Mods, Voice Changers, Sound Library.
//
// Sound Mods (Seralyth Mods/Sound.cs): the "Sound Spam [G]" buttons play Gorilla Tag's built-in
// hand-tap sounds. They work like Seralyth's Sound.SoundSpam: while right grip is held, the sound
// plays at full volume (999999), at most once every 0.1 s. api.playHandTap sends RPC_PlayHandTap
// to everyone in the room, or calls VRRig.PlayHandTapLocal when not in a room — the same two calls
// Sound.SoundSpam makes.
//
// Left unregistered on purpose:
// - Soundboard / Exit Sound Library: Seralyth builds those buttons from .ogg files in a local
//   BepInEx soundboard folder. The Quest port has no soundboard folder or audio-file player.
// - Override Tap Sound: needs Seralyth's Harmony prefix patch on VRRig.PlayHandTap
//   (Patches/Menu/EffectDataPatch.cs) to swap the hand-tap clip for the selected sound.
// - Echo / Glitchy / Laggy Microphone and the four Pitch Microphone changers: Seralyth's voice
//   changers are its own managed Photon Voice audio processors (VoiceManager post-processors and
//   MicPitchShifter) that rewrite raw microphone frames. That managed code cannot be created
//   through the IL2CPP bridge on Quest.
import { ExtApi } from "./api";

export function install(api: ExtApi): void {
    // Sound.SoundSpam: plays only while right grip is held, at most every 0.1 s (one shared delay,
    // like Seralyth's static soundSpamDelay).
    const SPAM_DELAY = 0.1;
    let soundSpamDelay = 0;
    let customSoundId = 0;
    let customSoundCount = 0;
    let sirenToggle = false;

    // GTPlayer.Instance.materialData is the game's list of hand-tap sounds. Random Sound Spam and
    // Custom Sound ID use its Count; if the field is not reachable the code falls back to 339 ids
    // (the highest tap id Seralyth itself uses is 338).
    function soundCount(): number {
        if (customSoundCount > 0) return customSoundCount;
        let n = 0;
        try {
            const gt = api.GTPlayer;
            let list: any = null;
            try {
                list = api.fieldOf(gt, "materialData").value;
            } catch (e1) {
                list = null;
            }
            if (list == null) {
                try {
                    list = api.cm(gt, "get_materialData").invoke();
                } catch (e2) {
                    list = null;
                }
            }
            if (list != null && list.handle != null && !list.handle.isNull()) {
                n = api.cm(list, "get_Count").invoke();
            }
        } catch (e) {
            n = 0;
        }
        if (typeof n === "number" && n > 0) customSoundCount = n;
        return customSoundCount;
    }

    function randomSoundId(): number {
        const count = soundCount();
        if (count > 0) return Math.floor(Math.random() * count);
        return Math.floor(Math.random() * 339);
    }

    function spamTick(pick: () => number): void {
        try {
            if (!api.inputs().rightGrab) return;
            const now = api.getTime();
            if (now <= soundSpamDelay) return;
            soundSpamDelay = now + SPAM_DELAY;
            const id = pick();
            if (typeof id === "number" && id >= 0) api.playHandTap(id, false);
        } catch (e) {
            api.logError("sound spam", e);
        }
    }

    function regSpam(key: string, pick: () => number): void {
        api.reg(key, { tick: () => spamTick(pick) });
    }

    function constId(id: number): () => number {
        return () => id;
    }

    // --- Sound Mods: Sound.SoundSpam(id) buttons (fixed sound ids) ---
    // Squeak and Earrape share the same catalog key, Sound.SoundSpam(215), so one handler covers both.
    regSpam("λ:() => Sound.SoundSpam(68)", constId(68)); // Bass
    regSpam("λ:() => Sound.SoundSpam(18)", constId(18)); // Metal
    regSpam("λ:() => Sound.SoundSpam(195)", constId(195)); // Wolf
    regSpam("λ:() => Sound.SoundSpam(236)", constId(236)); // Cat
    regSpam("λ:() => Sound.SoundSpam(83)", constId(83)); // Turkey
    regSpam("λ:() => Sound.SoundSpam(91)", constId(91)); // Frog
    regSpam("λ:() => Sound.SoundSpam(191)", constId(191)); // Bee
    regSpam("λ:() => Sound.SoundSpam(215)", constId(215)); // Squeak + Earrape
    regSpam("λ:() => Sound.SoundSpam(336)", constId(336)); // Okay
    regSpam("λ:() => Sound.SoundSpam(337)", constId(337)); // Scream
    regSpam("λ:() => Sound.SoundSpam(338)", constId(338)); // Slap
    regSpam("λ:() => Sound.SoundSpam(244)", constId(244)); // Ding
    regSpam("λ:() => Sound.SoundSpam(213)", constId(213)); // Big Crystal
    regSpam("λ:() => Sound.SoundSpam(248)", constId(248)); // Pan
    regSpam("λ:() => Sound.SoundSpam(203)", constId(203)); // AK-47
    regSpam("λ:() => Sound.SoundSpam(148)", constId(148)); // Tick

    // Piano Sound Spam: Sound.SoundSpam(Random.Range(295, 307)) -> 295..306 (Random.Range int max is exclusive).
    regSpam("λ:() => Sound.SoundSpam(Random.Range(295, 307))", () => 295 + Math.floor(Math.random() * 12));

    // Jmancurly Sound Spam: Sound.SoundSpam(Random.Range(336, 338)) -> 336 or 337.
    regSpam("Sound.JmancurlySoundSpam", () => 336 + Math.floor(Math.random() * 2));

    // Random Sound Spam: Sound.SoundSpam(Random.Range(0, materialData.Count)).
    regSpam("Sound.RandomSoundSpam", randomSoundId);

    // Crystal Sound Spam: Seralyth picks between Random.Range(40, 54) and Random.Range(214, 221) with
    // Random.Range(0, 1); for ints that always returns 0, so the real sound is always 40..53.
    regSpam("Sound.CrystalSoundSpam", () => 40 + Math.floor(Math.random() * 14));

    // Siren Sound Spam: alternates the two siren taps (48 and 50) on every 0.1 s sound step.
    api.reg("Sound.SirenSoundSpam", {
        tick: () =>
            spamTick(() => {
                sirenToggle = !sirenToggle;
                return sirenToggle ? 48 : 50;
            }),
    });

    // --- Custom Sound ID [inc] + Custom Sound Spam ---
    // Seralyth's ButtonHelper lists "0".."materialData.Count - 1" and stores the pick in Sound.soundId;
    // Custom Sound Spam plays that id while grip is held.
    function customSoundLimit(): number {
        const count = soundCount();
        return count > 0 ? count : 339;
    }

    api.reg("Custom Sound ID", {
        cycle: (dir: number) => {
            const limit = customSoundLimit();
            customSoundId = (((customSoundId + dir) % limit) + limit) % limit;
        },
        text: () => String(customSoundId),
    });
    regSpam("Sound.CustomSoundSpam", () => customSoundId);
}
