# FoamCAD

**Low-poly 3D CAD modeler and 2D foamboard pattern generator for RC aircraft — runs 100% in your browser.**

### 👉 [**Try FoamCAD in your browser →**](https://flyersean.github.io/FoamCAD/)

![FoamCAD Screenshot](docs/fcscreenshot.png)

FoamCAD combines a precision slider-driven low-poly 3D modeler with an automatic 2D foamboard unwrapper, sheet nester, and 1:1 tiled plan printer. Design wings, fuselages, tail surfaces, and custom airframes in 3D, then immediately unwrap them into cut-ready foamboard plans.

---

## Key Features

- **3D Low-Poly Aircraft Modeling**
  - Object, Vertex, Edge, Face, **Quad-Ring Loop Cut**, **Smooth Modifier (`〰 Smooth`)**, **Solidify to Foam**, Knife (with loose edge creation & **Lock Plane**), Draw/Line (with **Lock Plane**), Bevel, Extrude, **Mirror Mode** (World 0 / Obj Center, **Dup & Mirror**, **Split**), and Measure tools.
  - **Selection Tools (`Select ▾`)**: SketchUp-style **Box Select (`S`)** (drag Left→Right for crossing/touching, Right→Left for fully enclosed), **Select All**, and **Select None**.
  - **Primitives Library (`⬡ Save Prim` & `File ▾ → Manage Primitives…`)**: Save any object(s) as reusable primitives, load `.obj`/`.stl`/`.smod` models as primitives, and toggle Display or Delete on both default and custom primitives.
  - Grouped topbar menus (`File ▾` with **New Project**, `View ▾` with **Grid** and **Axis Markers** toggles), toolbar **`✓ Apply`** button with step-by-step **Undo**, **Transform Shortcuts** (`Ctrl+X/Y/Z` Move, `Tab+A/X/Y/Z` Scale), camera view hotkeys (`7`/`8`/`9`/`0`), and an in-app **Keyboard Shortcuts** modal (`?` or `Docs ▾`).
  - Multi-object selection with shared-centroid Move and Scale transforms.
  - **Reference Image Objects** for tracing 3-view blueprints: added directly to the sidebar **Objects** list (sidebar-only selection so they never block 3D picking), with full **Transform** sliders (Move, Scale, Rotate), **Inspector** controls (Name, Center, Opacity, 2-Pt Scale calibration), **Duplicate** for reusing a single 3-view image across Top/Side/Front views, and one-click visibility toggles.
  - Built-in Starter Presets (Trainer, Flying Wing, Warbird, etc.) and `.smod` / `.obj` / `.stl` import & export.
- **Parametric Wing & Airfoil Builder**
  - Supports **Flat-Bottom / Clark-Y**, **Symmetrical**, **Armin / Folded**, and **KFm-2 / KFm-3 / KFm-4** stepped airfoils.
  - KFm wings generate each **5 mm Wing Layer** and **Step Layer** as its own separate foamboard object for accurate flat patterns.
- **Live Wing Rib Slicer & 3D Rib Tool**
  - Define any object as a Wing (Auto even spacing or Manual span percentages).
  - Generates inset ribs (Left & Right root ribs, intermediate ribs, tip ribs) that survive mesh edits, complete with **vertical-center datum marks** at the thickest point and **rib location marks** projected onto the 2D wing skins.
  - Generate live single-face **3D Rib Objects** and slide them along the wing span with the **Rib Location** tool (with optional L/R Mirror toggle).
- **2D Pattern Unwrapper & Polygon Sheet Nester**
  - Automatically separates **Wing Tip** caps (`Wing Tip (R)` / `Wing Tip (L)`), auto-seams symmetric wing roots, and unwraps flat/bent **Solidified Foam** shells as clean single-layer pieces.
  - **3D-to-2D Pattern Cutouts & `P` (Pattern) Toggle**: Intersecting 3D parts automatically project cutout outlines onto 2D sheets; toggle **`P`** off on any object to exclude it from the sheets while still drawing its cutouts on other parts.
  - 2D polygon occupancy-grid nesting optimizes for **avoiding unnecessary cuts**, **fewest foamboard sheets**, and **aligning long straight edges to sheet edges**.
  - Dedicated **Legend & Notes Sheet** with cut/fold/bevel line key and 100 mm 1:1 scale check.
  - Export to **SVG**, **DXF** (with `CUT`, `FOLD`, `BEVEL`, `RIB_MARK`, and `DATUM` layers), or **1:1 Tiled A4/Letter Print**.

---

## Example Model (P-51 Mustang)

Want to explore a complete aircraft right away?

1. **Download the example file:** [**`p51v2.smod`**](https://raw.githubusercontent.com/flyersean/FoamCAD/main/examples/p51v2.smod) (right-click → *Save Link As…*, or open [`examples/p51v2.smod`](examples/p51v2.smod) and click **Download raw file**).
2. **Open FoamCAD** in your browser: [**flyersean.github.io/FoamCAD**](https://flyersean.github.io/FoamCAD/).
3. Click **`File ▾` → `Open`** (or **`Import`**) and select the `p51v2.smod` file you downloaded.
4. Inspect the 3D model, or switch to the **2D Pattern** view to see the unwrapped foamboard sheets.

---

## Documentation

- 📖 [**User Guide**](docs/USER_GUIDE.md) — Complete walkthrough of 3D modeling, Wing Builder, Rib Location tool, 2D Pattern Unwrapping, and 1:1 Printing.

---

## Running Locally

FoamCAD is a static client-side web app with no build step required. Serve the repository folder with any local HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.
