# SEOUL D21 — retail V5
Base: SEOUL-D21-world-haru24-source.zip (V4). No AGENTS.md was present in the extracted archive or workspace. Existing world/character shared interfaces and runtime ownership are unchanged.
 
## Deliverable
Four fictional identities with original marks, Korean/English lettering, palette, main sign and branch panel, blade sign, window bands and interior signage. The existing three stores are rebranded in place; a fourth replaces original visual-only lot 98. All 5,935 old entity IDs and parent links survive. Site geometry outside the four lots retains its original records. Retail architecture is still shared, not four independently modeled buildings.
 
| Lot | Brand | Branch |
|---|---|---|
| 20 | 하루24 / HARU | 익선북점 |
| 61 | 온마켓 / ON MARKET | 돈화문점 |
| 89 | 마루픽 / MARU PICK | 삼일대로점 |
| 98 | 모아상점 / MOA STORE | 종로남점 |
 
The catalog contains 91 named SKUs, 48 added from the V4 43. All are stocked somewhere in the packed world. 1,377 product slots/store; 5,180 items visibly stocked across four stores. Six print layout families and 16 original AI-generated food-photo groups are composited into independent package textures; related flavors reuse the corresponding photo, not a real manufacturer's pack. Existing drink/meal/household assets remain. Bags have shaped fronts and backs, seam and shoulder geometry and generic rear printing. Boxes, bottles, cans, cups and trays retain their own existing geometries. No real brand logos or actual retail packaging are copied. Product net-weight microtext is illustrative, not verified retail labeling.
 
## Build
Regenerate Python asset with NumPy, Pillow and Noto CJK fonts:
```
python tools/worldgen/haru24/build.py
python tools/worldgen/haru24/package.py
python tools/worldgen/haru24/export_glb.py
```
The generated GLB and spatial manifest belong in assets/game/props/haru24/. The integration script consumes the **clean V4 archive**, not the already upgraded V5 binary:
```
python tools/worldgen/integrate-retail-v5.py tools/worldgen/haru24
python tools/check/bake-light-field.py
node tools/check/transpile.mjs
python tools/worldgen/standalone.py
```
Source contains original photo sheet, original C++ worldgen, complete TypeScript, packed world, output GLB and pre-transpiled JS. V4-only integration script is retained for historical context. Open integrated HTML with internet access for Babylon.js/Havok CDN scripts; choose brand/branch camera from dropdown. Or serve the unpacked folder using npm run serve.
 
## Validation and limits
- 7,362 unique entity IDs; all existing V4 parents and stocked flags retained. 4,160,542 valid packed triangles and transform checks. All four shop footprints fit selected lots. 32 kinematic shop doors registered, in addition to two original operable doors.
- Interior 2D conservative clearance test passes six camera destinations. Not a physical character/pathfinding test.
- Native EGL/GLSL 3D renders use packed world geometry and city shader. Not screenshots from Babylon.
- TypeScript was transpiled with Node; full type check, actual browser/Havok execution, touch controls, mobile GPU memory and FPS not verified. The 4096 atlas and large embedded HTML are desktop-first until measured and optimized on mobile.
- Products are individual semantic records, but their main-world visible geometry is currently batched and visualOnly. Pickup and individual physics are not implemented; no character code modified.
- No GitHub changes.
