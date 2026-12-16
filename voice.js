import { state } from './state.js';
import { renderCanvas } from './canvas.js';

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

      // Short debounce on interim speech so multi-item phrases ("bread and mathematics done") finish cleanly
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
  }, 3000);
}

function normalizeSpokenNumbers(text) {
  let out = text.toLowerCase().replace(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:to|through)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/g, '$1 RANGE_TO $2');
  Object.entries(WORD_NUMS).forEach(([word, num]) => {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    out = out.replace(regex, String(num));
  });
  return out.replace(/RANGE_TO/g, 'to');
}

function cleanText(str) {
  return str.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchSingleTargetPhrase(rawSegment, matchedIndices) {
  const seg = rawSegment.trim();
  if (!seg) return;

  // Check if segment contains explicit numbers or ranges (e.g., "1", "1 to 3")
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
      if (i >= 1 && i <= state.nodes.length) matchedIndices.add(i - 1);
    }
  }

  const numRegex = /\b(\d+)\b/g;
  let numMatch;
  while ((numMatch = numRegex.exec(seg)) !== null) {
    foundNumeric = true;
    const num = parseInt(numMatch[1], 10);
    if (num >= 1 && num <= state.nodes.length) {
      matchedIndices.add(num - 1);
    }
  }

  if (foundNumeric) return;

  // Otherwise match task name with anti-collision guard
  const phrase = cleanText(
    seg.replace(/\b(task|tasks|node|nodes|number|mark|set|as|the|my|please)\b/g, ' ')
  );
  if (phrase.length < 2) return;

  // 1. Exact full title match
  const exactMatches = [];
  state.nodes.forEach((node, idx) => {
    if (cleanText(node.title) === phrase) exactMatches.push(idx);
  });
  if (exactMatches.length === 1) {
    matchedIndices.add(exactMatches[0]);
    return;
  }

  // 2. Distinguishing keyword/sub-phrase match (only triggers if uniquely identifying 1 task)
  const candidateMatches = [];
  const cmdWords = phrase.split(' ');
  state.nodes.forEach((node, idx) => {
    const titleWords = cleanText(node.title).split(' ');
    if (cmdWords.every(w => titleWords.includes(w))) {
      candidateMatches.push(idx);
    }
  });
  if (candidateMatches.length === 1) {
    matchedIndices.add(candidateMatches[0]);
  }
}

function processVoiceCommand(rawTranscript) {
  const normalized = normalizeSpokenNumbers(rawTranscript);

  // Detect intent: Undo/Not Done vs Done
  const isUndo = /\b(not done|undo|uncheck|incomplete|reopen|isn't done|isnt done|aren't done|arent done)\b/.test(normalized);
  const isDone = !isUndo && /\b(done|complete|completed|finished|finish|check|ton|don)\b/.test(normalized);

  if (!isDone && !isUndo) return;

  const targetState = !isUndo;
  const matchedIndices = new Set();

  // Strip intent tail/prefix words to isolate the target payload
  const payload = normalized
    .replace(/\b(all right|alright|okay|ok|hey|please|mark|set|make|is|are|as)\b/g, ' ')
    .replace(/\b(not done|undo|uncheck|incomplete|reopen|isn't done|isnt done|aren't done|arent done|done|complete|completed|finished|finish|check|ton|don)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. Global "everything done" / "all done" intent
  if (/^(everything|all|all tasks|all nodes|every task|every node|whole list)$/.test(payload)) {
    state.nodes.forEach((_, idx) => matchedIndices.add(idx));
  } else {
    // 2. Split multi-target utterances on commas, "and", "&", "plus"
    // e.g. "bread and mathematics done" -> ["bread", "mathematics"]
    // e.g. "1, 3, 5 not done" -> ["1", "3", "5"]
    const segments = payload.split(/(?:,|\band\b|&|\bplus\b)/i);
    segments.forEach(seg => matchSingleTargetPhrase(seg, matchedIndices));
  }

  if (matchedIndices.size === 0) return;

  const actionKey = `${targetState}:${Array.from(matchedIndices).sort().join(',')}`;
  const now = Date.now();
  if (actionKey === lastExecutedKey && now - lastExecutedAt < 2000) return;
  lastExecutedKey = actionKey;
  lastExecutedAt = now;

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