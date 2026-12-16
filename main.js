import { state, getContrastIsDark } from './state.js';
import { initCanvas, renderCanvas, renderConnections, reorderNodesLayout, focusOnNode } from './canvas.js';
import { initAnimator } from './animator.js';

// --- 1. FLIPBOOK GUIDE ---
const guidePages = [
  "1/4 • Click '+ Task' on the left panel to spawn minimalist task boxes.",
  "2/4 • Click any task text to rename it, and drag # onto # in the list to link nodes.",
  "3/4 • Press 'Animate' at the top to pulse completed (Green) vs remaining (Red) tasks.",
  "4/4 • Press 'Reorder' to untangle jumbled nodes, or click the Green Progress Pie!"
];
let currentPage = 0;

const welcomeText = document.getElementById('welcome-page-text');
const welcomeIndicator = document.getElementById('welcome-step-indicator');
const topGuideText = document.getElementById('guide-text');

function renderFlipbook() {
  welcomeText.textContent = guidePages[currentPage];
  welcomeIndicator.textContent = `${currentPage + 1} / ${guidePages.length}`;
  topGuideText.textContent = guidePages[currentPage];
}
renderFlipbook();

const prevPage = () => { currentPage = (currentPage - 1 + guidePages.length) % guidePages.length; renderFlipbook(); };
const nextPage = () => { currentPage = (currentPage + 1) % guidePages.length; renderFlipbook(); };

document.getElementById('welcome-prev').onclick = prevPage;
document.getElementById('welcome-next').onclick = nextPage;
document.getElementById('guide-prev').onclick = prevPage;
document.getElementById('guide-next').onclick = nextPage;
document.getElementById('start-btn').onclick = () => {
  document.getElementById('welcome-overlay').style.display = 'none';
};

// --- 2. PALETTES & COLOR WHEEL ---
const presets = [
  { name: 'Warm Paper', bg: '#f4f3ef' },
  { name: 'Obsidian Ink', bg: '#111113' },
  { name: 'Sandstone', bg: '#efe9dc' },
  { name: 'Sage Mist', bg: '#e8efe9' },
  { name: 'Midnight Slate', bg: '#0f172a' },
  { name: 'Soft Lilac', bg: '#f1eef8' },
  { name: 'Graphite', bg: '#1c1c1f' },
  { name: 'Rose Clay', bg: '#f7ecec' }
];

const paletteGrid = document.getElementById('palette-grid');
const bgColorWheel = document.getElementById('bg-color-wheel');

function applyTheme(bgHex) {
  state.bgColor = bgHex;
  const isDark = getContrastIsDark(bgHex);
  const root = document.documentElement.style;
  root.setProperty('--bg', bgHex);
  root.setProperty('--fg', isDark ? '#f4f4f5' : '#18181b');
  root.setProperty('--surface', isDark ? 'rgba(28, 28, 32, 0.88)' : 'rgba(255, 255, 255, 0.88)');
  root.setProperty('--surface-solid', isDark ? '#1c1c20' : '#ffffff');
  root.setProperty('--border', isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(24, 24, 27, 0.12)');
  root.setProperty('--muted', isDark ? '#a1a1aa' : '#71717a');
  root.setProperty('--grid', isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(24, 24, 27, 0.08)');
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

// --- 3. EXPANDABLE GREEN PROGRESS PIE & WAVE EFFECT ---
const progressWidget = document.getElementById('progress-widget');
const progressToggle = document.getElementById('progress-toggle');
const pieCircle = document.getElementById('pie-circle');
const progressPct = document.getElementById('progress-pct');
const progressCount = document.getElementById('progress-count');
const drawerTaskList = document.getElementById('drawer-task-list');
const circumference = 113.1; // 2 * PI * 18

function triggerGreenWave() {
  progressWidget.classList.remove('wave-active');
  void progressWidget.offsetWidth; // Force reflow so wave replays cleanly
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

  // Populate interactive task list inside the expanded progress dropdown
  drawerTaskList.innerHTML = '';
  state.nodes.forEach((node, idx) => {
    const row = document.createElement('div');
    row.className = 'drawer-task-item';
    row.innerHTML = `
      <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:210px;">
        <strong>#${idx + 1}</strong> ${node.title}
      </span>
      <span style="font-size:0.75rem; font-weight:700; color:${node.done ? '#16a34a' : '#ef4444'};">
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

// --- 4. CONFETTI BURST ---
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
  const colors = ['#16a34a', '#22c55e', '#4ade80', '#2563eb', '#f59e0b'];
  for (let i = 0; i < 65; i++) {
    particles.push({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.7) * 14,
      size: Math.random() * 6 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1
    });
  }
  if (particles.length <= 65) animateConfetti();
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

// --- 5. BUTTON BINDINGS & BOOTSTRAP ---
document.getElementById('add-node-btn').onclick = () => {
  const offset = (state.nodes.length % 6) * 28;
  state.nodes.push({
    id: state.nextId++,
    title: 'Add text on your own',
    x: (340 - state.view.panX) / state.view.scale + offset,
    y: (170 - state.view.panY) / state.view.scale + offset,
    color: '#2563eb',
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