import { state, STUDIO_PALETTES } from './state.js';
import { COMMANDS } from './commands.js';
import {
  renderCanvas,
  renderConnections,
  pushHistorySnapshot,
  undoCanvasAction,
  redoCanvasAction,
  focusOnNode,
  focusOnGroup,
  zoomOutRestore,
  setZoomPercent,
  recenterToOrigin,
  deleteAllCanvasTasks,
  expandWorkspace,
  contractWorkspace,
  kickEverythingOutOfGroups,
  moveNodesByDelta,
  moveGroupByDelta,
  reorderNodesLayout,
  deleteNodeAndBridge,
  connectNodeIds,
  disconnectNodeIds,
  disconnectAllConnections,
  createNewGroup,
  setAllGroupsVisibility,
  showOnlySpecificGroup,
  startGroupAwareAnimation,
  stopGroupAwareAnimation,
  renameGroup,
  renameTaskNode,
  assignTasksToGroup,
  distributeTasksAcrossAllGroups,
  deleteGroupById,
  linkGroupsDoubleLine
} from './canvas.js';
import { downloadFullCanvasMapPNG } from './share.js';

const WORD_NUMS = {
  zero: 0, one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5,
  six: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100
};

let recognition = null;
let micStream = null;
let isMicOn = false;
let onProgressUpdate = () => {};
let lastExecutedKey = '';
let lastExecutedAt = 0;
let commandDebounceTimer = null;

function parseWordNumber(val) {
  if (!val) return -1;
  const lower = String(val).toLowerCase().trim();
  if (/^\d+$/.test(lower)) return parseInt(lower, 10);
  return Object.prototype.hasOwnProperty.call(WORD_NUMS, lower) ? WORD_NUMS[lower] : -1;
}

function setTaskDoneByIndex(idx, doneState) {
  if (idx < 0 || idx >= state.nodes.length) return false;
  if (!shouldExecuteDeduplicated(`cmd:item-done:${idx}:${doneState}`, 1400)) return false;
  pushHistorySnapshot();
  const newlyCompleted = doneState && !state.nodes[idx].done;
  state.nodes[idx].done = doneState;
  renderCanvas();
  onProgressUpdate(newlyCompleted);
  return true;
}

function runRegistryCommands(normalized) {
  const helpers = { parseWordNumber, setTaskDoneByIndex };

  for (const cmd of COMMANDS) {
    if (Array.isArray(cmd.triggers)) {
      const matchedTrigger = cmd.triggers.find(t => normalized === t.toLowerCase() || new RegExp(`\\b${t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(normalized));
      if (matchedTrigger) {
        if (!shouldExecuteDeduplicated(`reg:${cmd.id}`, 1300)) return true;
        cmd.run(null, helpers);
        return true;
      }
    }

    if (cmd.pattern instanceof RegExp) {
      const match = normalized.match(cmd.pattern);
      if (match) {
        if (!shouldExecuteDeduplicated(`reg:${cmd.id}:${match[0]}`, 1300)) return true;
        cmd.run(match, helpers);
        return true;
      }
    }
  }

  return false;
}

export function initVoiceModule(updateProgressFn) {
  onProgressUpdate = updateProgressFn;

  const toggleBtn = document.getElementById('mic-toggle-btn');
  const statusEl = document.getElementById('mic-status-text');
  const feedbackEl = document.getElementById('mic-transcript-pill');
  const micWidget = document.getElementById('voice-widget');

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition || !toggleBtn || !statusEl) {
    if (statusEl) statusEl.textContent = 'Unsupported browser (use Chrome/Edge)';
    if (toggleBtn) toggleBtn.disabled = true;
    return;
  }

  function createRecognizer() {
    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = 'en-IN';

    rec.onstart = () => {
      micWidget?.classList.add('listening');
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

      if (feedbackEl) showTranscriptFeedback(`Heard: "${transcript}"`, feedbackEl);
      const liveCreateEl = document.getElementById('vcreate-live-status');
      if (liveCreateEl) liveCreateEl.textContent = `Heard: "${transcript}"`;

      clearTimeout(commandDebounceTimer);
      if (hasFinal) {
        processVoiceCommand(transcript);
      } else {
        commandDebounceTimer = setTimeout(() => processVoiceCommand(transcript), 420);
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        isMicOn = false;
        micWidget?.classList.remove('listening');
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
        micWidget?.classList.remove('listening');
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

  if (isMicOn || !window._createVoiceRecognizer) return;

  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const track = micStream.getAudioTracks()[0];
    const micLabel = track && track.label ? track.label.slice(0, 26) : 'Active Mic';
    if (statusEl) statusEl.textContent = `Listening (${micLabel})`;
  } catch (_) {
    if (statusEl) statusEl.textContent = 'Mic access denied or no mic found';
    return;
  }

  isMicOn = true;
  micWidget?.classList.add('listening');
  if (toggleBtn) {
    toggleBtn.textContent = 'Mic ON';
    toggleBtn.classList.add('active');
  }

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
  micWidget?.classList.remove('listening');
  if (toggleBtn) {
    toggleBtn.textContent = 'Mic OFF';
    toggleBtn.classList.remove('active');
  }
  if (statusEl) statusEl.textContent = 'Session-only • No audio saved';
}

function showTranscriptFeedback(msg, el) {
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function normalizeSpokenNumbers(text) {
  let out = text.toLowerCase()
    .replace(/\b(please|kindly|can you|could you|just|hey|uh|um|like)\b/g, ' ')
    .replace(/\bfrom\s+group\b/g, ' FROM_GRP')
    .replace(/\b(to|into|in|inside|with)\s+group\b/g, ' PREP_GROUP')
    .replace(/\bmove\s+to\s+(the\s+)?(left|right|up|down)\b/g, 'move $2')
    .replace(/\bfrom\s+(?:task\s+|node\s+|group\s+)?(\d+|[a-z]+)\s+(?:to|through)\s+(?:task\s+|node\s+|group\s+)?(\d+|[a-z]+)\b/g, (m) => {
      return m.replace(/\s+(?:to|through)\s+/, ' RANGE_TO ');
    })
    .replace(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:to|through)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/g, '$1 RANGE_TO $2');

  out = out.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+(one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t, o) => {
    return String(WORD_NUMS[t] + WORD_NUMS[o]);
  });

  Object.entries(WORD_NUMS).forEach(([word, num]) => {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    out = out.replace(regex, String(num));
  });

  return out
    .replace(/RANGE_TO/g, 'to')
    .replace(/PREP_GROUP/g, 'to group')
    .replace(/FROM_GRP/g, 'from group')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(str) {
  return str.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function shouldExecuteDeduplicated(actionKey, windowMs = 1500) {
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

function resolveIndicesInsideGroup(rawTaskPart, groupId) {
  const grpNodes = state.nodes.filter(n => n.groupId === groupId);
  if (grpNodes.length === 0) return [];

  const matchedIds = new Set();
  const cleanTaskPart = cleanText(rawTaskPart);

  const numMatch = cleanTaskPart.match(/\b(\d+)\b/);
  if (numMatch) {
    const localIdx = parseInt(numMatch[1], 10) - 1;
    if (localIdx >= 0 && localIdx < grpNodes.length) {
      matchedIds.add(grpNodes[localIdx].id);
    }
  } else if (cleanTaskPart.length >= 2) {
    grpNodes.forEach(nd => {
      if (cleanText(nd.title).includes(cleanTaskPart)) matchedIds.add(nd.id);
    });
  }

  return Array.from(matchedIds);
}

function resolveOrderedTargetIndices(rawPayload) {
  const ordered = [];
  const seen = new Set();
  const total = state.nodes.length;
  if (!rawPayload || total === 0) return ordered;

  const cleanedPayload = rawPayload.replace(/\bfrom\b/gi, ' ').trim();
  const segments = cleanedPayload.split(/(?:,|\band\b|&|\bplus\b|\bthen\b)/i);
  segments.forEach(rawSeg => {
    const seg = rawSeg.trim();
    if (!seg) return;

    const rangeMatch = seg.match(/\b(?:task\s+|node\s+)?(\d+)\s*(?:to|through|-)\s*(?:task\s+|node\s+)?(\d+)\b/);
    if (rangeMatch) {
      const lo = Math.min(parseInt(rangeMatch[1], 10), parseInt(rangeMatch[2], 10));
      const hi = Math.min(total, Math.max(parseInt(rangeMatch[1], 10), parseInt(rangeMatch[2], 10)));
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

    const phrase = cleanText(seg.replace(/\b(task|tasks|node|nodes|number|the|my|a|an)\b/g, ' '));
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
      if (cmdWords.every(w => titleWords.includes(w))) candidateMatches.push(idx);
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
  const seg = rawSegment.replace(/\bfrom\b/gi, ' ').trim();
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

  const rangeRegex = /\b(?:task\s+|node\s+)?(\d+)\s*(?:to|through|-)\s*(?:task\s+|node\s+)?(\d+)\b/g;
  let rangeMatch;
  let foundNumeric = false;
  while ((rangeMatch = rangeRegex.exec(seg)) !== null) {
    foundNumeric = true;
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const lo = Math.min(start, end);
    const hi = Math.min(total, Math.max(start, end));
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

  const phrase = cleanText(seg.replace(/\b(task|tasks|node|nodes|number|mark|set|as|the|my|a|an|both|is|are)\b/g, ' '));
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
    if (cmdWords.every(w => titleWords.includes(w))) candidateMatches.push(idx);
  });
  if (candidateMatches.length === 1) matched.add(candidateMatches[0]);

  return matched;
}

function parseStagedTaskPayload(rawAfterCreate) {
  let text = rawAfterCreate.replace(/^(?:a\s+|an\s+|the\s+|new\s+)?(?:task|tasks|node|nodes|item|items)?\s*/i, '').trim();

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

function parseMoveCommand(normalized) {
  const moveMatch = normalized.match(/\bmove\s+(.+)$/);
  if (!moveMatch) return null;

  const body = moveMatch[1].trim();
  let dir = null;

  if (/\b(up|upward|upwards|above|top)\b/.test(body)) dir = 'up';
  else if (/\b(down|downward|downwards|below|bottom)\b/.test(body)) dir = 'down';
  else if (/\b(left|leftward|leftwards)\b/.test(body)) dir = 'left';
  else if (/\b(right|rightward|rightwards)\b/.test(body)) dir = 'right';

  if (!dir) return null;

  let pixels = 140;
  const stepsMatch = body.match(/\b(\d+)\s*(?:step|steps|unit|units|block|blocks)\b/);
  if (stepsMatch) {
    pixels = Math.max(20, parseInt(stepsMatch[1], 10) * 22);
  } else if (/\b(a\s+little(\s+bit)?|little(\s+bit)?|slightly|tiny\s+bit)\b/.test(body)) {
    pixels = 45;
  } else if (/\b(a\s+bit|bit)\b/.test(body)) {
    pixels = 105;
  } else if (/\b(far(\s+away)?|way\s+out|a\s+lot|much)\b/.test(body)) {
    pixels = 340;
  }

  const targetStr = body
    .replace(/\b(\d+)\s*(?:step|steps|unit|units|block|blocks)\b/g, ' ')
    .replace(/\b(a\s+little(\s+bit)?|little(\s+bit)?|slightly|tiny\s+bit|a\s+bit|bit|far(\s+away)?|way\s+out|a\s+lot|much)\b/g, ' ')
    .replace(/\b(up|upward|upwards|above|top|down|downward|downwards|below|bottom|left|leftward|leftwards|right|rightward|rightwards|to|the|by)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!targetStr) return null;

  const dx = dir === 'right' ? pixels : dir === 'left' ? -pixels : 0;
  const dy = dir === 'down' ? pixels : dir === 'up' ? -pixels : 0;
  return { targetStr, dx, dy, dir, pixels };
}

function handleCanvasControlCommands(normalized) {
  if (runRegistryCommands(normalized)) return true;

  const vcreateModal = document.getElementById('voice-create-modal');
  const isQuickCreateOpen = vcreateModal && !vcreateModal.classList.contains('hidden');

  if (/^(?:please\s+)?(?:undo|undo last|undo action|piche karo)$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:undo', 1100)) return true;
    undoCanvasAction();
    return true;
  }
  if (/^(?:please\s+)?(?:redo|redo last|redo action|aage karo)$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:redo', 1100)) return true;
    redoCanvasAction();
    return true;
  }

  if (/\b(approve|approved|confirm|accept|create it|build it|haan|yes)\b/.test(normalized) && !/\bcreate\s+task/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-approve', 1300)) return true;
    window._approveCreationBar?.();
    return true;
  }

  if (/\b(deny|denied|cancel|reject|discard|nahi)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:sc-deny', 1300)) return true;
    window._denyCreationBar?.();
    return true;
  }

  if (/\b(recenter everything|recenter|re centre everything|re centre|back to origin|go to origin|center origin)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:recenter-origin', 1400)) return true;
    recenterToOrigin();
    return true;
  }

  if (/\b(delete all tasks|delete all|clear all tasks|remove all tasks|wipe canvas|delete everything)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:stage-delete-all', 1500)) return true;
    window._showSoloPanel?.('creation');
    window._stageDeleteAllConfirmation?.();
    return true;
  }

  if (/\b(close guide|hide guide|close voice guide|close command guide|guide band karo)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:close-guide', 1300)) return true;
    document.getElementById('voice-vocab-drawer')?.classList.add('hidden');
    document.getElementById('tutorial-popup')?.classList.add('hidden');
    const arrow = document.getElementById('vocab-arrow');
    if (arrow) arrow.innerHTML = '&#9652;';
    return true;
  }

  const moveCmd = parseMoveCommand(normalized);
  if (moveCmd) {
    const key = `cmd:move:${moveCmd.targetStr}:${moveCmd.dir}:${moveCmd.pixels}`;
    if (!shouldExecuteDeduplicated(key, 1200)) return true;

    const grpMatch = moveCmd.targetStr.match(/^group\s+(.+)$/);
    if (grpMatch) {
      const grp = findGroupByToken(grpMatch[1]);
      if (grp && !grp._virtual) moveGroupByDelta(grp.id, moveCmd.dx, moveCmd.dy);
      return true;
    }

    const targets = resolveOrderedTargetIndices(moveCmd.targetStr);
    if (targets.length > 0) {
      moveNodesByDelta(targets, moveCmd.dx, moveCmd.dy);
      return true;
    }
  }

  if (/\b(expand|spread out|expand workspace|expand all|expand groups)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:expand', 1400)) return true;
    expandWorkspace();
    return true;
  }

  if (/\b(contract|compact|bring together|pull together|contract workspace|contract all)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:contract', 1400)) return true;
    contractWorkspace();
    return true;
  }

  if (/\b(kick everything out|kick all out|ungroup all|remove all groups|dissolve all groups)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:kick-all', 1500)) return true;
    kickEverythingOutOfGroups();
    return true;
  }

  if (/^(?:create|make|banao)\s+(?:a\s+|an\s+|the\s+|new\s+)?(?:task|tasks|node)?$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:open-vcreate', 1500)) return true;
    window._showSoloPanel?.('creation');
    window._openCreationBar?.();
    vcreateModal?.classList.remove('hidden');
    return true;
  }

  const createWithPayloadMatch = normalized.match(/^(?:create|make)\s+(.+)$/);
  if (createWithPayloadMatch && !/^(?:from\s+)?group\b/.test(createWithPayloadMatch[1])) {
    const { items, targetGroupId } = parseStagedTaskPayload(createWithPayloadMatch[1]);
    if (items.length > 0 && shouldExecuteDeduplicated(`cmd:stage:${items.join(',')}:${targetGroupId}`, 1500)) {
      window._showSoloPanel?.('creation');
      vcreateModal?.classList.add('hidden');
      window._stageCreationBarTasks?.(items, targetGroupId, normalized);
    }
    return true;
  }

  if (isQuickCreateOpen) {
    const { items, targetGroupId } = parseStagedTaskPayload(normalized);
    if (items.length > 0 && shouldExecuteDeduplicated(`cmd:modal-stage:${items.join(',')}`, 1500)) {
      vcreateModal.classList.add('hidden');
      window._stageCreationBarTasks?.(items, targetGroupId, normalized);
      return true;
    }
  }

  if (/\b(turn off mic|mic off|stop listening|mic band karo|disable mic|close mic)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:mic-off', 1500)) return true;
    stopVoiceMic();
    return true;
  }

  if (/\b(show (all )?controls|open controls|controls dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:hud-show', 1400)) return true;
    window._setHudVisible?.(true);
    return true;
  }
  if (/\b(show voice control|open voice control|show mic control)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:solo-voice', 1400)) return true;
    window._showSoloPanel?.('voice');
    return true;
  }
  if (/\b(show toolbar|open toolbar|show side toolbar|show sidebar)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:solo-toolbar', 1400)) return true;
    window._showSoloPanel?.('toolbar');
    return true;
  }
  if (/\b(show focus timer|open focus timer|show timer|show pomodoro)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:solo-timer', 1400)) return true;
    window._showSoloPanel?.('timer');
    return true;
  }
  if (/\b(show creation bar|open creation bar)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:solo-creation', 1400)) return true;
    window._showSoloPanel?.('creation');
    window._openCreationBar?.();
    return true;
  }
  if (/\b(close creation bar|hide creation bar|minimize creation bar)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:close-creation', 1400)) return true;
    document.getElementById('creation-bar-widget')?.classList.add('collapsed');
    return true;
  }

  const progressWidget = document.getElementById('progress-widget');
  if (/\b(progression bar band karo|progress bar band karo|turn off (the )?progress(ion)? bar|hide progress(ion)?( bar)?|close progress(ion)?( bar)?)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-close')) return true;
    progressWidget?.classList.remove('expanded');
    return true;
  }
  if (/\b(done wale dikhao|show (all )?(which are |that are )?done|need to see (the )?done|show completed)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-done')) return true;
    window._showSoloPanel?.('progress');
    window._openProgressWithFilter?.('done');
    return true;
  }
  if (/\b(to\s*do dikhao|todo dikhao|jo nahi hue|jo nahi hua|remaining dikhao|pending dikhao|show (all )?(to\s*do|todo|pending|remaining|not done))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-todo')) return true;
    window._showSoloPanel?.('progress');
    window._openProgressWithFilter?.('todo');
    return true;
  }
  if (/\b(show (the )?progress(ion)?( bar)?|open (the )?progress(ion)?( bar)?|progress dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-open')) return true;
    window._showSoloPanel?.('progress');
    window._openProgressWithFilter?.('all');
    return true;
  }

  const renameGroupDirectMatch = normalized.match(/\brename\s+(?:the\s+)?group\s+(\d+)\s+(?:to|as)\s+(.+)$/);
  if (renameGroupDirectMatch) {
    const gId = parseInt(renameGroupDirectMatch[1], 10);
    const newName = renameGroupDirectMatch[2].trim();
    if (!shouldExecuteDeduplicated(`cmd:rename-grp:${gId}:${newName}`, 1600)) return true;
    window._showSoloPanel?.('toolbar');
    renameGroup(gId, newName);
    return true;
  }
  const renameGroupFocusMatch = normalized.match(/\brename\s+(?:the\s+)?group(?:\s+(\d+))?$/);
  if (renameGroupFocusMatch) {
    const gId = renameGroupFocusMatch[1]
      ? parseInt(renameGroupFocusMatch[1], 10)
      : (state.selectedGroupId || state.groups[state.groups.length - 1]?.id);
    if (gId && shouldExecuteDeduplicated(`cmd:rename-grp-focus:${gId}`, 1600)) {
      window._showSoloPanel?.('toolbar');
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
    if (shouldExecuteDeduplicated(`cmd:rename-task-focus:${idx}`, 1600)) renameTaskNode(idx, null);
    return true;
  }

  // Group visibility: "don't show groups", "show group 5", "show groups"
  if (/\b(don'?t show groups|do not show groups|hide groups|groups chupao|hide group outlines)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:groups-hide', 1400)) return true;
    setAllGroupsVisibility(false);
    return true;
  }

  const showSpecificGroupMatch = normalized.match(/\b(?:show|display|highlight)\s+group\s+(.+)$/);
  if (showSpecificGroupMatch) {
    const grp = findGroupByToken(showSpecificGroupMatch[1]);
    if (grp && !grp._virtual) {
      if (!shouldExecuteDeduplicated(`cmd:show-grp:${grp.id}`, 1400)) return true;
      showOnlySpecificGroup(grp.id);
    }
    return true;
  }

  if (/\b(show groups|display groups|groups dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:groups-show', 1400)) return true;
    setAllGroupsVisibility(true);
    return true;
  }

  const linkGroupsMatch = normalized.match(/\b(?:link|connect)\s+(?:the\s+)?group\s+(.+?)\s+(?:with|and|to)\s+(?:the\s+)?group\s+(.+)$/);
  if (linkGroupsMatch) {
    const grpA = findGroupByToken(linkGroupsMatch[1]);
    const grpB = findGroupByToken(linkGroupsMatch[2]);
    if (grpA && grpB && grpA.id !== grpB.id) {
      if (!shouldExecuteDeduplicated(`cmd:link-grp:${grpA.id}:${grpB.id}`, 1500)) return true;
      setAllGroupsVisibility(true);
      linkGroupsDoubleLine(grpA.id, grpB.id);
    }
    return true;
  }

  const zoomGroupMatch = normalized.match(/\b(?:focus|zoom(?:\s+in)?)\s+(?:on\s+)?(?:the\s+)?group\s+(.+)$/);
  if (zoomGroupMatch) {
    const grp = findGroupByToken(zoomGroupMatch[1]);
    if (grp && !grp._virtual) {
      if (!shouldExecuteDeduplicated(`cmd:zoom-grp:${grp.id}`, 1500)) return true;
      focusOnGroup(grp.id);
    }
    return true;
  }

  const delGroupWithTasksMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?group(?:\s+(\d+))?\s+(?:with|and)\s+(?:the\s+)?tasks?\b/);
  if (delGroupWithTasksMatch) {
    const gId = delGroupWithTasksMatch[1]
      ? parseInt(delGroupWithTasksMatch[1], 10)
      : (state.selectedGroupId || (state.groups[state.groups.length - 1]?.id));
    if (gId && shouldExecuteDeduplicated(`cmd:del-grp-tasks:${gId}`, 1600)) deleteGroupById(gId, true);
    return true;
  }

  const delGroupOnlyMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?group(?:\s+(\d+))?\b/);
  if (delGroupOnlyMatch) {
    const gId = delGroupOnlyMatch[1]
      ? parseInt(delGroupOnlyMatch[1], 10)
      : (state.selectedGroupId || (state.groups[state.groups.length - 1]?.id));
    if (gId && shouldExecuteDeduplicated(`cmd:del-grp:${gId}`, 1600)) deleteGroupById(gId, false);
    return true;
  }

  if (/\b(?:add|put|assign|move)\s+(?:all\s+)?tasks?\s+(?:in|into|to)\s+all(?:\s+groups)?\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:assign-all-grps', 1600)) return true;
    setAllGroupsVisibility(true);
    distributeTasksAcrossAllGroups();
    return true;
  }

  const assignGroupByNumMatch = normalized.match(/\b(?:add|move|put|assign)\s+(?:from\s+)?(?:the\s+)?(.+?)\s+(?:to|into|in|inside)\s+(?:the\s+)?group(?:\s+(\d+))?\b/);
  if (assignGroupByNumMatch && !/^group\b/.test(assignGroupByNumMatch[1].trim())) {
    const targets = resolveOrderedTargetIndices(assignGroupByNumMatch[1]);
    const targetGrpId = assignGroupByNumMatch[2]
      ? parseInt(assignGroupByNumMatch[2], 10)
      : (state.selectedGroupId || state.groups[state.groups.length - 1]?.id || 1);
    if (targets.length > 0 && shouldExecuteDeduplicated(`cmd:assign-grp:${targets.length}:${targets[0]}:${targetGrpId}`, 1600)) {
      setAllGroupsVisibility(true);
      assignTasksToGroup(targets, targetGrpId);
    }
    return true;
  }

  const addGroupRangeMatch = normalized.match(/\b(?:add|create|new|make)\s+from\s+group\s+(\d+)\s+(?:to|through|-)\s+(?:group\s+)?(\d+)\b/);
  if (addGroupRangeMatch) {
    const startG = parseInt(addGroupRangeMatch[1], 10);
    const endG = parseInt(addGroupRangeMatch[2], 10);
    const lo = Math.max(1, Math.min(startG, endG));
    const hi = Math.min(200, Math.max(startG, endG));
    if (shouldExecuteDeduplicated(`cmd:add-grp-range:${lo}:${hi}`, 1600)) {
      window._showSoloPanel?.('toolbar');
      setAllGroupsVisibility(true);
      for (let g = lo; g <= hi; g++) {
        if (!state.groups.some(existing => existing.id === g)) createNewGroup(g);
      }
    }
    return true;
  }

  const addGroupMatch = normalized.match(/\b(?:add|create|new|make)\s+(?:a\s+|an\s+|the\s+)?group(?:\s+(\d+))?\b/);
  if (addGroupMatch) {
    const reqNum = addGroupMatch[1] ? parseInt(addGroupMatch[1], 10) : null;
    if (!shouldExecuteDeduplicated(`cmd:add-grp:${reqNum || 'next'}`, 1400)) return true;
    window._showSoloPanel?.('toolbar');
    setAllGroupsVisibility(true);
    createNewGroup(reqNum);
    return true;
  }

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

  const fromGroupDeleteMatch = normalized.match(/\b(?:delete|remove)\s+(?:the\s+)?(.+?)\s+from\s+group\s+(.+)$/);
  if (fromGroupDeleteMatch) {
    const grp = findGroupByToken(fromGroupDeleteMatch[2]);
    if (grp && !grp._virtual) {
      const idsToDelete = resolveIndicesInsideGroup(fromGroupDeleteMatch[1], grp.id);
      if (idsToDelete.length > 0 && shouldExecuteDeduplicated(`cmd:del-from-grp:${grp.id}:${idsToDelete.join(',')}`, 1600)) {
        idsToDelete.forEach(id => deleteNodeAndBridge(id));
      }
    }
    return true;
  }

  const deleteMatch = normalized.match(/\b(?:delete|remove)\s+(?:from\s+)?(?:the\s+)?(.+)$/);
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
      pushHistorySnapshot();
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
      pushHistorySnapshot();
      for (let i = 0; i < targets.length - 1; i++) {
        const nodeA = state.nodes[targets[i]];
        const nodeB = state.nodes[targets[i + 1]];
        if (nodeA && nodeB) connectNodeIds(nodeA.id, nodeB.id);
      }
      renderConnections();
      return true;
    }
  }

  // Percentage Zoom In / Zoom Out ("zoom out 50%", "zoom in 75%", "zoom out 100%", "zoom in 200%")
  const zoomPctMatch = normalized.match(/\bzoom\s+(?:in|out)?\s*(?:to\s+)?(\d+)\s*%?\b/);
  if (zoomPctMatch) {
    const pct = parseInt(zoomPctMatch[1], 10);
    if (!shouldExecuteDeduplicated(`cmd:zoom-pct:${pct}`, 1200)) return true;
    setZoomPercent(pct);
    return true;
  }

  // Smart Zoom Out back to normal view showing nearby items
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
      if (node && shouldExecuteDeduplicated(`cmd:focus:${node.id}`, 1600)) focusOnNode(node.id);
      return true;
    }
  }

  // Focus Timer (supports 50 minutes, 25 minutes, or any spoken minutes)
  const timerMinsMatch = normalized.match(/\b(?:focus\s+timer|timer chalao|start\s+(?:the\s+)?(?:focus\s+)?timer|start\s+(?:the\s+)?(?:pomodoro|focus))\s*(?:for\s+)?(\d+)\s*(?:min|mins|minute|minutes)?\b/);
  if (timerMinsMatch) {
    const mins = parseInt(timerMinsMatch[1], 10);
    if (!shouldExecuteDeduplicated(`cmd:timer-mins:${mins}`, 1500)) return true;
    window._showSoloPanel?.('timer');
    window._setPomodoroMinutesAndStart?.(mins);
    return true;
  }
  if (/\b(timer chalao|start (?:the )?(?:focus\s+)?timer|start (?:the )?(?:pomodoro|focus)|resume (?:the )?(?:timer|pomodoro|focus))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-start')) return true;
    window._showSoloPanel?.('timer');
    const startBtn = document.getElementById('pomo-start-btn');
    if (startBtn && startBtn.textContent === 'Start') startBtn.click();
    return true;
  }
  if (/\b(timer roko|timer band karo|pause (?:the )?(?:timer|pomodoro|focus)|stop (?:the )?(?:timer|pomodoro|focus))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-pause')) return true;
    const startBtn = document.getElementById('pomo-start-btn');
    if (startBtn && startBtn.textContent === 'Pause') startBtn.click();
    return true;
  }
  if (/\breset\s+(?:the\s+)?(timer|pomodoro|focus)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-reset')) return true;
    document.getElementById('pomo-reset-btn')?.click();
    return true;
  }

  if (/\b(close share|close the share|share band karo|hide share)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-close', 1400)) return true;
    document.getElementById('share-modal')?.classList.add('hidden');
    return true;
  }
  if (/^(?:download\s+|export\s+|save\s+)?map$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-map', 2000)) return true;
    downloadFullCanvasMapPNG();
    return true;
  }
  if (/\b(download result|save result|export result|share\s+and\s+download)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-download', 2200)) return true;
    document.getElementById('open-share-btn')?.click();
    setTimeout(() => document.getElementById('share-download-btn')?.click(), 220);
    return true;
  }
  if (/^(open\s+)?share(\s+modal|\s+card|\s+progress)?$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-open', 1800)) return true;
    document.getElementById('open-share-btn')?.click();
    return true;
  }

  // Group-Scoped Animation ("animate group 1") & Full Group-Chained Animation ("animate" / "start animation")
  const animGroupMatch = normalized.match(/\b(?:animate|start\s+animation\s+(?:for|on)?)\s+group\s+(.+)$/);
  if (animGroupMatch) {
    const grp = findGroupByToken(animGroupMatch[1]);
    if (grp && !grp._virtual) {
      if (!shouldExecuteDeduplicated(`cmd:anim-grp:${grp.id}`, 1400)) return true;
      startGroupAwareAnimation(grp.id);
    }
    return true;
  }

  if (/\b(start|play)\s+(the\s+)?animation\b|^animate$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:anim-play', 1400)) return true;
    startGroupAwareAnimation(null);
    return true;
  }
  if (/\b(stop|pause)\s+(the\s+)?animation\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:anim-stop', 1400)) return true;
    stopGroupAwareAnimation();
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
    pushHistorySnapshot();
    state.nodes.forEach(n => { n.done = false; });
    renderCanvas();
    onProgressUpdate(false);
    return;
  }

  if (/^(all right|alright|okay|ok)?\s*(everything done|all done|all task done|whole list finished|clear everything|completed all|we are done|we're done)$/.test(normalized)) {
    if (state.nodes.length === 0 || !shouldExecuteDeduplicated('global:done')) return;
    pushHistorySnapshot();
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
    .replace(/\b(all right|alright|okay|ok|from|mark|set|make|is|are|as|my|the|a|an|both)\b/g, ' ')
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
    payload.split(/(?:,|\band\b|&|\bplus\b)/i).forEach(seg => {
      resolveTargetIndices(seg).forEach(i => matchedIndices.add(i));
    });
  }

  if (matchedIndices.size === 0) return;

  const actionKey = `${targetState}:${Array.from(matchedIndices).sort().join(',')}`;
  if (!shouldExecuteDeduplicated(actionKey, 1500)) return;

  pushHistorySnapshot();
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