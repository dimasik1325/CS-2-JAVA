# Свои 3D-модели (.glb) — например, с Sketchfab

Модели зомби и оружия автоматически скачиваются с Sketchfab при сборке (`tools/fetch-sketchfab.js`, список — `sketchfab.json`,
авторы — `credits.json` / `CREDITS.md`). Если модели нет, используется встроенная процедурная.
Любую модель можно заменить своим файлом `.glb` — файл в папке `models` рядом с .exe имеет приоритет.

## Как добавить модели с https://sketchfab.com
1. Найдите модель (фильтр **Downloadable**, лицензия CC-BY / CC0), нажмите **Download 3D Model → glTF Binary (.glb)**.
2. Переименуйте файл по таблице ниже.
3. Положите его в папку **`models`** рядом с `ZombiesShooter.exe` (создайте папку, если её нет).
   При запуске из исходников — в эту папку (`models/`) и добавьте имя файла в `models/manifest.json`.
4. Перезапустите игру. Модель автоматически масштабируется под нужный размер, анимация ходьбы (walk/run) включится сама.

| Файл | Что заменяет |
|------|--------------|
| `zombie_walker.glb` | Ходок |
| `zombie_runner.glb` | Бегун |
| `zombie_crawler.glb` | Ползун |
| `zombie_spitter.glb` | Плевун |
| `zombie_bloater.glb` | Взрывун |
| `zombie_armored.glb` | Бронированный |
| `zombie_brute.glb` | Громила |
| `zombie_leaper.glb` | Прыгун |
| `zombie_screamer.glb` | Крикун |
| `zombie_toxic.glb` | Токсик |
| `zombie_boss.glb` | Мутант-Титан (босс) |
| `weapon_<id>.glb` | Оружие: `knife, bat, machete, axe, katana, glock, deagle, revolver, uzi, mp5, p90, pump, dbarrel, aa12, ak47, m4a1, awp, minigun, rpg, flamethrower` |

Пример `manifest.json`:
```json
["zombie_walker.glb", "weapon_ak47.glb"]
```

> Не забывайте указывать авторов моделей, если этого требует лицензия CC-BY.
