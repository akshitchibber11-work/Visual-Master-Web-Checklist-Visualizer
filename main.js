import { state, STUDIO_PALETTES, getContrastIsDark } from './state.js';
import { initCanvas, renderCanvas, renderConnections, reorderNodesLayout, focusOnNode } from './canvas.js';
import { initAnimator } from './animator.js';
import { initWizard, openWizardModal } from './wizard.js';
import { initPomodoro } from './pomodoro.js';
import { initShareModal } from './share.js';

const heroOverlay = document.getElementById('hero-overlay');
const heroCards = document.querySelectorAll('.hero-node-card');

setTimeout(() => {
  heroCards.forEach((card, idx) => {
    setTimeout(() => { card.classList.add('opened'); }, idx * 320);
  });
}, 2000);

function closeHero() {
  heroOverlay.classList.add('closing');
  setTimeout(() => { heroOverlay.classList.add('hidden'); }, 400);
}

document.getElementById('start-btn').onclick = () => { closeHero(); openWizardModal(); };
document.getElementById('quick-blank-btn').onclick = () => { closeHero(); };
document.getElementById('open-wizard-btn').onclick = () => { openWizardModal(); };

const guideSteps = [
  { chip: 'STEP 1/4', chipBg: '#f2cd5a', chipFg: '#0b0b0e', html: 'Click <b>+ Task</b> or <b>Quick Setup</b> to spawn nodes.' },
  { chip: 'STEP 2/4', chipBg: '#ee6e78', chipFg: '#ffffff', html: 'Drag <b># onto #</b> in the Sequence list to link nodes.' },
  { chip: 'STEP 3/4', chipBg: '#f09bff', chipFg: '#0b0b0e', html: 'Use <b>Reorder ▾</b> for Grid, Circle, Rectangle, or Triangle.' },
  { chip: 'STEP 4/4', chipBg: '#61a6f1', chipFg: '#0b0b0e', html: 'Run the <b>Focus Timer</b> & click <b>Share</b> for your 9:16 story!' }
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

document.getElementById('guide-prev').onclick = () => { currentPage = (currentPage - 1 + guideSteps.length) % guideSteps.length; renderGuideBar(); };
document.getElementById('guide-next').onclick = () => { currentPage = (currentPage + 1) % guideSteps.length; renderGuideBar(); };

const paletteGrid = document.getElementById('palette-grid');
const bgColorWheel = document.getElementById('bg-color-wheel');

export function applyTheme(bgHex) {
  state.bgColor = bgHex;
  const isDark = getContrastIsDark(bgHex);
  const isJarvis = bgHex.toLowerCase() === '#060d1f';
  const root = document.documentElement.style;

  root.setProperty('--bg', bgHex);
  root.setProperty('--fg', isDark ? '#ffffff' : '#0b0b0e');
  root.setProperty('--surface', isJarvis ? 'rgba(10, 22, 48, 0.92)' : isDark ? 'rgba(20, 20, 26, 0.92)' : 'rgba(255, 255, 255, 0.94)');
  root.setProperty('--surface-solid', isJarvis ? '#0b1938' : isDark ? '#181820' : '#ffffff');
  root.setProperty('--border', isJarvis ? '#00e5ff' : isDark ? '#ffffff' : '#0b0b0e');
  root.setProperty('--border-subtle', isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(11, 11, 14, 0.16)');
  root.setProperty('--muted', isJarvis ? '#7dd3fc' : isDark ? '#a1a1aa' : '#3f3f46');
  root.setProperty('--grid', isJarvis ? 'rgba(0, 229, 255, 0.16)' : isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(11, 11, 14, 0.15)');
  root.setProperty('--hard-shadow', isJarvis ? '4px 4px 0px #00e5ff' : isDark ? '4px 4px 0px #f2cd5a' : '4px 4px 0px #0b0b0e');

  bgColorWheel.value = bgHex;
  renderConnections();
}

STUDIO_PALETTES.forEach(p => {
  const btn = document.createElement('div');
  btn.className = 'swatch';
  btn.style.background = p.bg;
  btn.title = `${p.label} (${p.bg})`;
  btn.onclick = () => applyTheme(p.bg);
  paletteGrid.appendChild(btn);
});
bgColorWheel.oninput = (e) => applyTheme(e.target.value);
applyTheme('#61a6f1');

const reorderMenuToggle = document.getElementById('reorder-menu-toggle');
const topologyMenu = document.getElementById('topology-menu');

document.getElementById('reorder-btn').onclick = () => { reorderNodesLayout(state.activeTopology); };
reorderMenuToggle.onclick = (e) => { e.stopPropagation(); topologyMenu.classList.toggle('hidden'); };

document.querySelectorAll('.topo-item').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.topo-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const topo = btn.dataset.topo;
    topologyMenu.classList.add('hidden');
    reorderNodesLayout(topo);
  };
});
window.addEventListener('click', () => { topologyMenu.classList.add('hidden'); });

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
  if (isExpanding) triggerGreenWave();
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
    row.onclick = () => focusOnNode(node.id);
    drawerTaskList.appendChild(row);
  });

  if (celebrate) {
    triggerGreenWave();
    launchConfetti();
  }
}

const confettiCanvas = document.getElementById('confetti-canvas');
const ctx = confettiCanvas.getContext('2d');
let particles = [];

function resizeConfetti() { confettiCanvas.width = window.innerWidth; confettiCanvas.height = window.innerHeight; }
window.addEventListener('resize', resizeConfetti);
resizeConfetti();

function launchConfetti() {
  const colors = ['#f2cd5a', '#00e5ff', '#ff6b9d', '#61a6f1', '#f09bff', '#16a34a'];
  for (let i = 0; i < 70; i++) {
    particles.push({ x: window.innerWidth / 2, y: window.innerHeight / 2, vx: (Math.random() - 0.5) * 15, vy: (Math.random() - 0.7) * 15, size: Math.random() * 7 + 4, color: colors[Math.floor(Math.random() * colors.length)], alpha: 1 });
  }
  if (particles.length <= 70) animateConfetti();
}

function animateConfetti() {
  ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  particles.forEach((p, idx) => {
    p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.alpha -= 0.016;
    ctx.globalAlpha = Math.max(0, p.alpha); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size);
    if (p.alpha <= 0) particles.splice(idx, 1);
  });
  if (particles.length > 0) requestAnimationFrame(animateConfetti);
}

document.getElementById('add-node-btn').onclick = () => {
  const paletteAccents = ['#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#f2cd5a'];
  const randomColor = paletteAccents[state.nodes.length % paletteAccents.length];
  const offset = (state.nodes.length % 6) * 28;
  state.nodes.push({ id: state.nextId++, title: 'Add text on your own', x: (340 - state.view.panX) / state.view.scale + offset, y: (170 - state.view.panY) / state.view.scale + offset, color: randomColor, done: false });
  renderCanvas();
  updateProgressUI(false);
};

initCanvas((celebrate) => updateProgressUI(celebrate));
initAnimator();
initWizard(applyTheme, updateProgressUI);
initPomodoro();
initShareModal();
renderCanvas();
updateProgressUI(false);