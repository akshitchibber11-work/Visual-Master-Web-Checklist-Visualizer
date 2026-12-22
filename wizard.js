import { state, STUDIO_PALETTES } from './state.js';
import { renderCanvas, renderConnections, renderSidebarList, reorderNodesLayout, createNewGroup } from './canvas.js';

let selectedPalette = STUDIO_PALETTES[0];
let parsedTree = [];

export function parseNestedGroups(rawText) {
  const input = String(rawText || '').trim();
  if (!input) {
    return [
      { type: 'task', name: 'Task 1: Brainstorm' },
      { type: 'task', name: 'Task 2: Build Core' },
      { type: 'task', name: 'Task 3: Polish & Ship' }
    ];
  }

  let i = 0;
  let autoGroupIdx = 1;

  function parseList(stopAtParen) {
    const items = [];
    let buf = '';

    while (i < input.length) {
      const ch = input[i];

      if (ch === '(') {
        const groupName = buf.trim() || `Group ${autoGroupIdx++}`;
        buf = '';
        i += 1;
        const children = parseList(true);
        items.push({ type: 'group', name: groupName, children });
      } else if (ch === ')') {
        if (stopAtParen) {
          const leaf = buf.trim();
          if (leaf) items.push({ type: 'task', name: leaf });
          i += 1;
          return items;
        }
        buf += ch;
        i += 1;
      } else if (ch === ',') {
        const leaf = buf.trim();
        if (leaf) items.push({ type: 'task', name: leaf });
        buf = '';
        i += 1;
      } else {
        buf += ch;
        i += 1;
      }
    }

    const tail = buf.trim();
    if (tail) items.push({ type: 'task', name: tail });
    return items;
  }

  return parseList(false);
}

function flattenPreview(nodes, prefix = '') {
  const out = [];
  for (const item of nodes) {
    if (item.type === 'task') {
      out.push({ label: prefix ? `[${prefix}] ${item.name}` : item.name });
    } else {
      const nextPrefix = prefix ? `${prefix} > ${item.name}` : item.name;
      out.push(...flattenPreview(item.children || [], nextPrefix));
    }
  }
  return out;
}

export function buildNestedGroupWorkspace(rawText, palette, applyThemeFn, updateProgressFn) {
  const tree = parseNestedGroups(rawText);
  const pal = palette || selectedPalette || STUDIO_PALETTES[0];

  state.themeName = pal.label;
  applyThemeFn?.(pal.bg);

  state.nodes = [];
  state.connections = [];
  state.groups = [];
  state.groupLinks = [];
  state.showGroupVisuals = true;
  state.nextId = 1;
  state.nextGroupId = 1;
  state.selectedGroupId = null;

  let nodeCursor = 0;
  const topGroupIds = [];

  function walk(items, parentGroupId, depth) {
    let prevNodeId = null;

    for (const item of items) {
      if (item.type === 'group') {
        const grp = createNewGroup();
        grp.name = item.name;
        grp.parentGroupId = parentGroupId ?? null;
        grp.depth = depth;
        grp.visible = true;
        if (parentGroupId == null) topGroupIds.push(grp.id);

        const childIds = walk(item.children || [], grp.id, depth + 1);
        if (childIds.length > 0) {
          if (prevNodeId !== null) {
            state.connections.push({ from: prevNodeId, to: childIds[0] });
          }
          prevNodeId = childIds[childIds.length - 1];
        }
      } else {
        const id = state.nextId++;
        const col = 300 + (nodeCursor % 4) * 240;
        const row = 140 + Math.floor(nodeCursor / 4) * 150 + depth * 45;
        state.nodes.push({
          id,
          groupId: parentGroupId ?? null,
          title: item.name,
          x: col,
          y: row,
          color: pal.nodeColors[nodeCursor % pal.nodeColors.length],
          done: false
        });
        nodeCursor += 1;

        if (prevNodeId !== null) {
          state.connections.push({ from: prevNodeId, to: id });
        }
        prevNodeId = id;
      }
    }

    return prevNodeId !== null ? [prevNodeId] : [];
  }

  walk(tree, null, 0);

  for (let i = 0; i < topGroupIds.length - 1; i += 1) {
    state.groupLinks.push({ fromGroup: topGroupIds[i], toGroup: topGroupIds[i + 1] });
  }

  if (state.groups.length > 0) {
    state.selectedGroupId = state.groups[state.groups.length - 1].id;
  }

  state._wizardBuiltGroups = true;
  window._refreshGroupDropdown?.();

  reorderNodesLayout?.('grid');
  renderCanvas?.();
  renderSidebarList?.();
  renderConnections?.();
  updateProgressFn?.(false);
}

window.cmlyParseAndBuildGroups = (rawText, paletteLabel) => {
  const pal = STUDIO_PALETTES.find(p => p.label.toLowerCase() === String(paletteLabel || '').toLowerCase()) || selectedPalette;
  buildNestedGroupWorkspace(rawText, pal, window._cmlyApplyTheme, window._cmlyUpdateProgress);
};

export function initWizard(applyThemeFn, updateProgressFn) {
  window._cmlyApplyTheme = applyThemeFn;
  window._cmlyUpdateProgress = updateProgressFn;

  const modal = document.getElementById('wizard-modal');
  const step1 = document.getElementById('wizard-step-1');
  const step2 = document.getElementById('wizard-step-2');
  const taskInput = document.getElementById('wizard-task-input');
  const styleGrid = document.getElementById('wizard-style-grid');
  const summaryText = document.getElementById('wizard-summary-text');
  const previewBox = document.getElementById('blueprint-preview-box');

  if (!modal || !step1 || !step2 || !taskInput || !styleGrid) return;

  styleGrid.innerHTML = '';
  STUDIO_PALETTES.forEach((palette, idx) => {
    const card = document.createElement('div');
    card.className = `style-option ${idx === 0 ? 'selected' : ''}`;
    card.innerHTML = `
      <div class="style-swatch-row">
        <span style="background:${palette.swatches[0]};"></span>
        <span style="background:${palette.swatches[1]};"></span>
        <span style="background:${palette.swatches[2]};"></span>
      </div>
      <div class="style-name">${palette.label}</div>
      <div class="style-desc">${palette.desc}</div>
    `;
    card.addEventListener('click', () => {
      document.querySelectorAll('.style-option').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedPalette = palette;
    });
    styleGrid.appendChild(card);
  });

  const nextBtn = document.getElementById('wizard-next-btn');
  if (nextBtn) {
    nextBtn.onclick = () => {
      parsedTree = parseNestedGroups(taskInput.value);
      const flat = flattenPreview(parsedTree);
      const count = flat.length;
      if (summaryText) {
        summaryText.innerHTML =
          `You have scheduled <strong>${count} task${count === 1 ? '' : 's'}</strong> using the <strong>${selectedPalette.label}</strong> palette.`;
      }
      if (previewBox) {
        previewBox.innerHTML = '';
        flat.forEach((entry, idx) => {
          const chip = document.createElement('div');
          chip.className = 'bp-node-chip';
          chip.innerHTML = `<span>#${idx + 1}</span> <span>${entry.label}</span>`;
          previewBox.appendChild(chip);
          if (idx < flat.length - 1) {
            const arrow = document.createElement('span');
            arrow.className = 'bp-arrow';
            arrow.textContent = '→';
            previewBox.appendChild(arrow);
          }
        });
      }
      step1.classList.add('hidden');
      step2.classList.remove('hidden');
    };
  }

  const backBtn = document.getElementById('wizard-back-btn');
  if (backBtn) {
    backBtn.onclick = () => {
      step2.classList.add('hidden');
      step1.classList.remove('hidden');
    };
  }

  const closeBtn = document.getElementById('wizard-close-btn');
  if (closeBtn) {
    closeBtn.onclick = () => {
      modal.classList.add('hidden');
    };
  }

  const launchBtn = document.getElementById('wizard-launch-btn');
  if (launchBtn) {
    launchBtn.onclick = () => {
      buildNestedGroupWorkspace(taskInput.value, selectedPalette, applyThemeFn, updateProgressFn);
      modal.classList.add('hidden');
      step2.classList.add('hidden');
      step1.classList.remove('hidden');
    };
  }
}

export function openWizardModal() {
  document.getElementById('wizard-step-2')?.classList.add('hidden');
  document.getElementById('wizard-step-1')?.classList.remove('hidden');
  document.getElementById('wizard-modal')?.classList.remove('hidden');
  document.getElementById('wizard-task-input')?.focus();
}