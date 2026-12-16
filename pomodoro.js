import { state } from './state.js';

let selectedMinutes = 25;
let secondsLeft = 25 * 60;
let intervalId = null;
let isRunning = false;

export function initPomodoro() {
  const displayEl = document.getElementById('pomo-display');
  const startBtn = document.getElementById('pomo-start-btn');
  const resetBtn = document.getElementById('pomo-reset-btn');
  const loggedEl = document.getElementById('pomo-logged');

  function formatTime(totalSecs) {
    const m = Math.floor(totalSecs / 60).toString().padStart(2, '0');
    const s = (totalSecs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateDisplay() {
    displayEl.textContent = formatTime(secondsLeft);
  }

  document.querySelectorAll('.pomo-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (isRunning) pauseTimer();
      document.querySelectorAll('.pomo-preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedMinutes = parseInt(btn.dataset.mins, 10);
      secondsLeft = selectedMinutes * 60;
      updateDisplay();
    });
  });

  function startTimer() {
    isRunning = true;
    startBtn.textContent = 'Pause';
    startBtn.style.background = '#f2cd5a';
    startBtn.style.color = '#0b0b0e';

    intervalId = setInterval(() => {
      secondsLeft--;
      if (secondsLeft > 0 && secondsLeft % 60 === 0) {
        state.focusMinutesLogged += 1;
        loggedEl.textContent = `Focused: ${state.focusMinutesLogged} mins`;
      }
      if (secondsLeft <= 0) {
        state.focusMinutesLogged += 1;
        loggedEl.textContent = `Focused: ${state.focusMinutesLogged} mins`;
        pauseTimer();
        secondsLeft = selectedMinutes * 60;
      }
      updateDisplay();
    }, 1000);
  }

  function pauseTimer() {
    isRunning = false;
    clearInterval(intervalId);
    intervalId = null;
    startBtn.textContent = 'Start';
    startBtn.style.background = '#16a34a';
    startBtn.style.color = '#ffffff';
  }

  startBtn.onclick = () => {
    if (isRunning) pauseTimer();
    else startTimer();
  };

  resetBtn.onclick = () => {
    pauseTimer();
    secondsLeft = selectedMinutes * 60;
    updateDisplay();
  };

  updateDisplay();
}