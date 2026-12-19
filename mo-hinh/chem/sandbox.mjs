// Dynamic multi-vessel Chemistry Engine (pure ESM, zero DOM, zero Three.js).
// Shared single source of truth for both the 3D Macro Graphics Engine and the Microscopic Particle Engine.
import './core.js';
import {SPECIES, REACTIONS, NO_REACTION_RULES, ION_STYLE, TEMPLATES, REACTION_BY_ID} from './db.mjs';

const C = globalThis.TSAChem;
const R_GAS = 8.31446261815324;
const FARADAY = 96485.33212;
const WATER_MM = 18.015;
const EPS = 1e-12;

export const VESSEL_SPECS = Object.freeze({
  'beaker-250':     {capacityMl: 250, tareG: 108, label: 'Cốc 250 mL', pourable: true},
  'erlenmeyer-250': {capacityMl: 250, tareG: 118, label: 'Bình tam giác 250 mL', pourable: true},
  'tube-20':        {capacityMl: 20,  tareG: 18,  label: 'Ống nghiệm 20 mL', pourable: true},
  'flask-100':      {capacityMl: 100, tareG: 68,  label: 'Bình cầu 100 mL', pourable: true},
  'burette-50':     {capacityMl: 50,  tareG: 42,  label: 'Buret 50 mL', pourable: false, isBurette: true},
  'pipette-10':     {capacityMl: 10,  tareG: 16,  label: 'Pipet bầu 10 mL', pourable: false, isPipette: true},
  'volumetric-100': {capacityMl: 100, tareG: 72,  label: 'Bình định mức 100 mL', pourable: true, isVolumetric: true},
  'cylinder-100':   {capacityMl: 100, tareG: 64,  label: 'Ống đong chia vạch 100 mL', pourable: true, isCylinder: true},
  'gasjar-250':     {capacityMl: 250, tareG: 185, label: 'Bình thu khí 250 mL', pourable: true, isGasJar: true},
  'bottle-100':     {capacityMl: 100, tareG: 94,  label: 'Chai hóa chất 100 mL', pourable: true, isBottle: true},
  'dish-50':        {capacityMl: 50,  tareG: 54,  label: 'Chén sứ cô cạn 50 mL', pourable: true, isEvapDish: true},
});

const SORTED_REACTIONS = [...REACTIONS].sort((a, b) => b.prio - a.prio);
const ALIAS_REVERSE = {};
for (const sp of Object.values(SPECIES)) {
  if (sp.aqId) {
    ALIAS_REVERSE[sp.aqId] = ALIAS_REVERSE[sp.aqId] || [];
    ALIAS_REVERSE[sp.aqId].push(sp.id);
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const validNonNeg = v => {
  if (!Number.isFinite(v) || v < 0) throw new RangeError('Giá trị hóa học phải hữu hạn và không âm');
  return v;
};

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
}
function hexToRgb(hex) {
  const s = (hex || '#9cd8f0').replace('#', '');
  if (s.length !== 6) return [156, 216, 240];
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function lerpRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

// Compute exact pH via charge-balance bisection over aqueous dissolved species at 25 °C (Kw = 1e-14).
export function computePH(vessel) {
  if (!vessel || !(vessel.ml > 1e-6)) return null;
  const V = vessel.ml / 1000; // litres
  let strongDiff = 0; // sum(strongOH) - sum(strongH) in mol/L
  const weakAcids = []; // { c, Kas: [K1, K2, ...] }
  const weakBases = []; // { c, Kbs: [Kb1, Kb2, ...] }

  for (const [id, moles] of Object.entries(vessel.aq)) {
    if (!(moles > EPS)) continue;
    const sp = SPECIES[id];
    const ab = sp?.ab;
    if (!ab) continue;
    const c = moles / V;
    if (ab.strongH) strongDiff -= ab.strongH * c;
    if (ab.strongOH) strongDiff += ab.strongOH * c;
    if (ab.pKa) weakAcids.push({c, Kas: ab.pKa.map(p => 10 ** (-p))});
    if (ab.pKb) weakBases.push({c, Kbs: ab.pKb.map(p => 10 ** (-p))});
  }
  // Dissolved acidic/basic gases if present in aqueous solution
  for (const [id, moles] of Object.entries(vessel.gas)) {
    if (!(moles > EPS) || !SPECIES[id]?.ab) continue;
    const ab = SPECIES[id].ab;
    const c = Math.min(0.035, moles / V); // Henry cap for dissolved gas like CO2/SO2/H2S
    if (ab.pKa) weakAcids.push({c, Kas: ab.pKa.map(p => 10 ** (-p))});
    if (ab.pKb) weakBases.push({c, Kbs: ab.pKb.map(p => 10 ** (-p))});
  }

  // Fast exact path for pure strong acid/base (matches TSAChem.strongPH identically!)
  if (!weakAcids.length && !weakBases.length) {
    const excess = -strongDiff; // [H+] - [OH-]
    const Kw = 1e-14;
    const sum = Math.hypot(excess, 2 * Math.sqrt(Kw));
    const h = excess >= 0 ? (excess + sum) / 2 : (2 * Kw) / (sum - excess);
    const val = -Math.log10(h);
    return Math.abs(val) < 1e-9 ? 0 : val;
  }

  // General electroneutrality / proton-balance solver:
  // charge(H) = [H+] - Kw/[H+] + strongDiff + sum(protonated weak bases) - sum(deprotonated weak acids) = 0
  // Note: charge(H) is strictly increasing with [H+] (strictly decreasing with pH).
  const Kw = 1e-14;
  const chargeBalance = ph => {
    const H = 10 ** (-ph);
    const OH = Kw / H;
    let net = H - OH + strongDiff;
    for (const wa of weakAcids) {
      // Exact polyprotic alpha fractions for monoprotic / diprotic / triprotic weak acid
      const Ks = wa.Kas;
      if (Ks.length === 1) {
        const k1 = Ks[0];
        net -= wa.c * (k1 / (H + k1));
      } else if (Ks.length === 2) {
        const [k1, k2] = Ks;
        const den = H * H + k1 * H + k1 * k2;
        net -= wa.c * (k1 * H + 2 * k1 * k2) / den;
      } else {
        const [k1, k2, k3] = Ks;
        const den = H ** 3 + k1 * H * H + k1 * k2 * H + k1 * k2 * k3;
        net -= wa.c * (k1 * H * H + 2 * k1 * k2 * H + 3 * k1 * k2 * k3) / den;
      }
    }
    for (const wb of weakBases) {
      const Kbs = wb.Kbs;
      if (Kbs.length === 1) {
        const kb1 = Kbs[0];
        net += wb.c * (kb1 / (OH + kb1));
      } else {
        const [kb1, kb2] = Kbs;
        const den = OH * OH + kb1 * OH + kb1 * kb2;
        net += wb.c * (kb1 * OH + 2 * kb1 * kb2) / den;
      }
    }
    return net;
  };

  let lo = -1.2, hi = 15.2;
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    if (chargeBalance(mid) > 0) lo = mid;
    else hi = mid;
  }
  const phVal = clamp(0.5 * (lo + hi), 0, 14.5);
  return Math.abs(phVal) < 1e-9 ? 0 : phVal;
}

// Compute smooth pH indicator color
function indicatorColor(ind, ph) {
  if (ph === null || !Number.isFinite(ph)) return null;
  if (ind === 'phenolphthalein') {
    const t = clamp((ph - 8.2) / 1.8, 0, 1);
    if (t <= 0.001) return null; // colorless below 8.2
    return {rgb: lerpRgb([169, 217, 227], [233, 18, 127], t), density: 0.05 + 0.62 * t};
  }
  if (ind === 'btb') {
    const f = 1 / (1 + 10 ** (7.1 - ph));
    const mid = [39, 188, 113];
    const rgb = f < 0.5 ? lerpRgb([255, 174, 12], mid, f * 2) : lerpRgb(mid, [5, 117, 237], f * 2 - 1);
    return {rgb, density: 0.62};
  }
  if (ind === 'methylOrange') {
    const f = 1 / (1 + 10 ** (3.7 - ph));
    const mid = [255, 145, 10];
    const rgb = f < 0.5 ? lerpRgb([238, 38, 45], mid, f * 2) : lerpRgb(mid, [252, 214, 30], f * 2 - 1);
    return {rgb, density: 0.65};
  }
  if (ind === 'litmus') {
    if (ph < 4.5) return {rgb: [232, 46, 62], density: 0.64};
    if (ph > 8.3) return {rgb: [36, 118, 238], density: 0.64};
    const t = (ph - 4.5) / 3.8;
    const mid = [132, 74, 186];
    const rgb = t < 0.5 ? lerpRgb([232, 46, 62], mid, t * 2) : lerpRgb(mid, [36, 118, 238], t * 2 - 1);
    return {rgb, density: 0.62};
  }
  if (ind === 'methylred') {
    const f = 1 / (1 + 10 ** (5.1 - ph));
    const mid = [252, 138, 22];
    const rgb = f < 0.5 ? lerpRgb([224, 34, 48], mid, f * 2) : lerpRgb(mid, [252, 220, 44], f * 2 - 1);
    return {rgb, density: 0.66};
  }
  if (ind === 'thymolblue') {
    if (ph < 2.8) {
      const t = clamp((ph - 1.2) / 1.6, 0, 1);
      return {rgb: lerpRgb([228, 36, 56], [248, 212, 42], t), density: 0.68};
    }
    if (ph < 8.0) return {rgb: [248, 212, 42], density: 0.64};
    const t = clamp((ph - 8.0) / 1.6, 0, 1);
    return {rgb: lerpRgb([248, 212, 42], [28, 108, 232], t), density: 0.68};
  }
  if (ind === 'universal') {
    // 14-point smooth rainbow spectrum (pH 1 -> 14)
    const stops = [
      [1, [226, 28, 36]], [3, [245, 104, 24]], [5, [248, 202, 28]],
      [7, [48, 186, 92]], [9, [26, 168, 188]], [11, [38, 102, 232]], [13.5, [132, 42, 214]]
    ];
    if (ph <= stops[0][0]) return {rgb: stops[0][1], density: 0.72};
    for (let i = 1; i < stops.length; i++) {
      if (ph <= stops[i][0]) {
        const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
        return {rgb: lerpRgb(c0, c1, (ph - p0) / (p1 - p0)), density: 0.72};
      }
    }
    return {rgb: stops.at(-1)[1], density: 0.72};
  }
  return null;
}

// Compute optical readout (Beer-Lambert transmittance + indicator + precipitate turbidity)
export function computeOptics(vessel) {
  const ph = computePH(vessel);
  let baseRgb = [156, 216, 240];
  let density = 0.05;

  // 1. Check Beer-Lambert colored solutes in aq & liquid
  const V = Math.max(0.001, vessel.ml / 1000);
  let rW = 0, gW = 0, bW = 0, weightSum = 0, absorbTotal = 0;

  const samplePool = {...vessel.aq, ...vessel.liquid};
  for (const [id, moles] of Object.entries(samplePool)) {
    if (!(moles > EPS) || id === 'H2O') continue;
    const sp = SPECIES[id];
    if (!sp || sp.ind) continue;
    const [r, g, b, a] = sp.color;
    // Detect strongly colored solutes (non-clear)
    const saturation = Math.max(r, g, b) - Math.min(r, g, b);
    const darkness = 255 - (r + g + b) / 3;
    const isColored = a >= 0.40 || saturation > 35 || darkness > 60;
    if (!isColored) continue;
    const c = moles / V; // mol/L
    const eps = a > 0.78 ? 14 : a > 0.6 ? 5.5 : 2.2;
    const absorb = 1 - 10 ** (-c * eps * 1.0);
    const w = Math.max(0.02, absorb * (0.5 + a));
    rW += r * w;
    gW += g * w;
    bW += b * w;
    weightSum += w;
    absorbTotal = Math.min(1, absorbTotal + absorb);
  }

  if (weightSum > 0.001) {
    const colRgb = [rW / weightSum, gW / weightSum, bW / weightSum];
    const mixAmt = clamp(0.28 + 0.72 * absorbTotal, 0, 1);
    baseRgb = lerpRgb(baseRgb, colRgb, mixAmt);
    density = clamp(0.12 + 0.76 * absorbTotal, 0.12, 0.88);
  }

  // Override with custom reaction solution color if strongly colored complex formed (e.g. Fe(SCN)3, Biuret, Starch-I2, CrO5)
  if (vessel.solutionTint && vessel.ml > 0) {
    const [tr, tg, tb, ta] = vessel.solutionTint;
    baseRgb = lerpRgb(baseRgb, [tr, tg, tb], clamp(ta * 0.9, 0.25, 0.92));
    density = Math.max(density, clamp(ta * 0.88, 0.2, 0.88));
  }

  // 2. Apply pH indicators (smooth optical blending)
  for (const ind of ['universal', 'btb', 'methylOrange', 'litmus', 'phenolphthalein']) {
    if (!vessel.indicators.has(ind)) continue;
    const ic = indicatorColor(ind, ph);
    if (ic) {
      baseRgb = lerpRgb(baseRgb, ic.rgb, weightSum > 0.35 ? 0.68 : 0.94);
      density = Math.max(density, ic.density);
      break;
    }
  }

  // 3. Dominant solid/precipitate visual info + individual sculpted 3D solid specimens
  let totalSolidMol = 0, totalSolidMg = 0, precipMol = 0, domSolid = null, maxMol = 0, domPrecip = null, maxPptMol = 0;
  const solidItems = [];
  for (const [id, entry] of Object.entries(vessel.solid)) {
    if (!(entry.moles > EPS)) continue;
    const sp = SPECIES[id];
    totalSolidMol += entry.moles;
    totalSolidMg += entry.moles * (sp?.mm || 100) * 1000;
    const curColor = entry.ox && entry.oxProgress > 0
      ? rgbToHex(...lerpRgb(hexToRgb(entry.color), hexToRgb(entry.ox.color), entry.oxProgress))
      : (entry.color || '#f1f5f9');
    if (entry.moles > maxMol) {
      maxMol = entry.moles;
      domSolid = {id, ...entry, color: curColor};
    }
    if (entry.isPrecip && !entry.wallPlated) {
      precipMol += entry.moles;
      if (entry.moles > maxPptMol) { maxPptMol = entry.moles; domPrecip = {id, ...entry, color: curColor}; }
    }
    solidItems.push({
      id,
      formula: entry.formula || sp?.formula || id,
      form: entry.form || sp?.form || 'powder',
      rho: entry.rho ?? sp?.rho ?? 2.8,
      moles: entry.moles,
      initialMoles: Math.max(entry.moles, entry.initialMoles || entry.moles),
      color: curColor,
      coatColor: entry.coatColor || null,
      coatProgress: clamp(entry.coatProgress || 0, 0, 1),
      dropProgress: clamp(entry.dropProgress ?? 1, 0, 1),
      isPrecip: Boolean(entry.isPrecip),
      wallPlated: Boolean(entry.wallPlated),
      settled: clamp(entry.settled ?? 0.85, 0, 1),
    });
  }

  let sedimentColor = '#f1f5f9';
  const bedSource = domPrecip || domSolid;
  if (bedSource) sedimentColor = bedSource.color || '#f1f5f9';
  const settledRatio = clamp((domPrecip ? precipMol : totalSolidMol) * 28, 0, 1);

  // 4. Visible headspace/collected gas tint (e.g. reddish-brown NO2, yellow-green Cl2 inside gas jar!)
  let gasColor = null, gasOpacity = 0, totalGasMol = 0;
  for (const [id, n] of Object.entries(vessel.gas)) {
    if (!(n > EPS)) continue;
    totalGasMol += n;
    const sp = SPECIES[id];
    if (sp) {
      const [gr, gg, gb, ga] = sp.color;
      const sat = Math.max(gr, gg, gb) - Math.min(gr, gg, gb);
      if (sat > 35 || ga >= 0.45) {
        gasColor = rgbToHex(gr, gg, gb);
        gasOpacity = clamp(0.18 + n * 18, 0.18, 0.68);
      } else if (!gasColor) {
        gasColor = '#d4eeff';
        gasOpacity = clamp(0.06 + n * 3, 0.06, 0.16);
      }
    }
  }

  // 5. Filter paper residue summary when funnel is attached
  let residueMol = 0, residueColor = '#f1f5f9';
  for (const [id, s] of Object.entries(vessel.filterResidue || {})) {
    if (s.moles > EPS) {
      if (s.moles > residueMol) residueColor = s.color || '#f1f5f9';
      residueMol += s.moles;
    }
  }

  return {
    color: rgbToHex(...baseRgb),
    density,
    ph,
    sedimentColor,
    totalSolidMol,
    totalSolidMg,
    precipMol,
    solidItems,
    settledRatio,
    dominantSolid: domSolid,
    cloud: clamp(vessel.cloud, 0, 1),
    silverMirror: clamp(vessel.silverMirror, 0, 1),
    silverHeightMl: vessel.silverHeightMl || 0,
    polymerStrand: clamp(vessel.polymerStrand || 0, 0, 1),
    polymerColor: vessel.polymerColor || '#f4f7fb',
    polymerLabel: vessel.polymerLabel || null,
    gasColor,
    gasOpacity,
    totalGasMol,
    residueMol,
    residueColor,
  };
}

// Compute microscopic particle species distribution directly from Vessel state!
// Guarantees 100% single-source-of-truth synchronization between Macro 3D and Micro mode.
export function getMicroSnapshot(vessel) {
  const ions = {};      // { symbol: { moles, charge, color, radius, phase: 'ion' } }
  const molecules = {}; // { id: { formula, moles, color, phase: 'aq'|'liquid' } }
  const solids = {};    // { id: { formula, moles, color, phase: 'solid', ions: [...] } }
  const gases = {};     // { id: { formula, moles, color, phase: 'gas' } }

  const addIon = (sym, moles) => {
    if (!(moles > EPS)) return;
    const style = ION_STYLE[sym] || [0, '#b8d8f0', 0.85];
    if (!ions[sym]) ions[sym] = {symbol: sym, moles: 0, charge: style[0], color: style[1], radius: style[2], phase: 'ion'};
    ions[sym].moles += moles;
  };

  // Aqueous dissolved species -> dissociate strong electrolytes, partially dissociate weak electrolytes
  const ph = computePH(vessel);
  for (const [id, moles] of Object.entries(vessel.aq)) {
    if (!(moles > EPS) || id === 'H2O') continue;
    const sp = SPECIES[id];
    if (!sp || sp.ind) continue;
    if (sp.elec === 'strong' && sp.ions) {
      for (const [sym, cnt] of sp.ions) addIon(sym, moles * cnt);
    } else if (sp.elec === 'weak' && sp.ions) {
      // Weak electrolyte: ~8% visually ionized (or actual alpha if dilute) + 92% intact molecules
      const V = Math.max(0.001, vessel.ml / 1000);
      const c = moles / V;
      const pK = sp.ab?.pKa?.[0] ?? sp.ab?.pKb?.[0] ?? 4.75;
      const alpha = clamp(Math.sqrt(10 ** (-pK) / Math.max(1e-6, c)), 0.04, 0.65);
      for (const [sym, cnt] of sp.ions) addIon(sym, moles * cnt * alpha);
      molecules[id] = {id, formula: sp.formula, moles: moles * (1 - alpha), color: rgbToHex(sp.color[0], sp.color[1], sp.color[2]), phase: 'aq', shape: sp.ms || 'mol'};
    } else {
      molecules[id] = {id, formula: sp.formula, moles, color: rgbToHex(sp.color[0], sp.color[1], sp.color[2]), phase: 'aq', shape: sp.ms || 'mol'};
    }
  }
  for (const [id, moles] of Object.entries(vessel.liquid)) {
    if (!(moles > EPS)) continue;
    const sp = SPECIES[id];
    molecules[id] = {id, formula: sp?.formula || id, moles, color: sp ? rgbToHex(sp.color[0], sp.color[1], sp.color[2]) : '#d0e4f5', phase: 'liquid', shape: sp?.ms || 'mol'};
  }
  // Ensure H+ / OH- equilibrium ions reflect pH even when weak acid/base dominates
  if (vessel.ml > 0 && ph !== null) {
    const V = vessel.ml / 1000;
    const nH = (10 ** (-ph)) * V;
    const nOH = (10 ** (ph - 14)) * V;
    if (nH > 1e-6 && !ions['H⁺']) addIon('H⁺', nH);
    if (nOH > 1e-6 && !ions['OH⁻']) addIon('OH⁻', nOH);
  }
  for (const [id, entry] of Object.entries(vessel.solid)) {
    if (!(entry.moles > EPS)) continue;
    const sp = SPECIES[id];
    const col = entry.ox && entry.oxProgress > 0
      ? rgbToHex(...lerpRgb(hexToRgb(entry.color), hexToRgb(entry.ox.color), entry.oxProgress))
      : entry.color || '#eef2f6';
    solids[id] = {id, formula: entry.formula || sp?.formula || id, moles: entry.moles, color: col, phase: 'solid', settled: entry.settled ?? 0.8, shape: sp?.ms || 'crystal'};
  }
  for (const [id, moles] of Object.entries(vessel.gas)) {
    if (!(moles > EPS)) continue;
    const sp = SPECIES[id];
    gases[id] = {id, formula: sp?.formula || id, moles, color: sp ? rgbToHex(sp.color[0], sp.color[1], sp.color[2]) : '#dff2ff', phase: 'gas', shape: sp?.ms || 'diatomic'};
  }
  // Also include active evolving gas bubbles so gas evolution is visible live in Micro Mode!
  if (vessel.gasBurst && vessel.gasBurst.rate > 1e-7) {
    const gid = vessel.gasBurst.id || vessel.gasBurst.formula;
    const spG = SPECIES[gid];
    if (!gases[gid]) {
      gases[gid] = {id: gid, formula: vessel.gasBurst.formula, moles: Math.max(0.005, vessel.gasBurst.rate * 5), color: spG ? rgbToHex(spG.color[0], spG.color[1], spG.color[2]) : '#e6f6ff', phase: 'gas', shape: spG?.ms || 'diatomic', evolving: true};
    } else {
      gases[gid].evolving = true;
    }
  }

  // Collect polymer species & active monomer metadata for synchronized Polymer Micro simulation
  const polymers = [];
  for (const [id, entry] of Object.entries(vessel.solid || {})) {
    const sp = SPECIES[id];
    if (sp?.poly && entry.moles > EPS) {
      polymers.push({id, formula: sp.formula, moles: entry.moles, isProduct: true, ...sp.poly});
    }
  }
  for (const [id, moles] of Object.entries(vessel.aq || {})) {
    const sp = SPECIES[id];
    if (sp?.poly && moles > EPS) {
      polymers.push({id, formula: sp.formula, moles, isProduct: true, ...sp.poly});
    }
  }
  const monomerHintIds = ['C2H4', 'C3H6', 'C2H3Cl', 'C8H8', 'C3H3N', 'C4H6', 'MMA', 'VAc', 'Caprolactam', 'ACA', 'HMDA', 'AdipoylCl', 'AdipicAcid', 'Terephthalic'];
  const activeMonomers = [];
  for (const mid of monomerHintIds) {
    const mMol = (vessel.aq[mid] || 0) + (vessel.liquid[mid] || 0) + (vessel.gas[mid] || 0) + (vessel.solid[mid]?.moles || 0);
    if (mMol > EPS && SPECIES[mid]) {
      activeMonomers.push({id: mid, formula: SPECIES[mid].formula, vi: SPECIES[mid].vi, moles: mMol});
    }
  }

  return {
    vesselId: vessel.id,
    vesselName: vessel.name,
    ml: vessel.ml,
    temp: vessel.temp,
    ph,
    stir: vessel.stir,
    unmixed: vessel.unmixed,
    hasWater: vessel.ml > 0,
    ions: Object.values(ions),
    molecules: Object.values(molecules),
    solids: Object.values(solids),
    gases: Object.values(gases),
    polymers,
    activeMonomers,
    polymerStrand: clamp(vessel.polymerStrand || 0, 0, 1),
    recentEvent: vessel.reactionLog[0] || null,
  };
}

export class Vessel {
  constructor(id, kind = 'beaker-250', opts = {}) {
    const spec = VESSEL_SPECS[kind] || VESSEL_SPECS['beaker-250'];
    this.id = id;
    this.kind = kind;
    this.spec = spec;
    this.name = opts.name || spec.label;
    this.capacityMl = opts.capacityMl ?? spec.capacityMl;
    this.tareG = spec.tareG;
    this.x = opts.x ?? 0;
    this.z = opts.z ?? 0;
    this.y = opts.y ?? 0;
    this.yaw = opts.yaw ?? 0;
    this.ml = 0;
    this.aq = {};
    this.solid = {};
    this.gas = {};
    this.liquid = {};
    this.indicators = new Set();
    this.temp = opts.temp ?? 25.0;
    this.manualTemp = null;
    this.heatJ = 0;
    this.stir = 0;
    this.unmixed = 0;
    this.incomingColor = '#9cd8f0';
    this.wave = 0;
    this.cloud = 0;
    this.stopper = Boolean(opts.stopper);
    this.funnel = Boolean(opts.funnel);
    this.filterResidue = {}; // solids retained on filter paper when funnel is mounted
    this.silverMirror = 0;
    this.silverHeightMl = 0; // liquid fill mL at which silver mirror plated onto this specific vessel's inner glass wall!
    this.polymerStrand = 0;  // 0..1 interfacial polymer film + drawn fiber strand (e.g. Nylon-6,6 / Rayon)
    this.polymerColor = '#f4f7fb';
    this.polymerLabel = null;
    this.solutionTint = null;
    this.gasBurst = null;
    this.fume = null;
    this.flame = null;
    this.litmusResult = null;
    this.splintResult = null;
    this.valve = 0;
    this.pouredOut = 0;
    this.pouredIn = 0;
    this.labelChem = opts.chemId || null;
    this.reactionLog = [];
    this.history = [];
    this.lastStatus = {kind: 'idle', message: 'Bình rỗng — sẵn sàng thêm hóa chất hoặc rót dung dịch.', missing: []};
    this.totalGasEvolved = 0;
  }

  get empty() {
    return this.ml <= 1e-6 && !Object.keys(this.solid).length && !Object.keys(this.gas).length && !Object.keys(this.liquid).length;
  }

  get full() {
    return this.ml >= this.capacityMl - 1e-6;
  }

  get buretteReadingMl() {
    return this.spec.isBurette ? clamp(this.capacityMl - this.ml, 0, this.capacityMl) : null;
  }

  get totalMassG() {
    // Glass tare + water (~1 g/mL) + dissolved solutes + solids + pure liquids + trapped gases + filter residue
    let mass = this.tareG + this.ml;
    for (const [id, n] of Object.entries(this.aq)) mass += n * (SPECIES[id]?.mm || 50);
    for (const [id, s] of Object.entries(this.solid)) mass += s.moles * (SPECIES[id]?.mm || 50);
    for (const [id, n] of Object.entries(this.liquid)) mass += n * (SPECIES[id]?.mm || 50);
    for (const [id, n] of Object.entries(this.gas)) mass += n * (SPECIES[id]?.mm || 30);
    for (const [id, s] of Object.entries(this.filterResidue)) mass += s.moles * (SPECIES[id]?.mm || 50);
    return mass;
  }

  get contentsMassG() {
    return Math.max(0, this.totalMassG - this.tareG);
  }

  get primaryLabel() {
    if (this.labelChem && SPECIES[this.labelChem]) return SPECIES[this.labelChem].formula;
    const items = [];
    for (const [id, n] of Object.entries(this.aq)) if (n > 1e-7) items.push([SPECIES[id]?.formula || id, n]);
    for (const [id, s] of Object.entries(this.solid)) if (s.moles > 1e-7) items.push([s.formula || SPECIES[id]?.formula || id, s.moles]);
    for (const [id, n] of Object.entries(this.liquid)) if (n > 1e-7) items.push([SPECIES[id]?.formula || id, n]);
    for (const [id, n] of Object.entries(this.gas)) if (n > 1e-7) items.push([SPECIES[id]?.formula || id, n]);
    if (!items.length) return this.ml > 0 ? 'H₂O' : 'Trống';
    items.sort((a, b) => b[1] - a[1]);
    return items.length === 1 ? items[0][0] : `${items[0][0]} + ${items.length - 1}`;
  }

  addSolidMoles(id, moles, meta = {}) {
    if (!(moles > EPS)) return;
    const sp = SPECIES[id];
    const col = meta.color || (sp ? rgbToHex(sp.color[0], sp.color[1], sp.color[2]) : '#eef2f6');
    const isPrecip = Boolean(meta.isPrecip);
    const form = meta.form || sp?.form || 'powder';
    const rho = meta.rho ?? sp?.rho ?? 2.8;
    const prev = this.solid[id];
    if (prev) {
      prev.moles += moles;
      prev.initialMoles = Math.max(prev.initialMoles || prev.moles, prev.moles);
      prev.settled = Math.max(0.15, prev.settled * 0.7);
      if (meta.dropped) prev.dropProgress = 0;
    } else {
      this.solid[id] = {
        moles,
        initialMoles: moles,
        formula: meta.formula || sp?.formula || id,
        color: col,
        form,
        rho,
        isPrecip,
        dropProgress: (meta.dropped && !isPrecip) ? 0 : 1,
        coatColor: null,
        coatProgress: 0,
        ox: meta.ox || null,
        oxProgress: 0,
        settled: isPrecip ? 0.18 : 0.92,
      };
    }
  }

  addFilterResidue(id, moles, meta = {}) {
    if (!(moles > EPS)) return;
    const sp = SPECIES[id];
    const col = meta.color || (sp ? rgbToHex(sp.color[0], sp.color[1], sp.color[2]) : '#eef2f6');
    if (this.filterResidue[id]) {
      this.filterResidue[id].moles += moles;
    } else {
      this.filterResidue[id] = {moles, formula: meta.formula || sp?.formula || id, color: col};
    }
  }

  clear() {
    this.ml = 0;
    this.aq = {};
    this.solid = {};
    this.gas = {};
    this.liquid = {};
    this.filterResidue = {};
    this.indicators.clear();
    this.temp = 25.0;
    this.manualTemp = null;
    this.heatJ = 0;
    this.stir = 0;
    this.unmixed = 0;
    this.cloud = 0;
    this.silverMirror = 0;
    this.silverHeightMl = 0;
    this.polymerStrand = 0;
    this.polymerColor = '#f4f7fb';
    this.polymerLabel = null;
    this.solutionTint = null;
    this.gasBurst = null;
    this.fume = null;
    this.flame = null;
    this.litmusResult = null;
    this.splintResult = null;
    this.pouredOut = 0;
    this.pouredIn = 0;
    this.totalGasEvolved = 0;
    this.reactionLog = [];
    this.history = [];
    this.lastStatus = {kind: 'idle', message: 'Đã đổ sạch bình.', missing: []};
  }
}

// Add a chemical reagent from the 121-chemical catalog into a vessel
export function addChemical(vessel, chemId, opts = {}) {
  const sp = SPECIES[chemId];
  if (!sp) throw new Error('Không tìm thấy hóa chất: ' + chemId);

  // Indicators add trace drops (~0.5 mL)
  if (sp.ind) {
    vessel.indicators.add(sp.ind);
    const addMl = Math.min(vessel.capacityMl - vessel.ml, opts.ml ?? 0.5);
    if (addMl > 0) vessel.ml += addMl;
    vessel.unmixed = Math.min(1, vessel.unmixed + 0.35);
    vessel.wave = Math.min(1, vessel.wave + 0.25);
    return {added: sp.ind, kind: 'indicator'};
  }

  if (chemId === 'H2O') {
    const req = validNonNeg(opts.ml ?? (vessel.capacityMl <= 20 ? 8 : 50));
    const room = Math.max(0, vessel.capacityMl - vessel.ml);
    const addedMl = Math.min(room, req);
    if (addedMl > 0) {
      const addTemp = opts.temp ?? 25;
      vessel.temp = (vessel.ml * vessel.temp + addedMl * addTemp) / (vessel.ml + addedMl);
      vessel.ml += addedMl;
      vessel.wave = Math.min(1, vessel.wave + 0.35);
    }
    return {addedMl, moles: addedMl / WATER_MM};
  }

  if (sp.state === 's') {
    // Allow adding soluble solids either as solid mass (grams) OR as pre-prepared aqueous solution (ml + molarity)
    if (opts.grams === undefined && opts.ml !== undefined && opts.molarity !== undefined && sp.sol !== 0) {
      const reqMl = validNonNeg(opts.ml);
      const room = Math.max(0, vessel.capacityMl - vessel.ml);
      const addedMl = Math.min(room, reqMl);
      if (!(addedMl > 0)) return {addedMl: 0, moles: 0};
      const addTemp = opts.temp ?? 25;
      vessel.temp = (vessel.ml * vessel.temp + addedMl * addTemp) / (vessel.ml + addedMl);
      vessel.ml += addedMl;
      const moles = C.mol(validNonNeg(opts.molarity), addedMl);
      const key = sp.aqId || chemId;
      vessel.aq[key] = (vessel.aq[key] || 0) + moles;
      vessel.unmixed = Math.min(1, vessel.unmixed + 0.45);
      vessel.wave = Math.min(1, vessel.wave + 0.35);
      return {addedMl, moles};
    }
    const grams = opts.grams !== undefined ? validNonNeg(opts.grams) : (opts.moles !== undefined ? validNonNeg(opts.moles) * sp.mm : 2.0);
    const moles = grams / sp.mm;
    if (!(moles > 0)) return {moles: 0};
    vessel.addSolidMoles(chemId, moles, {dropped: true, isPrecip: false});
    vessel.wave = Math.min(1, vessel.wave + 0.35);
    // Immediate partial dissolution if water is already present and solid is soluble
    dissolveSolids(vessel, 0.35);
    return {moles, grams};
  }

  if (sp.state === 'g') {
    const moles = opts.moles !== undefined ? validNonNeg(opts.moles) : validNonNeg(opts.ml ?? 50) / 24450; // ~24.45 L/mol at 25C
    if (!(moles > 0)) return {moles: 0};
    if (vessel.ml > 0 && sp.aqId) {
      // Soluble gas (NH3_g -> NH3(aq))
      vessel.aq[sp.aqId] = (vessel.aq[sp.aqId] || 0) + moles;
    } else {
      vessel.gas[chemId] = (vessel.gas[chemId] || 0) + moles;
    }
    vessel.gasBurst = {id: chemId, formula: sp.formula, color: `rgba(${sp.color[0]},${sp.color[1]},${sp.color[2]},0.78)`, rate: Math.max(0.002, moles * 0.4), timer: 2.2};
    return {moles};
  }

  // Aqueous solution or pure liquid
  const reqMl = validNonNeg(opts.ml ?? (vessel.capacityMl <= 20 ? 5 : 40));
  const room = Math.max(0, vessel.capacityMl - vessel.ml);
  const addedMl = Math.min(room, reqMl);
  if (!(addedMl > 0)) return {addedMl: 0, moles: 0};

  const addTemp = opts.temp ?? 25;
  vessel.temp = (vessel.ml * vessel.temp + addedMl * addTemp) / (vessel.ml + addedMl);
  vessel.ml += addedMl;
  vessel.unmixed = Math.min(1, vessel.unmixed + 0.55);
  vessel.wave = Math.min(1, vessel.wave + 0.4);
  vessel.incomingColor = rgbToHex(sp.color[0], sp.color[1], sp.color[2]);

  let moles = 0;
  if (sp.state === 'l') {
    // Pure organic liquid (estimate density ~0.85 g/mL)
    moles = opts.moles !== undefined ? validNonNeg(opts.moles) : (addedMl * 0.85) / sp.mm;
    vessel.liquid[chemId] = (vessel.liquid[chemId] || 0) + moles;
  } else {
    const molarity = opts.molarity !== undefined ? validNonNeg(opts.molarity) : 0.5;
    moles = opts.moles !== undefined ? validNonNeg(opts.moles) : C.mol(molarity, addedMl);
    const key = sp.aqId || chemId;
    vessel.aq[key] = (vessel.aq[key] || 0) + moles;
  }
  return {addedMl, moles};
}

// Transfer liquid (and proportional dissolved solutes + suspended/pure liquid) from vessel A -> vessel B
export function pourBetween(src, dst, requestedMl) {
  if (src === dst) throw new RangeError('Cần hai bình khác nhau');
  const req = validNonNeg(requestedMl);
  if (!(req > 0)) return {movedMl: 0, movedSolid: 0, movedGas: 0};

  // Case 1: Pouring liquid solution
  if (src.ml > 1e-6) {
    const room = Math.max(0, dst.capacityMl - dst.ml);
    const movedMl = Math.min(src.ml, room, req);
    if (!(movedMl > 0)) return {movedMl: 0, movedSolid: 0, movedGas: 0};
    const frac = movedMl / src.ml;
    const srcOpt = computeOptics(src);

    for (const [id, n] of Object.entries(src.aq)) {
      const d = n * frac;
      dst.aq[id] = (dst.aq[id] || 0) + d;
      if (frac >= 1 - 1e-12) delete src.aq[id]; else src.aq[id] = n - d;
    }
    for (const [id, n] of Object.entries(src.liquid)) {
      const d = n * frac;
      dst.liquid[id] = (dst.liquid[id] || 0) + d;
      if (frac >= 1 - 1e-12) delete src.liquid[id]; else src.liquid[id] = n - d;
    }
    // Carry suspended solids if agitated, pouring through a filter funnel, or pouring nearly empty
    let movedSolid = 0, filteredSolid = 0;
    const carryFrac = dst.funnel
      ? Math.min(1, frac * 1.15)
      : frac * (0.25 + 0.75 * Math.max(src.stir, src.cloud, frac > 0.85 ? 1 : 0));
    for (const [id, entry] of Object.entries(src.solid)) {
      if (entry.wallPlated) continue; // Silver mirror plated on inner wall NEVER pours out with solution!
      const d = entry.moles * carryFrac;
      if (d > EPS) {
        if (dst.funnel) {
          // Real filtration: filter paper retains solid precipitate while clear filtrate enters dst!
          dst.addFilterResidue(id, d, entry);
          filteredSolid += d;
        } else {
          dst.addSolidMoles(id, d, {...entry, dropped: !entry.isPrecip});
        }
        entry.moles -= d;
        movedSolid += d;
        if (entry.moles <= EPS) delete src.solid[id];
      }
    }
    for (const ind of src.indicators) dst.indicators.add(ind);
    if (src.solutionTint && !dst.solutionTint) dst.solutionTint = [...src.solutionTint];

    const prevDstMl = dst.ml;
    dst.temp = (prevDstMl * dst.temp + movedMl * src.temp) / (prevDstMl + movedMl);
    src.ml = Math.max(0, src.ml - movedMl);
    dst.ml += movedMl;
    src.pouredOut += movedMl;
    dst.pouredIn += movedMl;
    dst.incomingColor = srcOpt.color;
    dst.unmixed = Math.min(1, dst.unmixed + 2.2 * movedMl / Math.max(10, prevDstMl + movedMl));
    dst.wave = Math.min(0.95, dst.wave + movedMl * 0.08);
    if (src.ml <= 1e-7) { src.ml = 0; src.solutionTint = null; }
    return {movedMl, movedSolid, filteredSolid, movedGas: 0};
  }

  // Case 2: Pouring dry solid from a reagent bottle / beaker / dish into dst!
  const solidKeys = Object.keys(src.solid);
  if (solidKeys.length > 0) {
    const frac = clamp(req / 40, 0.05, 1);
    let movedSolid = 0, filteredSolid = 0;
    for (const id of solidKeys) {
      const entry = src.solid[id];
      if (entry.wallPlated) continue; // Wall-plated silver coating remains on src glass wall!
      const d = Math.min(entry.moles, Math.max(entry.moles * frac, Math.min(entry.moles, 0.015)));
      if (d > EPS) {
        if (dst.funnel) {
          dst.addFilterResidue(id, d, entry);
          filteredSolid += d;
        } else {
          dst.addSolidMoles(id, d, {...entry, dropped: true});
        }
        entry.moles -= d;
        movedSolid += d;
        if (entry.moles <= EPS) delete src.solid[id];
      }
    }
    dst.wave = Math.min(0.9, dst.wave + 0.35);
    if (!dst.funnel) dissolveSolids(dst, 0.5);
    return {movedMl: 0, movedSolid, filteredSolid, movedGas: 0};
  }

  // Case 3: Bubbling / pouring gas from a gas bottle or gas jar into dst!
  const gasKeys = Object.keys(src.gas);
  if (gasKeys.length > 0) {
    const frac = clamp(req / 50, 0.15, 1);
    let movedGas = 0;
    for (const id of gasKeys) {
      const n = src.gas[id];
      const d = n * frac;
      if (d > EPS) {
        const sp = SPECIES[id];
        if (dst.ml > 0 && sp?.aqId) dst.aq[sp.aqId] = (dst.aq[sp.aqId] || 0) + d;
        else dst.gas[id] = (dst.gas[id] || 0) + d;
        src.gas[id] = n - d;
        if (src.gas[id] <= EPS) delete src.gas[id];
        movedGas += d;
        dst.gasBurst = {id, formula: sp?.formula || id, color: sp ? `rgba(${sp.color[0]},${sp.color[1]},${sp.color[2]},0.78)` : 'rgba(225,245,255,0.8)', rate: Math.max(0.002, d * 0.5), timer: 2.0};
      }
    }
    return {movedMl: 0, movedSolid: 0, movedGas};
  }

  return {movedMl: 0, movedSolid: 0, movedGas: 0};
}

// Dissolve soluble solids into aqueous phase based on solubility (g/100mL), temperature, and stirring
export function dissolveSolids(vessel, dt) {
  if (!(vessel.ml > 1e-6)) return 0;
  let totalDissolved = 0;
  for (const [id, entry] of Object.entries(vessel.solid)) {
    const sp = SPECIES[id];
    if (!sp || sp.sol === 0 || sp.group === 'metal') continue; // insoluble solid/precipitate/elemental metal
    // Solubility temperature adjustment (most salts increase solubility with T; Ca(OH)2 slight inverse)
    const solBase = sp.sol ?? 80;
    const tempScale = id.startsWith('Ca(OH)2') ? Math.max(0.5, 1 - 0.006 * (vessel.temp - 25)) : 1 + 0.012 * Math.max(-15, vessel.temp - 25);
    const maxMol = (solBase * tempScale * (vessel.ml / 100)) / sp.mm;
    const targetKey = sp.aqId || id;
    const currentAq = vessel.aq[targetKey] || 0;
    const capacity = Math.max(0, maxMol - currentAq);
    const avail = Math.min(entry.moles, capacity);
    if (avail <= EPS) continue;
    const formFactor = {powder: 1.35, foil: 1.2, crystal: 1.0, granule: 0.78, wire: 0.65, lump: 0.55, nail: 0.55}[entry.form || sp.form || 'powder'] || 1.0;
    const kRate = (0.45 + 2.2 * vessel.stir) * (1 + Math.max(0, vessel.temp - 25) * 0.025) * formFactor;
    const dn = C.firstOrder(avail, kRate, dt);
    if (dn > EPS) {
      entry.moles -= dn;
      vessel.aq[targetKey] = currentAq + dn;
      if (entry.moles <= EPS) delete vessel.solid[id];
      totalDissolved += dn;
    }
  }
  return totalDissolved;
}

// Evaporate water when boiling in an open vessel (fastest in wide shallow Evaporating Dish)
// and dynamically crystallize dissolved salts once they exceed real saturation solubility!
export function evaporateAndCrystallize(vessel, dt) {
  if (vessel.stopper || !(vessel.ml > 1e-6) || vessel.temp < 95 || !(dt > 0)) return {evapMl: 0, crystallized: 0};
  const rateScale = vessel.spec.isEvapDish ? 3.4 : 1.05;
  const evapMl = Math.min(vessel.ml, rateScale * Math.max(0.25, (vessel.temp - 94) / 6) * dt);
  vessel.ml = Math.max(0, vessel.ml - evapMl);
  if (evapMl > 1e-5) {
    vessel.fume = {formula: 'H₂O(g)', color: 'rgba(235,245,255,0.68)', intensity: clamp(0.45 + evapMl * 0.4, 0.45, 0.95)};
  }
  let crystallized = 0;
  const dry = vessel.ml <= 0.05;
  if (dry) vessel.ml = 0;
  for (const [id, moles] of Object.entries(vessel.aq)) {
    if (!(moles > EPS)) continue;
    const sp = SPECIES[id];
    if (!sp || sp.ind || sp.state === 'g') {
      if (dry) delete vessel.aq[id];
      continue;
    }
    // Volatile aqueous acids/ammonia evaporate with steam when boiled to dryness
    if (dry && (id === 'HCl' || id === 'NH3' || id === 'HBr' || id === 'CH3COOH' || id === 'HCOOH')) {
      delete vessel.aq[id];
      continue;
    }
    const solG = typeof sp.sol === 'number' && sp.sol > 0 ? sp.sol * 1.45 : 40.0; // hotter water holds ~1.45x salt before crystallization
    const maxMol = dry ? 0 : (solG * (vessel.ml / 100)) / (sp.mm || 58.44);
    if (moles > maxMol + EPS) {
      const excess = moles - maxMol;
      vessel.aq[id] = maxMol;
      if (vessel.aq[id] <= EPS) delete vessel.aq[id];
      vessel.addSolidMoles(id, excess);
      crystallized += excess;
    }
  }
  if (crystallized > EPS) {
    vessel.lastStatus = {
      kind: 'occurred',
      message: dry
        ? 'Đã cô cạn dung môi H₂O — thu được tinh thể chất rắn kết tinh ở đáy dụng cụ.'
        : 'Dung dịch sôi bay hơi đạt quá bão hòa — tinh thể chất tan bắt đầu kết tinh.',
      reactions: [],
      missing: [],
      preserveUntil: Infinity,
    };
  }
  return {evapMl, crystallized};
}

// Build combined accessible reactant stock (respecting phase aliases)
function buildUnifiedStock(vessel) {
  const stock = {};
  const add = (k, n) => { if (n > EPS) stock[k] = (stock[k] || 0) + n; };
  if (vessel.ml > 1e-6) add('H2O', vessel.ml / WATER_MM);
  for (const [k, n] of Object.entries(vessel.aq)) add(k, n);
  for (const [k, s] of Object.entries(vessel.solid)) add(k, s.moles);
  for (const [k, n] of Object.entries(vessel.liquid)) add(k, n);
  for (const [k, n] of Object.entries(vessel.gas)) add(k, n);
  return stock;
}

// Resolve a reactant ID against available aliases (e.g. KMnO4_aq <-> KMnO4, Ca(OH)2 <-> Ca(OH)2_s, NH3 <-> NH3_g)
function availableMoles(stock, id) {
  let total = stock[id] || 0;
  const sp = SPECIES[id];
  if (sp?.aqId) total += stock[sp.aqId] || 0;
  if (ALIAS_REVERSE[id]) {
    for (const alt of ALIAS_REVERSE[id]) total += stock[alt] || 0;
  }
  return total;
}

function consumeMoles(vessel, id, amount) {
  let need = amount;
  const keys = [id];
  if (SPECIES[id]?.aqId) keys.push(SPECIES[id].aqId);
  if (ALIAS_REVERSE[id]) keys.push(...ALIAS_REVERSE[id]);

  for (const k of keys) {
    if (need <= EPS) break;
    if (k === 'H2O') {
      // Water consumption in mL (tiny for dilute solutions, exact conservation!)
      const availMol = vessel.ml / WATER_MM;
      const take = Math.min(availMol, need);
      vessel.ml = Math.max(0, vessel.ml - take * WATER_MM);
      need -= take;
      continue;
    }
    if (vessel.aq[k] > EPS) {
      const take = Math.min(vessel.aq[k], need);
      vessel.aq[k] -= take; need -= take;
      if (vessel.aq[k] <= EPS) delete vessel.aq[k];
    }
    if (need > EPS && vessel.liquid[k] > EPS) {
      const take = Math.min(vessel.liquid[k], need);
      vessel.liquid[k] -= take; need -= take;
      if (vessel.liquid[k] <= EPS) delete vessel.liquid[k];
    }
    if (need > EPS && vessel.solid[k]?.moles > EPS) {
      const take = Math.min(vessel.solid[k].moles, need);
      vessel.solid[k].moles -= take; need -= take;
      if (vessel.solid[k].moles <= EPS) {
        delete vessel.solid[k];
        if (k === 'Ag' && vessel.silverMirror > 0) {
          vessel.silverMirror = 0;
          vessel.silverHeightMl = 0;
        }
      }
    }
    if (need > EPS && vessel.gas[k] > EPS) {
      const take = Math.min(vessel.gas[k], need);
      vessel.gas[k] -= take; need -= take;
      if (vessel.gas[k] <= EPS) delete vessel.gas[k];
    }
  }
}

function recordReactionEvent(vessel, rxn, xi, limiting, deltaT, time) {
  const entry = {
    id: rxn.id,
    eq: rxn.eq,
    net: rxn.net,
    vi: rxn.vi,
    obs: rxn.obs,
    status: rxn.st,
    src: rxn.src,
    lim: rxn.lim,
    limiting: limiting.map(id => SPECIES[id]?.formula || id),
    extent: xi,
    deltaT,
    hazard: rxn.haz || null,
    time,
  };
  const existingIdx = vessel.reactionLog.findIndex(e => e.id === rxn.id);
  if (existingIdx === 0) {
    vessel.reactionLog[0].extent += xi;
    vessel.reactionLog[0].deltaT += deltaT;
    vessel.reactionLog[0].time = time;
  } else {
    if (existingIdx > 0) vessel.reactionLog.splice(existingIdx, 1);
    vessel.reactionLog.unshift(entry);
    if (vessel.reactionLog.length > 25) vessel.reactionLog.pop();
  }
}

// Core dynamic multi-step reaction evaluator for a single vessel
export function evaluateReactions(vessel, dt, context = {}) {
  const {time = 0, onGasEvolved = null, electroMode = null} = context;
  const fired = [];
  const missingConditions = [];

  // Continuous Fe(OH)2 air oxidation (r16) when unstoppered and wet
  if (!vessel.stopper && vessel.solid['Fe(OH)2'] && vessel.ml > 0) {
    const s = vessel.solid['Fe(OH)2'];
    s.oxProgress = Math.min(1, (s.oxProgress || 0) + 0.16 * dt);
    if (s.oxProgress >= 1) {
      const reacted = s.moles;
      delete vessel.solid['Fe(OH)2'];
      vessel.addSolidMoles('Fe(OH)3', reacted, {formula: 'Fe(OH)₃', color: '#8d3b22'});
      const r16 = REACTION_BY_ID.r16;
      recordReactionEvent(vessel, r16, reacted / 4, ['Fe(OH)2'], 0.5, time);
      fired.push(r16.id);
    }
  }

  const kineticFired = new Set();
  for (let pass = 0; pass < 6; pass++) {
    const stock = buildUnifiedStock(vessel);
    let progressed = false;

    for (const rxn of SORTED_REACTIONS) {
      if (rxn.cat === 'flame') continue; // handled by flame test interaction
      if (rxn.id === 'r16') continue;    // handled continuously above
      if (kineticFired.has(rxn.id)) continue;

      // Check electrochemistry condition
      const isGalv = rxn.cond.includes('galvanic');
      const isElec = rxn.cond.includes('electrolysis');
      if (isGalv) continue; // handled by two-vessel galvanic rig
      if (isElec && electroMode !== 'electrolysis') {
        // Only suggest DC electrolysis when an electrical rig is actually attached to the vessel
        if (electroMode === 'galvanic' && Object.keys(rxn.r).every(k => availableMoles(stock, k) > EPS) && (rxn.catl || []).every(cId => availableMoles(stock, cId) > EPS)) {
          missingConditions.push({id: rxn.id, eq: rxn.eq, reason: 'Cần chuyển bộ điện hóa sang chế độ Điện phân DC để xảy ra phản ứng này.'});
        }
        continue;
      }

      // Check if all reactants are present (with phase aliases)
      const reactantKeys = Object.keys(rxn.r);
      if (!reactantKeys.length) continue;
      if (!reactantKeys.every(k => availableMoles(stock, k) > EPS)) continue;

      // Check catalysts (not consumed, e.g., MnO2, H2SO4, Fe, NaOH)
      const missingCat = (rxn.catl || []).filter(catId => {
        if (catId === 'NaOH') {
          // Any strong alkaline medium satisfies Biuret / Fehling
          const ph = computePH(vessel);
          return availableMoles(stock, 'NaOH') <= EPS && availableMoles(stock, 'KOH') <= EPS && !(ph !== null && ph >= 10);
        }
        return availableMoles(stock, catId) <= EPS;
      });
      if (missingCat.length > 0) {
        const names = missingCat.map(id => SPECIES[id]?.formula || id).join(', ');
        missingConditions.push({id: rxn.id, eq: rxn.eq, reason: `Thiếu xúc tác/môi trường (${names}) để xảy ra: ${rxn.eq}`});
        continue;
      }

      // Check aqueous requirement
      if (rxn.aq && !(vessel.ml > 1e-6)) {
        missingConditions.push({id: rxn.id, eq: rxn.eq, reason: `Cần môi trường nước (thêm H₂O) để các ion phân ly cho phản ứng ${rxn.eq}.`});
        continue;
      }

      // Check heat condition
      if (rxn.cond.includes('heat')) {
        const minT = rxn.aq ? 60 : 85;
        if (vessel.temp < minT) {
          missingConditions.push({id: rxn.id, eq: rxn.eq, reason: `Cần đun nóng lên ≥ ${minT} °C (bật Đèn cồn hoặc tăng nhiệt độ) để xảy ra: ${rxn.eq}`});
          continue;
        }
      }

      // Guard: CaCO3 + CO2 + H2O -> Ca(HCO3)2 cannot occur in acidic solution (HCO3- decomposes immediately to CO2!)
      if (rxn.id === 'r31') {
        const curPh = computePH(vessel);
        if (curPh !== null && curPh < 5.5) continue;
      }

      // Two-stage carbonate reaction: Na2CO3 + HCl -> NaHCO3 + NaCl first if HCl < 2 * Na2CO3
      let rMap = rxn.r;
      let pMap = rxn.p;
      let effectiveRxn = rxn;
      const isPartialCarb = rxn.id === 'r05' && availableMoles(stock, 'HCl') < 2 * availableMoles(stock, 'Na2CO3') - EPS;
      if (isPartialCarb) {
        rMap = {Na2CO3: 1, HCl: 1};
        pMap = {NaHCO3: 1, NaCl: 1};
        effectiveRxn = {
          ...rxn, id: 'r05a',
          eq: 'Na₂CO₃ + HCl → NaHCO₃ + NaCl',
          net: 'CO₃²⁻ + H⁺ → HCO₃⁻',
          vi: 'Cacbonat tác dụng axit (nấc 1)',
          obs: 'Axit thiếu: tạo muối hiđrocacbonat HCO₃⁻ trước, chưa giải phóng CO₂. Thêm tiếp HCl để sủi bọt khí CO₂!',
          gas: null, dH: -15.0,
        };
      }

      // Build local stock view matching rMap keys
      const localStock = {};
      for (const k of Object.keys(rMap)) localStock[k] = availableMoles(stock, k);

      // Check Ksp saturation condition for precipitation reactions
      let maxExtentCap = Infinity;
      if (rxn.ksp && vessel.ml > 1e-6) {
        const V = vessel.ml / 1000;
        const Q = Object.entries(rMap).reduce((acc, [k, nu]) => acc * ((localStock[k] / V) ** nu), 1);
        if (!(Q > rxn.ksp)) {
          missingConditions.push({id: rxn.id, eq: rxn.eq, reason: `Tích ion Q = ${Q.toExponential(2)} ≤ Ksp (${rxn.ksp.toExponential(1)}): chưa đạt ngưỡng bão hòa kết tủa.`});
          continue;
        }
        // Exact 1:1 Ksp equilibrium cap (e.g. AgCl, BaSO4, CaCO3, AgBr, AgI)
        const rEntries = Object.entries(rMap);
        if (rEntries.length === 2 && rEntries[0][1] === 1 && rEntries[1][1] === 1) {
          const eqRes = C.equilibrium11(localStock[rEntries[0][0]], localStock[rEntries[1][0]], vessel.ml, rxn.ksp);
          maxExtentCap = eqRes.solid;
          if (!(maxExtentCap > EPS)) continue;
        }
      }

      // Kinetic pacing for gas-evolving & electrolysis reactions so students can watch bubbles evolve in real time
      const isKinetic = Boolean(effectiveRxn.gas && !effectiveRxn.gas.aerosol && dt > 0 && dt < 5);
      if (isKinetic) {
        const raw = C.extent(localStock, rMap, pMap, maxExtentCap);
        const k25 = isElec ? 0.35 : 0.65;
        const kT = Math.min(2.6, C.rateConstant(k25, 28000, vessel.temp));
        const stepXi = C.firstOrder(raw.xi, kT * (1 + vessel.stir * 1.4), dt);
        maxExtentCap = Math.min(maxExtentCap, Math.max(stepXi, raw.xi < 1e-5 ? raw.xi : 0));
      }

      const res = C.extent(localStock, rMap, pMap, maxExtentCap);
      if (!(res.xi > EPS)) continue;
      if (isKinetic) kineticFired.add(rxn.id);

      // Consume reactants cleanly with conservation
      for (const [k, nu] of Object.entries(rMap)) consumeMoles(vessel, k, res.xi * nu);

      // Produce products cleanly into proper phases!
      for (const [pid, moles] of Object.entries(res.made)) {
        if (!(moles > EPS)) continue;
        const sp = SPECIES[pid];
        if (pid === 'H2O') {
          vessel.ml = Math.min(vessel.capacityMl, vessel.ml + moles * WATER_MM);
          continue;
        }
        const isGasProd = (effectiveRxn.gas && !effectiveRxn.gas.aerosol && pid === effectiveRxn.gas.id) || sp?.state === 'g';
        const isSolidProd = (effectiveRxn.ppt && (pid === effectiveRxn.ppt.id || sp?.formula === effectiveRxn.ppt.formula)) || (sp?.sol === 0) || (sp?.phase === 's' && vessel.ml <= 1e-6);

        if (isGasProd) {
          vessel.totalGasEvolved += moles;
          const gColor = effectiveRxn.gas?.color || (sp ? `rgba(${sp.color[0]},${sp.color[1]},${sp.color[2]},0.8)` : 'rgba(235,245,255,0.8)');
          const gFormula = effectiveRxn.gas?.formula || sp?.formula || pid;
          if (vessel.stopper) {
            vessel.gas[pid] = (vessel.gas[pid] || 0) + moles;
          }
          vessel.gasBurst = {id: pid, formula: gFormula, color: gColor, rate: moles / Math.max(0.05, dt || 0.2), timer: 2.2};
          if (onGasEvolved) onGasEvolved(vessel, pid, moles, {formula: gFormula, color: gColor});
        } else if (isSolidProd) {
          const meta = effectiveRxn.ppt && (pid === effectiveRxn.ppt.id || sp?.formula === effectiveRxn.ppt.formula) ? effectiveRxn.ppt : {};
          const platedMetal = sp?.group === 'metal';
          // If a displacement reaction deposits a metal (Cu/Ag/Fe/Pb) onto a remaining solid metal reactant,
          // visibly plate the metal specimen's surface!
          let platedHost = false;
          if (platedMetal && !effectiveRxn.mirror) {
            const pCol = sp ? rgbToHex(sp.color[0], sp.color[1], sp.color[2]) : '#c86d3b';
            for (const rk of Object.keys(rMap)) {
              const host = vessel.solid[rk];
              if (host && host.moles > EPS && SPECIES[rk]?.group === 'metal') {
                host.coatColor = pCol;
                host.coatProgress = clamp((host.coatProgress || 0) + Math.min(0.65, moles * 25), 0.18, 1);
                platedHost = true;
              }
            }
          }
          if (!effectiveRxn.mirror) {
            // Polymers render their sculpted Blender PolymerFiber/PolymerFilm specimen meshes (isPrecip: false)
            // alongside interfacial film/strand rigs (r207, r213), while inorganic salts settle as conforming beds!
            const isPolyProd = Boolean(sp?.poly);
            vessel.addSolidMoles(pid, moles, {...meta, isPrecip: !isPolyProd, form: sp?.form || (isPolyProd ? 'fiber' : 'powder')});
            vessel.cloud = Math.min(1, vessel.cloud + (platedHost ? 0.08 : isPolyProd ? 0.14 : 0.72));
          } else {
            // Silver mirror plates tightly onto THIS vessel's inner glass wall (wallPlated = true!)
            vessel.addSolidMoles(pid, moles, {...meta, isPrecip: true});
            if (vessel.solid[pid]) vessel.solid[pid].wallPlated = true;
          }
        } else if (sp?.state === 'l') {
          vessel.liquid[pid] = (vessel.liquid[pid] || 0) + moles;
        } else {
          const aqKey = sp?.aqId || pid;
          vessel.aq[aqKey] = (vessel.aq[aqKey] || 0) + moles;
        }
      }

      // Apply visual effects derived directly from reaction state
      if (effectiveRxn.gas?.fume || effectiveRxn.gas?.aerosol) {
        vessel.fume = {formula: effectiveRxn.gas.formula, color: effectiveRxn.gas.color, intensity: 1.0};
      }
      if (effectiveRxn.clearPpt) {
        // Check if precipitate was actually dissolved/consumed
        vessel.cloud = Math.max(0, vessel.cloud * 0.25);
      }
      if (effectiveRxn.solCol) {
        vessel.solutionTint = [...effectiveRxn.solCol];
      }
      if (effectiveRxn.mirror) {
        // Silver coating coverage scales with moles deposited per vessel inner surface area (proportional to capacity^(2/3))!
        const areaRef = Math.max(0.0008, ((vessel.capacityMl || 100) / 100) ** 0.67 * 0.004);
        vessel.silverMirror = Math.min(1, vessel.silverMirror + clamp(res.xi / areaRef, 0.55, 1.0));
        // Anchor silver coating height to the actual liquid fill level inside THIS specific vessel!
        vessel.silverHeightMl = Math.max(vessel.silverHeightMl || 0, Math.min(vessel.capacityMl * 0.88, Math.max(vessel.capacityMl * 0.28, vessel.ml)));
      }
      if (effectiveRxn.polymerStrand) {
        vessel.polymerStrand = Math.min(1, (vessel.polymerStrand || 0) + 0.85);
        vessel.polymerColor = effectiveRxn.ppt?.color || '#f4f8ff';
        vessel.polymerLabel = effectiveRxn.ppt?.formula || 'Polymer';
      }

      // Compute temperature change (exact calorimetry when verified dH exists, bounded qualitative otherwise)
      let deltaT = 0;
      if (typeof effectiveRxn.dH === 'number') {
        const thermalMass = Math.max(15, vessel.contentsMassG);
        const cal = C.calorimetry(res.xi, effectiveRxn.dH, thermalMass);
        deltaT = clamp(cal.deltaT, -25, 75);
        vessel.heatJ += cal.heat;
      } else if (effectiveRxn.dT) {
        deltaT = clamp(effectiveRxn.dT * Math.min(2.0, res.xi / 0.025) * 50 / Math.max(25, vessel.ml || 25), -20, 60);
      }
      if (vessel.manualTemp === null && Math.abs(deltaT) > 1e-5) {
        const cap = vessel.ml > 0 ? 100 : 320;
        vessel.temp = clamp(vessel.temp + deltaT, 2, cap);
      }

      recordReactionEvent(vessel, effectiveRxn, res.xi, res.limiting, deltaT, time);
      fired.push(effectiveRxn.id);
      progressed = true;
      break; // re-evaluate with updated inventory on next pass!
    }
    if (!progressed) break;
  }

  // Update 3-way scientific status diagnostic cleanly (never fabricate phenomena!)
  if (fired.length > 0) {
    const latest = vessel.reactionLog[0];
    vessel.lastStatus = {
      kind: 'occurred',
      message: `${latest.vi}: ${latest.obs}`,
      reactions: fired,
      missing: [],
    };
  } else if (missingConditions.length > 0) {
    vessel.lastStatus = {
      kind: 'condition_not_met',
      message: missingConditions[0].reason,
      missing: missingConditions,
    };
  } else if (!(vessel.litmusResult || vessel.splintResult || (vessel.lastStatus?.preserveUntil && time < vessel.lastStatus.preserveUntil))) {
    // Check explicit NO_REACTION_RULES or out-of-scope combination
    const nonWater = getReactiveSpeciesIds(vessel);
    if (nonWater.length >= 2) {
      const noRxn = diagnoseNoReaction(nonWater, vessel);
      if (noRxn && !vessel.reactionLog.length) {
        vessel.lastStatus = {kind: 'no_reaction', message: noRxn, missing: []};
      } else if (!vessel.reactionLog.length) {
        vessel.lastStatus = {
          kind: 'out_of_scope',
          message: `Không ghi nhận phản ứng trong kho ${REACTIONS.length} phản ứng ở điều kiện hiện tại (hoặc tổ hợp ngoài phạm vi mô hình). Hệ chỉ trộn vật lý — bảo toàn thể tích, số mol, pH và nhiệt độ.`,
          missing: [],
        };
      }
    } else if (vessel.empty) {
      vessel.lastStatus = {kind: 'idle', message: 'Bình rỗng — thêm hóa chất hoặc kéo bình khác lại rót.', missing: []};
    } else if (!vessel.reactionLog.length) {
      vessel.lastStatus = {kind: 'idle', message: 'Chứa 1 chất (chưa pha trộn phản ứng). Thêm thuốc thử hoặc đổi điều kiện để khám phá.', missing: []};
    }
  }

  return {fired, missingConditions};
}

function getReactiveSpeciesIds(vessel) {
  const set = new Set();
  for (const [k, n] of Object.entries(vessel.aq)) if (n > EPS && k !== 'H2O' && !SPECIES[k]?.ind) set.add(k);
  for (const [k, s] of Object.entries(vessel.solid)) if (s.moles > EPS) set.add(k);
  for (const [k, n] of Object.entries(vessel.liquid)) if (n > EPS) set.add(k);
  for (const [k, n] of Object.entries(vessel.gas)) if (n > EPS) set.add(k);
  return [...set];
}

function diagnoseNoReaction(ids, vessel) {
  const has = list => list.some(x => ids.includes(x));
  for (const rule of NO_REACTION_RULES) {
    if (rule.notCond?.includes('heat') && vessel.temp >= 65) continue;
    if (rule.missingCat && ids.includes(rule.missingCat)) continue;
    if (has(rule.a) && has(rule.b)) {
      // Make sure we're not matching the exact same single species twice
      const aMatch = ids.find(x => rule.a.includes(x));
      const bMatch = ids.find(x => rule.b.includes(x) && x !== aMatch);
      if (aMatch && bMatch) return rule.reason;
    }
  }
  return null;
}

// Evaluate Galvanic cell (all 8 pairs using generalized Nernst equation)
export function evaluateGalvanic(leftVessel, rightVessel, bridge, electrodes) {
  if (!leftVessel || !rightVessel || leftVessel === rightVessel || !bridge || !electrodes) {
    return {closed: false, emf: null, rxn: null, reason: 'Mạch hở: cần 2 nửa pin, hai điện cực nhúng dung dịch và cầu muối nối kín.'};
  }
  if (!(leftVessel.ml > 5) || !(rightVessel.ml > 5)) {
    return {closed: false, emf: null, rxn: null, reason: 'Cần có dung dịch điện ly trong cả hai bình nửa pin.'};
  }

  const galvRxns = REACTIONS.filter(r => r.galv);
  for (const rxn of galvRxns) {
    const g = rxn.galv;
    const checkPair = (anV, catV) => {
      const nAn = anV.aq[g.anIon] || 0;
      const nCat = catV.aq[g.catIon] || 0;
      if (nAn > EPS && nCat > EPS && !(anV.aq[g.catIon] > EPS && catV.aq[g.anIon] > EPS)) {
        const cAn = C.concentration(nAn, anV.ml);
        const cCat = C.concentration(nCat, catV.ml);
        const T = ((anV.temp + catV.temp) / 2) + 273.15;
        // Generalized Nernst: E = E° - (RT / nF) ln(Q)
        let Q;
        if (rxn.id === 'r153' || rxn.id === 'r154') Q = cAn / (cCat * cCat);
        else if (rxn.id === 'r156') Q = (cAn ** 2) / (cCat ** 3);
        else Q = cAn / cCat;
        const emf = g.e0 - (R_GAS * T / (g.n * FARADAY)) * Math.log(Math.max(1e-12, Q));
        return {closed: true, emf, Q, rxn, anodeVessel: anV.id, cathodeVessel: catV.id, anode: g.anode, cathode: g.cathode, cAn, cCat};
      }
      return null;
    };
    const match = checkPair(leftVessel, rightVessel) || checkPair(rightVessel, leftVessel);
    if (match) return match;
  }
  return {closed: false, emf: null, rxn: null, reason: 'Hai bình chưa tạo thành một trong 8 cặp pin điện hóa được hỗ trợ (VD: ZnSO₄ + CuSO₄).'};
}

// Flame test diagnostic for any vessel/bottle held near a lit Alcohol Lamp
export function checkFlameTest(vessel) {
  const stock = buildUnifiedStock(vessel);
  const flameRxns = REACTIONS.filter(r => r.flame);
  for (const rxn of flameRxns) {
    const reqKey = Object.keys(rxn.r)[0];
    if (availableMoles(stock, reqKey) > EPS) return rxn;
  }
  // Also allow CuSO4 for Cu2+ flame test (used in classic template t25!)
  if (availableMoles(stock, 'CuSO4') > EPS || availableMoles(stock, 'Cu(NO3)2') > EPS) return REACTION_BY_ID.r150;
  if (availableMoles(stock, 'NaOH') > EPS || availableMoles(stock, 'Na2CO3') > EPS || availableMoles(stock, 'Na2SO4') > EPS) return REACTION_BY_ID.r39;
  if (availableMoles(stock, 'KOH') > EPS || availableMoles(stock, 'KI') > EPS || availableMoles(stock, 'KBr') > EPS) return REACTION_BY_ID.r146;
  if (availableMoles(stock, 'Ca(OH)2') > EPS) return REACTION_BY_ID.r147;
  if (availableMoles(stock, 'Ba(OH)2') > EPS) return REACTION_BY_ID.r149;
  return null;
}

// Full Interactive 3D Sandbox Bench Controller
export class SandboxBench {
  constructor() {
    this.nextNum = 1;
    this.time = 0;
    this.paused = false;
    this.speed = 1;
    this.vessels = [];
    this.lamps = [];        // { id, x, z, lit, heatLevel, flameColor, flameIon, flameTimer }
    this.tubes = [];        // { id, fromId, toId, activeGas, color, timer }
    this.sensors = {
      thermometerId: null,  // vesselId with dipped 3D thermometer
      phMeterId: null,      // vesselId with dipped 3D pH meter
      balanceId: null,      // vesselId sitting on 3D electronic balance
      balanceTareG: 0,      // electronic balance tare offset (g)
    };
    this.pipetteAnim = null; // { pipetteId, targetId, action: 'aspirate'|'dispense', color, timer }
    this.electro = {
      enabled: false,
      mode: 'galvanic',     // 'galvanic' | 'electrolysis'
      leftId: null,
      rightId: null,
      bridge: true,
      electrodes: true,
      emf: null,
      rxn: null,
      reason: '',
    };
    this.selectedId = null;
    this.pourSourceId = null;
    this.pourTargetId = null;
    this.pourMode = 'rest'; // 'rest' | 'pour' | 'tilt' | 'valve'
    this.pourState = 'IDLE'; // 'IDLE' | 'MOVING' | 'TARGET_DETECTED' | 'TARGET_LOCKED' | 'ALIGNING' | 'TILTING' | 'POURING' | 'FINISHING' | 'RETURNING'
    this.pourTrigger = null; // 'drag' | 'button' | 'valve'
    this.pourLift = 0;       // 0..1 smooth vertical alignment progress (owned by state machine!)
    this.pourAngle = 0;
    this.targetAngle = 0;
    this.pourFlow = 0;
    this.pourStateTime = 0;
    this.pourLastDropProgress = 0;
    this.pourLastDropCount = 0;
    this.pourLastDropColor = '#a8e4ff';
    this.pourCooldownUntil = 0;
    this.pourCycles = 0;
    this.pourBounces = 0;
    this.buretteValve = 0;
    this.buretteStopAt = Infinity;
    this.buretteSingleDrop = false;
    this.dropProgress = 0;
    this.comparison = null; // pinned Run A snapshot { label, metric, history: [...] }
    this.activeTemplate = null;
    this.globalLog = [];
  }

  get selected() {
    return this.vessels.find(v => v.id === this.selectedId) || this.vessels[0] || null;
  }

  getVessel(id) {
    return this.vessels.find(v => v.id === id) || null;
  }

  addVessel(kind = 'beaker-250', opts = {}) {
    const id = opts.id || `v${this.nextNum++}`;
    const idx = this.vessels.length;
    let defaultX = opts.x, defaultZ = opts.z;
    if (defaultX === undefined || defaultZ === undefined) {
      // 20 spacious non-overlapping bench slots spanning the expanded 1.88 m x 0.74 m 3D lab bench!
      const slots = [
        [-0.088, 0.01], [0.088, 0.01], [-0.23, -0.01], [0.23, -0.01],
        [-0.37, -0.02], [0.37, -0.02], [-0.52, -0.02], [0.52, -0.02],
        [-0.67, -0.02], [0.67, -0.02], [0.0, -0.14], [-0.16, -0.15],
        [0.16, -0.15], [-0.32, -0.16], [0.32, -0.16], [-0.48, -0.16],
        [0.48, -0.16], [-0.81, -0.03], [0.81, -0.03], [0.0, 0.16],
      ];
      let best = slots[idx % slots.length], bestDist = -1;
      for (const s of slots) {
        const minD = this.vessels.length
          ? Math.min(...this.vessels.map(u => Math.hypot(u.x - s[0], u.z - s[1])))
          : (s === slots[0] ? 1 : 0);
        if (minD > bestDist) { bestDist = minD; best = s; }
      }
      if (defaultX === undefined) defaultX = best[0];
      if (defaultZ === undefined) defaultZ = best[1];
    }
    const v = new Vessel(id, kind, {...opts, x: defaultX, z: defaultZ});
    this.vessels.push(v);
    if (!this.selectedId) this.selectedId = v.id;
    this.recordHistory(v, true);
    return v;
  }

  removeVessel(id) {
    this.vessels = this.vessels.filter(v => v.id !== id);
    this.tubes = this.tubes.filter(t => t.fromId !== id && t.toId !== id);
    if (this.sensors.thermometerId === id) this.sensors.thermometerId = null;
    if (this.sensors.phMeterId === id) this.sensors.phMeterId = null;
    if (this.sensors.balanceId === id) { this.sensors.balanceId = null; this.sensors.balanceTareG = 0; }
    if (this.electro.leftId === id) this.electro.leftId = null;
    if (this.electro.rightId === id) this.electro.rightId = null;
    if (this.pourSourceId === id || this.pourTargetId === id) this.stopPour();
    if (this.selectedId === id) this.selectedId = this.vessels[0]?.id || null;
  }

  get balanceDisplayMassG() {
    const v = this.getVessel(this.sensors.balanceId);
    if (!v) return null;
    return v.totalMassG - (this.sensors.balanceTareG || 0);
  }

  tareBalance() {
    const v = this.getVessel(this.sensors.balanceId);
    if (!v) return 0;
    if (Math.abs((this.sensors.balanceTareG || 0) - v.totalMassG) < 0.05) {
      this.sensors.balanceTareG = 0;
      this.log('Đã hủy trừ bì cân điện tử (hiển thị khối lượng tổng).');
    } else {
      this.sensors.balanceTareG = v.totalMassG;
      this.log(`Đã trừ bì cân điện tử về 0,0 g (bì = ${v.totalMassG.toFixed(1)} g).`);
    }
    return this.sensors.balanceTareG;
  }

  rotateVessel(vesselId, deltaDeg = 45) {
    const v = this.getVessel(vesselId);
    if (!v) return 0;
    v.yaw = (v.yaw + (deltaDeg * Math.PI / 180)) % (Math.PI * 2);
    return v.yaw;
  }

  toggleStopper(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v) return false;
    if (!v.stopper && v.funnel) {
      v.funnel = false; // remove funnel before stoppering
    }
    v.stopper = !v.stopper;
    if (!v.stopper && Object.keys(v.gas).length > 0) {
      // Unstopping releases trapped non-condensed gas into room air -> balance mass visibly drops!
      let released = [];
      for (const [gid, n] of Object.entries(v.gas)) {
        if (n > EPS) released.push(SPECIES[gid]?.formula || gid);
      }
      v.gas = {};
      v.fume = {formula: released[0] || 'Khí', color: 'rgba(220,242,255,0.7)', intensity: 0.75};
      this.recordHistory(v, true);
      this.log(`Mở nút ${v.name}: khí nén (${released.join(', ')}) thoát ra ngoài.`);
    }
    return v.stopper;
  }

  toggleFunnel(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v || v.spec.isBurette || v.spec.isPipette) return false;
    if (!v.funnel && v.stopper) v.stopper = false;
    v.funnel = !v.funnel;
    this.log(v.funnel ? `Đã đặt Phễu lọc + Giấy lọc lên miệng ${v.name}. Rót hỗn hợp có kết tủa vào để tách dịch lọc và bã rắn.` : `Đã tháo Phễu lọc khỏi ${v.name}.`);
    return v.funnel;
  }

  washFilterResidue(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v || !v.funnel || !Object.keys(v.filterResidue).length) return 0;
    const addMl = Math.min(Math.max(0, v.capacityMl - v.ml), 10);
    if (addMl > 0) v.ml += addMl;
    let dissolved = 0;
    for (const [id, entry] of Object.entries(v.filterResidue)) {
      const sp = SPECIES[id];
      if (sp && sp.sol !== 0 && addMl > 0) {
        const key = sp.aqId || id;
        v.aq[key] = (v.aq[key] || 0) + entry.moles;
        dissolved += entry.moles;
        delete v.filterResidue[id];
      }
    }
    this.recordHistory(v, true);
    this.log(`Rửa bã lọc trên ${v.name} bằng ${addMl.toFixed(0)} mL H₂O cất${dissolved > 0 ? ' (muối tan đã theo dịch lọc xuống bình).' : ' (kết tủa không tan giữ nguyên trên giấy lọc).'}`);
    return dissolved;
  }

  recoverFilterResidue(vesselId, targetId = null) {
    const v = this.getVessel(vesselId);
    if (!v || !Object.keys(v.filterResidue).length) return 0;
    const dst = targetId ? this.getVessel(targetId) : null;
    let moved = 0;
    const names = [];
    for (const [id, entry] of Object.entries(v.filterResidue)) {
      if (entry.moles > EPS) {
        if (dst) dst.addSolidMoles(id, entry.moles, entry);
        moved += entry.moles;
        names.push(entry.formula || id);
      }
    }
    v.filterResidue = {};
    if (dst) {
      dissolveSolids(dst, 0.35);
      evaluateReactions(dst, 0.2, {time: this.time, onGasEvolved: (s, gid, n, g) => this.routeGas(s, gid, n, g)});
      this.recordHistory(dst, true);
      this.log(`Đã chuyển bã lọc (${names.join(', ')}) từ giấy lọc sang ${dst.name}.`);
    } else {
      this.log(`Đã dọn giấy lọc (${names.join(', ')}) trên ${v.name}.`);
    }
    this.recordHistory(v, true);
    return moved;
  }

  // Real Pipette function: draw exact liquid volume from source vessel into pipette
  aspiratePipette(pipetteId, sourceId, requestedMl = 5) {
    const pip = this.getVessel(pipetteId);
    const src = this.getVessel(sourceId);
    if (!pip || !src || pip === src || !pip.spec.isPipette || !(src.ml > 1e-6)) return {movedMl: 0};
    const room = Math.max(0, pip.capacityMl - pip.ml);
    const movedMl = Math.min(src.ml, room, validNonNeg(requestedMl));
    if (!(movedMl > 1e-6)) return {movedMl: 0};
    const frac = movedMl / src.ml;
    const opt = computeOptics(src);
    for (const [id, n] of Object.entries(src.aq)) {
      const d = n * frac;
      pip.aq[id] = (pip.aq[id] || 0) + d;
      if (frac >= 1 - 1e-12) delete src.aq[id]; else src.aq[id] = n - d;
    }
    for (const [id, n] of Object.entries(src.liquid)) {
      const d = n * frac;
      pip.liquid[id] = (pip.liquid[id] || 0) + d;
      if (frac >= 1 - 1e-12) delete src.liquid[id]; else src.liquid[id] = n - d;
    }
    for (const ind of src.indicators) pip.indicators.add(ind);
    const prevMl = pip.ml;
    pip.temp = (prevMl * pip.temp + movedMl * src.temp) / (prevMl + movedMl);
    src.ml = Math.max(0, src.ml - movedMl);
    pip.ml += movedMl;
    pip.wave = 0.5;
    src.wave = 0.35;
    this.pipetteAnim = {pipetteId: pip.id, targetId: src.id, action: 'aspirate', color: opt.color, timer: 1.1};
    this.recordHistory(pip, true);
    this.recordHistory(src, true);
    this.log(`Pipet hút ${movedMl.toFixed(1)} mL từ ${src.name} (trong pipet: ${pip.ml.toFixed(1)}/${pip.capacityMl} mL).`);
    return {movedMl};
  }

  // Real Pipette function: vertically dispense exact volume from pipette into target vessel
  dispensePipette(pipetteId, targetId, requestedMl = 1) {
    const pip = this.getVessel(pipetteId);
    const dst = this.getVessel(targetId);
    if (!pip || !dst || pip === dst || !pip.spec.isPipette || !(pip.ml > 1e-6) || dst.full) return {movedMl: 0};
    const opt = computeOptics(pip);
    const moved = pourBetween(pip, dst, requestedMl);
    if (moved.movedMl > 0) {
      evaluateReactions(dst, 0.2, {time: this.time, onGasEvolved: (s, gid, n, g) => this.routeGas(s, gid, n, g)});
      this.pipetteAnim = {pipetteId: pip.id, targetId: dst.id, action: 'dispense', color: opt.color, timer: 1.0};
      this.recordHistory(pip, true);
      this.recordHistory(dst, true);
      this.log(`Pipet nhả ${moved.movedMl.toFixed(2)} mL vào ${dst.name}.`);
    }
    return moved;
  }

  // Real Volumetric Flask function: top up with distilled H2O to exact 100.0 mL calibration mark!
  topUpVolumetric(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v || !v.spec.isVolumetric) return {addedMl: 0};
    const need = Math.max(0, v.capacityMl - v.ml);
    if (need > 1e-4) {
      addChemical(v, 'H2O', {ml: need});
    }
    // Thoroughly swirl & dissolve soluble solids to saturation for calibrated standard solution
    v.stir = 1.0;
    dissolveSolids(v, 60.0);
    evaluateReactions(v, 0.2, {time: this.time, onGasEvolved: (s, gid, n, g) => this.routeGas(s, gid, n, g)});
    const V = v.ml / 1000;
    const summary = Object.entries(v.aq)
      .filter(([, n]) => n > EPS)
      .map(([id, n]) => `${SPECIES[id]?.formula || id} = ${(n / V).toFixed(3)} M`);
    v.lastStatus = {
      kind: 'occurred',
      message: `Đã định mức H₂O tới đúng vạch ${v.capacityMl} mL${summary.length ? ': ' + summary.join(', ') : ' (nước cất nguyên chất)'}.`,
      reactions: [],
      missing: [],
      preserveUntil: this.time + 8,
    };
    this.recordHistory(v, true);
    this.log(`Định mức ${v.name} tới vạch ${v.capacityMl} mL (+${need.toFixed(1)} mL H₂O).`);
    return {addedMl: need, summary};
  }

  // Real Litmus Paper Dip Test (works on aqueous solutions AND moist-litmus gas testing!)
  testWithLitmusPaper(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v) return null;
    if (v.ml > 1e-6) {
      const ph = computePH(v);
      let colorHex = '#9b6bc7', label = 'Tím (trung tính)';
      if (ph !== null && ph < 4.5) { colorHex = '#e63946'; label = 'Đỏ (môi trường axit)'; }
      else if (ph !== null && ph < 6.5) { colorHex = '#d45d79'; label = 'Hồng đỏ (axit yếu)'; }
      else if (ph !== null && ph > 8.3) { colorHex = '#2574f4'; label = 'Xanh lam (môi trường kiềm)'; }
      else if (ph !== null && ph > 7.5) { colorHex = '#5c7ce8'; label = 'Xanh tím nhạt (kiềm yếu)'; }
      v.litmusResult = {colorHex, label, ph, gas: null, timer: 6.0};
      v.lastStatus = {kind: 'occurred', message: `Giấy quỳ tím nhúng dung dịch: chuyển màu ${label} (pH = ${ph === null ? '—' : ph.toFixed(2)}).`, reactions: [], missing: []};
      this.log(`Thử giấy quỳ ${v.name}: ${label} (pH ${ph === null ? '—' : ph.toFixed(2)}).`);
      return v.litmusResult;
    }
    // Check gases inside gas jar or active gas evolution (moist litmus paper!)
    const gases = new Set(Object.keys(v.gas).filter(k => v.gas[k] > EPS));
    if (v.gasBurst?.id) gases.add(v.gasBurst.id);
    if (gases.has('NH3_g') || gases.has('NH3')) {
      v.litmusResult = {colorHex: '#2574f4', label: 'Xanh lam (khí NH₃ có tính bazơ)', ph: 11.2, gas: 'NH₃', timer: 6.0};
    } else if (gases.has('Cl2')) {
      v.litmusResult = {colorHex: '#eef2f6', label: 'Đỏ rồi mất màu trắng (Cl₂ + H₂O → HCl + HClO tẩy màu)', ph: 2.5, gas: 'Cl₂', timer: 6.0};
    } else if (gases.has('HBr') || gases.has('SO2') || gases.has('NO2') || gases.has('H2S') || gases.has('CO2')) {
      const g = ['HBr', 'NO2', 'SO2', 'H2S', 'CO2'].find(x => gases.has(x));
      v.litmusResult = {colorHex: '#e63946', label: `Đỏ (khí axit ${SPECIES[g]?.formula || g} gặp giấy quỳ ẩm)`, ph: 3.5, gas: g, timer: 6.0};
    } else if (gases.size > 0) {
      const g = [...gases][0];
      v.litmusResult = {colorHex: '#9b6bc7', label: `Không đổi màu (khí trung tính ${SPECIES[g]?.formula || g})`, ph: 7.0, gas: g, timer: 6.0};
    } else {
      v.litmusResult = {colorHex: '#9b6bc7', label: 'Không đổi màu (bình không có dung dịch/khí)', ph: null, gas: null, timer: 4.0};
    }
    v.lastStatus = {kind: 'occurred', message: `Giấy quỳ ẩm tại ${v.name}: ${v.litmusResult.label}.`, reactions: [], missing: []};
    this.log(`Thử giấy quỳ ẩm ${v.name}: ${v.litmusResult.label}.`);
    return v.litmusResult;
  }

  // Real Glowing / Burning Splint Test for Gas Jars & Gas-Evolving Vessels!
  testGasWithSplint(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v) return null;
    const gases = new Set(Object.keys(v.gas).filter(k => v.gas[k] > EPS));
    if (v.gasBurst?.id) gases.add(v.gasBurst.id);
    let res;
    if (gases.has('O2')) {
      res = {outcome: 'reignite', gas: 'O₂', message: 'Que đóm còn tàn đỏ bùng cháy sáng rực! (Xác nhận có khí O₂ duy trì sự cháy.)', timer: 5.0};
    } else if (gases.has('H2')) {
      res = {outcome: 'pop', gas: 'H₂', message: 'Cháy với ngọn lửa xanh nhạt kèm tiếng nổ lách tách nhẹ! (Nhận biết khí H₂: 2H₂ + O₂ → 2H₂O.)', timer: 5.0};
    } else if (gases.has('CH4') || gases.has('C2H4') || gases.has('C2H2')) {
      const g = ['C2H2', 'C2H4', 'CH4'].find(x => gases.has(x));
      res = {outcome: 'burn', gas: SPECIES[g]?.formula || g, message: `Khí ${SPECIES[g]?.formula || g} bắt lửa cháy sáng tỏa nhiệt mạnh!`, timer: 5.0};
    } else if (gases.has('CO2') || gases.has('SO2')) {
      const g = gases.has('CO2') ? 'CO₂' : 'SO₂';
      res = {outcome: 'extinguish', gas: g, message: `Que đóm đang cháy tắt ngay lập tức! (Khí ${g} không duy trì sự cháy.)`, timer: 5.0};
    } else if (gases.has('Cl2') || gases.has('NO2') || gases.has('H2S')) {
      const g = ['Cl2', 'NO2', 'H2S'].find(x => gases.has(x));
      res = {outcome: 'extinguish', gas: SPECIES[g]?.formula || g, message: `Cảnh báo khí độc ${SPECIES[g]?.formula || g}: không thử cháy hở trong phòng thí nghiệm.`, timer: 5.0};
    } else {
      res = {outcome: 'none', gas: null, message: 'Không phát hiện hiện tượng đặc trưng với que đóm (chưa có khí O₂, H₂, CO₂ hay hiđrocacbon trong bình).', timer: 4.0};
    }
    v.splintResult = res;
    v.lastStatus = {kind: res.outcome === 'none' ? 'no_reaction' : 'occurred', message: `Thử que đóm: ${res.message}`, reactions: [], missing: []};
    this.log(`Thử que đóm tại ${v.name}: ${res.message}`);
    return res;
  }

  addLamp(opts = {}) {
    const id = opts.id || `lamp${this.lamps.length + 1}`;
    const lamp = {
      id,
      x: opts.x ?? -0.075,
      z: opts.z ?? 0,
      lit: Boolean(opts.lit),
      heatLevel: opts.heatLevel ?? 2,
      flameColor: null,
      flameIon: null,
      flameTimer: 0,
    };
    this.lamps.push(lamp);
    return lamp;
  }

  removeLamp(id) {
    this.lamps = this.lamps.filter(l => l.id !== id);
  }

  connectTube(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return null;
    const src = this.getVessel(fromId);
    const dst = this.getVessel(toId);
    if (!src || !dst) return null;
    const exists = this.tubes.find(t => t.fromId === fromId && t.toId === toId);
    if (exists) return exists;
    src.stopper = true;
    const tube = {id: `tube_${fromId}_${toId}`, fromId, toId, activeGas: null, color: 'rgba(225,245,255,0.8)', timer: 0};
    this.tubes.push(tube);
    this.log(`Đã nối ống dẫn khí: ${src.name} → ${dst.name}.`);
    return tube;
  }

  disconnectTubes(vesselId = null) {
    if (!vesselId) this.tubes = [];
    else this.tubes = this.tubes.filter(t => t.fromId !== vesselId && t.toId !== vesselId);
  }

  log(msg, isWarn = false) {
    this.globalLog.unshift({t: this.time, msg, isWarn});
    if (this.globalLog.length > 40) this.globalLog.pop();
  }

  addReagent(vesselId, chemId, opts = {}) {
    const v = this.getVessel(vesselId);
    if (!v) return null;
    const res = addChemical(v, chemId, opts);
    evaluateReactions(v, 0.2, {time: this.time, onGasEvolved: (s, gid, n, g) => this.routeGas(s, gid, n, g)});
    this.recordHistory(v, true);
    const sp = SPECIES[chemId];
    this.log(`Thêm ${sp.formula} (${sp.vi}) vào ${v.name}.`);
    return res;
  }

  startPour(srcId, dstId, mode = 'pour', angleDeg = 95, trigger = 'button') {
    const src = this.getVessel(srcId), dst = this.getVessel(dstId);
    if (!src || !dst || src === dst || src.empty || (src.ml > 0 && dst.full)) return false;
    // Prevent drag-proximity bounce right after finishing or while already locked on the same pair
    if (trigger === 'drag' && this.time < this.pourCooldownUntil) return false;
    if (this.pourSourceId === srcId && this.pourTargetId === dstId &&
        ['TARGET_LOCKED', 'ALIGNING', 'TILTING', 'POURING'].includes(this.pourState)) {
      return true;
    }
    // If an explicit button click requests a new pour while the previous one is only finishing/returning, snap finish cleanly
    if (trigger === 'button' && this.pourState !== 'IDLE') {
      this.stopPour(true);
    }
    this.pourSourceId = srcId;
    this.pourTargetId = dstId;
    this.pourTrigger = trigger;
    this.pourStateTime = 0;
    this.pourLastDropProgress = 0;
    this.pourLastDropCount = 0;
    if (src.spec.isBurette) {
      this.pourMode = 'valve';
      this.pourState = 'POURING';
      this.pourLift = 0;
      this.buretteValve = clamp(angleDeg / 100, 0.05, 1);
      this.buretteStopAt = Infinity;
      this.buretteSingleDrop = false;
    } else {
      this.pourMode = mode;
      this.pourState = 'TARGET_LOCKED';
      this.targetAngle = clamp(angleDeg, 0, 102) * Math.PI / 180;
    }
    return true;
  }

  doseBurette(srcId, dstId, ml) {
    const src = this.getVessel(srcId), dst = this.getVessel(dstId);
    if (!src || !dst || src === dst || src.empty || dst.full) return false;
    this.pourSourceId = srcId;
    this.pourTargetId = dstId;
    this.pourMode = 'valve';
    this.pourState = 'POURING';
    this.pourTrigger = 'valve';
    this.buretteSingleDrop = ml <= 0.1;
    this.buretteValve = this.buretteSingleDrop ? 0.08 : 0.65;
    this.dropProgress = 0;
    this.buretteStopAt = src.pouredOut + ml;
    return true;
  }

  stopPour(immediate = false) {
    if (immediate || this.pourMode === 'valve' || this.pourState === 'IDLE' || this.pourState === 'MOVING') {
      this.pourMode = 'rest';
      this.pourState = 'IDLE';
      this.pourTrigger = null;
      this.pourSourceId = null;
      this.pourTargetId = null;
      this.pourLift = 0;
      this.pourAngle = 0;
      this.targetAngle = 0;
      this.pourFlow = 0;
      this.pourStateTime = 0;
      this.pourLastDropProgress = 0;
      this.pourLastDropCount = 0;
      this.buretteValve = 0;
      this.buretteStopAt = Infinity;
      this.buretteSingleDrop = false;
      return;
    }
    // Graceful finish for normal vessel pours: emit final trailing droplet + return smoothly upright!
    if (['TARGET_LOCKED', 'TARGET_DETECTED', 'ALIGNING', 'TILTING', 'POURING'].includes(this.pourState)) {
      const src = this.getVessel(this.pourSourceId);
      if (src) this.pourLastDropColor = computeOptics(src).color;
      this.pourState = this.pourAngle > 0.06 ? 'FINISHING' : 'RETURNING';
      this.pourStateTime = 0;
      this.targetAngle = 0;
      this.pourLastDropProgress = 0;
      this.pourLastDropCount = 0;
      this.pourFlow = 0;
    }
  }

  stirVessel(vesselId) {
    const v = this.getVessel(vesselId);
    if (!v || this.paused) return;
    v.stir = 1.0;
    v.wave = Math.max(v.wave, 0.9);
    if (Object.keys(v.solid).length) v.cloud = Math.min(1, v.cloud + 0.65);
  }

  setTemperature(vesselId, tempC) {
    const v = this.getVessel(vesselId);
    if (!v) return;
    if (tempC === null) {
      v.manualTemp = null;
      return;
    }
    const t = clamp(Number(tempC), 5, v.ml > 0 ? 100 : 280);
    v.manualTemp = t;
    v.temp = t;
    evaluateReactions(v, 0.25, {time: this.time, onGasEvolved: (s, gid, n, g) => this.routeGas(s, gid, n, g)});
    this.recordHistory(v, true);
  }

  triggerFlameTest(vesselId, lampId = null) {
    const v = this.getVessel(vesselId);
    const lamp = lampId ? this.lamps.find(l => l.id === lampId) : this.lamps.find(l => l.lit) || this.lamps[0];
    if (!v || !lamp) return null;
    lamp.lit = true;
    const rxn = checkFlameTest(v);
    if (!rxn) {
      v.lastStatus = {kind: 'no_reaction', message: 'Mẫu trong bình không chứa ion kim loại tạo màu ngọn lửa đặc trưng (Li⁺, Na⁺, K⁺, Ca²⁺, Sr²⁺, Ba²⁺, Cu²⁺).', missing: []};
      return null;
    }
    lamp.flameColor = rxn.flame.color;
    lamp.flameIon = rxn.flame.ion;
    lamp.flameTimer = 4.5;
    v.flame = {color: rxn.flame.color, ion: rxn.flame.ion, nm: rxn.flame.nm, timer: 4.5};
    recordReactionEvent(v, rxn, 0, [Object.keys(rxn.r)[0]], 0, this.time);
    v.lastStatus = {kind: 'occurred', message: `${rxn.vi}: ${rxn.obs}`, reactions: [rxn.id], missing: []};
    this.log(`Thử màu ngọn lửa: ${rxn.flame.ion} → ${rxn.eq}`);
    return rxn;
  }

  routeGas(srcVessel, gasId, moles, gasMeta) {
    const outgoing = this.tubes.filter(t => t.fromId === srcVessel.id);
    if (!outgoing.length) return;
    const share = moles / outgoing.length;
    for (const tube of outgoing) {
      const dst = this.getVessel(tube.toId);
      if (!dst) continue;
      tube.activeGas = gasMeta.formula;
      tube.color = gasMeta.color;
      tube.timer = 2.8;
      // Consume trapped gas from src if stoppered, deliver into dst
      if (srcVessel.gas[gasId]) {
        srcVessel.gas[gasId] = Math.max(0, srcVessel.gas[gasId] - share);
        if (srcVessel.gas[gasId] <= EPS) delete srcVessel.gas[gasId];
      }
      const sp = SPECIES[gasId];
      if (dst.ml > 0 && sp?.aqId) dst.aq[sp.aqId] = (dst.aq[sp.aqId] || 0) + share;
      else dst.gas[gasId] = (dst.gas[gasId] || 0) + share;
      dst.gasBurst = {id: gasId, formula: gasMeta.formula, color: gasMeta.color, rate: share * 4, timer: 2.0};
      evaluateReactions(dst, 0.25, {time: this.time, onGasEvolved: null});
      this.recordHistory(dst, true);
    }
  }

  recordHistory(v, force = false) {
    if (!v) return;
    const last = v.history.at(-1);
    const opt = computeOptics(v);
    const pt = {
      t: Number(this.time.toFixed(2)),
      poured: Number(v.pouredIn.toFixed(2)),
      ml: Number(v.ml.toFixed(2)),
      ph: opt.ph === null ? null : Number(opt.ph.toFixed(3)),
      temp: Number(v.temp.toFixed(2)),
      solidMg: Number(opt.totalSolidMg.toFixed(2)),
      gasMmol: Number((v.totalGasEvolved * 1000).toFixed(3)),
      massG: Number(v.totalMassG.toFixed(2)),
      emf: this.electro.enabled && this.electro.emf !== null ? Number(this.electro.emf.toFixed(4)) : null,
    };
    if (!force && last && Math.abs(pt.t - last.t) < 0.15 && Math.abs((pt.ph ?? 0) - (last.ph ?? 0)) < 0.03 && Math.abs(pt.temp - last.temp) < 0.08 && Math.abs(pt.solidMg - last.solidMg) < 0.5) {
      return;
    }
    v.history.push(pt);
    if (v.history.length > 400) v.history = v.history.filter((_, i) => i % 2 === 0 || i > 350);
  }

  pinComparison(vesselId, label = 'Lượt A') {
    const v = this.getVessel(vesselId) || this.selected;
    if (!v) return null;
    this.comparison = {
      label,
      vesselName: v.name,
      tempInit: v.history[0]?.temp ?? v.temp,
      tempEnd: v.temp,
      phEnd: computePH(v),
      history: v.history.map(h => ({...h})),
    };
    return this.comparison;
  }

  clearComparison() {
    this.comparison = null;
  }

  step(dt, pourHelper = null) {
    if (this.paused || !(dt > 0)) return;
    const sDt = Math.min(0.08, dt) * this.speed;
    this.time += sDt;
    this.pourFlow = 0;

    // 1. Active pouring 8-state machine / burette dosing
    const src = this.getVessel(this.pourSourceId);
    const dst = this.getVessel(this.pourTargetId);
    if (src && dst && this.pourMode === 'valve') {
      if (this.buretteSingleDrop) this.dropProgress = Math.min(1, this.dropProgress + sDt / 0.28);
      const rem = this.buretteStopAt - src.pouredOut;
      const req = this.buretteSingleDrop ? (this.dropProgress < 1 ? 0 : rem) : Math.min(rem, this.buretteValve * 4.5 * sDt);
      if (req > 0) {
        const moved = pourBetween(src, dst, req);
        this.pourFlow = moved.movedMl / sDt;
        dst.wave = Math.max(dst.wave, 0.24);
        evaluateReactions(dst, sDt, {time: this.time, onGasEvolved: (s, g, n, m) => this.routeGas(s, g, n, m)});
        this.recordHistory(dst, false);
      }
      if (src.empty || dst.full || src.pouredOut >= this.buretteStopAt - 1e-8) {
        this.stopPour(true);
        this.recordHistory(dst, true);
      }
    } else if (src && dst && this.pourMode !== 'rest') {
      this.pourStateTime += sDt;
      if (this.pourState === 'TARGET_LOCKED') {
        // Brief lock stabilization before lifting to guarantee zero premature bounce
        if (this.pourStateTime >= 0.04) {
          this.pourState = 'ALIGNING';
          this.pourStateTime = 0;
        }
      } else if (this.pourState === 'ALIGNING') {
        // Align spout cleanly over receiver mouth while keeping vessel upright (angle = 0)
        this.pourLift = Math.min(1, this.pourLift + sDt * 3.4);
        this.pourAngle = Math.max(0, this.pourAngle - sDt * 3.5);
        if (this.pourLift >= 0.98) {
          this.pourLift = 1;
          this.pourState = 'TILTING';
          this.pourStateTime = 0;
        }
      } else if (this.pourState === 'TILTING') {
        // Keep locked over target mouth and tilt smoothly until liquid reaches the spout lip
        this.pourLift = 1;
        this.pourAngle = Math.min(this.targetAngle, this.pourAngle + sDt * 1.95);
        const lipReady = this.pourAngle >= 0.24 && (
          src.ml <= 1e-6 ? this.pourAngle >= 0.65 : (pourHelper ? pourHelper(src, this.pourAngle, Math.max(0.016, sDt)) > 0 : true)
        );
        if (lipReady || this.pourAngle >= this.targetAngle - 0.01) {
          this.pourState = 'POURING';
          this.pourStateTime = 0;
        }
      } else if (this.pourState === 'POURING') {
        // Continuous, stable pouring with gentle adaptive tilt & synchronized volume transfer
        this.pourLift = 1;
        const rate = this.targetAngle > this.pourAngle ? 1.55 : 3.2;
        this.pourAngle += clamp(this.targetAngle - this.pourAngle, -rate * sDt, rate * sDt);
        let reqMl = 0;
        if (src.ml > 1e-6 && pourHelper) {
          reqMl = Math.min(36 * sDt, pourHelper(src, this.pourAngle, sDt));
        } else if (src.ml > 1e-6) {
          reqMl = Math.min(src.ml, 32 * sDt * clamp((this.pourAngle - 0.22) / 1.15, 0.2, 1));
        } else if (!src.empty && this.pourAngle > 0.6) {
          reqMl = 25 * sDt; // solid/gas dispensing
        }
        if (reqMl > 0) {
          const moved = pourBetween(src, dst, reqMl);
          const flowVal = (moved.movedMl > 0 ? moved.movedMl : (moved.movedSolid + moved.movedGas) * 200) / sDt;
          this.pourFlow = Math.max(this.pourFlow * 0.45, flowVal);
          dst.wave = Math.max(dst.wave, clamp(0.28 + flowVal * 0.01, 0.28, 0.68));
          this.pourLastDropColor = computeOptics(src).color;
          evaluateReactions(dst, sDt, {time: this.time, onGasEvolved: (s, g, n, m) => this.routeGas(s, g, n, m)});
          this.recordHistory(dst, false);
        }
        if (src.empty || (src.ml > 0 && dst.full)) {
          this.pourState = 'FINISHING';
          this.pourStateTime = 0;
          this.pourLastDropProgress = 0;
          this.pourLastDropCount = 0;
          this.targetAngle = 0;
          this.recordHistory(dst, true);
        }
      } else if (this.pourState === 'FINISHING') {
        // Taper tilt back upright while emitting 1–2 final trailing droplets into receiver!
        this.pourLift = 1;
        this.pourAngle = Math.max(0, this.pourAngle - sDt * 4.2);
        this.pourFlow = Math.max(0, this.pourFlow - sDt * 90);
        this.pourLastDropProgress += sDt / 0.22;
        if (this.pourLastDropProgress >= 1) {
          this.pourLastDropCount++;
          dst.wave = Math.max(dst.wave, 0.24);
          this.pourLastDropProgress = this.pourLastDropCount < 2 ? 0 : 1;
        }
        if (this.pourAngle <= 0.025 && this.pourStateTime >= 0.24) {
          this.pourAngle = 0;
          this.pourFlow = 0;
          this.pourState = 'RETURNING';
          this.pourStateTime = 0;
        }
      } else if (this.pourState === 'RETURNING') {
        // Smooth vertical descent back onto bench surface + cooldown to prevent re-trigger bounce!
        this.pourAngle = 0;
        this.pourFlow = 0;
        this.pourLift = Math.max(0, this.pourLift - sDt * 3.6);
        if (this.pourLift <= 0.01) {
          this.pourLift = 0;
          this.pourMode = 'rest';
          this.pourState = 'IDLE';
          this.pourTrigger = null;
          this.pourSourceId = null;
          this.pourTargetId = null;
          this.pourStateTime = 0;
          this.pourLastDropProgress = 0;
          this.pourCooldownUntil = this.time + 0.45;
          this.pourCycles++;
        }
      }
    } else if (this.pourAngle > 0.0001 || this.pourLift > 0.0001) {
      this.pourAngle = Math.max(0, this.pourAngle - 3.8 * sDt);
      this.pourLift = Math.max(0, this.pourLift - 3.8 * sDt);
      if (this.pourAngle <= 0.0001 && this.pourLift <= 0.0001) {
        this.pourMode = 'rest';
        this.pourState = 'IDLE';
      }
    }

    // 2. Alcohol lamps heating & flame emission timers
    for (const lamp of this.lamps) {
      if (lamp.flameTimer > 0) {
        lamp.flameTimer = Math.max(0, lamp.flameTimer - sDt);
        if (lamp.flameTimer <= 0) { lamp.flameColor = null; lamp.flameIon = null; }
      }
    }

    // 3. Tube timers
    for (const tube of this.tubes) {
      if (tube.timer > 0) {
        tube.timer = Math.max(0, tube.timer - sDt);
        if (tube.timer <= 0) tube.activeGas = null;
      }
    }

    // 4. Electrochemistry (Galvanic cell & DC Electrolysis)
    if (this.electro.enabled) {
      const lv = this.getVessel(this.electro.leftId);
      const rv = this.getVessel(this.electro.rightId);
      if (this.electro.mode === 'galvanic') {
        const res = evaluateGalvanic(lv, rv, this.electro.bridge, this.electro.electrodes);
        this.electro.emf = res.emf;
        this.electro.rxn = res.rxn;
        this.electro.reason = res.reason || '';
      } else {
        this.electro.emf = 6.0; // 6V DC supply
        const target = lv || rv || this.selected;
        if (target && this.electro.electrodes) {
          evaluateReactions(target, sDt, {
            time: this.time,
            electroMode: 'electrolysis',
            onGasEvolved: (s, g, n, m) => this.routeGas(s, g, n, m),
          });
          this.recordHistory(target, false);
        }
      }
    } else {
      this.electro.emf = null;
      this.electro.rxn = null;
    }

    // 5. Update every vessel's physics, heating, dissolution & reactions
    for (const v of this.vessels) {
      // Check if an alcohol lamp is lit underneath this vessel
      const underLamp = this.lamps.find(l => l.lit && Math.hypot(l.x - v.x, l.z - v.z) < 0.052);
      if (underLamp && v.manualTemp === null) {
        const maxT = v.ml > 0 ? 100 : 250;
        v.temp = Math.min(maxT, v.temp + (15 * underLamp.heatLevel) * sDt);
        if (v.ml > 0 && v.temp >= 96) {
          v.fume = {formula: 'H₂O(g)', color: 'rgba(235,245,255,0.65)', intensity: 0.7};
        }
      } else if (v.manualTemp === null && v.temp > 25.0) {
        v.temp = Math.max(25.0, v.temp - 1.6 * sDt);
      }

      // Dissolution, boiling evaporation/crystallization & continuous reactions
      dissolveSolids(v, sDt);
      evaporateAndCrystallize(v, sDt);
      evaluateReactions(v, sDt, {time: this.time, onGasEvolved: (s, g, n, m) => this.routeGas(s, g, n, m)});

      // Decay dynamic visual scalars cleanly
      v.stir = Math.max(0, v.stir - sDt * 0.36);
      v.unmixed *= Math.exp(-(0.28 + 3.8 * v.stir) * sDt);
      v.wave *= Math.exp(-3.0 * sDt);
      if (Object.keys(v.solid).length) {
        if (v.stir > 0.02) v.cloud = Math.min(1, v.cloud + sDt * v.stir * 3.5);
        v.cloud *= Math.exp(-0.35 * sDt);
        for (const s of Object.values(v.solid)) {
          s.settled = clamp(1 - v.cloud * 0.85, 0.08, 1);
          // Advance gravity drop animation for freshly dropped solid specimens (faster in air, damped in water!)
          if ((s.dropProgress ?? 1) < 1) {
            const dragRate = v.ml > 0 ? 1.55 : 3.2;
            const prevDrop = s.dropProgress;
            s.dropProgress = Math.min(1, s.dropProgress + sDt * dragRate);
            if (prevDrop < 0.45 && s.dropProgress >= 0.45 && v.ml > 0) {
              v.wave = Math.min(1, v.wave + 0.45); // splash on entering liquid surface!
            }
          }
        }
      } else {
        v.cloud *= Math.exp(-2.5 * sDt);
      }
      if (v.gasBurst) {
        v.gasBurst.timer -= sDt;
        if (v.gasBurst.timer <= 0) v.gasBurst = null;
      }
      if (v.fume) {
        v.fume.intensity = Math.max(0, v.fume.intensity - sDt * 0.25);
        if (v.fume.intensity <= 0.02) v.fume = null;
      }
      if (v.flame) {
        v.flame.timer -= sDt;
        if (v.flame.timer <= 0) v.flame = null;
      }
      if (v.litmusResult) {
        v.litmusResult.timer -= sDt;
        if (v.litmusResult.timer <= 0) v.litmusResult = null;
      }
      if (v.splintResult) {
        v.splintResult.timer -= sDt;
        if (v.splintResult.timer <= 0) v.splintResult = null;
      }
      if (v.id === this.selectedId && (v.gasBurst || underLamp || v.stir > 0.05 || this.pourFlow > 0)) {
        this.recordHistory(v, false);
      }
    }
    if (this.pipetteAnim) {
      this.pipetteAnim.timer -= sDt;
      if (this.pipetteAnim.timer <= 0) this.pipetteAnim = null;
    }
  }

  resetDefaultSandbox() {
    this.clearAll();
    const v1 = this.addVessel('beaker-250', {name: 'Cốc A', x: -0.078, z: 0});
    const v2 = this.addVessel('erlenmeyer-250', {name: 'Bình B', x: 0.078, z: 0});
    addChemical(v1, 'NaOH', {ml: 80, molarity: 0.2});
    addChemical(v2, 'HCl', {ml: 80, molarity: 0.2});
    addChemical(v2, 'Bromothymol');
    this.selectedId = v2.id;
    this.sensors.phMeterId = v2.id;
    this.recordHistory(v1, true);
    this.recordHistory(v2, true);
    const selTotal = Object.values(SPECIES).filter(s => s.sel).length;
    this.log(`Sẵn sàng ở chế độ Sandbox Tự do — tự do chọn ${selTotal} hóa chất, ${REACTIONS.length} phản ứng, 21 gói 3D Blender và pha trộn.`);
  }

  clearAll() {
    this.nextNum = 1;
    this.time = 0;
    this.vessels = [];
    this.lamps = [];
    this.tubes = [];
    this.sensors = {thermometerId: null, phMeterId: null, balanceId: null, balanceTareG: 0};
    this.pipetteAnim = null;
    this.electro = {enabled: false, mode: 'galvanic', leftId: null, rightId: null, bridge: true, electrodes: true, emf: null, rxn: null, reason: ''};
    this.selectedId = null;
    this.stopPour(true);
    this.pourCooldownUntil = 0;
    this.pourCycles = 0;
    this.pourBounces = 0;
    this.activeTemplate = null;
    this.globalLog = [];
  }

  loadTemplate(templateId) {
    const tpl = TEMPLATES.find(t => t.id === templateId);
    if (!tpl) throw new Error('Không tìm thấy bài mẫu: ' + templateId);
    this.clearAll();
    this.activeTemplate = tpl;
    const createdByIndex = [];
    let hasElectro = false;
    let electroMode = 'galvanic';

    for (let i = 0; i < tpl.items.length; i++) {
      const item = tpl.items[i];
      if (item.kind === 'lamp') {
        this.addLamp({x: item.x, z: item.z, lit: item.lit});
        createdByIndex.push(null);
      } else if (item.kind === 'ph-meter') {
        const lastV = this.vessels.at(-1);
        if (lastV) this.sensors.phMeterId = lastV.id;
        createdByIndex.push(null);
      } else if (item.kind === 'thermometer') {
        const lastV = this.vessels.at(-1);
        if (lastV) this.sensors.thermometerId = lastV.id;
        createdByIndex.push(null);
      } else if (item.kind === 'daniell' || item.kind === 'saltbridge') {
        hasElectro = true;
        if (item.mode) electroMode = item.mode;
        createdByIndex.push(null);
      } else {
        const name = item.chemId && SPECIES[item.chemId] ? `Chai ${SPECIES[item.chemId].formula}` : `${(VESSEL_SPECS[item.kind]?.label || 'Bình')} #${this.vessels.length + 1}`;
        const v = this.addVessel(item.kind, {x: item.x, z: item.z, name, chemId: item.chemId, stopper: item.stopper});
        if (item.ml > 0) v.ml = Math.min(v.capacityMl, item.ml);
        if (item.aq) for (const [cid, m] of Object.entries(item.aq)) v.aq[cid] = m;
        if (item.solid) for (const [cid, m] of Object.entries(item.solid)) v.addSolidMoles(cid, m);
        if (item.gas) for (const [cid, m] of Object.entries(item.gas)) v.gas[cid] = m;
        if (item.ind) for (const ind of item.ind) v.indicators.add(ind);
        this.recordHistory(v, true);
        createdByIndex.push(v);
      }
    }
    for (const tb of tpl.tubes || []) {
      const a = createdByIndex[tb.from], b = createdByIndex[tb.to];
      if (a && b) this.connectTube(a.id, b.id);
    }
    if (hasElectro && this.vessels.length >= 2) {
      this.electro.enabled = true;
      this.electro.mode = electroMode;
      this.electro.leftId = this.vessels[0].id;
      this.electro.rightId = this.vessels[1].id;
      this.electro.bridge = true;
      this.electro.electrodes = true;
      this.step(0.016);
    }
    if (this.vessels.length) {
      // Guarantee clean 3D separation between vessels so no bottles/beakers clip on the bench
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < this.vessels.length; i++) {
          for (let j = i + 1; j < this.vessels.length; j++) {
            const a = this.vessels[i], b = this.vessels[j];
            if (a.spec.isBurette || b.spec.isBurette) continue;
            const dx = b.x - a.x, dz = b.z - a.z;
            const dist = Math.hypot(dx, dz);
            const minSep = 0.088;
            if (dist < minSep) {
              const nx = dist > 1e-4 ? dx / dist : 1;
              const nz = dist > 1e-4 ? dz / dist : 0;
              const push = (minSep - dist) * 0.55;
              a.x = clamp(a.x - nx * push, -0.22, 0.22);
              b.x = clamp(b.x + nx * push, -0.22, 0.22);
              a.z = clamp(a.z - nz * push * 0.4, -0.075, 0.065);
              b.z = clamp(b.z + nz * push * 0.4, -0.075, 0.065);
            }
          }
        }
      }
      this.selectedId = this.vessels[0].id;
    }
    this.log(`Đã nạp bố trí mẫu: ${tpl.vi} (có thể chỉnh sửa tự do).`);
    return tpl;
  }

  serialize() {
    return JSON.stringify({
      version: 6,
      savedAt: new Date().toISOString(),
      vessels: this.vessels.map(v => ({
        id: v.id, kind: v.kind, name: v.name, x: v.x, z: v.z, yaw: v.yaw,
        ml: v.ml, aq: v.aq, solid: v.solid, gas: v.gas, liquid: v.liquid,
        indicators: [...v.indicators], temp: v.temp, manualTemp: v.manualTemp,
        stopper: v.stopper, funnel: v.funnel, filterResidue: v.filterResidue,
        silverMirror: v.silverMirror, silverHeightMl: v.silverHeightMl,
        polymerStrand: v.polymerStrand || 0, polymerColor: v.polymerColor, polymerLabel: v.polymerLabel, labelChem: v.labelChem,
      })),
      lamps: this.lamps.map(l => ({id: l.id, x: l.x, z: l.z, lit: l.lit, heatLevel: l.heatLevel})),
      tubes: this.tubes.map(t => ({fromId: t.fromId, toId: t.toId})),
      sensors: {...this.sensors},
      electro: {
        enabled: this.electro.enabled, mode: this.electro.mode,
        leftId: this.electro.leftId, rightId: this.electro.rightId,
        bridge: this.electro.bridge, electrodes: this.electro.electrodes,
      },
      selectedId: this.selectedId,
    }, null, 2);
  }

  deserialize(jsonStr) {
    const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
    if (!data || !Array.isArray(data.vessels)) throw new Error('Tệp bố trí thí nghiệm không hợp lệ');
    this.clearAll();
    let maxN = 0;
    for (const item of data.vessels) {
      const m = /^v(\d+)$/.exec(item.id || '');
      if (m) maxN = Math.max(maxN, Number(m[1]));
      const v = this.addVessel(item.kind || 'beaker-250', {
        id: item.id, name: item.name, x: item.x, z: item.z, yaw: item.yaw || 0,
        stopper: item.stopper, funnel: item.funnel, chemId: item.labelChem,
      });
      v.ml = clamp(Number(item.ml) || 0, 0, v.capacityMl);
      v.aq = {...(item.aq || {})};
      v.solid = {...(item.solid || {})};
      v.gas = {...(item.gas || {})};
      v.liquid = {...(item.liquid || {})};
      v.filterResidue = {...(item.filterResidue || {})};
      v.indicators = new Set(item.indicators || []);
      v.temp = Number.isFinite(item.temp) ? item.temp : 25;
      v.manualTemp = item.manualTemp ?? null;
      v.silverMirror = Number(item.silverMirror) || 0;
      v.silverHeightMl = Number(item.silverHeightMl) || 0;
      v.polymerStrand = Number(item.polymerStrand) || 0;
      v.polymerColor = item.polymerColor || '#f4f7fb';
      v.polymerLabel = item.polymerLabel || null;
      this.recordHistory(v, true);
    }
    this.nextNum = Math.max(this.nextNum, maxN + 1);
    for (const l of data.lamps || []) this.addLamp(l);
    for (const t of data.tubes || []) this.connectTube(t.fromId, t.toId);
    if (data.sensors) Object.assign(this.sensors, data.sensors);
    if (data.electro) Object.assign(this.electro, data.electro);
    if (data.selectedId && this.getVessel(data.selectedId)) this.selectedId = data.selectedId;
    this.step(0.016);
    this.log('Đã khôi phục bố trí bàn thí nghiệm.');
  }

  exportReportMarkdown() {
    const lines = ['# Báo Cáo Thí Nghiệm — Phòng Hóa Học 3D TSA-AI', '', `- Thời điểm: ${new Date().toLocaleString('vi-VN')}`, `- Tổng thời gian mô phỏng: ${this.time.toFixed(1)} s`, ''];
    for (const v of this.vessels) {
      const opt = computeOptics(v);
      lines.push(`## ${v.name} (${v.spec.label})`);
      lines.push(`- Thể tích: **${v.ml.toFixed(1)} mL** · Nhiệt độ: **${v.temp.toFixed(1)} °C** · pH: **${opt.ph === null ? '—' : opt.ph.toFixed(2)}** · Khối lượng tổng: **${v.totalMassG.toFixed(2)} g**`);
      lines.push(`- Trạng thái: ${v.lastStatus.message}`);
      const comps = [];
      for (const [k, n] of Object.entries(v.aq)) comps.push(`${SPECIES[k]?.formula || k}(aq): ${(n * 1000).toFixed(2)} mmol (${v.ml > 0 ? (n * 1000 / v.ml).toFixed(3) + ' M' : '—'})`);
      for (const [k, s] of Object.entries(v.solid)) comps.push(`${s.formula}(s): ${(s.moles * 1000).toFixed(2)} mmol (${(s.moles * (SPECIES[k]?.mm || 100)).toFixed(3)} g)`);
      for (const [k, n] of Object.entries(v.gas)) comps.push(`${SPECIES[k]?.formula || k}(g): ${(n * 1000).toFixed(2)} mmol`);
      if (comps.length) lines.push('- Thành phần hiện tại: ' + comps.join('; '));
      if (v.reactionLog.length) {
        lines.push('- Phản ứng đã ghi nhận:');
        for (const r of v.reactionLog) lines.push(`  - \`${r.id}\` [${r.status}] **${r.eq}** (ξ = ${(r.extent * 1000).toFixed(3)} mmol, chất giới hạn: ${r.limiting.join(', ')})`);
      }
      lines.push('');
    }
    return lines.join('\n');
  }
}

export {SPECIES, REACTIONS, NO_REACTION_RULES, ION_STYLE, TEMPLATES, REACTION_BY_ID};
