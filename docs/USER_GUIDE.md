# FoamCAD — Complete User Guide

Welcome to **FoamCAD**, a browser-based 3D aircraft modeler and 2D foamboard plan generator. Whether you are designing your very first RC foamboard plane or building a custom scale warbird, this guide walks you through every tool in plain, step-by-step language.

---

## Table of Contents

1. [Quick Start: Your First 5 Minutes](#1-quick-start-your-first-5-minutes)
2. [Understanding the Screen (Interface Overview)](#2-understanding-the-screen-interface-overview)
3. [Moving Around in 3D (Navigation & Display)](#3-moving-around-in-3d-navigation--display)
4. [Selecting Parts, Faces, Edges & Vertices](#4-selecting-parts-faces-edges--vertices)
5. [Moving, Scaling & Rotating (Including Multiple Objects)](#5-moving-scaling--rotating-including-multiple-objects)
6. [Aligning & Snapping Pieces Together](#6-aligning--snapping-pieces-together)
7. [Shaping & Cutting Your Model (Modeling Tools)](#7-shaping--cutting-your-model-modeling-tools)
8. [Tracing Blueprints (Reference Image Planes)](#8-tracing-blueprints-reference-image-planes)
9. [Aircraft Presets & the Parametric Wing Builder](#9-aircraft-presets--the-parametric-wing-builder)
10. [Wing Ribs & the Rib Location Tool](#10-wing-ribs--the-rib-location-tool)
11. [2D Foamboard Patterns, Nesting & 1:1 Tiled Printing](#11-2d-foamboard-patterns-nesting--11-tiled-printing)
12. [UV Unwrapping, 3D Painting & Textures](#12-uv-unwrapping-3d-painting--textures)
13. [Saving, Opening & Importing/Exporting Files](#13-saving-opening--importingexporting-files)
14. [Keyboard Shortcuts Reference](#14-keyboard-shortcuts-reference)

---

## 1. Quick Start: Your First 5 Minutes

If you have never used a 3D modeling program before, here is the fastest way to see how FoamCAD works:

1. **Load a Starter Airplane:** In the **Left Panel**, under **Starter Presets**, click **✈ Trainer**. A complete high-wing foamboard trainer appears in the 3D viewport.
2. **Look Around:** Hold the **left mouse button** on empty background space and drag to spin around the airplane. Scroll the **mouse wheel** to zoom in and out. Hold the **right mouse button** and drag to slide the view sideways.
3. **See the Printable Plans:** At the top of the screen, click **2D Pattern** (next to **3D Model**). FoamCAD automatically unfolds every part of the airplane, slices the wing ribs, and packs them onto flat foamboard sheets ready to print.
4. **Return to 3D:** Click **3D Model** to go back and edit the airplane. Any change you make in 3D automatically updates the 2D plans the next time you switch to **2D Pattern**.

---

## 2. Understanding the Screen (Interface Overview)

FoamCAD is divided into four main areas:

- **Top Toolbar:**
  - **View Switcher:** Toggle between **3D Model** (designing your aircraft) and **2D Pattern** (viewing and printing flat foamboard sheets).
  - **File ▾ Menu:** Start a **📄 New Project**, Save/Open FoamCAD `.smod` project files, Import/Export `.obj` and `.stl` 3D files, and manage saved custom stamps/primitives.
  - **Selection & Modeling Modes:** `Object`, `Face`, `Edge` (`⟳ Loop`, `◪ Fill`), `Vertex`, `⌖ Align`, `✂ Knife`, `╱ Draw`, `🖌 Paint`, `📏 Measure`, and `✕ Delete`.
  - **Snapping Controls:** `Grid` (with millimeter step size), `Face`, `Intersect`, and `Midpoint`.
  - **Camera & Display (`View ▾`):** `→ Ortho` / `→ Persp`, `3D`, `Top`, `Front`, `Side`, `⊥ Face`, `◩ Solid`, `◫ X-Ray`, **Grid** toggle, and **✛ Axis Markers** toggle.
  - **Utilities:** Undo (`↶`), Redo (`↷`), **`✓ Apply`** (commits the active preview/tool or saves an Undo checkpoint), Light/Dark Theme toggle, and `📖 Docs` (opens this guide).
- **Left Panel:**
  - **Starter Presets:** One-click starter aircraft (`✈ Trainer`, `△ Flying Wing`, `⬡ Warbird Fuse`) and the **📐 Wing Builder** button.
  - **Primitives:** Basic 3D building blocks (`Box`, `Cylinder`, `Wedge`, `Nose Cone`, `Fuselage`, `Wing`, `P-47`).
  - **Groups / Parts List:** Every separate piece of your model is listed here. You can select, rename, duplicate, hide/show, toggle **`P`** (include in 2D Pattern vs. Cutout-Only), change color, delete, **+ Combine**, or **✂ Split** parts.
  - **Mirror Mode:** Edit one half of a symmetrical part while the other half updates automatically.
  - **Reference Images:** Load 3-view blueprints into the 3D scene to trace over.
- **Center Viewport:** Your main interactive 3D workspace (or 2D pattern sheet viewer when in **2D Pattern** mode). A status bar at the top shows helpful hints, a badge in the top-right shows **Perspective** vs **Orthographic**, and the bottom bar shows live selection and snap readouts.
- **Right Panel:** Context-sensitive tools for whatever you have selected — Slider Resolution, Element Inspector (including Wing & Rib settings), **Rib Location** slider, Transform (Move/Scale), Rotate, Push/Pull/Extrude/Inset, Stamp Shape, Booleans, UV Unwrap & 3D Paint, Knife, and Draw tools.
  - *Tip:* Click any section header in the Left or Right Panel to collapse or expand it and keep your workspace tidy.

---

## 3. Moving Around in 3D (Navigation & Display)

- **Orbit (Rotate View):** Left-drag on empty space (or middle-drag).
- **Pan (Slide View):** Right-drag (or `Shift` + middle-drag).
- **Zoom:** Scroll the mouse wheel.
- **Perspective vs. Orthographic (`5`):** Click `→ Ortho` / `→ Persp` to switch camera modes.
  - **Perspective** looks natural like a real camera (distant objects appear smaller).
  - **Orthographic** removes perspective distortion so lines stay parallel and measurements line up 1:1 — ideal when tracing blueprints or checking alignment.
- **Standard Views:** Click `3D`, `Top`, `Front`, or `Side` to snap the camera to a clean angle. Click `⊥ Face` (or press `N`) to point the camera straight at whatever face you currently have selected.
- **Solid Display (`V`):** Shows clean shaded surfaces with only the main outer edges visible.
- **X-Ray Mode (`X`):** Makes all objects semi-transparent so you can see and select faces, edges, or corners hidden inside or behind other parts.
- **Constant Screen-Size Dots:** Corner dots (vertices), Knife/Draw points, and Measure points stay the same small pixel size on screen no matter how far you zoom in, so they never get in the way of tight detail work.

---

## 4. Selecting Parts, Faces, Edges & Vertices

Every 3D object is made of three basic building blocks:
- **Vertex (Corner Point):** A single point in 3D space.
- **Edge (Line):** A straight line connecting two vertices.
- **Face (Surface):** A flat panel bounded by 3 or more edges.

Switch between selection modes using the top toolbar or number keys `1`–`4`:

1. **Object (`1`):** Select whole parts (like a fuselage or a wing) to move, scale, rotate, duplicate, mirror, or combine them.
   - **Selecting Multiple Objects:** Hold `Shift` and click parts either in the **Groups / Parts** list or directly in the 3D viewport.
2. **Face (`2`):** Click any flat surface on the active part (`Shift+Click` to select multiple faces) to Push/Pull, Extrude, Inset, Stamp shapes, Split, or align the camera (`N`).
   - Face clicks only target your **active object**, so you won't accidentally switch objects when clicking through overlapping parts. Clicking the same spot repeatedly cycles through stacked faces — pair this with **X-Ray (`X`)** to reach interior faces.
3. **Edge (`3`):** Select lines on the active object (`Shift+Click` for multiple edges).
   - **Edge Loop (`Alt+Click` or `⟳ Loop`):** Selects a whole connected ring of edges around a fuselage or wing in one click.
   - **Fill Hole (`F` or `◪ Fill`):** Select 3 or more edges surrounding an open hole and press `F` to cap it with a new face.
   - **Scale by Exact Edge Length:** With one edge selected, look in the **Inspector** (Right Panel), type a **Target mm** length, and apply it to scale the entire part proportionally so that edge matches your exact measurement.
4. **Vertex (`4`):** Select individual corner points to move them with exact millimeter sliders, or select vertices across objects to **Align** them.
   - When multiple objects are selected, vertex dots appear on all of them. The **last-selected** vertex glows **green** to mark it as the target for alignment.
5. **Delete (`Delete` / `Backspace`):** Removes the currently selected object, face, edge, or vertex.

### Combining & Splitting Parts
- **`+ Combine`:** Merges your selected parts (if 2+ are selected) or all visible parts into a single part, automatically welding touching corners together.
- **`✂ Split`:** In **Face**, **Edge**, or **Vertex** mode, select a portion of a part and click **✂ Split** to separate those faces into a brand-new part.

---

## 5. Moving, Scaling & Rotating (Including Multiple Objects)

All dimensions in FoamCAD are in **millimeters (mm)** (1 inch = 25.4 mm).

### Slider Resolution
At the top of the Right Panel, choose how fine or coarse you want the sliders to feel:
- **Coarse:** `10 mm` steps (`±300 mm` range) — great for big layout moves.
- **Normal:** `1 mm` steps (`±150 mm` range) — everyday modeling.
- **Fine:** `0.25 mm` steps (`±40 mm` range) — precise adjustments.
- **Ultra:** `0.1 mm` steps (`±15 mm` range) — tiny fine-tuning.

### Live Preview, Apply & Step-by-Step Undo
Whenever you drag a **Move**, **Scale**, **Rotate**, or **Face** slider, you see a live preview in 3D.
- Click **Apply** (or **`✓ Apply`** in the top toolbar) to keep the change and save an Undo step. Clicking **`✓ Apply`** when no preview is active saves an explicit Undo checkpoint.
- Click **Cancel** to snap back to where you started.
- **Undo (`↶` / `Ctrl+Shift+Z`)** steps back one action at a time: if you are placing **Knife** or **Draw** points, it removes just the last clicked point; if a live preview is active, it cancels just that preview; otherwise it pops one committed step from the Undo stack.

### Transforming Multiple Objects at Once
In **Object (`1`)** mode, if you `Shift+Click` to select two or more parts:
- **Move sliders (`X / Y / Z`)** move all selected parts together as a group.
- **Scale sliders (`X / Y / Z` or Uniform)** scale all selected parts together around their shared center so their relative spacing stays intact.

---

## 6. Aligning & Snapping Pieces Together

### Vertex Alignment (`⌖ Align`)
The **⌖ Align** tool snaps parts or corners together with zero gap. It works in **Vertex (`4`)** mode in two ways:

- **Snapping Two Separate Objects Together:**
  1. In **Object (`1`)** mode, `Shift+Click` two or more parts, then switch to **Vertex (`4`)** mode.
  2. Click a corner on the part you want to move, then `Shift+Click` the target corner on the stationary part. The **last-selected** corner turns **green** (the anchor).
  3. Click **⌖ Align**. The first part slides rigidly so its chosen corner lands directly on the green anchor corner.
  4. If you later click **+ Combine**, those touching corners weld into one clean vertex automatically.

- **Merging Corners Inside a Single Object:**
  1. In **Vertex (`4`)** mode on one object, select 2 or more vertices. The last-selected vertex turns **green**.
  2. Click **⌖ Align**. All other selected vertices pull onto the green vertex and weld together, automatically cleaning up any collapsed faces or duplicate edges.

### Snapping Controls
In the top toolbar, you can independently turn on or off four snap helpers used by **Draw (`L`)**, **Knife (`K`)**, **Measure (`M`)**, and **Pivot** placement:
- **Grid (`mm`):** Snaps clicks to the background grid at your chosen millimeter spacing.
- **Face:** Snaps clicks directly onto the surface of any visible part.
- **Intersect:** Snaps to existing corners **and** exact points where an edge passes through a face.
- **Midpoint:** Snaps to the exact halfway point of any edge.

---

## 7. Shaping & Cutting Your Model (Modeling Tools)

### Draw (`L`) vs. Knife (`K`)
Both tools let you click points in 3D using the same snapping system. The difference is simple:

- **╱ Draw (`L`) — Always creates a BRAND-NEW object:**
  - **1 point + `Enter`:** Creates a standalone **Reference Point** you can snap or align to later.
  - **2 points + `Enter`:** Creates a standalone **Reference Edge** (a measurable guide line visible even in Solid view).
  - **3+ points + `Enter`** (or clicking the first point again): Creates a new flat **Drawn Shape** object.
  - Press `Esc` to cancel, or switch tools to discard unfinished points.

- **✂ Knife (`K`) — Always edits the ACTIVE object:**
  - **Cut across faces (2+ points):** Click across edges or faces of the active part and press `Enter` (or **Apply Cut**) to slice those faces cleanly along your line.
  - **Add new geometry:** If your points don't cross existing faces, pressing `Enter` adds a new vertex (1 pt), edge (2 pts), or face (3+ pts) directly into the active part.

- **Lock Plane Mode (Draw & Knife):** Enable **Lock Plane** in the Line Tool or Knife Tool panel and pick **Auto (View)**, **Top (XZ / Y)**, **Side (XY / Z)**, or **Front (YZ / X)**. Once you place the first point, every subsequent click and snap is projected onto that flat plane passing through your first point — preventing twisted faces while still letting you turn Lock Plane off when you want to draw tilted planes.

### Solidify to Foam
Select a flat or bent single-layer sheet object and use **Solidify to Foam** to give it real 3D foamboard thickness (using your current Foam Thickness setting, e.g., `5 mm`). FoamCAD's 2D unwrapper automatically recognizes flat, tilted, and bent solidified foam shells and unfolds them cleanly as single-layer foam pieces without duplicating skins or edge strips.

### Push/Pull, Extrude & Inset
In **Face (`2`)** mode, select one or more faces and use the Right Panel:
- **Push / Pull:** Moves the selected face inward or outward while stretching its connected side walls.
- **Extrude:** Pulls out a brand-new section with fresh side walls (great for adding fuselage segments or motor mounts).
- **Inset:** Creates a smaller copy of the face centered inside it, bordered by clean four-sided panels (great for making cockpit openings or lightening holes).

### Stamp Shape on Face & Custom Stamps
In **Face (`2`)** mode, select a flat face and open **Stamp Shape on Face** in the Right Panel:
- Pick a preset (`Rectangle`, `9g Servo (23×12mm)`, `Polygon / Circle`, or any custom stamp you saved).
- Adjust **Width**, **Height**, and **Offset U / V**, then click **Apply** to imprint that exact shape onto the face. You can then **Push/Pull** or **Delete** the stamped face to cut a servo pocket or hatch.

**How to Save Your Own Custom Stamp:**
1. Switch to **Top** view and use **╱ Draw (`L`)** to draw a closed flat shape (3+ points).
2. With that flat shape selected in **Groups / Parts**, click **`★ Save as Stamp`**.
3. Give it a name and click **OK**. It is now available in the **Stamp Shape → Preset** dropdown (and saved inside `.smod` project files).
4. To view or delete saved stamps later, open **File ▾ → ★ Manage Stamps…**.

### Mirror Mode, Dup & Mirror, and Split
Building a symmetrical fuselage or wing is much faster when you only edit one side:
1. Select your part, pick the symmetry axis (`Z`, `X`, or `Y`), and choose the **Mirror Plane** (**`World 0`** or **`Obj Center`**) under **Mirror Mode** in the Left Panel.
2. Click **Mirror** to split the part and display a live transparent reflection of the opposite half.
3. Edit one half normally. Click **Align Seam** if any centerline corners drift off the center plane, and click **Finish / Apply** when done.
4. **Dup & Mirror:** Creates a mirrored duplicate of the selected part across the chosen mirror axis and plane.
5. **Split:** Separates the two sides along the mirror plane into two independent objects (`(R)` / `(L)`, `(F)` / `(B)`, or `(T)` / `(B)`). Works both inside Mirror Mode (converting the live half and ghost half into two separate parts) and outside Mirror Mode (slicing any object that crosses the mirror plane).

### Booleans (CSG)
Select two overlapping parts and use the **Booleans** panel to:
- **Union:** Fuse both parts into one solid outer shell.
- **Subtract:** Carve the second part out of the first part (e.g., cutting a battery bay or wing saddle).
- **Intersect:** Keep only the volume where both parts overlap.

### Measure Tool (`M`)
Click **📏 Measure** (or press `M`) and click any two points in the scene. The Inspector displays the exact straight-line distance plus the `ΔX`, `ΔY`, and `ΔZ` distances in millimeters. When you switch to another tool, the measurement markers clear automatically.

---

## 8. Tracing Blueprints (Reference Image Planes)

You can bring 3-view plans or photos right into the 3D scene to model over:

1. In the Left Panel under **Reference Images**, click **`+ Side`**, **`+ Top`**, or **`+ Front`** and choose an image file from your computer.
2. Adjust **Opacity** (transparency), **Width**, and **X / Y / Z** position so your views line up.
3. **2-Point Calibration (`📏 2-Pt Scale`):** To make a blueprint match real-world millimeters exactly, click **`📏 2-Pt Scale`**, click two points on the image whose real distance you know (for example, the wingspan or fuselage length), type that distance in **mm**, and click **Apply**.

---

## 9. Aircraft Presets & the Parametric Wing Builder

### Starter Presets
In the Left Panel, click any preset to start with a ready-to-fly airframe you can customize:
- **✈ Trainer:** High-wing box fuselage, Clark-Y main wing, horizontal & vertical stabilizers, and wing ribs.
- **△ Flying Wing:** Swept KFm-2 flying wing with a center electronics pod.
- **⬡ Warbird Fuse:** Lofted octagonal fuselage ready for shaping into a scale warbird.

### Parametric Wing Builder (`📐 Wing Builder`)
Click **📐 Wing Builder** in the Left Panel to generate an accurate 3D wing in seconds:

- **Airfoil Catalog:**
  - **Clark-Y:** Classic flat-bottom trainer airfoil — easy to build out of foamboard and very forgiving to fly.
  - **NACA 00xx:** Symmetrical airfoil for aerobatics and 3D flying.
  - **NACA 2412 / NACA 4412:** Cambered airfoils for efficient cruise and lift.
  - **KFm-2 & KFm-3:** Kline-Fogelman stepped foamboard airfoils — built from flat stacked foam layers for ultra-fast construction with zero curved-skin folding.
  - **Flat Plate:** Simple flat foamboard wing or tail surface.
- **Geometry Controls:** Set **Wingspan**, **Root Chord**, **Tip Chord**, **Sweep**, **Dihedral** (upward V-angle for stability), **Washout** (tip twist to prevent tip stalls), **Thickness**, and **Facets** (how many flat foam panels approximate the curve).
- **Live Aerodynamics Readout:** As you adjust sliders, the builder calculates **Wing Area**, **Aspect Ratio**, **MAC (Mean Aerodynamic Chord)**, and the recommended **25%–30% CG (Center of Gravity)** location so you know where to balance your plane before you cut a single piece of foam.

---

## 10. Wing Ribs & the Rib Location Tool

FoamCAD generates internal wing ribs **live from your actual 3D wing mesh**, automatically inset by your chosen foamboard thickness so the skin wraps cleanly around them without sticking out at the trailing edge. Because ribs are sliced live from the 3D shape, **you can edit, scale, or reshape your wing at any time and your ribs will never be lost.**

### Defining Any Object as a Wing
1. Select any wing object in **Object (`1`)** mode.
2. In the Right Panel under **Inspector**, check **Define as Wing (Auto-Slice Ribs)**.
3. Choose the **Span Axis** (`Z`, `X`, or `Y` — whichever axis runs from wingtip to wingtip).
4. Choose how to space your ribs:
   - **Auto (Even):** Enter a rib count (for example, `3` ribs places a Root rib at `0%`, a Center rib at `50%`, and a Tip rib at `100%`).
   - **Manual (%):** Type comma-separated percentages along the half-span (for example, `0, 30, 65, 100`).

### Generating Live 3D Ribs & Using the Rib Location Slider
If you want to see and fine-tune individual ribs right inside your 3D model:

1. Select your Wing object and open the **Rib Location** section in the Right Panel.
2. Click **Generate 3D Ribs**. FoamCAD creates each rib as a clean single-face 3D object inside the wing (and saves them with your `.smod` project).
3. **Slide a Rib Along the Wing:** Select any generated 3D rib in the viewport or Parts list, then drag the **Span %** slider (`0%–100%`). As you slide the rib, FoamCAD recalculates its exact airfoil cross-section in real time to match the wing's taper, sweep, and dihedral at the new location.
4. **Mirror Opposite Rib Toggle:**
   - **On (Checked):** Moving a rib on the right wing automatically moves and recalculates its matching partner rib on the left wing.
   - **Off (Unchecked):** Moves only the single selected rib independently (useful for asymmetric servo or battery bays).

> **Important — Regenerating 3D Ribs After Mesh Edits:** Generated 3D rib objects are snapshots of the mesh at the time they were sliced; they **do not** auto-update if you later edit the parent mesh or run **Edit ▾ → ✨ Clean Up for Unwrap**. After reshaping or cleaning up a wing or fuselage, click **Generate 3D Ribs** again (or nudge a rib's **Span %** slider) to re-slice the ribs from the updated geometry.

### Using the Wing Rib Tool to Create Fuselage Bulkheads & Formers
You can use the exact same Wing Rib tool to slice internal bulkheads/formers inside **any** hollow 3D object — such as a fuselage, engine nacelle, or battery pod:

1. **Clean Up the Mesh First:** Select your fuselage and run **Edit ▾ → ✨ Clean Up for Unwrap** (welds duplicate vertices, unifies normals, merges coplanar triangles into quads, and snaps near-symmetric vertices across `Z = 0` so left/right sides slice identically).
2. **Enable Auto-Slice Ribs:** With the fuselage selected in **Object (`1`)** mode, check **Define as Wing (Auto-Slice Ribs)** in the Right Panel.
3. **Pick the Lengthwise Axis:** Set **Span Axis** to the axis that runs along the length of the object (for a standard fuselage running nose-to-tail, choose **`X`** instead of `Z`).
4. **Place & Generate Bulkheads:** Choose **Auto (Even)** or **Manual (%)** station percentages (for example, `0, 25, 55, 85, 100`), then click **Generate 3D Ribs**.
5. **Fine-Tune Stations:** Select any generated bulkhead and drag the **Span %** slider to position it right behind a motor mount, wing saddle, or battery bay — FoamCAD re-slices the cross-section live at the new station. If you later tweak the fuselage shape, re-run **Generate 3D Ribs** so the bulkheads match the updated mesh.

---

## 11. 2D Foamboard Patterns, Nesting & 1:1 Tiled Printing

Click **2D Pattern** in the top bar at any time to see your flat printable plans. The pattern updates automatically whenever you change your 3D model or sheet settings.

### Preparing Meshes: Clean Up for Unwrap (`Edit ▾ → ✨ Clean Up for Unwrap`)
Before unfolding a heavily edited or imported part onto 2D plans, select it and run **Edit ▾ → ✨ Clean Up for Unwrap**. It runs a safe, shape-preserving optimization pipeline (with full Undo support) to give you cleaner flat strips and symmetric rib slices:
1. **Weld Close/Duplicate Vertices (`≤ 0.25 mm`):** Closes tiny cracks that would otherwise split a continuous skin into extra islands.
2. **Remove Degenerate Faces & Orphan Vertices:** Deletes zero-area slivers and duplicate faces that cause bad normals or jagged cut lines.
3. **Unify Face Normals:** Ensures consistent outward winding so panels unfold cleanly without flipped faces.
4. **Merge Coplanar Triangles into Quads (`≤ 18°`):** Converts adjacent nearly-flat triangles back into convex quads so the unwrapper follows smooth strips.
5. **Gentle Quad Planarization (`≤ 0.5 mm` max move):** Slightly flattens twisted quads for cleaner flat-foam folding while barely changing the silhouette.
6. **Z-Symmetry Snap (`≤ 1.0 mm` tolerance):** Snaps near-symmetric vertices across the `Z = 0` centerline so left/right skins and bulkheads match identically.

> **Note — Clean Up & Tight Mating Seams:** Because Clean Up caps vertex movement to tiny tolerances (`≤ 0.25 mm` welding, `≤ 0.5 mm` planarization, `≤ 1.0 mm` Z-symmetry snap), any shift is negligible for hand-cut foamboard. However, if two separate parts are modeled to fit tightly together (for example, a laser-cut cowling meeting a fuselage), running Clean Up on each part independently can shift mating edges slightly in opposite directions. Run **Clean Up for Unwrap** *before* generating dependent parts (ribs, bulkheads, or mating cutouts), and inspect tight laser-cut seams afterward (or **Undo** if a mating edge shifts).

### Sheet & Material Settings
- **Sheet Size:** Choose standard **20" × 30" Dollar Tree Foamboard (DTFB)**, **30" × 20"**, **A1**, or **Depron** sheets.
- **Foam Thickness (mm):** Sets the skin-thickness inset used for wing ribs (default `5 mm` for standard foamboard).
- **Crease Angle (°):** Controls the angle threshold between flat panels that should be scored/folded vs. cut apart.

### Smart Automatic Nesting
FoamCAD's 2D polygon packer arranges your parts automatically using three priorities:
1. **Avoid Cutting Pieces:** A part is never split across sheets if it can fit whole in any orientation. Only if a part is larger than an entire sheet will FoamCAD cleanly divide it into labeled pieces (`(1/2)`, `(2/2)`, etc.).
2. **Fewest Sheets Possible:** Uses true 2D polygon nesting (not just bounding boxes), so smaller parts like ribs and stabilizers nest neatly into the empty space around L-shaped or curved fuselage skins.
3. **Align Straight Edges to Sheet Edges:** Parts with long straight edges are automatically rotated and snapped flush against the outer border of the foamboard sheet to save you extra cuts.

### Automatic Wing Details, Cutouts & Pattern Toggle (`P`)
- **Left & Right Root Ribs & Auto-Seam:** Symmetric wings automatically seam along the root centerline for clean half-wing unwrapping and include both **Root Rib (R)** and **Root Rib (L)**.
- **Separate Wing Tips:** Wing tip caps are automatically separated from the wing skins and clearly labeled **`Wing Tip (R)`** and **`Wing Tip (L)`** (or **`Wing Tip`** on single-sided wings).
- **Rib Location Marks:** Dashed purple lines are drawn directly onto the unfolded wing skins showing the exact line where each rib glues in.
- **Rib Datum Marks:** Every rib includes a green crosshair + circle datum mark located at the **vertical center of its thickest point** — ideal for aligning a spar or lining up ribs on a building board.
- **3D-to-2D Pattern Cutouts & `P` (Pattern) Toggle:** When two 3D parts intersect (such as a wing passing through a fuselage, or a spar passing through ribs), FoamCAD automatically projects the intersection cutout onto the 2D pattern. Each object in the **Groups / Parts** list has a **`P`** toggle:
  - **Active (green `P`, default):** The part is unwrapped onto the 2D sheet as usual.
  - **Inactive (dimmed `P`):** Marks the part as **Cutout-Only** — it is excluded from the 2D pattern sheets, while still projecting its cutout openings onto every other part it intersects.

### Reading the Plan Lines & Legend Sheet
FoamCAD automatically appends a dedicated **Legend & Notes Sheet** after your part sheets so you always have a clear key (and a reserved area for build notes):
- **Solid Red Line — 100% Through-Cut:** Cut all the way through the foam and both paper layers.
- **Dashed Blue Line — 50% Score Fold:** Cut through the top paper and foam only, leaving the bottom paper intact as a hinge.
- **Amber Shaded / Dashed — 45° Bevel / V-Groove:** Cut a 45° angled bevel or V-groove so thick foam folds cleanly to a sharp corner.
- **Dashed Purple Line — Rib Location Mark:** Glue/alignment line on a wing skin showing where a rib sits.
- **Green Crosshair — Rib Datum Mark:** Alignment reference at the vertical center of a rib's thickest point.
- **100 mm Scale Check Bar:** Measure this bar with a ruler after printing to confirm your printer printed at exact 1:1 scale (100% / "Actual Size", not "Fit to Page").

### Interactive 2D Tweaks & Exporting
- **Manual Adjustments:** Click and drag any piece on the 2D sheet to move it, or use **↻ 15°** to rotate and **⇄ Flip** to mirror it.
- **Export SVG:** Saves a 1:1 millimeter vector file ready for laser cutters, vinyl cutters, or Inkscape/Illustrator.
- **Export DXF:** Saves a 1:1 CAD file with separate layers (`CUT`, `SCORE`, `RIB_MARK`, and `DATUM`).
- **1:1 Tiled Print (US Letter / A4):** Splits your large foamboard sheets into overlapping home-printer pages with registration marks, automatically skips empty pages, and prints the **Legend & Notes Sheet** on its own clean page.

---

## 12. UV Unwrapping, 3D Painting & Transferring Marks to Plans

The **3D Paint** tool lets you draw directly onto your 3D aircraft — and **everything you paint automatically transfers onto your 2D foamboard cutting plans** (in the 2D Pattern view, **1:1 SVG** export, and **1:1 Tiled Print** pages).

### Why Paint on the 3D Model?

- **Paint Schemes & Liveries:** Sketch camouflage patterns, invasion stripes, racing stripes, roundels, or color-block boundaries on the 3D airplane so you can trace or mask them directly from the printed 1:1 plans.
- **Hardware & Component Locations:** Mark exact mounting spots for parts that are not made of foamboard — such as **landing gear mounts, gun barrels, servo cutouts, control horns, battery hatches, motor vents, or spar slots**. When you print the plans, those marks appear in the exact 1:1 location on each flat foam piece.

### Step-by-Step: Painting onto Your Model & Plans

1. **Select a Part:** Click the part you want to paint (for example, the fuselage or main wing).
2. **Enter 3D Paint Mode (`P`):** Click **🖌 Paint** in the top toolbar (or press `P`). If the part does not have a UV map yet, FoamCAD automatically unwraps it for you.
3. **Choose Brush Settings:** In the **UV Map & Unwrap** section of the Right Panel, pick a **Brush Color**, adjust the **Brush Size** slider, or toggle **Eraser** to remove mistakes. Click **Clear** to wipe all paint from the active part.
4. **Paint Directly on the 3D Model:** Click and drag on any surface of the airplane. Strokes stay cleanly inside each panel and update both the 3D view and the 2D UV preview live.
5. **View & Print on Your 2D Plans:** Switch to **2D Pattern** in the top bar. FoamCAD automatically maps your 3D painted strokes onto the matching flat foam pieces (even if a piece was rotated, flipped, or split across sheets). Your paint marks are included automatically when you click **SVG (1:1)** or **Print 1:1 (Letter / A4)**.

### Manual UV Controls & Textures (Optional)

- **Mark Seams:** In **Edge (`3`)** mode, select edges where the 3D shell should open up and click **Mark Seam** (or click **Auto Seams** to mark sharp edges automatically). Seams highlight in orange.
- **Unwrap UV:** Click **Unwrap UV** in the Right Panel to rebuild the 2D texture layout after changing seams.
- **Check or Load a Texture:** Click **Checker** to verify there is no stretching, or **Texture** to apply your own image file.
- **Export UV Maps:** Export the standalone UV layout as **SVG** (1:1 vector), **PNG Map** (clean template), or **PNG +Draw** (template with your 3D painted artwork included).

---

## 13. Saving, Opening & Importing/Exporting Files

Open the **File ▾** menu in the top toolbar for all project and file operations:

- **📄 New Project:** Clears the current scene, selections, active tool previews, paint/textures, and undo history (with a confirmation prompt if the scene has parts).
- **💾 Save (`Ctrl+S`) / 📂 Open (`.smod`):** FoamCAD's native project format. Saves everything losslessly: all parts, colors, `P` (Pattern / Cutout-Only) flags, wing definitions, live 3D rib metadata, loose reference points/edges, mirror settings, UV seams, 3D painted artwork, and your custom stamps.
- **⬇ Export / ⬆ Import OBJ (`.obj`):** Standard 3D mesh format with named parts and UV coordinates for sharing with Blender or other 3D apps.
- **⬇ Export / ⬆ Import STL (`.stl`):** Standard 3D printing format (binary export, binary/ASCII import).

---

## 14. Keyboard Shortcuts Reference

Press **`?`** (or open **Docs ▾ → ⌨ Keyboard Shortcuts**) at any time to view this reference inside FoamCAD.

| Key | Action |
|---|---|
| `1` / `2` / `3` / `4` | Switch to Object / Face / Edge / Vertex mode |
| `S` | Toggle **Box Select** (Left→Right: touching/inside; Right→Left: fully inside; `Shift+Drag` adds) |
| `Shift + Click` | Select multiple objects, faces, edges, or vertices |
| `Alt + Click` (Edge mode) | Select an entire connected edge loop |
| `F` | Fill a hole from 3+ selected edges |
| `K` | Knife tool (cut faces or create loose 2-vertex edges in active object) |
| `L` | Draw / Line tool (create a new point, edge, or shape object) |
| `P` | 3D Paint tool |
| `M` | Measure tool |
| `Ctrl + X` / `Ctrl + Y` / `Ctrl + Z` | Focus Transform **Move X / Y / Z** |
| `Tab + A` / `X` / `Y` / `Z` | Focus Transform **Scale All / X / Y / Z** |
| `5` | Toggle Perspective / Orthographic camera |
| `7` / `8` / `9` / `0` | Top (XZ) / Front (YZ) / Side (XY) / 3D Perspective view |
| `N` | Align camera straight at the selected face (`⊥ Face`) |
| `V` | Toggle Solid display mode |
| `X` | Toggle X-Ray (see-through) display mode |
| `Enter` / `Esc` | Confirm or cancel active tool / transform |
| `Delete` / `Backspace` | Delete selected object, face, edge, or vertex |
| `Ctrl + Shift + Z` / `Ctrl + Shift + Y` | Undo / Redo |
| `Ctrl + S` | Save project (`.smod`) |
| `?` | Open Keyboard Shortcuts popup |
