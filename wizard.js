import { state, STUDIO_PALETTES } from './state.js';
import { renderCanvas, reorderNodesLayout } from './canvas.js';

let selectedPalette = STUDIO_PALETTES[0];
let parsedTasks = [];

export function initWizard(applyThemeFn, updateProgressFn) {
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
    const raw = taskInput.value.trim();
    parsedTasks = raw
      ? raw.split(',').map(t => t.trim()).filter(Boolean)
      : ['Task 1: Brainstorm', 'Task 2: Build Core', 'Task 3: Polish & Ship'];

    const count = parsedTasks.length;
    summaryText.innerHTML = `You have scheduled <strong>${count} task${count === 1 ? '' : 's'}</strong> in exact sequence using the <strong>${selectedPalette.label}</strong> palette.`;

    previewBox.innerHTML = '';
    parsedTasks.forEach((task, idx) => {
      const chip = document.createElement('div');
      chip.className = 'bp-node-chip';
      chip.innerHTML = `<span>#${idx + 1}</span> <span>${task}</span>`;
      previewBox.appendChild(chip);

      if (idx < parsedTasks.length - 1) {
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
    state.themeName = selectedPalette.label;
    applyThemeFn(selectedPalette.bg);

    state.nodes = [];
    state.connections = [];
    state.nextId = 1;

    parsedTasks.forEach((title, idx) => {
      const id = state.nextId++;
      state.nodes.push({
        id,
        title,
        x: 300 + idx * 240,
        y: 180,
        color: selectedPalette.nodeColors[idx % selectedPalette.nodeColors.length],
        done: false
      });
      if (idx > 0) state.connections.push({ from: id - 1, to: id });
    });

    modal.classList.add('hidden');
    step2.classList.add('hidden');
    step1.classList.remove('hidden');

    renderCanvas();
    reorderNodesLayout('grid');
    updateProgressFn(false);
  };
}

export function openWizardModal() {
  document.getElementById('wizard-step-2').classList.add('hidden');
  document.getElementById('wizard-step-1').classList.remove('hidden');
  document.getElementById('wizard-modal').classList.remove('hidden');
  document.getElementById('wizard-task-input').focus();
}