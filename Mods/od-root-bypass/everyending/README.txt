EVERY ENDING - a hand menu for Orion Drift (Quest), with movement, colour, teleport and goal explosions
=======================================================================================================

Install with Patchbay: Install local -> this zip, enable "every_ending", Apply.
It replaces the game's pawn (like every pawn mod), so it cannot be loaded together with another pawn mod.

Open / close the menu: click the LEFT thumbstick. The panel floats above your left hand, facing you. A laser runs
from your RIGHT hand; the button under it lights up; squeeze the RIGHT GRIP (or pull the right trigger) to press
it. Tabs down the left side: Move, World, Players, Colour, Fun, Tools, Inspect, Extra, Menu, goalfx (its own
pages), and any other mod that registers. With the panel out of the way, the right trigger does what the Move tab's
top button says: hand dash, head dash, fly while held, aim teleport, grapple, or drop a platform.

Everything runs on your headset only, except your colour, which the game's server shows to everyone. Movement
cheats in public lobbies can still get an account flagged - test in private sessions.

The game's log shows what it does: adb logcat -s UE | grep -E "EveryEnding|goalfx"
Source: https://github.com/Boosterfrank/every-ending
