# Mission Plan: Win and Lose Scenario

Status: **implemented.** Balance values live in `src/missionConfig.ts`.

Differences from the original plan:
- The old endless road grid was removed entirely.
- The hostage vehicle withstands about 3 seconds of cannon fire so the warning can be heeded.
- Weapons are disabled on the flight home.
- Extra debug flag: `?attack=1` brings the first enemy missile early.

Numbers marked *(tune)* are starting values to adjust during playtesting. Keep them together in one config file so they are easy to change. Distances are in world units; the HUD shows 2000 units as 1 km.

---

## 1. Mission flow

1. Training (optional, unchanged, no enemies, no crashing).
2. The jet waits on the airbase runway. The player holds `Space` to throttle up.
3. The game handles liftoff and gear retraction, then hands over control.
4. Overlord briefs the pilot. The hostage convoy starts driving to the helicopter base.
5. The player completes both objectives while a path guides them to the combat zone.
6. Overlord calls the pilot home. Enemy attacks stop and the path leads to the airbase.
7. On entering the landing approach, the game lands the jet automatically.
8. Results screen with a Play Again button.

Mission states: `runway` → `takeoff` → `combat` → `returning` → `landing` → `won`, with `lost` reachable from `combat` (and from `returning` for crashes).

---

## 2. Takeoff (no dedicated key)

- Remove the `F12` / `Enter` / click trigger in `src/TakeoffHud.tsx`.
- Prompt: "Hold SPACE to throttle up."
- Holding `Space` spools the engines, lights the afterburners and accelerates the jet along the runway.
- Releasing `Space` before rotation brakes the jet. If the jet stops far down the runway, reset it to the start after a short pause.
- At rotation speed the game takes over: nose up, liftoff, gear up, climb and level off. `Space` can be released from then on.
- Show a throttle bar and the current step on screen.
- After handover, ignore `Space` until it is released once, so a held key doesn't fire the afterburner immediately.
- Keep the chase camera during the player-controlled roll, so the handover feels continuous.

---

## 3. Combat zone and loop road

### Problem
Convoys drive along endless straight roads and spread apart over time. The "return to combat zone" warning in `src/ReturnGuideLayer.tsx` measures distance to the nearest surviving *enemy* vehicle and ignores the hostage convoy. As convoys drift apart or nearby ones are destroyed, the warning fires while the player is still fighting.

### Design
- A fixed combat zone centered near `(2600, 800)`, inland from the coast.
- One closed, winding loop road inside it, roughly 5000 × 4000 units with a perimeter of about 16000 *(tune)*.
- All 9 enemy convoys drive the same direction around the loop, evenly spaced, at similar speeds.
- The zone boundary is fixed and drawn on both maps.
- The return warning triggers when the player is more than 2500 units outside the boundary *(tune)* and clears on re-entry. The path leads to the nearest enemy convoy on the loop.
- The warning is off during the initial flight in (the inbound path covers that) and during the return to base.

### Implementation notes
- Add a path abstraction in `src/roads.ts`: a sampled spline with `pointAt(distance)`, `length` and `closed`. Convoys, escorts and wreck bypassing use it in place of `Road { axis, index }`.
- Bake the loop and the hostage route into a road-distance texture covering the play area. Use it in `desertWorld.ts`, `thermalGround.ts` and `mapTerrain.ts`, and in `nearRoad()` so buildings, trees and squads stay off the road.
- Remove the old endless road grid inside the play area. Outside it, either drop roads or keep them as scenery only.
- Remove crossing logic from `src/convoys.ts`, since a one-way loop has no crossings. Keep queueing and wreck bypassing, handling the wrap-around at the loop seam.
- Guarantee at least 32 enemy vehicles so the target of 10 is always comfortable.
- Place extra soldier squads inside the zone, enough for at least 150 soldiers within it *(tune)*. Show the same squads in drone view, which currently only has escorts.

---

## 4. Hostage convoy and helicopter base

### Route
- The hostage convoy has its own separate road from the far side of the combat zone to the helicopter base.
- The route runs alongside part of the loop at first, so the player has to be careful, then heads away inland.
- It never crosses the loop, which avoids traffic jams that would stall the timer.
- Journey time: about 10 minutes *(tune)*. Set convoy speed from route length ÷ journey time. Example: 14000 units over 600 s ≈ 23 units/s.
- The convoy starts moving when the briefing ends.

### Helicopter base
- Located inland, around `(14000, 6000)` *(tune)*, well outside the combat zone and away from the airbase.
- Levelled ground cleared of trees, buildings and squads, like the airbase.
- Contents: helipad with an "H" marking, edge lights, a small control hut, fuel drums, sandbag walls, a windsock, a perimeter fence and a gate where the route ends.
- Shown on both maps together with the hostage route.

### Helicopter
- Model: `public/models/helicopter.glb` (Bell UH-1 Huey). It has no built-in animation.
- The main rotor is a separate mesh using the `mainrotor` material. Re-center its pivot on the mast and spin it around the vertical axis.
- The tail rotor appears to be merged into the body mesh. Split those triangles out by position, or hide them and add a simple replacement rotor.
- Add a translucent blur disc at full speed, a blinking beacon, slight body vibration, rotor-wash dust on the ground and a rotor sound that fades with distance.
- Scale it to match the F-22 in fighter view and enlarge it in drone view through `worldScale.ts`.
- The helicopter is not a target.

### Timer and warnings
- The tracker shows "Hostages reach extraction in 6:42".
- Overlord warns at 50%, 75% and 90% of the route.
- If the objectives are completed in time, the timer stops and the hostage convoy halts. Overlord says ground forces have intercepted it.
- If the convoy arrives first, play a short scene: the convoy stops, the helicopter lifts off and flies away, then the defeat screen appears.

---

## 5. Win conditions

Both objectives, followed by a landing at the airbase:

- 50 soldiers killed.
- 10 vehicles destroyed. Vehicles and escorts of the hostage convoy do not count.

Overlord announces each completed objective. Kills in drone view count.

---

## 6. Lose conditions

| Cause | Rule |
| --- | --- |
| Hostages killed | The hostage vehicle is destroyed. Earlier hits only trigger the "Cease fire!" warning. |
| Hostages extracted | The hostage convoy reaches the helicopter base before both objectives are done. |
| Crash | The jet hits terrain, sea, sea rocks, the control tower or other tall airbase structures. |
| Shot down | The jet takes 3 enemy missile hits *(tune)*. |
| Mission abandoned | The player lands at the airbase before completing the objectives. |

### Fairness rules
- Auto fire never targets the hostage convoy or its escorts.
- Remove the automatic floor in `FighterController.tsx` during combat only. Show "PULL UP" with an alarm about 2.5 s before predicted impact *(tune)*.
- Use slightly forgiving collision shapes for rocks. Ignore small boulders, trees and ordinary buildings.
- On a crash or shoot-down, show an explosion and hold the camera briefly before the results screen.

### Enemy missiles
- A missile that isn't decoyed or evaded now hits. Today `src/AirDefenseLayer.tsx` always makes it miss.
- Evasion: a hard turn or a maneuver (roll, loop, Immelmann) in the last 1.5 s before impact *(tune)*.
- A hit causes shake, a red flash, smoke trailing from the jet and an Overlord call. Show hull status on the HUD.
- Attacks are less frequent than today, about every 35–50 s *(tune)*, and only inside or near the combat zone.

---

## 7. Return and landing (no dedicated key)

- On completing both objectives: stop enemy attacks, switch to fighter view if needed, and show the path to the approach point.
- Allow landing from either end of the runway. Guide the player to the nearer approach, which is the north end when coming from the combat zone.
- Draw a series of gates in the air descending toward the threshold.
- The game takes over when the jet is inside the approach corridor, within about 25° of the runway heading and below about 350 units altitude *(tune)*.
- Automatic sequence: slow down, align, gear down, descend, flare, touch down, brake to a stop. Reuse the camera blending from takeoff.
- Crashes remain possible on the way home until the autopilot takes over.

### Early landing
- Before the objectives are done, entering the corridor triggers an Overlord warning and an on-screen countdown: "Turn away or abandon mission."
- Holding the approach for 3 s starts the landing and ends in defeat.
- The corridor is inactive for the first 30 s after takeoff.

---

## 8. HUD and results

- Objective tracker: soldiers, vehicles, hostage timer, hull status.
- Results screen: outcome, reason for defeat, soldiers killed, vehicles destroyed, launchers destroyed, mission time.
- Play Again starts a fresh mission on the runway and skips training. Reloading the page with `?skip=training` is the simplest reliable reset.

---

## 9. Radio lines

Generate with `edge-tts`, voice `en-US-ChristopherNeural`, rate `+12%`, pitch `-10Hz`, saved as `public/audio/radio-<id>.mp3` and registered in `src/radioVoice.ts`.

| id | Line |
| --- | --- |
| `mission-brief` | Raptor, this is Overlord. Take out fifty hostiles and ten convoy vehicles. The hostages are being moved to an enemy helicopter base. Finish the job before they get there! |
| `objective-soldiers` | Good work, Raptor. Enemy infantry is down. |
| `objective-vehicles` | Raptor, the convoys are crippled. |
| `hostage-half` | Raptor, the hostages are halfway to the extraction point. Pick up the pace! |
| `hostage-near` | Raptor, the hostages are closing on the helicopter. You're running out of time! |
| `hostage-final` | Raptor, they're almost at the helicopter! Move, move! |
| `damaged` | Raptor, you've been hit! Watch those missiles! |
| `critical` | Raptor, you're badly damaged! One more hit and you're gone! |
| `rtb` | Outstanding work, Raptor. Mission complete. Return to base and land. |
| `cleared-land` | Raptor, you're cleared to land. |
| `abandon-warning` | Raptor, the mission isn't over! Turn away from the runway! |
| `won` | Welcome home, Raptor. Outstanding flying. |
| `lost-hostage` | The hostages are gone, Raptor. Mission failed. |
| `lost-extracted` | The helicopter is away with the hostages. We lost them. |
| `lost-crash` | Raptor is down! We've lost Raptor! |
| `lost-abandon` | Raptor, you abandoned the mission. Stand down. |

---

## 10. Coastline flicker fix (done)

The confirmed cause was depth precision from `camera.near = 0.05`. It is now `2` (`FIGHTER_NEAR` in `src/fighterFrame.ts`). The seabed drops faster offshore, the distant floor and rock foam use depth offsets, and fine sea detail is filtered with distance.

Original analysis:

1. **Depth precision.** `camera.near` is `0.05` in `src/App.tsx`. At a few thousand units away, surfaces several units apart can't be told apart reliably.
2. **Overlapping ground layers.** The distant floor in `src/DistantMountains.tsx` sits at y = -2, only 4 units above the sea at y = -6, and extends under the shoreline at distance.
3. **Shallow intersection.** The transparent sea cuts through coarse terrain (vertices every 50 units) at a very shallow angle.
4. **Shader aliasing.** Fine glint, foam and caustic noise in `src/Sea.tsx` shimmers at distance. Foam rings around rocks sit 0.5 units above the water.

Fixes:

- Raise `camera.near` to about 1–2 in fighter view, checking that the jet and nearby effects aren't clipped.
- Draw the distant floor after the terrain with depth offset, and stop it overlapping the water.
- In the distance, render land and sea as one surface in a single shader so there is no depth conflict.
- Steepen the seabed just offshore and fade the water edge by depth.
- Fade high-frequency noise with distance and use mipmapped or filtered noise.
- Give foam rings a depth offset.
- Verify in Chrome and Edge at several resolutions, altitudes and viewing angles.

---

## 11. Implementation order

1. ~~Coastline flicker fix~~ Done.
2. Loop road, combat zone, extra squads and the new return warning.
3. Mission state, objective tracking and HUD.
4. Throttle-based takeoff.
5. Crashes, missile damage and hostage rules.
6. Hostage route, helicopter base and helicopter animation.
7. Return path and automatic landing.
8. Results screen and Play Again.
9. Radio lines.
10. Full playtest and balance pass.

### New files
`src/missionConfig.ts`, `src/mission.ts`, `src/MissionHud.tsx`, `src/MissionResult.tsx`, `src/landing.ts`, `src/collision.ts`, `src/helibase.ts`, `src/Helibase.tsx`, `src/Helicopter.tsx`.

### Debug helpers
URL flags for development, such as `?mission=returning` or `?fast=1`, to test late stages without playing a full mission.

---

## 12. Acceptance checks

- Convoys stay inside the combat zone for a full 15-minute run, and no false return warning appears inside it.
- Takeoff and landing work without any dedicated key.
- Each win and lose path can be reached and shows the correct result.
- Auto fire cannot hit the hostage convoy.
- A reasonably skilled player can finish with time to spare.
- Play Again fully resets the mission.
- No visible flicker along the coast in an external browser.
