import { state, getContrastIsDark } from './state.js';
import { getGroupBounds } from './canvas.js';
import { embedStateInPngBlob, saveLocalDraft } from './import-recovery.js';

export function initShareModal() {
  const modal = document.getElementById('share-modal');
  const canvas = document.getElementById('share-preview-canvas');
  if (!modal || !canvas) return;
  const ctx = canvas.getContext('2d');

  const openBtn = document.getElementById('open-share-btn');
  if (openBtn) {
    openBtn.onclick = () => {
      canvas.width = 540;
      canvas.height = 960;
      renderStorySnapshot(ctx, canvas);
      modal.classList.remove('hidden');
    };
  }

  const closeBtn = document.getElementById('share-close-btn');
  if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');

  const dlBtn = document.getElementById('share-download-btn');
  if (dlBtn) {
    dlBtn.onclick = () => {
      canvas.width = 540;
      canvas.height = 960;
      renderStorySnapshot(ctx, canvas);
      const link = document.createElement('a');
      link.download = `clearmylistyaar-result-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
  }

  const mapBtn = document.getElementById('share-map-btn');
  if (mapBtn) mapBtn.onclick = () => downloadFullCanvasMapPNG();

  const copyBtn = document.getElementById('share-copy-btn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      const total = state.nodes.length;
      const done = state.nodes.filter(n => n.done).length;
      const pct = total === 0 ? 0 : Math.round((done / total) * 100);
      const focusMins = Number(state.focusMinutesLogged) || 0;
      const focusText = focusMins === 0 ? '0 hours (No Pomodoro used)' : `${(focusMins / 60).toFixed(1)} hrs (${focusMins} mins)`;
      const text = `Clear My List Yaar Progress: ${done}/${total} tasks completed (${pct}%) • Focus Time: ${focusText}`;
      navigator.clipboard?.writeText(text);
      copyBtn.textContent = '✓ Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy Text'; }, 1600);
    };
  }
}

export function buildSerializableMapState() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    groups: JSON.parse(JSON.stringify(state.groups || [])),
    groupLinks: JSON.parse(JSON.stringify(state.groupLinks || [])),
    showGroupVisuals: Boolean(state.showGroupVisuals),
    nextGroupId: state.nextGroupId || 1,
    selectedGroupId: state.selectedGroupId ?? null,
    nodes: JSON.parse(JSON.stringify(state.nodes || [])),
    connections: JSON.parse(JSON.stringify(state.connections || [])),
    nextId: state.nextId || 1,
    activeTopology: state.activeTopology || 'grid',
    bgColor: state.bgColor || '#61a6f1',
    themeName: state.themeName || 'Sky Studio',
    focusMinutesLogged: Number(state.focusMinutesLogged) || 0
  };
}

export async function downloadFullCanvasMapPNG() {
  const offCanvas = document.createElement('canvas');
  const ctx = offCanvas.getContext('2d');

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  state.nodes.forEach(n => {
    const el = document.querySelector(`.task-node[data-id="${n.id}"]`);
    const w = el ? el.offsetWidth : 210;
    const h = el ? el.offsetHeight : 85;
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + w > maxX) maxX = n.x + w;
    if (n.y + h > maxY) maxY = n.y + h;
  });

  if (state.nodes.length === 0) { minX = 0; minY = 0; maxX = 1280; maxY = 720; }

  const pad = 90;
  const width = Math.max(1280, Math.round(maxX - minX + pad * 2));
  const height = Math.max(720, Math.round(maxY - minY + pad * 2));
  const offsetX = pad - minX;
  const offsetY = pad - minY;

  offCanvas.width = width;
  offCanvas.height = height;

  const isDark = getContrastIsDark(state.bgColor);
  const lineColor = isDark ? '#00e5ff' : '#0b0b0e';
  const cardBg = isDark ? '#181820' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#0b0b0e';

  ctx.fillStyle = state.bgColor;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(11,11,14,0.16)';
  for (let x = 24; x < width; x += 28) {
    for (let y = 24; y < height; y += 28) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  if (state.showGroupVisuals) {
    state.groups.forEach(grp => {
      const b = getGroupBounds(grp.id);
      if (!b) return;
      ctx.save();
      ctx.fillStyle = 'rgba(242, 205, 90, 0.1)';
      ctx.strokeStyle = '#f2cd5a';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.roundRect(b.x + offsetX, b.y + offsetY, b.width, b.height, 24);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const labelW = Math.max(82, grp.name.length * 8 + 24);
      ctx.fillStyle = grp.color || '#f2cd5a';
      ctx.strokeStyle = '#0b0b0e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x + 14 + offsetX, b.y - 12 + offsetY, labelW, 24, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0b0b0e';
      ctx.font = '900 11px Inter, sans-serif';
      ctx.fillText(grp.name.toUpperCase(), b.x + 24 + offsetX, b.y + 4 + offsetY);
    });

    state.groupLinks.forEach(link => {
      const b1 = getGroupBounds(link.fromGroup);
      const b2 = getGroupBounds(link.toGroup);
      if (!b1 || !b2) return;
      const x1 = b1.cx + offsetX, y1 = b1.cy + offsetY;
      const x2 = b2.cx + offsetX, y2 = b2.cy + offsetY;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const px = -Math.sin(angle) * 5, py = Math.cos(angle) * 5;

      ctx.strokeStyle = '#f2cd5a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x1 + px, y1 + py); ctx.lineTo(x2 + px, y2 + py); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1 - px, y1 - py); ctx.lineTo(x2 - px, y2 - py); ctx.stroke();
    });
  }

  state.connections.forEach(conn => {
    const fromNode = state.nodes.find(n => n.id === conn.from);
    const toNode = state.nodes.find(n => n.id === conn.to);
    if (!fromNode || !toNode) return;

    const fromEl = document.querySelector(`.task-node[data-id="${conn.from}"]`);
    const toEl = document.querySelector(`.task-node[data-id="${conn.to}"]`);
    const x1 = fromNode.x + (fromEl ? fromEl.offsetWidth / 2 : 100) + offsetX;
    const y1 = fromNode.y + (fromEl ? fromEl.offsetHeight / 2 : 42) + offsetY;
    const x2 = toNode.x + (toEl ? toEl.offsetWidth / 2 : 100) + offsetX;
    const y2 = toNode.y + (toEl ? toEl.offsetHeight / 2 : 42) + offsetY;
    const dx = Math.abs(x2 - x1) * 0.35;

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
    ctx.stroke();
  });

  state.nodes.forEach((node, idx) => {
    const el = document.querySelector(`.task-node[data-id="${node.id}"]`);
    const w = el ? el.offsetWidth : 210;
    const h = el ? el.offsetHeight : 86;
    const nx = node.x + offsetX;
    const ny = node.y + offsetY;

    ctx.fillStyle = '#0b0b0e';
    ctx.beginPath();
    ctx.roundRect(nx + 4, ny + 4, w, h, 13);
    ctx.fill();

    ctx.fillStyle = cardBg;
    ctx.strokeStyle = node.done ? '#16a34a' : node.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(nx, ny, w, h, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = node.done ? '#16a34a' : node.color;
    ctx.beginPath();
    ctx.roundRect(nx + 12, ny + 10, 32, 18, 9);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px Inter, sans-serif';
    ctx.fillText(`#${idx + 1}`, nx + 19, ny + 23);

    ctx.fillStyle = node.done ? '#4ade80' : '#f87171';
    ctx.font = '900 10px Inter, sans-serif';
    ctx.fillText(node.done ? 'DONE' : 'TODO', nx + w - 42, ny + 23);

    ctx.fillStyle = textColor;
    ctx.font = '700 14px Inter, sans-serif';
    ctx.fillText(truncateText(ctx, node.title, w - 24), nx + 12, ny + 54);
  });

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.65)' : 'rgba(11,11,14,0.7)';
  ctx.font = '800 13px Inter, sans-serif';
  ctx.fillText(`CLEAR MY LIST YAAR MAP • ${state.nodes.length} NODES • ${new Date().toLocaleDateString()}`, 28, height - 24);

  const snapshot = buildSerializableMapState();
  saveLocalDraft(snapshot);

  const rawBlob = await new Promise(resolve => offCanvas.toBlob(resolve, 'image/png'));
  const finalBlob = rawBlob ? await embedStateInPngBlob(rawBlob, snapshot) : null;

  const link = document.createElement('a');
  link.download = `clearmylistyaar-map-${Date.now()}.png`;
  link.href = finalBlob ? URL.createObjectURL(finalBlob) : offCanvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  link.remove();
  if (finalBlob) setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 0 && ctx.measureText(trimmed + '...').width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed + '...';
}

function renderStorySnapshot(ctx, canvas) {
  const W = canvas.width;
  const H = canvas.height;
  const total = state.nodes.length;
  const doneNodes = state.nodes.filter(n => n.done);
  const pendingNodes = state.nodes.filter(n => !n.done);
  const doneCount = doneNodes.length;
  const pct = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  const focusMins = Number(state.focusMinutesLogged) || 0;
  const focusHrsStr = focusMins === 0 ? '0 Hours' : `${(focusMins / 60).toFixed(1)} Hrs`;
  const focusSubStr = focusMins === 0 ? 'NO POMODORO USED' : `${focusMins} MINS LOCKED IN`;

  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  for (let x = 24; x < W; x += 26) {
    for (let y = 24; y < H; y += 26) {
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  ctx.fillStyle = '#13131b';
  ctx.strokeStyle = '#f2cd5a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(26, 30, W - 52, H - 60, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f2cd5a';
  ctx.beginPath();
  ctx.roundRect(52, 62, 265, 30, 15);
  ctx.fill();

  ctx.fillStyle = '#0b0b0e';
  ctx.font = '900 12px Inter, sans-serif';
  ctx.fillText('CLEAR MY LIST YAAR • DAILY LOG', 66, 81);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px Inter, sans-serif';
  ctx.fillText('Execution', 52, 134);
  ctx.fillStyle = '#61a6f1';
  ctx.fillText('Snapshot.', 52, 172);

  ctx.fillStyle = '#1b1b26';
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(52, 200, 208, 126, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 38px Inter, sans-serif';
  ctx.fillText(`${doneCount} / ${total}`, 70, 255);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '800 12px Inter, sans-serif';
  ctx.fillText(`TASKS DONE (${pct}%)`, 70, 292);

  ctx.fillStyle = '#1b1b26';
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(280, 200, 208, 126, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#00e5ff';
  ctx.font = '900 32px Inter, sans-serif';
  ctx.fillText(focusHrsStr, 298, 253);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '800 11px Inter, sans-serif';
  ctx.fillText(focusSubStr, 298, 292);

  ctx.fillStyle = '#272734';
  ctx.beginPath();
  ctx.roundRect(52, 348, 436, 16, 8);
  ctx.fill();

  if (pct > 0) {
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.roundRect(52, 348, Math.max(16, (436 * pct) / 100), 16, 8);
    ctx.fill();
  }

  ctx.fillStyle = '#181822';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(52, 388, 436, 468, 18);
  ctx.fill();
  ctx.stroke();

  let cursorY = 424;
  ctx.fillStyle = '#4ade80';
  ctx.font = '900 13px Inter, sans-serif';
  ctx.fillText(`✓ COMPLETED (${doneNodes.length})`, 74, cursorY);
  cursorY += 28;

  if (doneNodes.length === 0) {
    ctx.fillStyle = '#71717a';
    ctx.font = '600 14px Inter, sans-serif';
    ctx.fillText('No task checked off yet.', 74, cursorY);
    cursorY += 28;
  } else {
    doneNodes.slice(0, 5).forEach(node => {
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '700 14px Inter, sans-serif';
      ctx.fillText(truncateText(ctx, `✓  ${node.title}`, 390), 74, cursorY);
      cursorY += 26;
    });
    if (doneNodes.length > 5) {
      ctx.fillStyle = '#4ade80';
      ctx.font = '700 12px Inter, sans-serif';
      ctx.fillText(`+ ${doneNodes.length - 5} more completed`, 74, cursorY);
      cursorY += 24;
    }
  }

  cursorY += 16;
  ctx.fillStyle = '#f87171';
  ctx.font = '900 13px Inter, sans-serif';
  ctx.fillText(`○ REMAINING (${pendingNodes.length})`, 74, cursorY);
  cursorY += 28;

  if (pendingNodes.length === 0) {
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 14px Inter, sans-serif';
    ctx.fillText('All cleared! 100% complete.', 74, cursorY);
  } else {
    pendingNodes.slice(0, 5).forEach(node => {
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '600 14px Inter, sans-serif';
      ctx.fillText(truncateText(ctx, `○  ${node.title}`, 390), 74, cursorY);
      cursorY += 26;
    });
    if (pendingNodes.length > 5) {
      ctx.fillStyle = '#f87171';
      ctx.font = '700 12px Inter, sans-serif';
      ctx.fillText(`+ ${pendingNodes.length - 5} more remaining`, 74, cursorY);
    }
  }

  ctx.fillStyle = '#71717a';
  ctx.font = '700 12px Inter, sans-serif';
  ctx.fillText(`${new Date().toLocaleDateString()} • clearmylistyaar.vercel.app`, 52, 898);
}