// Multi-vessel 3D Sandbox World built directly on GPT-6.3's Blender GLB + Hydrostatics + Borosilicate pipeline.
// All optical, thermal, precipitate, gas, fume, silver-mirror, flame, and instrument visuals derive strictly from SandboxBench state.
import * as T from 'three';
import {loadGlass, treatGlass, contact} from './assets.mjs';
import {Liquid, Stream} from './fluid/liquid.mjs';
import {clamp, discharge, intercept, pourAngle, radiusAt} from './fluid/hydro.mjs';
import {computeOptics} from '../chem/sandbox.mjs';
import {fmt, eased} from './protocols.mjs';

const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);
const seed = (i, j = 0) => frac(Math.sin((i + 1) * 127.1 + j * 317.3) * 43758.5453);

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

    // Camera orbit controls
    this.yaw = 0.05;
    this.pitch = 0.24;
    this.zoom = 1.0;
    this.targetX = 0;
    this.targetY = 0.068;
    this.focusMode = 'overview'; // 'overview' | 'selected'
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
    await this.syncSceneObjects();
    this.step(0);
  }

  resetCamera() {
    this.yaw = 0.05;
    this.pitch = 0.24;
    this.zoom = 1.0;
    this.focusMode = 'overview';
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

      // Per-vessel bottom precipitate layer
      const depGeo = new T.CylinderGeometry(1, 0.96, 1, 40);
      const depMat = new T.MeshStandardMaterial({color: 0xf1f5f9, roughness: 0.65, metalness: 0.05, transparent: true, opacity: 0.9, depthWrite: false});
      const deposit = new T.Mesh(depGeo, depMat);
      deposit.renderOrder = 2;
      deposit.visible = false;
      model.add(deposit);

      // Per-vessel metallic silver mirror coating on inner wall (Tollens' reaction!)
      const mirR = Math.max(0.005, profile[Math.min(3, profile.length - 1)][1] * 0.985);
      const mirH = Math.max(0.02, (topY - profile[0][0]) * 0.62);
      const mirGeo = new T.CylinderGeometry(mirR, mirR * 0.97, mirH, 32, 1, true);
      const mirMat = new T.MeshStandardMaterial({
        color: 0xeaf2f8, metalness: 0.98, roughness: 0.06,
        transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false,
      });
      const mirror = new T.Mesh(mirGeo, mirMat);
      mirror.position.y = profile[0][0] + mirH * 0.5;
      mirror.renderOrder = 3;
      mirror.visible = false;
      model.add(mirror);

      // Per-vessel translucent inner gas volume (shows reddish-brown NO2, yellow-green Cl2 inside gasjar/flasks!)
      const gasR = Math.max(0.005, mirR * 0.92);
      const gasH = Math.max(0.025, (topY - profile[0][0]) * 0.82);
      const gasGeo = new T.CylinderGeometry(gasR * 0.96, gasR, gasH, 24);
      const gasMat = new T.MeshBasicMaterial({color: 0xb94e16, transparent: true, opacity: 0, depthWrite: false});
      const gasMesh = new T.Mesh(gasGeo, gasMat);
      gasMesh.position.y = profile[0][0] + gasH * 0.5;
      gasMesh.renderOrder = 2;
      gasMesh.visible = false;
      model.add(gasMesh);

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

  pick(clientX, clientY, shiftKey = false) {
    if (!this.bench || !this.active) return false;
    const ray = this.rayAt(clientX, clientY);
    const rect = this.canvas.getBoundingClientRect();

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
      const n = this.vesselNodes.get(pickedId);
      this.bench.selectedId = pickedId;
      this.onSelect?.(pickedId);
      const plane = new T.Plane(vec(0, 1, 0), 0);
      const pt = ray.ray.intersectPlane(plane, vec());
      this.drag = {
        type: shiftKey ? 'rotate' : 'vessel', id: pickedId, plane, startX: clientX, startY: clientY,
        ox: v.x, oz: v.z, yaw0: v.yaw, px: pt?.x || v.x, pz: pt?.z || v.z, moved: false, lockedTarget: null,
      };
      if (this.bench.pourSourceId === pickedId) this.bench.stopPour();
      return true;
    }

    // 4. Drag on empty bench -> smooth 3D camera orbit!
    this.drag = {type: 'orbit', startX: clientX, startY: clientY, yaw0: this.yaw, pitch0: this.pitch, moved: false};
    return true;
  }

  move(clientX, clientY) {
    const d = this.drag;
    if (!d || !this.bench) return;
    const distPx = Math.hypot(clientX - d.startX, clientY - d.startY);
    if (!d.moved && distPx < 4) return;
    d.moved = true;

    if (d.type === 'orbit') {
      this.yaw = clamp(d.yaw0 - (clientX - d.startX) * 0.0055, -0.85, 0.85);
      this.pitch = clamp(d.pitch0 + (clientY - d.startY) * 0.0042, 0.09, 0.72);
      return;
    }

    const pt = this.rayAt(clientX, clientY).ray.intersectPlane(d.plane, vec());
    if (!pt) return;
    const nx = clamp(d.ox + (pt.x - d.px), -0.23, 0.23);
    const nz = clamp(d.oz + (pt.z - d.pz), -0.095, 0.085);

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
      // Check proximity to another vessel for automatic drag-to-pour!
      const nearTarget = this.bench.vessels.find(t => t.id !== v.id && !t.spec.isBurette && !t.spec.isPipette && Math.hypot(nx - t.x, nz - t.z) < 0.056);
      if (nearTarget && !v.empty && !(v.ml > 0 && nearTarget.full)) {
        if (d.lockedTarget !== nearTarget.id) {
          d.lockedTarget = nearTarget.id;
          this.bench.startPour(v.id, nearTarget.id, 'pour', 96);
          this.onMutate?.();
        }
      } else {
        if (d.lockedTarget) {
          this.bench.stopPour();
          d.lockedTarget = null;
          this.onMutate?.();
        }
        v.x = nx; v.z = nz;
        v.wave = Math.max(v.wave, 0.55);
        // Check proximity to lit alcohol lamp for flame test!
        const litLamp = this.bench.lamps.find(l => l.lit && Math.hypot(nx - l.x, nz - l.z) < 0.042);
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
    if (d.type === 'lamp' && !d.moved) {
      const lamp = this.bench.lamps.find(l => l.id === d.id);
      if (lamp) {
        lamp.lit = !lamp.lit;
        this.bench.log(lamp.lit ? 'Đã châm lửa Đèn cồn.' : 'Đã tắt Đèn cồn.');
        this.onMutate?.();
      }
    }
    if (d.type === 'vessel' && d.lockedTarget) {
      this.bench.stopPour();
      this.onMutate?.();
    }
    this.drag = null;
  }

  wheelZoom(deltaY) {
    this.zoom = clamp(this.zoom * (deltaY > 0 ? 0.92 : 1.08), 0.72, 2.2);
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
    const activePourLift = this.bench?.pourMode !== 'rest' ? 1 : 0;
    this.camLift = eased(this.camLift || 0, activePourLift, dt, 8);
    const txTarget = this.focusMode === 'selected' && vSel ? vSel.x : 0;
    const tyTarget = (this.focusMode === 'selected' && vSel ? 0.064 : 0.074) + this.camLift * 0.044;
    this.targetX = eased(this.targetX, txTarget, dt, 8);
    this.targetY = eased(this.targetY, tyTarget, dt, 8);

    const spread = (this.bench && this.bench.vessels.length > 2 ? 0.34 : 0.25) + this.camLift * 0.11;
    const aspect = this.cam.aspect || 1.6;
    const baseHeight = Math.max(spread, 0.31 / aspect) / (this.focusMode === 'selected' ? this.zoom * 1.45 : this.zoom);
    const dist = baseHeight / (2 * Math.tan(this.cam.fov * Math.PI / 360));
    const cx = this.targetX + dist * Math.sin(this.yaw) * Math.cos(this.pitch);
    const cy = this.targetY + dist * Math.sin(this.pitch);
    const cz = dist * Math.cos(this.yaw) * Math.cos(this.pitch);
    this.cam.position.set(cx, cy, cz);
    this.cam.lookAt(this.targetX, this.targetY, 0);
    this.cam.updateMatrixWorld();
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

      // Smooth pouring lift & tilt animation (and vertical hover for Pipette aspirate/dispense!)
      node.lift = eased(node.lift, isPourSrc ? 1 : 0, Math.max(0.008, sDt || 0.016), isPourSrc ? 6 : 8);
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
        const aim = dstMouth.clone().add(vec(-dir * 0.004, 0.036 + funnelExtraY, 0)).sub(turn);
        const pos = home.clone().lerp(aim, node.lift);
        pos.y += Math.sin(Math.PI * node.lift) * 0.065;
        node.model.position.copy(pos);
        node.model.rotation.z = -dir * angle;
        node.model.rotation.y = eased(node.model.rotation.y, 0, Math.max(0.016, dt), 12);

        // Render parabolic stream from spout into target liquid (or filter paper cone!)
        if (this.bench.pourFlow > 0.01 && node.lift > 0.72) {
          const spoutW = node.model.position.clone().add(turn);
          const liquidTopY = pourDst.funnel
            ? (dstNode.model.position.y + dstNode.mouth.y + 0.038)
            : (dstNode.model.position.y + (dstNode.liquid.height || dstNode.profile[0][0]));
          const hit = intercept(spoutW, liquidTopY, dir * 0.042);
          const impact = vec(hit.x, hit.y, hit.z);
          this.stream.show(spoutW, impact, opt.color, this.bench.pourFlow, t);
          streamShown = true;
          this.stepDroplets(sDt, this.bench.pourFlow, impact, opt.color);
        }
      } else {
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
      node.mirror.visible = opt.silverMirror > 0.02;
      if (node.mirror.visible) node.mirror.material.opacity = clamp(opt.silverMirror * 0.92, 0, 0.92);

      // Update Precipitate / Undissolved Solid Layer at bottom of vessel
      const hasSolid = opt.totalSolidMol > 1e-7;
      node.deposit.visible = hasSolid;
      if (hasSolid) {
        const maxH = Math.min(0.016, (node.profile.at(-1)[0] - node.profile[0][0]) * 0.22);
        const hDep = clamp(0.002 + opt.settledRatio * maxH, 0.002, maxH);
        const rDep = radiusAt(node.profile, node.profile[0][0] + hDep * 0.5) * 0.95;
        node.deposit.position.set(0, node.profile[0][0] + hDep * 0.5, 0);
        node.deposit.scale.set(rDep, hDep, rDep);
        node.deposit.material.color.set(opt.sedimentColor);
        node.deposit.material.opacity = clamp(0.55 + opt.settledRatio * 0.42, 0.55, 0.97);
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

      // Spawn rising gas bubbles & suspended precipitate crystal instances for this vessel
      const fluidH = Math.max(node.profile[0][0] + 0.008, node.liquid.height || (node.profile[0][0] + 0.02));
      if (v.gasBurst && bubbleIdx < 220) {
        const cnt = Math.min(48, 220 - bubbleIdx, Math.max(12, Math.round(v.gasBurst.rate * 4000)));
        const col = v.gasBurst.color.includes('175,75') ? '#b54a18' : v.gasBurst.color.includes('190,220,80') ? '#b8da48' : '#dff5ff';
        for (let i = 0; i < cnt; i++) {
          const j = seed(i, v.id.charCodeAt(1) || 1), rS = seed(i, 7), k = seed(i, 13);
          const prog = frac(j + t * (0.55 + k * 0.85));
          const py = node.profile[0][0] + 0.002 + prog * (fluidH - node.profile[0][0]);
          const rad = radiusAt(node.profile, py) * 0.82 * Math.sqrt(rS);
          const ang = TAU * seed(i, 19) + t * (0.8 + v.stir * 5);
          this.dummy.position.copy(node.model.position).add(vec(rad * Math.cos(ang), py, rad * Math.sin(ang)));
          const sz = 0.0005 + 0.0014 * k;
          this.dummy.scale.set(sz, sz * 1.25, sz);
          this.dummy.updateMatrix();
          this.bubbles.setMatrixAt(bubbleIdx, this.dummy.matrix);
          this.bubbles.setColorAt(bubbleIdx, this.tmpColor.set(col));
          bubbleIdx++;
        }
      }
      if (hasSolid && opt.cloud > 0.06 && bubbleIdx < 240) {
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
        const ly = clamp(pScr.y + (this.base.w < 600 ? 14 : 24), 46, this.base.h - 46);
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
