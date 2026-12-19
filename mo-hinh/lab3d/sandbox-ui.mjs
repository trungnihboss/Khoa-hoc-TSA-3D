// Sandbox UI helpers: 210-chemical Reagent Shelf (100% valid 2D chemicals across 9 classes + 3 phases),
// 20-GLB Apparatus & Analytical Tools Builder, 198-reaction Encyclopedia,
// 28 Classic Templates + 8 TSA Labs Chooser, Save/Load Bench Layouts, A/B Factor Comparison Graph & Table.
import {SPECIES, REACTIONS, TEMPLATES, VESSEL_SPECS, computeOptics, computePH} from '../chem/sandbox.mjs';
import {activities, fmt} from './protocols.mjs';
import {icon} from './graphics.mjs';

const STORAGE_KEY = 'tsa_lab3d_saved_benches_v1';

const SEL_COUNT = Object.values(SPECIES).filter(s => s.sel).length;
const rxnCount = cat => REACTIONS.filter(r => r.cat === cat).length;

const GROUP_LABELS = {
  all: `Tất cả (${SEL_COUNT})`,
  metal: 'Kim loại',
  nonmetal: 'Phi kim',
  acid: 'Axit',
  base: 'Bazơ & Hiđroxit',
  salt: 'Muối & Phức',
  oxide: 'Oxit',
  organic: 'Hữu cơ',
  polymer: 'Monomer & Polymer',
  indicator: 'Chỉ thị pH',
  solvent: 'Dung môi',
};

const STATE_LABELS = {
  all: 'Mọi pha',
  s: 'Chất rắn',
  laq: 'Lỏng & DD',
  g: 'Chất khí',
};

const RXN_CAT_LABELS = {
  all: `Tất cả (${REACTIONS.length})`,
  acidBase: `Axit – Bazơ (${rxnCount('acidBase')})`,
  precip: `Kết tủa (${rxnCount('precip')})`,
  redox: `Oxi hóa – Khử & Phức (${rxnCount('redox')})`,
  gas: `Khí & Nhiệt phân (${rxnCount('gas')})`,
  flame: `Màu ngọn lửa (${rxnCount('flame')})`,
  electro: `Pin & Điện phân (${rxnCount('electro')})`,
  organic: `Hóa hữu cơ (${rxnCount('organic')})`,
  polymer: `Polymer & Tơ sợi (${rxnCount('polymer')})`,
};

const TPL_CAT_LABELS = {
  all: `Tất cả (${TEMPLATES.length})`,
  acidBase: 'Axit – Bazơ',
  precip: 'Kết tủa',
  redox: 'Oxi hóa – Khử',
  gas: 'Điều chế khí',
  flame: 'Màu ngọn lửa',
  electro: 'Điện hóa',
  organic: 'Hữu cơ',
  polymer: 'Polymer & Tơ sợi',
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// 1. Searchable 210-Chemical Reagent Shelf Dialog (100% valid 2D chemicals: 9 classes + physical states + custom mL/M/g!)
export function openChemicalModal(dialog, bench, onAdded) {
  // Sort core 121 shelf reagents first, then the 89 extended 2D chemicals alphabetically
  const selectable = Object.values(SPECIES)
    .filter(s => s.sel)
    .sort((a, b) => Number(b.core) - Number(a.core));
  const vSel = bench.selected;
  const vesselOptions = bench.vessels.map(v => `<option value="${v.id}" ${v.id === vSel?.id ? 'selected' : ''}>${esc(v.name)} (${fmt(v.ml, 0)}/${v.capacityMl} mL)</option>`).join('');

  dialog(`Kho ${selectable.length} hóa chất (210 kho 2D + mở rộng hữu cơ/polymer/vô cơ)`, `
    <div class="sb-modal">
      <div class="sb-toolbar">
        <input id="chem-search" type="search" placeholder="Tìm tên hoặc công thức (VD: HCl, CuSO4, KNO3, NO2, C, Glucozơ, BTB...)" autocomplete="off">
        <select id="chem-target" aria-label="Bình nhận">${vesselOptions || '<option value="">Tạo cốc mới</option>'}</select>
      </div>
      <div class="sb-chips" id="chem-groups">${Object.entries(GROUP_LABELS).map(([k, l]) => `<button type="button" data-g="${k}" ${k === 'all' ? 'aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>
      <div class="sb-chips" id="chem-states" style="margin-top:4px">${Object.entries(STATE_LABELS).map(([k, l]) => `<button type="button" data-st="${k}" ${k === 'all' ? 'aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>
      <div class="sb-dose-bar">
        <label>Thể tích (mL)<input id="dose-ml" type="number" min="1" max="200" step="5" value="40"></label>
        <label>Nồng độ (M)<input id="dose-m" type="number" min="0.001" max="12" step="0.1" value="0.5"></label>
        <label>Khối lượng rắn (g)<input id="dose-g" type="number" min="0.1" max="50" step="0.5" value="2"></label>
      </div>
      <div id="chem-count" class="muted" style="margin:4px 0 6px;font-size:12.5px"></div>
      <div class="sb-grid" id="chem-list"></div>
    </div>
  `);

  const listEl = document.getElementById('chem-list');
  const searchEl = document.getElementById('chem-search');
  const groupsEl = document.getElementById('chem-groups');
  const statesEl = document.getElementById('chem-states');
  const countEl = document.getElementById('chem-count');
  let activeGroup = 'all';
  let activeState = 'all';

  const renderList = () => {
    const q = searchEl.value.trim().toLowerCase();
    const filtered = selectable.filter(sp => {
      if (activeGroup !== 'all' && !(sp.tags ? sp.tags.includes(activeGroup) : sp.group === activeGroup)) return false;
      if (activeState === 's' && sp.state !== 's') return false;
      if (activeState === 'g' && sp.state !== 'g') return false;
      if (activeState === 'laq' && sp.state !== 'l' && sp.state !== 'aq') return false;
      if (!q) return true;
      return sp.id.toLowerCase().includes(q) || sp.formula.toLowerCase().includes(q) || sp.vi.toLowerCase().includes(q) || sp.en.toLowerCase().includes(q);
    });
    countEl.textContent = `Hiển thị ${filtered.length} / ${selectable.length} hóa chất`;
    const FORM_VI = {nail: 'Đinh', wire: 'Dây', foil: 'Lá', lump: 'Cục', crystal: 'Tinh thể', powder: 'Bột', granule: 'Hạt', fiber: 'Sợi', film: 'Màng'};
    listEl.innerHTML = filtered.map(sp => {
      const col = `rgb(${sp.color[0]},${sp.color[1]},${sp.color[2]})`;
      const stateTag = sp.ind ? 'Chỉ thị' : sp.state === 's' ? `Rắn · ${FORM_VI[sp.form] || 'Bột'}` : sp.state === 'g' ? 'Khí' : sp.state === 'l' ? 'Lỏng' : 'Dung dịch';
      const mmTxt = sp.mm ? ` · ${fmt(sp.mm, 1)} g/mol` : '';
      return `<div class="chem-card" data-cid="${esc(sp.id)}">
        <div class="chem-head"><i style="background:${col}"></i><strong>${esc(sp.formula)}</strong><span class="badge">${stateTag}</span></div>
        <div class="chem-name">${esc(sp.vi)}<small class="muted">${mmTxt}</small></div>
        <div class="chem-actions">
          <button type="button" class="mini-act" data-act="add">+ Thêm vào bình</button>
          <button type="button" class="mini-line" data-act="bottle" title="Đặt chai thuốc thử riêng lên bàn">Đặt chai</button>
        </div>
      </div>`;
    }).join('') || '<p class="muted">Không tìm thấy hóa chất phù hợp.</p>';
  };

  groupsEl.onclick = e => {
    const btn = e.target.closest('button[data-g]');
    if (!btn) return;
    activeGroup = btn.dataset.g;
    for (const b of groupsEl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    renderList();
  };
  statesEl.onclick = e => {
    const btn = e.target.closest('button[data-st]');
    if (!btn) return;
    activeState = btn.dataset.st;
    for (const b of statesEl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    renderList();
  };
  searchEl.oninput = renderList;
  listEl.onclick = e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const cid = btn.closest('.chem-card').dataset.cid;
    const sp = SPECIES[cid];
    const ml = Math.max(0.5, Number(document.getElementById('dose-ml').value) || 40);
    const molarity = Math.max(0.0001, Number(document.getElementById('dose-m').value) || 0.5);
    const grams = Math.max(0.05, Number(document.getElementById('dose-g').value) || 2);
    if (btn.dataset.act === 'bottle') {
      const b = bench.addVessel('bottle-100', {name: `Chai ${sp.formula}`, chemId: cid});
      if (sp.state === 's') bench.addReagent(b.id, cid, {grams: Math.max(5, grams)});
      else if (sp.state === 'g') bench.addReagent(b.id, cid, {moles: 0.05});
      else bench.addReagent(b.id, cid, {ml: Math.min(80, ml), molarity});
      bench.selectedId = b.id;
    } else {
      let tid = document.getElementById('chem-target').value;
      if (!tid || !bench.getVessel(tid)) tid = bench.addVessel('beaker-250', {name: `Cốc #${bench.vessels.length + 1}`}).id;
      if (sp.state === 's') bench.addReagent(tid, cid, {grams});
      else if (sp.state === 'g') bench.addReagent(tid, cid, {moles: 0.025});
      else bench.addReagent(tid, cid, {ml, molarity});
      bench.selectedId = tid;
    }
    document.getElementById('dialog').close();
    onAdded();
  };
  renderList();
  searchEl.focus();
}

// 2. Apparatus Builder Modal (Add any of the 11 3D vessels, filtration funnel, instruments & analytical test tools!)
const VESSEL_ROLES = {
  'beaker-250': 'Pha trộn, rót mỏ, đun nóng',
  'erlenmeyer-250': 'Chuẩn độ, lọc, lắc trộn',
  'tube-20': 'Thử vi lượng, tráng bạc',
  'flask-100': 'Nhiệt phân, điều chế khí',
  'burette-50': 'Khóa xoay, nhỏ 0,05 mL',
  'pipette-10': 'Hút & nhả thẳng đứng chính xác',
  'volumetric-100': 'Định mức chuẩn 100,0 mL',
  'cylinder-100': 'Đo thể tích chia vạch 10–100 mL',
  'gasjar-250': 'Hứng khí, thử que đóm / quỳ',
  'bottle-100': 'Chai thuốc thử cầm rót',
  'dish-50': 'Cô cạn bay hơi & kết tinh rắn',
};
export function openApparatusModal(dialog, bench, onAdded) {
  const vessels = Object.entries(VESSEL_SPECS);
  dialog('Thêm dụng cụ 3D (20 mô hình Blender · Đủ chức năng thật)', `
    <div class="sb-modal">
      <h3>Dụng cụ thủy tinh &amp; chứa chất (11 loại)</h3>
      <div class="sb-grid compact" id="app-vessels">
        ${vessels.map(([id, spec]) => `<button type="button" class="app-btn" data-kind="${id}"><strong>${esc(spec.label)}</strong><span>${spec.capacityMl} mL · ${esc(VESSEL_ROLES[id] || '')}</span></button>`).join('')}
      </div>
      <h3 style="margin-top:16px">Lọc, gia nhiệt, cảm biến &amp; thử định tính</h3>
      <div class="sb-grid compact" id="app-equip">
        <button type="button" class="app-btn" data-eq="funnel"><strong>Phễu lọc + Giấy lọc 3D</strong><span>Gắn lên bình chọn để lọc tách kết tủa</span></button>
        <button type="button" class="app-btn" data-eq="lamp"><strong>Đèn cồn 3D</strong><span>Đun nóng, cô cạn &amp; thử màu lửa</span></button>
        <button type="button" class="app-btn" data-eq="thermometer"><strong>Nhiệt kế 3D</strong><span>Nhúng vào bình đang chọn</span></button>
        <button type="button" class="app-btn" data-eq="ph-meter"><strong>Bút đo pH 3D</strong><span>Đọc pH trực tiếp trên màn LCD</span></button>
        <button type="button" class="app-btn" data-eq="balance"><strong>Cân điện tử 3D (có Trừ bì)</strong><span>Đặt bình chọn lên đĩa cân (g)</span></button>
        <button type="button" class="app-btn" data-eq="litmus"><strong>Giấy quỳ tím 3D</strong><span>Nhúng dung dịch hoặc thử khí ẩm</span></button>
        <button type="button" class="app-btn" data-eq="splint"><strong>Que đóm thử khí 3D</strong><span>Nhận biết O₂, H₂, CO₂, khí cháy</span></button>
        <button type="button" class="app-btn" data-eq="galvanic"><strong>Pin điện hóa + Cầu muối</strong><span>Đo suất ĐĐ 8 cặp kim loại (Nernst)</span></button>
        <button type="button" class="app-btn" data-eq="electrolysis"><strong>Nguồn Điện phân DC</strong><span>Điện phân dung dịch muối/axit</span></button>
      </div>
    </div>
  `);
  document.getElementById('app-vessels').onclick = e => {
    const btn = e.target.closest('button[data-kind]');
    if (!btn) return;
    if (bench.vessels.length >= 12) {
      bench.log('Bàn đang có từ 12 bình trở lên — bạn có thể chuyển góc Trên 90° để bố trí gọn và giữ 60 FPS.', true);
    }
    const kind = btn.dataset.kind;
    const v = bench.addVessel(kind, {name: `${VESSEL_SPECS[kind].label.split(' ')[0]} #${bench.vessels.length + 1}`});
    bench.selectedId = v.id;
    document.getElementById('dialog').close();
    onAdded();
  };
  document.getElementById('app-equip').onclick = e => {
    const btn = e.target.closest('button[data-eq]');
    if (!btn) return;
    const eq = btn.dataset.eq;
    const v = bench.selected || bench.vessels[0];
    if (eq === 'funnel' && v) {
      bench.toggleFunnel(v.id);
    } else if (eq === 'lamp') {
      bench.addLamp({x: v ? v.x : 0, z: v ? v.z : 0, lit: true});
      bench.log('Đã đặt và châm lửa Đèn cồn 3D.');
    } else if (eq === 'thermometer' && v) {
      bench.sensors.thermometerId = bench.sensors.thermometerId === v.id ? null : v.id;
    } else if (eq === 'ph-meter' && v) {
      bench.sensors.phMeterId = bench.sensors.phMeterId === v.id ? null : v.id;
    } else if (eq === 'balance' && v) {
      bench.sensors.balanceId = bench.sensors.balanceId === v.id ? null : v.id;
      bench.sensors.balanceTareG = 0;
    } else if (eq === 'litmus' && v) {
      bench.testWithLitmusPaper(v.id);
    } else if (eq === 'splint' && v) {
      bench.testGasWithSplint(v.id);
    } else if (eq === 'galvanic' || eq === 'electrolysis') {
      bench.electro.enabled = true;
      bench.electro.mode = eq;
      bench.electro.leftId = bench.vessels[0]?.id || null;
      bench.electro.rightId = bench.vessels[1]?.id || null;
      bench.electro.bridge = eq === 'galvanic';
      bench.electro.electrodes = true;
    }
    document.getElementById('dialog').close();
    onAdded();
  };
}

// 3. Searchable 198-Reaction Encyclopedia Modal with 1-Click "Thử trên bàn 3D"!
export function openEncyclopediaModal(dialog, bench, onSpawnReaction) {
  dialog(`Bách khoa ${REACTIONS.length} phản ứng hóa học (SymPy đã kiểm chứng)`, `
    <div class="sb-modal">
      <div class="sb-toolbar">
        <input id="rxn-search" type="search" placeholder="Tìm phương trình, chất, kết tủa, khí (VD: AgCl, KMnO4, tráng bạc, PbI2...)" autocomplete="off">
      </div>
      <div class="sb-chips" id="rxn-cats">${Object.entries(RXN_CAT_LABELS).map(([k, l]) => `<button type="button" data-c="${k}" ${k === 'all' ? 'aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>
      <div id="rxn-count" class="muted" style="margin:6px 0;font-size:13px"></div>
      <div class="rxn-list" id="rxn-list"></div>
    </div>
  `);
  const searchEl = document.getElementById('rxn-search');
  const catsEl = document.getElementById('rxn-cats');
  const listEl = document.getElementById('rxn-list');
  const countEl = document.getElementById('rxn-count');
  let activeCat = 'all';

  const render = () => {
    const q = searchEl.value.trim().toLowerCase();
    const list = REACTIONS.filter(r => {
      if (activeCat !== 'all' && r.cat !== activeCat) return false;
      if (!q) return true;
      return r.id.includes(q) || r.eq.toLowerCase().includes(q) || r.vi.toLowerCase().includes(q) || r.obs.toLowerCase().includes(q) || Object.keys(r.r).some(k => k.toLowerCase().includes(q));
    });
    countEl.textContent = `Hiển thị ${list.length} / ${REACTIONS.length} phản ứng`;
    listEl.innerHTML = list.map(r => {
      const condTxt = r.cond.length ? r.cond.join(', ') : 'Điều kiện thường';
      const stLabel = r.st === 'verified' ? 'SymPy cân bằng' : 'Mô hình minh họa';
      return `<article class="rxn-item">
        <div class="rxn-top">
          <span class="badge">${r.id}</span>
          <span class="badge ${r.st === 'verified' ? 'ok' : 'warn'}">${stLabel}</span>
          <span class="badge">${esc(condTxt)}</span>
          ${r.haz ? `<span class="badge danger">Cảnh báo: ${esc(r.haz)}</span>` : ''}
        </div>
        <div class="rxn-eq">${esc(r.eq)}</div>
        <div class="rxn-title"><strong>${esc(r.vi)}</strong> — ${esc(r.obs)}</div>
        <div class="rxn-foot">
          <small>${esc(r.lim)}</small>
          <button type="button" class="mini-act" data-try="${r.id}">Thử trên bàn 3D</button>
        </div>
      </article>`;
    }).join('') || '<p class="muted">Không có phản ứng khớp từ khóa.</p>';
  };

  catsEl.onclick = e => {
    const btn = e.target.closest('button[data-c]');
    if (!btn) return;
    activeCat = btn.dataset.c;
    for (const b of catsEl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    render();
  };
  searchEl.oninput = render;
  listEl.onclick = e => {
    const btn = e.target.closest('button[data-try]');
    if (!btn) return;
    const rxn = REACTIONS.find(r => r.id === btn.dataset.try);
    if (!rxn) return;
    document.getElementById('dialog').close();
    onSpawnReaction(rxn);
  };
  render();
  searchEl.focus();
}

// 4. Optional Guided Presets & Classic 28 Templates Chooser Modal
export function openPresetsModal(dialog, currentMode, currentTsaId, currentTplId, callbacks) {
  dialog('Thí nghiệm mẫu & Hướng dẫn (Tùy chọn)', `
    <div class="sb-modal">
      <div class="sb-mode-banner">
        <span>Chế độ chính là <strong>Bàn Tự Do 3D (Sandbox)</strong>. Các bài mẫu dưới đây hoàn toàn tùy chọn và có thể thay đổi tự do bất cứ lúc nào.</span>
        <button type="button" id="go-sandbox" class="mini-act">Về Bàn Tự Do 3D</button>
      </div>
      <h3>8 bài định lượng TSA (Có dự đoán & đường cong chuẩn)</h3>
      <div id="menu" class="preset-grid">
        ${Object.entries(activities).map(([id, p]) => `<button type="button" data-id="${id}" data-tsa="${id}" ${currentMode === 'guided' && currentTsaId === id ? 'aria-current="true"' : ''}>${icon(p.icon)}<span>${esc(p.short)}</span></button>`).join('')}
      </div>
      <h3 style="margin-top:16px">${TEMPLATES.length} thí nghiệm mẫu (2D &amp; Polymer · Mở thẳng trên bàn 3D Sandbox)</h3>
      <div class="sb-chips" id="tpl-cats">${Object.entries(TPL_CAT_LABELS).map(([k, l]) => `<button type="button" data-tc="${k}" ${k === 'all' ? 'aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>
      <div class="tpl-grid" id="tpl-list"></div>
      <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" id="gallery" class="line-btn">${icon('cube')} Xem 21 mô hình 3D</button>
        <a class="line-btn" href="../../phong-thi-nghiem-hoa-hoc-ao.html">Mở phòng Hóa 2D cũ ↗</a>
      </div>
    </div>
  `);

  document.getElementById('go-sandbox').onclick = () => {
    document.getElementById('dialog').close();
    callbacks.onSandbox();
  };
  document.getElementById('menu').onclick = e => {
    const btn = e.target.closest('button[data-tsa]');
    if (!btn) return;
    document.getElementById('dialog').close();
    callbacks.onTsa(btn.dataset.tsa);
  };
  document.getElementById('gallery').onclick = () => callbacks.onGallery();

  const tplList = document.getElementById('tpl-list');
  const tplCats = document.getElementById('tpl-cats');
  let activeCat = 'all';
  const renderTpls = () => {
    const items = TEMPLATES.filter(t => activeCat === 'all' || t.cat === activeCat);
    tplList.innerHTML = items.map(t => `
      <button type="button" class="tpl-card" data-tpl="${t.id}" ${currentTplId === t.id ? 'aria-current="true"' : ''}>
        <strong>${esc(t.vi)}</strong>
        <code>${esc(t.eq)}</code>
        <small>${esc(t.equip)}</small>
      </button>
    `).join('');
  };
  tplCats.onclick = e => {
    const btn = e.target.closest('button[data-tc]');
    if (!btn) return;
    activeCat = btn.dataset.tc;
    for (const b of tplCats.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    renderTpls();
  };
  tplList.onclick = e => {
    const btn = e.target.closest('button[data-tpl]');
    if (!btn) return;
    document.getElementById('dialog').close();
    callbacks.onTemplate(btn.dataset.tpl);
  };
  renderTpls();
}

// 5. Save / Load Bench Layouts + Export Report Modal
export function openSaveLoadModal(dialog, bench, onLoaded) {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { saved = []; }
  dialog('Lưu & Mở lại bố trí bàn thí nghiệm', `
    <div class="sb-modal">
      <div class="sb-toolbar">
        <input id="save-name" type="text" placeholder="Tên bố trí (VD: Chuẩn độ CH3COOH + NaOH)" value="Bố trí ${new Date().toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'})}">
        <button type="button" id="do-save" class="mini-act">Lưu vào máy</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
        <button type="button" id="do-export-json" class="line-btn">Tải tệp JSON bố trí</button>
        <label class="line-btn" style="cursor:pointer">Nạp tệp JSON<input id="do-import-json" type="file" accept=".json,application/json" hidden></label>
        <button type="button" id="do-export-md" class="line-btn">Xuất báo cáo (.md)</button>
      </div>
      <h3>Bố trí đã lưu trên trình duyệt</h3>
      <div id="saved-list" class="rxn-list"></div>
    </div>
  `);
  const listEl = document.getElementById('saved-list');
  const renderSaved = () => {
    listEl.innerHTML = saved.map((s, idx) => `
      <div class="rxn-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <div><strong>${esc(s.name)}</strong><br><small class="muted">${s.vesselCount} bình · ${esc(s.date)}</small></div>
        <div style="display:flex;gap:6px">
          <button type="button" class="mini-act" data-load="${idx}">Mở lại</button>
          <button type="button" class="mini-line" data-del="${idx}">Xóa</button>
        </div>
      </div>
    `).join('') || '<p class="muted">Chưa có bố trí nào được lưu.</p>';
  };
  document.getElementById('do-save').onclick = () => {
    const name = document.getElementById('save-name').value.trim() || 'Bố trí chưa đặt tên';
    saved.unshift({name, date: new Date().toLocaleString('vi-VN'), vesselCount: bench.vessels.length, payload: bench.serialize()});
    saved = saved.slice(0, 12);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch {}
    renderSaved();
  };
  listEl.onclick = e => {
    const loadBtn = e.target.closest('button[data-load]');
    const delBtn = e.target.closest('button[data-del]');
    if (loadBtn) {
      bench.deserialize(saved[Number(loadBtn.dataset.load)].payload);
      document.getElementById('dialog').close();
      onLoaded();
    } else if (delBtn) {
      saved.splice(Number(delBtn.dataset.del), 1);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch {}
      renderSaved();
    }
  };
  const downloadText = (filename, content, mime) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], {type: mime}));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  document.getElementById('do-export-json').onclick = () => downloadText('ban-thi-nghiem-3d.json', bench.serialize(), 'application/json');
  document.getElementById('do-export-md').onclick = () => downloadText('bao-cao-hoa-3d.md', bench.exportReportMarkdown(), 'text/markdown;charset=utf-8');
  document.getElementById('do-import-json').onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      bench.deserialize(await file.text());
      document.getElementById('dialog').close();
      onLoaded();
    } catch (err) {
      alert('Không đọc được tệp JSON: ' + err.message);
    }
  };
  renderSaved();
}

// 6. Live SVG Plot for Sandbox Mode with optional A/B Factor Comparison Overlay!
export function plotSandbox(svg, vessel, metric, comparison) {
  const cfg = {
    ph: {min: 0, max: 14, ticks: [0, 3.5, 7, 10.5, 14], field: 'ph', label: 'pH'},
    temp: {min: 0, max: 120, ticks: [0, 30, 60, 90, 120], field: 'temp', label: 'Nhiệt độ (°C)'},
    solidMg: {min: 0, max: 500, ticks: [0, 125, 250, 375, 500], field: 'solidMg', label: 'Chất rắn (mg)'},
    gasMmol: {min: 0, max: 20, ticks: [0, 5, 10, 15, 20], field: 'gasMmol', label: 'Khí sinh ra (mmol)'},
  }[metric] || {min: 0, max: 14, ticks: [0, 3.5, 7, 10.5, 14], field: 'ph', label: 'pH'};

  const hist = (vessel?.history || []).filter(p => p[cfg.field] !== null && Number.isFinite(p[cfg.field]));
  const compHist = (comparison?.history || []).filter(p => p[cfg.field] !== null && Number.isFinite(p[cfg.field]));

  let maxY = cfg.max;
  if (metric === 'temp' || metric === 'solidMg' || metric === 'gasMmol') {
    const peak = Math.max(...hist.map(p => p[cfg.field]), ...compHist.map(p => p[cfg.field]), cfg.max * 0.25);
    if (peak > cfg.max) maxY = Math.ceil(peak / 50) * 50;
  }
  const ticks = metric === 'ph' ? cfg.ticks : [0, maxY * 0.25, maxY * 0.5, maxY * 0.75, maxY].map(v => Math.round(v * 10) / 10);

  const maxT = Math.max(10, ...hist.map(p => p.t), ...compHist.map(p => p.t));
  const X = t => 34 + Math.min(1, t / maxT) * 290;
  const Y = y => 137 - (Math.max(cfg.min, Math.min(maxY, y)) - cfg.min) * 123 / (maxY - cfg.min);

  let g = '<defs><linearGradient id="sbArea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".01"/></linearGradient></defs>';
  for (const tk of ticks) {
    const hy = Y(tk);
    g += `<path class="grid" d="M34 ${hy}H324"/><text text-anchor="end" x="28" y="${hy + 3}">${String(tk).replace('.', ',')}</text>`;
  }
  for (let i = 0; i <= 4; i++) {
    const tv = Math.round((maxT * i / 4) * 10) / 10;
    g += `<text x="${X(tv)}" y="155" text-anchor="middle">${String(tv).replace('.', ',')}s</text>`;
  }
  g += '<path d="M34 14V137H324" fill="none" stroke="var(--faint)" stroke-opacity=".55"/>';

  // Comparison Run A (dashed orange line)
  if (compHist.length > 0) {
    const cd = compHist.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p[cfg.field]).toFixed(1)).join(' ');
    g += `<path d="${cd}" stroke="#ffaa4c" stroke-width="2" stroke-dasharray="5 3" fill="none"/>`;
  }
  // Current Run B (solid accent line + area)
  if (hist.length > 0) {
    const d = hist.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p[cfg.field]).toFixed(1)).join(' ');
    const last = hist.at(-1);
    const lx = X(last.t), ly = Y(last[cfg.field]);
    g += `<path d="${d} L${lx} 137 L${X(hist[0].t)} 137Z" fill="url(#sbArea)"/>`;
    g += `<path d="${d}" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" fill="none"/>`;
    g += `<circle cx="${lx}" cy="${ly}" r="7" fill="var(--accent)" opacity=".2"/><circle cx="${lx}" cy="${ly}" r="3.8" fill="var(--accent)"/>`;
  }
  svg.innerHTML = g;
}

// Helper to spawn any of the 198 reactions cleanly onto the 3D Sandbox bench!
export function spawnReactionOnBench(bench, rxn) {
  bench.clearAll();
  const keys = Object.keys(rxn.r);
  if (rxn.cat === 'flame') {
    const lamp = bench.addLamp({x: -0.06, z: 0, lit: true});
    const chem = keys[0];
    const v = bench.addVessel('tube-20', {name: `Mẫu ${SPECIES[chem]?.formula || chem}`, x: 0.06, z: 0});
    bench.addReagent(v.id, chem, {ml: 10, grams: 1, molarity: 0.5});
    bench.selectedId = v.id;
    bench.triggerFlameTest(v.id, lamp.id);
    return;
  }
  if (rxn.galv) {
    const lv = bench.addVessel('beaker-250', {name: `Anot ${rxn.galv.anode}`, x: -0.072, z: 0});
    const rv = bench.addVessel('beaker-250', {name: `Catot ${rxn.galv.cathode}`, x: 0.072, z: 0});
    bench.addReagent(lv.id, rxn.galv.anIon, {ml: 100, molarity: 1.0});
    bench.addReagent(rv.id, rxn.galv.catIon, {ml: 100, molarity: 1.0});
    bench.electro = {enabled: true, mode: 'galvanic', leftId: lv.id, rightId: rv.id, bridge: true, electrodes: true, emf: null, rxn: null, reason: ''};
    bench.selectedId = rv.id;
    bench.step(0.016);
    return;
  }
  if (rxn.cond.includes('electrolysis')) {
    const cell = bench.addVessel('beaker-250', {name: 'Bình điện phân', x: 0, z: 0});
    for (const k of keys) {
      if (k === 'H2O') bench.addReagent(cell.id, 'H2O', {ml: 100});
      else bench.addReagent(cell.id, k, {ml: 80, molarity: 0.5, grams: 3});
    }
    for (const cId of rxn.catl || []) bench.addReagent(cell.id, cId, {ml: 10, molarity: 0.5});
    bench.electro = {enabled: true, mode: 'electrolysis', leftId: cell.id, rightId: null, bridge: false, electrodes: true, emf: null, rxn: null, reason: ''};
    bench.selectedId = cell.id;
    bench.step(0.05);
    return;
  }

  // General reaction: put main reactant(s) in vessel B, pouring reactant in vessel A (or all in B if thermal decomposition!)
  const nonWater = keys.filter(k => k !== 'H2O');
  const needsHeat = rxn.cond.includes('heat');
  if (nonWater.length === 1) {
    const v = bench.addVessel(rxn.aq ? 'beaker-250' : 'tube-20', {name: 'Bình phản ứng', x: 0, z: 0});
    if (rxn.aq) bench.addReagent(v.id, 'H2O', {ml: 60});
    bench.addReagent(v.id, nonWater[0], {ml: 40, molarity: 0.5, grams: 3});
    for (const cId of rxn.catl || []) bench.addReagent(v.id, cId, {ml: 10, molarity: 0.5, grams: 0.5});
    if (needsHeat) bench.addLamp({x: 0, z: 0, lit: true});
    bench.selectedId = v.id;
    bench.step(0.05);
    return;
  }

  const vA = bench.addVessel('beaker-250', {name: `Cốc A (${SPECIES[nonWater[0]]?.formula || nonWater[0]})`, x: -0.078, z: 0});
  const vB = bench.addVessel('erlenmeyer-250', {name: `Bình B (${SPECIES[nonWater[1]]?.formula || nonWater[1]})`, x: 0.078, z: 0});
  const addSmart = (v, k) => {
    const sp = SPECIES[k];
    if (!sp) return;
    if (sp.state === 's') bench.addReagent(v.id, k, {grams: 2.5});
    else if (sp.state === 'g') bench.addReagent(v.id, k, {moles: 0.03});
    else bench.addReagent(v.id, k, {ml: 50, molarity: 0.5});
  };
  addSmart(vA, nonWater[0]);
  for (let i = 1; i < nonWater.length; i++) addSmart(vB, nonWater[i]);
  if (rxn.aq && vB.ml <= 0) bench.addReagent(vB.id, 'H2O', {ml: 60});
  for (const cId of rxn.catl || []) addSmart(vB, cId);
  if (needsHeat) bench.addLamp({x: vB.x, z: vB.z, lit: true});
  bench.selectedId = vB.id;
  bench.log(`Đã chuẩn bị ${rxn.eq} — kéo Cốc A sang Bình B (hoặc bấm Rót) để thực hiện!`);
}
