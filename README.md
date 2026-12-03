# CS 2 JAVA

Tactical FPS in the style of CS 2, built from scratch in **Godot 4.3** (GDScript).
Buy weapons, fight 5 enemy bots on the `de_dust2java` map, plant the bomb at
site A or B and defend it.

## ⬇️ Download (Windows .exe)

**[Latest release → CS2-Java.exe](https://github.com/dimasik1325/CS-2-JAVA/releases/tag/v1.0.0)**

Or open the Actions tab → *Build Windows EXE* → Artifacts → `CS2-Java-Windows`.

The `.exe` is built automatically by GitHub Actions on every push
(see `.github/workflows/build.yml`). No Godot install needed to play.

## 🎮 How to play

| Key | Action |
|---|---|
| WASD / Mouse | Move / look |
| LMB / RMB | Shoot / aim (AWP scope) |
| SHIFT / CTRL / SPACE | Sprint / crouch / jump |
| R | Reload |
| 1 / 2 / 3 | USP-S / AK-47 / AWP |
| B | Buy menu |
| E | Plant / defuse bomb (hold) |
| ESC | Pause |

- Eliminate all 5 bots or plant the bomb at **A** / **B** and defend it for 40 s.
- Headshots deal ×4 damage. Kills earn $300, round win $3250.
- Radar (top-left) shows enemies, sites and the bomb.

## 🛠️ Run from source

1. Install [Godot 4.3](https://godotengine.org/download).
2. Open this folder as a project (`project.godot`) and press F5.

## 📁 Project structure

```
project.godot            Godot project config
export_presets.cfg       Windows Desktop export preset
scenes/main.tscn         main scene (everything else is built in code)
scripts/
  main.gd                game manager: rounds, economy, bomb, audio, FX
  player.gd              FPS controller + 3 weapons + viewmodels
  bot.gd                 enemy bot AI (patrol / chase / attack)
  map_builder.gd         de_dust2java map from textured boxes
  hud.gd                 menu, HUD, crosshair, buy menu, scope
  radar.gd               radar drawing
assets/
  audio/                 generated SFX + music (WAV) + menu track (MP3)
  textures/              generated textures (sand, brick, crate, menu bg…)
  models/                drop Sketchfab .glb weapons here (see below)
tools/
  gen_textures.py        regenerates textures (PIL)
  gen_audio.py           regenerates sounds/music (numpy)
```

## 🎨 Models from Sketchfab

Weapons are procedural by default. To use your own Sketchfab models:

1. Download a model as **glTF (.glb)** from
   [sketchfab.com/search?type=models](https://sketchfab.com/search?type=models).
2. Put it into `assets/models/` with one of these names:
   `usp.glb`, `ak47.glb`, `awp.glb`.
3. Re-export / re-run — the game picks them up automatically
   (see `player.gd` → `_build_viewmodels()`).

## 🔊 Audio

All sound effects and music loops are synthesized with Python
(`tools/gen_audio.py`, numpy) — gunshots, reloads, hitmarkers, bomb beeps,
round jingles and two music loops. The menu also plays the MP3 track
from this repo (`assets/audio/menu_track.mp3`).

## 🏗️ Building the .exe yourself

With Godot 4.3 + export templates installed:
`Project → Export → Windows Desktop` (preset is already configured),
output: `build/CS2-Java.exe`.
