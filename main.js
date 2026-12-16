import { state, getContrastIsDark } from './state.js';
import { initCanvas, renderCanvas, renderConnections, reorderNodesLayout, focusOnNode } from './canvas.js';
import { initAnimator } from './animator.js';

// --- 1. INTERACTIVE FLOATING-NODE HERO ---
const heroOverlay = document.getElementById('hero-overlay');
const floatNodes = document.querySelectorAll('.float-node');
const discoveryCountEl = document.getElementById('hero-discovery-count');
let revealedSet = new Set();

floatNodes.forEach((nodeEl, index) => {
  const accent = nodeEl.dataset.color || '#f2cd5a';
  nodeEl.addEventListener('click', () => {
    nodeEl.classList.toggle('revealed');
    const tag = nodeEl.querySelector('.click-me-tag');
    if (nodeEl.classList.contains('revealed')) {
      nodeEl.style.borderColor = accent;
      nodeEl.style.boxShadow = `6px 6px 0px ${accent}`;
      tag.textContent = '✓ Explored';
      revealedSet.add(index);
    } else {
      nodeEl.style.borderColor = 'rgba(255, 255, 255, 0.22)';
      nodeEl.style.boxShadow = '5px 5px 0px rgba(0, 0, 0, 0.65)';
      tag.textContent = '✨ Click me!';
      revealedSet.delete(index);
    }
    discoveryCountEl.textContent = `${revealedSet.size} / ${floatNodes.length} nodes explored`;
  });
});

document.getElementById('start-btn').onclick = () => {
  heroOverlay.classList.add('hidden');
};

document.getElementById('reopen-hero-btn').onclick = () => {
  heroOverlay.classList.remove('hidden');
};

// --- 2. INTERACTIVE COLOR-CODED TUTORIAL PILL ---
const guideSteps = [
  {
    chip: 'STEP 1/4',
    chipBg: '#f2cd5a',
    chipFg: '#0b0b0e',
    html: 'Click <b>+ Task</b> on the left panel to spawn a node box.'
  },
  {
    chip: 'STEP 2/4',
    chipBg: '#ee6e78',
    chipFg: '#ffffff',
    html: 'Drag <b># onto #</b> in the left Sequence list to connect tasks.'
  },
  {
    chip: 'STEP 3/4',
    chipBg: '#f09bff',
    chipFg: '#0b0b0e',
    html: 'Hit <b>Animate</b> to pulse done (Green) vs remaining (Red) nodes.'
  },
  {
    chip: 'STEP 4/4',
    chipBg: '#61a6f1',
    chipFg: '#0b0b0e',
    html: 'Click <b>Reorder</b> to untangle nodes, or click the <b>Green Pie</b>!'
  }
];
let currentPage = 0;

const guideChip = document.getElementById('guide-chip');
const topGuideText = document.getElementById('guide-text');

function renderGuideBar() {
  const step = guideSteps[currentPage];
  guideChip.textContent = step.chip;
  guideChip.style.backgroundColor = step.chipBg;
  guideChip.style.color = step.chipFg;
  topGuideText.innerHTML = step.html;
}
renderGuideBar();

document.getElementById('guide-prev').onclick = () => {
  currentPage = (currentPage - 1 + guideSteps.length) % guideSteps.length;
  renderGuideBar();
};
document.getElementById('guide-next').onclick = () => {
  currentPage = (currentPage + 1) % guideSteps.length;
  renderGuideBar();
};

// --- 3. VIBRANT & BLACK PALETTES + COLOR WHEEL ---
const presets = [
  { name: 'Sky (#61a6f1)', bg: '#61a6f1' },
  { name: 'Sunny (#f2cd5a)', bg: '#f2cd5a' },
  { name: 'Lavender (#737fcc)', bg: '#737fcc' },
  { name: 'Cranberry (#ee6e78)', bg: '#ee6e78' },
  { name: 'Tangerine (#fdb256)', bg: '#fdb256' },
  { name: 'Amethyst (#f09bff)', bg: '#f09bff' },
  { name: 'Pitch Black (#0b0b0e)', bg: '#0b0b0e' },
  { name: 'Soft Paper (#faf8f5)', bg: '#faf8f5' }
];

const paletteGrid = document.getElementById('palette-grid');
const bgColorWheel = document.getElementById('bg-color-wheel');

function applyTheme(bgHex) {
  state.bgColor = bgHex;
  const isDark = getContrastIsDark(bgHex);
  const root = document.documentElement.style;

  root.setProperty('--bg', bgHex);
  root.setProperty('--fg', isDark ? '#ffffff' : '#0b0b0e');
  root.setProperty('--surface', isDark ? 'rgba(20, 20, 26, 0.92)' : 'rgba(255, 255, 255, 0.94)');
  root.setProperty('--surface-solid', isDark ? '#181820' : '#ffffff');
  root.setProperty('--border', isDark ? '#ffffff' : '#0b0b0e');
  root.setProperty('--border-subtle', isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(11, 11, 14, 0.16)');
  root.setProperty('--muted', isDark ? '#a1a1aa' : '#3f3f46');
  root.setProperty('--grid', isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(11, 11, 14, 0.15)');
  root.setProperty('--hard-shadow', isDark ? '4px 4px 0px #f2cd5a' : '4px 4px 0px #0b0b0e');

  bgColorWheel.value = bgHex;
  renderConnections();
}

presets.forEach(p => {
  const btn = document.createElement('div');
  btn.className = 'swatch';
  btn.style.background = p.bg;
  btn.title = p.name;
  btn.onclick = () => applyTheme(p.bg);
  paletteGrid.appendChild(btn);
});
bgColorWheel.oninput = (e) => applyTheme(e.target.value);

// Set initial theme to Sky (#61a6f1)
applyTheme('#61a6f1');

// --- 4. EXPANDABLE GREEN PROGRESS PIE & WAVE EFFECT ---
const progressWidget = document.getElementById('progress-widget');
const progressToggle = document.getElementById('progress-toggle');
const pieCircle = document.getElementById('pie-circle');
const progressPct = document.getElementById('progress-pct');
const progressCount = document.getElementById('progress-count');
const drawerTaskList = document.getElementById('drawer-task-list');
const circumference = 113.1;

function triggerGreenWave() {
  progressWidget.classList.remove('wave-active');
  void progressWidget.offsetWidth;
  progressWidget.classList.add('wave-active');
}

progressToggle.onclick = () => {
  const isExpanding = !progressWidget.classList.contains('expanded');
  progressWidget.classList.toggle('expanded');
  if (isExpanding) {
    triggerGreenWave();
  }
};

function updateProgressUI(celebrate = false) {
  const total = state.nodes.length;
  const completed = state.nodes.filter(n => n.done).length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const offset = circumference - (pct / 100) * circumference;

  pieCircle.style.strokeDashoffset = offset;
  progressPct.textContent = `${pct}%`;
  progressCount.textContent = `${completed} / ${total} Completed`;

  drawerTaskList.innerHTML = '';
  state.nodes.forEach((node, idx) => {
    const row = document.createElement('div');
    row.className = 'drawer-task-item';
    row.innerHTML = `
      <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:210px;">
        <strong>#${idx + 1}</strong> ${node.title}
      </span>
      <span style="font-size:0.75rem; font-weight:800; color:${node.done ? '#16a34a' : '#ef4444'};">
        ${node.done ? 'DONE' : 'TODO'}
      </span>
    `;
    row.onclick = () => {
      focusOnNode(node.id);
    };
    drawerTaskList.appendChild(row);
  });

  if (celebrate) {
    triggerGreenWave();
    launchConfetti();
  }
}

// --- 5. CONFETTI BURST ---
const confettiCanvas = document.getElementById('confetti-canvas');
const ctx = confettiCanvas.getContext('2d');
let particles = [];

function resizeConfetti() {
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeConfetti);
resizeConfetti();

function launchConfetti() {
  const colors = ['#f2cd5a', '#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#16a34a'];
  for (let i = 0; i < 70; i++) {
    particles.push({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      vx: (Math.random() - 0.5) * 15,
      vy: (Math.random() - 0.7) * 15,
      size: Math.random() * 7 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1
    });
  }
  if (particles.length <= 70) animateConfetti();
}

function animateConfetti() {
  ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  particles.forEach((p, idx) => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.35;
    p.alpha -= 0.016;
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
    if (p.alpha <= 0) particles.splice(idx, 1);
  });
  if (particles.length > 0) requestAnimationFrame(animateConfetti);
}

// --- 6. BUTTON BINDINGS & BOOTSTRAP ---
document.getElementById('add-node-btn').onclick = () => {
  const paletteAccents = ['#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#f2cd5a'];
  const randomColor = paletteAccents[state.nodes.length % paletteAccents.length];
  const offset = (state.nodes.length % 6) * 28;
  state.nodes.push({
    id: state.nextId++,
    title: 'Add text on your own',
    x: (340 - state.view.panX) / state.view.scale + offset,
    y: (170 - state.view.panY) / state.view.scale + offset,
    color: randomColor,
    done: false
  });
  renderCanvas();
  updateProgressUI(false);
};

document.getElementById('reorder-btn').onclick = () => {
  reorderNodesLayout();
};

initCanvas((celebrate) => updateProgressUI(celebrate));
initAnimator();
renderCanvas();
updateProgressUI(false);