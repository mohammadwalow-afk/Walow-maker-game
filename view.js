// view.js — يبني مجسمات Three.js من بيانات State (الطبقة المرئية فقط).
// عند أي تغيير نعيد البناء من البيانات: بسيط، وكافٍ للنسخة الأولى.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PROP_DEFS } from './props.js';

// عناصر "مساعدة" (شبكة، علامات الكاميرا، حلقة التحديد...) على طبقة 1:
// الكاميرا الرئيسية ترى الطبقتين، أما نافذة المعاينة (Viewfinder) فترى المشهد النظيف فقط.
export const HELPER_LAYER = 1;
export function markHelper(obj) {
  obj.traverse(o => o.layers.set(HELPER_LAYER));
  return obj;
}

const CAP = 2000;        // أقصى عدد نسخ لكل نوع مجسم
const WALL_T = 0.2;      // سماكة الجدار
const AXIS_Y = new THREE.Vector3(0, 1, 0);

function clearGroup(g, dispose = true) {
  for (const c of [...g.children]) {
    if (dispose) c.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    g.remove(c);
  }
}

// شريط مسطح يتبع مساراً (للطرق والأرصفة)
export function buildStrip(pts, w, y) {
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3);
  const idx = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(i - 1, 0)], next = pts[Math.min(i + 1, n - 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const nx = -dz, nz = dx, hw = w / 2;
    pos.set([
      pts[i][0] + nx * hw, y, pts[i][1] + nz * hw,   // الحافة اليسرى
      pts[i][0] - nx * hw, y, pts[i][1] - nz * hw    // الحافة اليمنى
    ], i * 6);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1,  a + 1, a + 2, a + 3); // الترتيب يجعل الوجه للأعلى
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const PLACEHOLDER_GEO = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const PLACEHOLDER_MAT = new THREE.MeshStandardMaterial({ color: 0xf59e0b });

export class SceneView {
  constructor(scene, library, request) {
    this.library = library;
    this.request = request || (() => {});

    this.root = new THREE.Group();
    scene.add(this.root);

    this.walls = new THREE.Group();
    this.roads = new THREE.Group();
    this.floors = new THREE.Group();
    this.models = new THREE.Group();
    this.cameras = new THREE.Group();
    this.propsInst = new THREE.Group();
    this.root.add(this.walls, this.roads, this.floors, this.models, this.cameras, this.propsInst);

    // أرضية كبيرة (طبقة 0) لتظهر في المعاينة أيضاً
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x2b303b })
    );
    ground.position.y = -0.01;
    this.root.add(ground);

    this.mats = {
      wall: new THREE.MeshStandardMaterial({ color: 0xc9ced8 }),
      road: new THREE.MeshStandardMaterial({ color: 0x2f3238, side: THREE.DoubleSide }),
      sidewalk: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, side: THREE.DoubleSide }),
      floor: new THREE.MeshStandardMaterial({ color: 0x6b7280 }),
      camLine: new THREE.LineBasicMaterial({ color: 0x22d3ee }),
      camBody: new THREE.MeshStandardMaterial({ color: 0x22d3ee })
    };

    // مجسمات مدمجة: InstancedMesh لكل جزء
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this.instances = {};
    for (const [type, def] of Object.entries(PROP_DEFS)) {
      const meshes = def.parts.map(p => {
        const m = new THREE.InstancedMesh(p.geo, p.mat, CAP);
        m.count = 0;
        m.frustumCulled = false;
        m.userData.instType = type;
        this.propsInst.add(m);
        return m;
      });
      this.instances[type] = { meshes, map: [] };
    }

    // حلقة التحديد
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, depthTest: false })
    );
    this.ring.renderOrder = 999;
    this.ring.visible = false;
    markHelper(this.ring);
    scene.add(this.ring);
  }

  rebuild(data) {
    clearGroup(this.walls); clearGroup(this.roads); clearGroup(this.floors);
    clearGroup(this.cameras); clearGroup(this.models, false);

    data.walls.forEach((w, i) => {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
      const len = Math.hypot(dx, dz);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, w.h, WALL_T), this.mats.wall);
      m.position.set((w.a[0] + w.b[0]) / 2, w.h / 2, (w.a[1] + w.b[1]) / 2);
      m.rotation.y = -Math.atan2(dz, dx);
      m.name = `wall_${i}`;
      m.userData = { kind: 'walls', index: i };
      this.walls.add(m);
    });

    data.roads.forEach((r, i) => {
      if (r.pts.length < 2) return;
      const isRoad = r.type === 'road';
      const m = new THREE.Mesh(buildStrip(r.pts, r.w, isRoad ? 0.02 : 0.06), this.mats[isRoad ? 'road' : 'sidewalk']);
      m.name = `${isRoad ? 'road' : 'sidewalk'}_${i}`;
      m.userData = { kind: 'roads', index: i };
      this.roads.add(m);
    });

    data.floors.forEach((f, i) => {
      const w = Math.abs(f.b[0] - f.a[0]), d = Math.abs(f.b[1] - f.a[1]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), this.mats.floor);
      m.position.set((f.a[0] + f.b[0]) / 2, 0.05, (f.a[1] + f.b[1]) / 2);
      m.name = `floor_${i}`;
      m.userData = { kind: 'floors', index: i };
      this.floors.add(m);
    });

    data.cameras.forEach((c, i) => this.cameras.add(this.buildCameraMark(c, i)));

    // مجسمات مدمجة (أشجار/صخور) وملفات مستوردة
    for (const inst of Object.values(this.instances)) inst.map.length = 0;
    data.props.forEach((p, i) => {
      const inst = this.instances[p.type];
      if (inst) {
        if (inst.map.length >= CAP) return;
        const k = inst.map.length;
        inst.map.push(i);
        this._p.set(p.pos[0], p.pos[1], p.pos[2]);
        this._q.setFromAxisAngle(AXIS_Y, p.rot);
        this._s.setScalar(p.scale);
        this._m.compose(this._p, this._q, this._s);
        for (const mesh of inst.meshes) mesh.setMatrixAt(k, this._m);
      } else if (p.type.startsWith('model:')) {
        this.models.add(this.buildModel(p, i));
      }
    });
    for (const inst of Object.values(this.instances)) {
      for (const mesh of inst.meshes) {
        mesh.count = inst.map.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.boundingSphere = null;  // لكي يُعاد حسابها (مهم للتحديد)
        mesh.boundingBox = null;
      }
    }
    this.request();
  }

  buildModel(p, i) {
    const src = this.library.get(p.type.slice(6));
    const g = new THREE.Group();
    g.add(src ? SkeletonUtils.clone(src) : new THREE.Mesh(PLACEHOLDER_GEO, PLACEHOLDER_MAT));
    g.position.set(p.pos[0], p.pos[1], p.pos[2]);
    g.rotation.y = p.rot;
    g.scale.setScalar(p.scale);
    g.name = `${p.type.slice(6)}_${i}`;
    g.userData = { kind: 'props', index: i };
    return g;
  }

  buildCameraMark(c, i) {
    const g = new THREE.Group();
    g.position.set(c.pos[0], c.pos[1], c.pos[2]);
    g.lookAt(new THREE.Vector3(c.target[0], c.target[1], c.target[2]));

    // الهرم يمثل مجال الرؤية (16:9) بطول 2.5 متر
    const d = 2.5;
    const h = Math.tan(THREE.MathUtils.degToRad(c.fov) / 2) * d, w = h * 16 / 9;
    const corners = [[-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d]];
    const pts = [];
    for (const p of corners) pts.push(0, 0, 0, ...p);
    for (let k = 0; k < 4; k++) pts.push(...corners[k], ...corners[(k + 1) % 4]);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(lg, this.mats.camLine));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.4), this.mats.camBody));

    g.name = c.name;
    g.userData = { kind: 'cameras', index: i };
    return markHelper(g);
  }

  // يرجع { kind, index } لأقرب عنصر يصيبه الشعاع
  pick(raycaster) {
    raycaster.params.Line.threshold = 0.25;
    const hits = raycaster.intersectObjects(
      [this.walls, this.roads, this.floors, this.models, this.cameras, this.propsInst], true);
    for (const h of hits) {
      const o = h.object;
      if (o.isInstancedMesh) {
        const idx = this.instances[o.userData.instType].map[h.instanceId];
        if (idx !== undefined) return { kind: 'props', index: idx };
        continue;
      }
      let n = o;
      while (n && !n.userData.kind) n = n.parent;
      if (n) return { kind: n.userData.kind, index: n.userData.index };
    }
    return null;
  }

  showSelection(x, z, r) {
    if (x == null) { this.ring.visible = false; this.request(); return; }
    this.ring.position.set(x, 0.12, z);
    this.ring.scale.setScalar(r);
    this.ring.visible = true;
    this.request();
  }

  // مجموعة للتصدير إلى GLB: الجدران والطرق والأرضيات فقط (الأشجار والكاميرات تذهب في JSON)
  buildExportGroup() {
    const g = new THREE.Group();
    g.name = 'level';
    for (const grp of [this.walls, this.roads, this.floors]) {
      for (const c of grp.children) g.add(c.clone());
    }
    return g;
  }
}
