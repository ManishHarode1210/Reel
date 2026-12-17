import * as THREE from 'three';

const FONT_STACK =
  "'Cormorant Garamond', 'Noto Serif', 'Georgia', 'Times New Roman', 'Nirmala UI', 'Malgun Gothic', 'Microsoft YaHei', 'Meiryo', 'Leelawadee UI', 'Ebrima', 'Nyala', 'Sylfaen', 'Segoe UI', serif";

/**
 * Generates a high-resolution texture atlas for all phrases in languageData,
 * along with per-phrase UV rects and natural aspect ratios so each 3D quad
 * displays crisp, unstretched typography across all 117 scripts.
 */
export function createTextAtlas(languages, maxTextureSize = 4096) {
  const size = Math.min(4096, maxTextureSize >= 4096 ? 4096 : 2048);
  const cols = 6;
  const rows = 20; // 120 cells >= 117 languages

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.clearRect(0, 0, size, size);

  const cellW = size / cols;
  const cellH = size / rows;
  const padX = cellW * 0.06;
  const maxTextW = cellW - padX * 2;
  const baseFontSize = Math.round(cellH * 0.54);

  const uvMetrics = new Array(languages.length);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < languages.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = (col + 0.5) * cellW;
    const cy = (row + 0.5) * cellH;
    const text = languages[i].text;

    let fontSize = baseFontSize;
    ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
    let measured = ctx.measureText(text);

    if (measured.width > maxTextW) {
      fontSize = Math.max(16, Math.floor(fontSize * (maxTextW / measured.width)));
      ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
      measured = ctx.measureText(text);
    }

    // Subtle dark halo for crisp contrast when overlapping bright petals in macro view
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, fontSize * 0.085);
    ctx.strokeStyle = 'rgba(4, 1, 6, 0.55)';
    ctx.strokeText(text, cx, cy);

    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, cy);

    // Crop UV horizontally around the centered text so quads match phrase widths tightly
    const occupiedRatio = Math.min(0.96, Math.max(0.28, (measured.width + padX * 0.5) / cellW));
    const uCenter = (col + 0.5) / cols;
    const uSpan = (1 / cols) * occupiedRatio;
    const u0 = uCenter - uSpan * 0.5;
    const v0 = 1 - (row + 1) / rows;
    const vSpan = 1 / rows;

    const aspect = (cellW * occupiedRatio) / cellH;

    uvMetrics[i] = {
      u0,
      v0,
      uSpan,
      vSpan,
      aspect,
      occupiedRatio,
    };
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return { texture, uvMetrics, cols, rows };
}
