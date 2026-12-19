import {mountHeader, bookmark} from '../lab.mjs';
import {initializeControls, paintControls} from './controls.mjs';
import {World} from './world.mjs';
import {SandboxWorld} from './sandbox-world.mjs';
import {MicroSimulator} from './micro.mjs';
import {Bench, activities, fmt} from './protocols.mjs';
import {icon, plot} from './graphics.mjs';
import {reactions} from '../chem/engine.mjs';
import {
  SandboxBench, SPECIES, REACTIONS, TEMPLATES, ION_STYLE, computeOptics, getMicroSnapshot,
} from '../chem/sandbox.mjs';
import {
  openChemicalModal, openApparatusModal, openEncyclopediaModal,
  openPresetsModal, openSaveLoadModal, plotSandbox, spawnReactionOnBench,
} from './sandbox-ui.mjs';
import {showGallery} from './gallery.mjs';

const $ = id => document.getElementById(id);
const text = (id, t) => { const el = $(id); if (el && el.textContent !== t) el.textContent = t; };
const pressed = (id, v) => $(id)?.setAttribute('aria-pressed', String(v));
const setIcon = (id, name, label) => {
  const button = $(id);
  if (!button || button.dataset.icon === name) return;
  button.innerHTML = icon(name);
  button.dataset.icon = name;
  button.title = label;
  button.setAttribute('aria-label', label);
};

mountHeader('library');
bookmark($('pin'), 'SIM-CHEM-001', 'Phòng Hóa học 3D');
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

const CHEM_TOTAL = Object.values(SPECIES).filter(s => s.sel).length;
const RXN_TOTAL = REACTIONS.length;
const TPL_TOTAL = TEMPLATES.length + Object.keys(activities).length;
const syncStaticCounts = () => {
  text('enc-btn-txt', `${RXN_TOTAL} Phản ứng`);
  text('chem-btn-txt', `Hóa chất (${CHEM_TOTAL})`);
  text('choose-label', `Bài mẫu (${TPL_TOTAL})`);
  text('family', `Sandbox tự do · ${CHEM_TOTAL} hóa chất · ${RXN_TOTAL} phản ứng`);
  text('foot-summary', `Mô phỏng học tập TSA · ${CHEM_TOTAL} hóa chất, 21 gói 3D Blender (7 dạng rắn + sợi/màng polymer) & ${RXN_TOTAL} phản ứng kiểm chứng SymPy · Không dùng làm hướng dẫn thực hành.`);
};
syncStaticCounts();

let mode = 'sandbox'; // 'sandbox' (PRIMARY) | 'guided' (optional 8 TSA labs)
let bench = new SandboxBench();
let b = null; // guided Bench instance
let world = null;
let sbWorld = null;
let microSim = null;

let microscopic = false, active = false, loading = true;
let selectedChoice = -1, observed = false, plotKey = '', sbPlotKey = '';
let lastPaint = 0, lastTime = 0, frame = 0, avg = 0, low = 0, lastActive = 0;
let sbMetric = 'ph';

const changed = () => { lastActive = performance.now(); active = true; };

function setLoading(state) {
  loading = state;
  $('choose').disabled = state;
  for (const el of document.querySelectorAll('#lab .console,#lab .panel,#lab .float')) el.inert = state;
}
setLoading(true);

function fail(e) {
  setLoading(true);
  if (e?.message === 'Không có WebGL 2') console.warn(e.message);
  else console.error(e);
  $('boot').hidden = false;
  $('boot').querySelector('.spin').hidden = true;
  $('boot').querySelector('b').textContent = 'Không thể tải bàn 3D. Thử tải lại trang hoặc dùng phòng 2D.';
}

function dialog(title, html) {
  text('dtitle', title);
  $('dialog-body').innerHTML = html;
  $('dialog').showModal();
  $('dialog').scrollTop = 0;
}
$('close').onclick = () => $('dialog').close();
$('dialog').addEventListener('click', event => {
  if (event.target === $('dialog') && event.target !== event.currentTarget.firstElementChild) {
    const r = $('dialog').getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) $('dialog').close();
  }
});

// Convert Guided Bench state into MicroSimulator snapshot so BOTH modes share the rich synchronized micro engine!
function guidedMicroSnapshot(gb) {
  const {aq, solid, gas} = gb.b;
  const ions = [], molecules = [], solids = [], gases = [];
  const pushIon = (sym, moles) => {
    if (!(moles > 1e-12)) return;
    const st = ION_STYLE[sym] || [0, '#9bd8ff', 0.85];
    ions.push({symbol: sym, moles, charge: st[0], color: st[1], radius: st[2]});
  };
  if (gb.id === 'cell') {
    pushIon('Cu²⁺', aq.CuSO4); pushIon('SO₄²⁻', aq.CuSO4);
  } else if (gb.id === 'precip') {
    pushIon('Ag⁺', aq.AgNO3); pushIon('Cl⁻', aq.NaCl);
    pushIon('Na⁺', (aq.NaCl || 0) + (aq.NaNO3 || 0)); pushIon('NO₃⁻', (aq.AgNO3 || 0) + (aq.NaNO3 || 0));
    if (solid.AgCl > 1e-12) solids.push({id: 'AgCl', formula: 'AgCl', moles: solid.AgCl, color: '#f2f5f9', settled: gb.settled});
  } else if (gb.id === 'gas') {
    pushIon('H⁺', aq.HCl); pushIon('HCO₃⁻', aq.NaHCO3);
    pushIon('Cl⁻', (aq.HCl || 0) + (aq.NaCl || 0)); pushIon('Na⁺', (aq.NaHCO3 || 0) + (aq.NaCl || 0));
    if (gas.CO2 > 1e-12) gases.push({id: 'CO2', formula: 'CO₂', moles: gas.CO2, color: '#e6f6ff'});
  } else if (gb.id === 'dye') {
    if (aq.dye > 1e-12) molecules.push({id: 'dye', formula: 'Chất màu', moles: aq.dye, color: '#be98ff', phase: 'aq'});
  } else {
    pushIon('H⁺', aq.HCl); pushIon('OH⁻', aq.NaOH);
    pushIon('Cl⁻', (aq.HCl || 0) + (aq.NaCl || 0)); pushIon('Na⁺', (aq.NaOH || 0) + (aq.NaCl || 0));
    if (gb.b.formedWater > 1e-12) molecules.push({id: 'H2O_new', formula: 'H₂O', moles: gb.b.formedWater, color: '#d8f3ff', phase: 'aq'});
    if (solid.NaCl > 1e-12) solids.push({id: 'NaCl', formula: 'NaCl', moles: solid.NaCl, color: '#f4f8fc', settled: gb.settled});
  }
  return {
    vesselId: 'B',
    vesselName: 'Bình B (' + gb.spec.short + ')',
    ml: gb.b.ml,
    temp: gb.b.temp,
    ph: gb.display?.ph ?? null,
    stir: gb.stir,
    unmixed: gb.unmixed,
    hasWater: gb.b.ml > 0,
    ions, molecules, solids, gases,
    recentEvent: null,
  };
}

function setGuidedVisibility(show) {
  if (!world) return;
  world.objects.visible = show;
  world.fx.group.visible = show;
  world.stream.body.visible = show && world.stream.body.visible;
  world.spray.mesh.visible = show;
  world.rod.visible = show && world.rod.visible;
  $('label-a').hidden = !show;
  $('label-b').hidden = !show;
  $('guided-console').hidden = !show;
  $('prediction-card').hidden = !show;
  $('sandbox-console').hidden = show;
  $('sb-inventory-wrap').hidden = show;
  $('sb-log-wrap').hidden = show;
  $('sb-vessel-sel').hidden = show;
  $('sb-metric-sel').hidden = show;
  $('sb-compare').hidden = show;
  $('sb-status-row').hidden = show;
  $('sb-status-msg').hidden = show;
  $('mass-metric').hidden = show;
  $('metrics-grid').classList.toggle('guided-3', show);
  if ($('cam-dock')) $('cam-dock').hidden = show || microscopic;
  if (show) { $('electro-readout').hidden = true; $('compare-legend').hidden = true; }
}

function view(m) {
  microscopic = m;
  $('microview').hidden = !m;
  pressed('macro', !m);
  pressed('micro', m);
  $('zoom').disabled = m;
  $('cam-reset').disabled = m;
  if ($('cam-dock')) $('cam-dock').hidden = m || mode !== 'sandbox';
  if (mode === 'guided') {
    for (const id of ['a', 'b']) $('label-' + id).style.visibility = m ? 'hidden' : '';
  } else {
    $('vlabels').style.visibility = m ? 'hidden' : '';
  }
  changed();
}
$('micro').onclick = () => view(true);
$('macro').onclick = () => view(false);

// Micro Controls (Pause, Slow-mo, Zoom, Water toggle)
const microSpeeds = [1, 0.5, 0.25, 0.1];
$('micro-pause').onclick = () => {
  if (!microSim) return;
  microSim.paused = !microSim.paused;
  $('micro-pause').textContent = microSim.paused ? 'Tiếp tục' : 'Tạm dừng';
  pressed('micro-pause', microSim.paused);
  changed();
};
$('micro-slow').onclick = () => {
  if (!microSim) return;
  const idx = (microSpeeds.indexOf(microSim.slowMo) + 1) % microSpeeds.length;
  microSim.slowMo = microSpeeds[idx];
  $('micro-slow').textContent = String(microSim.slowMo).replace('.', ',') + '×';
  changed();
};
$('micro-zoom').oninput = () => {
  if (!microSim) return;
  microSim.zoom = Number($('micro-zoom').value) || 1;
  changed();
};
$('micro-water').onclick = () => {
  if (!microSim) return;
  microSim.showWater = !microSim.showWater;
  pressed('micro-water', microSim.showWater);
  $('micro-water').textContent = microSim.showWater ? 'Hiện H₂O' : 'Ẩn H₂O';
  changed();
};
$('micro-align').onclick = () => {
  if (!microSim) return;
  microSim.alignFibers = !microSim.alignFibers;
  pressed('micro-align', microSim.alignFibers);
  $('micro-align').textContent = microSim.alignFibers ? 'Xếp sợi' : 'Ngẫu nhiên';
  changed();
};

// Mobile Portrait ↔ Landscape adaptive layout (zero reload, preserves 100% of experiment state!)
let autoCollapsedForLandscape = false;
let userToggledPanelInLandscape = false;
function syncViewportLayout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const isLandMobile = vw > vh && vh <= 560;
  const isPortMobile = vw <= 640 && vh > vw;
  document.body.classList.toggle('landscape-mobile', isLandMobile);
  document.body.classList.toggle('portrait-mobile', isPortMobile);
  if (isLandMobile && !autoCollapsedForLandscape && !userToggledPanelInLandscape) {
    autoCollapsedForLandscape = true;
    document.body.classList.add('panel-collapsed');
    pressed('toggle-panel', true);
    document.body.classList.add('console-collapsed');
    pressed('toggle-console', true);
  } else if (!isLandMobile && autoCollapsedForLandscape) {
    autoCollapsedForLandscape = false;
    userToggledPanelInLandscape = false;
    document.body.classList.remove('panel-collapsed');
    pressed('toggle-panel', false);
    document.body.classList.remove('console-collapsed');
    pressed('toggle-console', false);
  }
  world?.size();
  if (mode === 'sandbox' && sbWorld) {
    sbWorld.updateCamera(0.016);
  }
  if (microscopic && microSim) {
    const snap = mode === 'sandbox' ? (bench.selected ? getMicroSnapshot(bench.selected) : null) : (b ? guidedMicroSnapshot(b) : null);
    if (snap) microSim.stepAndRender(snap, 0);
  }
  changed();
}
window.addEventListener('resize', () => { syncViewportLayout(); });
window.addEventListener('orientationchange', () => {
  syncViewportLayout();
  requestAnimationFrame(syncViewportLayout);
  setTimeout(syncViewportLayout, 180);
});
screen.orientation?.addEventListener?.('change', () => {
  syncViewportLayout();
  setTimeout(syncViewportLayout, 140);
});
window.visualViewport?.addEventListener?.('resize', () => {
  syncViewportLayout();
});

// Draggable splitter handles to resize the 3D practice area dynamically on desktop
const wsResizer = $('ws-resizer');
if (wsResizer) {
  let wsDrag = null;
  wsResizer.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    wsResizer.setPointerCapture(e.pointerId);
    wsResizer.classList.add('dragging');
    wsDrag = {startX: e.clientX, startPanelW: $('workspace').querySelector('.panel').getBoundingClientRect().width};
  };
  wsResizer.onpointermove = e => {
    if (!wsDrag) return;
    const nw = Math.max(270, Math.min(540, Math.round(wsDrag.startPanelW - (e.clientX - wsDrag.startX))));
    document.documentElement.style.setProperty('--panel-w', `${nw}px`);
    world?.size();
    changed();
  };
  wsResizer.onpointerup = wsResizer.onpointercancel = () => {
    wsDrag = null;
    wsResizer.classList.remove('dragging');
    world?.size();
  };
}
const vpResizer = $('vp-resizer');
if (vpResizer) {
  let vpDrag = null;
  vpResizer.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    vpResizer.setPointerCapture(e.pointerId);
    vpResizer.classList.add('dragging');
    vpDrag = {startY: e.clientY, startH: $('viewport').getBoundingClientRect().height};
  };
  vpResizer.onpointermove = e => {
    if (!vpDrag) return;
    const nh = Math.max(300, Math.min(Math.round(window.innerHeight * 0.9), Math.round(vpDrag.startH + (e.clientY - vpDrag.startY))));
    document.documentElement.style.setProperty('--vp-h', `${nh}px`);
    world?.size();
    changed();
  };
  vpResizer.onpointerup = vpResizer.onpointercancel = () => {
    vpDrag = null;
    vpResizer.classList.remove('dragging');
    world?.size();
  };
}

function syncCameraUi() {
  if (!sbWorld) return;
  for (const btn of document.querySelectorAll('#cam-dock button[data-cam]')) {
    const activeCam = (btn.dataset.cam === 'close' && sbWorld.focusMode === 'selected') ||
      (sbWorld.focusMode !== 'selected' && btn.dataset.cam === sbWorld.camPreset);
    btn.setAttribute('aria-pressed', String(activeCam));
  }
  for (const btn of document.querySelectorAll('#cam-dock button[data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === sbWorld.interactMode));
  }
  document.body.classList.toggle('interact-pan', sbWorld.interactMode === 'pan');
  document.body.classList.toggle('interact-orbit', sbWorld.interactMode === 'orbit');
  const close = sbWorld.focusMode === 'selected';
  pressed('zoom', close);
  setIcon('zoom', close ? 'less' : 'zoom', close ? 'Toàn cảnh' : 'Xem cận bình chọn');
}

for (const btn of document.querySelectorAll('#cam-dock button[data-cam]')) {
  btn.onclick = () => {
    if (mode !== 'sandbox' || !sbWorld) return;
    sbWorld.setCameraPreset(btn.dataset.cam);
    syncCameraUi();
    changed();
  };
}
for (const btn of document.querySelectorAll('#cam-dock button[data-mode]')) {
  btn.onclick = () => {
    if (mode !== 'sandbox' || !sbWorld) return;
    sbWorld.setInteractMode(btn.dataset.mode);
    syncCameraUi();
    changed();
  };
}
$('cam-pan-l').onclick = () => { if (mode === 'sandbox' && sbWorld) { sbWorld.panBy(-0.08, 0); syncCameraUi(); changed(); } };
$('cam-pan-r').onclick = () => { if (mode === 'sandbox' && sbWorld) { sbWorld.panBy(0.08, 0); syncCameraUi(); changed(); } };
$('cam-zoom-in').onclick = () => { if (mode === 'sandbox' && sbWorld) { sbWorld.zoomBy(1.18); changed(); } };
$('cam-zoom-out').onclick = () => { if (mode === 'sandbox' && sbWorld) { sbWorld.zoomBy(0.84); changed(); } };

$('toggle-panel').onclick = () => {
  if (document.body.classList.contains('landscape-mobile')) userToggledPanelInLandscape = true;
  const on = document.body.classList.toggle('panel-collapsed');
  pressed('toggle-panel', on);
  $('toggle-panel').title = on ? 'Hiện bảng thông số' : 'Ẩn bảng thông số';
  $('toggle-panel').setAttribute('aria-label', $('toggle-panel').title);
  world?.size();
  changed();
};
$('toggle-console').onclick = () => {
  const on = document.body.classList.toggle('console-collapsed');
  pressed('toggle-console', on);
  $('toggle-console').title = on ? 'Mở rộng thanh công cụ' : 'Thu gọn thanh công cụ';
  $('toggle-console').setAttribute('aria-label', $('toggle-console').title);
  world?.size();
  changed();
};
$('wide').onclick = () => {
  const on = document.body.classList.toggle('wide');
  pressed('wide', on);
  $('wide').title = on ? 'Thu gọn bàn' : 'Mở rộng bàn làm việc';
  $('wide').setAttribute('aria-label', $('wide').title);
  world?.size();
  changed();
};
$('fullscreen').onclick = async () => {
  const docEl = document.documentElement;
  const activeFs = Boolean(document.fullscreenElement) || document.body.classList.contains('fullscreen-mode');
  if (activeFs) {
    document.body.classList.remove('fullscreen-mode');
    pressed('fullscreen', false);
    if (document.fullscreenElement && document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch {}
    }
  } else {
    document.body.classList.add('fullscreen-mode');
    pressed('fullscreen', true);
    if (docEl.requestFullscreen) {
      try { await docEl.requestFullscreen(); } catch {}
    }
    if (window.innerWidth <= 920 && screen.orientation?.lock) {
      try { await screen.orientation.lock('landscape'); } catch {}
    }
  }
  world?.size();
  changed();
};
document.addEventListener('fullscreenchange', () => {
  const isFs = Boolean(document.fullscreenElement);
  document.body.classList.toggle('fullscreen-mode', isFs);
  pressed('fullscreen', isFs);
  world?.size();
  changed();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('dialog').open) {
    if (document.body.classList.contains('fullscreen-mode') && !document.fullscreenElement) {
      document.body.classList.remove('fullscreen-mode');
      pressed('fullscreen', false);
      world?.size();
      changed();
    } else if (document.body.classList.contains('wide')) {
      $('wide').click();
    }
  }
});
$('zoom').onclick = () => {
  if (mode === 'sandbox') {
    if (sbWorld.focusMode === 'overview') sbWorld.setCameraPreset('close');
    else sbWorld.setCameraPreset('3d');
    syncCameraUi();
  } else {
    world.view = world.view === 1 ? 1.65 : 1;
    const close = world.view !== 1;
    pressed('zoom', close);
    setIcon('zoom', close ? 'less' : 'zoom', close ? 'Toàn cảnh' : 'Xem cận cảnh');
  }
  changed();
};
$('cam-reset').onclick = () => {
  if (mode === 'sandbox') {
    sbWorld.resetCamera();
    syncCameraUi();
  } else {
    world.view = 1;
    pressed('zoom', false);
    setIcon('zoom', 'zoom', 'Xem cận cảnh');
  }
  changed();
};

// Top-bar Modals
$('btn-encyclopedia').onclick = () => {
  openEncyclopediaModal(dialog, bench, rxn => {
    enterSandbox(false);
    spawnReactionOnBench(bench, rxn);
    text('title', rxn.vi);
    $('tpl-banner').hidden = true;
    sbWorld.attach(bench, {onSelect: () => { refreshSandbox(true); changed(); }, onMutate: () => { refreshSandbox(true); changed(); }});
    refreshSandbox(true);
    changed();
  });
};
$('btn-saveload').onclick = () => {
  if (mode !== 'sandbox') enterSandbox(false);
  openSaveLoadModal(dialog, bench, () => {
    sbWorld.attach(bench, {onSelect: () => { refreshSandbox(true); changed(); }, onMutate: () => { refreshSandbox(true); changed(); }});
    refreshSandbox(true);
    changed();
  });
};
$('choose').onclick = () => {
  openPresetsModal(dialog, mode, b?.id, bench.activeTemplate?.id, {
    onSandbox: () => {
      const u = new URL(location.href); u.search = ''; history.pushState(null, '', u);
      enterSandbox(true);
    },
    onTsa: id => {
      const u = new URL(location.href); u.search = ''; u.searchParams.set('bai', id); history.pushState(null, '', u);
      openGuided(id).catch(fail);
    },
    onTemplate: tplId => {
      const u = new URL(location.href); u.search = ''; u.searchParams.set('mau', tplId); history.pushState(null, '', u);
      openTemplate(tplId);
    },
    onGallery: () => showGallery(world, dialog).catch(err => {
      console.error(err);
      text('dialog-body', 'Không tải được thư viện dụng cụ 3D.');
    }),
  });
};

$('help').onclick = () => dialog('Cách sử dụng Phòng Hóa học 3D Tự Do', `
  <h3>1. Khám phá tự do &amp; Không gian bàn rộng</h3>
  <p>Bấm <strong>Hóa chất (210)</strong> để thêm toàn bộ hóa chất thực của phòng 2D (kim loại, phi kim, axit, bazơ, muối, oxit, hữu cơ, chỉ thị, dung môi; với <strong>7 dạng chất rắn 3D Blender</strong>: đinh sắt, dây đồng, lá kim loại, than cục, tinh thể muối, bột, hạt). Bấm <strong>Dụng cụ (20)</strong> để bố trí tới 12+ dụng cụ trên bàn rộng. Bấm các nút góc trên phải để <strong>Ẩn bảng thông số</strong>, <strong>Thu gọn thanh công cụ</strong>, <strong>Mở rộng bàn</strong> hoặc <strong>Toàn màn hình</strong>.</p>
  <h3>2. Camera 360°, Góc nhìn Trên 90° &amp; Thao tác không xung đột</h3>
  <p>Thanh góc nhìn dưới khung 3D cho phép chuyển nhanh giữa <strong>3D (Phím 1)</strong>, <strong>Trên 90° (Phím 2 — lý tưởng để sắp xếp nhiều bình)</strong>, <strong>Ngang (Phím 3)</strong>, <strong>Cận (Phím 4)</strong> và <strong>Đặt lại (Phím 0)</strong>. Kéo vùng nền để xoay <strong>360° không giới hạn</strong>; giữ <strong>chuột phải/giữa</strong>, bấm nút <strong>Dịch</strong>, dùng <strong>2 ngón tay</strong> trên màn hình cảm ứng hoặc phím <strong>← → ↑ ↓ / WASD</strong> để trượt dọc bàn thí nghiệm. Chọn nút <strong>Xoay</strong> trên cảm ứng để xoay 360° mà không chạm nhầm bình.</p>
  <h3>3. Chế độ Vi mô &amp; So sánh yếu tố</h3>
  <p>Bấm <strong>Vi mô</strong> để quan sát ion, phân tử, sự điện ly, mạng tinh thể kết tủa và chuyển động nhiệt đồng bộ trực tiếp từ bình đang chọn. Bấm <strong>So sánh</strong> để ghim đường cong Lượt A và đối chiếu khi đổi nhiệt độ, nồng độ hay khuấy trộn.</p>
  <p><a href="../../phong-thi-nghiem-hoa-hoc-ao.html">Mở phòng Hóa học 2D cũ →</a></p>
`);

// =========================================================================
// SANDBOX MODE CONTROLS & REFRESH
// =========================================================================
async function enterSandbox(resetBench = false) {
  mode = 'sandbox';
  setGuidedVisibility(false);
  sbWorld.setVisible(true);
  if (resetBench || bench.vessels.length === 0) bench.resetDefaultSandbox();
  text('title', bench.activeTemplate ? bench.activeTemplate.vi : 'Bàn thí nghiệm Hóa học 3D Tự Do');
  text('family', `Sandbox tự do · ${CHEM_TOTAL} hóa chất · ${RXN_TOTAL} phản ứng`);
  document.title = 'Phòng Hóa học 3D Tự Do · TSA Interactive Lab';
  $('tpl-banner').hidden = !bench.activeTemplate;
  if (bench.activeTemplate) {
    text('tpl-title', `Bố trí mẫu tùy chọn: ${bench.activeTemplate.vi} (${bench.activeTemplate.eq})`);
    text('tpl-steps', bench.activeTemplate.steps.join(' '));
  }
  await sbWorld.attach(bench, {
    onSelect: () => { refreshSandbox(true); changed(); },
    onMutate: () => { refreshSandbox(true); changed(); },
  });
  $('boot').hidden = true;
  setLoading(false);
  sbPlotKey = '';
  refreshSandbox(true);
  changed();
}

function openTemplate(tplId) {
  mode = 'sandbox';
  setGuidedVisibility(false);
  sbWorld.setVisible(true);
  bench.loadTemplate(tplId);
  return enterSandbox(false);
}

$('tpl-dismiss').onclick = () => { $('tpl-banner').hidden = true; };

$('sb-add-chem').onclick = () => openChemicalModal(dialog, bench, () => { refreshSandbox(true); changed(); });
$('sb-add-app').onclick = () => openApparatusModal(dialog, bench, () => { refreshSandbox(true); changed(); });
$('sb-pour').onclick = () => {
  const src = bench.selected;
  const dstId = $('sb-pour-dst').value;
  if (!src) return;
  if (bench.pourMode !== 'rest' && bench.pourSourceId === bench.selected?.id) {
    bench.stopPour();
  } else if (dstId && dstId !== src.id) {
    if (src.spec.isPipette) bench.dispensePipette(src.id, dstId, src.ml);
    else bench.startPour(src.id, dstId, src.spec.isBurette ? 'valve' : 'pour', src.spec.isBurette ? 70 : 96, 'button');
  }
  refreshSandbox(true);
  changed();
};
$('sb-burette-drop').onclick = () => {
  const src = bench.selected, dstId = $('sb-pour-dst').value;
  if (src && dstId) bench.doseBurette(src.id, dstId, 0.05);
  changed();
};
$('sb-burette-1ml').onclick = () => {
  const src = bench.selected, dstId = $('sb-pour-dst').value;
  if (src && dstId) bench.doseBurette(src.id, dstId, 1.0);
  changed();
};
$('sb-pip-asp').onclick = () => {
  const pip = bench.selected, srcId = $('sb-pour-dst').value;
  if (pip?.spec.isPipette && srcId) {
    bench.aspiratePipette(pip.id, srcId, 5.0);
    refreshSandbox(true);
    changed();
  }
};
$('sb-pip-disp').onclick = () => {
  const pip = bench.selected, dstId = $('sb-pour-dst').value;
  if (pip?.spec.isPipette && dstId) {
    bench.dispensePipette(pip.id, dstId, 1.0);
    refreshSandbox(true);
    changed();
  }
};
$('sb-vol-top').onclick = () => {
  if (bench.selected?.spec.isVolumetric) {
    bench.topUpVolumetric(bench.selected.id);
    refreshSandbox(true);
    changed();
  }
};
$('sb-funnel').onclick = () => {
  if (!bench.selected) return;
  bench.toggleFunnel(bench.selected.id);
  refreshSandbox(true);
  changed();
};
$('sb-flt-wash').onclick = () => {
  if (!bench.selected) return;
  bench.washFilterResidue(bench.selected.id);
  refreshSandbox(true);
  changed();
};
$('sb-flt-rec').onclick = () => {
  if (!bench.selected) return;
  const dstId = $('sb-pour-dst').value || null;
  bench.recoverFilterResidue(bench.selected.id, dstId);
  refreshSandbox(true);
  changed();
};
$('sb-litmus').onclick = () => {
  if (!bench.selected) return;
  bench.testWithLitmusPaper(bench.selected.id);
  refreshSandbox(true);
  changed();
};
$('sb-splint').onclick = () => {
  if (!bench.selected) return;
  bench.testGasWithSplint(bench.selected.id);
  refreshSandbox(true);
  changed();
};
$('sb-rotate').onclick = () => {
  if (!bench.selected) return;
  bench.rotateVessel(bench.selected.id, 45);
  changed();
};
$('sb-tare').onclick = () => {
  bench.tareBalance();
  refreshSandbox(true);
  changed();
};
$('sb-lamp-lvl').onclick = () => {
  const lamp = bench.lamps.find(l => l.lit) || bench.lamps[0];
  if (!lamp) return;
  lamp.heatLevel = lamp.heatLevel >= 3 ? 1 : lamp.heatLevel + 1;
  refreshSandbox(true);
  changed();
};
$('sb-stir').onclick = () => { if (bench.selected) bench.stirVessel(bench.selected.id); changed(); };
$('sb-pause').onclick = () => { bench.paused = !bench.paused; refreshSandbox(true); changed(); };
$('sb-speed').onclick = () => { bench.speed = bench.speed === 1 ? 0.5 : bench.speed === 0.5 ? 0.25 : 1; refreshSandbox(true); changed(); };
$('sb-reset').onclick = () => {
  const u = new URL(location.href); u.search = ''; history.pushState(null, '', u);
  bench.resetDefaultSandbox();
  enterSandbox(false);
};
$('sb-temp').oninput = () => {
  if (!bench.selected) return;
  bench.setTemperature(bench.selected.id, Number($('sb-temp').value));
  refreshSandbox(true);
  changed();
};
$('sb-temp-auto').onclick = () => {
  if (!bench.selected) return;
  bench.setTemperature(bench.selected.id, null);
  refreshSandbox(true);
  changed();
};
$('sb-lamp').onclick = () => {
  const v = bench.selected;
  const existing = bench.lamps.find(l => v && Math.hypot(l.x - v.x, l.z - v.z) < 0.06) || bench.lamps[0];
  if (existing) {
    if (v && Math.hypot(existing.x - v.x, existing.z - v.z) >= 0.06) {
      existing.x = v.x; existing.z = v.z; existing.lit = true;
    } else {
      existing.lit = !existing.lit;
    }
  } else {
    bench.addLamp({x: v ? v.x : 0, z: v ? v.z : 0, lit: true});
  }
  refreshSandbox(true);
  changed();
};
$('sb-flame').onclick = () => {
  if (!bench.selected) return;
  if (!bench.lamps.length) bench.addLamp({x: clampX(bench.selected.x - 0.1), z: 0, lit: true});
  bench.triggerFlameTest(bench.selected.id);
  refreshSandbox(true);
  changed();
};
const clampX = x => Math.max(-0.2, Math.min(0.2, x));

$('sb-tube').onclick = () => {
  const src = bench.selected;
  const dstId = $('sb-pour-dst').value;
  if (!src) return;
  const has = bench.tubes.some(t => t.fromId === src.id);
  if (has) bench.disconnectTubes(src.id);
  else if (dstId && dstId !== src.id) bench.connectTube(src.id, dstId);
  refreshSandbox(true);
  changed();
};
$('sb-stopper').onclick = () => {
  if (!bench.selected) return;
  bench.toggleStopper(bench.selected.id);
  refreshSandbox(true);
  changed();
};
$('sb-ph').onclick = () => {
  if (!bench.selected) return;
  bench.sensors.phMeterId = bench.sensors.phMeterId === bench.selected.id ? null : bench.selected.id;
  refreshSandbox(true);
  changed();
};
$('sb-thermo').onclick = () => {
  if (!bench.selected) return;
  bench.sensors.thermometerId = bench.sensors.thermometerId === bench.selected.id ? null : bench.selected.id;
  refreshSandbox(true);
  changed();
};
$('sb-balance').onclick = () => {
  if (!bench.selected) return;
  bench.sensors.balanceId = bench.sensors.balanceId === bench.selected.id ? null : bench.selected.id;
  bench.sensors.balanceTareG = 0;
  refreshSandbox(true);
  changed();
};
$('sb-electro').onclick = () => {
  if (!bench.electro.enabled) {
    bench.electro.enabled = true;
    bench.electro.mode = 'galvanic';
    bench.electro.leftId = bench.vessels[0]?.id || null;
    bench.electro.rightId = bench.vessels[1]?.id || null;
    bench.electro.bridge = true;
    bench.electro.electrodes = true;
  } else if (bench.electro.mode === 'galvanic') {
    bench.electro.mode = 'electrolysis';
    bench.electro.leftId = bench.selected?.id || bench.vessels[0]?.id || null;
    bench.electro.bridge = false;
  } else {
    bench.electro.enabled = false;
  }
  bench.step(0.016);
  refreshSandbox(true);
  changed();
};
$('sb-clear-v').onclick = () => {
  if (!bench.selected) return;
  bench.selected.clear();
  bench.recordHistory(bench.selected, true);
  refreshSandbox(true);
  changed();
};
$('sb-del-v').onclick = () => {
  if (!bench.selected || bench.vessels.length <= 1) return;
  bench.removeVessel(bench.selected.id);
  refreshSandbox(true);
  changed();
};

$('sb-vessel-sel').onchange = () => {
  bench.selectedId = $('sb-vessel-sel').value;
  sbPlotKey = '';
  refreshSandbox(true);
  changed();
};
$('sb-metric-sel').onchange = () => {
  sbMetric = $('sb-metric-sel').value;
  sbPlotKey = '';
  refreshSandbox(true);
};
$('sb-compare').onclick = () => {
  if (bench.comparison) {
    bench.clearComparison();
  } else if (bench.selected) {
    bench.pinComparison(bench.selected.id, `Mốc A (${bench.selected.name}, ${fmt(bench.selected.temp, 0)}°C)`);
  }
  sbPlotKey = '';
  refreshSandbox(true);
};

function refreshSandbox(force = false) {
  if (loading || mode !== 'sandbox') return;
  const v = bench.selected;

  // Populate vessel selectors cleanly without resetting focus
  const selV = $('sb-vessel-sel');
  const vSig = bench.vessels.map(x => x.id + ':' + x.name).join('|');
  if (selV.dataset.sig !== vSig) {
    selV.dataset.sig = vSig;
    selV.innerHTML = bench.vessels.map(x => `<option value="${x.id}">${x.name}</option>`).join('');
  }
  if (v && selV.value !== v.id) selV.value = v.id;

  const dstSel = $('sb-pour-dst');
  const others = bench.vessels.filter(x => x.id !== v?.id);
  const dSig = others.map(x => x.id + ':' + x.name).join('|');
  if (dstSel.dataset.sig !== dSig) {
    const prev = dstSel.value;
    dstSel.dataset.sig = dSig;
    dstSel.innerHTML = others.map(x => `<option value="${x.id}">→ ${x.name}</option>`).join('') || '<option value="">(Thêm bình đích)</option>';
    if (others.some(x => x.id === prev)) dstSel.value = prev;
  }

  // Console button states
  const pouring = bench.pourMode !== 'rest' || ['TARGET_LOCKED', 'ALIGNING', 'TILTING', 'POURING', 'FINISHING', 'RETURNING'].includes(bench.pourState);
  const isPip = Boolean(v?.spec.isPipette);
  const isVol = Boolean(v?.spec.isVolumetric);
  const hasResidue = Boolean(v && Object.keys(v.filterResidue || {}).length > 0);
  const onBal = Boolean(v && bench.sensors.balanceId === v.id);
  const pourLabel = pouring
    ? (bench.pourState === 'ALIGNING' ? 'Đang căn…' : bench.pourState === 'FINISHING' ? 'Nhỏ cuối…' : bench.pourState === 'RETURNING' ? 'Hạ bình…' : 'Dừng rót')
    : (v?.spec.isBurette ? 'Mở khóa' : isPip ? 'Nhả hết' : 'Rót sang');
  text('sb-pour-txt', pourLabel);
  $('sb-pour').classList.toggle('running', pouring);
  $('sb-pour').disabled = bench.paused || !v || (!pouring && (v.empty || !others.length));
  if ($('micro-align') && v) {
    const hasPoly = Object.keys(v.solid || {}).some(k => SPECIES[k]?.poly) || Object.keys(v.aq || {}).some(k => SPECIES[k]?.poly) || Object.keys(v.liquid || {}).some(k => SPECIES[k]?.poly);
    $('micro-align').hidden = !hasPoly;
  }
  $('sb-burette-drop').hidden = $('sb-burette-1ml').hidden = !(v?.spec.isBurette && others.length);
  $('sb-pip-asp').hidden = $('sb-pip-disp').hidden = !(isPip && others.length);
  $('sb-vol-top').hidden = !isVol;
  $('sb-flt-wash').hidden = $('sb-flt-rec').hidden = !hasResidue;
  $('sb-tare').hidden = !onBal;
  text('sb-speed', bench.speed === 1 ? '1×' : bench.speed === 0.5 ? '½×' : '¼×');
  setIcon('sb-pause', bench.paused ? 'play' : 'pause', bench.paused ? 'Tiếp tục' : 'Tạm dừng');
  text('status', bench.paused ? 'Tạm dừng' : 'Trực tiếp');
  $('status').classList.toggle('hold', bench.paused);
  $('paused').hidden = !bench.paused;

  const activeLamp = bench.lamps.find(l => l.lit);
  pressed('sb-lamp', Boolean(activeLamp));
  $('sb-lamp-lvl').hidden = !activeLamp;
  if (activeLamp) text('sb-lamp-lvl', `Lửa mức ${activeLamp.heatLevel}`);
  pressed('sb-funnel', Boolean(v?.funnel));
  pressed('sb-tube', Boolean(v && bench.tubes.some(t => t.fromId === v.id)));
  pressed('sb-stopper', Boolean(v?.stopper));
  pressed('sb-ph', Boolean(v && bench.sensors.phMeterId === v.id));
  pressed('sb-thermo', Boolean(v && bench.sensors.thermometerId === v.id));
  pressed('sb-balance', onBal);
  pressed('sb-tare', onBal && (bench.sensors.balanceTareG || 0) > 0.01);
  pressed('sb-electro', bench.electro.enabled);
  pressed('sb-compare', Boolean(bench.comparison));
  $('sb-del-v').disabled = bench.vessels.length <= 1;

  if (!v) return;
  const opt = computeOptics(v);
  text('reading-title', 'Số đo');
  text('primary-label', 'pH');
  text('primary', opt.ph === null ? '—' : fmt(opt.ph, 2));
  text('unit', '');
  text('volume-label', v.spec.isBurette ? 'Buret đọc' : 'Thể tích');
  text('volume', fmt(v.spec.isBurette ? v.buretteReadingMl : v.ml, 1));
  text('volunit', 'mL');
  text('temperature', fmt(v.temp, 1));
  const dispMass = onBal ? (bench.balanceDisplayMassG ?? v.totalMassG) : v.totalMassG;
  text('mass-label', onBal && (bench.sensors.balanceTareG || 0) > 0.01 ? 'Khối lượng (T)' : 'Khối lượng');
  text('mass-val', fmt(dispMass, 1));

  const tVal = Math.round(v.temp);
  if (document.activeElement !== $('sb-temp')) $('sb-temp').value = String(Math.min(220, Math.max(5, tVal)));
  text('sb-temp-out', `${fmt(v.temp, 1)} °C`);
  pressed('sb-temp-auto', v.manualTemp === null);

  // Electrochemistry status bar (with selectable half-cell vessels!)
  const er = $('electro-readout');
  er.hidden = !bench.electro.enabled;
  if (bench.electro.enabled) {
    const modeLabel = bench.electro.mode === 'galvanic' ? 'Pin điện hóa' : 'Điện phân DC (6 V)';
    const emfTxt = bench.electro.mode === 'galvanic'
      ? (bench.electro.emf === null ? 'Mạch hở' : `E = ${fmt(bench.electro.emf, 3)} V`)
      : 'Đang điện phân';
    const vOpts = curId => bench.vessels.map(x => `<option value="${x.id}" ${x.id === curId ? 'selected' : ''}>${x.name}</option>`).join('');
    const eSig = `${bench.electro.mode}|${emfTxt}|${bench.electro.rxn?.eq || ''}|${bench.electro.bridge}|${bench.electro.electrodes}|${bench.electro.leftId}|${bench.electro.rightId}|${vSig}`;
    if (er.dataset.sig !== eSig) {
      er.dataset.sig = eSig;
      const cellSel = bench.electro.mode === 'galvanic' && bench.vessels.length >= 2
        ? `<select id="sb-el-l" class="compact-sel" aria-label="Bình trái">${vOpts(bench.electro.leftId)}</select><select id="sb-el-r" class="compact-sel" aria-label="Bình phải">${vOpts(bench.electro.rightId)}</select>`
        : `<select id="sb-el-l" class="compact-sel" aria-label="Bình điện phân">${vOpts(bench.electro.leftId)}</select>`;
      er.innerHTML = `<span><strong>${modeLabel}:</strong> ${emfTxt}${bench.electro.rxn ? ' · ' + bench.electro.rxn.eq : ''}</span>
        <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">${cellSel}
        <button type="button" id="sb-bridge-btn" class="mini-line">${bench.electro.mode === 'galvanic' ? (bench.electro.bridge ? 'Nhấc cầu muối' : 'Nối cầu muối') : (bench.electro.electrodes ? 'Tắt điện cực' : 'Bật điện cực')}</button></div>`;
      const sl = $('sb-el-l'), sr = $('sb-el-r'), bb = $('sb-bridge-btn');
      if (sl) sl.onchange = () => { bench.electro.leftId = sl.value; bench.step(0.016); refreshSandbox(true); changed(); };
      if (sr) sr.onchange = () => { bench.electro.rightId = sr.value; bench.step(0.016); refreshSandbox(true); changed(); };
      if (bb) bb.onclick = () => {
        if (bench.electro.mode === 'galvanic') bench.electro.bridge = !bench.electro.bridge;
        else bench.electro.electrodes = !bench.electro.electrodes;
        bench.step(0.016);
        refreshSandbox(true);
        changed();
      };
    }
  }

  // Composition inventory chips
  const invItems = [];
  for (const [id, n] of Object.entries(v.aq)) {
    const sp = SPECIES[id];
    const col = sp ? `rgb(${sp.color[0]},${sp.color[1]},${sp.color[2]})` : '#8ad8f8';
    const conc = v.ml > 0 ? `${fmt(n * 1000 / v.ml, 3)} M` : '';
    invItems.push(`<span class="inv-pill"><i style="background:${col}"></i><strong>${sp?.formula || id}(aq)</strong><small>${fmt(n * 1000, 2)} mmol ${conc}</small></span>`);
  }
  for (const [id, s] of Object.entries(v.solid)) {
    const sp = SPECIES[id];
    const g = s.moles * (sp?.mm || 100);
    invItems.push(`<span class="inv-pill"><i style="background:${s.color}"></i><strong>${s.formula}(s)</strong><small>${fmt(g, 3)} g</small></span>`);
  }
  for (const [id, n] of Object.entries(v.liquid)) {
    const sp = SPECIES[id];
    invItems.push(`<span class="inv-pill"><i style="background:#9ad2f5"></i><strong>${sp?.formula || id}(l)</strong><small>${fmt(n * 1000, 1)} mmol</small></span>`);
  }
  for (const [id, n] of Object.entries(v.gas)) {
    const sp = SPECIES[id];
    invItems.push(`<span class="inv-pill"><i style="background:#c5f0ff"></i><strong>${sp?.formula || id}(g)</strong><small>${fmt(n * 1000, 2)} mmol</small></span>`);
  }
  for (const [id, s] of Object.entries(v.filterResidue || {})) {
    const sp = SPECIES[id];
    const g = s.moles * (sp?.mm || 100);
    invItems.push(`<span class="inv-pill"><i style="background:${s.color}"></i><strong>Bã lọc ${s.formula}</strong><small>${fmt(g, 3)} g</small></span>`);
  }
  for (const ind of v.indicators) {
    invItems.push(`<span class="inv-pill"><i style="background:#e863b8"></i><strong>Chỉ thị ${ind}</strong></span>`);
  }
  const invHtml = invItems.join('') || (v.ml > 0 ? '<span class="inv-pill"><i style="background:#74c0fc"></i><strong>H₂O (Nước cất)</strong></span>' : `<span class="muted" style="font-size:12.5px">Bình rỗng — bấm "+ Hóa chất (${CHEM_TOTAL})" để thêm chất.</span>`);
  if ($('sb-inventory').innerHTML !== invHtml) $('sb-inventory').innerHTML = invHtml;
  text('sb-phase-summary', `Rắn: ${fmt(opt.totalSolidMg, 1)} mg · Khí: ${fmt(v.totalGasEvolved * 1000, 2)} mmol`);

  // Scientific status diagnostic card (clearly distinguishes Occurred / Condition not met / No reaction / Out of scope!)
  const st = v.lastStatus;
  const badgeMap = {
    occurred: ['ok', 'Phản ứng xảy ra theo mô hình'],
    condition_not_met: ['warn', 'Chưa đủ điều kiện phản ứng'],
    no_reaction: ['warn', 'Không xảy ra phản ứng'],
    out_of_scope: ['', `Ngoài phạm vi kho ${RXN_TOTAL} phản ứng`],
    idle: ['', 'Sẵn sàng khám phá'],
  };
  const [cls, label] = badgeMap[st.kind] || ['', 'Trạng thái'];
  const badgeEl = $('sb-status-badge');
  badgeEl.className = 'badge ' + cls;
  if (badgeEl.textContent !== label) badgeEl.textContent = label;

  const latest = v.reactionLog[0];
  text('formula', latest ? latest.eq : (v.empty ? 'Bình rỗng' : `Hỗn hợp trong ${v.name}`));
  text('sb-status-msg', st.message);
  text('note', st.message);

  if (latest) {
    text('mechanism', `${latest.vi} (${latest.net || latest.eq}). ${latest.obs}`);
    text('amounts', `Tiến triển ξ = ${fmt(latest.extent * 1000, 3)} mmol · Chất giới hạn: ${latest.limiting.join(', ')} · ΔT ≈ ${fmt(latest.deltaT, 2)} °C.`);
    text('limits', `${latest.lim} [Trạng thái kiểm chứng: ${latest.status === 'verified' ? 'SymPy cân bằng' : 'Mô hình minh họa'}]`);
    $('sources').innerHTML = latest.src ? `<a target="_blank" rel="noreferrer" href="${latest.src}">Nguồn tham khảo hóa học ↗</a>` : '';
  } else {
    text('mechanism', st.message);
    text('amounts', `Thể tích: ${fmt(v.ml, 1)} mL · Khối lượng chứa: ${fmt(v.contentsMassG, 2)} g · Nhiệt độ: ${fmt(v.temp, 1)} °C.`);
    text('limits', 'Kho gồm 210 hóa chất thực (100% kho 2D hợp lệ) và 198 phản ứng đã kiểm chứng SymPy. Các tổ hợp ngoài phạm vi không tự bịa hiện tượng.');
    $('sources').innerHTML = '';
  }

  const logHtml = v.reactionLog.slice(0, 6).map(r => `<div class="log-row"><strong>${r.eq}</strong><span>${r.vi}</span><br><small>ξ = ${fmt(r.extent * 1000, 2)} mmol · Giới hạn: ${r.limiting.join(', ')}</small></div>`).join('') || '<span class="muted" style="font-size:12px">Chưa có phản ứng xảy ra trong bình này.</span>';
  if ($('sb-rxn-log').innerHTML !== logHtml) $('sb-rxn-log').innerHTML = logHtml;

  // Live SVG Plot + A/B Comparison legend
  const pKey = `${v.id}-${sbMetric}-${v.history.length}-${v.history.at(-1)?.t}-${bench.comparison?.label || ''}`;
  if (force || pKey !== sbPlotKey) {
    sbPlotKey = pKey;
    plotSandbox($('plot'), v, sbMetric, bench.comparison);
    text('chart-title', 'Đồ thị bình ' + v.name);
    text('xlegend', 'Thời gian mô phỏng (s)');
    text('caption', `Bình đang chọn: ${v.name} (${v.spec.label}) · ${bench.vessels.length} bình trên bàn.`);
    const cl = $('compare-legend');
    cl.hidden = !bench.comparison;
    if (bench.comparison) {
      cl.innerHTML = `<span><i style="background:#ffaa4c"></i>${bench.comparison.label}</span><span><i style="background:var(--accent)"></i>Hiện tại (${v.name})</span>`;
    }
  }
}

// =========================================================================
// GUIDED TSA MODE (100% COMPATIBLE WITH GPT-6.3 ASTRA'S 8 QUANTITATIVE LABS)
// =========================================================================
function feedback() {
  if (!b) return;
  const p = b.spec;
  observed = observed || b.hasEvidence;
  text('mechanism', observed ? p.explain : 'Hãy thử thao tác và thu thập số liệu trước. ' + p.hint);
  $('feedback').hidden = selectedChoice < 0;
  if (selectedChoice >= 0) {
    text('feedback', !observed ? 'Đã ghi dự đoán trong lượt này. Hãy quan sát kết quả.' : (p.solution === selectedChoice ? 'Dự đoán khớp. ' : 'Đối chiếu lại. ') + p.explain);
  }
}

async function openGuided(id, reset = false, settings = {}) {
  mode = 'guided';
  sbWorld.setVisible(false);
  setGuidedVisibility(true);
  $('tpl-banner').hidden = true;
  if (!reset) setLoading(true);
  const next = new Bench(id, settings);
  const p = next.spec;
  if (reset) world.reset(next);
  else {
    $('boot').hidden = false;
    await world.mount(next);
    if (world.b !== next) return;
  }
  b = next;
  initializeControls(b, params => openGuided(id, true, params).catch(fail), changed);
  text('title', p.name);
  text('family', p.group + ' · Bài hướng dẫn tùy chọn');
  document.title = p.name + ' · Phòng Hóa học 3D';
  selectedChoice = -1; observed = false; $('detail').open = false;
  $('label-a').querySelector('strong').textContent = p.labelA || p.a;
  $('label-b').querySelector('strong').textContent = p.labelB || p.b;
  text('question', p.question);
  text('formula', b.equation);
  text('limits', (p.thermal ? 'Nhiệt lượng lý tưởng. ' : reactions[p.rule].limits + ' ') + p.caveat);
  const links = [reactions[p.rule].source, p.reference].filter(Boolean);
  $('sources').innerHTML = links.map((url, i) => `<a target="_blank" rel="noreferrer" href="${url}">${i ? 'Thông số' : 'Cơ sở hóa học'} ↗</a>`).join('');
  const swatch = ['#ffbe44', '#46cd95', '#499df4'];
  $('choices').innerHTML = p.options.map((s, i) => `<button aria-pressed="false">${id === 'mix' ? '<i style="background:' + swatch[i] + '"></i>' : ''}${s}</button>`).join('');
  Array.from($('choices').children).forEach((el, i) => el.onclick = () => {
    selectedChoice = i;
    for (const o of $('choices').children) o.setAttribute('aria-pressed', String(o === el));
    feedback();
  });
  $('detail').ontoggle = () => feedback();
  text('primary-label', p.key); text('unit', p.unit); text('chart-title', p.chart || 'Đường cong pH');
  text('xlegend', p.xlabel); text('caption', p.legend + ' · ' + p.stock);
  $('plot').setAttribute('aria-label', (p.chart || p.key) + ' theo ' + p.xlabel);
  $('tilt').value = '0'; $('boot').hidden = true;
  setIcon('zoom', 'zoom', 'Xem cận cảnh'); pressed('zoom', false);
  view(false); plotKey = '';
  if (!reset) setLoading(false);
  refreshGuided(true);
  changed();
}

function refreshGuided(force) {
  if (loading || mode !== 'guided' || !b) return;
  const p = b.spec;
  paintControls(b);
  text('speed', b.speed === 1 ? '1×' : b.speed === 0.5 ? '½×' : '¼×');
  text('note', b.note);
  text('status', b.paused ? 'Tạm dừng' : 'Trực tiếp');
  $('status').classList.toggle('hold', b.paused);
  setIcon('pause', b.paused ? 'play' : 'pause', b.paused ? 'Tiếp tục' : 'Tạm dừng');
  $('paused').hidden = !b.paused;
  text('primary', fmt(b.value, p.digits));
  text('temperature', fmt(b.b.temp));
  const key = b.history.length + '-' + b.history.at(-1)?.x + '-' + b.history.at(-1)?.y + '-' + b.bridge + '-' + b.electrodes;
  if (force || key !== plotKey || (!observed && b.hasEvidence)) {
    plot($('plot'), b); plotKey = key; feedback();
  }
}

$('pause').onclick = () => { if (!b) return; b.paused = !b.paused; changed(); refreshGuided(true); };
$('speed').onclick = () => { if (!b) return; b.speed = b.speed === 1 ? 0.5 : b.speed === 0.5 ? 0.25 : 1; changed(); refreshGuided(true); };
$('stir').onclick = () => { if (!b) return; if (b.id === 'cell') b.electrodes = !b.electrodes; else b.mix(); changed(); };
$('pour').onclick = () => {
  if (!b) return;
  if (b.id === 'cell') { b.bridge = !b.bridge; b.log(true); }
  else if (b.mode === 'rest') b.start(); else b.stop();
  changed(); refreshGuided(true);
};
$('tilt').oninput = () => { if (!b) return; b.setAngle(Number($('tilt').value)); changed(); refreshGuided(true); };
$('reset').onclick = () => { if (b) openGuided(b.id, true, b.settings).catch(fail); };

// Shared Data Table Modal (works for BOTH Sandbox & Guided Mode!)
$('table').onclick = () => {
  if (mode === 'sandbox') {
    const v = bench.selected;
    if (!v) return;
    bench.recordHistory(v, true);
    const rows = [...v.history].reverse().slice(0, 60).map(r =>
      `<tr><td>${fmt(r.t, 1)}</td><td>${r.ph === null ? '—' : fmt(r.ph, 2)}</td><td>${fmt(r.ml, 1)}</td><td>${fmt(r.temp, 1)}</td><td>${fmt(r.solidMg, 1)}</td><td>${fmt(r.gasMmol, 2)}</td></tr>`
    ).join('');
    let compHtml = '';
    if (bench.comparison) {
      const c = bench.comparison;
      compHtml = `<p><strong>So sánh với ${c.label}:</strong> pH cuối A = ${c.phEnd === null ? '—' : fmt(c.phEnd, 2)}, T cuối A = ${fmt(c.tempEnd, 1)} °C · Hiện tại: pH = ${v.history.at(-1)?.ph ?? '—'}, T = ${fmt(v.temp, 1)} °C.</p>`;
    }
    dialog(`Bảng số liệu · ${v.name}`, `${compHtml}<p>Mới nhất ở trên cùng.</p><table><thead><tr><th>t (s)</th><th>pH</th><th>V (mL)</th><th>T (°C)</th><th>Rắn (mg)</th><th>Khí (mmol)</th></tr></thead><tbody>${rows}</tbody></table>`);
    return;
  }
  const p = b.spec;
  const column = b.id === 'cell' ? 'Q' : b.id === 'salt' ? 'Nước (g)' : 'V (mL)';
  b.log(true);
  const heat = b.id === 'heat';
  const lastHeader = heat ? 'T (°C)' : b.id === 'cell' ? 'Lượt' : 't từ đầu (s)';
  const values = b.history.map((r, i) => [fmt(r.x, 2), fmt(r.measured, p.digits),
    b.id === 'cell' ? String(Number((10 ** r.x).toPrecision(5))).replace('.', ',') : fmt(r.ml, 2),
    heat ? fmt(r.temp, 2) : b.id === 'cell' ? i + 1 : fmt(r.time, 2)]);
  const key = p.key + (p.unit ? ' (' + p.unit + ')' : '');
  dialog('Bảng số liệu', `<p>Số đo gần nhất ở trên.</p><table><thead><tr><th>${p.xlabel}</th><th>${key}</th><th>${column}</th><th>${lastHeader}</th></tr></thead><tbody>${values.reverse().map(row => '<tr>' + row.map(x => '<td>' + x + '</td>').join('') + '</tr>').join('')}</tbody></table>`);
};

// Pointer, Multi-Touch Pinch/Pan & Wheel Handlers (conflict-free on desktop & touchscreens!)
const canvas = $('canvas');
const activePointers = new Map();
let pinchState = null;

canvas.addEventListener('contextmenu', e => {
  if (mode === 'sandbox' && !microscopic) e.preventDefault();
});

canvas.onpointerdown = e => {
  if (loading || microscopic) return;
  if (mode === 'sandbox') {
    activePointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (activePointers.size === 2) {
      // Transition cleanly into 2-finger pinch-zoom + pan without dropping/spilling any vessel!
      sbWorld.release();
      const [p1, p2] = [...activePointers.values()];
      pinchState = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        mx: (p1.x + p2.x) * 0.5,
        my: (p1.y + p2.y) * 0.5,
      };
      changed();
      return;
    }
    if (activePointers.size === 1) {
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        sbWorld.pick(e.clientX, e.clientY, e.shiftKey, e.button);
        changed();
      }
    }
    return;
  }
  if (!e.isPrimary || e.button !== 0) return;
  const ok = world.pick(e.clientX, e.clientY);
  if (ok) { canvas.setPointerCapture(e.pointerId); changed(); }
};
canvas.onpointermove = e => {
  if (mode === 'sandbox') {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (activePointers.size === 2 && pinchState) {
      const [p1, p2] = [...activePointers.values()];
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const mx = (p1.x + p2.x) * 0.5, my = (p1.y + p2.y) * 0.5;
      sbWorld.zoomBy(dist / pinchState.dist);
      sbWorld.panBy((mx - pinchState.mx) * -0.00095, (my - pinchState.my) * -0.00095);
      pinchState = {dist, mx, my};
      changed();
      return;
    }
    if (activePointers.size === 1) {
      sbWorld.move(e.clientX, e.clientY);
      syncCameraUi();
      changed();
    }
    return;
  }
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  if (world?.drag) { world.move(e.clientX, e.clientY); changed(); }
};
const endPointer = e => {
  if (mode === 'sandbox') {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchState = null;
    if (activePointers.size === 0) sbWorld?.release();
    changed();
    return;
  }
  world?.release();
  changed();
};
canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = endPointer;
canvas.addEventListener('wheel', e => {
  if (mode === 'sandbox' && !microscopic) {
    e.preventDefault();
    sbWorld.wheelZoom(e.deltaY);
    changed();
  }
}, {passive: false});
canvas.onkeydown = e => {
  if (loading) return;
  if (e.code === 'Space' || e.key === 'Enter') {
    e.preventDefault();
    (mode === 'sandbox' ? $('sb-pour') : $('pour')).click();
  } else if (mode === 'sandbox') {
    if (bench.selected && (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E')) {
      e.preventDefault();
      bench.rotateVessel(bench.selected.id, (e.key === 'q' || e.key === 'Q') ? -45 : 45);
      changed();
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault(); sbWorld.panBy(-0.06, 0); syncCameraUi(); changed();
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault(); sbWorld.panBy(0.06, 0); syncCameraUi(); changed();
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      e.preventDefault(); sbWorld.panBy(0, -0.05); syncCameraUi(); changed();
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      e.preventDefault(); sbWorld.panBy(0, 0.05); syncCameraUi(); changed();
    } else if (e.key === '1') { sbWorld.setCameraPreset('3d'); syncCameraUi(); changed();
    } else if (e.key === '2') { sbWorld.setCameraPreset('top'); syncCameraUi(); changed();
    } else if (e.key === '3') { sbWorld.setCameraPreset('side'); syncCameraUi(); changed();
    } else if (e.key === '4') { sbWorld.setCameraPreset('close'); syncCameraUi(); changed();
    } else if (e.key === '0') { sbWorld.resetCamera(); syncCameraUi(); changed();
    } else if (e.key === '+' || e.key === '=') { sbWorld.zoomBy(1.16); changed();
    } else if (e.key === '-') { sbWorld.zoomBy(0.86); changed(); }
  }
};
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); loading = true; fail(Error('WebGL context lost')); });
canvas.addEventListener('webglcontextrestored', () => location.reload());

// Main Animation Loop
function render(now) {
  if (!loading && !$('dialog').open) {
    const elapsed = lastTime ? (now - lastTime) / 1000 : 0;
    const dt = Math.min(0.08, elapsed || 0.016);
    if (mode === 'sandbox') {
      sbWorld.step(dt);
      if (microscopic && bench.selected) {
        microSim.stepAndRender(getMicroSnapshot(bench.selected), dt);
      }
      if (now - lastPaint > 48 || active || bench.pourFlow > 0 || bench.pourMode !== 'rest' || (bench.selected?.stir > 0.02)) {
        lastPaint = now;
        refreshSandbox(active);
      }
      if (frame > 5 && elapsed > 0.002 && elapsed < 0.2) {
        avg = avg ? avg * 0.94 + elapsed * 0.06 : elapsed;
        low = avg > 1 / 45 ? low + 1 : Math.max(0, low - 1);
        if (low > 42 && world.quality > 0.82) { world.resizeQuality(world.quality * 0.82); low = 0; }
      }
      frame++; active = false;
    } else if (b) {
      const moving = !b.paused && (b.moving || b.evolving || b.wave > 0.002 || b.unmixed > 0.002 || b.stir > 0 || world.lift > 0.0001 || world.drag);
      if (moving || active || world.dirty || now - lastActive < 1100 || (microscopic && !b.paused)) {
        world.step(dt);
        if (microscopic) microSim.stepAndRender(guidedMicroSnapshot(b), dt);
        if (frame > 5 && moving && elapsed > 0.002 && elapsed < 0.2) {
          avg = avg ? avg * 0.94 + elapsed * 0.06 : elapsed;
          low = avg > 1 / 45 ? low + 1 : Math.max(0, low - 1);
          if (low > 36 && world.quality > 0.81) { world.resizeQuality(world.quality * 0.8); low = 0; }
        }
        if (now - lastPaint > 48 || active || b.flow || b.moving || b.evolving) { lastPaint = now; refreshGuided(active); }
        frame++; active = false;
      }
    }
  }
  lastTime = now;
  requestAnimationFrame(render);
}

function routeFromUrl() {
  const qs = new URLSearchParams(location.search);
  const bai = qs.get('bai');
  const mau = qs.get('mau');
  if (bai && Object.hasOwn(activities, bai)) return openGuided(bai);
  if (mau) return Promise.resolve(openTemplate(mau));
  return Promise.resolve(enterSandbox(true));
}
window.addEventListener('popstate', () => { if (world?.film) routeFromUrl().catch(fail); });

async function start() {
  world = new World(canvas);
  await world.setup();
  sbWorld = new SandboxWorld(world, $('vlabels'));
  microSim = new MicroSimulator($('particles'), $('species'), $('micronote'), $('microtip'));
  await routeFromUrl();
  syncViewportLayout();
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
    Object.defineProperty(window, 'labCheck', {
      get: () => ({mode, bench, sbWorld, b, world, microSim, frame, avg}),
    });
  }
  requestAnimationFrame(render);
  prepareOffline();
}
start().catch(fail);

async function prepareOffline() {
  if (!('serviceWorker' in navigator) || !isSecureContext) return;
  let ready = false;
  const update = () => { text('connection', ready ? (navigator.onLine ? 'Có thể mở lại ngoại tuyến' : 'Đang dùng bản ngoại tuyến') : ''); };
  try {
    const reg = await navigator.serviceWorker.register('./offline.js', {scope: './', updateViaCache: 'none'});
    if (!reg.active) await navigator.serviceWorker.ready;
    ready = true; update();
    window.addEventListener('online', update); window.addEventListener('offline', update);
  } catch { text('connection', 'Chưa lưu được bản ngoại tuyến'); }
}
