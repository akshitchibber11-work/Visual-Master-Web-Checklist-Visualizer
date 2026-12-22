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
let animTimer = null;
let animActive = false;

const GROUP_COLORS = ['#f2cd5a', '#61a6f1', '#f09bff', '#ee6e78', '#fdb256', '#4ade80', '#00e5ff'];

function cloneBoardSnapshot() {
  return {
    groups: JSON.parse(JSON.stringify(state.groups)),
    groupLinks: JSON.parse(JSON.stringify(state.groupLinks)),
    nodes: JSON.parse(JSON.stringify(state.nodes)),
    connections: JSON.parse(JSON.stringify(state.connections)),
    nextId: state.nextId,
    nextGroupId: state.nextGroupId,
    selectedGroupId: state.selectedGroupId,
    activeTopology: state.activeTopology
  };
}

function applyBoardSnapshot(snap) {
  state.groups = JSON.parse(JSON.stringify(snap.groups));
  state.groupLinks = JSON.parse(JSON.stringify(snap.groupLinks));
  state.nodes = JSON.parse(JSON.stringify(snap.nodes));
  state.connections = JSON.parse(JSON.stringify(snap.connections));
  state.nextId = snap.nextId;
  state.nextGroupId = snap.nextGroupId;
  state.selectedGroupId = snap.selectedGroupId;
  state.activeTopology = snap.activeTopology || 'grid';
  window._refreshGroupDropdown?.();
  renderCanvas();
  onStateChangeCallback(false);
}

export function pushHistorySnapshot() {
  state.undoStack.push(cloneBoardSnapshot());
  if (state.undoStack.length > 60) state.undoStack.shift();
  state.redoStack = [];
}

export function undoCanvasAction() {
  if (!state.undoStack || state.undoStack.length === 0) return false;
  state.redoStack.push(cloneBoardSnapshot());
  const prev = state.undoStack.pop();
  applyBoardSnapshot(prev);
  return true;
}

export function redoCanvasAction() {
  if (!state.redoStack || state.redoStack.length === 0) return false;
  state.undoStack.push(cloneBoardSnapshot());
  const next = state.redoStack.pop();
  applyBoardSnapshot(next);
  return true;
}

function ensureOriginDot() {
  if (!world) return;
  let dot = document.getElementById('canvas-origin-dot');
  if (!dot) {
    dot = document.createElement('div');
    dot.id = 'canvas-origin-dot';
    dot.className = 'canvas-origin-dot';
    dot.title = 'Canvas Origin (0, 0)';
    world.appendChild(dot);
  }
}

export function initCanvas(onStateChange) {
  onStateChangeCallback = onStateChange;
  ensureOriginDot();

  state.view.panX = Math.round(window.innerWidth / 2);
  state.view.panY = Math.round(window.innerHeight / 2);
  applyTransform(false);

  const handBtn = document.getElementById('hand-tool-btn');
  if (handBtn) {
    handBtn.onclick = () => {
      state.view.handMode = !state.view.handMode;
      handBtn.classList.toggle('active', state.view.handMode);
      viewport.classList.toggle('panning', state.view.handMode);
    };
  }

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    world.classList.add('no-transition');
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.88;
    const newScale = Math.min(Math.max(0.02, state.view.scale * zoomFactor), 3.0);

    const rect = viewport.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    state.view.panX = mouseX - (mouseX - state.view.panX) * (newScale / state.view.scale);
    state.view.panY = mouseY - (mouseY - state.view.panY) * (newScale / state.view.scale);
    state.view.scale = newScale;
    applyTransform();
  }, { passive: false });

  viewport.addEventListener('mousedown', (e) => {
    if (draggingGroupId !== null) return;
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
  if (!world || !viewport) return;
  if (smooth) world.classList.remove('no-transition');
  const { panX, panY, scale } = state.view;
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  viewport.style.backgroundPosition = `${panX}px ${panY}px`;
  const gridStep = Math.max(8, 24 * scale);
  viewport.style.backgroundSize = `${gridStep}px ${gridStep}px, ${gridStep * 4}px ${gridStep * 4}px, ${gridStep * 4}px ${gridStep * 4}px`;
  window._syncZoomBar?.(scale);
}

export function setZoomPercent(percent) {
  const clampedPct = Math.min(Math.max(5, Number(percent) || 100), 300);
  const newScale = clampedPct / 100;
  const cxScreen = window.innerWidth / 2;
  const cyScreen = window.innerHeight / 2;
  const worldX = (cxScreen - state.view.panX) / state.view.scale;
  const worldY = (cyScreen - state.view.panY) / state.view.scale;

  state.view.scale = newScale;
  state.view.panX = Math.round(cxScreen - worldX * newScale);
  state.view.panY = Math.round(cyScreen - worldY * newScale);
  applyTransform(true);
}

export function fitAllNodesInViewport() {
  if (state.nodes.length === 0) {
    state.view.scale = 1;
    state.view.panX = Math.round(window.innerWidth / 2);
    state.view.panY = Math.round(window.innerHeight / 2);
    applyTransform(true);
    return;
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  state.nodes.forEach(n => {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + 210 > maxX) maxX = n.x + 210;
    if (n.y + 90 > maxY) maxY = n.y + 90;
  });

  const totalW = Math.max(400, maxX - minX + 180);
  const totalH = Math.max(300, maxY - minY + 180);
  const availW = Math.max(400, window.innerWidth - 120);
  const availH = Math.max(300, window.innerHeight - 140);

  const fitScale = Math.min(1, Math.max(0.03, Math.min(availW / totalW, availH / totalH)));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  state.view.scale = fitScale;
  state.view.panX = Math.round(window.innerWidth / 2 - cx * fitScale);
  state.view.panY = Math.round(window.innerHeight / 2 - cy * fitScale);
  applyTransform(true);
}

export function recenterToOrigin() {
  state.focusedNodeId = null;
  state.savedViewBeforeZoom = null;
  state.view.scale = 1;
  state.view.panX = Math.round(window.innerWidth / 2);
  state.view.panY = Math.round(window.innerHeight / 2);
  applyTransform(true);
  renderCanvas();
}

export function deleteAllCanvasTasks() {
  pushHistorySnapshot();
  state.nodes = [];
  state.connections = [];
  state.groups = [];
  state.groupLinks = [];
  state.nextId = 1;
  state.nextGroupId = 1;
  state.selectedGroupId = null;
  state.focusedNodeId = null;
  state.activeBlinkNodeId = null;
  window._refreshGroupDropdown?.();
  recenterToOrigin();
  onStateChangeCallback(false);
}

export function moveNodesByDelta(nodeIndices, dx, dy) {
  if (!nodeIndices || nodeIndices.length === 0) return false;
  pushHistorySnapshot();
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
  pushHistorySnapshot();
  grpNodes.forEach(node => {
    node.x = Math.round(node.x + dx);
    node.y = Math.round(node.y + dy);
  });
  renderCanvas();
  setTimeout(renderConnections, 420);
  return true;
}

export function expandWorkspace() {
  if (state.nodes.length === 0) return;
  pushHistorySnapshot();
  state.nodes.forEach(node => {
    const dist = Math.hypot(node.x, node.y) || 1;
    const pushX = (node.x / dist) * 140;
    const pushY = (node.y / dist) * 110;
    node.x = Math.round(node.x * 1.45 + pushX);
    node.y = Math.round(node.y * 1.45 + pushY);
  });
  renderCanvas();
  fitAllNodesInViewport();
  setTimeout(renderConnections, 420);
}

export function contractWorkspace() {
  if (state.nodes.length === 0) return;
  pushHistorySnapshot();
  const total = state.nodes.length;
  const cols = Math.max(2, Math.ceil(Math.sqrt(total)));
  const gapX = 215;
  const gapY = 105;
  const totalW = (cols - 1) * gapX;
  const rows = Math.ceil(total / cols);
  const totalH = (rows - 1) * gapY;

  let idx = 0;
  state.groups.forEach(grp => {
    state.nodes.filter(n => n.groupId === grp.id).forEach(node => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      node.x = Math.round(-totalW / 2 + c * gapX - 95);
      node.y = Math.round(-totalH / 2 + r * gapY - 40);
      idx++;
    });
  });

  state.nodes.filter(n => !n.groupId).forEach(node => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    node.x = Math.round(-totalW / 2 + c * gapX - 95);
    node.y = Math.round(-totalH / 2 + r * gapY - 40);
    idx++;
  });

  renderCanvas();
  fitAllNodesInViewport();
  setTimeout(renderConnections, 420);
}

export function kickEverythingOutOfGroups() {
  pushHistorySnapshot();
  state.groups = [];
  state.groupLinks = [];
  state.nextGroupId = 1;
  state.selectedGroupId = null;
  state.nodes.forEach(n => { n.groupId = null; });
  window._refreshGroupDropdown?.();
  renderCanvas();
  onStateChangeCallback(false);
}

export function createNewGroup(requestedNum = null) {
  pushHistorySnapshot();
  let id = requestedNum || state.nextGroupId;
  if (state.groups.some(g => g.id === id)) {
    id = state.nextGroupId;
  }
  if (id >= state.nextGroupId) state.nextGroupId = id + 1;

  const color = GROUP_COLORS[(id - 1) % GROUP_COLORS.length];
  const grp = { id, name: `Group ${id}`, color, visible: true };
  state.groups.push(grp);
  state.groups.sort((a, b) => a.id - b.id);
  state.selectedGroupId = id;

  document.getElementById('group-manager-box')?.classList.remove('hidden');
  window._refreshGroupDropdown?.();
  renderCanvas();
  return grp;
}

export function setAllGroupsVisibility(show) {
  state.showGroupVisuals = show;
  state.groups.forEach(g => { g.visible = show; });
  renderCanvas();
}

export function showOnlySpecificGroup(groupId) {
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return false;
  state.showGroupVisuals = true;
  state.selectedGroupId = groupId;
  state.groups.forEach(g => {
    g.visible = g.id === groupId;
  });
  window._refreshGroupDropdown?.();
  renderCanvas();
  return true;
}

export function getGroupStatusColor(groupId) {
  const grpNodes = state.nodes.filter(n => n.groupId === groupId);
  if (grpNodes.length === 0) return '#f2cd5a';
  const doneCount = grpNodes.filter(n => n.done).length;
  if (doneCount === grpNodes.length) return '#16a34a'; // All done -> Green
  if (doneCount === 0) return '#ef4444'; // None done -> Red
  return '#f2cd5a'; // Partial done -> Yellow
}

// Group-aware & group-chained animation sequence
export function startGroupAwareAnimation(targetGroupId = null) {
  stopGroupAwareAnimation();
  const steps = [];

  if (targetGroupId !== null) {
    const grpNodes = state.nodes.filter(n => n.groupId === targetGroupId);
    grpNodes.forEach(nd => steps.push({ type: 'node', nodeId: nd.id }));
  } else {
    // Animate groups in order, bridging between linked groups, then remaining loose nodes
    const visitedGroupIds = new Set();
    const orderedGroups = [...state.groups].sort((a, b) => a.id - b.id);

    orderedGroups.forEach(grp => {
      if (visitedGroupIds.has(grp.id)) return;
      visitedGroupIds.add(grp.id);
      const grpNodes = state.nodes.filter(n => n.groupId === grp.id);
      grpNodes.forEach(nd => steps.push({ type: 'node', nodeId: nd.id }));

      // Check if this group links to another group
      const linked = state.groupLinks.find(l => l.fromGroup === grp.id || l.toGroup === grp.id);
      if (linked) {
        const otherGrpId = linked.fromGroup === grp.id ? linked.toGroup : linked.fromGroup;
        const fromLast = grpNodes[grpNodes.length - 1];
        const otherNodes = state.nodes.filter(n => n.groupId === otherGrpId);
        const toFirst = otherNodes[0];
        if (fromLast && toFirst) {
          steps.push({ type: 'bridge', fromId: fromLast.id, toId: toFirst.id, groupId: otherGrpId });
        }
        if (!visitedGroupIds.has(otherGrpId)) {
          visitedGroupIds.add(otherGrpId);
          otherNodes.forEach(nd => steps.push({ type: 'node', nodeId: nd.id }));
        }
      }
    });

    state.nodes.filter(n => !n.groupId).forEach(nd => steps.push({ type: 'node', nodeId: nd.id }));
  }

  if (steps.length === 0) return;
  animActive = true;
  const btn = document.getElementById('anim-toggle-btn');
  if (btn) btn.classList.add('playing');

  let i = 0;
  function stepNext() {
    if (!animActive) return;
    if (i >= steps.length) {
      stopGroupAwareAnimation();
      return;
    }

    const current = steps[i++];
    if (current.type === 'node') {
      state.activeBridgeEdge = null;
      state.activeBlinkNodeId = current.nodeId;
      renderCanvas();
    } else if (current.type === 'bridge') {
      state.activeBlinkNodeId = null;
      state.activeBridgeEdge = { from: current.fromId, to: current.toId };
      renderConnections();
    }

    animTimer = setTimeout(stepNext, 950);
  }

  stepNext();
}

export function stopGroupAwareAnimation() {
  animActive = false;
  clearTimeout(animTimer);
  state.activeBlinkNodeId = null;
  state.activeBridgeEdge = null;
  const btn = document.getElementById('anim-toggle-btn');
  if (btn) btn.classList.remove('playing');
  renderCanvas();
}

export function renameGroup(groupId, newName = null) {
  const grp = state.groups.find(g => g.id === groupId);
  if (!grp) return false;

  state.selectedGroupId = grp.id;
  document.getElementById('group-manager-box')?.classList.remove('hidden');

  if (newName && newName.trim().length > 0) {
    pushHistorySnapshot();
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
    pushHistorySnapshot();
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
  pushHistorySnapshot();
  let grp = state.groups.find(g => g.id === targetGroupId);
  if (!grp && targetGroupId) {
    grp = createNewGroup(targetGroupId);
  } else if (!grp) {
    grp = state.groups.length > 0 ? state.groups[state.groups.length - 1] : createNewGroup(1);
  }
  grp.visible = true;
  state.showGroupVisuals = true;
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
    let anchorX = existingOthers.length > 0 ? existingOthers[existingOthers.length - 1].x + 240 : -220;
    const anchorY = existingOthers.length > 0 ? existingOthers[0].y : -120 + (grp.id - 1) * 185;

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
      if (prev && prev.id !== nd.id) connectNodeIds(prev.id, nd.id);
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

  const poolIndices = unassignedIndices.length > 0 ? unassignedIndices : state.nodes.map((_, idx) => idx);
  if (poolIndices.length === 0) return false;

  pushHistorySnapshot();
  const buckets = new Map();
  state.groups.forEach(g => buckets.set(g.id, []));
  poolIndices.forEach((nodeIdx, i) => {
    buckets.get(state.groups[i % state.groups.length].id).push(nodeIdx);
  });
  buckets.forEach((indices, grpId) => {
    if (indices.length > 0) assignTasksToGroup(indices, grpId);
  });
  return true;
}

export function deleteGroupById(groupId, deleteTasksToo = false) {
  const grpIdx = state.groups.findIndex(g => g.id === groupId);
  if (grpIdx === -1) return false;

  pushHistorySnapshot();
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
  pushHistorySnapshot();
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

export function getGroupBounds(groupId, seen = new Set()) {
  if (seen.has(groupId)) return null;
  seen.add(groupId);

  const grpNodes = state.nodes.filter(n => n.groupId === groupId);
  const childGroups = state.groups.filter(g => g.parentGroupId === groupId);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let hasAny = false;

  grpNodes.forEach(n => {
    hasAny = true;
    const el = document.querySelector(`.task-node[data-id="${n.id}"]`);
    const w = el ? el.offsetWidth : 210;
    const h = el ? el.offsetHeight : 85;
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + w > maxX) maxX = n.x + w;
    if (n.y + h > maxY) maxY = n.y + h;
  });

  childGroups.forEach(cg => {
    const cb = getGroupBounds(cg.id, seen);
    if (!cb) return;
    hasAny = true;
    if (cb.x < minX) minX = cb.x;
    if (cb.y < minY) minY = cb.y;
    if (cb.x + cb.width > maxX) maxX = cb.x + cb.width;
    if (cb.y + cb.height > maxY) maxY = cb.y + cb.height;
  });

  if (!hasAny) return null;

  const grp = state.groups.find(g => g.id === groupId);
  const pad = 26 + (grp?.depth || 0) * 14;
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
    state.savedViewBeforeZoom = { scale: state.view.scale, panX: state.view.panX, panY: state.view.panY };
  }

  const fitScaleX = (window.innerWidth * 0.58) / Math.max(bounds.width, 260);
  const fitScaleY = (window.innerHeight * 0.58) / Math.max(bounds.height, 180);
  const targetScale = Math.min(Math.max(0.15, Math.min(fitScaleX, fitScaleY)), 1.35);

  state.view.scale = targetScale;
  state.view.panX = Math.round(window.innerWidth / 2 - bounds.cx * targetScale);
  state.view.panY = Math.round(window.innerHeight / 2 - bounds.cy * targetScale);

  applyTransform(true);
  renderCanvas();
  setTimeout(renderConnections, 420);
  return true;
}

export function focusOnNode(nodeId) {
  const node = state.nodes.find(n => n.id === nodeId);
  if (!node) return;

  if (!state.savedViewBeforeZoom) {
    state.savedViewBeforeZoom = { scale: state.view.scale, panX: state.view.panX, panY: state.view.panY };
  }

  state.focusedNodeId = nodeId;
  const targetScale = 1.3;
  state.view.scale = targetScale;
  state.view.panX = Math.round(window.innerWidth / 2 - (node.x + 95) * targetScale);
  state.view.panY = Math.round(window.innerHeight / 2 - (node.y + 40) * targetScale);

  applyTransform(true);
  renderCanvas();

  setTimeout(() => {
    if (state.focusedNodeId === nodeId) {
      state.focusedNodeId = null;
      renderCanvas();
    }
  }, 2000);
}

// Zoom out to a balanced normal view showing nearby tasks & groups
export function zoomOutRestore() {
  state.focusedNodeId = null;
  state.savedViewBeforeZoom = null;

  if (state.nodes.length === 0) {
    recenterToOrigin();
    return;
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  state.nodes.forEach(n => {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + 210 > maxX) maxX = n.x + 210;
    if (n.y + 90 > maxY) maxY = n.y + 90;
  });

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const normalScale = Math.max(0.25, Math.min(0.85, state.view.scale * 0.65));

  state.view.scale = normalScale;
  state.view.panX = Math.round(window.innerWidth / 2 - cx * normalScale);
  state.view.panY = Math.round(window.innerHeight / 2 - cy * normalScale);
  applyTransform(true);
  renderCanvas();
}

export function connectNodeIds(idA, idB) {
  if (!idA || !idB || idA === idB) return false;
  const exists = state.connections.some(c => (c.from === idA && c.to === idB) || (c.from === idB && c.to === idA));
  if (!exists) {
    state.connections.push({ from: idA, to: idB });
    return true;
  }
  return false;
}

export function disconnectNodeIds(idA, idB) {
  const before = state.connections.length;
  state.connections = state.connections.filter(c => !((c.from === idA && c.to === idB) || (c.from === idB && c.to === idA)));
  return state.connections.length !== before;
}

export function disconnectAllConnections() {
  pushHistorySnapshot();
  state.connections = [];
  state.groupLinks = [];
  renderConnections();
}

export function deleteNodeAndBridge(nodeId) {
  const idx = state.nodes.findIndex(n => n.id === nodeId);
  if (idx === -1) return false;

  pushHistorySnapshot();
  const targetNode = state.nodes[idx];
  const sameGroupAfter = state.nodes.slice(idx + 1).find(n => (n.groupId || null) === (targetNode.groupId || null));
  const nextNode = sameGroupAfter || state.nodes[idx + 1] || null;
  const incomingSources = state.connections.filter(c => c.to === nodeId).map(c => c.from);

  state.nodes.splice(idx, 1);
  state.connections = state.connections.filter(c => c.from !== nodeId && c.to !== nodeId);

  if (nextNode) {
    incomingSources.forEach(srcId => {
      if (srcId !== nextNode.id) connectNodeIds(srcId, nextNode.id);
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

  pushHistorySnapshot();
  const centerX = 0;
  const centerY = 0;

  if (topology === 'circle') {
    const minArcSpacing = 240;
    const radius = Math.max(190, Math.round((n * minArcSpacing) / (Math.PI * 2)));
    state.nodes.forEach((node, idx) => {
      const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
      node.x = Math.round(centerX + radius * Math.cos(angle) - 95);
      node.y = Math.round(centerY + radius * Math.sin(angle) - 40);
    });
  } else if (topology === 'rectangle') {
    const width = Math.max(540, n * 68);
    const height = Math.max(340, n * 44);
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
    const totalRows = Math.ceil((-1 + Math.sqrt(1 + 8 * n)) / 2);
    const startY = -((totalRows - 1) * gapY) / 2;

    while (idx < n) {
      const itemsInRow = row + 1;
      const rowWidth = (itemsInRow - 1) * gapX;
      for (let c = 0; c < itemsInRow && idx < n; c++) {
        state.nodes[idx].x = Math.round(centerX - rowWidth / 2 + c * gapX - 95);
        state.nodes[idx].y = Math.round(startY + row * gapY - 40);
        idx++;
      }
      row++;
    }
  } else {
    const cols = Math.max(2, Math.ceil(Math.sqrt(n)));
    const rows = Math.ceil(n / cols);
    const gapX = 245;
    const gapY = 135;
    const totalW = (cols - 1) * gapX;
    const totalH = (rows - 1) * gapY;

    state.nodes.forEach((node, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const effectiveCol = row % 2 === 0 ? col : cols - 1 - col;
      node.x = Math.round(centerX - totalW / 2 + effectiveCol * gapX - 95);
      node.y = Math.round(centerY - totalH / 2 + row * gapY - 40);
    });
  }

  state.savedViewBeforeZoom = null;
  renderCanvas();
  fitAllNodesInViewport();
  setTimeout(renderConnections, 420);
}

function normalizeUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function renderCanvas() {
  ensureOriginDot();
  document.querySelectorAll('.task-node').forEach(el => el.remove());

  state.nodes.forEach((node, index) => {
    const displayNum = index + 1;
    const grp = node.groupId ? state.groups.find(g => g.id === node.groupId) : null;
    const grpVisible = grp && state.showGroupVisuals && (grp.visible !== false);
    const grpBadgeHtml = grpVisible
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
      pushHistorySnapshot();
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
        urlInput.addEventListener('input', (e) => { node.url = e.target.value; });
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
      pushHistorySnapshot();
      node.color = e.target.value;
      if (!node.done) {
        el.style.borderColor = node.color;
        el.querySelector('.node-num').style.background = node.color;
      }
      renderSidebarList();
      renderConnections();
    });

    el.querySelector('.node-check').addEventListener('change', (e) => {
      pushHistorySnapshot();
      node.done = e.target.checked;
      renderCanvas();
      onStateChangeCallback(node.done);
    });

    el.querySelector('.node-del').addEventListener('click', () => {
      deleteNodeAndBridge(node.id);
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

  item.dataset.nodeId = String(node.id);
  item.dataset.groupId = node.groupId == null ? '' : String(node.groupId);

  item.addEventListener('dragstart', (e) => {
    draggedListId = node.id;
    e.dataTransfer?.setData('text/plain', String(node.id));
  });
  item.addEventListener('dragend', () => {
    draggedListId = null;
    nodeListEl?.querySelectorAll('.drag-over, .cmly-drop-top, .cmly-drop-bottom, .cmly-group-drop')
      .forEach(el => el.classList.remove('drag-over', 'cmly-drop-top', 'cmly-drop-bottom', 'cmly-group-drop'));
  });
  item.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!draggedListId || draggedListId === node.id) return;
    nodeListEl?.querySelectorAll('.cmly-drop-top, .cmly-drop-bottom')
      .forEach(el => el.classList.remove('cmly-drop-top', 'cmly-drop-bottom'));
    const rect = item.getBoundingClientRect();
    const isBottom = (e.clientY - rect.top) >= rect.height * 0.5;
    item.dataset.dropEdge = isBottom ? 'after' : 'before';
    item.classList.add(isBottom ? 'cmly-drop-bottom' : 'cmly-drop-top');
  });
  item.addEventListener('dragleave', () => {
    item.classList.remove('drag-over', 'cmly-drop-top', 'cmly-drop-bottom');
  });
  item.addEventListener('drop', (e) => {
    e.preventDefault();
    const srcId = draggedListId || Number(e.dataTransfer?.getData('text/plain'));
    const edge = item.dataset.dropEdge === 'after' ? 'after' : 'before';
    const targetGroupId = item.dataset.groupId === '' ? null : Number(item.dataset.groupId);
    nodeListEl?.querySelectorAll('.drag-over, .cmly-drop-top, .cmly-drop-bottom, .cmly-group-drop')
      .forEach(el => el.classList.remove('drag-over', 'cmly-drop-top', 'cmly-drop-bottom', 'cmly-group-drop'));
    draggedListId = null;
    if (!srcId || srcId === node.id) return;

    const srcIdx = state.nodes.findIndex(n => n.id === srcId);
    const tgtIdx = state.nodes.findIndex(n => n.id === node.id);
    if (srcIdx === -1 || tgtIdx === -1) return;

    pushHistorySnapshot();
    const [moved] = state.nodes.splice(srcIdx, 1);
    moved.groupId = targetGroupId;
    const newTgtIdx = state.nodes.findIndex(n => n.id === node.id);
    const insertIdx = edge === 'after' ? newTgtIdx + 1 : newTgtIdx;
    state.nodes.splice(insertIdx, 0, moved);

    reorderNodesLayout(state.activeTopology || 'grid');
    renderSidebarList();
    renderCanvas();
    renderConnections();
    onStateChangeCallback(false);
  });

  container.appendChild(item);
}

let draggedGroupId = null;

export function renderSidebarList() {
  if (!nodeListEl) return;
  nodeListEl.innerHTML = '';

  const looseNodes = state.nodes
    .map((node, globalIndex) => ({ node, globalIndex }))
    .filter(({ node }) => !node.groupId);

  looseNodes.forEach(({ node, globalIndex }) => {
    appendSidebarNodeRow(nodeListEl, node, globalIndex, false);
  });

  state.groups.forEach(grp => {
    if (grp.collapsed === undefined) grp.collapsed = false;
    const grpNodes = state.nodes
      .map((node, globalIndex) => ({ node, globalIndex }))
      .filter(({ node }) => node.groupId === grp.id);

    const statusColor = getGroupStatusColor(grp.id);
    const header = document.createElement('div');
    header.className = 'seq-group-header';
    header.draggable = true;
    header.dataset.grpId = String(grp.id);
    if (state.selectedGroupId === grp.id) header.classList.add('active-group');

    header.innerHTML = `
      <div style="display:flex; align-items:center; gap:6px; overflow:hidden;">
        <span class="seq-grp-dot" style="background:${statusColor}; flex-shrink:0;"></span>
        <span class="seq-group-name" data-grp-id="${grp.id}" style="outline:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${grp.name}</span>
        <span class="seq-grp-count">(${grpNodes.length})</span>
      </div>
      <div class="seq-grp-right">
        <button type="button" class="seq-grp-fold-btn" title="${grp.collapsed ? 'Expand group' : 'Minimize group'}">${grp.collapsed ? '▸' : '▾'}</button>
        <button type="button" class="seq-grp-add-btn" title="Add a node inside ${grp.name}">+</button>
      </div>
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
      if (e.target.closest('.seq-grp-fold-btn, .seq-grp-add-btn')) return;
      if (e.target === nameSpan && nameSpan.isContentEditable) return;
      state.selectedGroupId = grp.id;
      window._refreshGroupDropdown?.();
      renderSidebarList();
    };

    header.ondblclick = (e) => {
      e.stopPropagation();
      renameGroup(grp.id, null);
    };

    header.querySelector('.seq-grp-fold-btn').onclick = (e) => {
      e.stopPropagation();
      grp.collapsed = !grp.collapsed;
      renderSidebarList();
    };

    header.querySelector('.seq-grp-add-btn').onclick = (e) => {
      e.stopPropagation();
      window._addTaskToGroup?.(grp.id);
    };

    // Group drag-and-drop (above/below other groups)
    header.addEventListener('dragstart', (e) => {
      if (e.target.closest('button')) { e.preventDefault(); return; }
      draggedGroupId = grp.id;
      draggedListId = null;
      e.dataTransfer?.setData('text/plain', `grp:${grp.id}`);
    });

    header.addEventListener('dragover', (e) => {
      e.preventDefault();
      nodeListEl.querySelectorAll('.grp-drop-before, .grp-drop-after, .drag-over')
        .forEach(el => el.classList.remove('grp-drop-before', 'grp-drop-after', 'drag-over'));
      if (draggedGroupId && draggedGroupId !== grp.id) {
        const rect = header.getBoundingClientRect();
        const after = (e.clientY - rect.top) >= rect.height * 0.5;
        header.dataset.grpEdge = after ? 'after' : 'before';
        header.classList.add(after ? 'grp-drop-after' : 'grp-drop-before');
      } else if (draggedListId) {
        header.classList.add('drag-over');
      }
    });

    header.addEventListener('dragleave', () => {
      header.classList.remove('grp-drop-before', 'grp-drop-after', 'drag-over');
    });

    header.addEventListener('drop', (e) => {
      e.preventDefault();
      const edge = header.dataset.grpEdge === 'after' ? 'after' : 'before';
      header.classList.remove('grp-drop-before', 'grp-drop-after', 'drag-over');

      if (draggedGroupId && draggedGroupId !== grp.id) {
        const srcIdx = state.groups.findIndex(g => g.id === draggedGroupId);
        const tgtIdx = state.groups.findIndex(g => g.id === grp.id);
        draggedGroupId = null;
        if (srcIdx === -1 || tgtIdx === -1) return;
        pushHistorySnapshot();
        const [movedGrp] = state.groups.splice(srcIdx, 1);
        const newTgtIdx = state.groups.findIndex(g => g.id === grp.id);
        state.groups.splice(edge === 'after' ? newTgtIdx + 1 : newTgtIdx, 0, movedGrp);
        renderSidebarList();
        renderCanvas();
        renderConnections();
        return;
      }

      if (draggedListId) {
        const srcId = draggedListId;
        draggedListId = null;
        const node = state.nodes.find(n => n.id === srcId);
        if (!node) return;
        pushHistorySnapshot();
        node.groupId = grp.id;
        reorderNodesLayout(state.activeTopology || 'grid');
        renderSidebarList();
        renderCanvas();
        renderConnections();
      }
    });

    header.addEventListener('dragend', () => {
      draggedGroupId = null;
      nodeListEl.querySelectorAll('.grp-drop-before, .grp-drop-after, .drag-over')
        .forEach(el => el.classList.remove('grp-drop-before', 'grp-drop-after', 'drag-over'));
    });

    nodeListEl.appendChild(header);

    if (grpNodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'seq-group-empty';
      if (grp.collapsed) empty.classList.add('seq-grp-body-hidden');
      empty.textContent = 'Empty — say "Add task 1, 2 to group"';
      nodeListEl.appendChild(empty);
    }

    grpNodes.forEach(({ node, globalIndex }) => {
      appendSidebarNodeRow(nodeListEl, node, globalIndex, true);
      if (grp.collapsed) {
        nodeListEl.lastElementChild?.classList.add('seq-grp-body-hidden');
      }
    });
  });
}
export function renderConnections() {
  if (!svgLayer || !world) return;
  svgLayer.innerHTML = '';
  const defaultLineColor = getContrastIsDark(state.bgColor) ? '#00e5ff' : '#0b0b0e';

  document.querySelectorAll('.group-drag-handle').forEach(el => el.remove());

  if (state.showGroupVisuals) {
    state.groups.forEach(grp => {
      if (grp.visible === false) return;
      const b = getGroupBounds(grp.id);
      if (!b) return;

      // Color code: Green = all done, Yellow = partial done, Red = none done
      const borderColor = getGroupStatusColor(grp.id);

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', b.x + 5000);
      rect.setAttribute('y', b.y + 5000);
      rect.setAttribute('width', b.width);
      rect.setAttribute('height', b.height);
      rect.setAttribute('rx', '26');
      rect.setAttribute('ry', '26');
      rect.setAttribute('fill', 'rgba(242, 205, 90, 0.06)');
      rect.setAttribute('stroke', borderColor);
      rect.setAttribute('stroke-width', '3.2');
      rect.setAttribute('stroke-dasharray', '10 7');
      svgLayer.appendChild(rect);

      const handleEl = document.createElement('div');
      handleEl.className = 'group-drag-handle';
      handleEl.style.left = `${b.x + 14}px`;
      handleEl.style.top = `${b.y - 13}px`;
      handleEl.style.backgroundColor = borderColor;
      handleEl.style.color = borderColor === '#16a34a' || borderColor === '#ef4444' ? '#ffffff' : '#0b0b0e';
      handleEl.title = `Drag ${grp.name} to relocate all tasks inside it`;
      handleEl.innerHTML = `<span>&#9776; ${grp.name.toUpperCase()}</span>`;

      handleEl.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        pushHistorySnapshot();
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
      const grpA = state.groups.find(g => g.id === link.fromGroup);
      const grpB = state.groups.find(g => g.id === link.toGroup);
      if (grpA?.visible === false || grpB?.visible === false) return;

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

      const isBridgeActive = state.activeBridgeEdge &&
        ((state.activeBridgeEdge.from === b1.fromId && state.activeBridgeEdge.to === b2.toId) ||
         true && state.groupLinks.some(gl => gl === link && state.activeBridgeEdge));

      const strokeCol = isBridgeActive ? '#ef4444' : '#f2cd5a';
      const strokeW = isBridgeActive ? '4.2' : '2.8';

      const lineA = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      lineA.setAttribute('x1', x1 + perpX);
      lineA.setAttribute('y1', y1 + perpY);
      lineA.setAttribute('x2', x2 + perpX);
      lineA.setAttribute('y2', y2 + perpY);
      lineA.setAttribute('stroke', strokeCol);
      lineA.setAttribute('stroke-width', strokeW);
      svgLayer.appendChild(lineA);

      const lineB = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      lineB.setAttribute('x1', x1 - perpX);
      lineB.setAttribute('y1', y1 - perpY);
      lineB.setAttribute('x2', x2 - perpX);
      lineB.setAttribute('y2', y2 - perpY);
      lineB.setAttribute('stroke', strokeCol);
      lineB.setAttribute('stroke-width', strokeW);
      svgLayer.appendChild(lineB);
    });
  }

  state.connections.forEach(conn => {
    const fromEl = document.querySelector(`.task-node[data-id="${conn.from}"]`);
    const toEl = document.querySelector(`.task-node[data-id="${conn.to}"]`);
    if (!fromEl || !toEl) return;

    const fromNode = state.nodes.find(n => n.id === conn.from);
    const toNode = state.nodes.find(n => n.id === conn.to);
    if (!fromNode || !toNode) return;

    const x1 = fromNode.x + fromEl.offsetWidth / 2 + 5000;
    const y1 = fromNode.y + fromEl.offsetHeight / 2 + 5000;
    const x2 = toNode.x + toEl.offsetWidth / 2 + 5000;
    const y2 = toNode.y + toEl.offsetHeight / 2 + 5000;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const dx = Math.abs(x2 - x1) * 0.35;
    path.setAttribute('d', `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    path.setAttribute('fill', 'none');

    const isBridgeConn = state.activeBridgeEdge &&
      ((state.activeBridgeEdge.from === conn.from && state.activeBridgeEdge.to === conn.to) ||
       (state.activeBridgeEdge.from === conn.to && state.activeBridgeEdge.to === conn.from));

    const isActiveEdge = state.activeBlinkNodeId === conn.from || state.activeBlinkNodeId === conn.to || isBridgeConn;
    if (isActiveEdge) {
      const targetNode = state.nodes.find(n => n.id === state.activeBlinkNodeId);
      const edgeColor = isBridgeConn ? '#ef4444' : (targetNode && targetNode.done ? '#16a34a' : '#ef4444');
      path.setAttribute('stroke', edgeColor);
      path.setAttribute('stroke-width', '4');
      path.setAttribute('stroke-opacity', '0.98');
    } else {
      path.setAttribute('stroke', defaultLineColor);
      path.setAttribute('stroke-width', '2.3');
      path.setAttribute('stroke-opacity', '0.65');
    }

    svgLayer.appendChild(path);
  });
}
// CMY_GROUPS_V3
(() => {
  if (window.__cmlyGroupsV3) return;
  window.__cmlyGroupsV3 = true;

  const collapsed = new Set();
  let dragType = null;
  let dragId = null;

  const drawer = () => document.getElementById('drawer-task-list');

  function clearDrop(root) {
    root?.querySelectorAll('.cmly-grp-top,.cmly-grp-bottom,.cmly-grp-into')
      .forEach(el => el.classList.remove('cmly-grp-top','cmly-grp-bottom','cmly-grp-into'));
  }

  function syncDrawer() {
    const root = drawer();
    if (!root) return;
    const headers = Array.from(root.querySelectorAll('.seq-group-header'));
    headers.forEach((hdr, i) => {
      const grp = state.groups[i];
      if (!grp) return;
      hdr.dataset.grpId = String(grp.id);
      hdr.draggable = true;

      let ctrl = hdr.querySelector('.seq-grp-controls');
      if (!ctrl) {
        const addBtn = hdr.querySelector('.seq-grp-add-btn');
        ctrl = document.createElement('div');
        ctrl.className = 'seq-grp-controls';

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'seq-grp-btn cmly-grp-toggle';
        toggle.textContent = collapsed.has(grp.id) ? '▸' : '▾';

        const rename = document.createElement('button');
        rename.type = 'button';
        rename.className = 'seq-grp-btn cmly-grp-rename';
        rename.textContent = '✎';

        ctrl.append(toggle, rename);
        if (addBtn) ctrl.append(addBtn);
        hdr.append(ctrl);
      } else {
        const t = ctrl.querySelector('.cmly-grp-toggle');
        if (t) t.textContent = collapsed.has(grp.id) ? '▸' : '▾';
      }
    });

    let activeGid = null;
    let isCollapsed = false;
    Array.from(root.children).forEach(el => {
      if (el.classList.contains('seq-group-header')) {
        activeGid = Number(el.dataset.grpId);
        isCollapsed = collapsed.has(activeGid);
        el.classList.remove('cmly-grp-hidden-row');
        return;
      }
      if (activeGid !== null) el.classList.toggle('cmly-grp-hidden-row', isCollapsed);
    });
  }

  document.addEventListener('click', (e) => {
    const root = drawer();
    if (!root || !root.contains(e.target)) return;

    const toggle = e.target.closest('.cmly-grp-toggle');
    if (toggle) {
      e.preventDefault(); e.stopPropagation();
      const gid = Number(toggle.closest('.seq-group-header')?.dataset?.grpId);
      if (!gid) return;
      collapsed.has(gid) ? collapsed.delete(gid) : collapsed.add(gid);
      syncDrawer();
      return;
    }

    const rename = e.target.closest('.cmly-grp-rename');
    if (rename) {
      e.preventDefault(); e.stopPropagation();
      const gid = Number(rename.closest('.seq-group-header')?.dataset?.grpId);
      const grp = state.groups.find(g => g.id === gid);
      if (!grp) return;
      const next = window.prompt('Rename group:', grp.name);
      if (next && next.trim()) {
        pushHistorySnapshot();
        grp.name = next.trim();
        window._refreshGroupDropdown?.();
        renderSidebarList(); renderCanvas(); renderConnections();
      }
    }
  }, true);

  document.addEventListener('dragstart', (e) => {
    const root = drawer();
    if (!root || !root.contains(e.target)) return;
    if (e.target.closest('button')) { e.preventDefault(); return; }
    const row = e.target.closest('.node-list-item');
    if (row?.dataset?.nodeId) { dragType = 'node'; dragId = Number(row.dataset.nodeId); return; }
    const hdr = e.target.closest('.seq-group-header');
    if (hdr?.dataset?.grpId) { dragType = 'group'; dragId = Number(hdr.dataset.grpId); }
  }, true);

  document.addEventListener('dragover', (e) => {
    const root = drawer();
    if (!root || !dragId || !root.contains(e.target)) return;
    e.preventDefault();
    clearDrop(root);
    const hdr = e.target.closest('.seq-group-header');
    if (!hdr?.dataset?.grpId) return;
    const tid = Number(hdr.dataset.grpId);
    if (dragType === 'group' && tid !== dragId) {
      const r = hdr.getBoundingClientRect();
      const after = (e.clientY - r.top) >= r.height * 0.5;
      hdr.dataset.edge = after ? 'after' : 'before';
      hdr.classList.add(after ? 'cmly-grp-bottom' : 'cmly-grp-top');
    } else if (dragType === 'node') {
      hdr.classList.add('cmly-grp-into');
    }
  }, true);

  document.addEventListener('drop', (e) => {
    const root = drawer();
    if (!root || !dragId || !root.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    const hdr = e.target.closest('.seq-group-header');
    const kind = dragType; const sid = dragId;
    const edge = hdr?.dataset?.edge === 'after' ? 'after' : 'before';
    dragType = null; dragId = null;
    clearDrop(root);
    if (!hdr?.dataset?.grpId) return;
    const tid = Number(hdr.dataset.grpId);

    if (kind === 'group' && tid !== sid) {
      const si = state.groups.findIndex(g => g.id === sid);
      const ti = state.groups.findIndex(g => g.id === tid);
      if (si === -1 || ti === -1) return;
      pushHistorySnapshot();
      const [moved] = state.groups.splice(si, 1);
      const nti = state.groups.findIndex(g => g.id === tid);
      state.groups.splice(edge === 'after' ? nti + 1 : nti, 0, moved);
      renderSidebarList(); renderCanvas(); renderConnections();
    } else if (kind === 'node') {
      const node = state.nodes.find(n => n.id === sid);
      if (!node) return;
      pushHistorySnapshot();
      node.groupId = tid;
      reorderNodesLayout(state.activeTopology || 'grid');
      renderSidebarList(); renderCanvas(); renderConnections();
    }
  }, true);

  document.addEventListener('dragend', () => { dragType = null; dragId = null; clearDrop(drawer()); }, true);
  new MutationObserver(syncDrawer).observe(document.body, { childList: true, subtree: true });
  syncDrawer();
})();
// CMY_NESTED_SIDEBAR_INDENT
const _origRenderSidebarList = renderSidebarList;
export function renderSidebarListNested() {
  _origRenderSidebarList();
  const list = document.getElementById('drawer-task-list');
  if (!list) return;
  const headers = Array.from(list.querySelectorAll('.seq-group-header'));
  headers.forEach(hdr => {
    const gid = Number(hdr.dataset.grpId);
    const grp = state.groups.find(g => g.id === gid);
    const depth = grp?.depth || 0;
    if (depth > 0) {
      hdr.style.marginLeft = `${depth * 16}px`;
      hdr.style.borderLeft = '2px solid rgba(255,255,255,0.22)';
    }
  });
}