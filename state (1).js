// state.js — مصدر الحقيقة الوحيد للمشهد (بيانات JSON بسيطة، بلا Three.js).
//
// walls   : { a:[x,z], b:[x,z], h }                 جدار من نقطة لنقطة
// roads   : { pts:[[x,z],...], w, type }            type = 'road' | 'sidewalk'
// floors  : { a:[x,z], b:[x,z] }                    مستطيل بين زاويتين
// props   : { type, pos:[x,y,z], rot, scale }       شجرة/صخرة/مجسم 'model:اسم'
// cameras : { name, pos:[x,y,z], target:[x,y,z], fov }

const KEY = 'level_planner_scene';
const empty = () => ({ walls: [], roads: [], floors: [], props: [], cameras: [] });

// زاوية الرؤية الرأسية (بالدرجات) من البعد البؤري (مم)، لحساس عرضه 36مم وبنسبة 16:9
export const lensToFov = mm => +((2 * Math.atan(10.125 / mm) * 180) / Math.PI).toFixed(2);

// نقطة "مرجعية" لكل عنصر (للتحديد والنقل)
export function anchorOf(kind, it) {
  switch (kind) {
    case 'walls':
    case 'floors':
      return [(it.a[0] + it.b[0]) / 2, (it.a[1] + it.b[1]) / 2];
    case 'roads': {
      const m = it.pts[Math.floor(it.pts.length / 2)];
      return [m[0], m[1]];
    }
    default: // props, cameras
      return [it.pos[0], it.pos[2]];
  }
}

export class State {
  constructor() {
    this.data = empty();
    this.history = [];      // لقطات للتراجع
    this.listeners = [];
    this.load();
  }

  onChange(fn) { this.listeners.push(fn); }

  emit() {
    this.save();
    this.listeners.forEach(fn => fn(this.data));
  }

  snapshot() {
    this.history.push(JSON.stringify(this.data));
    if (this.history.length > 50) this.history.shift();
  }

  add(kind, item) {
    this.snapshot();
    this.data[kind].push(item);
    this.emit();
    return this.data[kind].length - 1;
  }

  remove(kind, i) {
    if (!this.data[kind][i]) return;
    this.snapshot();
    this.data[kind].splice(i, 1);
    this.emit();
  }

  // تعديل حقول عنصر (مثل عدسة الكاميرا وارتفاعها)
  update(kind, i, patch) {
    const it = this.data[kind][i];
    if (!it) return;
    this.snapshot();
    Object.assign(it, patch);
    this.emit();
  }

  move(kind, i, dx, dz) {
    const it = this.data[kind][i];
    if (!it) return;
    this.snapshot();
    const sh = p => [p[0] + dx, p[1] + dz];
    switch (kind) {
      case 'walls':
      case 'floors': it.a = sh(it.a); it.b = sh(it.b); break;
      case 'roads': it.pts = it.pts.map(sh); break;
      case 'props': it.pos[0] += dx; it.pos[2] += dz; break;
      case 'cameras':
        it.pos[0] += dx; it.pos[2] += dz;
        it.target[0] += dx; it.target[2] += dz;
        break;
    }
    this.emit();
  }

  // تدوير مجسم، أو تدوير اتجاه نظر الكاميرا حول موضعها
  rotate(kind, i, delta) {
    const it = this.data[kind][i];
    if (!it) return;
    if (kind === 'props') {
      this.snapshot();
      it.rot = +(((it.rot + delta) % (Math.PI * 2)).toFixed(4));
    } else if (kind === 'cameras') {
      this.snapshot();
      const dx = it.target[0] - it.pos[0], dz = it.target[2] - it.pos[2];
      const c = Math.cos(delta), s = Math.sin(delta);
      it.target[0] = it.pos[0] + dx * c + dz * s;
      it.target[2] = it.pos[2] - dx * s + dz * c;
    } else return;
    this.emit();
  }

  undo() {
    const last = this.history.pop();
    if (!last) return;
    this.data = JSON.parse(last);
    this.emit();
  }

  clear() {
    this.snapshot();
    this.data = empty();
    this.emit();
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) {}
  }

  load() {
    try {
      const s = localStorage.getItem(KEY);
      if (s) this.data = { ...empty(), ...JSON.parse(s) };
    } catch (e) {}
  }
}
