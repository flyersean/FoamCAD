// FoamCAD — Interactive 2D Pattern Sheet Renderer
export class PatternView2D {
  constructor(canvas, onStatsUpdate, onLayoutChange) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStatsUpdate = onStatsUpdate;
    this.onLayoutChange = onLayoutChange;

    this.data = null; // { islands, sheetW, sheetH, thickness }
    this.showLabels = true;
    this.showDatums = false;
    this.selectedIslandId = null;
    this.highlightedFaceId = null;

    // Viewport camera (world coords in mm)
    this.cam = { x: -40, y: -40, zoom: 0.75 };
    this.sheetGap = 35;

    this._dragMode = null; // 'pan' | 'island'
    this._dragStart = { x: 0, y: 0 };
    this._islandOrig = { x: 0, y: 0 };
    this._dragBeforeLayout = null;

    this._bindEvents();
    this.resize();
  }

  setHighlightedFace(faceId) {
    this.highlightedFaceId = faceId;
    this.render();
  }

  snapshotLayout() {
    if (!this.data) return null;
    return this.data.islands.map(i => ({
      id: i.id,
      x: i.x,
      y: i.y,
      sheetIndex: i.sheetIndex,
      rotation: i.rotation || 0
    }));
  }

  restoreLayout(layout) {
    if (!this.data || !layout) return;
    const byId = new Map(layout.map(s => [s.id, s]));
    for (const isl of this.data.islands) {
      const s = byId.get(isl.id);
      if (s) {
        isl.x = s.x;
        isl.y = s.y;
        isl.sheetIndex = s.sheetIndex;
        isl.rotation = s.rotation;
      }
    }
    this.render();
  }

  setData(patternData) {
    this.data = patternData;
    this.selectedIslandId = null;
    this.fitToView();
    this._updateStats();
    this.render();
  }

  setShowLabels(val) {
    this.showLabels = val;
    this.render();
  }

  setShowDatums(val) {
    this.showDatums = val;
    this.render();
  }

  flipSelected() {
    if (!this.data || this.selectedIslandId == null) return;
    const isl = this.data.islands.find(i => i.id === this.selectedIslandId);
    if (!isl) return;
    const before = this.snapshotLayout();
    isl.flipped = !isl.flipped;
    if (this.onLayoutChange) this.onLayoutChange(before);
    this.render();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  fitToView() {
    if (!this.data) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(rect.width, 300);
    const h = Math.max(rect.height, 300);
    const numPartSheets = Math.max(1, ...this.data.islands.map(i => i.sheetIndex + 1));
    const legendSheetIdx = this.data.legendSheetIndex != null ? this.data.legendSheetIndex : numPartSheets;
    const numSheets = Math.max(numPartSheets, legendSheetIdx + 1);
    const totalW = numSheets * this.data.sheetW + (numSheets - 1) * this.sheetGap;
    const totalH = this.data.sheetH;

    const pad = 40;
    const zoom = Math.min((w - pad * 2) / totalW, (h - pad * 2) / totalH);
    this.cam.zoom = Math.max(0.1, Math.min(zoom, 4));
    this.cam.x = (w / this.cam.zoom - totalW) / -2;
    this.cam.y = (h / this.cam.zoom - totalH) / -2;
    this.render();
  }

  rotateSelected(deg = 15) {
    if (!this.data || this.selectedIslandId == null) return;
    const isl = this.data.islands.find(i => i.id === this.selectedIslandId);
    if (!isl) return;
    const before = this.snapshotLayout();
    isl.rotation = ((isl.rotation || 0) + deg) % 360;
    if (this.onLayoutChange) this.onLayoutChange(before);
    this.render();
  }

  screenToWorld(sx, sy) {
    return {
      x: sx / this.cam.zoom + this.cam.x,
      y: sy / this.cam.zoom + this.cam.y
    };
  }

  _hitTestIsland(wx, wy) {
    if (!this.data) return null;
    for (let i = this.data.islands.length - 1; i >= 0; i--) {
      const isl = this.data.islands[i];
      const ox = isl.sheetIndex * (this.data.sheetW + this.sheetGap) + isl.x;
      const oy = isl.y;
      if (wx >= ox && wx <= ox + isl.width && wy >= oy && wy <= oy + isl.height) {
        return isl;
      }
    }
    return null;
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const w = this.screenToWorld(sx, sy);

      if (e.button === 0) {
        const hit = this._hitTestIsland(w.x, w.y);
        if (hit) {
          this.selectedIslandId = hit.id;
          this._dragMode = 'island';
          this._dragStart = w;
          this._islandOrig = { x: hit.x, y: hit.y, sheetIndex: hit.sheetIndex };
          this._dragBeforeLayout = this.snapshotLayout();
          this.canvas.setPointerCapture(e.pointerId);
          this.render();
          return;
        }
        this.selectedIslandId = null;
      }

      this._dragMode = 'pan';
      this._dragStart = { x: sx, y: sy, camX: this.cam.x, camY: this.cam.y };
      this.canvas.setPointerCapture(e.pointerId);
      this.render();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragMode) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this._dragMode === 'pan') {
        this.cam.x = this._dragStart.camX - (sx - this._dragStart.x) / this.cam.zoom;
        this.cam.y = this._dragStart.camY - (sy - this._dragStart.y) / this.cam.zoom;
        this.render();
      } else if (this._dragMode === 'island' && this.selectedIslandId != null) {
        const w = this.screenToWorld(sx, sy);
        const isl = this.data.islands.find(i => i.id === this.selectedIslandId);
        if (isl) {
          isl.x = this._islandOrig.x + (w.x - this._dragStart.x);
          isl.y = this._islandOrig.y + (w.y - this._dragStart.y);
          this.render();
        }
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this._dragMode === 'island' && this._dragBeforeLayout && this.selectedIslandId != null) {
        const isl = this.data?.islands.find(i => i.id === this.selectedIslandId);
        if (isl && (Math.abs(isl.x - this._islandOrig.x) > 0.01 || Math.abs(isl.y - this._islandOrig.y) > 0.01)) {
          if (this.onLayoutChange) this.onLayoutChange(this._dragBeforeLayout);
        }
      }
      this._dragBeforeLayout = null;
      this._dragMode = null;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch {}
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = this.screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.cam.zoom = Math.max(0.08, Math.min(8, this.cam.zoom * factor));
      const after = this.screenToWorld(sx, sy);
      this.cam.x += before.x - after.x;
      this.cam.y += before.y - after.y;
      this.render();
    }, { passive: false });
  }

  _updateStats() {
    if (!this.onStatsUpdate) return;
    if (!this.data || this.data.islands.length === 0) {
      this.onStatsUpdate('No patterns unwrapped yet.');
      return;
    }
    const numSheets = Math.max(1, ...this.data.islands.map(i => i.sheetIndex + 1));
    let chamfers = 0;
    for (const isl of this.data.islands) {
      chamfers += isl.foldEdges.filter(f => f.needsChamfer).length;
    }
    this.onStatsUpdate(
      `${this.data.islands.length} pattern(s) on ${numSheets} sheet(s) · ${chamfers} chamfered bend(s) · ${this.data.thickness}mm foam`
    );
  }

  render() {
    const ctx = this.ctx;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w < 10 || h < 10) return;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0c1015';
    ctx.fillRect(0, 0, w, h);

    if (!this.data || this.data.islands.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Click "Unwrap 3D → 2D" to generate foamboard cutting patterns.', w / 2, h / 2);
      return;
    }

    ctx.save();
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    const { islands, sheetW, sheetH } = this.data;
    const numPartSheets = Math.max(1, ...islands.map(i => i.sheetIndex + 1));
    const legendSheetIdx = this.data.legendSheetIndex != null ? this.data.legendSheetIndex : numPartSheets;
    const numSheets = Math.max(numPartSheets, legendSheetIdx + 1);

    // Draw Foamboard Sheets + Dedicated Legend & Notes Sheet
    for (let s = 0; s < numSheets; s++) {
      const sx = s * (sheetW + this.sheetGap);
      const isLegendSheet = s === legendSheetIdx;
      ctx.fillStyle = '#18202c';
      ctx.fillRect(sx, 0, sheetW, sheetH);

      // Subtle 50mm grid on sheet
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1 / this.cam.zoom;
      ctx.beginPath();
      for (let gx = 50; gx < sheetW; gx += 50) {
        ctx.moveTo(sx + gx, 0); ctx.lineTo(sx + gx, sheetH);
      }
      for (let gy = 50; gy < sheetH; gy += 50) {
        ctx.moveTo(sx, gy); ctx.lineTo(sx + sheetW, gy);
      }
      ctx.stroke();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5 / this.cam.zoom;
      ctx.strokeRect(sx, 0, sheetW, sheetH);

      ctx.fillStyle = '#94a3b8';
      ctx.font = `${12 / this.cam.zoom}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      const title = isLegendSheet
        ? `Legend & Notes Sheet (${sheetW} × ${sheetH} mm)`
        : `Sheet ${s + 1} (${sheetW} × ${sheetH} mm)`;
      ctx.fillText(title, sx + 6 / this.cam.zoom, -8 / this.cam.zoom);

      // Dedicated Legend & Notes Sheet content
      if (isLegendSheet) {
        const lx = sx + 15;
        const ly = 15;
        const lw = 140;
        const lh = 58;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.8 / this.cam.zoom;
        ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeRect(lx, ly, lw, lh);

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';

        // Title
        ctx.font = `700 5.5px system-ui, sans-serif`;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText('FOAMCAD PLAN LEGEND', lx + 6, ly + 8);

        ctx.font = `600 5px system-ui, sans-serif`;

        // 1. 100% Through-Cut
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1.4 / this.cam.zoom;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(lx + 6, ly + 15); ctx.lineTo(lx + 24, ly + 15);
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.fillText('100% Through-Cut', lx + 28, ly + 15);

        // 2. Interior Cutout (Hole)
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.4 / this.cam.zoom;
        ctx.setLineDash([6 / this.cam.zoom, 2 / this.cam.zoom, 1.5 / this.cam.zoom, 2 / this.cam.zoom]);
        ctx.beginPath();
        ctx.moveTo(lx + 6, ly + 22.5); ctx.lineTo(lx + 24, ly + 22.5);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#6ee7b7';
        ctx.fillText('Interior Cutout (Hole)', lx + 28, ly + 22.5);

        // 3. 50% Score Fold
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.2 / this.cam.zoom;
        ctx.setLineDash([4 / this.cam.zoom, 2.5 / this.cam.zoom]);
        ctx.beginPath();
        ctx.moveTo(lx + 6, ly + 30); ctx.lineTo(lx + 24, ly + 30);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText('50% Score Fold', lx + 28, ly + 30);

        // 4. 45° Bevel / V-Groove
        ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.fillRect(lx + 6, ly + 35.5, 18, 4.5);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 0.8 / this.cam.zoom;
        ctx.setLineDash([2 / this.cam.zoom, 2 / this.cam.zoom]);
        ctx.strokeRect(lx + 6, ly + 35.5, 18, 4.5);
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('45° Bevel / V-Groove', lx + 28, ly + 37.7);

        // 5. 100 mm Scale Check
        const barX1 = lx + 10;
        const barX2 = lx + 110;
        const barY = ly + 51;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1 / this.cam.zoom;
        ctx.beginPath();
        ctx.moveTo(barX1, barY - 3); ctx.lineTo(barX1, barY);
        ctx.lineTo(barX2, barY); ctx.lineTo(barX2, barY - 3);
        ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.font = `600 4.8px system-ui, sans-serif`;
        ctx.fillText('100 mm (1:1 Scale Check)', (barX1 + barX2) / 2, barY - 4);

        // Reserved Build Notes area
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 0.8 / this.cam.zoom;
        ctx.setLineDash([4 / this.cam.zoom, 3 / this.cam.zoom]);
        ctx.strokeRect(sx + 15, 75, sheetW - 30, sheetH - 90);
        ctx.setLineDash([]);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = `700 5.5px system-ui, sans-serif`;
        ctx.fillText('BUILD NOTES', sx + 22, 84);

        ctx.restore();
      }
    }

    // Draw Pattern Islands
    for (const isl of islands) {
      const sx = isl.sheetIndex * (sheetW + this.sheetGap);
      const ox = sx + isl.x;
      const oy = isl.y;
      const cx = isl.width / 2;
      const cy = isl.height / 2;
      const isSel = isl.id === this.selectedIslandId;

      // Single-edge datum dimensions (measured from Left & Top edges of sheet)
      if (this.showDatums) {
        ctx.save();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1 / this.cam.zoom;
        ctx.setLineDash([4 / this.cam.zoom, 3 / this.cam.zoom]);
        ctx.beginPath();
        ctx.moveTo(sx, oy); ctx.lineTo(ox, oy);
        ctx.moveTo(ox, 0); ctx.lineTo(ox, oy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#4ade80';
        ctx.font = `600 ${10 / this.cam.zoom}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`X:${Math.round(isl.x)}`, (sx + ox) / 2, oy - 4 / this.cam.zoom);
        ctx.textAlign = 'left';
        ctx.fillText(`Y:${Math.round(isl.y)}`, ox + 4 / this.cam.zoom, oy / 2);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(ox + cx, oy + cy);
      ctx.rotate(((isl.rotation || 0) * Math.PI) / 180);
      if (isl.flipped) ctx.scale(-1, 1);
      ctx.translate(-cx, -cy);

      // Face fills
      for (const f of isl.faces) {
        const isHighlighted = this.highlightedFaceId != null && f.faceId === this.highlightedFaceId;
        ctx.beginPath();
        f.pts2d.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
        ctx.closePath();
        if (isHighlighted) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5 / this.cam.zoom;
          ctx.stroke();
        } else {
          ctx.fillStyle = isSel ? 'rgba(56, 189, 248, 0.22)' : 'rgba(226, 232, 240, 0.14)';
          ctx.fill();
        }
      }

      // 3D Painted Markings (paint schemes, landing gear / gun barrel / hardware locations)
      if (isl.paintCanvas) {
        ctx.drawImage(isl.paintCanvas, 0, 0, isl.width, isl.height);
      }

      // Chamfer / Bevel Zones + Score Lines
      for (const fe of isl.foldEdges) {
        if (fe.needsChamfer && fe.bevelWidth > 0.2) {
          const dx = fe.p2.x - fe.p1.x;
          const dy = fe.p2.y - fe.p1.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * (fe.bevelWidth / 2);
          const ny = (dx / len) * (fe.bevelWidth / 2);

          ctx.beginPath();
          ctx.moveTo(fe.p1.x + nx, fe.p1.y + ny);
          ctx.lineTo(fe.p2.x + nx, fe.p2.y + ny);
          ctx.lineTo(fe.p2.x - nx, fe.p2.y - ny);
          ctx.lineTo(fe.p1.x - nx, fe.p1.y - ny);
          ctx.closePath();
          ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 0.8 / this.cam.zoom;
          ctx.setLineDash([2 / this.cam.zoom, 2 / this.cam.zoom]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Score line
        ctx.beginPath();
        ctx.moveTo(fe.p1.x, fe.p1.y);
        ctx.lineTo(fe.p2.x, fe.p2.y);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.4 / this.cam.zoom;
        ctx.setLineDash([5 / this.cam.zoom, 3 / this.cam.zoom]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (this.showLabels) {
          const mx = (fe.p1.x + fe.p2.x) / 2;
          const my = (fe.p1.y + fe.p2.y) / 2;
          ctx.fillStyle = fe.needsChamfer ? '#fbbf24' : '#7dd3fc';
          ctx.font = `600 ${10 / this.cam.zoom}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          const txt = fe.needsChamfer
            ? `${Math.round(fe.angleDeg)}° · B:${fe.bevelWidth.toFixed(1)}mm`
            : `${Math.round(fe.angleDeg)}°`;
          ctx.fillText(txt, mx, my - 3 / this.cam.zoom);
        }
      }

      // Rib Location Marks on Wing Skins
      if (isl.ribMarks && isl.ribMarks.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.2 / this.cam.zoom;
        ctx.setLineDash([4 / this.cam.zoom, 2.5 / this.cam.zoom]);
        ctx.beginPath();
        for (const rm of isl.ribMarks) {
          ctx.moveTo(rm.p1.x, rm.p1.y);
          ctx.lineTo(rm.p2.x, rm.p2.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Outer Cut Lines & Interior Hole Cutout Lines
      ctx.beginPath();
      let hasCutouts = false;
      for (const ce of isl.cutEdges) {
        if (ce.isCutout) { hasCutouts = true; continue; }
        ctx.moveTo(ce.p1.x, ce.p1.y);
        ctx.lineTo(ce.p2.x, ce.p2.y);
      }
      ctx.strokeStyle = isSel ? '#fb7185' : '#f43f5e';
      ctx.lineWidth = (isSel ? 2.4 : 1.7) / this.cam.zoom;
      ctx.stroke();

      if (hasCutouts) {
        ctx.save();
        ctx.beginPath();
        for (const ce of isl.cutEdges) {
          if (!ce.isCutout) continue;
          ctx.moveTo(ce.p1.x, ce.p1.y);
          ctx.lineTo(ce.p2.x, ce.p2.y);
        }
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = (isSel ? 2.2 : 1.7) / this.cam.zoom;
        ctx.setLineDash([6 / this.cam.zoom, 2 / this.cam.zoom, 1.5 / this.cam.zoom, 2 / this.cam.zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Rib Datum Mark (vertical center at thickest point)
      if (isl.datum) {
        const dx = isl.datum.x;
        const dy = isl.datum.y;
        const r = Math.max(3.5, 4.5 / this.cam.zoom);
        ctx.save();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.2 / this.cam.zoom;
        ctx.beginPath();
        ctx.moveTo(dx - r, dy); ctx.lineTo(dx + r, dy);
        ctx.moveTo(dx, dy - r); ctx.lineTo(dx, dy + r);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(dx, dy, Math.max(1.4, 2 / this.cam.zoom), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Island ID / Label badge
      ctx.fillStyle = isl.isRib ? '#fbbf24' : 'rgba(226, 232, 240, 0.78)';
      ctx.font = `600 ${11 / this.cam.zoom}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(isl.label || `#${isl.id}`, cx, cy);

      ctx.restore();
    }

    ctx.restore();
  }
}
