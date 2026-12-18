// tools.js — كل أدوات الرسم والتحديد.
// الفكرة: BaseTool يعالج "النقرة القصيرة" (tap) ويحوّلها لنقطة على الأرض،
// أما السحب فيبقى للكاميرا. كل أداة تعيد تعريف tap/hover/finish فقط.

import * as THREE from 'three';
import { HELPER_LAYER, markHelper } from './view.js';
import { lensToFov } from './state.js';

const TAP_MAX_MOVE = 10;   // بكسل
const TAP_MAX_TIME = 500;  // ملّي ثانية

// معاينة مسار أثناء الرسم (خط أصفر + علامة)
class PathPreview {
  constructor(scene) {
    this.scene = scene;
    this.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfacc15 }));
    this.line.frustumCulled = false;
    this.marker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.1, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    markHelper(this.line);
    markHelper(this.marker);
    this.hide();
    scene.add(this.line, this.marker);
  }

  show(points, marker = points[0]) {
    const v = points.map(p => new THREE.Vector3(p[0], 0.08, p[1]));
    this.line.geometry.dispose();
    this.line.geometry = new THREE.BufferGeometry().setFromPoints(v);
    this.line.visible = v.length >= 2;
    if (marker) {
      this.marker.position.set(marker[0], 0.08, marker[1]);
      this.marker.visible = true;
    } else this.marker.visible = false;
  }

  hide() { this.line.visible = this.marker.visible = false; }

  dispose() {
    this.scene.remove(this.line, this.marker);
    this.line.geometry.dispose(); this.line.material.dispose();
    this.marker.geometry.dispose(); this.marker.material.dispose();
  }
}

const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

class BaseTool {
  constructor(ctx) {
    this.ctx = ctx;
    this.canvas = ctx.canvas;
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.down = null;
    this._down = e => this.onDown(e);
    this._up = e => this.onUp(e);
    this._move = e => { if (e.pointerType === 'mouse') this.hover(e); };
  }

  activate() {
    this.canvas.addEventListener('pointerdown', this._down);
    this.canvas.addEventListener('pointerup', this._up);
    this.canvas.addEventListener('pointermove', this._move);
    this.enter();
  }

  deactivate() {
    this.leave();
    this.canvas.removeEventListener('pointerdown', this._down);
    this.canvas.removeEventListener('pointerup', this._up);
    this.canvas.removeEventListener('pointermove', this._move);
    this.down = null;
  }

  // يُعاد تعريفها في الأدوات
  enter() {}
  leave() {}
  tap(e) {}
  hover(e) {}
  finish() {}

  setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
  }

  // نقطة على الأرض [x, z]، مع الالتصاق بالشبكة (snap=0 يلغيه)
  toGround(e, snap = this.ctx.snap) {
    this.setRay(e);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, p)) return null;
    if (!snap) return [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100];
    return [Math.round(p.x / snap) * snap, Math.round(p.z / snap) * snap];
  }

  onDown(e) {
    if (!e.isPrimary) { this.down = null; return; }   // إصبع ثانٍ = تكبير/تصغير
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  }

  onUp(e) {
    if (!e.isPrimary || !this.down) return;
    const d = this.down;
    this.down = null;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved > TAP_MAX_MOVE || performance.now() - d.t > TAP_MAX_TIME) return; // كان سحباً
    this.tap(e);
  }
}

/* ---------------- تحديد ---------------- */
export class SelectTool extends BaseTool {
  enter() { this.ctx.onHint('اضغط على عنصر لتحديده. اسحب لتدوير الكاميرا.'); }

  tap(e) {
    if (this.ctx.isMoveMode()) {
      const pt = this.toGround(e);
      if (pt) this.ctx.moveSelectionTo(pt);
      return;
    }
    this.setRay(e);
    this.raycaster.layers.enable(HELPER_LAYER);   // لنلتقط علامات الكاميرا أيضاً
    this.ctx.setSelection(this.ctx.view.pick(this.raycaster));
  }
}

/* ---------------- جدار ---------------- */
export class WallTool extends BaseTool {
  enter() {
    this.start = null;
    this.pv = new PathPreview(this.ctx.scene);
    this.ctx.onHint('اضغط لبداية الجدار ثم لنهايته. Done لإنهاء السلسلة.');
  }
  leave() { this.pv.dispose(); this.start = null; this.ctx.request(); }
  finish() { this.start = null; this.pv.hide(); this.ctx.request(); }

  tap(e) {
    const pt = this.toGround(e);
    if (!pt) return;
    if (!this.start) {
      this.start = pt;
      this.pv.show([pt]);
      this.ctx.onHint('اضغط لتحديد نهاية الجدار.');
    } else if (!same(pt, this.start)) {
      this.ctx.state.add('walls', { a: this.start, b: pt, h: 3 });
      this.start = pt;                  // نكمل من النهاية
      this.pv.show([pt]);
    }
    this.ctx.request();
  }

  hover(e) {
    if (!this.start) return;
    const pt = this.toGround(e);
    if (pt) { this.pv.show([this.start, pt], this.start); this.ctx.request(); }
  }
}

/* ---------------- طريق / رصيف ---------------- */
export class RoadTool extends BaseTool {
  constructor(ctx, type) {
    super(ctx);
    this.type = type;                       // 'road' | 'sidewalk'
    this.width = type === 'road' ? 4 : 1.5;
  }

  enter() {
    this.pts = [];
    this.pv = new PathPreview(this.ctx.scene);
    this.ctx.onHint('اضغط لإضافة نقاط المسار. اضغط آخر نقطة مرة ثانية (أو Done) للإنهاء.');
  }
  leave() { this.finish(); this.pv.dispose(); }

  finish() {
    if (this.pts.length >= 2) {
      this.ctx.state.add('roads', { pts: [...this.pts], w: this.width, type: this.type });
    }
    this.pts = [];
    this.pv.hide();
    this.ctx.request();
  }

  tap(e) {
    const pt = this.toGround(e);
    if (!pt) return;
    if (same(pt, this.pts[this.pts.length - 1])) { this.finish(); return; }
    this.pts.push(pt);
    this.pv.show(this.pts, pt);
    this.ctx.request();
  }

  hover(e) {
    if (!this.pts.length) return;
    const pt = this.toGround(e);
    if (pt) { this.pv.show([...this.pts, pt], this.pts[this.pts.length - 1]); this.ctx.request(); }
  }
}

/* ---------------- أرضية (مستطيل) ---------------- */
const rect = (a, b) => [a, [b[0], a[1]], b, [a[0], b[1]], a];

export class FloorTool extends BaseTool {
  enter() {
    this.a = null;
    this.pv = new PathPreview(this.ctx.scene);
    this.ctx.onHint('اضغط الزاوية الأولى ثم الزاوية المقابلة.');
  }
  leave() { this.pv.dispose(); this.a = null; this.ctx.request(); }
  finish() { this.a = null; this.pv.hide(); this.ctx.request(); }

  tap(e) {
    const pt = this.toGround(e);
    if (!pt) return;
    if (!this.a) {
      this.a = pt;
      this.pv.show([pt]);
    } else if (pt[0] !== this.a[0] && pt[1] !== this.a[1]) {
      this.ctx.state.add('floors', { a: this.a, b: pt });
      this.finish();
      return;
    }
    this.ctx.request();
  }

  hover(e) {
    if (!this.a) return;
    const pt = this.toGround(e);
    if (pt) { this.pv.show(rect(this.a, pt), this.a); this.ctx.request(); }
  }
}

/* ---------------- مجسمات (أشجار/صخور/ملفات مستوردة) ---------------- */
export class PropTool extends BaseTool {
  enter() { this.ctx.onHint('اختر النوع من الصف الثاني ثم اضغط على الأرض لوضعه.'); }

  tap(e) {
    const pt = this.toGround(e, 0);        // بدون التصاق: المواضع أطبع للأشجار
    if (!pt) return;
    const type = this.ctx.getPropType();
    const isModel = type.startsWith('model:');
    this.ctx.state.add('props', {
      type,
      pos: [pt[0], 0, pt[1]],
      rot: isModel ? 0 : +(Math.random() * Math.PI * 2).toFixed(2),
      scale: isModel ? 1 : +(0.8 + Math.random() * 0.5).toFixed(2)
    });
  }
}

/* ---------------- كاميرا ---------------- */
export class CameraTool extends BaseTool {
  enter() {
    this.first = null;
    this.pv = new PathPreview(this.ctx.scene);
    this.ctx.onHint('اضغط موضع الكاميرا، ثم اضغط النقطة التي تنظر إليها.');
  }
  leave() { this.pv.dispose(); this.first = null; this.ctx.request(); }
  finish() { this.first = null; this.pv.hide(); this.ctx.request(); }

  tap(e) {
    const pt = this.toGround(e);
    if (!pt) return;
    if (!this.first) {
      this.first = pt;
      this.pv.show([pt]);
      this.ctx.onHint('الآن اضغط نقطة الهدف (اتجاه النظر).');
    } else if (!same(pt, this.first)) {
      const n = this.ctx.state.data.cameras.length;
      const index = this.ctx.state.add('cameras', {
        name: `Shot ${n + 1}`,
        pos: [this.first[0], 1.7, this.first[1]],
        target: [pt[0], 1.5, pt[1]],
        lens: 35,
        fov: lensToFov(35)
      });
      this.finish();
      this.ctx.setSelection({ kind: 'cameras', index });
      return;
    }
    this.ctx.request();
  }

  hover(e) {
    if (!this.first) return;
    const pt = this.toGround(e);
    if (pt) { this.pv.show([this.first, pt]); this.ctx.request(); }
  }
}
