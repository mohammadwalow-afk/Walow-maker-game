// props.js — تعريف المجسمات المدمجة (أشجار وصخور) بأبسط هندسة ممكنة.
// كل مجسم = أجزاء، وكل جزء يُرسم بـ InstancedMesh واحد، فيمكن رسم مئات الأشجار بخفة.

import * as THREE from 'three';

const mat = c => new THREE.MeshStandardMaterial({ color: c, flatShading: true });

export const PROP_DEFS = {
  tree: {
    label: 'Tree',
    parts: [
      { geo: new THREE.CylinderGeometry(0.12, 0.18, 1.2, 6).translate(0, 0.6, 0), mat: mat(0x6b4a2b) },
      { geo: new THREE.IcosahedronGeometry(0.9, 0).translate(0, 1.9, 0), mat: mat(0x3f9142) }
    ]
  },
  pine: {
    label: 'Pine',
    parts: [
      { geo: new THREE.CylinderGeometry(0.1, 0.15, 1.0, 6).translate(0, 0.5, 0), mat: mat(0x5a3d24) },
      { geo: new THREE.ConeGeometry(0.8, 2.4, 7).translate(0, 2.2, 0), mat: mat(0x2d6a4f) }
    ]
  },
  rock: {
    label: 'Rock',
    parts: [
      { geo: new THREE.DodecahedronGeometry(0.6, 0).scale(1, 0.7, 1).translate(0, 0.35, 0), mat: mat(0x8d949e) }
    ]
  }
};
