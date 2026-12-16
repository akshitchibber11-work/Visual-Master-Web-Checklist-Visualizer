import { state } from './state.js';
import { renderCanvas } from './canvas.js';

let isPlaying = false;
let currentIndex = 0;
let timerId = null;

const toggleBtn = document.getElementById('anim-toggle-btn');
const animIcon = document.getElementById('anim-icon');
const animLabel = document.getElementById('anim-label');

export function initAnimator() {
  toggleBtn.onclick = () => {
    if (isPlaying) {
      pauseSequence();
    } else {
      playSequence();
    }
  };
}

export function playSequence() {
  if (state.nodes.length === 0) return;
  isPlaying = true;
  toggleBtn.classList.add('playing');
  animIcon.innerHTML = '&#10074;&#10074;';
  animLabel.textContent = 'Pause';

  stepNode();
  timerId = setInterval(() => {
    currentIndex++;
    if (currentIndex >= state.nodes.length) {
      currentIndex = 0;
    }
    stepNode();
  }, 1750); // 1.75 seconds per node blink
}

export function pauseSequence() {
  isPlaying = false;
  clearInterval(timerId);
  timerId = null;
  state.activeBlinkNodeId = null;
  toggleBtn.classList.remove('playing');
  animIcon.innerHTML = '&#9654;';
  animLabel.textContent = 'Animate';
  renderCanvas();
}

function stepNode() {
  if (state.nodes.length === 0) {
    pauseSequence();
    return;
  }
  if (currentIndex >= state.nodes.length) currentIndex = 0;
  state.activeBlinkNodeId = state.nodes[currentIndex].id;
  renderCanvas();
}