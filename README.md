# Hyperplace
<img width="1280" height="694" alt="hyperplace-linkedin-media" src="https://github.com/user-attachments/assets/8eb3d688-b395-4122-bda1-f7149fb689e4" />

Hyperplace is a browser-based research laboratory for studying planar mirror physics, stencil-buffered optical reflection apertures, and recursive virtual chamber propagation in real time.

The software is designed for optical geometry exploration, polygonal mirror cavity analysis, and dihedral reflection group simulation.

## Key Features

* Parametric 2-mirror wedges, 3-mirror cones, and live Coxeter group classification ($I_2(m)$ and spherical groups).
* Interactive 2D SVG Polygon Shape Editor with Earcut signed-area winding normalization and `localStorage` persistence.
* 7-step interactive walkthrough and Presentation Mode (`Z`).

## System Architecture

The codebase separates mathematical entity models from rendering views, state stores, and editor interfaces.

### Core Modules

* `src/core/models/`: Pure mathematical representations of scene entities.
  * `Mirror.ts`: Planar mirrors defined by local vertices, surface normal, plane equation, static edge extents, and arbitrary rotation axes.
  * `ReferenceObject.ts`: Geometric reference primitives (cubes and spheres) that generate optical reflections.
  * `Entity.ts`: Common workspace entity contract and Rodrigues rotation math for arbitrary axis pivoting.
* `src/core/state/WorkspaceState.ts`: Central state store managing entity lifecycles, selection state, and event dispatch.
* `src/core/history/`: Command pattern history stack (`HistoryManager.ts`, `Command.ts`) providing full undo and redo capabilities (Ctrl+Z / Ctrl+Y).
* `src/core/geometry/RadialBundle.ts`: Analytical generator for regular dihedral and cyclic polygonal mirror chambers.
* `src/rendering/`: Three.js rendering views and scene controllers.
  * `MirrorView.ts`: Mirror surface rendering with front-facing single-sided materials, border loop geometry, backing plates, and stencil write masks.
  * `ChamberManager.ts`: Evaluates virtual reflection trees via breadth-first traversal up to configurable depth (levels 1 through 99) using Householder reflection matrices, optical depth attenuation, duplicate transform pruning, and a 500-instance safety cap (`MAX_VIRTUAL_GHOSTS`).
  * `InteractionManager.ts`: Scene raycasting, TransformControls integration, arbitrary-axis proxy pivoting, edge snapping, and vertex manipulation.
  * `CameraNavigator.ts`: First-person 3D flight controls running alongside OrbitControls.
* `src/ui/`: Modular DOM interface components.
  * `TopToolbar.ts`: Transform mode selectors, reflection display mode toggles, depth controls, and environment themes.
  * `HierarchyPanel.ts`: Scene graph entity tree, entity creation tools, and inline renaming.
  * `InspectorPanel.ts`: Numerical transform readouts, world normal coordinates, plane equations, arbitrary rotation axis anchoring, and step rotation controls.

### Reflection Modes

1. Optical Mode: Reflections are masked to the physical aperture of each mirror. Allocates independent front/back `stencilRef` masks per mirror face, paired with rAF rebuild coalescing and plane-side occlusion culling for 100+ mirror scenes. Virtual ghost objects outside the aperture are culled, and Chambers Mode is recommended for inspecting deep multi-mirror cavities across depths 1 through 99.
2. Chambers Mode: Propagates unmasked virtual ghost chambers with dashed optical ray lines tracing reflection paths across consecutive mirrors.
3. Disabled Mode: Renders physical geometry only without evaluating reflection trees.

## Navigation and Hotkeys

| Action | Control / Key |
| :--- | :--- |
| Orbit Camera | Left Mouse Drag |
| Pan Camera | Right Mouse Drag or Shift + Left Drag |
| Zoom Camera | Mouse Wheel |
| Fly 3D (Forward / Backward) | W / S or Up / Down |
| Fly 3D (Strafe Left / Right) | A / D or Left / Right |
| Fly 3D (Elevate / Descend) | E or Space / Q |
| Fly Speed Boost | Shift (while flying) |
| Translate Gizmo | T |
| Rotate Gizmo | R |
| Scale Gizmo | G |
| Toggle Hinge Axis | H |
| Toggle Grid Snapping | X |
| Deselect All / Cancel Action | Escape |
| Delete Selected Entity | Delete or Backspace |
| Undo | Ctrl+Z or Cmd+Z |
| Redo | Ctrl+Y, Cmd+Y, or Cmd+Shift+Z |

## Local Development

### Prerequisites

Node.js (version 18 or higher) and npm.

### Setup and Execution

1. Install dependencies:
```bash
npm install
```

2. Start development server:
```bash
npm run dev
```

3. Typecheck codebase:
```bash
npx tsc --noEmit
```

4. Build production bundle:
```bash
npm run build
```

5. Preview production build locally:
```bash
npm run preview
```

## Project Status

Hyperplace is active research software. APIs, data structures, and rendering pipelines are continuously refined.

## Engineering Highlights

* **Earcut Winding Normalization (`MirrorView.ts`):** Three.js `ShapeUtils.triangulateShape` (Earcut) returned clockwise triangle indices for counter-clockwise contours, flipping front-facing custom mirror shapes to `-Z` so they were back-face culled and appeared opaque from both sides. Fixed by enforcing explicit per-triangle 2D signed-area orientation (`(pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)`) across both front (`+Z`) and back (`-Z`) meshes.
* **100-Mirror Occlusion Optimization & Optical Depth Ordering (`ChamberManager.ts`):** Eliminated frame drops in dense mirror scenes by coalescing rebuilds via `requestAnimationFrame`, precomputing `CachedMirror` planes and world vertices once per pass, and adding a 2-dot-product plane-side rejection guard before `ray.intersectTriangle`. Added depth-sorted `renderOrder` (`2 + Math.max(0, 100 - nextDepth)`) so shallow bounces always composite cleanly in front of deeper reflections.
* **Double-Sided Stencil Isolation (`MirrorView.ts`, `ChamberManager.ts`):** Prevented front/back reflection bleed on double-sided mirrors by allocating independent `front` and `back` `stencilRef` masks and dual `CachedMirror` entries (`faceId` per side) while blocking cross-face self-reflection on the same mirror entity.
