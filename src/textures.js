import * as THREE from '../vendor/three.module.min.js';

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return { c, ctx: c.getContext('2d') };
}

export function createRockTextures() {
  const size = 512;
  const { c: diffC, ctx: dCtx } = makeCanvas(size);
  const { c: bumpC, ctx: bCtx } = makeCanvas(size);

  // Base sandstone strata
  dCtx.fillStyle = '#a86442';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Horizontal sedimentary rock layers
  for (let y = 0; y < size; y += 4) {
    const wave = Math.sin(y * 0.06) * 18 + Math.sin(y * 0.17) * 9;
    const tone = Math.floor(135 + wave + (Math.random() - 0.5) * 26);
    const r = Math.min(220, Math.max(80, tone + 28));
    const g = Math.min(180, Math.max(50, Math.floor(tone * 0.62)));
    const b = Math.min(140, Math.max(35, Math.floor(tone * 0.42)));
    dCtx.fillStyle = `rgb(${r},${g},${b})`;
    dCtx.fillRect(0, y, size, 4);

    const bv = Math.min(255, Math.max(0, 128 + Math.floor(wave * 2.1 + (Math.random() - 0.5) * 35)));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 4);
  }

  // Fine mineral grain & fractures
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 1 + Math.random() * 4;
    const dark = Math.random() > 0.5;
    dCtx.fillStyle = dark ? 'rgba(45, 22, 14, 0.14)' : 'rgba(240, 200, 160, 0.1)';
    dCtx.fillRect(x, y, w, 2);
    bCtx.fillStyle = dark ? 'rgba(20,20,20,0.22)' : 'rgba(245,245,245,0.18)';
    bCtx.fillRect(x, y, w, 2);
  }

  // Vertical erosion cracks
  for (let i = 0; i < 24; i++) {
    let cx = Math.random() * size;
    let cy = Math.random() * size;
    dCtx.strokeStyle = 'rgba(42, 18, 12, 0.35)';
    bCtx.strokeStyle = 'rgba(15, 15, 15, 0.55)';
    dCtx.lineWidth = 1.5;
    bCtx.lineWidth = 2;
    dCtx.beginPath();
    bCtx.beginPath();
    dCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (Math.random() - 0.5) * 14;
      cy += 10 + Math.random() * 14;
      dCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    dCtx.stroke();
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 16);

  return { map, bumpMap };
}

export function createHullTextures() {
  const size = 256;
  const { c: bumpC, ctx: bCtx } = makeCanvas(size);
  const { c: roughC, ctx: rCtx } = makeCanvas(size);

  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, size, size);

  // Aerospace panel grid & recessed seams
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 2;
  rCtx.strokeStyle = '#c8c8c8';
  rCtx.lineWidth = 2;

  for (let p = 0; p < size; p += 64) {
    bCtx.strokeRect(p + 1, 1, 62, 126);
    bCtx.strokeRect(p + 1, 129, 62, 126);
    rCtx.strokeRect(p + 1, 1, 62, 126);
    rCtx.strokeRect(p + 1, 129, 62, 126);

    // Rivet dots along seams
    bCtx.fillStyle = '#c8c8c8';
    for (let y = 8; y < 256; y += 16) {
      bCtx.fillRect(p + 4, y, 2, 2);
      bCtx.fillRect(p + 58, y, 2, 2);
    }
  }

  // Subtle brushed wear streaks
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 8 + Math.random() * 28;
    rCtx.fillStyle = Math.random() > 0.5 ? 'rgba(220,220,220,0.12)' : 'rgba(40,40,40,0.12)';
    rCtx.fillRect(x, y, 1, len);
  }

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  return { bumpMap, roughnessMap };
}
