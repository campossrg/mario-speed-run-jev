# Art and audio sources

- `sprites/` holds Super Mario Bros. (NES) sprites copied from the Mario Wiki gallery (`../../resources/sprites/`). Animated GIFs were split into numbered PNG frames (`goomba0.png`, `goomba1.png`, ...).
- These sprites are Nintendo's property. They are used here only for private, non-commercial testing and are **not** covered by the repository's MIT License. Remove them before publishing or distributing this project.
- `sprites/bg_*.png` (hills, bushes, cloud) were cut from the gallery screenshots in `../../resources/screenshots/` and recoloured to the NES palette. Ceiling bands reuse the underground and castle brick tiles.
- Sound effects and the music loop are original Web Audio synthesis in `../race-view.mjs`; there are no audio downloads or samples.
