import * as THREE from 'three';

interface TextureBundle {
  marbleMap: THREE.CanvasTexture;
  marbleRoughness: THREE.CanvasTexture;
  carpetMap: THREE.CanvasTexture;
  damaskMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  goldBrocadeMap: THREE.CanvasTexture;
}

let cachedBundle: TextureBundle | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureRepeat(tex: THREE.CanvasTexture, rx: number, ry: number, srgb = true): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates deterministic, high-resolution PBR textures using offscreen canvases.
 * Cached singleton so textures are shared across all meshes and never re-allocated.
 */
export function getWeddingTextures(): TextureBundle {
  if (cachedBundle) return cachedBundle;

  // 1. Polished Veined Ivory Marble Floor
  const [mCan, mCtx] = makeCanvas(512, 512);
  mCtx.fillStyle = '#F3EAE0';
  mCtx.fillRect(0, 0, 512, 512);
  // Subtle tile grid & warm veining
  mCtx.strokeStyle = 'rgba(186, 164, 138, 0.25)';
  mCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    mCtx.beginPath();
    mCtx.moveTo(i, 0);
    mCtx.lineTo(i, 512);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, i);
    mCtx.lineTo(512, i);
    mCtx.stroke();
  }
  for (let v = 0; v < 22; v++) {
    mCtx.strokeStyle = v % 2 === 0 ? 'rgba(200, 174, 140, 0.22)' : 'rgba(255, 250, 244, 0.45)';
    mCtx.lineWidth = 1.2 + (v % 3) * 0.7;
    mCtx.beginPath();
    let x = (v * 67) % 512;
    let y = (v * 41) % 512;
    mCtx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += 45 + ((v * s * 13) % 40);
      y += ((s % 2 === 0 ? 1 : -1) * (15 + ((v * 11) % 25)));
      mCtx.lineTo(x % 512, y % 512);
    }
    mCtx.stroke();
  }
  const marbleMap = configureRepeat(new THREE.CanvasTexture(mCan), 10, 14, true);

  // Marble Roughness Map (polished center, slightly rougher grout lines)
  const [mrCan, mrCtx] = makeCanvas(256, 256);
  mrCtx.fillStyle = '#383838'; // ~0.22 roughness
  mrCtx.fillRect(0, 0, 256, 256);
  mrCtx.strokeStyle = '#909090';
  mrCtx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    mrCtx.strokeRect(i, 0, 64, 256);
    mrCtx.strokeRect(0, i, 256, 64);
  }
  const marbleRoughness = configureRepeat(new THREE.CanvasTexture(mrCan), 10, 14, false);

  // 2. Royal Maroon & Gold Mandala Carpet
  const [cCan, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#6B0A22';
  cCtx.fillRect(0, 0, 256, 256);
  // Subtle woven diamond lattice
  cCtx.strokeStyle = 'rgba(200, 164, 92, 0.24)';
  cCtx.lineWidth = 1.5;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      cCtx.beginPath();
      cCtx.moveTo(x + 16, y + 4);
      cCtx.lineTo(x + 28, y + 16);
      cCtx.lineTo(x + 16, y + 28);
      cCtx.lineTo(x + 4, y + 16);
      cCtx.closePath();
      cCtx.stroke();
    }
  }
  // Center gold medallion
  cCtx.strokeStyle = 'rgba(218, 180, 102, 0.45)';
  cCtx.lineWidth = 2;
  cCtx.beginPath();
  cCtx.arc(128, 128, 44, 0, Math.PI * 2);
  cCtx.stroke();
  cCtx.beginPath();
  cCtx.arc(128, 128, 22, 0, Math.PI * 2);
  cCtx.stroke();
  const carpetMap = configureRepeat(new THREE.CanvasTexture(cCan), 1, 10, true);

  // 3. Ivory Damask Tablecloth
  const [dCan, dCtx] = makeCanvas(256, 256);
  dCtx.fillStyle = '#FBF4E9';
  dCtx.fillRect(0, 0, 256, 256);
  dCtx.strokeStyle = 'rgba(220, 204, 180, 0.4)';
  dCtx.lineWidth = 1.2;
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      dCtx.beginPath();
      dCtx.arc(x, y, 10, 0, Math.PI * 2);
      dCtx.stroke();
    }
  }
  const damaskMap = configureRepeat(new THREE.CanvasTexture(dCan), 3, 3, true);

  // 4. Carved Rosewood Doors
  const [wCan, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#5A2B14';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    wCtx.fillStyle = i % 2 === 0 ? 'rgba(40, 16, 6, 0.25)' : 'rgba(115, 58, 28, 0.2)';
    wCtx.fillRect((i * 19) % 256, 0, 4 + (i % 5), 256);
  }
  const woodMap = configureRepeat(new THREE.CanvasTexture(wCan), 1, 1, true);

  // 5. Gold Brocade Fabric
  const [gCan, gCtx] = makeCanvas(128, 128);
  gCtx.fillStyle = '#C8A45C';
  gCtx.fillRect(0, 0, 128, 128);
  gCtx.fillStyle = 'rgba(255, 240, 195, 0.35)';
  for (let y = 0; y < 128; y += 16) {
    for (let x = 0; x < 128; x += 16) {
      gCtx.fillRect(x + 6, y + 6, 4, 4);
    }
  }
  const goldBrocadeMap = configureRepeat(new THREE.CanvasTexture(gCan), 4, 4, true);

  cachedBundle = {
    marbleMap,
    marbleRoughness,
    carpetMap,
    damaskMap,
    woodMap,
    goldBrocadeMap,
  };
  return cachedBundle;
}
