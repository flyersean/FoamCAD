# FoamCAD User Guide

## 1. Interface Overview

- **Top Toolbar**: Switch between **3D Model** and **2D Pattern** views, load/save `.smod` projects, import/export `.obj`/`.stl`, and export 2D plans (**SVG**, **DXF**, **1:1 Tiled Print**).
- **Left Tool Panel**: Selection and editing modes (`Object`, `Vertex`, `Edge`, `Face`, `Extrude`, `Loop Cut`, `Bevel`, `Measure`), Starter Presets, and the **Wing Builder**.
- **Right Inspector**: Transform sliders (Move / Rotate / Scale), **Wing & Rib** settings, **Rib Location** slider, and **Foam Sheet** parameters (sheet width/height, foam thickness, crease angle).

---

## 2. 3D Modeling Workflow

1. **Multi-Object Selection**: Hold `Shift` (or use the object list) to select multiple objects. Move and Scale sliders transform all selected objects together around their shared centroid.
2. **Measure Tool**: Click two points in the 3D viewport to measure distance in millimeters. Switching to another tool automatically clears the measurement overlay.
3. **File Import/Export**:
   - `.smod`: Native FoamCAD project format (preserves wing settings, rib metadata, and materials).
   - `.obj` / `.stl`: Standard 3D mesh exchange.

---

## 3. Parametric Wing Builder & KFm Airfoils

Open the **Wing Builder** to generate wings by span, root/tip chord, sweep, dihedral, and airfoil type:

- **Standard / Armin Wings**: Built as foldable skins with optional automatic rib generation.
- **KFm-2 / KFm-3 / KFm-4**: Configure **Wing Layers** and **Step Layers**. Each layer is generated as a separate `5 mm` (or configured foam thickness) object so the 2D unwrapper produces one flat sheet cutout per layer.

---

## 4. Wing Definition, Ribs & Rib Location Tool

Any object in the scene can be configured as a wing in the **Inspector**:

1. Enable **Define as Wing (Auto-Slice Ribs)** and select the **Span Axis** (`Z`, `X`, or `Y`).
2. Choose **Auto (Even)** (e.g., `3` ribs = Root `0%`, Center `50%`, Tip `100%`) or **Manual (%)** (comma-separated span stations such as `0, 35, 70, 100`).
3. **3D Rib Objects & Rib Location Slider**:
   - Click **Generate 3D Ribs** in the **Rib Location** panel to create live single-face 3D rib objects inside the wing.
   - Select any 3D rib and drag the **Span %** slider (`0%–100%`) to reposition it along the wing span; its inset airfoil cross-section recalculates automatically.
   - Toggle **Mirror Opposite Rib** on to move the paired Left/Right rib symmetrically, or off to adjust a single rib independently.

---

## 5. 2D Pattern Unwrapping & 1:1 Printing

Switch to **2D Pattern** view to inspect and export your foamboard sheets. The pattern automatically updates whenever the 3D model or sheet settings change.

- **Line Types (also shown on the Legend & Notes Sheet)**:
  - **Solid Red**: `100%` Through-Cut.
  - **Dashed Blue**: `50%` Score Fold (cut through one paper layer and foam core, leaving the outer paper as a hinge).
  - **Amber**: `45°` Bevel / V-Groove.
  - **Dashed Purple**: Rib location alignment marks projected onto wing skins.
  - **Green Crosshair**: Rib datum mark at the vertical center of the rib's thickest point.
- **Automatic Nesting**:
  - Wing tip caps are separated and labeled (`Wing Tip (R)` / `Wing Tip (L)`).
  - Parts are nested with a 2D polygon occupancy grid that avoids splitting parts whenever possible, minimizes total sheet count, and aligns long straight edges to foam sheet edges.
- **Exporting**:
  - **SVG / DXF**: Ready for laser cutters, CNC routers, or vector editors.
  - **1:1 Tiled Print**: Generates a print-ready multi-page A4/Letter layout with alignment marks plus a dedicated **Legend & Notes** page with a `100 mm` scale verification bar.
