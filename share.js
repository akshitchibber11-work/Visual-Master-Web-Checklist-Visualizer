import { state } from './state.js';

export function initShareModal() {
  const modal = document.getElementById('share-modal');
  const canvas = document.getElementById('share-preview-canvas');
  const ctx = canvas.getContext('2d');

  document.getElementById('open-share-btn').onclick = () => {
    renderStorySnapshot(ctx, canvas);
    modal.classList.remove('hidden');
  };

  document.getElementById('share-close-btn').onclick = () => {
    modal.classList.add('hidden');
  };

  document.getElementById('share-download-btn').onclick = () => {
    const link = document.createElement('a');
    link.download = `visual-master-story-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  document.getElementById('share-copy-btn').onclick = () => {
    const total = state.nodes.length;
    const done = state.nodes.filter(n => n.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    const focusMins = Number(state.focusMinutesLogged) || 0;
    const focusText = focusMins === 0 ? '0 hours (No Pomodoro used)' : `${(focusMins / 60).toFixed(1)} hrs (${focusMins} mins)`;
    const text = `Visual Master Progress: ${done}/${total} tasks completed (${pct}%) • Focus Time: ${focusText}`;
    navigator.clipboard?.writeText(text);
    const btn = document.getElementById('share-copy-btn');
    btn.textContent = '✓ Copied!';
    setTimeout(() => { btn.textContent = 'Copy Stats Text'; }, 1600);
  };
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
  ctx.roundRect(52, 62, 238, 30, 15);
  ctx.fill();

  ctx.fillStyle = '#0b0b0e';
  ctx.font = '900 12px Inter, sans-serif';
  ctx.fillText('VISUAL MASTER • DAILY LOG', 68, 81);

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
    ctx.fillText('No tasks checked off yet.', 74, cursorY);
    cursorY += 28;
  } else {
    const showDone = doneNodes.slice(0, 5);
    showDone.forEach(node => {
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
    ctx.fillText('All tasks cleared! 100% complete.', 74, cursorY);
  } else {
    const showPending = pendingNodes.slice(0, 5);
    showPending.forEach(node => {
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
  ctx.fillText(`${new Date().toLocaleDateString()} • Built with Visual Master`, 52, 898);
}