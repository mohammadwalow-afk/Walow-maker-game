// models.js — مكتبة المجسمات المستوردة (GLB / FBX من Mixamo وغيره).
// ملاحظة: المجسمات تبقى في ذاكرة الصفحة فقط (لا تُحفظ بعد إغلاق المتصفح)،
// أما مواضعها في المشهد فتُحفظ. عند إعادة فتح الصفحة يظهر مكانها مكعب برتقالي
// حتى تستورد الملف مرة ثانية.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export class ModelLibrary {
  constructor() {
    this.models = new Map();
    this.gltf = new GLTFLoader();
    this.fbx = new FBXLoader();
  }

  names() { return [...this.models.keys()]; }
  get(name) { return this.models.get(name); }

  async importFile(file) {
    const buf = await file.arrayBuffer();
    const ext = file.name.split('.').pop().toLowerCase();
    let obj;
    if (ext === 'glb') {
      obj = await new Promise((res, rej) => this.gltf.parse(buf, '', g => res(g.scene), rej));
    } else if (ext === 'fbx') {
      obj = this.fbx.parse(buf, '');
    } else {
      throw new Error('نوع غير مدعوم: .' + ext + ' (المدعوم: GLB و FBX)');
    }
    const base = file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/g, '_') || 'model';
    return this.register(base, obj);
  }

  register(base, obj) {
    let name = base, n = 2;
    while (this.models.has(name)) name = `${base}_${n++}`;

    const root = new THREE.Group();
    root.add(obj);

    // ملفات FBX من Mixamo غالباً بالسنتيمتر: إن كان الحجم كبيراً جداً نصغّره 100 مرة
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    if (Math.max(size.x, size.y, size.z) > 30) obj.scale.setScalar(0.01);

    // نجعل المجسم واقفاً على الأرض
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    obj.position.y -= box.min.y;

    this.models.set(name, root);
    return name;
  }
}
