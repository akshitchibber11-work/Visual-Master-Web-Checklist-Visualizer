import { state, STUDIO_PALETTES } from './state.js';
import { renderCanvas, renderConnections, renderSidebarList, reorderNodesLayout, createNewGroup } from './canvas.js';

let selectedPalette = STUDIO_PALETTES[0];
let parsedEntries = [];

export function parseTaskEntries(rawText) {
  const input = String(rawText || '').trim();
  if (!input) {
    return [
      { title: 'Task 1: Brainstorm', groupName: null },
      { title: 'Task 2: Build Core', groupName: null },
      { title: 'Task 3: Polish & Ship', groupName: null }
    ];
  }

  const entries = [];
  let buf = '';
  let depth = 0;
  let activeGroupName = null;

  const flush = (val, grpName) => {
    const cleaned = val.replace(/[()]/g, '').trim();
    if (!cleaned) return;
    entries.push({ title: cleaned, groupName: grpName });
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '(') {
      if (depth === 0) {
        activeGroupName = buf.replace(/[()]/g, '').trim() || `Group ${entries.length + 1}`;
        buf = '';
      } else {
        buf += ch;
      }
      depth += 1;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        flush(buf, activeGroupName);
        activeGroupName = null;
        buf = '';
      } else {
        buf += ch;
      }
    } else if (ch === ',') {
      flush(buf, activeGroupName);
      buf = '';
    } else {
      buf += ch;
    }
  }

  if (buf.trim()) flush(buf, activeGroupName);
  return entries;
}

export function buildInlineGroupWorkspace(rawText, palette, applyThemeFn, updateProgressFn) {
  const entries = parseTaskEntries(rawText);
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

  const groupMap = new Map();
  const groupOrder = [];

  entries.forEach((entry, idx) => {
    let groupId = null;
    if (entry.groupName) {
      const key = entry.groupName.toLowerCase();
      if (!groupMap.has(key)) {
        const grp = createNewGroup();
        grp.name = entry.groupName;
        grp.visible = true;
        groupMap.set(key, grp);
        groupOrder.push(grp);
      }
      groupId = groupMap.get(key).id;
    }

    const id = state.nextId++;
    state.nodes.push({
      id,
      groupId,
      title: entry.title,
      x: 300 + idx * 240,
      y: groupId ? 240 : 120,
      color: pal.nodeColors[idx % pal.nodeColors.length],
      done: false
    });
  });

  groupOrder.forEach((grp, gIdx) => {
    const members = state.nodes.filter(n => n.groupId === grp.id);
    for (let i = 0; i < members.length - 1; i += 1) {
      state.connections.push({ from: members[i].id, to: members[i + 1].id });
    }
    if (gIdx > 0 && members.length > 0) {
      state.groupLinks.push({ fromGroup: groupOrder[gIdx - 1].id, toGroup: grp.id });
    }
  });

  const loose = state.nodes.filter(n => n.groupId === null);
  for (let i = 0; i < loose.length - 1; i += 1) {
    state.connections.push({ from: loose[i].id, to: loose[i + 1].id });
  }

  if (groupOrder.length > 0) {
    state.selectedGroupId = groupOrder[groupOrder.length - 1].id;
  }

  state._wizardBuiltGroups = true;
  window._refreshGroupDropdown?.();

  reorderNodesLayout('grid');
  renderCanvas();
  renderSidebarList();
  renderConnections();
  updateProgressFn?.(false);
}

window.cmlyParseAndBuildGroups = (rawText, paletteLabel) => {
  const pal = STUDIO_PALETTES.find(p => p.label.toLowerCase() === String(paletteLabel || '').toLowerCase()) || selectedPalette;
  buildInlineGroupWorkspace(rawText, pal, window._cmlyApplyTheme, window._cmlyUpdateProgress);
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

  document.getElementById('wizard-next-btn').onclick = () => {
    parsedEntries = parseTaskEntries(taskInput.value);
    const groupNames = [...new Set(parsedEntries.map(e => e.groupName).filter(Boolean))];
    const count = parsedEntries.length;
    summaryText.innerHTML =
      `You have scheduled <strong>${count} task${count === 1 ? '' : 's'}</strong>` +
      (groupNames.length ? ` across <strong>${groupNames.join(', ')}</strong>` : '') +
      ` using the <strong>${selectedPalette.label}</strong> palette.`;

    previewBox.innerHTML = '';
    parsedEntries.forEach((entry, idx) => {
      const chip = document.createElement('div');
      chip.className = 'bp-node-chip';
      const label = entry.groupName ? `[${entry.groupName}] ${entry.title}` : entry.title;
      chip.innerHTML = `<span>#${idx + 1}</span> <span>${label}</span>`;
      previewBox.appendChild(chip);
      if (idx < parsedEntries.length - 1) {
        const arrow = document.createElement('span');
        arrow.className = 'bp-arrow';
        arrow.textContent = '→';
        previewBox.appendChild(arrow);
      }
    });

    step1.classList.add('hidden');
    step2.classList.remove('hidden');
  };

  document.getElementById('wizard-back-btn').onclick = () => {
    step2.classList.add('hidden');
    step1.classList.remove('hidden');
  };

  document.getElementById('wizard-close-btn').onclick = () => {
    modal.classList.add('hidden');
  };

  document.getElementById('wizard-launch-btn').onclick = () => {
    buildInlineGroupWorkspace(taskInput.value, selectedPalette, applyThemeFn, updateProgressFn);
    modal.classList.add('hidden');
    step2.classList.add('hidden');
    step1.classList.remove('hidden');
  };
}

export function openWizardModal() {
  document.getElementById('wizard-step-2').classList.add('hidden');
  document.getElementById('wizard-step-1').classList.remove('hidden');
  document.getElementById('wizard-modal').classList.remove('hidden');
  document.getElementById('wizard-task-input').focus();
}