// state.js — مصدر الحقيقة الوحيد للمشهد.
// بيانات بسيطة (JSON) بلا أي علاقة بـ Three.js، فيسهل الحفظ والتراجع والتصدير لاحقاً.

const KEY = 'level_planner_scene';

export class State {
  constructor() {
    this.data = { walls: [] };   // كل جدار: { a:[x,z], b:[x,z], h: الارتفاع }
    this.history = [];           // لقطات سابقة للتراجع (Undo)
    this.listeners = [];
    this.load();
  }

  onChange(fn) { this.listeners.push(fn); }

  emit() {
    this.save();
    this.listeners.forEach(fn => fn(this.data));
  }

  // نحفظ نسخة قبل كل تعديل
  snapshot() {
    this.history.push(JSON.stringify(this.data));
    if (this.history.length > 50) this.history.shift();
  }

  addWall(a, b, h = 3) {
    this.snapshot();
    this.data.walls.push({ a, b, h });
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
    this.data = { walls: [] };
    this.emit();
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) {}
  }

  load() {
    try {
      const s = localStorage.getItem(KEY);
      if (s) this.data = JSON.parse(s);
    } catch (e) {}
  }
}
