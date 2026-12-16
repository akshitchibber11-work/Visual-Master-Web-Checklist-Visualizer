import { state, STUDIO_PALETTES, getContrastIsDark } from './state.js';
import { initCanvas, renderCanvas, renderConnections, reorderNodesLayout, focusOnNode } from './canvas.js';
import { initAnimator } from './animator.js';
import { initWizard, openWizardModal } from './wizard.js';
import { initPomodoro } from './pomodoro.js';
import { initShareModal } from './share.js';
import { initVoiceModule, startVoiceMic } from './voice.js';

// --- 1. MASTER TOP-CENTER HUD DROPDOWN ---
const masterHudBtn = document.getElementById('master-hud-toggle');
const masterHudLabel = document.getElementById('master-hud-label');
const masterHudArrow = document.getElementById('master-hud-arrow');
const workspaceHud = document.getElementById('workspace-hud');

function setHudVisible(show) {
  if (show) {
    workspaceHud.classList.remove('hud-hidden');
    masterHudBtn.classList.add('open');
    masterHudLabel.textContent = 'Hide Controls';
    masterHudArrow.innerHTML = '&#9652;';
  } else {
    workspaceHud.classList.add('hud-hidden');
    masterHudBtn.classList.remove('open');
    masterHudLabel.textContent = 'Studio Controls';
    masterHudArrow.innerHTML = '&#9662;';
  }
}

masterHudBtn.onclick = () => {
  setHudVisible(workspaceHud.classList.contains('hud-hidden'));
};

// --- 2. VOICE VOCABULARY REFERENCE DROPDOWN ---
const vocabDrawer = document.getElementById('voice-vocab-drawer');
const vocabToggleBtn = document.getElementById('voice-vocab-toggle');
const vocabArrow = document.getElementById('vocab-arrow');

vocabToggleBtn.onclick = (e) => {
  e.stopPropagation();
  const isHidden = vocabDrawer.classList.toggle('hidden');
  vocabArrow.innerHTML = isHidden ? '&#9652;' : '&#9662;';
};

document.getElementById('vocab-close-btn').onclick = (e) => {
  e.stopPropagation();
  vocabDrawer.classList.add('hidden');
  vocabArrow.innerHTML = '&#9652;';
};

// --- 3. HERO 24 KINETIC ONE-LINERS (2s PER LINE) + UPPER-RIGHT SHARE ---
const heroOverlay = document.getElementById('hero-overlay');
const dynamicLineEl = document.getElementById('hero-dynamic-line');
const micDisclaimerModal = document.getElementById('mic-disclaimer-modal');
const tutorialPopup = document.getElementById('tutorial-popup');
let hasShownMicDisclaimer = false;
let hasShownTutorial = false;

const heroOneLiners = [
  'Control <span style="color:#4ade80;">everything</span> with your voice.',
  'Save <span style="color:#4ade80;">time.</span>',
  'Say <span style="color:#f2cd5a;">"Done wale dikhao"</span> or <span style="color:#00e5ff;">"To-do dikhao"</span> hands-free.',
  'Built for <span style="color:#00e5ff;">ADHD minds</span> that move fast.',
  'A visual superpower for <span style="color:#f09bff;">students &amp; exam prep.</span>',
  'Map <span style="color:#61a6f1;">code, games &amp; sprints</span> in seconds.',
  'Designed for <span style="color:#fdb256;">officials, leaders &amp; builders.</span>',
  'Pair tasks naturally: <span style="color:#4ade80;">"Maths and bread done."</span>',
  'Replace <span style="color:#ee6e78;">overthinking</span> with instant execution.',
  'Spot <span style="color:#ee6e78;">bottlenecks</span> in live red-and-green pulse.',
  'Zero bloat—<span style="color:#00e5ff;">lightning fast</span> on any device.',
  'Brain-dump <span style="color:#f2cd5a;">20 tasks</span> in a single comma-separated line.',
  'Say <span style="color:#4ade80;">"Timer chalao"</span> to launch focus blocks by voice.',
  'Attach <span style="color:#61a6f1;">tutorials &amp; docs</span> right inside your nodes.',
  'Untangle messy plans with <span style="color:#f09bff;">one-click topologies.</span>',
  'Feel the <span style="color:#4ade80;">dopamine rush</span> of every green milestone.',
  'Say <span style="color:#f2cd5a;">"Share and download"</span> for instant 9:16 stories.',
  'Never lose <span style="color:#00e5ff;">momentum</span> mid-project again.',
  'Clarity for <span style="color:#fdb256;">solo creators</span> &amp; late-night grinders.',
  'Switch between <span style="color:#f09bff;">12 studio themes</span> to match your vibe.',
  'Break <span style="color:#61a6f1;">impossible goals</span> into bite-sized wins.',
  'Stay <span style="color:#4ade80;">accountable</span> without heavy workspace clutter.',
  'Your <span style="color:#00e5ff;">voice-powered second brain</span> for daily execution.',
  'Stop planning in circles—<span style="color:#4ade80;">start shipping today.</span>'
];

let lineIndex = 0;
const tickerInterval = setInterval(() => {
  if (heroOverlay.classList.contains('hidden')) return;
  dynamicLineEl.classList.add('line-exit');
  setTimeout(() => {
    lineIndex = (lineIndex + 1) % heroOneLiners.length;
    dynamicLineEl.innerHTML = heroOneLiners[lineIndex];
    dynamicLineEl.classList.remove('line-exit');
    dynamicLineEl.classList.add('line-enter');
    void dynamicLineEl.offsetWidth;
    dynamicLineEl.classList.remove('line-enter');
  }, 240);
}, 2240);

const heroShareBtn = document.getElementById('hero-share-btn');
heroShareBtn.onclick = async () => {
  const shareUrl = window.location.href;
  const shareText = `Control everything with your voice! Restructure your life today with Visual Master — the zero-bloat visual node workspace & focus partner: ${shareUrl}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Visual Master — Voice-Powered Task Partner', text: shareText, url: shareUrl }); return; } catch (_) {}
  }
  try {
    await navigator.clipboard.writeText(shareText);
    heroShareBtn.textContent = '✓ Link Copied!';
    heroShareBtn.style.background = '#4ade80';
    setTimeout(() => { heroShareBtn.innerHTML = '&#8599; Share'; heroShareBtn.style.background = '#f2cd5a'; }, 2000);
  } catch (_) {
    prompt('Copy and share Visual Master:', shareText);
  }
};

function showStartupOnboarding() {
  if (!hasShownMicDisclaimer) {
    hasShownMicDisclaimer = true;
    micDisclaimerModal.classList.remove('hidden');
  } else if (!hasShownTutorial) {
    hasShownTutorial = true;
    tutorialPopup.classList.remove('hidden');
  }
}

function proceedFromMicDisclaimer(enableMic) {
  micDisclaimerModal.classList.add('hidden');
  if (enableMic) {
    startVoiceMic();
    setHudVisible(true);
  }
  if (!hasShownTutorial) {
    hasShownTutorial = true;
    tutorialPopup.classList.remove('hidden');
  }
}

document.getElementById('mic-disc-enable').onclick = () => proceedFromMicDisclaimer(true);
document.getElementById('mic-disc-skip').onclick = () => proceedFromMicDisclaimer(false);
document.getElementById('mic-disc-close').onclick = () => proceedFromMicDisclaimer(false);

function closeHero(openWizardAfter = false) {
  clearInterval(tickerInterval);
  heroOverlay.classList.add('closing');
  setTimeout(() => {
    heroOverlay.classList.add('hidden');
    if (openWizardAfter) {
      openWizardModal();
    } else {
      showStartupOnboarding();
    }
  }, 380);
}

document.getElementById('start-btn').onclick = () => closeHero(true);
document.getElementById('quick-blank-btn').onclick = () => closeHero(false);
document.getElementById('open-wizard-btn').onclick = () => openWizardModal();

document.getElementById('tut-close-btn').onclick = () => tutorialPopup.classList.add('hidden');
document.getElementById('tut-got-it-btn').onclick = () => tutorialPopup.classList.add('hidden');
document.getElementById('open-tut-btn').onclick = () => tutorialPopup.classList.remove('hidden');

// --- 4. TOP TUTORIAL PILL ---
const guideSteps = [
  { chip: 'STEP 1/5', chipBg: '#f2cd5a', chipFg: '#0b0b0e', html: 'Click <b>+ Task</b> or <b>+ Add Link</b> to spawn nodes.' },
  { chip: 'STEP 2/5', chipBg: '#4ade80', chipFg: '#0b0b0e', html: 'Toggle <b>Mic ON</b> &amp; open <b>Voice Words &amp; Usage &#9652;</b> for EN + Hinglish commands.' },
  { chip: 'STEP 3/5', chipBg: '#ee6e78', chipFg: '#ffffff', html: 'Click <b>&#128465;</b> in the left Sequence list to delete &amp; auto-bridge.' },
  { chip: 'STEP 4/5', chipBg: '#f09bff', chipFg: '#0b0b0e', html: 'Say <i>"Add on batch list"</i> or <i>"Rewrite batch list"</i> anytime.' },
  { chip: 'STEP 5/5', chipBg: '#61a6f1', chipFg: '#0b0b0e', html: 'Say <i>"Share and download"</i> for instant 9:16 Instagram/WhatsApp stories!' }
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

// --- 5. 12 STUDIO PALETTES + COLOR WHEEL ---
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

// --- 6. REORDER SPLIT DROPDOWN ---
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
window.addEventListener('click', () => {
  topologyMenu.classList.add('hidden');
});

// --- 7. EXPANDABLE GREEN PROGRESS PIE, FILTER TABS & WAVE EFFECT ---
const progressWidget = document.getElementById('progress-widget');
const progressToggle = document.getElementById('progress-toggle');
const pieCircle = document.getElementById('pie-circle');
const progressPct = document.getElementById('progress-pct');
const progressCount = document.getElementById('progress-count');
const drawerTaskList = document.getElementById('drawer-task-list');
const circumference = 113.1;
let currentDrawerFilter = 'all';

function triggerGreenWave() {
  progressWidget.classList.remove('wave-active');
  void progressWidget.offsetWidth;
  progressWidget.classList.add('wave-active');
}

function setDrawerFilter(filter) {
  currentDrawerFilter = filter;
  document.querySelectorAll('.drawer-filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.filter === filter);
  });
  updateProgressUI(false);
}

document.querySelectorAll('.drawer-filter-btn').forEach(btn => {
  btn.onclick = (e) => {
    e.stopPropagation();
    setDrawerFilter(btn.dataset.filter);
  };
});

window._openProgressWithFilter = (filter = 'all') => {
  const wasCollapsed = !progressWidget.classList.contains('expanded');
  progressWidget.classList.add('expanded');
  setDrawerFilter(filter);
  if (wasCollapsed) triggerGreenWave();
};

progressToggle.onclick = () => {
  const isExpanding = !progressWidget.classList.contains('expanded');
  progressWidget.classList.toggle('expanded');
  if (isExpanding) {
    setDrawerFilter('all');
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
  const indexedNodes = state.nodes.map((node, idx) => ({ node, idx }));
  const filtered = indexedNodes.filter(({ node }) => {
    if (currentDrawerFilter === 'done') return node.done;
    if (currentDrawerFilter === 'todo') return !node.done;
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-size:0.76rem; color:var(--muted); text-align:center; padding:10px 0; font-weight:700;';
    empty.textContent = currentDrawerFilter === 'done' ? 'No tasks completed yet.' : 'All tasks completed!';
    drawerTaskList.appendChild(empty);
  } else {
    filtered.forEach(({ node, idx }) => {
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
  }

  if (celebrate) {
    triggerGreenWave();
    launchConfetti();
  }
}

// --- 8. CONFETTI BURST ---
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

// --- 9. + TASK & + ADD LINK BUTTONS ---
document.getElementById('add-node-btn').onclick = () => {
  const paletteAccents = ['#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#f2cd5a'];
  const randomColor = paletteAccents[state.nodes.length % paletteAccents.length];
  const offset = (state.nodes.length % 6) * 28;
  state.nodes.push({ id: state.nextId++, title: 'Add text on your own', x: (340 - state.view.panX) / state.view.scale + offset, y: (170 - state.view.panY) / state.view.scale + offset, color: randomColor, done: false });
  renderCanvas();
  updateProgressUI(false);
};

document.getElementById('add-link-btn').onclick = () => {
  const offset = (state.nodes.length % 6) * 28;
  state.nodes.push({ id: state.nextId++, title: 'Tutorial', url: '', isLink: true, linkOpen: true, x: (360 - state.view.panX) / state.view.scale + offset, y: (190 - state.view.panY) / state.view.scale + offset, color: '#61a6f1', done: false });
  renderCanvas();
  updateProgressUI(false);
};

// --- 10. BATCH LIST DROPDOWN ---
const batchWidget = document.getElementById('batch-widget');
const batchToggle = document.getElementById('batch-toggle');
const batchTextarea = document.getElementById('batch-textarea');
const batchApplyBtn = document.getElementById('batch-apply-btn');
let batchMode = 'addon';

batchToggle.onclick = () => { batchWidget.classList.toggle('collapsed'); };

document.querySelectorAll('.batch-tab').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('.batch-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    batchMode = tab.dataset.mode;
    batchApplyBtn.textContent = batchMode === 'addon' ? 'Append to Last Node →' : 'Overwrite Canvas Nodes →';
    batchApplyBtn.style.background = batchMode === 'addon' ? '#16a34a' : '#ee6e78';
  };
});

batchApplyBtn.onclick = () => {
  const items = batchTextarea.value.split(',').map(t => t.trim()).filter(Boolean);
  if (items.length === 0) return;
  const paletteAccents = ['#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#f2cd5a'];

  if (batchMode === 'rewrite') {
    state.nodes = [];
    state.connections = [];
    state.nextId = 1;
    items.forEach((title, idx) => {
      const id = state.nextId++;
      state.nodes.push({ id, title, x: 300 + idx * 240, y: 180, color: paletteAccents[idx % paletteAccents.length], done: false });
      if (idx > 0) state.connections.push({ from: id - 1, to: id });
    });
  } else {
    let prevNode = state.nodes.length > 0 ? state.nodes[state.nodes.length - 1] : null;
    items.forEach((title, idx) => {
      const id = state.nextId++;
      const startX = prevNode ? prevNode.x + 240 : 320;
      const startY = prevNode ? prevNode.y : 180;
      const newNode = { id, title, x: startX, y: startY, color: paletteAccents[(state.nodes.length + idx) % paletteAccents.length], done: false };
      state.nodes.push(newNode);
      if (prevNode) state.connections.push({ from: prevNode.id, to: newNode.id });
      prevNode = newNode;
    });
  }

  batchTextarea.value = '';
  renderCanvas();
  reorderNodesLayout(state.activeTopology);
  updateProgressUI(false);
};

// --- 11. BOOTSTRAP ---
initCanvas((celebrate) => updateProgressUI(celebrate));
initAnimator();
initWizard(applyTheme, (celebrate) => {
  updateProgressUI(celebrate);
  showStartupOnboarding();
});
initPomodoro();
initShareModal();
initVoiceModule((celebrate) => updateProgressUI(celebrate));
renderCanvas();
updateProgressUI(false);