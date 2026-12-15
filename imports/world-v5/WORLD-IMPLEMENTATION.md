# SEOUL D21 / World pilot — integration bundle

This is an overlay for the existing repository, not a replacement repository. Preserve its README, docs, and `src/character/`. No TRACE. Sources: supplied SeoulEngine_meso.zip, original game repository README, docs/game-design.md, docs/development.md, assets/README.md. The C++ source is copied under tools/worldgen with targeted export hooks. The source ZIP is not overwritten.

## Run
- Open `index.html` via HTTP (not file://): `python -m http.server 8080` from this folder, then visit http://localhost:8080. On phone use the computer LAN IP and port 8080 on the same Wi-Fi. The separately provided self-contained HTML embeds the world assets and JS, but still fetches Babylon/Havok from CDN.
- Use WASD/drag or touch direction buttons, scene presets, query controls. Toggle both pilot shop doors, raise/lower loading platform, move crate, drop a physical capsule on the platform. These tools are not a gameplay controller.
- `window.d21.world` exposes `SpatialQuery` and `window.d21.scene` exposes the actual scene to the integration session. Do not create a second engine/registry.

## Build
`npm install && npm run build` (TypeScript; precompiled dist included). Regenerate assets with CMake, Python + NumPy:
```
cmake -S tools/worldgen -B build-worldgen -DCMAKE_BUILD_TYPE=Release
cmake --build build-worldgen --parallel
./build-worldgen/d21_export tools/worldgen/data build-worldgen/raw
python tools/worldgen/pack.py build-worldgen/raw assets/game/world
./build-worldgen/d21_textures assets/game/world
python tools/worldgen/shaders.py
python tools/check/world-data.py
```
For Windows use `d21_export.exe` under the configuration directory. The standalone HTML is produced by `python tools/worldgen/standalone.py` after building TypeScript; it compresses the binary via gzip and embeds it, and still requires CDN network access.

## Pilot 02 — original visual data recovery
- Game mesh schema v2: nine floats per vertex (position, normal, UV, age/interior seed). Original material ID stays per geometry. All previous pilot object IDs and shared contracts remain. 123 main-site lots are generated; 30 pilot lots retain the previous collision/opening split. The remaining 93 lots and original distant context are visual only. The packaged preview excludes the expanded district. Optional `d21_export DATA OUT --district` now captures individual oriented district lots using their original seeds as IDs, preserving base/detail geometry. That mode compiled, but its new per-lot export has not been executed or packaged; district collision and streaming are unfinished. Do not load a full district export as the mobile pilot.
- Original TexGen exports all 31 pattern pairs at 512 px and seed 0x5E0. Material channels, tile defaults, roughness, normals, masks, cavity, weather, interior seeds and original sky/grade shader are restored. The Babylon runtime adapts the original GLSL, with a packed depth render target for direct-sun PCF. SSAO, contact shadow, bloom, and original lens postprocessing remain missing. Shadow integration is not verified in Babylon.
- Actual export: 1,654 unique IDs, 2,419,348 nondegenerate triangles, 1,458 separated openings, 2 operable doors. Age 0.15..2.996; 11,600 indexed vertices have interior seeds. Data validation, TypeScript compilation and adapted world/sky GLSL compile/link on Mesa EGL/GLES3 passed. No Babylon/Havok runtime test: CDN DNS unavailable and Chromium WebGL2 unavailable here. Mobile memory/performance not verified; static assets are large and not streamed. The 1000×600 EGL render is an independent shader/asset test, not a browser runtime screenshot.
- GitHub main was read in the previous turn via connector. This overlay is not committed or pushed. Preserve `src/character/` and the existing shared contract when integrating.
