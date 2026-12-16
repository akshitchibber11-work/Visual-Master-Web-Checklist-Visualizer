import { state, getContrastIsDark } from './state.js';

const viewport = document.getElementById('canvas-viewport');
const world = document.getElementById('canvas-world');
const svgLayer = document.getElementById('connections-svg');
const nodeListEl = document.getElementById('node-list');

let isPanning = false;
let startPanX = 0;
let startPanY = 0;
let draggedListId = null;
let draggingGroupId = null;
let groupDragLastMouse = { x: 0, y: 0 };
let onStateChangeCallback = () => {};

const GROUP_COLORS = ['#f2cd5a', '#61a6f1', '#f09bff', '#ee6e78', '#fdb256', '#4ade80', '#00e5ff'];

export function initCanvas(onStateChange) {
  onStateChangeCallback = onStateChange;

  const handBtn = document.getElementById('hand-tool-btn');
  handBtn.onclick = () => {
    state.view.handMode = !state.view.handMode;
    handBtn.classList.toggle('active', state.view.handMode);
    viewport.classList.toggle('panning', state.view.handMode);
  };

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    world.classList.add('no-transition');
    const delta = e.deltaY < 0 ? 1 : -1;
    const newScale = Math.min(Math.max(0.25, state.view.scale + delta * 0.08), 2.5);

    const rect = viewport.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    state.view.panX = mouseX - (mouseX - state.view.panX) * (newScale / state.view.scale);
    state.view.panY = mouseY - (mouseY - state.view.panY) * (newScale / state.view.scale);
    state.view.scale = newScale;
    applyTransform();
  }, { passive: false });

  viewport.addEventListener('mousedown', (e) => {
    if (draggingGroupId) return;
    if (state.view.handMode || e.target === viewport || e.target === world) {
      world.classList.add('no-transition');
      isPanning = true;
      startPanX = e.clientX - state.view.panX;
      startPanY = e.clientY - state.view.panY;
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (draggingGroupId !== null) {
      const dx = (e.clientX - groupDragLastMouse.x) / state.view.scale;
      const dy = (e.clientY - groupDragLastMouse.y) / state.view.scale;
      groupDragLastMouse = { x: e.clientX, y: e.clientY };

      state.nodes.forEach(node => {
        if (node.groupId === draggingGroupId) {
          node.x += dx;
          node.y += dy;
          const el = document.querySelector(`.task-node[data-id="${node.id}"]`);
          if (el) {
            el.style.left = `${node.x}px`;
            el.style.top = `${node.y}px`;
          }
        }
      });
      renderConnections();
      return;
    }

    if (!isPanning) return;
    state.view.panX = e.clientX - startPanX;
    state.view.panY = e.clientY - startPanY;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    isPanning = false;
    if (draggingGroupId !== null) {
      draggingGroupId = null;
      document.querySelectorAll('.task-node.dragging').forEach(el => el.classList.remove('dragging'));
    }
  });
}

export function applyTransform(smooth = false) {
  if (smooth) world.classList.remove('no-transition');
  const { panX, panY, scale } = state.view;
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  viewport.style.backgroundPosition = `${panX}px ${panY}px`;
  viewport.style.backgroundSize = `${24 * scale}px ${24 * scale}px, ${96 * scale}px ${96 * scale}px, ${96 * scale}px ${96 * scale}px`;
}

// --- VOICE SPATIAL MOVEMENT (TASKS & GROUPS) ---
export function moveNodesByDelta(nodeIndices, dx, dy) {
  if (!nodeIndices || nodeIndices.length === 0) return false;
  nodeIndices.forEach(idx => {
    const node = state.nodes[idx];
    if (node) {
      node.x = Math.round(node.x + dx);
      node.y = Math.round(node.y + dy);
    }
  });
  renderCanvas();
  setTimeout(renderConnections, 420);
  return true;
}

export function moveGroupByDelta(groupId, dx, dy) {
  const grpNodes = state.nodes.filter(n => n.groupId === groupId);
  if (grpNodes.length === 0) return false;
  grpNodes.forEach(node => {
    node.x = Math.round(node.x + dx);
    node.y = Math.round(node.y + dy);
  });
  renderCanvas();
  setTimeout(renderConnections, 420);
  return true;
}

// --- EXPAND & CONTRACT SPATIAL ENGINE ---
export function expandWorkspace() {
  if (state.nodes.length === 0) return;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  state.nodes.forEach(n => {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x > maxX) maxX = n.x;
    if (n.y > maxY) maxY = n.y;
  });

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  state.nodes.forEach(node => {
    const vx = node.x - cx;
    const vy = node.y - cy;
    const dist = Math.hypot(vx, vy) || 1;
    const pushX = (vx / dist) * 140;
    const pushY = (vy / dist) * 110;
    node.x = Math.round(cx + vx * 1.45 + pushX);
    node.y = Math.round(cy + vy * 1.45 + pushY);
  });

  const newScale = Math.max(0.45, Math.min(0.82, state.view.scale * 0.78));
  state.view.scale = newScale;
  state.view.panX = window.innerWidth / 2 - (cx + 95) * newScale;
  state.view.panY = window.innerHeight / 2 - (cy + 40) * newScale;

  applyTransform(true);
  renderCanvas();
  setTimeout(renderConnections, 420);
}

export function contractWorkspace() {
  if (state.nodes.length === 0) return;

  const startX = 320;
  let cursorX = startX;
  let cursorY = 140;
  let rowMaxH = 0;
  const maxRowWidth = Math.max(760, window.innerWidth - 560);

  state.groups.forEach(grp => {
    const grpNodes = state.nodes.filter(n => n.groupId === grp.id);
    if (grpNodes.length === 0) return;

    const cols = Math.min(3, Math.ceil(Math.sqrt(grpNodes.length)));
    const cellW = 215;
    const cellH = 105;
    const boxW = cols * cellW + 55;
    const rows = Math.ceil(grpNodes.length / cols);
    const boxH = rows * cellH + 55;

    if (cursorX + boxW > startX + maxRowWidth && cursorX > startX) {
      cursorX = startX;
      cursorY += rowMaxH + 28;
      rowMaxH = 0;
    }

    grpNodes.forEach((node, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      node.x = cursorX + c * cellW;
      node.y = cursorY + r * cellH;
    });

    cursorX += boxW + 24;
    if (boxH > rowMaxH) rowMaxH = boxH;
  });

  const looseNodes = state.nodes.filter(n => !n.groupId);
  if (looseNodes.length > 0) {
    if (cursorX > startX + maxRowWidth * 0.65) {
      cursorX = startX;
      cursorY += rowMaxH + 28;
    }
    const cols = Math.min(4, Math.ceil(Math.sqrt(looseNodes.length)));
    looseNodes.forEach((node, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      node.x = cursorX + c * 215;
      node.y = cursorY + r * 105;
    });
  }

  state.view.scale = 0.95;
  state.view.panX = 0;
  state.view.panY = 0;
  applyTransform(true);
  renderCanvas();
  setTimeout(renderConnections, 420);
}

export function kickEverythingOutOfGroups() {
  state.groups = [];
  state.groupLinks = [];
  state.nextGroupId = 1;
  state.selectedGroupId = null;
  state.nodes.forEach(n => {
    n.groupId = null;
  });
  window._refreshGroupDropdown?.();
  renderCanvas();
  onStateChangeCallback(false);
}

// --- GROUP MANAGEMENT API ---
export function createNewGroup(requestedNum = null) {
  let id = requestedNum || state.nextGroupId;
  if (state.groups.some(g => g.id === id)) {
    id = state.nextGroupId;
  }
  if (id >= state.nextGroupId) state.nextGroupId = id + 1;

  const color = GROUP_COLORS[(id - 1) % GROUP_COLORS.length];
  const grp = { id, name: `Group ${id}`, color };
  state.groups.push(grp);
  state.groups.sort((a, b) => a.id - b.id);
  state.selectedGroupId = id;

  document.getElementById('group-manager-box')?.classList.remove('hidden');
  window._refreshGroupDropdown?.();
  renderCanvas();
  return grp;
}

export function renameGroup(groupId, newName = null) {
  const grp = state.groups.find(g => g.id === groupId);
  if (!grp) return false;

  state.selectedGroupId = grp.id;
  document.getElementById('group-manager-box')?.classList.remove('hidden');

  if (newName && newName.trim().length > 0) {
    grp.name = newName.trim();
    window._refreshGroupDropdown?.();
    renderCanvas();
    return true;
  }

  renderSidebarList();
  const labelEl = document.querySelector(`.seq-group-name[data-grp-id="${grp.id}"]`);
  if (labelEl) {
    labelEl.contentEditable = 'true';
    labelEl.focus();
    const range = document.createRange();
    range.selectNodeContents(labelEl);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return true;
}

export function renameTaskNode(nodeIndex, newTitle = null) {
  const node = state.nodes[nodeIndex];
  if (!node) return false;

  if (newTitle && newTitle.trim().length > 0) {
    node.title = newTitle.trim();
    renderCanvas();
    onStateChangeCallback(false);
    return true;
  }

  focusOnNode(node.id);
  setTimeout(() => {
    const titleEl = document.querySelector(`.task-node[data-id="${node.id}"] .node-title`);
    if (titleEl) {
      titleEl.focus();
      const range = document.createRange();
      range.selectNodeContents(titleEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }, 120);
  return true;
}

export function assignTasksToGroup(taskIndices, targetGroupId = null) {
  let grp = state.groups.find(g => g.id === targetGroupId);
  if (!grp && targetGroupId) {
    grp = createNewGroup(targetGroupId);
  } else if (!grp) {
    grp = state.groups.length > 0 ? state.groups[state.groups.length - 1] : createNewGroup(1);
  }
  state.selectedGroupId = grp.id;

  const movedNodes = [];
  taskIndices.forEach(idx => {
    const node = state.nodes[idx];
    if (node) {
      node.groupId = grp.id;
      movedNodes.push(node);
    }
  });

  if (movedNodes.length > 0) {
    const existingOthers = state.nodes.filter(n => n.groupId === grp.id && !movedNodes.includes(n));
    let anchorX = existingOthers.length > 0 ? existingOthers[existingOthers.length - 1].x + 240 : 310;
    const anchorY = existingOthers.length > 0 ? existingOthers[0].y : 140 + (grp.id - 1) * 185;

    let prev = existingOthers.length > 0 ? existingOthers[existingOthers.length - 1] : null;
    movedNodes.forEach((nd, i) => {
      state.connections = state.connections.filter(c => {
        if (c.from !== nd.id && c.to !== nd.id) return true;
        const otherId = c.from === nd.id ? c.to : c.from;
        const otherNode = state.nodes.find(x => x.id === otherId);
        return otherNode && otherNode.groupId === grp.id;
      });

      nd.x = anchorX + i * 240;
      nd.y = anchorY;
      if (prev && prev.id !== nd.id) {
        connectNodeIds(prev.id, nd.id);
      }
      prev = nd;
    });
  }

  window._refreshGroupDropdown?.();
  renderCanvas();
  setTimeout(renderConnections, 60);
}

export function distributeTasksAcrossAllGroups() {
  if (state.groups.length === 0) createNewGroup(1);
  const unassignedIndices = state.nodes
    .map((n, idx) => (!n.groupId ? idx : -1))
    .filter(idx => idx !== -1);

  const poolIndices = unassignedIndices.length > 0
    ? unassignedIndices
    : state.nodes.map((_, idx) => idx);

  if (poolIndices.length === 0) return false;

  const buckets = new Map();
  state.groups.forEach(g => buckets.set(g.id, []));

  poolIndices.forEach((nodeIdx, i) => {
    const targetGrp = state.groups[i % state.groups.length];
    buckets.get(targetGrp.id).push(nodeIdx);
  });

  buckets.forEach((indices, grpId) => {
    if (indices.length > 0) assignTasksToGroup(indices, grpId);
  });

  return true;
}

export function deleteGroupById(groupId, deleteTasksToo = false) {
  const grpIdx = state.groups.findIndex(g => g.id === groupId);
  if (grpIdx === -1) return false;

  state.groups.splice(grpIdx, 1);
  state.groupLinks = state.groupLinks.filter(l => l.fromGroup !== groupId && l.toGroup !== groupId);

  if (deleteTasksToo) {
    const idsToRemove = new Set(state.nodes.filter(n => n.groupId === groupId).map(n => n.id));
    state.nodes = state.nodes.filter(n => !idsToRemove.has(n.id));
    state.connections = state.connections.filter(c => !idsToRemove.has(c.from) && !idsToRemove.has(c.to));
  } else {
    state.nodes.forEach(n => {
      if (n.groupId === groupId) n.groupId = null;
    });
  }

  if (state.selectedGroupId === groupId) {
    state.selectedGroupId = state.groups.length > 0 ? state.groups[0].id : null;
  }

  window._refreshGroupDropdown?.();
  renderCanvas();
  onStateChangeCallback(false);
  return true;
}

export function linkGroupsDoubleLine(groupAId, groupBId) {
  if (!groupAId || !groupBId || groupAId === groupBId) return false;
  if (!state.groups.some(g => g.id === groupAId)) createNewGroup(groupAId);
  if (!state.groups.some(g => g.id === groupBId)) createNewGroup(groupBId);

  const exists = state.groupLinks.some(
    l => (l.fromGroup === groupAId && l.toGroup === groupBId) || (l.fromGroup === groupBId && l.toGroup === groupAId)
  );
  if (!exists) {
    state.groupLinks.push({ fromGroup: groupAId, toGroup: groupBId });
    renderConnections();
    return true;
  }
  return false;
}

export function getGroupBounds(groupId) {
  const grpNodes = state.nodes.filter(n => n.groupId === groupId);
  if (grpNodes.length === 0) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  grpNodes.forEach(n => {
    const el = document.querySelector(`.task-node[data-id="${n.id}"]`);
    const w = el ? el.offsetWidth : 210;
    const h = el ? el.offsetHeight : 85;
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + w > maxX) maxX = n.x + w;
    if (n.y + h > maxY) maxY = n.y + h;
  });

  const pad = 26;
  return {
    x: minX - pad,
    y: minY - pad - 10,
    width: (maxX - minX) + pad * 2,
    height: (maxY - minY) + pad * 2 + 10,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2
  };
}

export function focusOnGroup(groupId) {
  const grp = state.groups.find(g => g.id === groupId);
  if (!grp) return false;

  state.selectedGroupId = groupId;
  window._refreshGroupDropdown?.();

  const bounds = getGroupBounds(groupId);
  if (!bounds) {
    renderCanvas();
    return true;
  }

  if (!state.savedViewBeforeZoom) {
    state.savedViewBeforeZoom = {
      scale: state.view.scale,
      panX: state.view.panX,
      panY: state.view.panY
    };
  }

  const fitScaleX = (window.innerWidth * 0.58) / Math.max(bounds.width, 260);
  const fitScaleY = (window.innerHeight * 0.58) / Math.max(bounds.height, 180);
  const targetScale = Math.min(Math.max(0.55, Math.min(fitScaleX, fitScaleY)), 1.35);

  state.view.scale = targetScale;
  state.view.panX = window.innerWidth / 2 - bounds.cx * targetScale;
  state.view.panY = window.innerHeight / 2 - bounds.cy * targetScale;

  applyTransform(true);
  renderCanvas();
  setTimeout(renderConnections, 420);
  return true;
}

export function focusOnNode(nodeId) {
  const node = state.nodes.find(n => n.id === nodeId);
  if (!node) return;

  if (!state.savedViewBeforeZoom) {
    state.savedViewBeforeZoom = {
      scale: state.view.scale,
      panX: state.view.panX,
      panY: state.view.panY
    };
  }

  state.focusedNodeId = nodeId;
  const targetScale = 1.3;
  state.view.scale = targetScale;
  state.view.panX = window.innerWidth / 2 - (node.x + 95) * targetScale;
  state.view.panY = window.innerHeight / 2 - (node.y + 40) * targetScale;

  applyTransform(true);
  renderCanvas();

  setTimeout(() => {
    if (state.focusedNodeId === nodeId) {
      state.focusedNodeId = null;
      renderCanvas();
    }
  }, 2000);
}

export function zoomOutRestore() {
  state.focusedNodeId = null;
  if (state.savedViewBeforeZoom) {
    state.view.scale = state.savedViewBeforeZoom.scale;
    state.view.panX = state.savedViewBeforeZoom.panX;
    state.view.panY = state.savedViewBeforeZoom.panY;
    state.savedViewBeforeZoom = null;
  } else {
    state.view.scale = Math.max(0.55, state.view.scale - 0.3);
    state.view.panX = 0;
    state.view.panY = 0;
  }
  applyTransform(true);
  renderCanvas();
}

export function connectNodeIds(idA, idB) {
  if (!idA || !idB || idA === idB) return false;
  const exists = state.connections.some(
    c => (c.from === idA && c.to === idB) || (c.from === idB && c.to === idA)
  );
  if (!exists) {
    state.connections.push({ from: idA, to: idB });
    return true;
  }
  return false;
}

export function disconnectNodeIds(idA, idB) {
  const before = state.connections.length;
  state.connections = state.connections.filter(
    c => !((c.from === idA && c.to === idB) || (c.from === idB && c.to === idA))
  );
  return state.connections.length !== before;
}

export function disconnectAllConnections() {
  state.connections = [];
  state.groupLinks = [];
  renderConnections();
}

export function deleteNodeAndBridge(nodeId) {
  const idx = state.nodes.findIndex(n => n.id === nodeId);
  if (idx === -1) return false;

  const targetNode = state.nodes[idx];
  const sameGroupAfter = state.nodes.slice(idx + 1).find(n => (n.groupId || null) === (targetNode.groupId || null));
  const nextNode = sameGroupAfter || state.nodes[idx + 1] || null;

  const incomingSources = state.connections
    .filter(c => c.to === nodeId)
    .map(c => c.from);

  state.nodes.splice(idx, 1);
  state.connections = state.connections.filter(c => c.from !== nodeId && c.to !== nodeId);

  if (nextNode) {
    incomingSources.forEach(srcId => {
      if (srcId !== nextNode.id) {
        connectNodeIds(srcId, nextNode.id);
      }
    });
  }

  renderCanvas();
  onStateChangeCallback(false);
  return true;
}

export function reorderNodesLayout(topology = state.activeTopology) {
  state.activeTopology = topology;
  const n = state.nodes.length;
  if (n === 0) return;

  const centerX = Math.max(640, window.innerWidth / 2);
  const centerY = Math.max(380, window.innerHeight / 2);

  if (topology === 'circle') {
    const radius = Math.max(175, n * 34);
    state.nodes.forEach((node, idx) => {
      const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
      node.x = Math.round(centerX + radius * Math.cos(angle) - 95);
      node.y = Math.round(centerY + radius * Math.sin(angle) - 40);
    });
  } else if (topology === 'rectangle') {
    const width = Math.max(480, n * 65);
    const height = Math.max(300, n * 42);
    const perimeter = 2 * (width + height);
    state.nodes.forEach((node, idx) => {
      const dist = (idx / n) * perimeter;
      let px = 0, py = 0;
      if (dist < width) { px = dist; py = 0; }
      else if (dist < width + height) { px = width; py = dist - width; }
      else if (dist < 2 * width + height) { px = width - (dist - (width + height)); py = height; }
      else { px = 0; py = height - (dist - (2 * width + height)); }
      node.x = Math.round(centerX - width / 2 + px - 95);
      node.y = Math.round(centerY - height / 2 + py - 40);
    });
  } else if (topology === 'triangle') {
    let idx = 0;
    let row = 0;
    const gapX = 230;
    const gapY = 125;
    while (idx < n) {
      const itemsInRow = row + 1;
      const rowWidth = (itemsInRow - 1) * gapX;
      for (let c = 0; c < itemsInRow && idx < n; c++) {
        state.nodes[idx].x = Math.round(centerX - rowWidth / 2 + c * gapX - 95);
        state.nodes[idx].y = Math.round(130 + row * gapY);
        idx++;
      }
      row++;
    }
  } else {
    let currentY = 135;
    const startX = 300;
    const gapX = 245;
    const rowGapY = 140;

    const looseNodes = state.nodes.filter(nd => !nd.groupId);
    if (looseNodes.length > 0) {
      const maxPerRow = 4;
      looseNodes.forEach((node, i) => {
        const r = Math.floor(i / maxPerRow);
        const c = i % maxPerRow;
        node.x = startX + c * gapX;
        node.y = currentY + r * rowGapY;
      });
      currentY += Math.ceil(looseNodes.length / maxPerRow) * rowGapY + 55;
    }

    state.groups.forEach(grp => {
      const grpNodes = state.nodes.filter(nd => nd.groupId === grp.id);
      if (grpNodes.length === 0) return;
      const maxPerRow = 4;
      grpNodes.forEach((node, i) => {
        const r = Math.floor(i / maxPerRow);
        const c = i % maxPerRow;
        node.x = startX + c * gapX;
        node.y = currentY + r * rowGapY;
      });
      currentY += Math.ceil(grpNodes.length / maxPerRow) * rowGapY + 65;
    });
  }

  state.view.scale = 1;
  state.view.panX = 0;
  state.view.panY = 0;
  state.savedViewBeforeZoom = null;
  applyTransform(true);
  renderCanvas();
  setTimeout(renderConnections, 420);
}

function normalizeUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function renderCanvas() {
  document.querySelectorAll('.task-node').forEach(el => el.remove());

  state.nodes.forEach((node, index) => {
    const displayNum = index + 1;
    const grp = node.groupId ? state.groups.find(g => g.id === node.groupId) : null;
    const grpBadgeHtml = grp && state.showGroupVisuals
      ? `<span class="node-grp-tag" style="background:${grp.color}; color:#0b0b0e;">G${grp.id}</span>`
      : '';

    const el = document.createElement('div');
    el.className = 'task-node';
    if (node.done) el.classList.add('completed');
    if (state.focusedNodeId === node.id) el.classList.add('focused-node');
    if (state.activeBlinkNodeId === node.id) {
      el.classList.add(node.done ? 'blink-done' : 'blink-pending');
    }

    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.style.borderColor = node.done ? '#16a34a' : node.color;
    el.dataset.id = node.id;

    const cleanUrl = normalizeUrl(node.url);
    const linkDropBtnHtml = node.isLink
      ? `<button class="node-link-drop-btn" title="Paste or Edit URL">${node.linkOpen ? '▴' : '▾'}</button>`
      : '';

    const activeLinkHtml = node.isLink && !node.linkOpen && cleanUrl
      ? `<a class="node-active-link" href="${cleanUrl}" target="_blank" rel="noopener noreferrer">&#128279; Open ${node.title || 'Link'} &nearr;</a>`
      : '';

    const linkDrawerHtml = node.isLink && node.linkOpen
      ? `<div class="node-link-drawer">
           <input type="text" class="node-link-input" value="${node.url || ''}" placeholder="Paste YouTube or web link..." />
           <div class="node-link-hint">Close ▾ or press Enter to activate link</div>
         </div>`
      : '';

    el.innerHTML = `
      <div class="node-header">
        <div style="display:flex; align-items:center; gap:4px;">
          <span class="node-num" style="background:${node.done ? '#16a34a' : node.color}">#${displayNum}</span>
          ${grpBadgeHtml}
        </div>
        <div class="node-actions">
          ${linkDropBtnHtml}
          <input type="color" class="node-color-picker" value="${node.color}" title="Node Color">
          <input type="checkbox" class="node-check" ${node.done ? 'checked' : ''} title="Complete Task">
          <button class="node-del" title="Remove Node">&times;</button>
        </div>
      </div>
      <div class="node-title" contenteditable="true" spellcheck="false">${node.title}</div>
      ${activeLinkHtml}
      ${linkDrawerHtml}
    `;

    let draggingNode = false;
    let offsetX = 0;
    let offsetY = 0;

    el.addEventListener('mousedown', (e) => {
      if (
        state.view.handMode ||
        e.target.classList.contains('node-title') ||
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'BUTTON' ||
        e.target.tagName === 'A'
      ) return;
      e.stopPropagation();
      world.classList.add('no-transition');
      el.classList.add('dragging');
      draggingNode = true;
      offsetX = (e.clientX - state.view.panX) / state.view.scale - node.x;
      offsetY = (e.clientY - state.view.panY) / state.view.scale - node.y;
    });

    window.addEventListener('mousemove', (e) => {
      if (!draggingNode) return;
      node.x = (e.clientX - state.view.panX) / state.view.scale - offsetX;
      node.y = (e.clientY - state.view.panY) / state.view.scale - offsetY;
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
      renderConnections();
    });

    window.addEventListener('mouseup', () => {
      if (draggingNode) {
        draggingNode = false;
        el.classList.remove('dragging');
      }
    });

    const titleEl = el.querySelector('.node-title');
    titleEl.addEventListener('input', () => {
      node.title = titleEl.textContent;
      renderSidebarList();
      onStateChangeCallback(false);
    });
    titleEl.addEventListener('blur', () => {
      if (node.isLink && !node.linkOpen && node.url) renderCanvas();
    });

    if (node.isLink) {
      const dropBtn = el.querySelector('.node-link-drop-btn');
      dropBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        node.linkOpen = !node.linkOpen;
        renderCanvas();
      });

      const urlInput = el.querySelector('.node-link-input');
      if (urlInput) {
        urlInput.addEventListener('input', (e) => {
          node.url = e.target.value;
        });
        urlInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            node.linkOpen = false;
            renderCanvas();
          }
        });
      }
    }

    el.querySelector('.node-color-picker').addEventListener('input', (e) => {
      node.color = e.target.value;
      if (!node.done) {
        el.style.borderColor = node.color;
        el.querySelector('.node-num').style.background = node.color;
      }
      renderSidebarList();
      renderConnections();
    });

    el.querySelector('.node-check').addEventListener('change', (e) => {
      node.done = e.target.checked;
      renderCanvas();
      onStateChangeCallback(node.done);
    });

    el.querySelector('.node-del').addEventListener('click', () => {
      state.nodes = state.nodes.filter(n => n.id !== node.id);
      state.connections = state.connections.filter(c => c.from !== node.id && c.to !== node.id);
      renderCanvas();
      onStateChangeCallback(false);
    });

    world.appendChild(el);
  });

  renderSidebarList();
  renderConnections();
}

function appendSidebarNodeRow(container, node, globalIndex, indented = false) {
  const item = document.createElement('div');
  item.className = `node-list-item ${indented ? 'indented' : ''}`;
  item.draggable = true;
  const badgeColor = node.done ? '#16a34a' : node.color;
  const prefixIcon = node.isLink ? '🔗 ' : '';

  item.innerHTML = `
    <div class="node-list-left">
      <span class="node-badge" style="background:${badgeColor}">${globalIndex + 1}</span>
      <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${prefixIcon}${node.title}</span>
    </div>
    <button class="sidebar-trash-btn" title="Delete & auto-connect to next node">&#128465;</button>
  `;

  item.querySelector('.sidebar-trash-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    deleteNodeAndBridge(node.id);
  });

  item.addEventListener('dragstart', () => {
    draggedListId = node.id;
  });

  item.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (draggedListId !== node.id) item.classList.add('drag-over');
  });

  item.addEventListener('dragleave', () => {
    item.classList.remove('drag-over');
  });

  item.addEventListener('drop', (e) => {
    e.preventDefault();
    item.classList.remove('drag-over');
    if (draggedListId && draggedListId !== node.id) {
      if (connectNodeIds(draggedListId, node.id)) {
        renderConnections();
      }
    }
    draggedListId = null;
  });

  container.appendChild(item);
}

export function renderSidebarList() {
  nodeListEl.innerHTML = '';

  const looseNodes = state.nodes
    .map((node, globalIndex) => ({ node, globalIndex }))
    .filter(({ node }) => !node.groupId);

  looseNodes.forEach(({ node, globalIndex }) => {
    appendSidebarNodeRow(nodeListEl, node, globalIndex, false);
  });

  state.groups.forEach(grp => {
    const grpNodes = state.nodes
      .map((node, globalIndex) => ({ node, globalIndex }))
      .filter(({ node }) => node.groupId === grp.id);

    const header = document.createElement('div');
    header.className = 'seq-group-header';
    if (state.selectedGroupId === grp.id) header.classList.add('active-group');
    header.innerHTML = `
      <div style="display:flex; align-items:center; gap:6px; overflow:hidden;">
        <span class="seq-grp-dot" style="background:${grp.color}; flex-shrink:0;"></span>
        <span class="seq-group-name" data-grp-id="${grp.id}" style="outline:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${grp.name}</span>
        <span class="seq-grp-count">(${grpNodes.length})</span>
      </div>
      <button class="seq-grp-add-btn" title="Add a node inside ${grp.name}">+</button>
    `;

    const nameSpan = header.querySelector('.seq-group-name');
    nameSpan.addEventListener('input', () => {
      grp.name = nameSpan.textContent.trim() || `Group ${grp.id}`;
      window._refreshGroupDropdown?.();
      renderConnections();
    });
    nameSpan.addEventListener('blur', () => {
      nameSpan.contentEditable = 'false';
      renderSidebarList();
    });
    nameSpan.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        nameSpan.blur();
      }
    });

    header.onclick = (e) => {
      if (e.target === nameSpan && nameSpan.isContentEditable) return;
      state.selectedGroupId = grp.id;
      window._refreshGroupDropdown?.();
      renderSidebarList();
    };

    header.ondblclick = (e) => {
      e.stopPropagation();
      renameGroup(grp.id, null);
    };

    header.querySelector('.seq-grp-add-btn').onclick = (e) => {
      e.stopPropagation();
      window._addTaskToGroup?.(grp.id);
    };

    nodeListEl.appendChild(header);

    if (grpNodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'seq-group-empty';
      empty.textContent = 'Empty — say "Add task 1, 2 to group"';
      nodeListEl.appendChild(empty);
    }

    grpNodes.forEach(({ node, globalIndex }) => {
      appendSidebarNodeRow(nodeListEl, node, globalIndex, true);
    });
  });
}

export function renderConnections() {
  svgLayer.innerHTML = '';
  const defaultLineColor = getContrastIsDark(state.bgColor) ? '#00e5ff' : '#0b0b0e';

  document.querySelectorAll('.group-drag-handle').forEach(el => el.remove());

  if (state.showGroupVisuals) {
    state.groups.forEach(grp => {
      const b = getGroupBounds(grp.id);
      if (!b) return;

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', b.x + 5000);
      rect.setAttribute('y', b.y + 5000);
      rect.setAttribute('width', b.width);
      rect.setAttribute('height', b.height);
      rect.setAttribute('rx', '26');
      rect.setAttribute('ry', '26');
      rect.setAttribute('fill', 'rgba(242, 205, 90, 0.08)');
      rect.setAttribute('stroke', '#f2cd5a');
      rect.setAttribute('stroke-width', '3');
      rect.setAttribute('stroke-dasharray', '10 7');
      svgLayer.appendChild(rect);

      const handleEl = document.createElement('div');
      handleEl.className = 'group-drag-handle';
      handleEl.style.left = `${b.x + 14}px`;
      handleEl.style.top = `${b.y - 13}px`;
      handleEl.style.backgroundColor = grp.color || '#f2cd5a';
      handleEl.title = `Drag ${grp.name} to relocate all tasks inside it`;
      handleEl.innerHTML = `<span>&#9776; ${grp.name.toUpperCase()}</span>`;

      handleEl.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        world.classList.add('no-transition');
        draggingGroupId = grp.id;
        groupDragLastMouse = { x: e.clientX, y: e.clientY };
        state.nodes.forEach(n => {
          if (n.groupId === grp.id) {
            document.querySelector(`.task-node[data-id="${n.id}"]`)?.classList.add('dragging');
          }
        });
      });

      world.appendChild(handleEl);
    });

    state.groupLinks.forEach(link => {
      const b1 = getGroupBounds(link.fromGroup);
      const b2 = getGroupBounds(link.toGroup);
      if (!b1 || !b2) return;

      const x1 = b1.cx + 5000;
      const y1 = b1.cy + 5000;
      const x2 = b2.cx + 5000;
      const y2 = b2.cy + 5000;

      const angle = Math.atan2(y2 - y1, x2 - x1);
      const perpX = -Math.sin(angle) * 5;
      const perpY = Math.cos(angle) * 5;

      const lineA = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      lineA.setAttribute('x1', x1 + perpX);
      lineA.setAttribute('y1', y1 + perpY);
      lineA.setAttribute('x2', x2 + perpX);
      lineA.setAttribute('y2', y2 + perpY);
      lineA.setAttribute('stroke', '#f2cd5a');
      lineA.setAttribute('stroke-width', '2.8');
      svgLayer.appendChild(lineA);

      const lineB = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      lineB.setAttribute('x1', x1 - perpX);
      lineB.setAttribute('y1', y1 - perpY);
      lineB.setAttribute('x2', x2 - perpX);
      lineB.setAttribute('y2', y2 - perpY);
      lineB.setAttribute('stroke', '#f2cd5a');
      lineB.setAttribute('stroke-width', '2.8');
      svgLayer.appendChild(lineB);
    });
  }

  state.connections.forEach(conn => {
    const fromEl = document.querySelector(`.task-node[data-id="${conn.from}"]`);
    const toEl = document.querySelector(`.task-node[data-id="${conn.to}"]`);
    if (!fromEl || !toEl) return;

    const fromNode = state.nodes.find(n => n.id === conn.from);
    const toNode = state.nodes.find(n => n.id === conn.to);

    const x1 = fromNode.x + fromEl.offsetWidth / 2 + 5000;
    const y1 = fromNode.y + fromEl.offsetHeight / 2 + 5000;
    const x2 = toNode.x + toEl.offsetWidth / 2 + 5000;
    const y2 = toNode.y + toEl.offsetHeight / 2 + 5000;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const dx = Math.abs(x2 - x1) * 0.35;
    path.setAttribute('d', `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    path.setAttribute('fill', 'none');

    const isActiveEdge = state.activeBlinkNodeId === conn.from || state.activeBlinkNodeId === conn.to;
    if (isActiveEdge) {
      const targetNode = state.nodes.find(n => n.id === state.activeBlinkNodeId);
      path.setAttribute('stroke', targetNode && targetNode.done ? '#16a34a' : '#ef4444');
      path.setAttribute('stroke-width', '3.5');
      path.setAttribute('stroke-opacity', '0.95');
    } else {
      path.setAttribute('stroke', defaultLineColor);
      path.setAttribute('stroke-width', '2.3');
      path.setAttribute('stroke-opacity', '0.65');
    }

    svgLayer.appendChild(path);
  });
}