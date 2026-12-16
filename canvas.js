import { state, getContrastIsDark } from './state.js';

const viewport = document.getElementById('canvas-viewport');
const world = document.getElementById('canvas-world');
const svgLayer = document.getElementById('connections-svg');
const nodeListEl = document.getElementById('node-list');

let isPanning = false;
let startPanX = 0;
let startPanY = 0;
let draggedListId = null;
let onStateChangeCallback = () => {};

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
    const newScale = Math.min(Math.max(0.3, state.view.scale + delta * 0.08), 2.5);

    const rect = viewport.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    state.view.panX = mouseX - (mouseX - state.view.panX) * (newScale / state.view.scale);
    state.view.panY = mouseY - (mouseY - state.view.panY) * (newScale / state.view.scale);
    state.view.scale = newScale;
    applyTransform();
  }, { passive: false });

  viewport.addEventListener('mousedown', (e) => {
    if (state.view.handMode || e.target === viewport || e.target === world) {
      world.classList.add('no-transition');
      isPanning = true;
      startPanX = e.clientX - state.view.panX;
      startPanY = e.clientY - state.view.panY;
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!isPanning) return;
    state.view.panX = e.clientX - startPanX;
    state.view.panY = e.clientY - startPanY;
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    isPanning = false;
  });
}

export function applyTransform(smooth = false) {
  if (smooth) world.classList.remove('no-transition');
  const { panX, panY, scale } = state.view;
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  viewport.style.backgroundPosition = `${panX}px ${panY}px`;
  viewport.style.backgroundSize = `${24 * scale}px ${24 * scale}px, ${96 * scale}px ${96 * scale}px, ${96 * scale}px ${96 * scale}px`;
}

export function focusOnNode(nodeId) {
  const node = state.nodes.find(n => n.id === nodeId);
  if (!node) return;

  state.focusedNodeId = nodeId;
  const targetScale = 1.2;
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
  }, 1800);
}

// Delete node from sidebar trashcan & auto-bridge incoming connections to the very next node in order
export function deleteNodeAndBridge(nodeId) {
  const idx = state.nodes.findIndex(n => n.id === nodeId);
  if (idx === -1) return;

  const nextNode = state.nodes[idx + 1] || null;
  const incomingSources = state.connections
    .filter(c => c.to === nodeId)
    .map(c => c.from);

  // Remove node and all old edges attached to it
  state.nodes.splice(idx, 1);
  state.connections = state.connections.filter(c => c.from !== nodeId && c.to !== nodeId);

  // Bridge previous connected nodes directly to the very next node
  if (nextNode) {
    incomingSources.forEach(srcId => {
      if (srcId !== nextNode.id) {
        const alreadyLinked = state.connections.some(
          c => (c.from === srcId && c.to === nextNode.id) || (c.from === nextNode.id && c.to === srcId)
        );
        if (!alreadyLinked) {
          state.connections.push({ from: srcId, to: nextNode.id });
        }
      }
    });
  }

  renderCanvas();
  onStateChangeCallback(false);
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
    const cols = Math.max(2, Math.ceil(Math.sqrt(n)));
    const startX = 290;
    const startY = 120;
    const gapX = 250;
    const gapY = 140;

    state.nodes.forEach((node, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const effectiveCol = row % 2 === 0 ? col : cols - 1 - col;
      node.x = startX + effectiveCol * gapX;
      node.y = startY + row * gapY;
    });
  }

  state.view.scale = 1;
  state.view.panX = 0;
  state.view.panY = 0;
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
        <span class="node-num" style="background:${node.done ? '#16a34a' : node.color}">#${displayNum}</span>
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

    // Link Node Dropdown Toggle & Paste Input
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

export function renderSidebarList() {
  nodeListEl.innerHTML = '';
  state.nodes.forEach((node, index) => {
    const item = document.createElement('div');
    item.className = 'node-list-item';
    item.draggable = true;
    const badgeColor = node.done ? '#16a34a' : node.color;
    const prefixIcon = node.isLink ? '🔗 ' : '';

    item.innerHTML = `
      <div class="node-list-left">
        <span class="node-badge" style="background:${badgeColor}">${index + 1}</span>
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
        const exists = state.connections.some(
          c => (c.from === draggedListId && c.to === node.id) || (c.from === node.id && c.to === draggedListId)
        );
        if (!exists) {
          state.connections.push({ from: draggedListId, to: node.id });
          renderConnections();
        }
      }
      draggedListId = null;
    });

    nodeListEl.appendChild(item);
  });
}

export function renderConnections() {
  svgLayer.innerHTML = '';
  const defaultLineColor = getContrastIsDark(state.bgColor) ? '#00e5ff' : '#0b0b0e';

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