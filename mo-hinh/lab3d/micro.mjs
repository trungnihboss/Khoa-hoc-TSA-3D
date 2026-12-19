// Synchronized Real-Time Microscopic Particle Simulator (Canvas 2D High-DPI).
// Driven 100% by the Chemistry Engine's live vessel state (getMicroSnapshot / Bench state).
// Visualizes electrolytic dissociation, hydration shells, thermal motion (sqrt(T)), diffusion,
// stirring vortex, crystal lattice nucleation/dissolution, gas evolution, and collision flashes.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function hexAlpha(hex, a) {
  const s = (hex || '#9ad8ff').replace('#', '');
  if (s.length !== 6) return `rgba(154,216,255,${a})`;
  return `rgba(${parseInt(s.slice(0, 2), 16)},${parseInt(s.slice(2, 4), 16)},${parseInt(s.slice(4, 6), 16)},${a})`;
}

export class MicroSimulator {
  constructor(canvas, legendEl, noteEl, tooltipEl) {
    this.canvas = canvas;
    this.legendEl = legendEl;
    this.noteEl = noteEl;
    this.tooltipEl = tooltipEl;
    this.particles = [];
    this.waters = [];
    this.flashes = [];
    this.zoom = 1.0;
    this.slowMo = 1.0;
    this.paused = false;
    this.showWater = true;
    this.alignFibers = true;
    this.animT = 0;
    this.lastKey = '';
    this.lastEventTime = -1;
    this.hovered = null;
    this.pointer = {x: -999, y: -999, active: false};
    this.unitMmol = 1;
    this.initWaterField();
    this.bindPointer();
  }

  initWaterField() {
    this.waters = [];
    for (let i = 0; i < 42; i++) {
      this.waters.push({
        x: Math.random(),
        y: 0.16 + Math.random() * 0.80,
        vx: (Math.random() - 0.5) * 0.08,
        vy: (Math.random() - 0.5) * 0.08,
        ang: Math.random() * TAU,
        vang: (Math.random() - 0.5) * 1.4,
      });
    }
  }

  bindPointer() {
    const c = this.canvas;
    if (!c) return;
    c.addEventListener('pointermove', e => {
      const r = c.getBoundingClientRect();
      this.pointer = {x: e.clientX - r.left, y: e.clientY - r.top, active: true};
    });
    c.addEventListener('pointerleave', () => {
      this.pointer.active = false;
      this.hovered = null;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
    });
  }

  syncSnapshot(snap) {
    if (!snap) return;
    // Build target species quotas from live Chemistry Engine state (strictly synchronized!)
    const allGroups = [];
    for (const ion of snap.ions || []) {
      allGroups.push({
        key: 'ion:' + ion.symbol,
        label: ion.symbol,
        charge: ion.charge,
        color: ion.color,
        radius: 13 * (ion.radius || 0.85),
        moles: ion.moles,
        phase: 'ion',
        concM: snap.ml > 0 ? (ion.moles * 1000 / snap.ml) : null,
      });
    }
    for (const mol of snap.molecules || []) {
      allGroups.push({
        key: 'mol:' + mol.id,
        label: mol.formula,
        charge: 0,
        color: mol.color || '#a5d8ff',
        radius: 15,
        moles: mol.moles,
        phase: mol.phase || 'aq',
        shape: mol.shape || 'mol',
        concM: snap.ml > 0 ? (mol.moles * 1000 / snap.ml) : null,
      });
    }
    for (const sol of snap.solids || []) {
      allGroups.push({
        key: 'sol:' + sol.id,
        label: sol.formula + (sol.shape === 'metal' ? '' : '↓'),
        charge: 0,
        color: sol.color || '#e9ecef',
        radius: 11.8,
        moles: sol.moles,
        phase: 'solid',
        shape: sol.shape || 'crystal',
        settled: sol.settled ?? 0.85,
        concM: null,
      });
    }
    for (const gas of snap.gases || []) {
      allGroups.push({
        key: 'gas:' + gas.id,
        label: gas.formula + '↑',
        charge: 0,
        color: gas.color || '#d8f3ff',
        radius: 12.2,
        moles: gas.moles,
        phase: 'gas',
        shape: gas.shape || 'diatomic',
        concM: null,
      });
    }

    const totalMoles = allGroups.reduce((s, g) => s + g.moles, 0);
    const maxParticles = 54;
    this.unitMmol = totalMoles > 0 ? Math.max(0.01, (totalMoles * 1000) / Math.min(maxParticles, Math.max(12, allGroups.length * 6))) : 0;

    // Assign proportional particle counts (at least 2 per active species so trace ions/solids remain visible)
    const quotas = new Map();
    if (totalMoles > 0) {
      let budget = maxParticles;
      const weights = allGroups.map(g => Math.sqrt(g.moles / totalMoles));
      const wSum = weights.reduce((a, b) => a + b, 0) || 1;
      for (let i = 0; i < allGroups.length; i++) {
        const g = allGroups[i];
        const cap = g.phase === 'solid' ? 18 : g.phase === 'gas' ? 10 : 14;
        const cnt = clamp(Math.round((weights[i] / wSum) * budget), 2, cap);
        quotas.set(g.key, {group: g, count: cnt});
      }
    }

    // Reconcile live particle array smoothly (preserving momentum of existing particles!)
    const kept = [];
    const byKey = new Map();
    for (const p of this.particles) {
      const q = quotas.get(p.key);
      if (!q) continue;
      const list = byKey.get(p.key) || [];
      if (list.length < q.count) {
        p.color = q.group.color;
        p.moles = q.group.moles;
        p.concM = q.group.concM;
        p.settled = q.group.settled ?? 0;
        p.shape = q.group.shape || p.shape || 'mol';
        list.push(p);
        byKey.set(p.key, list);
        kept.push(p);
      }
    }

    // Spawn newly formed or added particles (top injection if unmixed, bottom lattice if solid!)
    let latticeIdx = 0;
    for (const [key, {group, count}] of quotas.entries()) {
      const existing = byKey.get(key) || [];
      for (let i = existing.length; i < count; i++) {
        const isSolid = group.phase === 'solid';
        const isGas = group.phase === 'gas';
        const spawnY = isSolid
          ? 0.80 + Math.random() * 0.14
          : isGas
            ? 0.50 + Math.random() * 0.35
            : snap.unmixed > 0.25
              ? 0.16 + Math.random() * 0.22
              : 0.20 + Math.random() * 0.62;
        const angle = Math.random() * TAU;
        const spd = isSolid ? 0.02 : isGas ? 0.24 : 0.14 + Math.random() * 0.12;
        kept.push({
          key,
          label: group.label,
          charge: group.charge,
          color: group.color,
          radius: group.radius,
          phase: group.phase,
          shape: group.shape || 'mol',
          moles: group.moles,
          concM: group.concM,
          settled: group.settled ?? 0.85,
          x: 0.08 + Math.random() * 0.84,
          y: spawnY,
          vx: Math.cos(angle) * spd,
          vy: isGas ? -Math.abs(spd) : Math.sin(angle) * spd,
          ang: Math.random() * TAU,
          vang: (Math.random() - 0.5) * 1.8,
          latSlot: latticeIdx++,
          pulse: 1.0,
        });
      }
    }
    this.particles = kept;

    // Trigger reaction collision flash when a new reaction event occurs
    if (snap.recentEvent && snap.recentEvent.time !== this.lastEventTime) {
      this.lastEventTime = snap.recentEvent.time;
      for (let i = 0; i < 6; i++) {
        this.flashes.push({
          x: 0.18 + Math.random() * 0.64,
          y: 0.28 + Math.random() * 0.44,
          t: 0,
          label: snap.recentEvent.eq,
        });
      }
    }

    // Update species legend bar cleanly
    if (this.legendEl) {
      const legendHtml = allGroups.map(g => {
        const badge = g.phase === 'solid' ? ' (rắn)' : g.phase === 'gas' ? ' (khí)' : '';
        return `<span><i style="background:${g.color}"></i>${g.label}${badge}</span>`;
      }).join('') + (this.showWater && snap.hasWater ? `<span><i style="background:#56a8dc;opacity:.55"></i>H₂O (dung môi)</span>` : '');
      if (this.legendEl.innerHTML !== legendHtml) this.legendEl.innerHTML = legendHtml;
    }

    // Clear scientific disclaimer with exact dynamic state readout (special polymer note when polymers present!)
    if (this.noteEl) {
      const tempTxt = `${(snap.temp ?? 25).toFixed(1).replace('.', ',')} °C`;
      if (snap.polymers?.length > 0) {
        const p0 = snap.polymers[0];
        const mTxt = p0.mech === 'condensation' ? `Trùng ngưng (tách ${p0.byproduct || 'H₂O/HCl'})`
          : p0.mech === 'ring_opening' ? 'Trùng hợp mở vòng (0 sản phẩm phụ)'
          : p0.mech === 'regenerated' ? 'Tái sinh / bán tổng hợp từ xenlulozơ'
          : p0.mech === 'natural' ? 'Polymer thiên nhiên'
          : 'Trùng hợp cộng (0 sản phẩm phụ)';
        const note = `${p0.label} · ${mTxt} · Cơ chế & tỉ lượng mắt xích đã kiểm chứng; số mắt xích trên hình là minh họa rút gọn.`;
        if (this.noteEl.textContent !== note) this.noteEl.textContent = note;
      } else {
        const scaleTxt = totalMoles > 0 ? `1 hạt minh họa ≈ ${this.unitMmol.toFixed(2).replace('.', ',')} mmol` : 'Bình hiện chưa có chất tan/rắn';
        const note = `${snap.vesselName || 'Bình đang chọn'} · T = ${tempTxt} · ${scaleTxt} · Kích thước, màu sắc & số hạt là biểu diễn trực quan không theo tỉ lệ Avogadro.`;
        if (this.noteEl.textContent !== note) this.noteEl.textContent = note;
      }
    }
  }

  drawPolymerChains(ctx, snap, w, h) {
    const polys = snap.polymers;
    if (!polys?.length) return;
    const poly = polys[0];
    const isFiber = Boolean(poly.fiber);
    const aligned = isFiber && this.alignFibers;
    const nChains = w < 460 ? 3 : 4;
    const nLinks = w < 460 ? 6 : 8;
    const isCopoly = poly.mech === 'condensation' && (poly.id === 'Nylon66' || poly.id === 'PET');
    const padX = w * 0.14;
    const spanX = w - padX * 2;
    const stepX = spanX / Math.max(1, nLinks - 1);
    const hdrY = w < 460 ? 78 : 96;
    const topY = hdrY + (w < 460 ? 44 : 52);
    const footY = h - (w < 460 ? 68 : 88);
    const rowGap = Math.max(26, Math.min(52, (footY - topY - 22) / Math.max(1, nChains - 1)));
    const beadR = clamp(w * 0.016, 7, 12);

    ctx.save();
    // Subtle mechanism header badge inside micro view (drawn in screen space so zoom never clips it!)
    const mechVi = poly.mech === 'condensation' ? `TRÙNG NGƯNG · tách ${poly.byproduct || 'H₂O/HCl'}`
      : poly.mech === 'ring_opening' ? 'TRÙNG HỢP MỞ VÒNG · không tách phụ'
      : poly.mech === 'regenerated' ? 'TÁI SINH / BÁN TỔNG HỢP XENLULOZƠ'
      : poly.mech === 'natural' ? 'MẠCH POLYMER THIÊN NHIÊN'
      : 'TRÙNG HỢP CỘNG · không tách phụ';
    const hdrTxt = `${poly.label}  ·  ${mechVi}  ·  ${poly.bond || ''}`;
    ctx.font = `650 ${w < 460 ? 9.5 : 11.5}px "Segoe UI", system-ui, sans-serif`;
    const hw = Math.min(w - 28, ctx.measureText(hdrTxt).width + 24);
    ctx.fillStyle = 'rgba(7,24,42,0.88)';
    ctx.strokeStyle = 'rgba(106,230,212,0.62)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect((w - hw) * 0.5, hdrY, hw, 24, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a6f4ea';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hdrTxt, w * 0.5, hdrY + 12, hw - 12);

    // Build repeating unit coordinates for each chain
    const chains = [];
    for (let c = 0; c < nChains; c++) {
      const pts = [];
      const cyBase = topY + c * rowGap;
      for (let i = 0; i < nLinks; i++) {
        const phase = this.animT * 1.4 + c * 1.35 + i * 0.7;
        const x = padX + i * stepX + (aligned ? 0 : Math.sin(phase * 0.65) * 7);
        const y = aligned
          ? cyBase + Math.sin(this.animT * 1.8 + i * 0.8 + c) * 2.5
          : cyBase + Math.sin(i * 1.15 + c * 2.1 + this.animT * 0.9) * (rowGap * 0.36);
        pts.push({x, y});
      }
      chains.push(pts);
    }

    // Draw dashed inter-chain hydrogen bonds / dipole attractions for aligned fibers!
    if (poly.hbond && aligned && chains.length > 1) {
      ctx.strokeStyle = 'rgba(255,212,102,0.52)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let c = 0; c < chains.length - 1; c++) {
        for (let i = 1; i < nLinks; i += 2) {
          ctx.moveTo(chains[c][i].x, chains[c][i].y);
          ctx.lineTo(chains[c + 1][i].x, chains[c + 1][i].y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw polymer backbone bonds + repeating monomer units
    for (let c = 0; c < chains.length; c++) {
      const pts = chains[c];
      // Covalent backbone bar
      ctx.strokeStyle = 'rgba(224,244,255,0.88)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.stroke();

      // Draw monomer beads / glucopyranose rings
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const col = isCopoly ? (i % 2 === 0 ? poly.unitA : poly.unitB) : (i % 2 === 0 ? poly.unitA : (poly.unitB || poly.unitA));
        if (poly.rings) {
          ctx.fillStyle = col;
          ctx.strokeStyle = '#102437';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = k * TAU / 6;
            const hx = pt.x + Math.cos(a) * (beadR * 1.15);
            const hy = pt.y + Math.sin(a) * (beadR * 1.15);
            if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = col;
          ctx.strokeStyle = '#092030';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, beadR, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        // Unit label A / B on copolymers or M on homopolymers
        ctx.fillStyle = '#071a26';
        ctx.font = `700 ${Math.max(8, beadR * 0.85)}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isCopoly ? (i % 2 === 0 ? 'A' : 'B') : (poly.rings ? 'G' : 'M'), pt.x, pt.y);
      }

      // Drifting condensation byproduct badges (H₂O / HCl) right beside amide/ester linkages!
      if (poly.mech === 'condensation' && poly.byproduct) {
        const bpLbl = poly.byproduct.includes('HCl') ? 'HCl' : 'H₂O';
        for (let i = 1; i < pts.length - 1; i += 3) {
          const drift = ((this.animT * 0.55 + i * 0.37 + c * 0.21) % 1);
          const bx = (pts[i].x + pts[i + 1].x) * 0.5;
          const by = (pts[i].y + pts[i + 1].y) * 0.5 - 12 - drift * 18;
          ctx.globalAlpha = Math.max(0.12, 1 - drift);
          ctx.fillStyle = bpLbl === 'HCl' ? '#ff922b' : '#74c0fc';
          ctx.beginPath(); ctx.arc(bx, by, 5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#e7f5ff';
          ctx.font = '650 9px "Segoe UI", system-ui, sans-serif';
          ctx.fillText(bpLbl, bx + 14, by);
          ctx.globalAlpha = 1;
        }
      }
    }

    // Bottom repeat-unit formula legend strip (crisp pill above micro-bar!)
    const footTxt = `Mắt xích lặp: ${poly.repeat || poly.formula}  ·  ${poly.fiber ? (aligned ? 'Xếp song song tạo cấu trúc sợi bền kéo' : 'Trạng thái cuộn rối (chưa kéo dãn)') : 'Mạng mạch vô định hình (nhựa / đàn hồi)'}`;
    ctx.font = `600 ${w < 460 ? 9.5 : 11}px "Segoe UI", system-ui, sans-serif`;
    const fw = Math.min(w - 24, ctx.measureText(footTxt).width + 22);
    ctx.fillStyle = 'rgba(7,24,42,0.84)';
    ctx.strokeStyle = 'rgba(140,212,240,0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect((w - fw) * 0.5, footY - 11, fw, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(224,244,255,0.95)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(footTxt, w * 0.5, footY, fw - 12);
    ctx.restore();
  }

  stepAndRender(snap, dtRaw) {
    const c = this.canvas;
    if (!c || !snap) return;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }

    this.syncSnapshot(snap);

    const dt = this.paused ? 0 : Math.min(0.05, dtRaw || 0.016) * this.slowMo;
    this.animT += dt;
    // Thermal speed scaling: Maxwell-Boltzmann v_rms ~ sqrt(T_K / 298.15)
    const tempK = Math.max(250, (snap.temp ?? 25) + 273.15);
    const thermalScale = Math.sqrt(tempK / 298.15) * (1 + (tempK - 298.15) / 160);
    const stir = snap.stir || 0;

    // 1. Step solvent H2O molecules
    if (this.showWater && snap.hasWater && dt > 0) {
      for (const m of this.waters) {
        const dx = m.x - 0.5, dy = m.y - 0.55;
        m.x += (m.vx * thermalScale - dy * stir * 1.1) * dt;
        m.y += (m.vy * thermalScale + dx * stir * 1.1) * dt;
        m.ang += m.vang * thermalScale * dt;
        if (m.x < 0.04) { m.x = 0.04; m.vx = Math.abs(m.vx); }
        if (m.x > 0.96) { m.x = 0.96; m.vx = -Math.abs(m.vx); }
        if (m.y < 0.16) { m.y = 0.16; m.vy = Math.abs(m.vy); }
        if (m.y > 0.94) { m.y = 0.94; m.vy = -Math.abs(m.vy); }
      }
    }

    // 2. Step chemical particles (ions, molecules, crystal lattice solids, rising gases)
    const solidParticles = this.particles.filter(p => p.phase === 'solid');
    const colsLattice = Math.max(4, Math.min(12, Math.ceil(Math.sqrt(solidParticles.length * 3.5))));

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (dt > 0) {
        p.pulse = Math.max(0, p.pulse - dt * 1.6);
        p.ang = (p.ang || 0) + (p.vang || 0.7) * thermalScale * dt;
        if (p.phase === 'solid') {
          // Ordered crystal lattice at bottom when settled; dislodged & agitated during stirring/dissolution!
          const sIdx = solidParticles.indexOf(p);
          const col = sIdx % colsLattice;
          const row = Math.floor(sIdx / colsLattice);
          const tx = 0.5 + (col - (colsLattice - 1) / 2) * 0.068;
          const ty = 0.91 - row * 0.062;
          const settlePull = (p.settled ?? 0.85) * (1 - stir * 0.72);
          // Thermal lattice vibration
          const vib = 0.0045 * thermalScale;
          p.vx += ((tx - p.x) * 4.5 * settlePull + (Math.random() - 0.5) * vib * 15 - (p.y - 0.55) * stir * 1.8) * dt;
          p.vy += ((ty - p.y) * 4.5 * settlePull + (Math.random() - 0.5) * vib * 15 + (p.x - 0.5) * stir * 1.4) * dt;
          p.vx *= Math.exp(-3.5 * dt);
          p.vy *= Math.exp(-3.5 * dt);
          p.x = clamp(p.x + p.vx * dt, 0.07, 0.93);
          p.y = clamp(p.y + p.vy * dt, 0.22, 0.94);
        } else if (p.phase === 'gas') {
          // Buoyant rising gas molecules escaping through meniscus
          p.vx += (Math.random() - 0.5) * 0.6 * dt;
          p.vx *= Math.exp(-2 * dt);
          p.vy = -0.26 * thermalScale;
          p.x = clamp(p.x + p.vx * dt, 0.08, 0.92);
          p.y += p.vy * dt;
          if (p.y < 0.05) {
            p.y = 0.72 + Math.random() * 0.2;
            p.x = 0.14 + Math.random() * 0.72;
          }
        } else {
          // Aqueous ions & molecules: thermal Brownian motion + diffusion + stirring vortex + gentle electrostatic interaction
          const dxC = p.x - 0.5, dyC = p.y - 0.54;
          p.vx += ((Math.random() - 0.5) * 0.55 * thermalScale - dyC * stir * 1.65) * dt;
          p.vy += ((Math.random() - 0.5) * 0.55 * thermalScale + dxC * stir * 1.65) * dt;
          // Gentle damping to target Maxwell-Boltzmann speed
          const targetSpd = 0.15 * thermalScale + stir * 0.22;
          const curSpd = Math.hypot(p.vx, p.vy) || 1e-4;
          const factor = 1 + (targetSpd / curSpd - 1) * Math.min(1, dt * 2.4);
          p.vx *= factor; p.vy *= factor;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const minY = snap.hasWater ? 0.17 : 0.14;
          if (p.x < 0.06) { p.x = 0.06; p.vx = Math.abs(p.vx); }
          if (p.x > 0.94) { p.x = 0.94; p.vx = -Math.abs(p.vx); }
          if (p.y < minY) { p.y = minY; p.vy = Math.abs(p.vy); }
          if (p.y > 0.91) { p.y = 0.91; p.vy = -Math.abs(p.vy); }
        }
      }
    }

    // Soft elastic collisions between nearby dissolved ions/molecules (prevents clumping + visual collision realism)
    if (dt > 0) {
      for (let i = 0; i < this.particles.length; i++) {
        const a = this.particles[i];
        if (a.phase === 'solid' || a.phase === 'gas') continue;
        for (let j = i + 1; j < this.particles.length; j++) {
          const b = this.particles[j];
          if (b.phase === 'solid' || b.phase === 'gas') continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minD = 0.065;
          if (dist > 1e-5 && dist < minD) {
            const nx = dx / dist, ny = dy / dist;
            const push = (minD - dist) * 0.5;
            a.x -= nx * push; a.y -= ny * push;
            b.x += nx * push; b.y += ny * push;
            const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (rel > 0) {
              a.vx -= rel * nx; a.vy -= rel * ny;
              b.vx += rel * nx; b.vy += rel * ny;
            }
          }
        }
      }
    }

    // Advance reaction flashes
    if (dt > 0) {
      this.flashes = this.flashes.filter(f => (f.t += dt) < 1.35);
    }

    // 3. Draw!
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Apply zoom centered on chamber
    ctx.save();
    ctx.translate(w * 0.5, h * 0.54);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-w * 0.5, -h * 0.54);

    // Meniscus boundary line if aqueous solution present
    if (snap.hasWater) {
      const yMen = h * 0.14;
      const grad = ctx.createLinearGradient(0, yMen, 0, h);
      grad.addColorStop(0, 'rgba(32,126,178,0.22)');
      grad.addColorStop(1, 'rgba(8,32,56,0.45)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, yMen, w, h - yMen);
      ctx.strokeStyle = 'rgba(130,225,255,0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, yMen);
      ctx.quadraticCurveTo(w * 0.5, yMen + 9, w, yMen);
      ctx.stroke();
    }

    // Draw background solvent H2O triatomic molecules
    if (this.showWater && snap.hasWater) {
      for (const m of this.waters) {
        const px = m.x * w, py = m.y * h;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(m.ang);
        ctx.globalAlpha = 0.26;
        // Oxygen atom (red-teal subtle)
        ctx.fillStyle = '#5eb4df';
        ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, TAU); ctx.fill();
        // Two Hydrogen atoms at 104.5° bond angle
        ctx.fillStyle = '#d4f1ff';
        ctx.beginPath(); ctx.arc(4.8, -3.5, 2.6, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(4.8, 3.5, 2.6, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    // Draw crystal lattice bonds between neighboring solid particles
    if (solidParticles.length > 1) {
      ctx.strokeStyle = 'rgba(220,242,255,0.24)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < solidParticles.length; i++) {
        const a = solidParticles[i];
        for (let j = i + 1; j < solidParticles.length; j++) {
          const b = solidParticles[j];
          const d = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
          if (d < 46) {
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
          }
        }
      }
      ctx.stroke();
    }

    // Draw reaction flashes
    for (const f of this.flashes) {
      const r = 10 + f.t * 48;
      const alpha = Math.max(0, 1 - f.t / 1.35);
      ctx.strokeStyle = `rgba(116,245,222,${alpha * 0.75})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, r, 0, TAU);
      ctx.stroke();
    }

    // Transform pointer into zoomed coordinates for hover inspection
    const ptrX = (this.pointer.x - w * 0.5) / this.zoom + w * 0.5;
    const ptrY = (this.pointer.y - h * 0.54) / this.zoom + h * 0.54;
    let bestHover = null, bestDist = 26;

    // Draw all chemical particles (hide duplicate square crystal beads for polymers drawn as linked chains!)
    const polySolKeys = new Set((snap.polymers || []).map(q => 'sol:' + q.id));
    for (const p of this.particles) {
      if (p.phase === 'solid' && polySolKeys.has(p.key)) continue;
      const px = p.x * w, py = p.y * h;
      const r = clamp(p.radius * (w < 460 ? 0.78 : 1.0), 8, 20);
      if (this.pointer.active) {
        const d = Math.hypot(px - ptrX, py - ptrY);
        if (d < Math.max(r + 6, bestDist)) { bestDist = d; bestHover = p; }
      }

      // Hydration halo for dissolved ions when zoomed or in water
      if (p.phase === 'ion' && snap.hasWater) {
        ctx.strokeStyle = p.charge > 0 ? 'rgba(255,212,120,0.22)' : 'rgba(120,224,255,0.22)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(px, py, r + 4.5, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Main particle geometry reflecting real chemical class across ALL 213 species!
      if (p.phase === 'solid' && p.shape === 'metal') {
        // Metallic crystal atom sphere with specular metallic sheen + delocalized electron halo
        ctx.save();
        ctx.translate(px, py);
        ctx.strokeStyle = 'rgba(180,235,255,0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, 0, r + 2.5, 0, TAU); ctx.stroke();
        const mg = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
        mg.addColorStop(0, '#ffffff');
        mg.addColorStop(0.45, p.color);
        mg.addColorStop(1, '#2d3748');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.phase === 'solid') {
        // Ordered ionic / oxide / precipitate crystal unit
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = 'rgba(255,255,255,0.58)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(-r * 0.9, -r * 0.85, r * 1.8, r * 1.7, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (p.phase !== 'ion' && (p.shape === 'diatomic' || p.shape === 'linear3' || p.shape === 'bent3' || p.shape === 'trigonal' || p.shape === 'ring')) {
        // Multi-atom covalent molecular geometry glyph!
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.ang || 0);
        const subR = r * 0.54;
        const drawAtom = (ax, ay, ar, col) => {
          const ag = ctx.createRadialGradient(ax - ar * 0.3, ay - ar * 0.3, ar * 0.1, ax, ay, ar);
          ag.addColorStop(0, '#f8feff');
          ag.addColorStop(0.45, col);
          ag.addColorStop(1, hexAlpha(col, 0.78));
          ctx.fillStyle = ag;
          ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.fill();
        };
        if (p.shape === 'diatomic') {
          drawAtom(-r * 0.44, 0, subR * 1.08, p.color);
          drawAtom(r * 0.44, 0, subR * 1.08, p.color);
        } else if (p.shape === 'linear3') {
          drawAtom(-r * 0.72, 0, subR * 0.85, '#ff8787');
          drawAtom(r * 0.72, 0, subR * 0.85, '#ff8787');
          drawAtom(0, 0, subR * 1.05, p.color);
        } else if (p.shape === 'bent3') {
          drawAtom(-r * 0.56, r * 0.40, subR * 0.82, '#ffd43b');
          drawAtom(r * 0.56, r * 0.40, subR * 0.82, '#ffd43b');
          drawAtom(0, -r * 0.18, subR * 1.05, p.color);
        } else if (p.shape === 'trigonal') {
          for (let k = 0; k < 3; k++) {
            const a = k * TAU / 3;
            drawAtom(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, subR * 0.72, '#e3fafc');
          }
          drawAtom(0, 0, subR * 1.02, p.color);
        } else if (p.shape === 'ring') {
          ctx.fillStyle = hexAlpha(p.color, 0.82);
          ctx.strokeStyle = '#e6f7ff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = k * TAU / 6;
            const hx = Math.cos(a) * r, hy = Math.sin(a) * r;
            if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else {
        const g = ctx.createRadialGradient(px - r * 0.3, py - r * 0.35, r * 0.1, px, py, r);
        g.addColorStop(0, '#f4fcff');
        g.addColorStop(0.38, p.color);
        g.addColorStop(1, hexAlpha(p.color, 0.75));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, TAU);
        ctx.fill();
        if (p.pulse > 0.05) {
          ctx.strokeStyle = `rgba(255,255,255,${p.pulse * 0.8})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // Chemical symbol label inside particle (high-contrast pill backdrop for multi-atom shapes)
      const txt = p.label.replace(/[↓↑]$/, '');
      const fontSize = clamp(r * (txt.length > 5 ? 0.44 : txt.length > 3 ? 0.56 : 0.76), 7.5, 13);
      ctx.fillStyle = '#071726';
      ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, px, py);
    }

    ctx.restore();

    // Draw synchronized Polymer Chains, Repeat Units, Byproducts & Parallel Fiber Alignment in crisp screen space!
    if (snap.polymers?.length > 0) {
      this.drawPolymerChains(ctx, snap, w, h);
    }

    // Update hover tooltip cleanly
    this.hovered = bestHover;
    if (this.tooltipEl) {
      if (bestHover) {
        const phaseVi = bestHover.shape === 'metal'
          ? 'Mạng tinh thể kim loại'
          : ({ion: 'Ion tự do (điện ly)', aq: 'Phân tử hòa tan', liquid: 'Phân tử chất lỏng', solid: 'Mạng tinh thể / Kết tủa', gas: 'Phân tử khí'}[bestHover.phase] || '');
        const amt = bestHover.concM !== null ? `${bestHover.concM.toFixed(3).replace('.', ',')} M` : `${(bestHover.moles * 1000).toFixed(2).replace('.', ',')} mmol`;
        this.tooltipEl.textContent = `${bestHover.label} · ${phaseVi} · ${amt}`;
        this.tooltipEl.style.left = `${clamp(this.pointer.x + 12, 10, w - 210)}px`;
        this.tooltipEl.style.top = `${clamp(this.pointer.y - 28, 48, h - 42)}px`;
        this.tooltipEl.hidden = false;
      } else {
        this.tooltipEl.hidden = true;
      }
    }
  }
}
