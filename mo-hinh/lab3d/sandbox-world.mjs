// Multi-vessel 3D Sandbox World built directly on GPT-6.3's Blender GLB + Hydrostatics + Borosilicate pipeline.
// All optical, thermal, precipitate, gas, fume, silver-mirror, flame, and instrument visuals derive strictly from SandboxBench state.
import * as T from 'three';
import {loadGlass, loadSolidForms, treatGlass, contact} from './assets.mjs';
import {Liquid, Stream} from './fluid/liquid.mjs';
import {clamp, discharge, intercept, levelFor, pourAngle, radiusAt} from './fluid/hydro.mjs';
import {computeOptics} from '../chem/sandbox.mjs';
import {fmt, eased} from './protocols.mjs';

const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);
const seed = (i, j = 0) => frac(Math.sin((i + 1) * 127.1 + j * 317.3) * 43758.5453);
const smoothstep = (e0, e1, x) => { const k = clamp((x - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };

// Map Chemistry Engine solid morphologies to sculpted Blender 3D meshes in solid-forms.glb
const FORM_TO_GLB = {
  nail: 'IronNail',
  wire: 'CopperWire',
  foil: 'MetalFoil',
  lump: 'CharcoalLump',
  crystal: 'SaltCrystal',
  powder: 'PowderMound',
  granule: 'MetalGranule',
  fiber: 'PolymerFiber',
  film: 'PolymerFilm',
};
const METALLIC_FORMS = new Set(['nail', 'wire', 'foil', 'granule']);

// Build an exact LatheGeometry hugging a vessel's Blender inner_profile between [yBottom, yTop].
// Guarantees every vertex stays strictly inside the glass wall (r = inset * radiusAt(profile, y))
// for ALL shapes: test tube, beaker, conical Erlenmeyer flask, spherical round-bottom flask, dish, etc.
export function buildProfileLathe(profile, yBottom, yTop, inset = 0.985, capBottom = false, capTop = false, segs = 44) {
  const pMin = profile[0][0];
  const pMax = profile.at(-1)[0];
  const y0 = clamp(yBottom, pMin, pMax - 0.0005);
  const y1 = clamp(yTop, y0 + 0.0008, pMax);
  const pts = [];
  if (capBottom) pts.push(new T.Vector2(0, y0));
  pts.push(new T.Vector2(Math.max(0.0004, radiusAt(profile, y0) * inset), y0));
  for (let i = 0; i < profile.length; i++) {
    const [py, pr] = profile[i];
    if (py > y0 + 1e-5 && py < y1 - 1e-5) {
      pts.push(new T.Vector2(Math.max(0.0004, pr * inset), py));
    }
  }
  pts.push(new T.Vector2(Math.max(0.0004, radiusAt(profile, y1) * inset), y1));
  if (capTop) pts.push(new T.Vector2(0, y1));
  const geo = new T.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

function makeLcdPanel(w, h) {
  const cvs = document.createElement('canvas');
  cvs.width = 320; cvs.height = 132;
  const tex = new T.CanvasTexture(cvs);
  tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = T.LinearFilter;
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({map: tex, toneMapped: false}));
  mesh.renderOrder = 6;
  mesh.print = (text, accent = '#95f3d8') => {
    const key = text + '|' + accent;
    if (mesh.userData.last === key) return;
    mesh.userData.last = key;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle = '#071b23';
    ctx.fillRect(0, 0, 320, 132);
    ctx.fillStyle = accent;
    ctx.font = 'bold 62px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 160, 68);
    tex.needsUpdate = true;
  };
  return mesh;
}

function makeSelectionRing(radius) {
  const g = new T.RingGeometry(radius * 1.12, radius * 1.32, 48);
  const m = new T.MeshBasicMaterial({color: 0x6ae6d4, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false});
  const mesh = new T.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.0004;
  mesh.renderOrder = -2;
  return mesh;
}

function makeFlameRig() {
  const grp = new T.Group();
  const outerGeo = new T.ConeGeometry(0.011, 0.036, 16, 1, false);
  outerGeo.translate(0, 0.018, 0);
  const outerMat = new T.MeshBasicMaterial({color: 0xffa726, transparent: true, opacity: 0.78, depthWrite: false, blending: T.AdditiveBlending});
  const outer = new T.Mesh(outerGeo, outerMat);
  outer.renderOrder = 6;

  const innerGeo = new T.ConeGeometry(0.0055, 0.020, 12, 1, false);
  innerGeo.translate(0, 0.010, 0);
  const innerMat = new T.MeshBasicMaterial({color: 0x56c8ff, transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending});
  const inner = new T.Mesh(innerGeo, innerMat);
  inner.renderOrder = 7;

  const haloGeo = new T.SphereGeometry(0.022, 12, 10);
  const haloMat = new T.MeshBasicMaterial({color: 0xff8f00, transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending});
  const halo = new T.Mesh(haloGeo, haloMat);
  halo.position.y = 0.018;
  halo.renderOrder = 5;

  grp.add(halo, outer, inner);
  grp.userData = {outer, inner, halo};
  grp.visible = false;
  return grp;
}

export class SandboxWorld {
  constructor(baseWorld, labelsContainer) {
    this.base = baseWorld; // reuse existing WebGLRenderer, Scene, Camera, studio HDRI, and glassFilm!
    this.scene = baseWorld.scene;
    this.cam = baseWorld.cam;
    this.renderer = baseWorld.renderer;
    this.canvas = baseWorld.canvas;
    this.labelsEl = labelsContainer;

    this.root = new T.Group();
    this.scene.add(this.root);

    this.vesselNodes = new Map(); // vesselId -> { group, liquid, shadow, ring, deposit, mirror, stopper, stand, spec, profile, spout, mouth, lift }
    this.lampNodes = new Map();   // lampId -> { group, flame, tripod }
    this.tubeMeshes = new Map();  // tubeId -> { mesh, curve, beads }
    this.loadingIds = new Set();

    // Shared auxiliary 3D instruments
    this.instrGroup = new T.Group();
    this.root.add(this.instrGroup);
    this.auxModels = {};
    this.phLcd = makeLcdPanel(0.024, 0.014);
    this.balLcd = makeLcdPanel(0.056, 0.018);
    this.emfLcd = makeLcdPanel(0.063, 0.026);
    this.instrGroup.add(this.phLcd, this.balLcd, this.emfLcd);
    this.phLcd.visible = this.balLcd.visible = this.emfLcd.visible = false;

    // Shared pouring stream, titration drop, stirring rod
    this.stream = new Stream(this.root);
    this.drop = new T.Mesh(
      new T.SphereGeometry(0.0022, 12, 8),
      new T.MeshPhysicalMaterial({color: 0xb3e5fa, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.84, depthWrite: false})
    );
    this.drop.renderOrder = 4;
    this.drop.visible = false;
    this.root.add(this.drop);

    this.rod = new T.Mesh(
      new T.CylinderGeometry(0.0014, 0.0014, 0.165, 14),
      new T.MeshStandardMaterial({color: 0xe4fbff, metalness: 0.35, roughness: 0.18, transparent: true, opacity: 0.9})
    );
    this.rod.renderOrder = 3;
    this.rod.visible = false;
    this.root.add(this.rod);

    // 3D Litmus Paper Dip-Strip (top violet handle + bottom color-reactive tip)
    this.litmusStrip = new T.Group();
    const lTop = new T.Mesh(new T.BoxGeometry(0.008, 0.042, 0.0012), new T.MeshStandardMaterial({color: 0x9b6bc7, roughness: 0.85}));
    lTop.position.y = 0.036;
    const lTipMat = new T.MeshStandardMaterial({color: 0x9b6bc7, roughness: 0.85});
    const lTip = new T.Mesh(new T.BoxGeometry(0.008, 0.030, 0.0013), lTipMat);
    lTip.position.y = 0.002;
    this.litmusStrip.add(lTop, lTip);
    this.litmusStrip.userData = {tipMat: lTipMat};
    this.litmusStrip.visible = false;
    this.root.add(this.litmusStrip);

    // 3D Wooden Splint + Glowing Ember / Flame Tip for Gas Tests (O2, H2, CO2, hydrocarbons)
    this.splintStick = new T.Group();
    const wood = new T.Mesh(new T.CylinderGeometry(0.0013, 0.0014, 0.088, 8), new T.MeshStandardMaterial({color: 0xc89f68, roughness: 0.88}));
    wood.position.y = 0.044;
    const emberMat = new T.MeshBasicMaterial({color: 0xff6d00});
    const ember = new T.Mesh(new T.SphereGeometry(0.0026, 10, 8), emberMat);
    ember.position.y = 0.0;
    const splFlameMat = new T.MeshBasicMaterial({color: 0xffb300, transparent: true, opacity: 0.88, depthWrite: false, blending: T.AdditiveBlending});
    const splFlameGeo = new T.ConeGeometry(0.007, 0.024, 12);
    splFlameGeo.translate(0, 0.012, 0);
    const splFlame = new T.Mesh(splFlameGeo, splFlameMat);
    splFlame.position.y = -0.004;
    splFlame.renderOrder = 6;
    this.splintStick.add(wood, ember, splFlame);
    this.splintStick.userData = {emberMat, splFlame, splFlameMat};
    this.splintStick.visible = false;
    this.root.add(this.splintStick);

    // Unified Instanced Particle Systems (only 3 draw calls total across the entire bench!)
    this.bubbles = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 0),
      new T.MeshStandardMaterial({color: 0xffffff, roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.82, depthWrite: false}),
      240
    );
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 3;
    this.root.add(this.bubbles);

    this.fumes = new T.InstancedMesh(
      new T.SphereGeometry(1, 10, 8),
      new T.MeshStandardMaterial({color: 0xffffff, roughness: 0.9, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false}),
      120
    );
    this.fumes.frustumCulled = false;
    this.fumes.renderOrder = 5;
    this.root.add(this.fumes);

    this.droplets = new T.InstancedMesh(
      new T.SphereGeometry(1, 8, 6),
      new T.MeshStandardMaterial({color: 0xffffff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.74, depthWrite: false}),
      80
    );
    this.droplets.frustumCulled = false;
    this.droplets.renderOrder = 3;
    this.root.add(this.droplets);
    this.dropItems = [];
    this.dropCredit = 0;

    this.dummy = new T.Object3D();
    this.tmpColor = new T.Color();
    this.ray = new T.Raycaster();
    this.pointer = new T.Vector2();

    // Camera orbit, pan & preset controls (unrestricted 360° yaw + horizontal-to-90° top-down pitch!)
    this.yaw = 0.05;
    this.pitch = 0.27;
    this.zoom = 1.0;
    this.targetX = 0;
    this.targetY = 0.068;
    this.targetZ = 0;
    this.panTargetX = 0;
    this.panTargetZ = 0;
    this.focusMode = 'overview'; // 'overview' | 'selected'
    this.camPreset = '3d';       // '3d' | 'top' | 'side' | 'close'
    this.interactMode = 'auto';  // 'auto' | 'orbit' | 'pan'
    this.solidForms = null;
    this.drag = null;
    this.bench = null;
    this.active = false;
    this.onSelect = null;
    this.onMutate = null;
  }

  setVisible(visible) {
    this.active = visible;
    this.root.visible = visible;
    if (this.labelsEl) this.labelsEl.hidden = !visible;
    if (!visible) this.drag = null;
  }

  async attach(bench, callbacks = {}) {
    this.bench = bench;
    this.onSelect = callbacks.onSelect || null;
    this.onMutate = callbacks.onMutate || null;
    try { this.solidForms = await loadSolidForms(); } catch (e) { console.warn('Không tải được solid-forms.glb:', e); }
    await this.syncSceneObjects();
    this.step(0);
  }

  resetCamera() {
    this.yaw = 0.05;
    this.pitch = 0.27;
    this.zoom = 1.0;
    this.panTargetX = 0;
    this.panTargetZ = 0;
    this.focusMode = 'overview';
    this.camPreset = '3d';
  }

  setCameraPreset(preset) {
    this.camPreset = preset;
    if (preset === 'reset' || preset === '3d') {
      this.yaw = 0.05;
      this.pitch = 0.27;
      this.zoom = 1.0;
      this.panTargetX = 0;
      this.panTargetZ = 0;
      this.focusMode = 'overview';
      this.camPreset = '3d';
    } else if (preset === 'top') {
      // True 90° top-down layout view (1.553 rad ≈ 89° prevents lookAt gimbal flip while looking straight down)
      this.yaw = 0;
      this.pitch = Math.PI * 0.5 - 0.018;
      this.zoom = 0.86;
      this.focusMode = 'overview';
    } else if (preset === 'side') {
      // Eye-level horizontal view across graduations and liquid menisci
      this.pitch = 0.025;
      this.zoom = 1.06;
      this.focusMode = 'overview';
    } else if (preset === 'close') {
      this.focusMode = 'selected';
      const vSel = this.bench?.selected;
      if (vSel) { this.panTargetX = vSel.x; this.panTargetZ = vSel.z; }
      this.pitch = clamp(this.pitch, 0.08, 0.42);
      this.zoom = 1.68;
    }
  }

  setInteractMode(mode) {
    if (mode === 'auto' || mode === 'orbit' || mode === 'pan') {
      this.interactMode = mode;
    }
  }

  panBy(dxScreen, dzScreen) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const scale = 1 / Math.max(0.42, this.zoom);
    const wx = (dxScreen * c + dzScreen * s) * scale;
    const wz = (-dxScreen * s + dzScreen * c) * scale;
    this.focusMode = 'overview';
    this.panTargetX = clamp(this.panTargetX + wx, -0.88, 0.88);
    this.panTargetZ = clamp(this.panTargetZ + wz, -0.34, 0.28);
  }

  zoomBy(factor) {
    this.zoom = clamp(this.zoom * factor, 0.34, 3.6);
  }

  // Diagnostic helper used by automated QA to prove 0% geometry protrusion outside any vessel's inner wall
  getEffectMetrics(vesselId) {
    const node = this.vesselNodes.get(vesselId);
    if (!node) return null;
    const checkGeo = (mesh) => {
      if (!mesh || !mesh.visible || !mesh.geometry) return {visible: false, vertices: 0, maxExcessMm: 0};
      const pos = mesh.geometry.attributes.position;
      let maxExcess = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const r = Math.hypot(vx, vz);
        const wallR = radiusAt(node.profile, vy);
        maxExcess = Math.max(maxExcess, (r - wallR) * 1000);
      }
      return {visible: true, vertices: pos.count, maxExcessMm: Number(maxExcess.toFixed(4))};
    };
    const solids = [];
    for (const [sid, rec] of node.solidMeshes.entries()) {
      solids.push({
        id: sid, form: rec.form, glbName: rec.glbName,
        visible: rec.mesh.visible, y: Number(rec.mesh.position.y.toFixed(4)),
        scale: Number(rec.mesh.scale.x.toFixed(4)), coatProgress: rec.lastCoat || 0,
      });
    }
    return {
      kind: node.kind,
      mirror: checkGeo(node.mirror),
      deposit: checkGeo(node.deposit),
      gasMesh: checkGeo(node.gasMesh),
      polymerStrand: {visible: Boolean(node.polyRig?.visible)},
      solids,
    };
  }

  async ensureInstrument(key) {
    if (this.auxModels[key] || this.loadingIds.has('aux:' + key)) return;
    this.loadingIds.add('aux:' + key);
    try {
      const m = treatGlass(await loadGlass(key), this.base.film);
      m.visible = false;
      this.instrGroup.add(m);
      this.auxModels[key] = m;
    } finally {
      this.loadingIds.delete('aux:' + key);
    }
  }

  async mountVesselNode(vessel) {
    const loadKey = 'v:' + vessel.id;
    if (this.vesselNodes.has(vessel.id) || this.loadingIds.has(loadKey)) return;
    this.loadingIds.add(loadKey);
    try {
      const [model, stopperG, standG] = await Promise.all([
        loadGlass(vessel.kind),
        loadGlass('stopper'),
        vessel.spec.isBurette ? loadGlass('stand') : Promise.resolve(null),
      ]);
      if (!this.bench || !this.bench.getVessel(vessel.id)) return;
      treatGlass(model, this.base.film);
      treatGlass(stopperG, this.base.film);
      if (standG) treatGlass(standG, this.base.film);

      const profile = model.userData.spec.inner_profile;
      const liquid = new Liquid(model, profile);
      const baseR = profile[0][1];
      const topY = profile.at(-1)[0];
      const topR = profile.at(-1)[1];

      const shadow = contact(Math.max(0.018, baseR));
      const ring = makeSelectionRing(Math.max(0.022, baseR));

      // Per-vessel geometry-conforming precipitate layer (exact inner_profile LatheGeometry!)
      const initDepTop = profile[0][0] + 0.004;
      const depGeo = buildProfileLathe(profile, profile[0][0] + 0.0003, initDepTop, 0.974, true, true, 40);
      const depMat = new T.MeshStandardMaterial({color: 0xf1f5f9, roughness: 0.68, metalness: 0.05, transparent: true, opacity: 0.92, depthWrite: false});
      const deposit = new T.Mesh(depGeo, depMat);
      deposit.renderOrder = 2;
      deposit.visible = false;
      model.add(deposit);

      // Per-vessel geometry-conforming metallic silver mirror coating (Tollens' reaction!)
      // Strictly hugs inner_profile of tube-20, beaker-250, conical erlenmeyer-250, spherical flask-100, etc.!
      const initMirTop = Math.min(topY - 0.004, profile[0][0] + (topY - profile[0][0]) * 0.45);
      const mirGeo = buildProfileLathe(profile, profile[0][0] + 0.0004, initMirTop, 0.986, true, false, 44);
      const mirMat = new T.MeshPhysicalMaterial({
        color: 0xeef5fc, metalness: 0.99, roughness: 0.06, clearcoat: 0.65, clearcoatRoughness: 0.06,
        envMapIntensity: 1.48, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false,
      });
      const mirror = new T.Mesh(mirGeo, mirMat);
      mirror.renderOrder = 3;
      mirror.visible = false;
      model.add(mirror);

      // Per-vessel geometry-conforming translucent inner gas volume (NO2, Cl2, etc.)
      const gasGeo = buildProfileLathe(profile, profile[0][0] + 0.0015, topY - 0.0025, 0.96, true, true, 32);
      const gasMat = new T.MeshBasicMaterial({color: 0xb94e16, transparent: true, opacity: 0, depthWrite: false});
      const gasMesh = new T.Mesh(gasGeo, gasMat);
      gasMesh.renderOrder = 2;
      gasMesh.visible = false;
      model.add(gasMesh);

      // Container for sculpted Blender 3D solid & polymer specimens (9 morphologies in solid-forms.glb)
      const solidGroup = new T.Group();
      model.add(solidGroup);

      // Per-vessel interfacial polymer film + drawn silky fiber strand (Nylon-6,6 / Cuprammonium Rayon!)
      const polyRig = new T.Group();
      const polyFilmGeo = new T.CylinderGeometry(1, 1, 0.0022, 32);
      const polyFilmMat = new T.MeshStandardMaterial({color: 0xf4f8fc, roughness: 0.34, metalness: 0.04, transparent: true, opacity: 0.82});
      const polyFilm = new T.Mesh(polyFilmGeo, polyFilmMat);
      polyFilm.renderOrder = 3;
      const polyStrandCurve = new T.CatmullRomCurve3([vec(0, 0, 0), vec(0.002, 0.03, 0.001), vec(-0.0015, 0.06, -0.001), vec(0.001, 0.09, 0)]);
      const polyStrandGeo = new T.TubeGeometry(polyStrandCurve, 18, 0.0014, 8, false);
      const polyStrandMat = new T.MeshStandardMaterial({color: 0xffffff, roughness: 0.28, metalness: 0.08, transparent: true, opacity: 0.94});
      const polyStrand = new T.Mesh(polyStrandGeo, polyStrandMat);
      polyStrand.renderOrder = 4;
      polyRig.add(polyFilm, polyStrand);
      polyRig.visible = false;
      model.add(polyRig);

      // Rubber stopper fitted cleanly to vessel mouth
      const scaleStop = clamp(topR / 0.0098, 0.72, 2.2);
      stopperG.scale.set(scaleStop, clamp(scaleStop * 0.85, 0.8, 1.35), scaleStop);
      stopperG.position.set(0, topY - 0.008, 0);
      stopperG.visible = false;
      model.add(stopperG);

      const wrapper = new T.Group();
      wrapper.add(model, shadow, ring);
      if (standG) wrapper.add(standG);
      this.root.add(wrapper);

      const spout = model.getObjectByName('Spout')?.position.clone() || vec(topR, topY, 0);
      const mouth = model.getObjectByName('Mouth')?.position.clone() || vec(0, topY, 0);

      // Create floating DOM badge for this vessel
      let labelDom = null;
      if (this.labelsEl) {
        labelDom = document.createElement('button');
        labelDom.type = 'button';
        labelDom.className = 'vlabel sandbox-vlabel';
        labelDom.dataset.vid = vessel.id;
        labelDom.innerHTML = '<b></b><strong></strong><span></span>';
        labelDom.onclick = () => {
          if (!this.bench) return;
          this.bench.selectedId = vessel.id;
          if (this.onSelect) this.onSelect(vessel.id);
        };
        this.labelsEl.append(labelDom);
      }

      this.vesselNodes.set(vessel.id, {
        kind: vessel.kind,
        wrapper, model, liquid, shadow, ring, deposit, mirror, gasMesh, stopper: stopperG, stand: standG,
        solidGroup, solidMeshes: new Map(),
        polyRig, polyFilm, polyStrand,
        depositTopY: initDepTop, mirrorTopY: initMirTop,
        funnelModel: null, residueMesh: null,
        profile, spout, mouth, lift: 0, labelDom,
        valve: model.getObjectByName('Stopcock') || null,
      });
    } finally {
      this.loadingIds.delete(loadKey);
    }
  }

  async mountLampNode(lamp) {
    const loadKey = 'l:' + lamp.id;
    if (this.lampNodes.has(lamp.id) || this.loadingIds.has(loadKey)) return;
    this.loadingIds.add(loadKey);
    try {
      const model = treatGlass(await loadGlass('lamp'), this.base.film);
      if (!this.bench || !this.bench.lamps.some(l => l.id === lamp.id)) return;
      const flame = makeFlameRig();
      const wickTip = model.getObjectByName('WickTip')?.position.clone() || vec(0, 0.065, 0);
      flame.position.copy(wickTip);
      model.add(flame);

      // Subtle heat-stand tripod ring above lamp so vessels heating above it look physically supported
      const tripod = new T.Group();
      const ringM = new T.MeshStandardMaterial({color: 0x455a64, metalness: 0.8, roughness: 0.32});
      const ringMesh = new T.Mesh(new T.TorusGeometry(0.036, 0.0022, 10, 32), ringM);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = 0.098;
      tripod.add(ringMesh);
      for (let i = 0; i < 3; i++) {
        const a = i * TAU / 3 + 0.4;
        const leg = new T.Mesh(new T.CylinderGeometry(0.0018, 0.002, 0.102, 8), ringM);
        leg.position.set(Math.cos(a) * 0.038, 0.050, Math.sin(a) * 0.038);
        leg.rotation.z = Math.cos(a) * 0.08;
        leg.rotation.x = -Math.sin(a) * 0.08;
        tripod.add(leg);
      }
      tripod.visible = false;
      model.add(tripod);

      const shadow = contact(0.032);
      const wrapper = new T.Group();
      wrapper.add(model, shadow);
      this.root.add(wrapper);
      this.lampNodes.set(lamp.id, {wrapper, model, flame, tripod, shadow});
    } finally {
      this.loadingIds.delete(loadKey);
    }
  }

  async ensureFunnelOnNode(vessel) {
    const node = this.vesselNodes.get(vessel.id);
    const loadKey = 'fn:' + vessel.id;
    if (!node || node.funnelModel || this.loadingIds.has(loadKey)) return;
    this.loadingIds.add(loadKey);
    try {
      const fn = treatGlass(await loadGlass('funnel-75'), this.base.film);
      if (!this.vesselNodes.has(vessel.id)) return;
      const seatY = fn.getObjectByName('Seat')?.position.y || 0.055;
      fn.position.set(0, node.mouth.y - seatY + 0.005, 0);
      // Filtered precipitate cake accumulating visibly inside white filter paper cone!
      const resGeo = new T.ConeGeometry(0.022, 0.018, 24);
      resGeo.rotateX(Math.PI);
      const resMat = new T.MeshStandardMaterial({color: 0xf1f5f9, roughness: 0.72, metalness: 0.02});
      const resMesh = new T.Mesh(resGeo, resMat);
      resMesh.position.set(0, 0.094, 0);
      resMesh.renderOrder = 3;
      resMesh.visible = false;
      fn.add(resMesh);
      node.model.add(fn);
      node.funnelModel = fn;
      node.residueMesh = resMesh;
    } finally {
      this.loadingIds.delete(loadKey);
    }
  }

  async syncSceneObjects() {
    if (!this.bench) return;
    if (!this.solidForms && !this.loadingIds.has('solid-forms')) {
      this.loadingIds.add('solid-forms');
      loadSolidForms().then(m => { this.solidForms = m; }).catch(() => {}).finally(() => this.loadingIds.delete('solid-forms'));
    }
    // Remove deleted vessels OR vessels whose GLB kind changed after template/reaction reload!
    const validV = new Map(this.bench.vessels.map(v => [v.id, v]));
    for (const [id, node] of this.vesselNodes.entries()) {
      const cur = validV.get(id);
      if (!cur || node.kind !== cur.kind) {
        node.liquid.dispose();
        node.shadow.geometry.dispose(); node.shadow.material.dispose();
        node.ring.geometry.dispose(); node.ring.material.dispose();
        node.deposit.geometry.dispose(); node.deposit.material.dispose();
        node.mirror.geometry.dispose(); node.mirror.material.dispose();
        node.gasMesh?.geometry.dispose(); node.gasMesh?.material.dispose();
        node.residueMesh?.geometry.dispose(); node.residueMesh?.material.dispose();
        node.polyFilm?.geometry.dispose(); node.polyFilm?.material.dispose();
        node.polyStrand?.geometry.dispose(); node.polyStrand?.material.dispose();
        for (const rec of node.solidMeshes.values()) {
          rec.mesh.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); } });
        }
        node.solidMeshes.clear();
        node.wrapper.removeFromParent();
        node.labelDom?.remove();
        this.vesselNodes.delete(id);
      }
    }
    const jobs = [];
    for (const v of this.bench.vessels) jobs.push(this.mountVesselNode(v));
    await Promise.all(jobs);
    const extraJobs = [];
    for (const v of this.bench.vessels) {
      if (v.funnel) extraJobs.push(this.ensureFunnelOnNode(v));
    }

    // Sync lamps
    const validL = new Set(this.bench.lamps.map(l => l.id));
    for (const [id, node] of this.lampNodes.entries()) {
      if (!validL.has(id)) {
        node.shadow.geometry.dispose(); node.shadow.material.dispose();
        node.wrapper.removeFromParent();
        this.lampNodes.delete(id);
      }
    }
    for (const l of this.bench.lamps) extraJobs.push(this.mountLampNode(l));

    // Ensure needed auxiliary 3D instruments
    if (this.bench.sensors.thermometerId) extraJobs.push(this.ensureInstrument('thermometer'));
    if (this.bench.sensors.phMeterId) extraJobs.push(this.ensureInstrument('ph-meter'));
    if (this.bench.sensors.balanceId) extraJobs.push(this.ensureInstrument('balance'));
    if (this.bench.electro.enabled) extraJobs.push(this.ensureInstrument('daniell'));
    await Promise.all(extraJobs);
  }

  getProfile(vesselId) {
    return this.vesselNodes.get(vesselId)?.profile || null;
  }

  rayAt(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height);
    this.ray.setFromCamera(this.pointer, this.cam);
    return this.ray;
  }

  project(point) {
    const p = point.clone().project(this.cam);
    return {x: this.base.w * (p.x + 1) * 0.5, y: this.base.h * (1 - p.y) * 0.5};
  }

  pick(clientX, clientY, shiftKey = false, button = 0) {
    if (!this.bench || !this.active) return false;
    const ray = this.rayAt(clientX, clientY);
    const rect = this.canvas.getBoundingClientRect();

    // Right-click or Middle-click drag ALWAYS pans the bench cleanly with zero conflict!
    if (button === 1 || button === 2 || this.interactMode === 'pan') {
      this.drag = {type: 'pan', startX: clientX, startY: clientY, lastX: clientX, lastY: clientY, moved: false};
      return true;
    }
    // Explicit Orbit mode: drag anywhere on canvas orbits 360° safely (tap still selects vessels on release!)
    if (this.interactMode === 'orbit') {
      this.drag = {type: 'orbit', startX: clientX, startY: clientY, yaw0: this.yaw, pitch0: this.pitch, moved: false, allowTapSelect: true};
      return true;
    }

    // 1. Check Daniell salt bridge / electrode click when electrochemistry rig is active
    if (this.bench.electro.enabled && this.auxModels.daniell?.visible) {
      const kit = this.auxModels.daniell;
      const bridge = kit.getObjectByName('SaltBridge');
      const plate = kit.getObjectByName('PlateZn');
      const targets = [bridge, plate].filter(Boolean);
      const hit = ray.intersectObjects(targets, true)[0]?.object;
      if (hit) {
        if (hit === bridge || hit.parent === bridge) {
          this.bench.electro.bridge = !this.bench.electro.bridge;
          this.onMutate?.();
          return true;
        }
        if (hit === plate || hit.parent === plate) {
          this.bench.electro.electrodes = !this.bench.electro.electrodes;
          this.onMutate?.();
          return true;
        }
      }
    }

    // 2. Check alcohol lamp click (toggle flame or drag lamp)
    for (const lamp of this.bench.lamps) {
      const node = this.lampNodes.get(lamp.id);
      if (!node) continue;
      if (ray.intersectObject(node.model, true).length > 0) {
        const plane = new T.Plane(vec(0, 1, 0), 0);
        const pt = ray.ray.intersectPlane(plane, vec());
        this.drag = {type: 'lamp', id: lamp.id, plane, startX: clientX, startY: clientY, ox: lamp.x, oz: lamp.z, px: pt?.x || 0, pz: pt?.z || 0, moved: false};
        return true;
      }
    }

    // 3. Check vessels (raycast + generous screen-space touch fallback!)
    let pickedId = null;
    const vesselList = [];
    for (const v of this.bench.vessels) {
      const n = this.vesselNodes.get(v.id);
      if (n) vesselList.push([v, n]);
    }
    for (const [v, n] of vesselList) {
      // Check burette stopcock click first!
      if (n.valve && ray.intersectObject(n.valve, true).length > 0) {
        this.bench.selectedId = v.id;
        if (this.bench.pourMode === 'valve' && this.bench.pourSourceId === v.id) this.bench.stopPour();
        else {
          const under = this.bench.vessels.find(t => t.id !== v.id && Math.hypot(t.x - v.x, t.z - v.z) < 0.08);
          if (under) this.bench.startPour(v.id, under.id, 'valve', 75);
        }
        this.onSelect?.(v.id);
        this.onMutate?.();
        return true;
      }
      const hits = ray.intersectObject(n.model, true).filter(h => h.object.name !== 'LiquidCavity' && h.object.visible);
      if (hits.length > 0) { pickedId = v.id; break; }
    }
    if (!pickedId) {
      let bestD = 38;
      for (const [v, n] of vesselList) {
        const pt = this.project(n.model.position.clone().add(vec(0, n.mouth.y * 0.45, 0)));
        const d = Math.hypot(pt.x - (clientX - rect.left), pt.y - (clientY - rect.top));
        if (d < bestD) { bestD = d; pickedId = v.id; }
      }
    }

    if (pickedId) {
      const v = this.bench.getVessel(pickedId);
      this.bench.selectedId = pickedId;
      this.onSelect?.(pickedId);
      const plane = new T.Plane(vec(0, 1, 0), 0);
      const pt = ray.ray.intersectPlane(plane, vec());
      this.drag = {
        type: shiftKey ? 'rotate' : 'vessel', id: pickedId, plane, startX: clientX, startY: clientY,
        ox: v.x, oz: v.z, yaw0: v.yaw, px: pt?.x || v.x, pz: pt?.z || v.z, moved: false,
        lockedTarget: null, homeBeforeLock: null, disengaged: false,
      };
      if (this.bench.pourSourceId === pickedId && ['TARGET_LOCKED', 'ALIGNING', 'TILTING', 'POURING'].includes(this.bench.pourState)) {
        this.bench.stopPour(false);
      }
      return true;
    }

    // 4. Drag on empty bench -> pan in 90° Top-Down layout mode, or unrestricted 360° camera orbit in 3D/side modes!
    if (this.pitch > 1.25) {
      this.drag = {type: 'pan', startX: clientX, startY: clientY, lastX: clientX, lastY: clientY, moved: false};
    } else {
      this.drag = {type: 'orbit', startX: clientX, startY: clientY, yaw0: this.yaw, pitch0: this.pitch, moved: false};
    }
    return true;
  }

  move(clientX, clientY) {
    const d = this.drag;
    if (!d || !this.bench) return;
    const distPx = Math.hypot(clientX - d.startX, clientY - d.startY);
    if (!d.moved && distPx < 4) return;
    d.moved = true;

    if (d.type === 'orbit') {
      // Unrestricted 360° horizontal orbit + smooth eye-level (0.015 rad) to 90° Top-Down (1.555 rad) pitch!
      this.yaw = d.yaw0 - (clientX - d.startX) * 0.0062;
      this.pitch = clamp(d.pitch0 + (clientY - d.startY) * 0.0048, 0.015, Math.PI * 0.5 - 0.015);
      this.camPreset = this.pitch > 1.35 ? 'top' : this.pitch < 0.07 ? 'side' : '3d';
      return;
    }

    if (d.type === 'pan') {
      const dx = (clientX - d.lastX) * -0.00085;
      const dz = (clientY - d.lastY) * -0.00085;
      d.lastX = clientX;
      d.lastY = clientY;
      this.panBy(dx, dz);
      return;
    }

    const pt = this.rayAt(clientX, clientY).ray.intersectPlane(d.plane, vec());
    if (!pt) return;
    const nx = clamp(d.ox + (pt.x - d.px), -0.90, 0.90);
    const nz = clamp(d.oz + (pt.z - d.pz), -0.36, 0.30);

    if (d.type === 'lamp') {
      const lamp = this.bench.lamps.find(l => l.id === d.id);
      if (lamp) { lamp.x = nx; lamp.z = nz; }
      return;
    }

    if (d.type === 'rotate') {
      const v = this.bench.getVessel(d.id);
      if (v) v.yaw = d.yaw0 + (clientX - d.startX) * 0.012;
      return;
    }

    if (d.type === 'vessel') {
      const v = this.bench.getVessel(d.id);
      if (!v) return;
      // Burette + stand can be freely positioned anywhere on bench (including right over a receiver flask!)
      if (v.spec.isBurette) {
        v.x = nx; v.z = nz;
        return;
      }
      // Pipette hovers and moves freely (use Aspirate/Dispense controls for precise vertical transfer)
      if (v.spec.isPipette) {
        v.x = nx; v.z = nz;
        v.wave = Math.max(v.wave, 0.35);
        return;
      }

      // Hysteresis thresholds (EXIT ≈ 2× ENTER) prevent boundary jitter & lift/drop bounce!
      const enterR = this.pitch > 1.15 ? 0.046 : 0.068;
      const exitR = this.pitch > 1.15 ? 0.098 : 0.132;

      if (d.lockedTarget) {
        const locked = this.bench.getVessel(d.lockedTarget);
        const distLocked = locked ? Math.hypot(nx - locked.x, nz - locked.z) : Infinity;
        const autoEnded = ['IDLE', 'FINISHING', 'RETURNING'].includes(this.bench.pourState);
        if (!locked || distLocked > exitR || autoEnded) {
          if (['TARGET_LOCKED', 'ALIGNING', 'TILTING', 'POURING'].includes(this.bench.pourState)) {
            this.bench.stopPour(false);
          }
          d.lockedTarget = null;
          d.disengaged = true;
          this.onMutate?.();
        } else {
          // Stay HARD-LOCKED! Never re-trigger startPour() or drift vessel home while pouring!
          return;
        }
      }

      // Avoid re-locking right after a deliberate withdraw until pointer leaves the exit zone
      if (d.disengaged) {
        const stillNearAny = this.bench.vessels.some(t => t.id !== v.id && !t.spec.isBurette && !t.spec.isPipette && Math.hypot(nx - t.x, nz - t.z) < enterR * 1.15);
        if (!stillNearAny) d.disengaged = false;
      }

      const nearTarget = (!d.disengaged && this.bench.time >= this.bench.pourCooldownUntil && this.bench.pourState !== 'FINISHING' && this.bench.pourState !== 'RETURNING')
        ? this.bench.vessels.find(t => t.id !== v.id && !t.spec.isBurette && !t.spec.isPipette && Math.hypot(nx - t.x, nz - t.z) < enterR)
        : null;

      if (nearTarget && !v.empty && !(v.ml > 0 && nearTarget.full) && this.bench.pourState !== 'POURING' && this.bench.pourState !== 'ALIGNING' && this.bench.pourState !== 'TILTING') {
        // Place vessel's bench rest position neatly beside target (~0.095 m) and lock pour!
        const side = nx <= nearTarget.x ? -1 : 1;
        v.x = clamp(nearTarget.x + side * 0.095, -0.88, 0.88);
        v.z = nearTarget.z;
        d.lockedTarget = nearTarget.id;
        this.bench.pourState = 'TARGET_DETECTED';
        const started = this.bench.startPour(v.id, nearTarget.id, 'pour', 94, 'drag');
        if (!started) d.lockedTarget = null;
        this.onMutate?.();
      } else {
        if (this.bench.pourSourceId === v.id && this.bench.pourState !== 'IDLE') {
          // Wait smoothly for FINISHING/RETURNING before sliding home spot
          return;
        }
        v.x = nx; v.z = nz;
        v.wave = Math.max(v.wave, 0.42);
        if (this.bench.pourState === 'IDLE') this.bench.pourState = 'MOVING';
        // Check proximity to lit alcohol lamp for flame test!
        const litLamp = this.bench.lamps.find(l => l.lit && Math.hypot(nx - l.x, nz - l.z) < 0.044);
        if (litLamp && !v.flame) {
          this.bench.triggerFlameTest(v.id, litLamp.id);
          this.onMutate?.();
        }
      }
    }
  }

  release() {
    const d = this.drag;
    if (!d || !this.bench) return;
    if (d.type === 'orbit' && d.allowTapSelect && !d.moved) {
      // Allow tapping a vessel to select it even when in Orbit lock mode
      const savedMode = this.interactMode;
      this.interactMode = 'auto';
      this.pick(d.startX, d.startY, false, 0);
      this.interactMode = savedMode;
      this.drag = null;
      return;
    }
    if (d.type === 'lamp' && !d.moved) {
      const lamp = this.bench.lamps.find(l => l.id === d.id);
      if (lamp) {
        lamp.lit = !lamp.lit;
        this.bench.log(lamp.lit ? 'Đã châm lửa Đèn cồn.' : 'Đã tắt Đèn cồn.');
        this.onMutate?.();
      }
    }
    if (d.type === 'vessel') {
      if (this.bench.pourState === 'MOVING') this.bench.pourState = 'IDLE';
      if (d.lockedTarget && ['TARGET_LOCKED', 'TARGET_DETECTED', 'ALIGNING', 'TILTING', 'POURING'].includes(this.bench.pourState)) {
        this.bench.stopPour(false);
        this.onMutate?.();
      }
    }
    this.drag = null;
  }

  wheelZoom(deltaY) {
    this.zoom = clamp(this.zoom * (deltaY > 0 ? 0.90 : 1.11), 0.34, 3.6);
  }

  syncTubes(time) {
    const valid = new Set(this.bench.tubes.map(t => t.id));
    for (const [id, rec] of this.tubeMeshes.entries()) {
      if (!valid.has(id)) {
        rec.mesh.geometry.dispose(); rec.mesh.material.dispose();
        rec.mesh.removeFromParent();
        this.tubeMeshes.delete(id);
      }
    }
    for (const tube of this.bench.tubes) {
      const a = this.bench.getVessel(tube.fromId), b = this.bench.getVessel(tube.toId);
      const na = this.vesselNodes.get(tube.fromId), nb = this.vesselNodes.get(tube.toId);
      if (!a || !b || !na || !nb) continue;
      const p0 = na.model.position.clone().add(vec(0, na.mouth.y + 0.008, 0));
      const p3 = nb.model.position.clone().add(vec(0, nb.mouth.y * 0.55, 0));
      const peakY = Math.max(p0.y, p3.y) + 0.068;
      const p1 = vec(p0.x, peakY, p0.z);
      const p2 = vec(p3.x, peakY, p3.z);
      const key = `${p0.x.toFixed(3)},${p0.y.toFixed(3)},${p3.x.toFixed(3)},${p3.y.toFixed(3)}`;
      let rec = this.tubeMeshes.get(tube.id);
      if (!rec || rec.key !== key) {
        if (rec) { rec.mesh.geometry.dispose(); rec.mesh.removeFromParent(); }
        const curve = new T.CatmullRomCurve3([p0, p1, p2, p3]);
        const geo = new T.TubeGeometry(curve, 28, 0.0032, 10, false);
        const mat = new T.MeshPhysicalMaterial({color: 0xd9f4ff, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.56, depthWrite: false});
        const mesh = new T.Mesh(geo, mat);
        mesh.renderOrder = 4;
        this.root.add(mesh);
        rec = {mesh, curve, key};
        this.tubeMeshes.set(tube.id, rec);
      }
      rec.mesh.material.color.set(tube.activeGas ? '#8cf3e6' : '#d9f4ff');
      rec.mesh.material.opacity = tube.activeGas ? 0.82 : 0.48;
    }
  }

  updateCamera(dt) {
    const vSel = this.bench?.selected;
    // CRITICAL: Never lift/zoom camera while user is dragging a vessel — eliminates raycast feedback bounce!
    const activePourLift = (this.bench?.pourMode !== 'rest' && this.drag?.type !== 'vessel') ? 1 : 0;
    this.camLift = eased(this.camLift || 0, activePourLift, dt, 6);
    const txTarget = this.focusMode === 'selected' && vSel ? vSel.x : this.panTargetX;
    const tzTarget = this.focusMode === 'selected' && vSel ? vSel.z : this.panTargetZ;
    const tyTarget = (this.focusMode === 'selected' && vSel ? 0.062 : (this.pitch > 1.25 ? 0.03 : 0.072)) + this.camLift * 0.044;
    this.targetX = eased(this.targetX, txTarget, dt, 8);
    this.targetY = eased(this.targetY, tyTarget, dt, 8);
    this.targetZ = eased(this.targetZ, tzTarget, dt, 8);

    // Dynamically frame wide multi-vessel layouts across the expanded 1.88 m x 0.74 m bench!
    let spanX = 0.25, spanZ = 0.16;
    if (this.bench && this.bench.vessels.length > 0) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const v of this.bench.vessels) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.z < minZ) minZ = v.z;
        if (v.z > maxZ) maxZ = v.z;
      }
      spanX = Math.max(0.25, (maxX - minX) + 0.19);
      spanZ = Math.max(0.16, (maxZ - minZ) + 0.17);
    }
    const aspect = this.cam.aspect || 1.6;
    const topFactor = smoothstep(0.95, 1.45, this.pitch);
    const neededV = Math.max(
      (this.bench && this.bench.vessels.length > 2 ? 0.30 : 0.25) + this.camLift * 0.11,
      spanZ * (0.68 + 0.62 * topFactor),
      (spanX * (1.06 + 0.14 * topFactor)) / Math.max(0.55, aspect),
      0.31 / Math.max(0.55, aspect)
    );
    const baseHeight = neededV / (this.focusMode === 'selected' ? this.zoom * 1.48 : this.zoom);
    const dist = clamp(baseHeight / (2 * Math.tan(this.cam.fov * Math.PI / 360)), 0.16, 3.2);
    const cx = this.targetX + dist * Math.sin(this.yaw) * Math.cos(this.pitch);
    const cy = this.targetY + dist * Math.sin(this.pitch);
    const cz = this.targetZ + dist * Math.cos(this.yaw) * Math.cos(this.pitch);
    this.cam.position.set(cx, cy, cz);
    this.cam.lookAt(this.targetX, this.targetY, this.targetZ);
    this.cam.updateMatrixWorld();
  }

  syncVesselSolids(node, v, opt, fluidH, t) {
    const items = (opt.solidItems || []).filter(s => !s.isPrecip && !s.wallPlated && s.moles > 1e-7);
    const validIds = new Set(items.map(s => s.id));
    for (const [sid, rec] of node.solidMeshes.entries()) {
      if (!validIds.has(sid)) {
        rec.mesh.removeFromParent();
        rec.materials.forEach(m => m.dispose());
        node.solidMeshes.delete(sid);
      }
    }
    const anchors = [];
    if (!this.solidForms || items.length === 0) return anchors;

    const pMin = node.profile[0][0];
    const pMax = node.profile.at(-1)[0];
    const innerH = Math.max(0.02, pMax - pMin);
    const rBot = radiusAt(node.profile, pMin + 0.004);
    const rMid = radiusAt(node.profile, pMin + Math.min(0.018, innerH * 0.35));
    const innerR = Math.max(0.005, Math.min(rBot, rMid));
    const hasLiquid = v.ml > 0.5;

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const glbName = FORM_TO_GLB[item.form] || 'PowderMound';
      const proto = this.solidForms[glbName] || this.solidForms.PowderMound;
      if (!proto) continue;

      let rec = node.solidMeshes.get(item.id);
      if (!rec || rec.glbName !== glbName) {
        if (rec) {
          rec.mesh.removeFromParent();
          rec.materials.forEach(m => m.dispose());
        }
        const mesh = proto.template.clone(true);
        const materials = [];
        mesh.traverse(o => {
          if (o.isMesh && o.material) {
            const m = o.material.clone();
            o.material = m;
            o.renderOrder = 2;
            materials.push(m);
          }
        });
        node.solidGroup.add(mesh);
        rec = {mesh, materials, form: item.form, glbName, lastKey: '', lastCoat: 0};
        node.solidMeshes.set(item.id, rec);
      }

      // Physically proportional dissolution/reaction shrink: r ~ (moles / initialMoles)^(1/3)
      const massFrac = clamp(item.moles / Math.max(1e-7, item.initialMoles), 0.05, 1.0);
      const sizeFrac = 0.36 + 0.64 * Math.cbrt(massFrac);

      // Fit cleanly inside THIS specific vessel shape without ever clipping glass walls
      let tiltZ = 0;
      let fitScale = 1;
      const pR = Math.max(0.003, proto.radius);
      const pH = Math.max(0.005, proto.height);
      if (item.form === 'nail') {
        if (innerR < 0.015) {
          // Narrow test tube: iron nail leans realistically against inner glass wall
          tiltZ = 0.21;
          fitScale = Math.min((innerH * 0.66) / pH, (innerR * 1.42) / Math.max(pR * 2, pH * Math.sin(tiltZ)));
        } else {
          // Beaker / Erlenmeyer / Flask: iron nail leans diagonally up through the solution so head, shaft & copper plating shine clearly
          tiltZ = 0.52;
          fitScale = Math.min((innerH * 0.78) / pH, (innerR * 1.65) / (pH * Math.sin(tiltZ)), 1.38);
        }
      } else if (item.form === 'wire') {
        tiltZ = 0.16;
        fitScale = Math.min((innerR * 0.74) / pR, (innerH * 0.66) / pH, 1.24);
      } else if (item.form === 'foil') {
        tiltZ = 0.24;
        fitScale = Math.min((innerR * 0.72) / pR, (innerH * 0.54) / pH, 1.08);
      } else if (item.form === 'powder') {
        fitScale = Math.min((innerR * 0.78) / pR, (innerH * 0.30) / pH, 1.15);
      } else {
        // lump, crystal, granule
        fitScale = Math.min((innerR * 0.62) / pR, (innerH * 0.42) / pH, 1.18);
      }

      const finalScale = Math.max(0.16, fitScale * sizeFrac);
      rec.mesh.scale.setScalar(finalScale);

      // Buoyancy (rho < 1.0 floats on water: Li 0.53, K 0.86, Na 0.97; rho >= 1.0 sinks to floor) + Gravity drop!
      const effH = pH * finalScale * (item.form === 'nail' ? Math.max(0.36, Math.cos(tiltZ)) : 1);
      const bottomY = pMin + 0.0006;
      const isFloating = hasLiquid && item.rho < 1.0;
      const restY = isFloating ? clamp(fluidH - effH * 0.42, bottomY, pMax - effH * 0.5) : bottomY;
      const startY = node.mouth.y + 0.024;
      const dp = clamp(item.dropProgress ?? 1, 0, 1);
      const fallCurve = dp < 1 ? (1 - (1 - dp) * (1 - dp)) : 1;
      let posY = startY + (restY - startY) * fallCurve;

      // Natural radial spread + floating alkali metal skittering + gentle stirring swirl
      const baseOffR = items.length > 1 ? innerR * 0.30 : 0;
      const baseAng = idx * TAU / Math.max(1, items.length) + 0.55;
      let posX = Math.cos(baseAng) * baseOffR;
      let posZ = Math.sin(baseAng) * baseOffR;
      let rotY = baseAng + (idx * 1.1);

      if (item.form === 'nail' && tiltZ > 0.4) {
        // Keep tilted nail centered inside vessel footprint
        posX += Math.sin(tiltZ) * pH * finalScale * 0.28;
      }
      if (isFloating && dp > 0.85) {
        const surfR = radiusAt(node.profile, fluidH) * (v.gasBurst ? 0.44 : 0.16);
        const freq = v.gasBurst ? 11.2 : 2.1;
        posX = Math.sin(t * freq + idx * 2.1) * surfR;
        posZ = Math.cos(t * (freq * 0.78) + idx * 3.4) * surfR;
        posY += Math.sin(t * (v.gasBurst ? 18 : 3.5)) * (v.gasBurst ? 0.0014 : 0.0005);
        rotY = t * (v.gasBurst ? 5.5 : 0.6);
      } else if (v.stir > 0.04 && hasLiquid && dp > 0.9) {
        const swirlR = innerR * 0.34 * v.stir;
        const swAng = t * (5.5 + v.stir * 6) + baseAng;
        posX = Math.cos(swAng) * swirlR;
        posZ = Math.sin(swAng) * swirlR;
        rotY = swAng;
      }

      rec.mesh.position.set(posX, posY, posZ);
      rec.mesh.rotation.set(0, rotY, tiltZ);
      rec.mesh.visible = true;

      // Material tint + live metallic displacement surface plating (e.g., red Cu on Fe nail, silver Ag on Cu wire!)
      const coatKey = `${item.color}|${item.coatColor || ''}|${(item.coatProgress || 0).toFixed(2)}`;
      if (rec.lastKey !== coatKey) {
        rec.lastKey = coatKey;
        rec.lastCoat = item.coatProgress || 0;
        const baseC = new T.Color(item.color || '#d8e0e8');
        if (item.coatColor && item.coatProgress > 0.01) {
          baseC.lerp(new T.Color(item.coatColor), clamp(item.coatProgress * 0.94, 0, 0.94));
        }
        const isMetallic = METALLIC_FORMS.has(item.form) || (item.coatProgress > 0.1);
        for (const m of rec.materials) {
          m.color.copy(baseC);
          if (isMetallic) {
            m.metalness = item.coatProgress > 0.08 ? 0.94 : 0.86;
            m.roughness = item.coatProgress > 0.08 ? 0.16 : 0.27;
            if (item.coatProgress > 0.12 && item.coatColor) {
              m.emissive?.set(item.coatColor).multiplyScalar(0.14 * item.coatProgress);
            } else {
              m.emissive?.setRGB(0, 0, 0);
            }
          } else if (item.form === 'crystal') {
            m.metalness = 0.04; m.roughness = 0.18;
          } else if (item.form === 'lump') {
            m.metalness = 0.04; m.roughness = 0.88;
          } else {
            m.metalness = 0.02; m.roughness = 0.84;
          }
        }
      }

      anchors.push({
        x: posX, y: posY + effH * 0.42, z: posZ,
        r: Math.max(0.004, pR * finalScale),
      });
    }
    return anchors;
  }

  step(dt) {
    if (!this.active || !this.bench) return;
    this.syncSceneObjects();
    const sDt = this.bench.paused ? 0 : Math.min(0.08, dt) * this.bench.speed;

    // Step Chemistry Engine using real hydrostatics discharge for tilted vessels!
    this.bench.step(dt, (srcVessel, angle, stepDt) => {
      const prof = this.getProfile(srcVessel.id);
      if (!prof) return Math.min(srcVessel.ml, 34 * stepDt);
      return discharge(prof, angle, srcVessel.ml, stepDt, 38);
    });

    const t = this.bench.time;
    const pourSrc = this.bench.getVessel(this.bench.pourSourceId);
    const pourDst = this.bench.getVessel(this.bench.pourTargetId);
    let streamShown = false;
    let dropShown = false;
    let rodShown = false;

    // Collect particle instances across ALL vessels
    let bubbleIdx = 0;
    let fumeIdx = 0;

    for (const v of this.bench.vessels) {
      const node = this.vesselNodes.get(v.id);
      if (!node) continue;
      const opt = computeOptics(v);
      const isSelected = v.id === this.bench.selectedId;
      const isPourSrc = pourSrc && pourSrc.id === v.id && this.bench.pourMode !== 'rest' && !v.spec.isBurette && !v.spec.isPipette;
      const onBalance = this.bench.sensors.balanceId === v.id;
      const underLamp = this.bench.lamps.find(l => Math.hypot(l.x - v.x, l.z - v.z) < 0.052);
      const baseY = v.spec.isBurette ? 0.127 : v.spec.isPipette ? 0.024 : onBalance ? 0.036 : underLamp ? 0.098 : 0;

      // Smooth pouring animation driven strictly by the Chemistry Engine's 8-state machine!
      const rawLift = isPourSrc ? clamp(this.bench.pourLift || 0, 0, 1) : 0;
      const smoothLift = rawLift * rawLift * (3 - 2 * rawLift);
      node.lift = isPourSrc ? smoothLift : eased(node.lift, 0, Math.max(0.016, dt), 10);
      const angle = isPourSrc ? this.bench.pourAngle : 0;
      const home = vec(v.x, baseY, v.z);

      if (v.spec.isPipette && this.bench.pipetteAnim?.pipetteId === v.id) {
        const pAnim = this.bench.pipetteAnim;
        const tNode = this.vesselNodes.get(pAnim.targetId);
        if (tNode) {
          const targetHover = tNode.model.position.clone().add(vec(0, tNode.mouth.y + (pAnim.action === 'aspirate' ? -0.015 : 0.018), 0));
          node.model.position.lerp(targetHover, 1 - Math.exp(-14 * Math.max(0.016, dt)));
          node.model.rotation.set(0, v.yaw, 0);
          if (pAnim.action === 'dispense') {
            dropShown = true;
            this.drop.visible = true;
            const prog = frac(t * 7.5);
            const endY = tNode.model.position.y + (tNode.liquid.height || tNode.profile[0][0]);
            this.drop.position.set(targetHover.x, targetHover.y - Math.max(0.003, (targetHover.y - endY) * prog * prog), targetHover.z);
            this.drop.material.color.set(pAnim.color || opt.color);
          }
        }
      } else if (node.lift > 0.002 && pourDst && this.vesselNodes.has(pourDst.id)) {
        const dstNode = this.vesselNodes.get(pourDst.id);
        const dir = pourDst.x >= v.x ? 1 : -1;
        const turn = node.spout.clone();
        turn.x *= dir;
        turn.applyAxisAngle(vec(0, 0, 1), -dir * angle);
        const funnelExtraY = pourDst.funnel ? 0.062 : 0;
        const dstMouth = dstNode.model.position.clone().add(dstNode.mouth);
        const aim = dstMouth.clone().add(vec(-dir * 0.003, 0.036 + funnelExtraY, 0)).sub(turn);
        const pos = home.clone().lerp(aim, node.lift);
        pos.y += Math.sin(Math.PI * node.lift) * 0.052;
        node.model.position.copy(pos);
        node.model.rotation.z = -dir * angle;
        node.model.rotation.y = eased(node.model.rotation.y, 0, Math.max(0.016, dt), 12);

        const spoutW = node.model.position.clone().add(turn);
        const liquidTopY = pourDst.funnel
          ? (dstNode.model.position.y + dstNode.mouth.y + 0.038)
          : (dstNode.model.position.y + (dstNode.liquid.height || dstNode.profile[0][0]));

        // Damped continuous parabolic stream while pouring!
        this.visFlow = eased(this.visFlow || 0, this.bench.pourFlow, Math.max(0.016, dt), 14);
        if (this.visFlow > 0.06 && node.lift > 0.85 && ['POURING', 'FINISHING'].includes(this.bench.pourState)) {
          const hit = intercept(spoutW, liquidTopY, dir * 0.032);
          const impact = vec(hit.x, hit.y, hit.z);
          this.stream.show(spoutW, impact, opt.color, this.visFlow, t);
          streamShown = true;
          this.stepDroplets(sDt, this.visFlow, impact, opt.color);
        } else if (this.bench.pourState === 'FINISHING' && !dropShown) {
          // Final trailing droplet(s) falling cleanly from spout lip into receiver surface!
          const prog = clamp(this.bench.pourLastDropProgress, 0, 1);
          if (prog > 0.02 && prog < 0.99) {
            dropShown = true;
            this.drop.visible = true;
            const dropX = spoutW.x + dir * 0.008 * prog;
            const dropY = spoutW.y - Math.max(0.002, (spoutW.y - liquidTopY) * prog * prog);
            this.drop.position.set(dropX, dropY, spoutW.z);
            this.drop.material.color.set(this.bench.pourLastDropColor || opt.color);
          }
        }
      } else {
        this.visFlow = eased(this.visFlow || 0, 0, Math.max(0.016, dt), 16);
        node.model.position.lerp(home, 1 - Math.exp(-16 * Math.max(0.016, dt)));
        node.model.rotation.z = eased(node.model.rotation.z, 0, Math.max(0.016, dt), 12);
        node.model.rotation.y = eased(node.model.rotation.y, v.yaw || 0, Math.max(0.016, dt), 12);
      }

      if (node.stand) {
        node.stand.position.set(v.x, 0, v.z);
      }
      if (node.valve) {
        const openF = (this.bench.pourSourceId === v.id && this.bench.pourMode === 'valve') ? this.bench.buretteValve : 0;
        node.valve.rotation.z = openF * Math.PI * 0.5;
        if (openF > 0 && pourDst && this.vesselNodes.has(pourDst.id)) {
          const dstN = this.vesselNodes.get(pourDst.id);
          const start = node.model.position.clone();
          const endY = dstN.model.position.y + (dstN.liquid.height || dstN.profile[0][0]);
          if (openF <= 0.25) {
            dropShown = true;
            this.drop.visible = true;
            const prog = this.bench.buretteSingleDrop ? this.bench.dropProgress : frac(t * (4 + openF * 12));
            this.drop.position.set(start.x, start.y - Math.max(0.002, (start.y - endY) * prog * prog), start.z);
            this.drop.material.color.set(opt.color);
          } else {
            this.stream.show(start, vec(start.x, endY, start.z), opt.color, Math.max(2, this.bench.pourFlow), t);
            streamShown = true;
          }
        }
      }

      // Shadow & Selection Ring
      node.shadow.position.set(node.model.position.x, baseY + 0.0001, node.model.position.z);
      node.shadow.material.opacity = 0.78 * Math.exp(-26 * Math.max(0, node.model.position.y - baseY));
      node.ring.visible = isSelected;
      node.ring.position.set(v.x, baseY + 0.0005, v.z);
      node.ring.material.opacity = 0.55 + 0.25 * Math.sin(t * 4);

      // Update Liquid shader strictly from Chemistry Engine optics & hydrostatics
      node.liquid.set(v.ml, Math.abs(node.model.rotation.z), opt.color, t, {
        density: opt.density,
        wave: v.wave,
        stir: v.stir,
        unmixed: v.unmixed,
        from: v.incomingColor || opt.color,
        cloud: opt.cloud * (opt.totalSolidMol > 0 ? 0.92 : 0.35),
        sediment: opt.sedimentColor,
      });

      // Update Stopper, Filtration Funnel + Residue, Colored Gas Fill & Silver Mirror
      node.stopper.visible = v.stopper;
      if (node.funnelModel) {
        node.funnelModel.visible = v.funnel;
        if (node.residueMesh) {
          const hasRes = v.funnel && opt.residueMol > 1e-7;
          node.residueMesh.visible = hasRes;
          if (hasRes) {
            const sc = clamp(0.42 + opt.residueMol * 18, 0.42, 1.35);
            node.residueMesh.scale.set(sc, sc, sc);
            node.residueMesh.material.color.set(opt.residueColor);
          }
        }
      }
      if (node.gasMesh) {
        const showGas = Boolean(opt.gasColor && opt.gasOpacity > 0.04);
        node.gasMesh.visible = showGas;
        if (showGas) {
          node.gasMesh.material.color.set(opt.gasColor);
          node.gasMesh.material.opacity = opt.gasOpacity;
        }
      }
      // Geometry-conforming metallic silver mirror (Tollens' reaction!) hugging THIS vessel's exact inner_profile!
      node.mirror.visible = opt.silverMirror > 0.02;
      if (node.mirror.visible) {
        const cap = Math.max(10, v.capacityMl || 100);
        const hMl = opt.silverHeightMl > 0.5 ? opt.silverHeightMl : Math.max(v.ml, cap * 0.42);
        const targetTopY = clamp(
          levelFor(node.profile, 0, clamp(hMl, cap * 0.12, cap * 0.90)),
          node.profile[0][0] + 0.012,
          node.profile.at(-1)[0] - 0.003
        );
        if (Math.abs(targetTopY - node.mirrorTopY) > 0.0012) {
          node.mirror.geometry.dispose();
          node.mirror.geometry = buildProfileLathe(node.profile, node.profile[0][0] + 0.0004, targetTopY, 0.986, true, false, 44);
          node.mirrorTopY = targetTopY;
        }
        node.mirror.material.opacity = clamp(0.18 + opt.silverMirror * 0.78, 0, 0.96);
        node.mirror.material.roughness = clamp(0.24 - opt.silverMirror * 0.185, 0.05, 0.24);
      }

      // Update Sculpted Blender 3D Solid & Polymer Specimens (9 morphologies: Nail, Wire, Foil, Charcoal, Crystal, Powder, Granule, Fiber, Film)
      const fluidH = Math.max(node.profile[0][0] + 0.008, node.liquid.height || (node.profile[0][0] + 0.02));
      const solidAnchors = this.syncVesselSolids(node, v, opt, fluidH, t);

      // Update interfacial polymer membrane + drawn silky filament (Nylon-6,6 / Cuprammonium Rayon!)
      if (node.polyRig) {
        const showPoly = opt.polymerStrand > 0.05;
        node.polyRig.visible = showPoly;
        if (showPoly) {
          const ifaceY = v.ml > 0.5 ? fluidH : (node.profile[0][0] + 0.008);
          const filmR = Math.max(0.005, radiusAt(node.profile, ifaceY) * 0.90);
          node.polyFilm.position.set(0, ifaceY - 0.0005, 0);
          node.polyFilm.scale.set(filmR, 1, filmR);
          node.polyFilm.material.color.set(opt.polymerColor || '#f4f8fc');
          const strandTop = node.mouth.y + 0.022 * opt.polymerStrand;
          const spanY = Math.max(0.02, strandTop - ifaceY);
          node.polyStrand.position.set(0, ifaceY, 0);
          node.polyStrand.scale.set(1, spanY / 0.09, 1);
          node.polyStrand.rotation.y = Math.sin(t * 0.8) * 0.14;
          node.polyStrand.material.color.set(opt.polymerColor || '#ffffff');
        }
      }

      // Geometry-conforming Precipitate Bed settling strictly inside vessel's exact inner_profile!
      const hasPrecip = opt.precipMol > 1e-7;
      node.deposit.visible = hasPrecip;
      if (hasPrecip) {
        const maxH = Math.min(0.018, (node.profile.at(-1)[0] - node.profile[0][0]) * 0.24);
        const hDep = clamp(0.0022 + opt.settledRatio * maxH, 0.0022, maxH);
        const depTopY = node.profile[0][0] + hDep;
        if (Math.abs(depTopY - node.depositTopY) > 0.0005) {
          node.deposit.geometry.dispose();
          node.deposit.geometry = buildProfileLathe(node.profile, node.profile[0][0] + 0.0003, depTopY, 0.974, true, true, 40);
          node.depositTopY = depTopY;
        }
        node.deposit.material.color.set(opt.sedimentColor);
        node.deposit.material.opacity = clamp(0.58 + opt.settledRatio * 0.39, 0.58, 0.97);
      }

      // 3D Glass Stirring Rod inside actively stirred vessel
      if (v.stir > 0.02 && !rodShown) {
        rodShown = true;
        this.rod.visible = true;
        const phi = 12 * t;
        const hw = node.profile.at(-1)[1] * 0.48;
        this.rod.position.copy(node.model.position).add(vec(Math.cos(phi) * hw, node.mouth.y * 0.88, Math.sin(phi) * hw));
        this.rod.rotation.z = -0.075 * Math.cos(phi);
        this.rod.rotation.x = 0.075 * Math.sin(phi);
      }

      // Spawn rising gas bubbles (nucleating directly off reacting 3D solid surfaces when present!)
      if (v.gasBurst && bubbleIdx < 220) {
        const cnt = Math.min(50, 220 - bubbleIdx, Math.max(14, Math.round(v.gasBurst.rate * 4200)));
        const col = v.gasBurst.color.includes('175,75') ? '#b54a18' : v.gasBurst.color.includes('190,220,80') ? '#b8da48' : '#dff5ff';
        for (let i = 0; i < cnt; i++) {
          const j = seed(i, v.id.charCodeAt(1) || 1), rS = seed(i, 7), k = seed(i, 13);
          const prog = frac(j + t * (0.55 + k * 0.85));
          let lx, ly, lz;
          if (solidAnchors.length > 0 && i < cnt * 0.72) {
            const anc = solidAnchors[i % solidAnchors.length];
            const ang = TAU * seed(i, 19) + t * (1.2 + v.stir * 5);
            const spreadR = anc.r * (0.65 + prog * 0.85) * Math.sqrt(rS);
            const startY = Math.min(anc.y, fluidH - 0.002);
            ly = startY + prog * Math.max(0.003, fluidH - startY);
            const maxWallR = Math.max(0.002, radiusAt(node.profile, ly) * 0.86);
            lx = clamp(anc.x + spreadR * Math.cos(ang), -maxWallR, maxWallR);
            lz = clamp(anc.z + spreadR * Math.sin(ang), -maxWallR, maxWallR);
          } else {
            ly = node.profile[0][0] + 0.002 + prog * (fluidH - node.profile[0][0]);
            const rad = radiusAt(node.profile, ly) * 0.82 * Math.sqrt(rS);
            const ang = TAU * seed(i, 19) + t * (0.8 + v.stir * 5);
            lx = rad * Math.cos(ang);
            lz = rad * Math.sin(ang);
          }
          this.dummy.position.copy(node.model.position).add(vec(lx, ly, lz));
          const sz = 0.00055 + 0.00145 * k;
          this.dummy.scale.set(sz, sz * 1.25, sz);
          this.dummy.updateMatrix();
          this.bubbles.setMatrixAt(bubbleIdx, this.dummy.matrix);
          this.bubbles.setColorAt(bubbleIdx, this.tmpColor.set(col));
          bubbleIdx++;
        }
      }
      if ((hasPrecip || opt.totalSolidMol > 1e-7) && opt.cloud > 0.06 && bubbleIdx < 240) {
        const cnt = Math.min(52, 240 - bubbleIdx, Math.round(50 * opt.cloud));
        for (let i = 0; i < cnt; i++) {
          const j = seed(i, 31), rS = seed(i, 37), k = seed(i, 41);
          const py = node.profile[0][0] + 0.002 + j * opt.cloud * (fluidH - node.profile[0][0] - 0.003);
          const rad = radiusAt(node.profile, py) * 0.85 * Math.sqrt(rS);
          const ang = TAU * seed(i, 43) + t * (0.35 + v.stir * 5.5);
          this.dummy.position.copy(node.model.position).add(vec(rad * Math.cos(ang), py, rad * Math.sin(ang)));
          const sz = 0.00045 + 0.00085 * k;
          this.dummy.scale.set(sz, sz * 0.8, sz);
          this.dummy.updateMatrix();
          this.bubbles.setMatrixAt(bubbleIdx, this.dummy.matrix);
          this.bubbles.setColorAt(bubbleIdx, this.tmpColor.set(opt.sedimentColor));
          bubbleIdx++;
        }
      }

      // Soft rising fume / smoke / colored gas cloud above vessel mouth!
      if ((v.fume || (v.gasBurst && (v.gasBurst.formula === 'NO₂' || v.gasBurst.formula === 'Cl₂'))) && fumeIdx < 120) {
        const fCol = v.fume ? (v.fume.formula === 'NO₂' ? '#b04814' : '#eef7ff') : (v.gasBurst.formula === 'NO₂' ? '#b04814' : '#c0df52');
        const intensity = v.fume ? v.fume.intensity : 0.85;
        const cnt = Math.min(28, 120 - fumeIdx, Math.round(28 * intensity));
        for (let i = 0; i < cnt; i++) {
          const j = seed(i, 53), k = seed(i, 59);
          const prog = frac(j + t * (0.28 + k * 0.25));
          const py = node.mouth.y - 0.005 + prog * 0.095;
          const spreadR = (0.006 + prog * 0.026) * Math.sqrt(seed(i, 61));
          const ang = TAU * seed(i, 67) + t * 0.7;
          this.dummy.position.copy(node.model.position).add(vec(spreadR * Math.cos(ang), py, spreadR * Math.sin(ang)));
          const sz = (0.005 + prog * 0.015) * (1 - prog * 0.45);
          this.dummy.scale.setScalar(sz);
          this.dummy.updateMatrix();
          this.fumes.setMatrixAt(fumeIdx, this.dummy.matrix);
          this.fumes.setColorAt(fumeIdx, this.tmpColor.set(fCol));
          fumeIdx++;
        }
      }

      // Update floating screen-space label for this vessel
      if (node.labelDom) {
        const pScr = this.project(node.model.position.clone().add(vec(0, -0.008, 0)));
        const lx = clamp(pScr.x, 58, this.base.w - 58);
        const ly = clamp(pScr.y + (this.base.w < 600 ? 14 : 24), 52, this.base.h - 82);
        node.labelDom.style.transform = `translate3d(${Math.round(lx)}px,${Math.round(ly)}px,0) translateX(-50%)`;
        node.labelDom.classList.toggle('selected', isSelected);
        const idxBadge = this.bench.vessels.indexOf(v);
        const tag = String.fromCharCode(65 + (idxBadge % 26));
        if (node.labelDom.children[0].textContent !== tag) node.labelDom.children[0].textContent = tag;
        const chemTxt = v.primaryLabel;
        if (node.labelDom.children[1].textContent !== chemTxt) node.labelDom.children[1].textContent = chemTxt;
        const volTxt = v.spec.isBurette
          ? `Đọc ${fmt(v.buretteReadingMl, 1)} mL · Còn ${fmt(v.ml, 1)} mL`
          : v.ml > 0
            ? `${fmt(v.ml, 0)} mL · ${fmt(v.temp, 0)}°C`
            : opt.totalSolidMg > 0
              ? `${fmt(opt.totalSolidMg / 1000, 2)} g rắn`
              : opt.totalGasMol > 1e-6
                ? `${fmt(opt.totalGasMol * 1000, 1)} mmol khí`
                : 'Trống';
        if (node.labelDom.children[2].textContent !== volTxt) node.labelDom.children[2].textContent = volTxt;
      }
    }

    // Animated gas beads travelling along active 3D delivery tubes (reuses bubbles instanced mesh = 0 extra draw calls!)
    for (const tube of this.bench.tubes) {
      if (!tube.activeGas || bubbleIdx >= 232) continue;
      const rec = this.tubeMeshes.get(tube.id);
      if (!rec?.curve) continue;
      const col = tube.activeGas === 'NO₂' ? '#b54a18' : tube.activeGas === 'Cl₂' ? '#b8da48' : '#8ef7e8';
      for (let i = 0; i < 6 && bubbleIdx < 240; i++) {
        const u = frac(t * 0.85 + i / 6);
        const pt = rec.curve.getPointAt(u);
        this.dummy.position.copy(pt);
        this.dummy.scale.setScalar(0.0021);
        this.dummy.updateMatrix();
        this.bubbles.setMatrixAt(bubbleIdx, this.dummy.matrix);
        this.bubbles.setColorAt(bubbleIdx, this.tmpColor.set(col));
        bubbleIdx++;
      }
    }

    if (!streamShown) { this.stream.show(vec(), vec(), '#fff', 0, t); this.stepDroplets(sDt, 0, vec(), '#fff'); }
    if (!dropShown) this.drop.visible = false;
    if (!rodShown) this.rod.visible = false;

    this.bubbles.count = bubbleIdx;
    this.bubbles.instanceMatrix.needsUpdate = true;
    if (this.bubbles.instanceColor) this.bubbles.instanceColor.needsUpdate = true;

    this.fumes.count = fumeIdx;
    this.fumes.instanceMatrix.needsUpdate = true;
    if (this.fumes.instanceColor) this.fumes.instanceColor.needsUpdate = true;

    // Update Alcohol Lamps & 3D Flames (including atomic emission spectra!)
    for (const lamp of this.bench.lamps) {
      const lNode = this.lampNodes.get(lamp.id);
      if (!lNode) continue;
      lNode.model.position.set(lamp.x, 0, lamp.z);
      lNode.shadow.position.set(lamp.x, 0.0001, lamp.z);
      const hasVesselOver = this.bench.vessels.some(v => Math.hypot(v.x - lamp.x, v.z - lamp.z) < 0.052);
      lNode.tripod.visible = hasVesselOver;
      lNode.flame.visible = lamp.lit;
      if (lamp.lit) {
        const flick = 1 + 0.14 * Math.sin(t * 23) + 0.08 * Math.cos(t * 37);
        lNode.flame.scale.set(0.95 + 0.08 * Math.sin(t * 17), flick * (0.85 + 0.12 * lamp.heatLevel), 0.95 + 0.08 * Math.cos(t * 19));
        const col = lamp.flameColor || '#ffa726';
        lNode.flame.userData.outer.material.color.set(col);
        lNode.flame.userData.halo.material.color.set(col);
        lNode.flame.userData.inner.material.color.set(lamp.flameColor ? '#ffffff' : '#56c8ff');
      }
    }

    // Update 3D Delivery Tubes
    this.syncTubes(t);

    // Update 3D Instruments (Thermometer, pH Meter, Electronic Balance, Galvanic/Electrolysis Rig)
    this.updateInstruments();

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.cam);
  }

  updateInstruments() {
    const b = this.bench;
    // Thermometer
    const thm = this.auxModels.thermometer;
    if (thm) {
      const v = b.getVessel(b.sensors.thermometerId);
      const n = v && this.vesselNodes.get(v.id);
      thm.visible = Boolean(n);
      if (n) {
        thm.position.copy(n.model.position).add(vec(0.016, 0.008, -0.008));
        thm.rotation.z = -0.08;
        const col = thm.getObjectByName('Column');
        if (col) {
          const val = clamp(0.05 + (v.temp - 10) * 0.0012, 0.025, 0.13);
          col.scale.z = val / 0.102;
          col.position.y = 0.002 + val * 0.5;
        }
      }
    }

    // pH Meter — dip cleanly straight inside the vessel neck/mouth!
    const phm = this.auxModels['ph-meter'];
    if (phm) {
      const v = b.getVessel(b.sensors.phMeterId);
      const n = v && this.vesselNodes.get(v.id);
      phm.visible = this.phLcd.visible = Boolean(n);
      if (n) {
        const dipY = Math.max(0.012, n.mouth.y - 0.052);
        phm.position.copy(n.model.position).add(vec(0, dipY, 0));
        phm.rotation.set(0, 0, 0);
        const opt = computeOptics(v);
        this.phLcd.position.copy(phm.position).add(vec(0, 0.084, 0.0138));
        this.phLcd.rotation.set(0, 0, 0);
        this.phLcd.print(opt.ph === null ? 'pH —' : `pH ${fmt(opt.ph, 2)}`, '#6ae6d4');
      }
    }

    // Electronic Balance (shows gross OR tared net mass!)
    const bal = this.auxModels.balance;
    if (bal) {
      const v = b.getVessel(b.sensors.balanceId);
      bal.visible = this.balLcd.visible = Boolean(v);
      if (v) {
        bal.position.set(v.x, 0, v.z);
        this.balLcd.position.set(v.x - 0.012, 0.0305, v.z + 0.055);
        this.balLcd.rotation.x = -Math.PI / 2;
        const dispG = b.balanceDisplayMassG ?? v.totalMassG;
        const tareSuffix = (b.sensors.balanceTareG || 0) > 0.01 ? ' T' : '';
        this.balLcd.print(`${fmt(dispG, 1)} g${tareSuffix}`, tareSuffix ? '#ffd43b' : '#95f3d8');
      }
    }

    // 3D Litmus Paper Dip-Strip & 3D Glowing/Burning Splint Props on actively tested vessel
    const litV = b.vessels.find(x => x.litmusResult);
    const litN = litV && this.vesselNodes.get(litV.id);
    this.litmusStrip.visible = Boolean(litN);
    if (litN) {
      this.litmusStrip.position.copy(litN.model.position).add(vec(0.006, litN.mouth.y - 0.014, 0.004));
      this.litmusStrip.rotation.set(0, 0, -0.14);
      this.litmusStrip.userData.tipMat.color.set(litV.litmusResult.colorHex);
    }

    const splV = b.vessels.find(x => x.splintResult);
    const splN = splV && this.vesselNodes.get(splV.id);
    this.splintStick.visible = Boolean(splN);
    if (splN) {
      const res = splV.splintResult;
      this.splintStick.position.copy(splN.model.position).add(vec(0, splN.mouth.y + 0.008, 0));
      this.splintStick.rotation.set(0, 0, -0.22);
      const {emberMat, splFlame, splFlameMat} = this.splintStick.userData;
      const flick = 1 + 0.16 * Math.sin(b.time * 28);
      if (res.outcome === 'reignite' || res.outcome === 'burn') {
        emberMat.color.set('#fff3bf');
        splFlame.visible = true;
        splFlameMat.color.set(res.outcome === 'reignite' ? '#ffe066' : '#ff922b');
        splFlame.scale.set(1.3, 1.5 * flick, 1.3);
      } else if (res.outcome === 'pop') {
        emberMat.color.set('#74c0fc');
        splFlame.visible = true;
        splFlameMat.color.set('#4dabf7');
        splFlame.scale.set(1.6 * flick, 1.3 * flick, 1.6 * flick);
      } else if (res.outcome === 'extinguish') {
        emberMat.color.set('#495057');
        splFlame.visible = false;
      } else {
        emberMat.color.set('#ff6d00');
        splFlame.visible = true;
        splFlameMat.color.set('#ffa94d');
        splFlame.scale.set(0.6, 0.65 * flick, 0.6);
      }
    }

    // Galvanic / Electrolysis Rig (dynamically adapts span to selected left & right vessels!)
    const dan = this.auxModels.daniell;
    if (dan) {
      const lv = b.getVessel(b.electro.leftId);
      const rv = b.getVessel(b.electro.rightId);
      const show = b.electro.enabled && Boolean(lv || rv);
      dan.visible = this.emfLcd.visible = show;
      if (show) {
        const cx = lv && rv ? (lv.x + rv.x) * 0.5 : (lv || rv).x;
        const cz = lv && rv ? (lv.z + rv.z) * 0.5 : (lv || rv).z;
        dan.position.set(cx, 0, cz);
        const spanScale = lv && rv ? clamp(Math.abs(rv.x - lv.x) / 0.152, 0.72, 1.55) : 1;
        const bridge = dan.getObjectByName('SaltBridge');
        const plate = dan.getObjectByName('PlateZn');
        const lead = dan.getObjectByName('LeadZn');
        if (bridge) {
          bridge.visible = b.electro.mode === 'galvanic';
          bridge.scale.x = spanScale;
          bridge.position.y = b.electro.bridge ? 0 : 0.056;
        }
        if (plate) plate.position.y = b.electro.electrodes ? 0.059 : 0.116;
        if (lead) lead.visible = b.electro.electrodes;
        this.emfLcd.position.set(cx, 0.122, cz - 0.0252);
        const txt = b.electro.mode === 'electrolysis'
          ? 'DC 6,0 V'
          : (b.electro.emf === null ? '— V' : `${fmt(b.electro.emf, 3)} V`);
        this.emfLcd.print(txt, b.electro.mode === 'electrolysis' ? '#ffca7a' : '#95f3d8');
      }
    }
  }

  stepDroplets(dt, flow, point, colorHex) {
    if (flow > 0) {
      this.dropCredit += dt * Math.min(40, flow * 1.1);
      while (this.dropCredit >= 1) {
        this.dropCredit--;
        const f = Math.random() * TAU, s = 0.02 + Math.random() * 0.07;
        this.dropItems.push({o: point.clone(), vx: Math.cos(f) * s, vz: Math.sin(f) * s, vy: 0.14 + Math.random() * 0.30, r: 0.0005 + Math.random() * 0.0009, t: 0, c: colorHex});
      }
    }
    this.dropItems = this.dropItems.filter(d => d.t < d.vy / 4.9033);
    let i = 0;
    for (const d of this.dropItems.slice(0, 80)) {
      const tt = d.t;
      this.dummy.position.copy(d.o).add(vec(d.vx * tt, d.vy * tt - 4.9033 * tt * tt, d.vz * tt));
      this.dummy.scale.set(d.r, d.r * 1.25, d.r);
      this.dummy.updateMatrix();
      this.droplets.setMatrixAt(i, this.dummy.matrix);
      this.droplets.setColorAt(i, this.tmpColor.set(d.c).lerp(new T.Color(0xd8faff), 0.35));
      i++;
      d.t += dt;
    }
    this.droplets.count = i;
    this.droplets.instanceMatrix.needsUpdate = true;
    if (this.droplets.instanceColor) this.droplets.instanceColor.needsUpdate = true;
  }
}
