import * as THREE from 'three';
import { ARENA, drawCaps, MAP_NAME, MAP_SPAN } from './terrain.js';

const P = new THREE.Vector3(), M4 = new THREE.Matrix4();
const stateCol = (f) => f <= 0 ? '#151515' : f < .5 ? '#ff5a1a' : f < .99 ? '#ffb020' : '#3ecf6e';

// Top-down 2D damage diagram of the vehicle you are in. Built from the real model, so it always matches.
export function drawDamage(ctx, unit, flash) {
  const c = ctx.canvas, W = c.width, H = c.height, v = unit.v;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(8,12,16,.55)'; ctx.fillRect(0, 0, W, H);
  const span = unit.air ? Math.max(v.L, v.W) * 2.15 : Math.max(v.L, v.W * 1.9) * 1.12, s = (H - 34) / span, cx = W / 2, cy = H / 2 - 6;
  v.root.updateMatrixWorld(true);
  const inv = M4.copy(v.root.matrixWorld).invert();
  const tx = (p) => [cx - p.x * s, cy - p.z * s];
  const boxPoly = (obj, w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => tx(P.set(x, 0, z).applyMatrix4(obj.matrixWorld).applyMatrix4(inv)));
  const poly = (pts, fill, stroke, lw = 1.5) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); } };
  const L = v.L, Wd = v.W;
  if (unit.air && v.outline) {
    poly(v.outline.map(([x, z]) => [cx - x * s, cy - z * s]), 'rgba(255,255,255,.06)', '#e5e7eb');
    if (unit.air === 'heli') { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(cx, cy - (v.rotorZ || 0) * s, Math.min(H / 2, (v.rotorR || 7) * s), 0, 6.3); ctx.stroke(); }
  } else {
    // hull outline with a pointed / sloped nose
    const n = unit.spec.m.kind === 'wheeled' ? unit.spec.m.nose * .5 : .25;
    poly([[Wd / 2, -L / 2], [Wd / 2, L / 2 - n], [Wd / 2 - .3, L / 2], [-Wd / 2 + .3, L / 2], [-Wd / 2, L / 2 - n], [-Wd / 2, -L / 2]].map(([x, z]) => [cx - x * s, cy - z * s]), 'rgba(255,255,255,.07)', '#e5e7eb', 2);
  }
  // modules
  // The gun barrel is drawn last so it always sits on top of the hull parts, like the turret does on the real tank.
  const order = ['fuel', 'radiator', 'trans', 'engine', 'ammo', 'launcher', 'tdrive', 'breech', 'rotor', 'tail', 'wing', 'track', 'wheel', 'crew', 'barrel'];
  // Draw hull and running-gear modules first. Anything parented under the turret
  // (including its gun group) is drawn afterwards so tracks cannot cover it.
  const followsTurret = (mod) => {
    let parent = mod.parent;
    while (parent) {
      if (parent === v.tu) return true;
      parent = parent.parent;
    }
    return false;
  };
  const mods = v.modules.slice().sort((a, b) => {
    const turretA = followsTurret(a), turretB = followsTurret(b);
    if (turretA !== turretB) return turretA ? 1 : -1;
    return order.indexOf(a.kind) - order.indexOf(b.kind);
  });
  for (const m of mods) {
    const f = m.hp / m.max, fl = flash && flash.has(m.id) && (performance.now() / 120 | 0) % 2;
    if (m.kind === 'wheel') { const w = v.wheels.find((w) => w.mod === m); if (w && !w.g.visible) { poly(boxPoly(m.hb, m.size[0], m.size[2]), null, '#ff3030', 1); continue; } }
    if (m.kind === 'crew') {
      m.hb.getWorldPosition(P).applyMatrix4(inv); const [x, y] = tx(P);
      const knockedOut = f <= 0;
      const switchedOutKO = knockedOut && Number.isInteger(m.replacedBy);
      const reassignedCrew = !knockedOut && !!m.replacementFor;
      const displayAsKO = !switchedOutKO && (knockedOut || reassignedCrew);
      const radius = Math.max(4, .26 * s);
      ctx.fillStyle = fl && !displayAsKO ? '#fff'
        : switchedOutKO ? '#55a8e8'
        : displayAsKO ? '#050505'
        : f < .99 ? '#ffb020' : '#55a8e8';
      ctx.beginPath(); ctx.arc(x, y, radius, 0, 6.3); ctx.fill();
      ctx.strokeStyle = displayAsKO ? '#ff3038' : '#0b1220';
      ctx.lineWidth = displayAsKO ? 2.5 : 1.5;
      ctx.stroke();
      if (reassignedCrew) {
        const roleTag = String(m.role || '').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
        ctx.font = '700 8px system-ui';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText(roleTag, x + radius + 2, y + 3);
      }
      const switching = knockedOut && !switchedOutKO && typeof unit.isCrewSwitching === 'function' && unit.isCrewSwitching(m.role);
      if (switching) {
        const startedAt = Number(unit.deadT?.[m.role]);
        const elapsed = Number.isFinite(startedAt)
          ? Math.max(0, Math.min(10, unit.time - startedAt))
          : 0;
        ctx.beginPath();
        ctx.strokeStyle = '#ffd22e';
        ctx.lineWidth = 2.5;
        ctx.arc(x, y, radius + 8.5, -Math.PI / 2, -Math.PI / 2 + elapsed / 10 * Math.PI * 2);
        ctx.stroke();
      }
      continue;
    }
    if (m.kind === 'barrel' && m.size[2] > .1) {
      ctx.lineCap = 'round';
      if (unit.name === 'ZSU-23-4 Shilka') {
        // The 2D top-down card shows only the upper pair of the Shilka's four barrels.
        // They share the barrel module's current condition colour.
        const pair = [-.22, .22];
        const lw = Math.max(2, s * .045);
        pair.forEach((x) => {
          const a = tx(P.set(x, 0, -m.size[2] / 2).applyMatrix4(m.hb.matrixWorld).applyMatrix4(inv));
          const b = tx(P.set(x, 0, m.size[2] / 2).applyMatrix4(m.hb.matrixWorld).applyMatrix4(inv));
          ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = lw + 2;
          ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
          ctx.strokeStyle = fl ? '#fff' : stateCol(f); ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
        });
      } else {
        const a = tx(P.set(0, 0, -m.size[2] / 2).applyMatrix4(m.hb.matrixWorld).applyMatrix4(inv));
        const b = tx(P.set(0, 0, m.size[2] / 2).applyMatrix4(m.hb.matrixWorld).applyMatrix4(inv));
        const lw = Math.max(3, m.size[0] * s * .8);
        ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = lw + 2.5;
        ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
        ctx.strokeStyle = fl ? '#fff' : stateCol(f); ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      continue;
    }
    const pts = boxPoly(m.hb, m.size[0], m.size[2]);
    const base = m.kind === 'track' || m.kind === 'wheel' ? (f <= 0 ? '#151515' : f < .99 ? '#ffb020' : '#6b7280') : stateCol(f);
    poly(pts, fl ? '#ffffff' : base, 'rgba(0,0,0,.55)', 1);
    if (m.kind === 'track' && f > 0 && f < .99) { ctx.fillStyle = '#ff5a1a'; const [x, y] = pts[0]; ctx.fillRect(x - 1, y, 3, -(1 - f) * (pts[0][1] - pts[3][1])); }
  }
  // turret outline
  if (!unit.air && v.tu) { const T = unit.spec.m.tur; poly(boxPoly(v.tu, T.w, T.l), null, '#e5e7eb', 1.5); }
  // damaged parts list (top-left of the panel)
  const bad = v.modules.filter((m) => m.hp < m.max).sort((a, b) => a.hp / a.max - b.hp / b.max);
  ctx.font = '600 10px system-ui'; ctx.textAlign = 'left';
  bad.slice(0, 6).forEach((m, i) => { const f = m.hp / m.max; ctx.fillStyle = f <= 0 ? '#ff6a6a' : f < .5 ? '#ff9a4a' : '#ffd060'; ctx.fillText((f <= 0 ? '✖ ' : '● ') + m.nm + (f > 0 ? ' ' + Math.round(f * 100) + '%' : ''), 6, 28 + i * 12); });
  if (bad.length > 6) { ctx.fillStyle = '#cbd5e1'; ctx.fillText('+' + (bad.length - 6) + ' more', 6, 28 + 6 * 12); }
  // legend
  ctx.font = '600 10px system-ui'; ctx.textAlign = 'left';
  [['#3ecf6e', 'OK'], ['#ffb020', 'Damaged'], ['#ff5a1a', 'Critical'], ['#151515', 'Destroyed']].forEach(([c2, t], i) => { ctx.fillStyle = c2; ctx.fillRect(6 + i * 58, H - 14, 9, 9); ctx.fillStyle = '#e5e7eb'; ctx.fillText(t, 18 + i * 58, H - 6); });
  ctx.textAlign = 'center'; ctx.fillStyle = '#f3f4f6'; ctx.font = '700 11px system-ui'; ctx.fillText(unit.name, W / 2, 13);
}

// Small north-up minimap (top-right).
export function drawMini(ctx, img, player, units, R = 120, caps, rw, hideEnemies = false) {
  const c = ctx.canvas, S = c.width; ctx.clearRect(0, 0, S, S);
  ctx.save(); ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, 6.3); ctx.clip();
  const HS = MAP_SPAN / 2, k = img.width / MAP_SPAN, sx = (player.x + HS) * k - R * k, sz = (player.z + HS) * k - R * k;
  ctx.fillStyle = '#26331f'; ctx.fillRect(0, 0, S, S);
  ctx.drawImage(img, sx, sz, 2 * R * k, 2 * R * k, 0, 0, S, S);
  const m = S / (2 * R), tx = (x, z) => [S / 2 + (x - player.x) * m, S / 2 + (z - player.z) * m];
  drawCaps(ctx, caps, tx, m, player.team || 0);
  // airfield: runway strip with a plane icon (it sits outside the ground battle area)
  if (rw) { const [x, y] = tx(rw.x, rw.z); ctx.save(); ctx.translate(x, y); ctx.rotate(-rw.hd + Math.PI / 2); ctx.fillStyle = 'rgba(40,40,40,.85)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; const L = Math.max(10, rw.len * m), Wd = Math.max(4, rw.w * m); ctx.fillRect(-L / 2, -Wd / 2, L, Wd); ctx.strokeRect(-L / 2, -Wd / 2, L, Wd); ctx.restore(); ctx.fillStyle = '#fff'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('✈', Math.max(8, Math.min(S - 8, x)), Math.max(14, Math.min(S - 4, y - 6))); }
  for (const u of units) {
    if (u === player) continue;
    const friendly = (u.team || 0) === (player.team || 0);
    if (hideEnemies && !friendly) continue;
    const [x, y] = tx(u.x, u.z);
    if (Math.hypot(x - S / 2, y - S / 2) > S / 2) continue;
    arrow(ctx, x, y, u.hd, u.alive ? (friendly ? '#4ade80' : '#ef4444') : '#555', 5);
  }
  arrow(ctx, S / 2, S / 2, player.hd, '#fde047', 7);
  ctx.restore(); ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, 6.3); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText('N', S / 2, 12);
}
function arrow(ctx, x, y, hd, col, r) {
  // map: +x → right on canvas (east), +z → down (south). Heading hd: forward = (sin, cos).
  const fx = Math.sin(hd), fz = Math.cos(hd);
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath();
  ctx.moveTo(x + fx * r * 1.4, y + fz * r * 1.4); ctx.lineTo(x - fx * r + fz * r * .8, y - fz * r - fx * r * .8); ctx.lineTo(x - fx * r - fz * r * .8, y - fz * r + fx * r * .8); ctx.closePath(); ctx.fill(); ctx.stroke();
}

// Whole battlefield (M key).
export function drawFull(ctx, img, player, units, wave, caps, hideEnemies = false) {
  const c = ctx.canvas, S = c.width; ctx.clearRect(0, 0, S, S);
  ctx.drawImage(img, 0, 0, S, S);
  const HS = MAP_SPAN / 2, k = S / MAP_SPAN, tx = (x, z) => [(x + HS) * k, (z + HS) * k];
  drawCaps(ctx, caps, tx, k, player.team || 0);
  for (const u of units) {
    if (u === player) continue;
    const friendly = (u.team || 0) === (player.team || 0);
    if (hideEnemies && !friendly) continue;
    const [x, y] = tx(Math.max(-HS, Math.min(HS, u.x)), Math.max(-HS, Math.min(HS, u.z)));
    if (!u.alive) { ctx.strokeStyle = '#222'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke(); continue; }
    arrow(ctx, x, y, u.hd, friendly ? '#4ade80' : '#ef4444', 8);
  }
  const [px, py] = tx(Math.max(-HS, Math.min(HS, player.x)), Math.max(-HS, Math.min(HS, player.z)));
  arrow(ctx, px, py, player.hd, '#fde047', 11);
  ctx.fillStyle = '#fde047'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('YOU', px, py - 16);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, S - 26, S, 26); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = '600 12px system-ui';
  ctx.fillText(`${MAP_NAME} · Wave ${wave} · ${units.filter((u) => u.team && u.alive).length} enemies left · battle area ±${ARENA} m · press M to close`, 10, S - 9);
}
