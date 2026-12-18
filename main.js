// main.js — يربط كل الأجزاء: المشهد، الكاميرا، الأدوات، الواجهة.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { State, anchorOf, lensToFov } from './state.js';
import { SceneView, HELPER_LAYER, markHelper } from './view.js';
import { PROP_DEFS } from './props.js';
import { ModelLibrary } from './models.js';
import { SelectTool, WallTool, RoadTool, FloorTool, PropTool, CameraTool } from './tools.js';
import { exportGLB, exportJSON } from './export.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const hintEl = $('hint');
const setHint = t => { hintEl.textContent = t; };

/* ---------- 1) المشهد والرسم ---------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // يخفف الحمل على الهاتف

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1d23);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(12, 14, 16);
camera.layers.enable(HELPER_LAYER);       // الكاميرا الرئيسية ترى العناصر المساعدة

const vfCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 500); // كاميرا المعاينة (الطبقة 0 فقط)

// الرسم عند الطلب فقط
let needsRender = true;
const request = () => { needsRender = true; };

function renderFrame() {
  const W = innerWidth, H = innerHeight;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);
  renderer.render(scene, camera);

  // نافذة المعاينة: نرسم المشهد مرة ثانية من عدسة الكاميرا المختارة داخل مستطيل صغير
  const c = vfShown && vfItem();
  if (!c) return;
  const r = vfFrame.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  vfCam.aspect = r.width / r.height;
  vfCam.fov = c.fov;
  vfCam.updateProjectionMatrix();
  vfCam.position.fromArray(c.pos);
  vfCam.lookAt(c.target[0], c.target[1], c.target[2]);
  const y = H - r.bottom;
  renderer.setViewport(r.left, y, r.width, r.height);
  renderer.setScissor(r.left, y, r.width, r.height);
  renderer.setScissorTest(true);
  renderer.render(scene, vfCam);
  renderer.setScissorTest(false);
}

renderer.setAnimationLoop(() => {
  if (!needsRender) return;
  needsRender = false;
  renderFrame();
});

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  request();
}
addEventListener('resize', resize);
resize();

/* ---------- 2) التحكم بالكاميرا ---------- */
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.maxDistance = 150;
controls.addEventListener('change', request);
controls.update();

/* ---------- 3) الإضاءة والشبكة ---------- */
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(10, 20, 8);
scene.add(sun);
scene.add(markHelper(new THREE.GridHelper(40, 40, 0x5b6b85, 0x3a4252)));

/* ---------- 4) البيانات والمكتبة والعرض ---------- */
const state = new State();
const library = new ModelLibrary();
const view = new SceneView(scene, library, request);

let selection = null;     // { kind, index } أو null
let moveMode = false;
let vfIndex = 0;          // أي كاميرا تظهر في المعاينة
let vfShown = true;
let planMode = false;
let propType = 'tree';

const KIND_NAMES = { walls: 'جدار', roads: 'طريق/رصيف', floors: 'أرضية', props: 'مجسم', cameras: 'كاميرا' };
const RING = { walls: 1.2, roads: 1.5, floors: 1.5, props: 1, cameras: 0.8 };

const currentItem = () => (selection ? state.data[selection.kind][selection.index] : undefined);
const vfItem = () => state.data.cameras[Math.min(vfIndex, state.data.cameras.length - 1)];

/* ---------- 5) عناصر الواجهة ---------- */
const vf = $('vf'), vfFrame = $('vf-frame'), vfEmpty = $('vf-empty'), camSel = $('cam-select');
const camRow = $('camrow'), lensSel = $('lens'), camH = $('camh'), aimH = $('aimh');

function refreshButtons() {
  const has = !!currentItem();
  $('del').disabled = !has;
  $('move').disabled = !has;
  $('move').classList.toggle('active', moveMode);
  $('rot').disabled = !(has && (selection.kind === 'props' || selection.kind === 'cameras'));
}

function refreshCameraUI() {
  const cams = state.data.cameras;
  if (vfIndex >= cams.length) vfIndex = Math.max(0, cams.length - 1);
  camSel.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = c.name;
    camSel.appendChild(o);
  });
  camSel.value = String(vfIndex);
  camSel.disabled = !cams.length;
  vfEmpty.hidden = cams.length > 0;
  vfFrame.classList.toggle('empty', !cams.length);
  vf.hidden = !vfShown;

  const cam = selection && selection.kind === 'cameras' ? currentItem() : null;
  camRow.hidden = !cam;
  if (cam) {
    lensSel.value = String(cam.lens || 35);
    camH.value = cam.pos[1];
    aimH.value = cam.target[1];
  }
}

function refreshSelection() {
  const it = currentItem();
  if (!it) selection = null;
  if (selection) {
    const [x, z] = anchorOf(selection.kind, it);
    view.showSelection(x, z, RING[selection.kind]);
  } else view.showSelection(null);
  refreshButtons();
  refreshCameraUI();
  request();
}

function setSelection(sel) {
  selection = sel;
  moveMode = false;
  if (sel && sel.kind === 'cameras') vfIndex = sel.index;
  refreshSelection();
  const it = currentItem();
  setHint(it
    ? `محدد: ${KIND_NAMES[selection.kind]}${selection.kind === 'cameras' ? ' ' + it.name : ''}`
    : 'اضغط على عنصر لتحديده.');
}

function moveSelectionTo(pt) {
  const it = currentItem();
  if (!it) return;
  const [ax, az] = anchorOf(selection.kind, it);
  state.move(selection.kind, selection.index, pt[0] - ax, pt[1] - az);
  moveMode = false;
  refreshButtons();
  setHint('تم النقل.');
}

state.onChange(() => { view.rebuild(state.data); refreshSelection(); });

/* ---------- 6) الأدوات ---------- */
const ctx = {
  canvas, camera, scene, state, view, request,
  snap: 0.5,
  onHint: setHint,
  setSelection,
  isMoveMode: () => moveMode,
  moveSelectionTo,
  getPropType: () => propType
};

const tools = {
  select: new SelectTool(ctx),
  wall: new WallTool(ctx),
  road: new RoadTool(ctx, 'road'),
  sidewalk: new RoadTool(ctx, 'sidewalk'),
  floor: new FloorTool(ctx),
  prop: new PropTool(ctx),
  camera: new CameraTool(ctx)
};

let current = null;
function setTool(name) {
  if (current) current.deactivate();
  moveMode = false;
  current = tools[name];
  current.activate();
  document.querySelectorAll('[data-tool]').forEach(b =>
    b.classList.toggle('active', b.dataset.tool === name));
  $('props').hidden = name !== 'prop';
  refreshButtons();
}
document.querySelectorAll('[data-tool]').forEach(b =>
  b.addEventListener('click', () => setTool(b.dataset.tool)));

/* ---------- 7) اختيار نوع المجسم ---------- */
function renderPropPicker() {
  const box = $('props');
  box.innerHTML = '';
  const types = [
    ...Object.entries(PROP_DEFS).map(([id, d]) => ({ id, label: d.label })),
    ...library.names().map(n => ({ id: 'model:' + n, label: n }))
  ];
  for (const t of types) {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.classList.toggle('active', t.id === propType);
    b.onclick = () => { propType = t.id; renderPropPicker(); if (current !== tools.prop) setTool('prop'); };
    box.appendChild(b);
  }
}

/* ---------- 8) الأزرار ---------- */
$('done').onclick = () => current.finish();

$('undo').onclick = () => { selection = null; moveMode = false; state.undo(); };

$('del').onclick = () => {
  if (!selection) return;
  const { kind, index } = selection;
  selection = null; moveMode = false;
  state.remove(kind, index);
};

$('move').onclick = () => {
  if (!selection) return;
  if (current !== tools.select) setTool('select');
  moveMode = !moveMode;
  refreshButtons();
  setHint(moveMode ? 'اضغط على الأرض لنقل العنصر المحدد إلى هناك.' : 'اضغط على عنصر لتحديده.');
};

$('rot').onclick = () => {
  if (selection) state.rotate(selection.kind, selection.index, Math.PI / 4);
};

$('clear').onclick = () => {
  if (confirm('مسح كل المشهد؟')) { selection = null; moveMode = false; state.clear(); }
};

$('exp-glb').onclick = () => exportGLB(view);
$('exp-json').onclick = () => exportJSON(state.data);

$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  for (const f of e.target.files) {
    try { propType = 'model:' + await library.importFile(f); }
    catch (err) { alert('تعذّر استيراد ' + f.name + ': ' + (err && err.message ? err.message : err)); }
  }
  e.target.value = '';
  renderPropPicker();
  view.rebuild(state.data);
  setTool('prop');
};

/* ---------- 9) المعاينة وعرض الخطة ---------- */
$('vf-toggle').onclick = () => {
  vfShown = !vfShown;
  $('vf-toggle').classList.toggle('active', vfShown);
  refreshCameraUI();
  request();
};
$('vf-size').onclick = () => { vf.classList.toggle('big'); request(); };
new ResizeObserver(request).observe(vfFrame);
camSel.onchange = () => { vfIndex = +camSel.value; request(); };

// عدسة/ارتفاع/هدف الكاميرا المحددة
const selCam = () => (selection && selection.kind === 'cameras' ? currentItem() : null);
lensSel.onchange = () => {
  if (!selCam()) return;
  const l = +lensSel.value;
  state.update('cameras', selection.index, { lens: l, fov: lensToFov(l) });
};
camH.onchange = () => {
  const c = selCam(); if (!c) return;
  const h = Math.min(50, Math.max(0.1, +camH.value || 1.7));
  state.update('cameras', selection.index, { pos: [c.pos[0], h, c.pos[2]] });
};
aimH.onchange = () => {
  const c = selCam(); if (!c) return;
  const h = Math.min(50, Math.max(0, +aimH.value || 0));
  state.update('cameras', selection.index, { target: [c.target[0], h, c.target[2]] });
};

// عرض الخطة: كاميرا من الأعلى، السحب بإصبع واحد = تحريك الخريطة
let savedOrbit = null;
$('plan').onclick = () => {
  planMode = !planMode;
  if (planMode) {
    savedOrbit = { pos: camera.position.clone(), target: controls.target.clone() };
    const t = controls.target;
    camera.position.set(t.x, Math.max(25, camera.position.distanceTo(t)), t.z + 0.001);
    controls.enableRotate = false;
    controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    controls.touches.ONE = THREE.TOUCH.PAN;
  } else {
    controls.enableRotate = true;
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    if (savedOrbit) { camera.position.copy(savedOrbit.pos); controls.target.copy(savedOrbit.target); }
  }
  controls.update();
  $('plan').classList.toggle('active', planMode);
  request();
};

/* ---------- 10) البداية ---------- */
renderPropPicker();
view.rebuild(state.data);
refreshSelection();
setTool('select');
