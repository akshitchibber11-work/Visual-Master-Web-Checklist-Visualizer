import { state } from './state.js';
import { renderCanvas, focusOnNode, reorderNodesLayout } from './canvas.js';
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
    if (isMicOn) {
      stopVoiceMic();
    } else {
      startVoiceMic();
    }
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

function normalizeSpokenNumbers(text) {
  let out = text.toLowerCase()
    .replace(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:to|through)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/g, '$1 RANGE_TO $2');

  Object.entries(WORD_NUMS).forEach(([word, num]) => {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    out = out.replace(regex, String(num));
  });
  return out.replace(/RANGE_TO/g, 'to');
}

function cleanText(str) {
  return str.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function shouldExecuteDeduplicated(actionKey, windowMs = 2000) {
  const now = Date.now();
  if (actionKey === lastExecutedKey && now - lastExecutedAt < windowMs) return false;
  lastExecutedKey = actionKey;
  lastExecutedAt = now;
  return true;
}

function ensureHudVisible() {
  const hud = document.getElementById('workspace-hud');
  const btn = document.getElementById('master-hud-toggle');
  if (hud && hud.classList.contains('hud-hidden') && btn) {
    btn.click();
  }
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
    const num = parseInt(numMatch[1], 10);
    if (num >= 1 && num <= total) matched.add(num - 1);
  }

  if (foundNumeric) return matched;

  const phrase = cleanText(
    seg.replace(/\b(task|tasks|node|nodes|number|mark|set|as|the|my|both|is|are|just|please)\b/g, ' ')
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

function handleCanvasControlCommands(normalized) {
  // 1. TURN OFF MIC (Requires manual toggle back ON)
  if (/\b(turn off mic|mic off|stop listening|mic band karo|disable mic|close mic)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:mic-off', 1500)) return true;
    stopVoiceMic();
    return true;
  }

  // 2. PROGRESS BAR & FILTERED VIEWS (ENGLISH + HINGLISH)
  const progressWidget = document.getElementById('progress-widget');
  // Close / Hide progress bar
  if (/\b(progression bar band karo|progress bar band karo|turn off (the )?progress(ion)? bar|hide progress(ion)?( bar)?|close progress(ion)?( bar)?)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-close')) return true;
    progressWidget?.classList.remove('expanded');
    return true;
  }

  // Filter: DONE tasks ("show all which are done", "done wale dikhao", "i need to see the done")
  if (/\b(done wale dikhao|show (all )?(which are |that are )?done|need to see (the )?done|show completed)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-done')) return true;
    ensureHudVisible();
    window._openProgressWithFilter?.('done');
    return true;
  }

  // Filter: TO-DO / PENDING tasks ("to do dikhao", "todo dikhao", "jo nahi hue wo dikhao", "jo nahi hua wo dikhao")
  if (/\b(to\s*do dikhao|todo dikhao|jo nahi hue|jo nahi hua|remaining dikhao|pending dikhao|show (all )?(to\s*do|todo|pending|remaining|not done))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-todo')) return true;
    ensureHudVisible();
    window._openProgressWithFilter?.('todo');
    return true;
  }

  // Open general progress bar ("show progress bar", "show progression bar", "open progress")
  if (/\b(show (the )?progress(ion)?( bar)?|open (the )?progress(ion)?( bar)?|progress dikhao)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:progress-open')) return true;
    ensureHudVisible();
    window._openProgressWithFilter?.('all');
    return true;
  }

  // 3. POMODORO TIMER ("timer chalao", "start timer", "pause timer", "reset timer")
  if (/\b(timer chalao|start (the )?(timer|pomodoro|focus)|resume (the )?(timer|pomodoro|focus))\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:timer-start')) return true;
    ensureHudVisible();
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

  // 4. BATCH LIST ("add on batch list", "rewrite batch list")
  if (/\b(add\s*on batch list|open add\s*on|batch list add\s*on)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:batch-addon')) return true;
    ensureHudVisible();
    const batchWidget = document.getElementById('batch-widget');
    batchWidget?.classList.remove('collapsed');
    document.querySelector('.batch-tab[data-mode="addon"]')?.click();
    document.getElementById('batch-textarea')?.focus();
    return true;
  }
  if (/\b(rewrite batch list|open rewrite|batch list rewrite)\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:batch-rewrite')) return true;
    ensureHudVisible();
    const batchWidget = document.getElementById('batch-widget');
    batchWidget?.classList.remove('collapsed');
    document.querySelector('.batch-tab[data-mode="rewrite"]')?.click();
    document.getElementById('batch-textarea')?.focus();
    return true;
  }

  // 5. SHARE & SHARE + DOWNLOAD ("share", "share and download")
  if (/\bshare\s+and\s+download\b/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-download', 2500)) return true;
    ensureHudVisible();
    document.getElementById('open-share-btn')?.click();
    setTimeout(() => {
      document.getElementById('share-download-btn')?.click();
    }, 250);
    return true;
  }
  if (/^(please\s+|open\s+)?share(\s+modal|\s+card|\s+progress)?$/.test(normalized)) {
    if (!shouldExecuteDeduplicated('cmd:share-open', 2000)) return true;
    ensureHudVisible();
    document.getElementById('open-share-btn')?.click();
    return true;
  }

  // 6. ANIMATION WALKTHROUGH ("start animation", "stop animation")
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

  // 7. TOPOLOGY REORDER ("reorder circle", "reorder grid", "reorder triangle", "reorder rectangle")
  const topoMatch = normalized.match(/\breorder\s+(?:in\s+|to\s+|as\s+)?(grid|circle|circular|rectangle|triangle|pyramid)\b/);
  if (topoMatch) {
    const rawTopo = topoMatch[1];
    const map = { grid: 'grid', circle: 'circle', circular: 'circle', rectangle: 'rectangle', triangle: 'triangle', pyramid: 'triangle' };
    const topo = map[rawTopo] || 'grid';
    if (!shouldExecuteDeduplicated(`cmd:reorder:${topo}`)) return true;
    reorderNodesLayout(topo);
    return true;
  }

  // 8. FOCUS / ZOOM ("focus on mathematics", "zoom in on task 3")
  const focusMatch = normalized.match(/\b(?:focus|zoom(?:\s+in)?)\s+(?:on\s+)?(.+)$/);
  if (focusMatch) {
    const targets = resolveTargetIndices(focusMatch[1]);
    if (targets.size === 1) {
      const idx = Array.from(targets)[0];
      const node = state.nodes[idx];
      if (node && shouldExecuteDeduplicated(`cmd:focus:${node.id}`)) {
        focusOnNode(node.id);
      }
      return true;
    }
  }

  return false;
}

function processVoiceCommand(rawTranscript) {
  const normalized = normalizeSpokenNumbers(rawTranscript);

  // 1. Check UI, Mic, Progress, Timer, Batch List, Share, Animation & Focus Commands
  if (handleCanvasControlCommands(normalized)) return;

  // 2. Global Reset / Undo All shortcuts
  if (/\b(nothing done|reset all|clear all checks|undo everything|all incomplete|start over)\b/.test(normalized)) {
    if (state.nodes.length === 0 || !shouldExecuteDeduplicated('global:undo')) return;
    state.nodes.forEach(n => { n.done = false; });
    renderCanvas();
    onProgressUpdate(false);
    return;
  }

  // 3. Global Complete All shortcuts
  if (/^(all right|alright|okay|ok|hey)?\s*(everything done|all done|all tasks done|whole list finished|clear everything|completed all|we are done|we're done)$/.test(normalized)) {
    if (state.nodes.length === 0 || !shouldExecuteDeduplicated('global:done')) return;
    let newlyCompleted = false;
    state.nodes.forEach(n => {
      if (!n.done) { n.done = true; newlyCompleted = true; }
    });
    renderCanvas();
    onProgressUpdate(newlyCompleted);
    return;
  }

  // 4. Detect Natural Completion vs Undo Triggers
  const undoPattern = /\b(not done|undo|uncheck|incomplete|reopen|pending|missed|still left|forgot|isn't done|isnt done|aren't done|arent done)\b/;
  const donePattern = /\b(done|complete|completed|finished|finish|checked|check|nailed|wrapped up|sorted|cleared|knocked out|over|ton|don)\b/;

  const isUndo = undoPattern.test(normalized);
  const isDone = !isUndo && donePattern.test(normalized);

  if (!isDone && !isUndo) return;

  const targetState = !isUndo;
  const matchedIndices = new Set();

  let payload = normalized
    .replace(/\b(all right|alright|okay|ok|hey|just|please|mark|set|make|is|are|as|my|the|both)\b/g, ' ')
    .replace(undoPattern, ' ')
    .replace(donePattern, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 5. Exception Handling: "everything except sleep" / "all but workout"
  const exceptionSplit = payload.split(/\b(?:except|but)\b/i);
  if (exceptionSplit.length === 2) {
    const basePart = exceptionSplit[0].trim();
    const excludePart = exceptionSplit[1].trim();
    const isBaseAll = /^(everything|all|all tasks|all nodes|every task|every node|whole list|)$/.test(basePart);

    if (isBaseAll) {
      const excludedIndices = new Set();
      excludePart.split(/(?:,|\band\b|&|\bplus\b)/i).forEach(seg => {
        resolveTargetIndices(seg).forEach(i => excludedIndices.add(i));
      });
      state.nodes.forEach((_, idx) => {
        if (!excludedIndices.has(idx)) matchedIndices.add(idx);
      });
    }
  } else if (/^(everything|all|all tasks|all nodes|every task|every node|whole list)$/.test(payload)) {
    state.nodes.forEach((_, idx) => matchedIndices.add(idx));
  } else {
    // 6. Multi-Target Pairing
    const segments = payload.split(/(?:,|\band\b|&|\bplus\b)/i);
    segments.forEach(seg => {
      resolveTargetIndices(seg).forEach(i => matchedIndices.add(i));
    });
  }

  if (matchedIndices.size === 0) return;

  const actionKey = `${targetState}:${Array.from(matchedIndices).sort().join(',')}`;
  if (!shouldExecuteDeduplicated(actionKey, 2000)) return;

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