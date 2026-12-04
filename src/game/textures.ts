import * as THREE from 'three';
import { MapId } from './types';

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainTexture(mapId: MapId, maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    (ctx, s) => {
      if (mapId === 'jaipur_dunes') {
        ctx.fillStyle = '#bd8c58';
        ctx.fillRect(0, 0, s, s);
        // Wind-blown sand ripples and gravel flecks
        for (let y = 0; y < s; y += 8) {
          ctx.fillStyle = y % 16 === 0 ? 'rgba(155, 102, 54, 0.25)' : 'rgba(224, 184, 130, 0.18)';
          ctx.beginPath();
          ctx.moveTo(0, y);
          for (let x = 0; x <= s; x += 32) {
            ctx.lineTo(x, y + Math.sin((x / s) * Math.PI * 4) * 4);
          }
          ctx.lineTo(s, y + 6);
          ctx.lineTo(0, y + 6);
          ctx.closePath();
          ctx.fill();
        }
        for (let i = 0; i < 1600; i++) {
          const rx = Math.random() * s;
          const ry = Math.random() * s;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(110, 72, 38, 0.32)' : 'rgba(240, 210, 165, 0.22)';
          ctx.fillRect(rx, ry, 2 + Math.random() * 3, 2);
        }
      } else if (mapId === 'goa_coast') {
        ctx.fillStyle = '#5b7f44';
        ctx.fillRect(0, 0, s, s);
        // Lush tropical grass patches + sandy trail specks
        for (let i = 0; i < 240; i++) {
          const rx = Math.random() * s;
          const ry = Math.random() * s;
          const r = 10 + Math.random() * 28;
          ctx.fillStyle = i % 4 === 0 ? 'rgba(182, 162, 114, 0.24)' : 'rgba(65, 106, 48, 0.28)';
          ctx.beginPath();
          ctx.arc(rx, ry, r, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 1200; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 72, 32, 0.3)' : 'rgba(130, 165, 92, 0.24)';
          ctx.fillRect(Math.random() * s, Math.random() * s, 2, 4);
        }
      } else {
        // Ladakh ridge alpine slate & snow patches
        ctx.fillStyle = '#75808a';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 160; i++) {
          const rx = Math.random() * s;
          const ry = Math.random() * s;
          const r = 12 + Math.random() * 34;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(218, 228, 238, 0.34)' : 'rgba(72, 82, 92, 0.28)';
          ctx.beginPath();
          ctx.arc(rx, ry, r, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 1400; i++) {
          ctx.fillStyle = i % 3 === 0 ? 'rgba(240, 246, 252, 0.35)' : 'rgba(54, 62, 70, 0.35)';
          ctx.fillRect(Math.random() * s, Math.random() * s, 3, 2);
        }
      }
    },
    maxAniso,
    24,
    24,
  );
}

export function createBuildingTexture(mapId: MapId, maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      if (mapId === 'jaipur_dunes') {
        // Rajasthani carved sandstone courses
        ctx.fillStyle = '#c47b50';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(92, 49, 28, 0.45)';
        ctx.lineWidth = 2;
        const rows = 8;
        const rowH = s / rows;
        for (let r = 0; r < rows; r++) {
          const y = r * rowH;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(s, y);
          ctx.stroke();
          const offset = (r % 2) * 32;
          for (let x = offset; x < s; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + rowH);
            ctx.stroke();
          }
        }
        // Subtle ornamental band
        ctx.fillStyle = 'rgba(242, 206, 152, 0.25)';
        ctx.fillRect(0, s * 0.45, s, 14);
      } else if (mapId === 'goa_coast') {
        // Coastal stucco plaster with warm trim
        ctx.fillStyle = '#dfd6c5';
        ctx.fillRect(0, 0, s, s);
        for (let i = 0; i < 600; i++) {
          ctx.fillStyle = 'rgba(120, 108, 90, 0.14)';
          ctx.fillRect(Math.random() * s, Math.random() * s, 4, 4);
        }
        ctx.fillStyle = '#2d6a88';
        ctx.fillRect(0, s - 28, s, 28);
        ctx.fillStyle = '#c88d3a';
        ctx.fillRect(0, s - 32, s, 4);
      } else {
        // Tactical concrete panels with rivets & warning stripe
        ctx.fillStyle = '#606973';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(30, 36, 42, 0.55)';
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, s - 8, s - 8);
        ctx.beginPath();
        ctx.moveTo(0, s / 2);
        ctx.lineTo(s, s / 2);
        ctx.moveTo(s / 2, 0);
        ctx.lineTo(s / 2, s);
        ctx.stroke();
        // Hazard stripe along bottom
        ctx.fillStyle = '#d9821e';
        ctx.fillRect(0, s - 16, s, 16);
        ctx.fillStyle = '#242930';
        for (let x = -16; x < s + 16; x += 24) {
          ctx.beginPath();
          ctx.moveTo(x, s);
          ctx.lineTo(x + 12, s);
          ctx.lineTo(x + 22, s - 16);
          ctx.lineTo(x + 10, s - 16);
          ctx.closePath();
          ctx.fill();
        }
      }
    },
    maxAniso,
    2,
    2,
  );
}

export function createCrateTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#8b6239';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#5a3c1f';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, s - 10, s - 10);
      // Cross planks
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(14, 14);
      ctx.lineTo(s - 14, s - 14);
      ctx.moveTo(s - 14, 14);
      ctx.lineTo(14, s - 14);
      ctx.stroke();
      // Horizontal slats
      ctx.lineWidth = 2;
      for (let y = 32; y < s; y += 32) {
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(s - 10, y);
        ctx.stroke();
      }
      // MB stencil mark
      ctx.fillStyle = '#f2b84b';
      ctx.fillRect(s / 2 - 28, s / 2 - 14, 56, 28);
      ctx.fillStyle = '#231910';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MB-IN', s / 2, s / 2);
    },
    maxAniso,
    1,
    1,
  );
}

export function createGlooWallTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      // Deep cyan-titanium tactical composite with hexagonal energy ribs
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.45, '#1d6fa3');
      grad.addColorStop(1, '#0f2d47');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Hex grid pattern
      ctx.strokeStyle = 'rgba(186, 236, 255, 0.55)';
      ctx.lineWidth = 2;
      const r = 20;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let col = -1; col < s / dx + 2; col++) {
        for (let row = -1; row < s / dy + 2; row++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }

      // Saffron tactical chevron badge in center
      ctx.fillStyle = 'rgba(245, 130, 32, 0.9)';
      ctx.beginPath();
      ctx.moveTo(s / 2, s * 0.36);
      ctx.lineTo(s * 0.66, s * 0.54);
      ctx.lineTo(s * 0.58, s * 0.54);
      ctx.lineTo(s / 2, s * 0.45);
      ctx.lineTo(s * 0.42, s * 0.54);
      ctx.lineTo(s * 0.34, s * 0.54);
      ctx.closePath();
      ctx.fill();
    },
    maxAniso,
    1,
    1,
  );
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
