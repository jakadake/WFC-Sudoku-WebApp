/**
 * @fileoverview DOM rendering and tick-by-tick wave animation layer.
 *
 * Keeps all HTML manipulation isolated from the WFC solver (`wfc.js`).
 * Responsibilities:
 * - Build the 81-cell interactive board once and update cells in place.
 * - Map each cell's entropy (1..9 candidates) to progressive opaque shading
 *   (9 = pure #FFFFFF, fewer = progressively blended toward #38BDF8, 1 = faded preview).
 * - Trigger #FACC15 wave flash animations on collapsed cells and modified peers.
 * - Attach descriptive hover tooltips distinguishing user clues, forced singles,
 *   and MRV lowest-entropy guesses.
 * - Render live telemetry (clue progress toward 17, collapsed count, solve log).
 */

import { CELL_COUNT, PEERS, toCoords } from './grid.js';
import { AUTO_SOLVE_THRESHOLD, getForcedSingles } from './wfc.js';

/** Target entropy tint RGB (#38BDF8). */
const ENTROPY_RGB = [56, 189, 248];

/**
 * Computes an opaque progressive background color for an open cell based on entropy.
 * Blends linearly from pure white (#FFFFFF) at 9 candidates toward #38BDF8 as
 * candidates narrow (up to 36% tint at 1 candidate), ensuring crisp contrast
 * regardless of parent container background.
 *
 * @param {number} candidateCount - Number of remaining potentials (1..9).
 * @returns {string} Opaque CSS rgb() color string.
 */
export function getEntropyBackground(candidateCount) {
  if (candidateCount >= 9) return '#ffffff';
  const clamped = Math.max(1, Math.min(8, candidateCount));
  const weight = ((9 - clamped) / 8) * 0.36;
  const r = Math.round(255 + (ENTROPY_RGB[0] - 255) * weight);
  const g = Math.round(255 + (ENTROPY_RGB[1] - 255) * weight);
  const b = Math.round(255 + (ENTROPY_RGB[2] - 255) * weight);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Creates the UI controller bound to DOM elements in `index.html`.
 *
 * @param {Object} handlers - Event callbacks wired by `main.js`.
 * @param {(index: number) => void} handlers.onSelectCell
 * @param {(digit: number) => void} handlers.onInputDigit
 */
export function createUI(handlers) {
  const boardEl = document.getElementById('sudokuBoard');
  const clueCountEl = document.getElementById('statClues');
  const filledCountEl = document.getElementById('statFilled');
  const forcedCountEl = document.getElementById('statForced');
  const thresholdFillEl = document.getElementById('thresholdFill');
  const statusBannerEl = document.getElementById('statusBanner');
  const btnWave = document.getElementById('btnWave');
  const btnAutoSolve = document.getElementById('btnAutoSolve');
  const btnResetWave = document.getElementById('btnResetWave');

  /** @type {HTMLDivElement[]} */
  const cellEls = [];

  boardEl.innerHTML = '';
  for (let i = 0; i < CELL_COUNT; i++) {
    const { row, col } = toCoords(i);
    const cellEl = document.createElement('div');
    cellEl.className = 'cell';
    cellEl.dataset.index = String(i);
    cellEl.dataset.row = String(row);
    cellEl.dataset.col = String(col);
    cellEl.tabIndex = 0;
    cellEl.setAttribute('role', 'gridcell');
    cellEl.setAttribute('aria-label', `Row ${row + 1}, Column ${col + 1}`);

    cellEl.addEventListener('click', () => handlers.onSelectCell(i));
    boardEl.appendChild(cellEl);
    cellEls.push(cellEl);
  }

  /**
   * Re-renders all 81 cells from the current grid state.
   *
   * @param {Object} viewState
   * @param {import('./grid.js').Cell[]} viewState.grid
   * @param {number} viewState.selectedIndex
   * @param {number[]} viewState.contradictions
   * @param {Set<number>} viewState.guessIndices - Cells collapsed via MRV guess.
   * @param {number[]} [viewState.flashIndices=[]] - Cells to pulse with #FACC15.
   */
  function renderBoard({
    grid,
    selectedIndex,
    contradictions,
    guessIndices,
    flashIndices = [],
  }) {
    const conflictSet = new Set(contradictions);
    const flashSet = new Set(flashIndices);
    const peerSet = selectedIndex >= 0 ? new Set(PEERS[selectedIndex]) : new Set();

    for (let i = 0; i < CELL_COUNT; i++) {
      const cell = grid[i];
      const el = cellEls[i];
      const coordLabel = `R${cell.row + 1}C${cell.col + 1}`;

      el.className = 'cell';
      el.style.background = '';

      if (i === selectedIndex) el.classList.add('selected');
      else if (peerSet.has(i)) el.classList.add('peer-highlight');

      const isConflict = conflictSet.has(i) || cell.candidates.length === 0;
      if (isConflict) {
        el.classList.add('conflict');
        el.title = `${coordLabel}: Conflict (no valid candidates or duplicate peer)`;
        if (cell.value !== null) {
          el.textContent = String(cell.value);
        } else {
          el.innerHTML = '<span class="empty-x">×</span>';
        }
      } else if (cell.isGiven) {
        el.classList.add('clue');
        el.title = `${coordLabel}: User-entered clue (${cell.value})`;
        el.textContent = String(cell.value);
      } else if (cell.value !== null) {
        el.classList.add('solved');
        if (guessIndices.has(i)) {
          el.classList.add('guess-badge');
          el.title = `${coordLabel}: Collapsed to ${cell.value} via MRV lowest-entropy guess`;
        } else {
          el.title = `${coordLabel}: Collapsed to ${cell.value} via forced-single propagation`;
        }
        el.textContent = String(cell.value);
      } else if (cell.candidates.length === 1) {
        el.classList.add('forced-single');
        el.style.background = getEntropyBackground(1);
        el.title = `${coordLabel}: Forced single preview (${cell.candidates[0]} remaining)`;
        el.innerHTML = `<span class="ghost-digit">${cell.candidates[0]}</span>`;
      } else {
        el.style.background = getEntropyBackground(cell.candidates.length);
        el.title = `${coordLabel}: ${cell.candidates.length} potentials [${cell.candidates.join(', ')}]`;
        const gridHtml = [];
        for (let d = 1; d <= 9; d++) {
          const has = cell.candidates.includes(d);
          gridHtml.push(`<span class="${has ? '' : 'off'}">${d}</span>`);
        }
        el.innerHTML = `<div class="cands-grid">${gridHtml.join('')}</div>`;
      }

      if (flashSet.has(i)) {
        void el.offsetWidth;
        el.classList.add('flashing');
      }
    }
  }

  /**
   * Updates the sidebar counters, 17-clue progress bar, status banner, and button states.
   */
  function renderStatus({
    grid,
    givenCount,
    contradictions,
    autoSolveStatus,
    isAnimating,
    customMessage = null,
  }) {
    const filledCount = grid.filter((c) => c.value !== null).length;
    const forcedCount = getForcedSingles(grid).length;
    const hasWfcCollapses = grid.some((c) => c.value !== null && !c.isGiven);

    clueCountEl.textContent = `${givenCount}/${AUTO_SOLVE_THRESHOLD}`;
    filledCountEl.textContent = `${filledCount}/81`;
    forcedCountEl.textContent = String(forcedCount);

    const pct = Math.min(100, (givenCount / AUTO_SOLVE_THRESHOLD) * 100);
    thresholdFillEl.style.width = `${pct}%`;
    thresholdFillEl.classList.toggle('unlocked', givenCount >= AUTO_SOLVE_THRESHOLD);

    const canWave =
      !isAnimating &&
      givenCount >= AUTO_SOLVE_THRESHOLD &&
      contradictions.length === 0 &&
      forcedCount > 0;

    btnWave.disabled = !canWave;
    btnAutoSolve.disabled = isAnimating || !autoSolveStatus.ready;
    btnResetWave.disabled = isAnimating || !hasWfcCollapses;

    statusBannerEl.classList.toggle('error', contradictions.length > 0);
    statusBannerEl.textContent = customMessage || autoSolveStatus.reason;
  }

  function focusCell(index) {
    if (index >= 0 && index < CELL_COUNT) {
      cellEls[index].focus();
    }
  }

  return { renderBoard, renderStatus, focusCell };
}
