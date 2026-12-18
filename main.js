// main.js — يربط كل الأجزاء: المشهد، الكاميرا، الشبكة، الأدوات.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { State } from './state.js';
import { WallTool } from './wall-tool.js';

/* ---------- 1) المشهد والرسم ---------- */
const canvas = document.getElementById('view');
const hintEl = document.getElementById('hint');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // يخفف الحمل على الهاتف

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1d23);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
camera.position.set(12, 14, 16);

// الرسم عند الطلب فقط: لا نرسم 60 إطاراً في الثانية إلا عند وجود تغيير
let needsRender = true;
const request = () => { needsRender = true; };

renderer.setAnimationLoop(() => {
  if (!needsRender) return;
  needsRender = false;
  renderer.render(scene, camera);
});

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  request();
}
addEventListener('resize', resize);
resize();

/* ---------- 2) التحكم بالكاميرا (لمس + ماوس) ---------- */
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI / 2 - 0.05; // لا ننزل تحت الأرض
controls.addEventListener('change', request);
controls.update();

/* ---------- 3) الإضاءة والأرضية ---------- */
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(10, 20, 8);
scene.add(sun);

scene.add(new THREE.GridHelper(40, 40, 0x5b6b85, 0x2e3542)); // 40×40 متراً، خلية = متر

/* ---------- 4) المشهد المبني من البيانات ---------- */
const state = new State();
const wallsGroup = new THREE.Group();
scene.add(wallsGroup);

const wallMat = new THREE.MeshStandardMaterial({ color: 0xc9ced8 });
const WALL_THICKNESS = 0.2;

// نمسح الجدران ونعيد بناءها من البيانات (بسيط وكافٍ للنسخة الأولى)
function rebuildWalls() {
  for (const m of wallsGroup.children) m.geometry.dispose();
  wallsGroup.clear();

  for (const { a, b, h } of state.data.walls) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, WALL_THICKNESS), wallMat);
    mesh.position.set((a[0] + b[0]) / 2, h / 2, (a[1] + b[1]) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx); // يدير الصندوق ليتبع اتجاه الجدار
    wallsGroup.add(mesh);
  }
  request();
}
state.onChange(rebuildWalls);
rebuildWalls();

/* ---------- 5) الأدوات ---------- */
const setHint = t => { hintEl.textContent = t; };

const tools = {
  select: {
    activate() { setHint('اسحب لتدوير الكاميرا، إصبعان للتكبير والتحريك.'); },
    deactivate() {}
  },
  wall: new WallTool({ canvas, camera, scene, state, request, onHint: setHint })
};

let current = null;
function setTool(name) {
  if (current) current.deactivate();
  current = tools[name];
  current.activate();
  document.querySelectorAll('[data-tool]').forEach(b =>
    b.classList.toggle('active', b.dataset.tool === name));
}

document.querySelectorAll('[data-tool]').forEach(b =>
  b.addEventListener('click', () => setTool(b.dataset.tool)));
document.getElementById('undo').addEventListener('click', () => state.undo());
document.getElementById('clear').addEventListener('click', () => {
  if (confirm('مسح كل الجدران؟')) state.clear();
});

setTool('select');
