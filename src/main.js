/**
 * @fileoverview Application controller connecting presets, WFC engine, and UI.
 *
 * Coordinates user input with the custom threshold rules:
 * - Below 17 clues: Direct peer elimination only (no auto-collapse; forced
 *   singles render as faded previews).
 * - At/above 17 clues: Entering a new clue triggers a bounded 3-cell wave
 *   collapse played tick-by-tick; "+3 Wave" steps 3 more forced cells;
 *   "Auto-Solve" runs full WFC + MRV backtracking and plays the winning trace.
 */

import { CELL_COUNT, cloneGrid, toCoords, toIndex } from './grid.js';
import {
  AUTO_SOLVE_THRESHOLD,
  DEFAULT_COLLAPSE_STEP,
  buildGridFromClues,
  eliminateFromPeers,
  getAutoSolveStatus,
  propagate,
  solveWithWFC,
} from './wfc.js';
import { PRESETS } from './presets.js';
import { createUI } from './ui.js';

const appState = {
  clues: Array(CELL_COUNT).fill(0),
  grid: [],
  givenCount: 0,
  contradictions: [],
  selectedIndex: 0,
  guessIndices: new Set(),
  tickMs: 140, // 0 = Instant, 140 = Normal, 320 = Slow
  animTimer: null,
  isAnimating: false,
};

const ui = createUI({
  onSelectCell(index) {
    appState.selectedIndex = index;
    refreshView();
  },
  onInputDigit(digit) {
    handleDigitInput(digit);
  },
});

/** Stops any running tick-by-tick wave animation cleanly. */
function cancelAnimation() {
  if (appState.animTimer !== null) {
    clearTimeout(appState.animTimer);
    appState.animTimer = null;
  }
  appState.isAnimating = false;
}

/**
 * Rebuilds the board from `appState.clues` (direct elimination only).
 * @param {number[]} [flashIndices=[]]
 * @param {string | null} [customMessage=null]
 */
function rebuildFromClues(flashIndices = [], customMessage = null) {
  cancelAnimation();
  const built = buildGridFromClues(appState.clues);
  appState.grid = built.grid;
  appState.givenCount = built.givenCount;
  appState.contradictions = built.contradictions;
  appState.guessIndices = new Set();
  refreshView(flashIndices, customMessage);
}

/** Syncs both the 9x9 board and sidebar telemetry with `appState`. */
function refreshView(flashIndices = [], customMessage = null) {
  const autoSolveStatus = getAutoSolveStatus(
    appState.grid,
    appState.givenCount,
    appState.contradictions
  );

  ui.renderBoard({
    grid: appState.grid,
    selectedIndex: appState.selectedIndex,
    contradictions: appState.contradictions,
    guessIndices: appState.guessIndices,
    flashIndices,
  });

  ui.renderStatus({
    grid: appState.grid,
    givenCount: appState.givenCount,
    contradictions: appState.contradictions,
    autoSolveStatus,
    isAnimating: appState.isAnimating,
    customMessage,
  });
}

/**
 * Plays a list of `CollapseStep` objects onto `appState.grid` one tick at a time
 * (or immediately if `appState.tickMs === 0`), flashing each collapsed cell and
 * every peer whose candidate list shrank.
 *
 * @param {import('./wfc.js').CollapseStep[]} steps
 * @param {string} completionMessage
 */
function playCollapseSteps(steps, completionMessage) {
  if (steps.length === 0) {
    refreshView([], completionMessage);
    return;
  }

  // Instant mode: apply all steps synchronously, flash all collapsed cells once.
  if (appState.tickMs === 0) {
    const collapsed = [];
    for (const step of steps) {
      applySingleStep(step);
      collapsed.push(step.index);
    }
    refreshView(collapsed, completionMessage);
    return;
  }

  // Animated tick-by-tick mode
  appState.isAnimating = true;
  let cursor = 0;

  function tick() {
    if (cursor >= steps.length) {
      appState.isAnimating = false;
      appState.animTimer = null;
      refreshView([], completionMessage);
      return;
    }

    const step = steps[cursor];
    applySingleStep(step);
    const kindTag = step.type === 'guess' ? 'MRV guess' : 'forced single';
    const { row, col } = toCoords(step.index);
    const msg = `Tick ${cursor + 1}/${steps.length}: R${row + 1}C${col + 1} -> ${step.value} (${kindTag}, ${step.affectedPeers.length} peers updated)`;

    // Flash both the collapsed square and every peer whose potentials changed!
    refreshView([step.index, ...step.affectedPeers], msg);
    cursor++;
    appState.animTimer = setTimeout(tick, appState.tickMs);
  }

  tick();
}

/** Applies a single recorded `CollapseStep` to the live grid. */
function applySingleStep(step) {
  const cell = appState.grid[step.index];
  cell.value = step.value;
  cell.candidates = [step.value];
  if (step.type === 'guess') {
    appState.guessIndices.add(step.index);
  }
  const { contradictions } = eliminateFromPeers(appState.grid, step.index, step.value);
  if (contradictions.length > 0) {
    appState.contradictions = [...new Set([...appState.contradictions, ...contradictions])];
  }
}

/**
 * Handles entering or clearing a digit (0 = erase, 1..9 = clue) in the selected cell.
 * Enforces the 17-clue boundary:
 * - <17 clues: update potentials only (no cascading collapse).
 * - >=17 clues (when adding a clue): trigger a bounded 3-cell wave collapse
 *   and explicitly surface any hidden contradiction discovered by the wave.
 */
function handleDigitInput(digit) {
  const idx = appState.selectedIndex;
  if (idx < 0 || idx >= CELL_COUNT) return;

  cancelAnimation();
  const prevClue = appState.clues[idx];
  if (prevClue === digit) return;

  appState.clues[idx] = digit;
  const built = buildGridFromClues(appState.clues);
  appState.grid = built.grid;
  appState.givenCount = built.givenCount;
  appState.contradictions = built.contradictions;
  appState.guessIndices = new Set();

  const flashPeers = digit > 0 ? [idx] : [];

  if (
    digit > 0 &&
    appState.givenCount >= AUTO_SOLVE_THRESHOLD &&
    appState.contradictions.length === 0
  ) {
    const preview = cloneGrid(appState.grid);
    const wave = propagate(preview, { maxCollapses: DEFAULT_COLLAPSE_STEP });
    if (wave.steps.length > 0) {
      const doneMsg = wave.ok
        ? `Collapsed ${wave.steps.length} cell${wave.steps.length === 1 ? '' : 's'} (${wave.pendingForcedCount} faded single${wave.pendingForcedCount === 1 ? '' : 's'} waiting).`
        : `Wave hit a contradiction after ${wave.steps.length} collapse${wave.steps.length === 1 ? '' : 's'} — edit or clear a conflicting clue.`;
      refreshView(flashPeers, `Threshold met (${appState.givenCount} clues) — rippling ${wave.steps.length}-cell wave...`);
      playCollapseSteps(wave.steps, doneMsg);
      return;
    }
  }

  refreshView(flashPeers);
}

/** Advances the current board by one bounded 3-cell wave of forced singles. */
function handleWaveStep() {
  if (appState.isAnimating || appState.contradictions.length > 0) return;
  const preview = cloneGrid(appState.grid);
  const wave = propagate(preview, { maxCollapses: DEFAULT_COLLAPSE_STEP });

  if (wave.steps.length === 0) {
    refreshView([], 'No forced singles left — click Auto-Solve to run lowest-entropy (MRV) collapse.');
    return;
  }

  const doneMsg = wave.ok
    ? `Wave collapsed ${wave.steps.length} cell${wave.steps.length === 1 ? '' : 's'} (${wave.pendingForcedCount} faded single${wave.pendingForcedCount === 1 ? '' : 's'} remaining).`
    : `Wave hit a contradiction — edit or reset conflicting clues.`;

  playCollapseSteps(wave.steps, doneMsg);
}

/** Runs the full WFC solver (propagation + MRV backtracking) and plays the winning trace. */
function handleAutoSolve() {
  if (appState.isAnimating) return;
  const status = getAutoSolveStatus(
    appState.grid,
    appState.givenCount,
    appState.contradictions
  );
  if (!status.ready) return;

  const t0 = performance.now();
  const result = solveWithWFC(appState.grid);
  const elapsed = (performance.now() - t0).toFixed(1);

  if (result.aborted) {
    refreshView(
      [],
      `Search paused at safety limit (${result.backtracks} backtracks) to keep the UI responsive — add another clue or verify board validity.`
    );
    return;
  }

  if (!result.solved) {
    refreshView([], `Unsolvable board — WFC exhausted ${result.backtracks} branch${result.backtracks === 1 ? '' : 'es'}.`);
    return;
  }

  const summary = `Solved in ${elapsed} ms (${result.steps.length} steps, ${result.guessCount} MRV guess${result.guessCount === 1 ? '' : 'es'}, ${result.backtracks} backtracks).`;
  playCollapseSteps(result.steps, summary);
}

/** Loads one of the curated portfolio presets. */
function loadPreset(presetId) {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) return;
  appState.clues = [...preset.clues];
  appState.selectedIndex = appState.clues.indexOf(0);
  if (appState.selectedIndex === -1) appState.selectedIndex = 0;
  rebuildFromClues([], `${preset.name}: ${preset.description}`);
}

// ================= WIRE CONTROLS & KEYBOARD =================
function initControls() {
  const presetGroup = document.getElementById('presetGroup');
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.textContent = preset.name;
    btn.title = preset.description;
    btn.addEventListener('click', () => loadPreset(preset.id));
    presetGroup.appendChild(btn);
  }

  const keypad = document.getElementById('keypad');
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.className = 'key-btn';
    btn.textContent = String(d);
    btn.addEventListener('click', () => handleDigitInput(d));
    keypad.appendChild(btn);
  }
  const eraseBtn = document.createElement('button');
  eraseBtn.className = 'key-btn erase';
  eraseBtn.textContent = 'CLR';
  eraseBtn.title = 'Clear selected cell';
  eraseBtn.addEventListener('click', () => handleDigitInput(0));
  keypad.appendChild(eraseBtn);

  document.getElementById('btnWave').addEventListener('click', handleWaveStep);
  document.getElementById('btnAutoSolve').addEventListener('click', handleAutoSolve);
  document.getElementById('btnResetWave').addEventListener('click', () =>
    rebuildFromClues([], 'Reset WFC collapses; your clues are preserved.')
  );
  document.getElementById('btnClearBoard').addEventListener('click', () => {
    appState.clues = Array(CELL_COUNT).fill(0);
    appState.selectedIndex = 0;
    rebuildFromClues([], 'Board cleared. Click any square and type 1–9 to add clues.');
  });

  document.querySelectorAll('.speed-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.speed-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      appState.tickMs = Number(pill.dataset.ms);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

    if (e.key >= '1' && e.key <= '9') {
      e.preventDefault();
      handleDigitInput(Number(e.key));
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      e.preventDefault();
      handleDigitInput(0);
      return;
    }

    const { row, col } = toCoords(appState.selectedIndex);
    let nextRow = row;
    let nextCol = col;
    if (e.key === 'ArrowUp') nextRow = (row + 8) % 9;
    else if (e.key === 'ArrowDown') nextRow = (row + 1) % 9;
    else if (e.key === 'ArrowLeft') nextCol = (col + 8) % 9;
    else if (e.key === 'ArrowRight') nextCol = (col + 1) % 9;
    else return;

    e.preventDefault();
    appState.selectedIndex = toIndex(nextRow, nextCol);
    ui.focusCell(appState.selectedIndex);
    refreshView();
  });
}

initControls();
loadPreset('teaser-16');
