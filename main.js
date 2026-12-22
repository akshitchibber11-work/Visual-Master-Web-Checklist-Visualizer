import { inject } from '@vercel/analytics';
inject();

import { state, STUDIO_PALETTES, getContrastIsDark } from './state.js';
import {
  initCanvas,
  renderCanvas,
  renderConnections,
  reorderNodesLayout,
  focusOnNode,
  connectNodeIds,
  createNewGroup,
  deleteAllCanvasTasks,
  pushHistorySnapshot,
  undoCanvasAction,
  redoCanvasAction,
  startGroupAwareAnimation,
  stopGroupAwareAnimation
} from './canvas.js';
import { initWizard, openWizardModal } from './wizard.js';
import { initPomodoro } from './pomodoro.js';
import { initShareModal } from './share.js';
import { initVoiceModule, startVoiceMic } from './voice.js';

const masterHudBtn = document.getElementById('master-hud-toggle');
const workspaceHud = document.getElementById('workspace-hud');

function clearSoloFlags() {
  document.querySelectorAll('.hud-panel.solo-visible').forEach(el => el.classList.remove('solo-visible'));
}

function setHudVisible(show) {
  clearSoloFlags();
  if (!workspaceHud || !masterHudBtn) return;
  if (show) {
    workspaceHud.classList.remove('hud-hidden');
    masterHudBtn.classList.add('hidden');
  } else {
    workspaceHud.classList.add('hud-hidden');
    masterHudBtn.classList.remove('hidden');
  }
}
window._setHudVisible = setHudVisible;

window._showSoloPanel = (panelName) => {
  if (!workspaceHud || !workspaceHud.classList.contains('hud-hidden')) return;
  document.querySelectorAll(`.hud-panel[data-panel="${panelName}"]`).forEach(el => {
    el.classList.add('solo-visible');
  });
};

if (masterHudBtn) masterHudBtn.onclick = () => setHudVisible(true);
document.getElementById('top-hide-hud-btn')?.addEventListener('click', () => setHudVisible(false));

// Zoom bar sync
const zoomRulerPct = document.getElementById('zoom-ruler-pct');
window._syncZoomBar = (scale) => {
  if (zoomRulerPct) zoomRulerPct.textContent = `${Math.round(scale * 100)}%`;
};

// Timer helper for voice commands ("focus timer 50 minutes")
window._setPomodoroMinutesAndStart = (mins) => {
  const presetBtn = document.querySelector(`.pomo-preset-btn[data-mins="${mins}"]`);
  if (presetBtn) {
    presetBtn.click();
  } else {
    const displayEl = document.getElementById('pomo-display');
    if (displayEl) {
      const mm = String(Math.max(1, mins)).padStart(2, '0');
      displayEl.textContent = `${mm}:00`;
    }
  }
  const startBtn = document.getElementById('pomo-start-btn');
  if (startBtn && startBtn.textContent === 'Start') startBtn.click();
};

// Animate toggle button using group-chained sequence
const animToggleBtn = document.getElementById('anim-toggle-btn');
if (animToggleBtn) {
  animToggleBtn.onclick = () => {
    if (animToggleBtn.classList.contains('playing')) {
      stopGroupAwareAnimation();
    } else {
      startGroupAwareAnimation(null);
    }
  };
}
window._reorderLayout = (topo) => reorderNodesLayout(topo);

// Creation Bar Staging
const creationBarWidget = document.getElementById('creation-bar-widget');
const creationBarToggle = document.getElementById('creation-bar-toggle');
const scManualInput = document.getElementById('sc-manual-input');
const scTargetTag = document.getElementById('sc-target-tag');
const scFlowchartBox = document.getElementById('sc-flowchart-box');
const vcreateModal = document.getElementById('voice-create-modal');

let stagedItems = [];
let stagedGroupId = null;
let pendingDeleteAll = false;

function renderCreationBarFlowchart() {
  if (!scTargetTag || !scFlowchartBox) return;

  if (pendingDeleteAll) {
    scTargetTag.textContent = `⚠️ CONFIRMATION REQUIRED (${state.nodes.length} TASKS)`;
    scTargetTag.style.borderColor = '#ef4444';
    scTargetTag.style.color = '#ef4444';
    scFlowchartBox.innerHTML = `<div class="sc-delete-warning">Delete ALL <strong>${state.nodes.length}</strong> tasks, groups &amp; connections on canvas?<br>Say <strong>"Approve"</strong> to wipe or <strong>"Deny"</strong> to keep.</div>`;
    return;
  }

  scTargetTag.style.color = '#2563eb';
  const grp = stagedGroupId ? state.groups.find(g => g.id === stagedGroupId) : null;
  if (grp) {
    scTargetTag.textContent = `Target: ${grp.name}`;
    scTargetTag.style.borderColor = grp.color;
  } else if (stagedGroupId) {
    scTargetTag.textContent = `Target: Group ${stagedGroupId} (Auto-Create)`;
  } else {
    scTargetTag.textContent = 'Target: Main Sequence';
  }

  scFlowchartBox.innerHTML = '';
  if (stagedItems.length === 0) {
    scFlowchartBox.innerHTML = '<div class="sc-empty-state">Speak a task command or type above to preview your flowchart...</div>';
    return;
  }

  stagedItems.forEach((title, idx) => {
    const nodeEl = document.createElement('div');
    nodeEl.className = 'sc-flow-node';
    nodeEl.innerHTML = `
      <span class="sc-flow-num">#${state.nodes.length + idx + 1}</span>
      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${title}</span>
    `;
    scFlowchartBox.appendChild(nodeEl);

    if (idx < stagedItems.length - 1) {
      const arrow = document.createElement('div');
      arrow.className = 'sc-flow-arrow';
      arrow.textContent = '↓';
      scFlowchartBox.appendChild(arrow);
    }
  });
}

function openCreationBar() {
  creationBarWidget?.classList.remove('collapsed');
  renderCreationBarFlowchart();
}
window._openCreationBar = openCreationBar;

window._stageDeleteAllConfirmation = () => {
  pendingDeleteAll = true;
  stagedItems = [];
  stagedGroupId = null;
  if (scManualInput) scManualInput.value = 'Delete all tasks';
  openCreationBar();
};

window._stageCreationBarTasks = (items, targetGroupId = null, rawHeard = '') => {
  pendingDeleteAll = false;
  stagedItems = items;
  stagedGroupId = targetGroupId;
  if (scManualInput) scManualInput.value = rawHeard || items.join(', ');
  openCreationBar();
};

function clearAndMinimizeCreationBar() {
  pendingDeleteAll = false;
  stagedItems = [];
  stagedGroupId = null;
  if (scManualInput) scManualInput.value = '';
  renderCreationBarFlowchart();
  creationBarWidget?.classList.add('collapsed');
}

window._denyCreationBar = () => {
  clearAndMinimizeCreationBar();
  vcreateModal?.classList.add('hidden');
};

function approveCreationBarStaging() {
  if (pendingDeleteAll) {
    deleteAllCanvasTasks();
    clearAndMinimizeCreationBar();
    return;
  }
  if (stagedItems.length === 0) {
    creationBarWidget?.classList.add('collapsed');
    return;
  }
  let targetGrp = null;
  if (stagedGroupId) {
    targetGrp = state.groups.find(g => g.id === stagedGroupId) || createNewGroup(stagedGroupId);
  }
  addItemsToTarget(targetGrp ? targetGrp.id : null, stagedItems);
  clearAndMinimizeCreationBar();
  vcreateModal?.classList.add('hidden');
}
window._approveCreationBar = approveCreationBarStaging;

if (creationBarToggle) {
  creationBarToggle.onclick = () => {
    creationBarWidget?.classList.toggle('collapsed');
    if (!creationBarWidget?.classList.contains('collapsed')) renderCreationBarFlowchart();
  };
}

if (scManualInput) {
  scManualInput.addEventListener('input', () => {
    stagedItems = scManualInput.value.split(',').map(t => t.trim()).filter(Boolean);
    renderCreationBarFlowchart();
  });
}

document.getElementById('sc-deny-btn')?.addEventListener('click', clearAndMinimizeCreationBar);
document.getElementById('sc-approve-btn')?.addEventListener('click', approveCreationBarStaging);
document.getElementById('vcreate-close-btn')?.addEventListener('click', () => {
  vcreateModal?.classList.add('hidden');
  if (stagedItems.length === 0) creationBarWidget?.classList.add('collapsed');
});

// Group Manager Dropdown
const groupToggleBtn = document.getElementById('group-dropdown-toggle');
const groupManagerBox = document.getElementById('group-manager-box');
const groupSelect = document.getElementById('group-select');
const groupTasksInput = document.getElementById('group-tasks-input');

function refreshGroupDropdown() {
  if (!groupSelect) return;
  groupSelect.innerHTML = '';
  if (state.groups.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No groups yet';
    groupSelect.appendChild(opt);
    return;
  }
  state.groups.forEach(g => {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.name;
    if (g.id === state.selectedGroupId) opt.selected = true;
    groupSelect.appendChild(opt);
  });
}
window._refreshGroupDropdown = refreshGroupDropdown;
refreshGroupDropdown();

if (groupToggleBtn) {
  groupToggleBtn.onclick = () => {
    groupManagerBox?.classList.toggle('hidden');
    refreshGroupDropdown();
  };
}

if (groupSelect) {
  groupSelect.onchange = () => {
    state.selectedGroupId = groupSelect.value ? parseInt(groupSelect.value, 10) : null;
  };
}

document.getElementById('create-group-btn')?.addEventListener('click', () => createNewGroup());

document.getElementById('undo-action-btn')?.addEventListener('click', () => undoCanvasAction());
document.getElementById('redo-action-btn')?.addEventListener('click', () => redoCanvasAction());

window.addEventListener('keydown', (e) => {
  const active = document.activeElement;
  const isEditingText = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
  if (isEditingText) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault();
    undoCanvasAction();
  } else if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.shiftKey)) {
    e.preventDefault();
    redoCanvasAction();
  }
});

function addItemsToTarget(groupId, titles) {
  pushHistorySnapshot();
  const grp = groupId ? state.groups.find(g => g.id === groupId) : null;
  const matchingPool = state.nodes.filter(n => (n.groupId || null) === (grp ? grp.id : null));
  let prevNode = matchingPool.length > 0 ? matchingPool[matchingPool.length - 1] : null;
  const paletteAccents = ['#737fcc', '#ee6e78', '#61a6f1', '#fdb256', '#f09bff', '#f2cd5a'];

  titles.forEach((title, idx) => {
    const id = state.nextId++;
    const baseY = grp ? -120 + (grp.id - 1) * 185 : -42;
    const baseX = prevNode ? prevNode.x + 240 : -230;
    const newNode = {
      id,
      groupId: grp ? grp.id : null,
      title,
      x: baseX,
      y: prevNode ? prevNode.y : baseY,
      color: paletteAccents[(state.nodes.length + idx) % paletteAccents.length],
      done: false
    };
    state.nodes.push(newNode);
    if (prevNode) connectNodeIds(prevNode.id, newNode.id);
    prevNode = newNode;
  });

  renderCanvas();
  reorderNodesLayout(state.activeTopology);
  updateProgressUI(false);
}

window._addTaskToGroup = (groupId) => {
  state.selectedGroupId = groupId;
  refreshGroupDropdown();
  addItemsToTarget(groupId, ['Add text on your own']);
};

document.getElementById('group-add-tasks-btn')?.addEventListener('click', () => {
  if (!groupTasksInput) return;
  const items = groupTasksInput.value.split(',').map(t => t.trim()).filter(Boolean);
  if (items.length === 0) return;
  const targetGrp = state.selectedGroupId ? state.groups.find(g => g.id === state.selectedGroupId) : createNewGroup(1);
  addItemsToTarget(targetGrp.id, items);
  groupTasksInput.value = '';
});

const vocabDrawer = document.getElementById('voice-vocab-drawer');
const vocabToggleBtn = document.getElementById('voice-vocab-toggle');
const vocabArrow = document.getElementById('vocab-arrow');

if (vocabToggleBtn) {
  vocabToggleBtn.onclick = (e) => {
    e.stopPropagation();
    const isHidden = vocabDrawer?.classList.toggle('hidden');
    if (vocabArrow) vocabArrow.innerHTML = isHidden ? '&#9652;' : '&#9662;';
  };
}

document.getElementById('vocab-close-btn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  vocabDrawer?.classList.add('hidden');
  if (vocabArrow) vocabArrow.innerHTML = '&#9652;';
});

const heroOverlay = document.getElementById('hero-overlay');
const dynamicLineEl = document.getElementById('hero-dynamic-line');
const micDisclaimerModal = document.getElementById('mic-disclaimer-modal');
const tutorialPopup = document.getElementById('tutorial-popup');
let hasShownMicDisclaimer = false;
let hasShownTutorial = false;

const heroOneLiners = [
  'Save <span style="color:#4ade80;">time.</span>',
  'Never lose your <span style="color:#f2cd5a;">progress</span>—download <span style="color:#00e5ff;">images</span> anytime.',
  'Control <span style="color:#4ade80;">everything</span> with your voice.',
  'Say <span style="color:#f2cd5a;">"Zoom out 50%"</span> or <span style="color:#00e5ff;">"Show group 1."</span>',
  'Built for <span style="color:#00e5ff;">ADHD minds</span> that move fast.',
  'Say <span style="color:#f2cd5a;">"Create task banana"</span> then <span style="color:#00e5ff;">"Approve"</span> or <span style="color:#ee6e78;">"Deny."</span>',
  'Map <span style="color:#61a6f1;">code, games &amp; sprints</span> in seconds.',
  'Designed for <span style="color:#fdb256;">officials, leaders &amp; builders.</span>',
  'Reveal panels solo: <span style="color:#4ade80;">"Show progress bar"</span> or <span style="color:#f09bff;">"Show focus timer."</span>',
  'Replace <span style="color:#ee6e78;">overthinking</span> with instant execution.',
  'Say <span style="color:#00e5ff;">"Switch to color 3"</span> to change themes hands-free.',
  'Zero bloat—<span style="color:#00e5ff;">lightning fast</span> on any device.',
  'Export your <span style="color:#f2cd5a;">full canvas map PNG</span> with a single word: <span style="color:#4ade80;">"Map."</span>',
  'Say <span style="color:#4ade80;">"Focus timer 50 minutes"</span> to start a deep session.',
  'Attach <span style="color:#61a6f1;">tutorials &amp; docs</span> right inside your nodes.',
  'Untangle messy plans with <span style="color:#f09bff;">Expand &amp; Contract.</span>',
  'Feel the <span style="color:#4ade80;">dopamine rush</span> of every green milestone.',
  'Say <span style="color:#f2cd5a;">"Download result"</span> for instant 9:16 stories.',
  'Never lose <span style="color:#00e5ff;">momentum</span> mid-project again.',
  'Clarity for <span style="color:#fdb256;">solo creators</span> &amp; late-night grinders.',
  'Switch between <span style="color:#f09bff;">12 studio themes</span> to match your vibe.',
  'Break <span style="color:#61a6f1;">impossible goals</span> into bite-sized wins.',
  'Stay <span style="color:#4ade80;">accountable</span> without heavy workspace clutter.',
  'Stop planning in circles—<span style="color:#4ade80;">start shipping today.</span>'
];

let lineIndex = 0;
if (dynamicLineEl) dynamicLineEl.innerHTML = heroOneLiners[0];

const tickerInterval = setInterval(() => {
  if (!heroOverlay || heroOverlay.classList.contains('hidden') || !dynamicLineEl) return;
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
if (heroShareBtn) {
  heroShareBtn.onclick = async () => {
    const shareUrl = 'https://clearmylistyaar.vercel.app';
    const shareText = `Control everything with your voice! Restructure your life today with Clear My List Yaar: ${shareUrl}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Clear My List Yaar', text: shareText, url: shareUrl }); return; } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(shareText);
      heroShareBtn.textContent = '✓ Link Copied!';
      heroShareBtn.style.background = '#4ade80';
      setTimeout(() => { heroShareBtn.innerHTML = '&#8599; Share'; heroShareBtn.style.background = '#f2cd5a'; }, 2000);
    } catch (_) {}
  };
}

function showStartupOnboarding() {
  if (!hasShownMicDisclaimer && micDisclaimerModal) {
    hasShownMicDisclaimer = true;
    micDisclaimerModal.classList.remove('hidden');
  } else if (!hasShownTutorial && tutorialPopup) {
    hasShownTutorial = true;
    tutorialPopup.classList.remove('hidden');
  }
}

function proceedFromMicDisclaimer(enableMic) {
  micDisclaimerModal?.classList.add('hidden');
  if (enableMic) {
    startVoiceMic();
    window._showSoloPanel?.('voice');
  }
  if (!hasShownTutorial && tutorialPopup) {
    hasShownTutorial = true;
    tutorialPopup.classList.remove('hidden');
  }
}

document.getElementById('mic-disc-enable')?.addEventListener('click', () => proceedFromMicDisclaimer(true));
document.getElementById('mic-disc-skip')?.addEventListener('click', () => proceedFromMicDisclaimer(false));
document.getElementById('mic-disc-close')?.addEventListener('click', () => proceedFromMicDisclaimer(false));

function closeHero(openWizardAfter = false) {
  clearInterval(tickerInterval);
  if (!heroOverlay) return;
  heroOverlay.classList.add('closing');
  setTimeout(() => {
    heroOverlay.classList.add('hidden');
    if (openWizardAfter) openWizardModal();
    else showStartupOnboarding();
  }, 380);
}

document.getElementById('start-btn')?.addEventListener('click', () => closeHero(true));
document.getElementById('quick-blank-btn')?.addEventListener('click', () => closeHero(false));
document.getElementById('open-wizard-btn')?.addEventListener('click', () => openWizardModal());

document.getElementById('tut-close-btn')?.addEventListener('click', () => tutorialPopup?.classList.add('hidden'));
document.getElementById('tut-got-it-btn')?.addEventListener('click', () => tutorialPopup?.classList.add('hidden'));
document.getElementById('open-tut-btn')?.addEventListener('click', () => tutorialPopup?.classList.remove('hidden'));

const guidePill = document.getElementById('guide-pill');
document.getElementById('close-guide-pill-btn')?.addEventListener('click', () => {
  guidePill?.classList.add('hidden');
});

const guideSteps = [
  { chip: 'STEP 1/6', chipBg: '#f2cd5a', chipFg: '#0b0b0e', html: 'Say <i>"Zoom out 50%"</i> or <i>"Show group 1"</i>.' },
  { chip: 'STEP 2/6', chipBg: '#4ade80', chipFg: '#0b0b0e', html: 'Say <i>"Create task banana"</i> then <i>"Approve"</i> or <i>"Deny"</i>.' },
  { chip: 'STEP 3/6', chipBg: '#ee6e78', chipFg: '#ffffff', html: 'Say <i>"Animate group 1"</i> or <i>"Focus timer 50 minutes"</i>.' },
  { chip: 'STEP 4/6', chipBg: '#f09bff', chipFg: '#0b0b0e', html: 'Say <i>"Share"</i> then <i>"Download result"</i> or <i>"Map"</i>.' },
  { chip: 'STEP 5/6', chipBg: '#61a6f1', chipFg: '#0b0b0e', html: 'Say <i>"Expand"</i> or <i>"Contract"</i> to spread or pack your workspace.' },
  { chip: 'STEP 6/6', chipBg: '#fdb256', chipFg: '#0b0b0e', html: 'Say <i>"Recenter everything"</i> or <i>"Undo"</i> / <i>"Redo"</i>.' }
];
let currentPage = 0;

const guideChip = document.getElementById('guide-chip');
const topGuideText = document.getElementById('guide-text');

function renderGuideBar() {
  if (!guideChip || !topGuideText) return;
  const step = guideSteps[currentPage];
  guideChip.textContent = step.chip;
  guideChip.style.backgroundColor = step.chipBg;
  guideChip.style.color = step.chipFg;
  topGuideText.innerHTML = step.html;
}
renderGuideBar();

document.getElementById('guide-prev')?.addEventListener('click', () => {
  currentPage = (currentPage - 1 + guideSteps.length) % guideSteps.length;
  renderGuideBar();
});
document.getElementById('guide-next')?.addEventListener('click', () => {
  currentPage = (currentPage + 1) % guideSteps.length;
  renderGuideBar();
});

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

  if (bgColorWheel) bgColorWheel.value = bgHex;
  renderConnections();
}
window._applyTheme = applyTheme;

if (paletteGrid) {
  STUDIO_PALETTES.forEach((p, idx) => {
    const btn = document.createElement('div');
    btn.className = 'swatch';
    btn.style.background = p.bg;
    btn.title = `#${idx + 1} ${p.label} (${p.bg})`;
    btn.onclick = () => applyTheme(p.bg);
    paletteGrid.appendChild(btn);
  });
}
if (bgColorWheel) bgColorWheel.oninput = (e) => applyTheme(e.target.value);
applyTheme('#61a6f1');

const reorderMenuToggle = document.getElementById('reorder-menu-toggle');
const topologyMenu = document.getElementById('topology-menu');

document.getElementById('reorder-btn')?.addEventListener('click', () => reorderNodesLayout(state.activeTopology));
if (reorderMenuToggle) {
  reorderMenuToggle.onclick = (e) => {
    e.stopPropagation();
    topologyMenu?.classList.toggle('hidden');
  };
}
document.querySelectorAll('.topo-item').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.topo-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const topo = btn.dataset.topo;
    topologyMenu?.classList.add('hidden');
    reorderNodesLayout(topo);
  };
});
window.addEventListener('click', () => topologyMenu?.classList.add('hidden'));

const progressWidget = document.getElementById('progress-widget');
const progressToggle = document.getElementById('progress-toggle');
const pieCircle = document.getElementById('pie-circle');
const progressPct = document.getElementById('progress-pct');
const progressCount = document.getElementById('progress-count');
const drawerTaskList = document.getElementById('drawer-task-list');
const circumference = 113.1;
let currentDrawerFilter = 'all';

function triggerGreenWave() {
  if (!progressWidget) return;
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
  if (!progressWidget) return;
  const wasCollapsed = !progressWidget.classList.contains('expanded');
  progressWidget.classList.add('expanded');
  setDrawerFilter(filter);
  if (wasCollapsed) triggerGreenWave();
};

if (progressToggle) {
  progressToggle.onclick = () => {
    if (!progressWidget) return;
    const isExpanding = !progressWidget.classList.contains('expanded');
    progressWidget.classList.toggle('expanded');
    if (isExpanding) {
      setDrawerFilter('all');
      triggerGreenWave();
    }
  };
}

function updateProgressUI(celebrate = false) {
  const total = state.nodes.length;
  const completed = state.nodes.filter(n => n.done).length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const offset = circumference - (pct / 100) * circumference;

  if (pieCircle) pieCircle.style.strokeDashoffset = offset;
  if (progressPct) progressPct.textContent = `${pct}%`;
  if (progressCount) progressCount.textContent = `${completed} / ${total} Completed`;

  if (drawerTaskList) {
    drawerTaskList.innerHTML = '';
    const filtered = state.nodes
      .map((node, idx) => ({ node, idx }))
      .filter(({ node }) => currentDrawerFilter === 'done' ? node.done : currentDrawerFilter === 'todo' ? !node.done : true);

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:0.76rem; color:var(--muted); text-align:center; padding:10px 0; font-weight:700;';
      empty.textContent = currentDrawerFilter === 'done' ? 'No task completed yet.' : 'All completed!';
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
  }

  if (celebrate) {
    triggerGreenWave();
    launchConfetti();
  }
}

const confettiCanvas = document.getElementById('confetti-canvas');
const ctx = confettiCanvas?.getContext('2d');
let particles = [];

function resizeConfetti() {
  if (!confettiCanvas) return;
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeConfetti);
resizeConfetti();

function launchConfetti() {
  if (!ctx) return;
  const colors = ['#f2cd5a', '#00e5ff', '#ff6b9d', '#61a6f1', '#f09bff', '#16a34a'];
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
  if (!ctx) return;
  ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  particles.forEach((p, idx) => {
    p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.alpha -= 0.016;
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
    if (p.alpha <= 0) particles.splice(idx, 1);
  });
  if (particles.length > 0) requestAnimationFrame(animateConfetti);
}

document.getElementById('add-node-btn')?.addEventListener('click', () => addItemsToTarget(null, ['Add text on your own']));

document.getElementById('add-link-btn')?.addEventListener('click', () => {
  pushHistorySnapshot();
  const matchingPool = state.nodes.filter(n => !n.groupId);
  const prevNode = matchingPool.length > 0 ? matchingPool[matchingPool.length - 1] : null;
  const offset = (state.nodes.length % 6) * 28;
  const newNode = {
    id: state.nextId++,
    groupId: null,
    title: 'Tutorial',
    url: '',
    isLink: true,
    linkOpen: true,
    x: (360 - state.view.panX) / state.view.scale + offset,
    y: (190 - state.view.panY) / state.view.scale + offset,
    color: '#61a6f1',
    done: false
  };
  state.nodes.push(newNode);
  if (prevNode) connectNodeIds(prevNode.id, newNode.id);
  renderCanvas();
  updateProgressUI(false);
});

const chaiJarTrigger = document.getElementById('chai-jar-trigger');
const jarModal = document.getElementById('jar-modal');
const jarModalLid = document.getElementById('jar-modal-lid');
const closeJarLidBtn = document.getElementById('close-jar-lid-btn');

if (chaiJarTrigger && jarModal) {
  chaiJarTrigger.onclick = () => {
    chaiJarTrigger.classList.add('jar-hidden-dock');
    jarModalLid?.classList.remove('lid-closed');
    jarModal.classList.remove('hidden');
  };
}

if (closeJarLidBtn && jarModal) {
  closeJarLidBtn.onclick = () => {
    jarModalLid?.classList.add('lid-closed');
    setTimeout(() => {
      jarModal.classList.add('hidden');
      chaiJarTrigger?.classList.remove('jar-hidden-dock');
    }, 280);
  };
}

initCanvas((celebrate) => updateProgressUI(celebrate));
initWizard(applyTheme, (celebrate) => {
  if (!state._wizardBuiltGroups) {
    state.groups = [];
    state.groupLinks = [];
    state.nextGroupId = 1;
    state.selectedGroupId = null;
    state.nodes.forEach(n => { n.groupId = null; });
  } else {
    state._wizardBuiltGroups = false;
  }
  refreshGroupDropdown();
  renderCanvas();
  renderConnections();
  renderSidebarList();
  updateProgressUI(celebrate);
  showStartupOnboarding();
});
  refreshGroupDropdown();
  renderCanvas();
  updateProgressUI(celebrate);
  showStartupOnboarding();
initPomodoro();
initShareModal();
initVoiceModule((celebrate) => updateProgressUI(celebrate));
renderCanvas();
updateProgressUI(false);

function bindChaiJarEvents() {
const trigger = document.getElementById('chai-jar-trigger');
const modal = document.getElementById('jar-modal');
const lid = document.getElementById('jar-modal-lid');
const closeBtn = document.getElementById('close-jar-lid-btn');
if (!trigger || !modal) return;

trigger.addEventListener('click', (e) => {
e.preventDefault();
e.stopPropagation();
trigger.classList.add('jar-hidden-dock');
lid?.classList.remove('lid-closed');
modal.classList.remove('hidden');
});

closeBtn?.addEventListener('click', (e) => {
e.preventDefault();
e.stopPropagation();
lid?.classList.add('lid-closed');
setTimeout(() => {
  modal.classList.add('hidden');
  trigger.classList.remove('jar-hidden-dock');
}, 280);
});
}
bindChaiJarEvents();

import { extractStateFromPngFile, saveLocalDraft } from './import-recovery.js';

// CMY_RESTORE_MODAL_V1
(() => {
  const modal = document.getElementById('cmly-restore-modal');
  const closeBtn = document.getElementById('cmly-restore-close');
  const dropzone = document.getElementById('cmly-restore-dropzone');
  const fileInput = document.getElementById('cmly-restore-file');
  const statusEl = document.getElementById('cmly-restore-status');
  const applyBtn = document.getElementById('cmly-restore-apply');
  if (!modal || !fileInput || !applyBtn) return;

  let parsedState = null;

  function openRestoreModal() {
    parsedState = null;
    applyBtn.disabled = true;
    if (statusEl) statusEl.textContent = 'Waiting for your last session map image...';
    modal.classList.remove('is-hidden');
  }

  function closeRestoreModal() {
    modal.classList.add('is-hidden');
  }

  function ensureRestoreButton() {
    const buttons = Array.from(document.querySelectorAll('button'));
    const proceedBtn = buttons.find((b) => /proceed/i.test(b.textContent || ''));
    if (!proceedBtn || !proceedBtn.parentElement) return;
    if (proceedBtn.parentElement.querySelector('.cmly-restore-prev-btn')) return;

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'cmly-restore-prev-btn';
    restoreBtn.textContent = 'Restore Prev Session';
    restoreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openRestoreModal();
    });
    proceedBtn.parentElement.insertBefore(restoreBtn, proceedBtn);
  }

  const observer = new MutationObserver(ensureRestoreButton);
  observer.observe(document.body, { childList: true, subtree: true });
  ensureRestoreButton();

  async function handleFile(file) {
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        parsedState = JSON.parse(await file.text());
        applyBtn.disabled = !(Array.isArray(parsedState?.nodes) || Array.isArray(parsedState?.tasks));
        if (statusEl) statusEl.textContent = `Ready to restore ${(parsedState?.nodes?.length ?? parsedState?.tasks?.length ?? 0)} tasks from JSON.`;
      } catch {
        parsedState = null;
        applyBtn.disabled = true;
        if (statusEl) statusEl.textContent = 'Invalid JSON file.';
      }
      return;
    }

    const result = await extractStateFromPngFile(file);
    if (result.state) {
      parsedState = result.state;
      applyBtn.disabled = false;
      if (statusEl) statusEl.textContent = `Verified last-session map (${(result.state.nodes?.length ?? result.state.tasks?.length ?? 0)} tasks). Click Restore Map.`;
    } else {
      parsedState = null;
      applyBtn.disabled = true;
      if (statusEl) {
        statusEl.textContent = 'No embedded session data found. Only images exported from your last session can be parsed.';
      }
    }
  }

  fileInput.addEventListener('change', () => handleFile(fileInput.files?.[0]));
  closeBtn?.addEventListener('click', closeRestoreModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeRestoreModal();
  });

  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    handleFile(e.dataTransfer?.files?.[0]);
  });

  applyBtn.addEventListener('click', () => {
    if (!parsedState) return;
    saveLocalDraft(parsedState);
    window.dispatchEvent(new CustomEvent('cmly:stage-imported-map', { detail: parsedState }));
    closeRestoreModal();
  });
})();
import { embedStateInPngBlob } from './import-recovery.js';

window.addEventListener('cmly:export-map-png', async (event) => {
  const detail = event?.detail || {};
  const { blob, state, filename = 'clear-my-list-yaar-map.png' } = detail;
  if (!blob || !state) return;

  const taggedBlob = await embedStateInPngBlob(blob, state);
  const url = URL.createObjectURL(taggedBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
});
window.cmlyExportWithMetadata = async function cmlyExportWithMetadata(blob, state, filename = 'clear-my-list-yaar-map.png') {
  if (!blob) return;
  const payloadState = state || { tasks: [], groups: [], links: [], exportedAt: new Date().toISOString() };
  const taggedBlob = await embedStateInPngBlob(blob, payloadState);
  try { saveLocalDraft(payloadState); } catch {}
  const url = URL.createObjectURL(taggedBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
// CMY_HYDRATE_RESTORED_MAP
window.addEventListener('cmly:stage-imported-map', (event) => {
  const payload = event?.detail;
  if (!payload) return;

  const nodes = Array.isArray(payload.nodes)
    ? payload.nodes
    : (payload.tasks || []).map((t, i) => ({
        id: t.id || i + 1,
        groupId: t.groupId ?? null,
        title: t.title || 'Restored task',
        x: typeof t.x === 'number' ? t.x : (i % 4) * 240 - 300,
        y: typeof t.y === 'number' ? t.y : Math.floor(i / 4) * 140 - 120,
        color: t.color || '#2563eb',
        done: Boolean(t.done)
      }));

  state.nodes = JSON.parse(JSON.stringify(nodes));
  state.groups = JSON.parse(JSON.stringify(payload.groups || []));
  state.groupLinks = JSON.parse(JSON.stringify(payload.groupLinks || []));
  state.connections = JSON.parse(JSON.stringify(payload.connections || []));
  state.showGroupVisuals = payload.showGroupVisuals !== undefined ? Boolean(payload.showGroupVisuals) : true;
  state.nextGroupId = payload.nextGroupId || (state.groups.reduce((m, g) => Math.max(m, g.id || 0), 0) + 1);
  state.selectedGroupId = payload.selectedGroupId ?? null;
  state.nextId = payload.nextId || (state.nodes.reduce((m, n) => Math.max(m, n.id || 0), 0) + 1);
  state.activeTopology = payload.activeTopology || 'grid';
  state.focusMinutesLogged = Number(payload.focusMinutesLogged) || 0;

  if (payload.bgColor) applyTheme(payload.bgColor);

  document.getElementById('hero-overlay')?.classList.add('hidden');
  document.getElementById('wizard-modal')?.classList.add('hidden');
  document.getElementById('quick-setup-modal')?.classList.add('hidden');
  document.body.classList.add('workspace-active');

  renderCanvas();
  renderConnections();
  renderSidebarList();
  if (typeof updateProgress === 'function') updateProgress();
});

// CMY_SIDEBAR_DND_V3
(() => {
  let dragNodeId = null;
  let isDragging = false;

  function clearLines(root = document) {
    root.querySelectorAll('.cmly-drop-line-top, .cmly-drop-line-bottom, .cmly-dnd-group-target, .cmly-dnd-dragging')
      .forEach(el => el.classList.remove('cmly-drop-line-top', 'cmly-drop-line-bottom', 'cmly-dnd-group-target', 'cmly-dnd-dragging'));
  }

  function rebuildGroupChains() {
    const groupIds = new Set([null, ...(state.groups || []).map(g => g.id)]);
    const allIds = new Set((state.nodes || []).map(n => n.id));

    state.connections = (state.connections || []).filter(c => {
      const a = state.nodes.find(n => n.id === c.from);
      const b = state.nodes.find(n => n.id === c.to);
      if (!a || !b || !allIds.has(c.from) || !allIds.has(c.to)) return false;
      return (a.groupId ?? null) !== (b.groupId ?? null);
    });

    groupIds.forEach(gid => {
      const members = state.nodes.filter(n => (n.groupId ?? null) === gid);
      for (let i = 0; i < members.length - 1; i += 1) {
        state.connections.push({ from: members[i].id, to: members[i + 1].id });
      }
    });
  }

  function findGroupIdNear(el) {
    const host = el.closest('[data-group-id], .sidebar-group, .group-block');
    if (host?.dataset?.groupId !== undefined && host.dataset.groupId !== '') {
      return Number(host.dataset.groupId);
    }
    let prev = el.previousElementSibling;
    while (prev) {
      const m = (prev.textContent || '').match(/Group\s+(\d+)/i);
      if (m) return Number(m[1]);
      prev = prev.previousElementSibling;
    }
    return null;
  }

  function commitMove({ sourceId, targetNodeId = null, targetGroupId = undefined, edge = 'before' }) {
    if (!sourceId || sourceId === targetNodeId) return;
    const fromIdx = state.nodes.findIndex(n => n.id === sourceId);
    if (fromIdx === -1) return;

    if (typeof pushHistorySnapshot === 'function') pushHistorySnapshot();

    const [moved] = state.nodes.splice(fromIdx, 1);
    const target = targetNodeId ? state.nodes.find(n => n.id === targetNodeId) : null;
    const nextGroupId =
      targetGroupId !== undefined ? targetGroupId : (target ? (target.groupId ?? null) : (moved.groupId ?? null));

    moved.groupId = nextGroupId;

    let insertIdx = state.nodes.length;
    if (target) {
      const refIdx = state.nodes.findIndex(n => n.id === target.id);
      insertIdx = edge === 'after' ? refIdx + 1 : refIdx;
    } else if (nextGroupId !== null) {
      const firstInGroup = state.nodes.findIndex(n => (n.groupId ?? null) === nextGroupId);
      insertIdx = firstInGroup >= 0 ? firstInGroup : state.nodes.length;
    }

    state.nodes.splice(insertIdx, 0, moved);

    if (typeof reorderNodesLayout === 'function') {
      reorderNodesLayout(state.activeTopology || 'grid');
    }

    rebuildGroupChains();
    renderCanvas();
    renderConnections();
    renderSidebarList();
    if (typeof updateProgress === 'function') updateProgress();
  }

  function getContainer() {
    return (
      document.getElementById('sidebar-list') ||
      document.getElementById('sequence-list') ||
      document.querySelector('.sidebar-panel, .organizer-panel, aside')
    );
  }

  function bindDnD() {
    if (isDragging) return;
    const container = getContainer();
    if (!container) return;

    // Group headers: transfer into group (green dashed)
    container.querySelectorAll('[data-group-id], .group-header, .sidebar-group-header').forEach(hdr => {
      const rawGid = hdr.dataset.groupId || (hdr.textContent || '').match(/Group\s+(\d+)/i)?.[1];
      const gid = rawGid ? Number(rawGid) : null;
      if (!gid || hdr.dataset.cmlyG3 === '1') return;
      hdr.dataset.cmlyG3 = '1';

      hdr.addEventListener('dragover', (e) => {
        if (!dragNodeId) return;
        e.preventDefault();
        clearLines(container);
        hdr.classList.add('cmly-dnd-group-target');
      });
      hdr.addEventListener('drop', (e) => {
        e.preventDefault();
        const srcId = dragNodeId || Number(e.dataTransfer?.getData('text/plain'));
        isDragging = false;
        dragNodeId = null;
        clearLines(container);
        commitMove({ sourceId: srcId, targetGroupId: gid, edge: 'before' });
      });
    });

    // Task rows: red line above (before) or below (after) for exact slot insertion
    const rows = container.querySelectorAll('[data-node-id], [data-id], .sidebar-task-item, .task-list-item');
    rows.forEach(row => {
      const rawId = row.dataset.nodeId || row.dataset.id;
      const nodeId = rawId ? Number(rawId) : null;
      if (!nodeId) return;

      row.draggable = true;
      row.classList.add('cmly-dnd-row');
      if (row.dataset.cmlyR3 === '1') return;
      row.dataset.cmlyR3 = '1';

      row.addEventListener('dragstart', (e) => {
        isDragging = true;
        dragNodeId = nodeId;
        row.classList.add('cmly-dnd-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(nodeId));
        }
      });

      row.addEventListener('dragend', () => {
        isDragging = false;
        dragNodeId = null;
        clearLines(container);
      });

      row.addEventListener('dragover', (e) => {
        if (!dragNodeId || dragNodeId === nodeId) return;
        e.preventDefault();
        clearLines(container);
        const rect = row.getBoundingClientRect();
        const edge = (e.clientY - rect.top) >= rect.height * 0.5 ? 'after' : 'before';
        row.dataset.cmlyEdge = edge;
        row.classList.add(edge === 'after' ? 'cmly-drop-line-bottom' : 'cmly-drop-line-top');
      });

      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const srcId = dragNodeId || Number(e.dataTransfer?.getData('text/plain'));
        const edge = row.dataset.cmlyEdge === 'after' ? 'after' : 'before';
        const gid = findGroupIdNear(row);
        isDragging = false;
        dragNodeId = null;
        clearLines(container);
        commitMove({ sourceId: srcId, targetNodeId: nodeId, targetGroupId: gid, edge });
      });
    });
  }

  if (typeof renderSidebarList === 'function') {
    const prev = window.renderSidebarList;
    window.renderSidebarList = function (...args) {
      const res = prev.apply(this, args);
      bindDnD();
      return res;
    };
  }

  const mo = new MutationObserver(() => {
    if (!isDragging) bindDnD();
  });
  mo.observe(document.body, { childList: true, subtree: true });
  bindDnD();
})();
// CMY_QUICK_GEN_GROUPS_HOOK
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || !/proceed/i.test(btn.textContent || '')) return;
  const host = btn.closest('.modal, [role="dialog"], .quick-gen-modal, body') || document;
  const input = host.querySelector('input[placeholder*="comma"], textarea[placeholder*="comma"], input[type="text"], textarea');
  const raw = (input?.value || '').trim();
  if (!raw.includes('(')) return;

  e.preventDefault();
  e.stopImmediatePropagation();

  const selectedCard = host.querySelector('.selected, .active');
  const paletteLabel = selectedCard?.querySelector('.style-name, strong, span')?.textContent?.trim() || null;
  window.cmlyParseAndBuildGroups?.(raw, paletteLabel);

  const modal = btn.closest('.modal, [role="dialog"], .quick-gen-backdrop');
  modal?.classList.add('hidden', 'is-hidden');
  document.getElementById('hero-overlay')?.classList.add('hidden');
  document.body.classList.add('workspace-active');
}, true);
