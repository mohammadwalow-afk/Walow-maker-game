// wall-tool.js — أداة الجدار.
// نقرة (أو لمسة) أولى = بداية الجدار، الثانية = نهايته، ثم يستمر الرسم من النهاية.
// السحب لا يضع نقطة، فيبقى تدوير الكاميرا بالإصبع سليماً.

import * as THREE from 'three';

const TAP_MAX_MOVE = 10;   // بكسل: أكثر من هذا يعتبر سحباً لا نقرة
const TAP_MAX_TIME = 500;  // ملّي ثانية

export class WallTool {
  constructor({ canvas, camera, scene, state, request, onHint, snap = 0.5 }) {
    this.canvas = canvas;
    this.camera = camera;
    this.state = state;
    this.request = request;       // يطلب إعادة رسم
    this.onHint = onHint;
    this.snap = snap;

    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); // الأرض y=0
    this.ray = new THREE.Raycaster();
    this.start = null;            // [x, z] نقطة بداية الجدار الحالي
    this.down = null;

    // معاينة: خط من البداية إلى المؤشر + علامة عند البداية
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xfacc15 }));
    this.marker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.1, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.line.visible = this.marker.visible = false;
    scene.add(this.line, this.marker);

    this._down = e => this.onDown(e);
    this._up = e => this.onUp(e);
    this._move = e => this.onMove(e);
  }

  activate() {
    this.canvas.addEventListener('pointerdown', this._down);
    this.canvas.addEventListener('pointerup', this._up);
    this.canvas.addEventListener('pointermove', this._move);
    this.onHint('اضغط لوضع بداية الجدار، ثم اضغط لنهايته. اسحب لتدوير الكاميرا.');
  }

  deactivate() {
    this.canvas.removeEventListener('pointerdown', this._down);
    this.canvas.removeEventListener('pointerup', this._up);
    this.canvas.removeEventListener('pointermove', this._move);
    this.start = null;
    this.line.visible = this.marker.visible = false;
    this.request();
  }

  // تحويل موضع اللمس إلى نقطة على الأرض مع الالتصاق بالشبكة
  toGround(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1
    );
    this.ray.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.ground, p)) return null; // نظرنا للسماء
    const s = this.snap;
    return [Math.round(p.x / s) * s, Math.round(p.z / s) * s];
  }

  onDown(e) {
    // إصبع ثانٍ = تكبير/تصغير، لا نقرة
    if (!e.isPrimary) { this.down = null; return; }
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  }

  onUp(e) {
    if (!e.isPrimary || !this.down) return;
    const d = this.down;
    this.down = null;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved > TAP_MAX_MOVE || performance.now() - d.t > TAP_MAX_TIME) return; // كان سحباً

    const pt = this.toGround(e);
    if (!pt) return;

    if (!this.start) {
      this.start = pt;
      this.marker.position.set(pt[0], 0.05, pt[1]);
      this.marker.visible = true;
      this.setLine(pt, pt);
      this.onHint('اضغط لتحديد نهاية الجدار.');
    } else {
      if (pt[0] !== this.start[0] || pt[1] !== this.start[1]) {
        this.state.addWall(this.start, pt);
        this.start = pt; // نكمل من النهاية
        this.marker.position.set(pt[0], 0.05, pt[1]);
        this.setLine(pt, pt);
      }
    }
    this.request();
  }

  // معاينة الخط تعمل مع الماوس فقط (اللمس ليس فيه تحويم)
  onMove(e) {
    if (e.pointerType !== 'mouse' || !this.start) return;
    const pt = this.toGround(e);
    if (pt) { this.setLine(this.start, pt); this.request(); }
  }

  setLine(a, b) {
    const pos = this.line.geometry.attributes.position;
    pos.setXYZ(0, a[0], 0.05, a[1]);
    pos.setXYZ(1, b[0], 0.05, b[1]);
    pos.needsUpdate = true;
    this.line.visible = true;
  }
}
