// export.js — التصدير إلى Godot.
//   level.glb  : الجدران والطرق والأرضيات (هندسة المستوى)
//   level.json : الأشجار والمجسمات والكاميرات (+ كل البيانات) ليقرأها level_loader.gd

import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

function download(data, name, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJSON(data) {
  const out = {
    format: 'walow-level',
    version: 1,
    units: 'meters',
    up_axis: 'Y',          // نفس Godot: Y للأعلى، والكاميرا تنظر نحو -Z
    walls: data.walls.map(w => ({ a: w.a, b: w.b, height: w.h })),
    roads: data.roads.map(r => ({ type: r.type, width: r.w, points: r.pts })),
    floors: data.floors.map(f => ({
      min: [Math.min(f.a[0], f.b[0]), Math.min(f.a[1], f.b[1])],
      max: [Math.max(f.a[0], f.b[0]), Math.max(f.a[1], f.b[1])]
    })),
    props: data.props.map(p => ({ type: p.type, position: p.pos, rotation_y: p.rot, scale: p.scale })),
    cameras: data.cameras.map(c => ({
      name: c.name, position: c.pos, target: c.target, fov: c.fov, lens_mm: c.lens
    }))
  };
  download(JSON.stringify(out, null, 2), 'level.json', 'application/json');
}

export function exportGLB(view) {
  const group = view.buildExportGroup();
  if (!group.children.length) {
    alert('لا توجد جدران أو طرق أو أرضيات للتصدير.');
    return;
  }
  new GLTFExporter().parse(
    group,
    result => download(new Blob([result], { type: 'model/gltf-binary' }), 'level.glb'),
    err => alert('فشل التصدير: ' + (err && err.message ? err.message : err)),
    { binary: true }
  );
}
