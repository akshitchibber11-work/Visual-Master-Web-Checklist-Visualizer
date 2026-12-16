import { state, STUDIO_PALETTES } from './state.js';
import {
  renderCanvas,
  renderConnections,
  focusOnNode,
  focusOnGroup,
  zoomOutRestore,
  reorderNodesLayout,
  deleteNodeAndBridge,
  connectNodeIds,
  disconnectNodeIds,
  disconnectAllConnections,
  createNewGroup,
  renameGroup,
  renameTaskNode,
  assignTasksToGroup,
  distributeTasksAcrossAllGroups,
  deleteGroupById,
  linkGroupsDoubleLine
} from './canvas.js';
import { playSequence, pauseSequence } from './animator.js';

const WORD_NUMS = {
  one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5,
  six: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20
};

let recognition = null;
let micStream = null;
let isMicOn = false;
let onProgressUpdate = () => {};
let lastExecutedKey = '';
let lastExecutedAt = 0;
let commandDebounceTimer = null;

export function initVoiceModule(updateProgressFn) {
  onProgressUpdate = updateProgressFn;

  const toggleBtn = document.getElementById('mic-toggle-btn');
  const statusEl = document.getElementById('mic-status-text');
  const feedbackEl = document.getElementById('mic-transcript-pill');
  const micWidget = document.getElementById('voice-widget');

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    statusEl.textContent = 'Unsupported browser (use Chrome/Edge)';
    toggleBtn.disabled = true;
    return;
  }

  function createRecognizer() {
    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = 'en-IN';

    rec.onstart = () => {
      micWidget.classList.add('listening');
      toggleBtn.textContent = 'Mic ON';
      toggleBtn.classList.add('active');
    };

    rec.onspeechstart = () => {
      statusEl.textContent = 'Detecting voice...';
    };

    rec.onresult = (event) => {
      let combined = '';
      let hasFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
        if (event.results[i].isFinal) hasFinal = true;
      }
      const transcript = combined.trim();
      if (!transcript) return;

      showTranscriptFeedback(`Heard: "${transcript}"`, feedbackEl);
      const liveCreateEl = document.getElementById('vcreate-live-status');
      if (liveCreateEl) liveCreateEl.textContent = `Heard: "${transcript}"`;

      clearTimeout(commandDebounceTimer);
      if (hasFinal) {
        processVoiceCommand(transcript);
      } else {
        commandDebounceTimer = setTimeout(() => {
          processVoiceCommand(transcript);
        }, 420);
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        isMicOn = false;
        micWidget.classList.remove('listening');
        toggleBtn.textContent = 'Mic Blocked';
        toggleBtn.classList.remove('active');
        statusEl.textContent = 'Allow mic permission in address bar';
      } else if (e.error === 'network') {
        statusEl.textContent = 'Network blocked speech service (try Chrome)';
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
        statusEl.textContent = `Mic status: ${e.error}`;
      }
    };

    rec.onend = () => {
      if (isMicOn) {
        setTimeout(() => {
          if (!isMicOn) return;
          try {
            recognition = createRecognizer();
            recognition.start();
          } catch (_) {}
        }, 100);
      } else {
        micWidget.classList.remove('listening');
        toggleBtn.textContent = 'Mic OFF';
        toggleBtn.classList.remove('active');
        statusEl.textContent = 'Session-only • No audio saved';
      }
    };

    return rec;
  }

  toggleBtn.onclick = () => {
    if (isMicOn) stopVoiceMic();
    else startVoiceMic();
  };

  window._createVoiceRecognizer = createRecognizer;
}

export async function startVoiceMic() {
  const statusEl = document.getElementById('mic-status-text');
  const toggleBtn = document.getElementById('mic-toggle-btn');
  const micWidget = document.getElementById('voice-widget');

  if (isMicOn) return;

  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const track = micStream.getAudioTracks()[0];
    const micLabel = track && track.label ? track.label.slice(0, 26) : 'Active Mic';
    statusEl.textContent = `Listening (${micLabel})`;
  } catch (err) {
    statusEl.textContent = 'Mic access denied or no mic found';
    return;
  }

  isMicOn = true;
  micWidget.classList.add('listening');
  toggleBtn.textContent = 'Mic ON';
  toggleBtn.classList.add('active');

  try {
    recognition = window._createVoiceRecognizer();
    recognition.start();
  } catch (_) {}
}

export function stopVoiceMic() {
  isMicOn = false;
  clearTimeout(commandDebounceTimer);
  if (recognition) {
    try { recognition.stop(); } catch (_) {}
  }
  if (micStream) {
    micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }
  const micWidget = document.getElementById('voice-widget');
  const toggleBtn = document.getElementById('mic-toggle-btn');
  const statusEl = document.getElementById('mic-status-text');
  micWidget.classList.remove('listening');
  toggleBtn.textContent = 'Mic OFF';
  toggleBtn.classList.remove('active');
  statusEl.textContent = 'Session-only • No audio saved';
}

function showTranscriptFeedback(msg, el) {
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, 3200);
}

// Stage 1: Sanitize conversational filler & normalize spoken numbers safely
function normalizeSpokenNumbers(text) {
  let out = text.toLowerCase()
    .replace(/\b(please|kindly|can you|could you|just|hey|uh|um|like)\b/g, ' ')
    .replace(/\b(to|into|in|inside|with)\s+group\b/g, ' PREP_GROUP')
    .replace(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:to|through)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/g, '$1 RANGE_TO $2');

  Object.entries(WORD_NUMS).forEach(([word, num]) => {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    out = out.replace(regex, String(num));
  });

  return out
    .replace(/RANGE_TO/g, 'to')
    .replace(/PREP_GROUP/g, 'to group')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(str) {
  return str.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function shouldExecuteDeduplicated(actionKey, windowMs = 1700) {
  const now = Date.now();
  if (actionKey === lastExecutedKey && now - lastExecutedAt < windowMs) return false;
  lastExecutedKey = actionKey;
  lastExecutedAt = now;
  return true;
}

function expandNumericToken(numStr, total) {
  const val = parseInt(numStr, 10);
  if (val >= 1 && val <= total) return [val];
  if (numStr.length > 1) {
    const digits = numStr.split('').map(d => parseInt(d, 10)).filter(d => d >= 1 && d <= total);
    if (digits.length > 0) return digits;
  }
  return [];
}

function findGroupByToken(rawGroupToken) {
  const clean = cleanText(rawGroupToken);
  if (!clean) return null;

  const numMatch = clean.match(/\b(\d+)\b/);
  if (numMatch) {
    const id = parseInt(numMatch[1], 10);
    return state.groups.find(g => g.id === id) || { id, _virtual: true };
  }

  return state.groups.find(g => cleanText(g.name) === clean || cleanText(g.name).includes(clean)) || null;
}

function resolveOrderedTargetIndices(rawPayload) {
  const ordered = [];
  const seen = new Set();
  const total = state.nodes.length;
  if (!rawPayload || total === 0) return ordered;

  const segments = rawPayload.split(/(?:,|\band\b|&|\bplus\b|\bthen\b)/i);
  segments.forEach(rawSeg => {
    const seg = rawSeg.trim();
    if (!seg) return;

    const rangeMatch = seg.match(/\b(\d+)\s*(?:to|through|-)\s*(\d+)\b/);
    if (rangeMatch) {
      const lo = Math.min(parseInt(rangeMatch[1], 10), parseInt(rangeMatch[2], 10));
      const hi = Math.max(parseInt(rangeMatch[1], 10), parseInt(rangeMatch[2], 10));
      for (let i = lo; i <= hi; i++) {
        if (i >= 1 && i <= total && !seen.has(i - 1)) {
          seen.add(i - 1);
          ordered.push(i - 1);
        }
      }
      return;
    }

    const numMatches = seg.match(/\b\d+\b/g);
    if (numMatches) {
      numMatches.forEach(numStr => {
        expandNumericToken(numStr, total).forEach(n => {
          if (!seen.has(n - 1)) {
            seen.add(n - 1);
            ordered.push(n - 1);
          }
        });
      });
      return;
    }

    const phrase = cleanText(
      seg.replace(/\b(task|tasks|node|nodes|number|the|my|a|an)\b/g, ' ')
    );
    if (phrase.length < 2) return;

    const exactMatches = [];
    state.nodes.forEach((node, idx) => {
      if (cleanText(node.title) === phrase) exactMatches.push(idx);
    });
    if (exactMatches.length === 1 && !seen.has(exactMatches[0])) {
      seen.add(exactMatches[0]);
      ordered.push(exactMatches[0]);
      return;
    }

    const candidateMatches = [];
    const cmdWords = phrase.split(' ');
    state.nodes.forEach((node, idx) => {
      const titleWords = cleanText(node.title).split(' ');
      if (cmdWords.every(w => titleWords.includes(w))) {
        candidateMatches.push(idx);
      }
    });
    if (candidateMatches.length === 1 && !seen.has(candidateMatches[0])) {
      seen.add(candidateMatches[0]);
      ordered.push(candidateMatches[0]);
    }
  });

  return ordered;
}

function resolveTargetIndices(rawSegment) {
  const matched = new Set();
  const seg = rawSegment.trim();
  const total = state.nodes.length;
  if (!seg || total === 0) return matched;

  const firstMatch = seg.match(/\bfirst\s+(\d+)\b/);
  if (firstMatch) {
    const count = Math.min(total, parseInt(firstMatch[1], 10));
    for (let i = 0; i < count; i++) matched.add(i);
    return matched;
  }

  const lastMatch = seg.match(/\blast\s+(\d+)\b/);
  if (lastMatch) {
    const count = Math.min(total, parseInt(lastMatch[1], 10));
    for (let i = total - count; i < total; i++) matched.add(i);
    return matched;
  }

  const rangeRegex = /\b(\d+)\s*(?:to|through|-)\s*(\d+)\b/g;
  let rangeMatch;
  let foundNumeric = false;
  while ((rangeMatch = rangeRegex.exec(seg)) !== null) {
    foundNumeric = true;
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let i = lo; i <= hi; i++) {
      if (i >= 1 && i <= total) matched.add(i - 1);
    }
  }

  const numRegex = /\b(\d+)\b/g;
  let numMatch;
  while ((numMatch = numRegex.exec(seg)) !== null) {
    foundNumeric = true;
    expandNumericToken(numMatch[1], total).forEach(n => matched.add(n - 1));
  }

  if (foundNumeric) return matched;

  const phrase = cleanText(
    seg.replace(/\b(task|tasks|node|nodes|number|mark|set|as|the|my|a|an|both|is|are)\b/g, ' ')
  );
  if (phrase.length < 2) return matched;

  const exactMatches = [];
  state.nodes.forEach((node, idx) => {
    if (cleanText(node.title) === phrase) exactMatches.push(idx);
  });
  if (exactMatches.length === 1) {
    matched.add(exactMatches[0]);
    return matched;
  }

  const candidateMatches = [];
  const cmdWords = phrase.split(' ');
  state.nodes.forEach((node, idx) => {
    const titleWords = cleanText(node.title).split(' ');
    if (cmdWords.every(w => titleWords.includes(w))) {
      candidateMatches.push(idx);
    }
  });
  if (candidateMatches.length === 1) {
    matched.add(candidateMatches[0]);
  }

  return matched;
}

// Stage 2: Extract structured task items + optional group slot from spoken "create ..." phrase
function parseStagedTaskPayload(rawAfterCreate) {
  let text = rawAfterCreate
    .replace(/^(?:a\s+|an\s+|the\s+|new\s+)?(?:task|tasks|node|nodes|item|items)?\s*/i, '')
    .trim();

  let targetGroupId = null;
  const grpTailMatch = text.match(/\b(?:inside|in|into|to|under)\s+group(?:\s+(\d+))?\s*$/i);
  if (grpTailMatch) {
    targetGroupId = grpTailMatch[1]
      ? parseInt(grpTailMatch[1], 10)
      : (state.selectedGroupId || state.groups[state.groups.length - 1]?.id || 1);
    text = text.slice(0, grpTailMatch.index).trim();
  }

  const items = text
    .split(/(?:,|\band\b|\bthen\b|\bnext\b|&)/i)
    .map(s => s.replace(/^(?:a|an|the|task|node)\s+/i, '').trim())
    .filter(Boolean)
    .map(s => s.charAt(0).toUpperCase() + s.slice(1));

  return { items, targetGroupId };
}

function handleCanvasControlCommands(normalized) {
  const vcreateModal = document.getElementById('voice-create-modal');
  const isQuickCreateOpen = vcreateModal && !vcreateModal.classList.contains('hidden');

  // 0. APPROVE / DENY FOR "SPEAK TO CREATE" STAGING FLOWCHART
  if (/^(approve|approved|confirm|accept|create it|build it|haan|yes)$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-approve', 1400)) return true;
    window._approveSpeakCreate?.();
    return true;
  }

  if (/^(deny|denied|cancel|reject|clear|discard|nahi|no)$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-deny', 1400)) return true;
    window._denySpeakCreate?.();
    return true;
  }

  // 1. CREATE TASK / SPEAK TO CREATE FLOWCHART STAGING
  // Trigger A: Bare "create task" / "create a task" -> opens center quick-create pop-up + expands Speak to Create
  if (/^(?:create|make|banao)\s+(?:a\s+|an\s+|the\s+|new\s+)?(?:task|tasks|node)?$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:open-vcreate', 1500)) return true;
    window._setHudVisible?.(true);
    window._openSpeakCreateDrawer?.();
    vcreateModal?.classList.remove('hidden');
    return true;
  }

  // Trigger B: "Create task banana [inside group 1]" / "Create banana and workout"
  const createWithPayloadMatch = normalized.match(/^(?:create|make)\s+(.+)$/);
  if (createWithPayloadMatch && !/^group\b/.test(createWithPayloadMatch[1])) {
    const { items, targetGroupId } = parseStagedTaskPayload(createWithPayloadMatch[1]);
    if (items.length > 0 && shouldExecuteDeduplicated(`cmd:stage:${items.join(',')}:${targetGroupId}`, 1500)) {
      window._setHudVisible?.(true);
      vcreateModal?.classList.add('hidden');
      window._stageSpeakCreateTasks?.(items, targetGroupId, normalized);
    }
    return true;
  }

  // Trigger C: If the center Quick-Create pop-up is open and user just speaks the task names ("banana and milk")
  if (isQuickCreateOpen) {
    const { items, targetGroupId } = parseStagedTaskPayload(normalized);
    if (items.length > 0 && shouldExecuteDeduplicated(`cmd:modal-stage:${items.join(',')}`, 1500)) {
      vcreateModal.classList.add('hidden');
      window._stageSpeakCreateTasks?.(items, targetGroupId, normalized);
      return true;
    }
  }

  // 2. TURN OFF MIC
  if (/\b(turn off mic|mic off|stop listening|mic band karo|disable mic|close mic)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:mic-off', 1500)) return true;
    stopVoiceMic();
    return true;
  }

  // 3. SHOW / HIDE ALL CONTROLS
  if (/\b(hide (all )?controls|controls chupao|controls band karo)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:hud-hide', 1400)) return true;
    window._setHudVisible?.(false);
    return true;
  }
  if (/\b(show (all )?controls|open controls|controls dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:hud-show', 1400)) return true;
    window._setHudVisible?.(true);
    return true;
  }

  // 4. RENAME GROUP OR RENAME TASK
  const renameGroupDirectMatch = normalized.match(/\brename\s+(?:the\s+)?group\s+(\d+)\s+(?:to|as)\s+(.+)$/);
  if (renameGroupDirectMatch) {
    const gId = parseInt(renameGroupDirectMatch[1], 10);
    const newName = renameGroupDirectMatch[2].trim();
    if (!shouldExecuteDeduplicated(`cmd:rename-grp:${gId}:${newName}`, 1600)) return true;
    window._setHudVisible?.(true);
    renameGroup(gId, newName);
    return true;
  }
  const renameGroupFocusMatch = normalized.match(/\brename\s+(?:the\s+)?group(?:\s+(\d+))?$/);
  if (renameGroupFocusMatch) {
    const gId = renameGroupFocusMatch[1]
      ? parseInt(renameGroupFocusMatch[1], 10)
      : (state.selectedGroupId || state.groups[state.groups.length - 1]?.id);
    if (gId && shouldExecuteDeduplicated(`cmd:rename-grp-focus:${gId}`, 1600)) {
      window._setHudVisible?.(true);
      renameGroup(gId, null);
    }
    return true;
  }

  const renameTaskDirectMatch = normalized.match(/\brename\s+(?:the\s+)?(?:task|node)\s+(\d+)\s+(?:to|as)\s+(.+)$/);
  if (renameTaskDirectMatch) {
    const idx = parseInt(renameTaskDirectMatch[1], 10) - 1;
    const newTitle = renameTaskDirectMatch[2].trim();
    if (!shouldExecuteDeduplicated(`cmd:rename-task:${idx}:${newTitle}`, 1600)) return true;
    renameTaskNode(idx, newTitle);
    return true;
  }
  const renameTaskFocusMatch = normalized.match(/\brename\s+(?:the\s+)?(?:task|node)(?:\s+(\d+))?$/);
  if (renameTaskFocusMatch) {
    const idx = renameTaskFocusMatch[1] ? parseInt(renameTaskFocusMatch[1], 10) - 1 : 0;
    if (shouldExecuteDeduplicated(`cmd:rename-task-focus:${idx}`, 1600)) {
      renameTaskNode(idx, null);
    }
    return true;
  }

  // 5. GROUP COMMANDS
  if (/\b(don'?t show groups|do not show groups|hide groups|groups chupao|hide group outlines)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:groups-hide', 1400)) return true;
    state.showGroupVisuals = false;
    renderCanvas();
    return true;
  }
  if (/\b(show groups|display groups|groups dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:groups-show', 1400)) return true;
    state.showGroupVisuals = true;
    renderCanvas();
    return true;
  }

  // Connect / Link ANY two groups ("connect group 1 to group 2", "link group 1 with group 2")
  const linkGroupsMatch = normalized.match(/\b(?:link|connect)\s+(?:the\s+)?group\s+(.+?)\s+(?:with|and|to)\s+(?:the\s+)?group\s+(.+)$/);
  if (linkGroupsMatch) {
    const grpA = findGroupByToken(linkGroupsMatch[1]);
    const grpB = findGroupByToken(linkGroupsMatch[2]);
    if (grpA && grpB && grpA.id !== grpB.id) {
      if (!shouldExecuteDeduplicated(`cmd:link-grp:${grpA.id}:${grpB.id}`, 1500)) return true;
      state.showGroupVisuals = true;
      linkGroupsDoubleLine(grpA.id, grpB.id);
    }
    return true;
  }

  // Zoom in on group
  const zoomGroupMatch = normalized.match(/\b(?:focus|zoom(?:\s+in)?)\s+(?:on\s+)?(?:the\s+)?group\s+(.+)$/);
  if (zoomGroupMatch) {
    const grp = findGroupByToken(zoomGroupMatch[1]);
    if (grp && !grp._virtual) {
      if (!shouldExecuteDeduplicated(`cmd:zoom-grp:${grp.id}`, 1500)) return true;
      focusOnGroup(grp.id);
    }
    return true;
  }

  // Delete group with task vs Delete group only
  const delGroupWithTasksMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?group(?:\s+(\d+))?\s+(?:with|and)\s+(?:the\s+)?tasks?\b/);
  if (delGroupWithTasksMatch) {
    const gId = delGroupWithTasksMatch[1]
      ? parseInt(delGroupWithTasksMatch[1], 10)
      : (state.selectedGroupId || (state.groups[state.groups.length - 1]?.id));
    if (gId && shouldExecuteDeduplicated(`cmd:del-grp-tasks:${gId}`, 1600)) {
      deleteGroupById(gId, true);
    }
    return true;
  }

  const delGroupOnlyMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?group(?:\s+(\d+))?\b/);
  if (delGroupOnlyMatch) {
    const gId = delGroupOnlyMatch[1]
      ? parseInt(delGroupOnlyMatch[1], 10)
      : (state.selectedGroupId || (state.groups[state.groups.length - 1]?.id));
    if (gId && shouldExecuteDeduplicated(`cmd:del-grp:${gId}`, 1600)) {
      deleteGroupById(gId, false);
    }
    return true;
  }

  // Distribute task across all groups
  if (/\b(?:add|put|assign|move)\s+(?:all\s+)?tasks?\s+(?:in|into|to)\s+all(?:\s+groups)?\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:assign-all-grps', 1600)) return true;
    state.showGroupVisuals = true;
    distributeTasksAcrossAllGroups();
    return true;
  }

  // Assign existing task to group ("add task 1, 2, 3, 4 to group 1")
  const assignGroupByNumMatch = normalized.match(/\b(?:add|move|put|assign)\s+(?:the\s+)?(.+?)\s+(?:to|into|in|inside)\s+(?:the\s+)?group(?:\s+(\d+))?\b/);
  if (assignGroupByNumMatch) {
    const targets = resolveOrderedTargetIndices(assignGroupByNumMatch[1]);
    const targetGrpId = assignGroupByNumMatch[2]
      ? parseInt(assignGroupByNumMatch[2], 10)
      : (state.selectedGroupId || state.groups[state.groups.length - 1]?.id || 1);
    if (targets.length > 0 && shouldExecuteDeduplicated(`cmd:assign-grp:${targets.join(',')}:${targetGrpId}`, 1600)) {
      state.showGroupVisuals = true;
      assignTasksToGroup(targets, targetGrpId);
    }
    return true;
  }

  // Create group ("add group", "add a group", "create group 2")
  const addGroupMatch = normalized.match(/\b(?:add|create|new|make)\s+(?:a\s+|an\s+|the\s+)?group(?:\s+(\d+))?\b/);
  if (addGroupMatch) {
    const reqNum = addGroupMatch[1] ? parseInt(addGroupMatch[1], 10) : null;
    if (!shouldExecuteDeduplicated(`cmd:add-grp:${reqNum || 'next'}`, 1400)) return true;
    window._setHudVisible?.(true);
    state.showGroupVisuals = true;
    createNewGroup(reqNum);
    return true;
  }

  // 6. SWITCH PALETTE / COLOR
  const colorNumMatch = normalized.match(/\b(?:switch\s+to\s+|change\s+to\s+|set\s+|select\s+)?(?:the\s+)?(?:color|colour|palette|theme)\s+(\d+)\b/);
  if (colorNumMatch) {
    const idx = parseInt(colorNumMatch[1], 10) - 1;
    if (idx >= 0 && idx < STUDIO_PALETTES.length) {
      if (!shouldExecuteDeduplicated(`cmd:color:${idx}`, 1400)) return true;
      window._applyTheme?.(STUDIO_PALETTES[idx].bg);
      return true;
    }
  }
  const colorNameMatch = normalized.match(/\b(?:switch\s+to\s+|change\s+to\s+|theme\s+|color\s+|colour\s+)(monochromatic|jarvis|sakura|sky|sunny|lavender|cranberry|tangerine|amethyst|obsidian|matcha|cyberpunk|cyber)\b/);
  if (colorNameMatch) {
    const key = colorNameMatch[1] === 'cyber' ? 'cyberpunk' : colorNameMatch[1];
    const pal = STUDIO_PALETTES.find(p => p.key === key);
    if (pal && shouldExecuteDeduplicated(`cmd:color:${pal.key}`, 1400)) {
      window._applyTheme?.(pal.bg);
      return true;
    }
  }

  // 7. SHOW / CLOSE SPEAK TO CREATE DRAWER
  if (/\b(close speak to create|hide speak to create|remove speak to create)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-close', 1400)) return true;
    document.getElementById('speak-create-widget')?.classList.add('collapsed');
    return true;
  }
  if (/\b(open speak to create|show speak to create)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-open', 1400)) return true;
    window._setHudVisible?.(true);
    window._openSpeakCreateDrawer?.();
    return true;
  }

  // 8. DELETE TASK BY VOICE
  const deleteMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?(.+)$/);
  if (deleteMatch) {
    const targets = resolveOrderedTargetIndices(deleteMatch[1]);
    if (targets.length > 0) {
      const idsToDelete = targets.map(idx => state.nodes[idx]?.id).filter(Boolean);
      const key = `cmd:delete:${idsToDelete.join(',')}`;
      if (!shouldExecuteDeduplicated(key, 1800)) return true;
      idsToDelete.forEach(id => deleteNodeAndBridge(id));
      return true;
    }
  }

  // 9. DISCONNECT / CONNECT NODES
  if (/\b(disconnect all|unlink all|clear all connections|remove all lines)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:disconnect-all', 1600)) return true;
    disconnectAllConnections();
    return true;
  }

  const disconnectMatch = normalized.match(/\b(?:disconnect|unlink)\s+(?:the\s+)?(.+)$/);
  if (disconnectMatch) {
    const targets = resolveOrderedTargetIndices(disconnectMatch[1]);
    if (targets.length >= 2) {
      const key = `cmd:disconnect:${targets.join(',')}`;
      if (!shouldExecuteDeduplicated(key, 1600)) return true;
      for (let i = 0; i < targets.length - 1; i++) {
        const nodeA = state.nodes[targets[i]];
        const nodeB = state.nodes[targets[i + 1]];
        if (nodeA && nodeB) disconnectNodeIds(nodeA.id, nodeB.id);
      }
      renderConnections();
      return true;
    }
  }

  const connectMatch = normalized.match(/\b(?:connect|link)\s+(?:the\s+)?(.+)$/);
  if (connectMatch) {
    const targets = resolveOrderedTargetIndices(connectMatch[1]);
    if (targets.length >= 2) {
      const key = `cmd:connect:${targets.join(',')}`;
      if (!shouldExecuteDeduplicated(key, 1600)) return true;
      for (let i = 0; i < targets.length - 1; i++) {
        const nodeA = state.nodes[targets[i]];
        const nodeB = state.nodes[targets[i + 1]];
        if (nodeA && nodeB) connectNodeIds(nodeA.id, nodeB.id);
      }
      renderConnections();
      return true;
    }
  }

  // 10. ZOOM IN & ZOOM OUT
  if (/\b(zoom out|zoom back|reset zoom|normal zoom)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:zoom-out', 1400)) return true;
    zoomOutRestore();
    return true;
  }

  const focusMatch = normalized.match(/\b(?:focus|zoom(?:\s+in)?)\s+(?:on\s+)?(?:the\s+)?(.+)$/);
  if (focusMatch) {
    const targets = resolveTargetIndices(focusMatch[1]);
    if (targets.size === 1) {
      const idx = Array.from(targets)[0];
      const node = state.nodes[idx];
      if (node && shouldExecuteDeduplicated(`cmd:focus:${node.id}`, 1600)) {
        focusOnNode(node.id);
      }
      return true;
    }
  }

  // 11. PROGRESS BAR & FILTERS
  const progressWidget = document.getElementById('progress-widget');
  if (/\b(progression bar band karo|progress bar band karo|turn off (the )?progress(ion)? bar|hide progress(ion)?( bar)?|close progress(ion)?( bar)?)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-close')) return true;
    progressWidget?.classList.remove('expanded');
    return true;
  }
  if (/\b(done wale dikhao|show (all )?(which are |that are )?done|need to see (the )?done|show completed)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-done')) return true;
    window._setHudVisible?.(true);
    window._openProgressWithFilter?.('done');
    return true;
  }
  if (/\b(to\s*do dikhao|todo dikhao|jo nahi hue|jo nahi hua|remaining dikhao|pending dikhao|show (all )?(to\s*do|todo|pending|remaining|not done))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-todo')) return true;
    window._setHudVisible?.(true);
    window._openProgressWithFilter?.('todo');
    return true;
  }
  if (/\b(show (the )?progress(ion)?( bar)?|open (the )?progress(ion)?( bar)?|progress dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-open')) return true;
    window._setHudVisible?.(true);
    window._openProgressWithFilter?.('all');
    return true;
  }

  // 12. POMODORO TIMER (SUPPORTS CONTEXTUAL MINUTES LIKE "START TIMER FOR 25 MINUTES")
  const timerMinsMatch = normalized.match(/\b(?:timer chalao|start (?:the )?(?:timer|pomodoro|focus))\s+(?:for\s+)?(\d+)\s*(?:min|mins|minute|minutes)?\b/);
  if (timerMinsMatch) {
    const mins = parseInt(timerMinsMatch[1], 10);
    if (!shouldExecuteDeduplicated(`cmd:timer-mins:${mins}`, 1500)) return true;
    window._setHudVisible?.(true);
    const presetBtn = document.querySelector(`.pomo-preset-btn[data-mins="${mins}"]`);
    if (presetBtn) presetBtn.click();
    const startBtn = document.getElementById('pomo-start-btn');
    if (startBtn && startBtn.textContent === 'Start') startBtn.click();
    return true;
  }
  if (/\b(timer chalao|start (the )?(timer|pomodoro|focus)|resume (the )?(timer|pomodoro|focus))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-start')) return true;
    window._setHudVisible?.(true);
    const startBtn = document.getElementById('pomo-start-btn');
    if (startBtn && startBtn.textContent === 'Start') startBtn.click();
    return true;
  }
  if (/\b(timer roko|timer band karo|pause (the )?(timer|pomodoro|focus)|stop (the )?(timer|pomodoro|focus))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-pause')) return true;
    const startBtn = document.getElementById('pomo-start-btn');
    if (startBtn && startBtn.textContent === 'Pause') startBtn.click();
    return true;
  }
  if (/\breset\s+(the\s+)?(timer|pomodoro|focus)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-reset')) return true;
    document.getElementById('pomo-reset-btn')?.click();
    return true;
  }

  // 13. SHARE & CLOSE SHARE
  if (/\b(close share|close the share|share band karo|hide share)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-close', 1400)) return true;
    document.getElementById('share-modal')?.classList.add('hidden');
    return true;
  }
  if (/\bshare\s+and\s+download\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-download', 2200)) return true;
    window._setHudVisible?.(true);
    document.getElementById('open-share-btn')?.click();
    setTimeout(() => {
      document.getElementById('share-download-btn')?.click();
    }, 250);
    return true;
  }
  if (/^(open\s+)?share(\s+modal|\s+card|\s+progress)?$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-open', 1800)) return true;
    window._setHudVisible?.(true);
    document.getElementById('open-share-btn')?.click();
    return true;
  }

  // 14. ANIMATION & REORDER
  if (/\b(start|play)\s+(the\s+)?animation\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:anim-play')) return true;
    playSequence();
    return true;
  }
  if (/\b(stop|pause)\s+(the\s+)?animation\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:anim-stop')) return true;
    pauseSequence();
    return true;
  }

  const topoMatch = normalized.match(/\breorder\s+(?:in\s+|to\s+|as\s+)?(grid|circle|circular|rectangle|triangle|pyramid)\b/);
  if (topoMatch) {
    const rawTopo = topoMatch[1];
    const map = { grid: 'grid', circle: 'circle', circular: 'circle', rectangle: 'rectangle', triangle: 'triangle', pyramid: 'triangle' };
    const topo = map[rawTopo] || 'grid';
    if (!shouldExecuteDeduplicated(`cmd:reorder:${topo}`)) return true;
    reorderNodesLayout(topo);
    return true;
  }

  return false;
}

function processVoiceCommand(rawTranscript) {
  const normalized = normalizeSpokenNumbers(rawTranscript);

  if (handleCanvasControlCommands(normalized)) return;

  if (/\b(nothing done|reset all|clear all checks|undo everything|all incomplete|start over)\b/.test(normalized)) {
    if (state.nodes.length === 0 || !shouldExecuteDeduplicated('global:undo')) return;
    state.nodes.forEach(n => { n.done = false; });
    renderCanvas();
    onProgressUpdate(false);
    return;
  }

  if (/^(all right|alright|okay|ok)?\s*(everything done|all done|all task done|whole list finished|clear everything|completed all|we are done|we're done)$/.test(normalized)) {
    if (state.nodes.length === 0 || !shouldExecuteDeduplicated('global:done')) return;
    let newlyCompleted = false;
    state.nodes.forEach(n => {
      if (!n.done) { n.done = true; newlyCompleted = true; }
    });
    renderCanvas();
    onProgressUpdate(newlyCompleted);
    return;
  }

  const undoPattern = /\b(not done|undo|uncheck|incomplete|reopen|pending|missed|still left|forgot|isn't done|isnt done|aren't done|arent done)\b/;
  const donePattern = /\b(done|complete|completed|finished|finish|checked|check|nailed|wrapped up|sorted|cleared|knocked out|over|ton|don)\b/;

  const isUndo = undoPattern.test(normalized);
  const isDone = !isUndo && donePattern.test(normalized);

  if (!isDone && !isUndo) return;

  const targetState = !isUndo;
  const matchedIndices = new Set();

  let payload = normalized
    .replace(/\b(all right|alright|okay|ok|mark|set|make|is|are|as|my|the|a|an|both)\b/g, ' ')
    .replace(undoPattern, ' ')
    .replace(donePattern, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const exceptionSplit = payload.split(/\b(?:except|but)\b/i);
  if (exceptionSplit.length === 2) {
    const basePart = exceptionSplit[0].trim();
    const excludePart = exceptionSplit[1].trim();
    const isBaseAll = /^(everything|all|all task|all node|every task|every node|whole list|)$/.test(basePart);

    if (isBaseAll) {
      const excludedIndices = new Set();
      excludePart.split(/(?:,|\band\b|&|\bplus\b)/i).forEach(seg => {
        resolveTargetIndices(seg).forEach(i => excludedIndices.add(i));
      });
      state.nodes.forEach((_, idx) => {
        if (!excludedIndices.has(idx)) matchedIndices.add(idx);
      });
    }
  } else if (/^(everything|all|all task|all node|every task|every node|whole list)$/.test(payload)) {
    state.nodes.forEach((_, idx) => matchedIndices.add(idx));
  } else {
    const segments = payload.split(/(?:,|\band\b|&|\bplus\b)/i);
    segments.forEach(seg => {
      resolveTargetIndices(seg).forEach(i => matchedIndices.add(i));
    });
  }

  if (matchedIndices.size === 0) return;

  const actionKey = `${targetState}:${Array.from(matchedIndices).sort().join(',')}`;
  if (!shouldExecuteDeduplicated(actionKey, 1700)) return;

  let newlyCompleted = false;
  matchedIndices.forEach(idx => {
    if (state.nodes[idx] && state.nodes[idx].done !== targetState) {
      state.nodes[idx].done = targetState;
      if (targetState) newlyCompleted = true;
    }
  });

  renderCanvas();
  onProgressUpdate(newlyCompleted);
}