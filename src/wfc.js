/**
 * @fileoverview Wave Function Collapse (WFC) constraint propagation & solver engine.
 *
 * Implements the full "observe -> propagate -> backtrack" loop for Sudoku:
 * - Strict integer clue validation (1..9) with direct peer elimination.
 * - Breadth-first (FIFO queue) constraint propagation with optional collapse
 *   limits so the UI can hold naked singles as faded previews (<17 clues),
 *   collapse in 3-cell waves (>=17 clues), or cascade fully during Auto-Solve.
 * - Minimum Remaining Values (MRV / lowest-entropy) selection with backtracking
 *   and a configurable backtrack budget to prevent UI freezes on pathological boards.
 * - Lightweight step trace recording (`CollapseStep[]`) including affected peers
 *   so the UI can animate collapses tick-by-tick and flash modified cells.
 */

import { CELL_COUNT, PEERS, createEmptyGrid, cloneGrid } from './grid.js';

/**
 * Proven mathematical minimum number of clues required for a 9x9 Sudoku
 * to have a unique solution (McGuire et al., 2014). Used to gate partial
 * wave collapse and the Auto-Solve button.
 */
export const AUTO_SOLVE_THRESHOLD = 17;

/** Default number of forced cells collapsed per wave once threshold is met. */
export const DEFAULT_COLLAPSE_STEP = 3;

/** Default upper bound on backtracking steps to keep the browser UI responsive. */
export const DEFAULT_MAX_BACKTRACKS = 25000;

/**
 * @typedef {Object} CollapseStep
 * @property {number} index - Cell index (0..80) that collapsed.
 * @property {number} value - Digit (1..9) assigned to this cell.
 * @property {'forced' | 'guess'} type - Forced by propagation vs. lowest-entropy guess.
 * @property {number[]} affectedPeers - Peer indices whose candidate arrays shrank on this step.
 */

/**
 * @typedef {Object} PropagationResult
 * @property {boolean} ok - False if any contradiction was detected.
 * @property {number[]} collapsedIndices - Cell indices collapsed during this pass, in wave order.
 * @property {CollapseStep[]} steps - Detailed step trace for tick-by-tick UI playback.
 * @property {number[]} contradictions - Deduplicated cell indices with zero candidates or collisions.
 * @property {number} pendingForcedCount - Open cells still sitting at 1 remaining candidate (faded previews).
 */

/**
 * @typedef {Object} SolveResult
 * @property {boolean} solved - True if a valid complete solution was found.
 * @property {boolean} aborted - True if search halted early due to `maxBacktracks`.
 * @property {import('./grid.js').Cell[] | null} grid - Solved 81-cell grid, or null if unsolvable/aborted.
 * @property {CollapseStep[]} steps - Ordered winning collapse sequence (forced + guesses).
 * @property {number} guessCount - Number of entropy guesses used in the winning path.
 * @property {number} backtracks - Number of dead-end branches explored and rolled back.
 */

/**
 * Removes `value` from the candidate array of every peer of `index`.
 *
 * Returns `affectedPeers` (peers whose candidate lists actually changed) so the
 * UI can flash every cell impacted by a single collapse tick, along with
 * deduplicated `contradictions`.
 *
 * @param {import('./grid.js').Cell[]} grid - Mutable grid state.
 * @param {number} index - Source cell index (0..80) whose value constrains its peers.
 * @param {number} value - Digit (1..9) to eliminate from all 20 peers.
 * @returns {{ affectedPeers: number[], newlyForced: number[], contradictions: number[] }}
 */
export function eliminateFromPeers(grid, index, value) {
  const affectedPeers = [];
  const newlyForced = [];
  const contradictionSet = new Set();

  for (const peerIdx of PEERS[index]) {
    const peer = grid[peerIdx];

    // If a peer is already collapsed to the same digit, we have a direct conflict.
    if (peer.value === value) {
      contradictionSet.add(index);
      contradictionSet.add(peerIdx);
      continue;
    }

    // Skip peers already collapsed to a different valid digit.
    if (peer.value !== null) {
      continue;
    }

    const pos = peer.candidates.indexOf(value);
    if (pos === -1) {
      continue; // Already eliminated earlier.
    }

    // Remove the ruled-out digit from this peer's superposition.
    peer.candidates.splice(pos, 1);
    affectedPeers.push(peerIdx);

    if (peer.candidates.length === 0) {
      contradictionSet.add(peerIdx);
    } else if (peer.candidates.length === 1) {
      newlyForced.push(peerIdx);
    }
  }

  return { affectedPeers, newlyForced, contradictions: [...contradictionSet] };
}

/**
 * Builds a fresh grid from an 81-element user clue array (0 or null = blank)
 * and applies ONLY direct peer elimination (no cascading collapse yet).
 *
 * Strictly validates that clues are integers in 1..9 so malformed inputs
 * (floats, strings, NaN, out-of-range numbers) are safely ignored.
 *
 * @param {Array<number | null>} clues - Up to 81-element array of digits (1..9) or 0/null.
 * @returns {{ grid: import('./grid.js').Cell[], givenCount: number, contradictions: number[] }}
 */
export function buildGridFromClues(clues) {
  const grid = createEmptyGrid();
  const contradictionSet = new Set();
  const safeClues = Array.isArray(clues) ? clues : [];
  let givenCount = 0;

  // Pass 1: Place all strictly valid integer user clues (1..9) on the board.
  for (let i = 0; i < CELL_COUNT; i++) {
    const val = safeClues[i];
    if (Number.isInteger(val) && val >= 1 && val <= 9) {
      grid[i].value = val;
      grid[i].isGiven = true;
      grid[i].candidates = [val];
      givenCount++;
    }
  }

  // Pass 2: Eliminate each clue's digit from its 20 peers.
  for (let i = 0; i < CELL_COUNT; i++) {
    const cell = grid[i];
    if (!cell.isGiven) continue;

    const { contradictions } = eliminateFromPeers(grid, i, cell.value);
    for (const badIdx of contradictions) {
      contradictionSet.add(badIdx);
    }
  }

  return {
    grid,
    givenCount,
    contradictions: [...contradictionSet],
  };
}

/**
 * Returns indices of all open cells currently reduced to exactly 1 candidate
 * ("naked singles" / forced potentials).
 *
 * @param {import('./grid.js').Cell[]} grid
 * @returns {number[]}
 */
export function getForcedSingles(grid) {
  const forced = [];
  for (let i = 0; i < CELL_COUNT; i++) {
    if (grid[i].value === null && grid[i].candidates.length === 1) {
      forced.push(i);
    }
  }
  return forced;
}

/**
 * Runs breadth-first (FIFO queue) constraint propagation across forced singles.
 *
 * @param {import('./grid.js').Cell[]} grid - Mutable grid state.
 * @param {Object} [options]
 * @param {number} [options.maxCollapses=Infinity] - Cap on cells collapsed in this pass.
 * @returns {PropagationResult}
 */
export function propagate(grid, { maxCollapses = Infinity } = {}) {
  const limit =
    typeof maxCollapses === 'number' && !Number.isNaN(maxCollapses)
      ? Math.max(0, maxCollapses)
      : 0;

  const collapsedIndices = [];
  const steps = [];
  const contradictionSet = new Set();

  const queue = getForcedSingles(grid);
  const inQueue = new Set(queue);

  while (queue.length > 0 && collapsedIndices.length < limit) {
    const idx = queue.shift();
    inQueue.delete(idx);

    const cell = grid[idx];

    // Guard: an earlier collapse in this wave may have already emptied or filled this cell.
    if (cell.value !== null) continue;
    if (cell.candidates.length === 0) {
      contradictionSet.add(idx);
      continue;
    }

    // Collapse the cell to its sole remaining potential.
    const chosenValue = cell.candidates[0];
    cell.value = chosenValue;
    collapsedIndices.push(idx);

    // Ripple the new constraint to all 20 peers.
    const { affectedPeers, newlyForced, contradictions } = eliminateFromPeers(
      grid,
      idx,
      chosenValue
    );

    steps.push({
      index: idx,
      value: chosenValue,
      type: 'forced',
      affectedPeers,
    });

    for (const badIdx of contradictions) {
      contradictionSet.add(badIdx);
    }

    for (const forcedIdx of newlyForced) {
      if (!inQueue.has(forcedIdx)) {
        queue.push(forcedIdx);
        inQueue.add(forcedIdx);
      }
    }
  }

  return {
    ok: contradictionSet.size === 0,
    collapsedIndices,
    steps,
    contradictions: [...contradictionSet],
    pendingForcedCount: getForcedSingles(grid).length,
  };
}

/**
 * Selects the open cell with the lowest entropy (fewest remaining candidates).
 *
 * @param {import('./grid.js').Cell[]} grid
 * @returns {number} Cell index (0..80), or -1 if every cell is already collapsed.
 */
export function findLowestEntropyCell(grid) {
  let bestIndex = -1;
  let minEntropy = Infinity;

  for (let i = 0; i < CELL_COUNT; i++) {
    const cell = grid[i];
    if (cell.value !== null) continue;

    const entropy = cell.candidates.length;
    if (entropy < minEntropy) {
      minEntropy = entropy;
      bestIndex = i;
      if (minEntropy <= 1) break;
    }
  }

  return bestIndex;
}

/**
 * Validates all cell invariants and checks for zero-candidate cells or peer collisions.
 * Catches corrupted states where `cell.value` is set but `cell.candidates` disagrees.
 *
 * @param {import('./grid.js').Cell[]} grid
 * @returns {boolean}
 */
function hasContradiction(grid) {
  for (let i = 0; i < CELL_COUNT; i++) {
    const cell = grid[i];
    if (!Array.isArray(cell.candidates) || cell.candidates.length === 0) {
      return true;
    }
    if (cell.value !== null) {
      if (
        !Number.isInteger(cell.value) ||
        cell.value < 1 ||
        cell.value > 9 ||
        cell.candidates.length !== 1 ||
        cell.candidates[0] !== cell.value
      ) {
        return true;
      }
      for (const peerIdx of PEERS[i]) {
        if (grid[peerIdx].value === cell.value) return true;
      }
    }
  }
  return false;
}

/**
 * Solves a grid to completion using Wave Function Collapse (propagation +
 * lowest-entropy observation + backtracking) without mutating `initialGrid`.
 *
 * Includes a configurable `maxBacktracks` guard so adversarial or pathological
 * unsolvable boards never freeze the browser main thread.
 *
 * @param {import('./grid.js').Cell[]} initialGrid
 * @param {Object} [options]
 * @param {number} [options.maxBacktracks=DEFAULT_MAX_BACKTRACKS]
 * @returns {SolveResult}
 */
export function solveWithWFC(
  initialGrid,
  { maxBacktracks = DEFAULT_MAX_BACKTRACKS } = {}
) {
  if (hasContradiction(initialGrid)) {
    return {
      solved: false,
      aborted: false,
      grid: null,
      steps: [],
      guessCount: 0,
      backtracks: 0,
    };
  }

  let backtracks = 0;
  let aborted = false;

  /**
   * Recursive WFC search branch.
   * @param {import('./grid.js').Cell[]} branchGrid
   * @returns {{ grid: import('./grid.js').Cell[], steps: CollapseStep[], guessCount: number } | null}
   */
  function search(branchGrid) {
    if (backtracks >= maxBacktracks) {
      aborted = true;
      return null;
    }

    // 1. Propagate all forced singles first.
    const prop = propagate(branchGrid);
    if (!prop.ok) {
      backtracks++;
      return null;
    }

    // 2. Pick the open cell with lowest entropy.
    const targetIdx = findLowestEntropyCell(branchGrid);
    if (targetIdx === -1) {
      return { grid: branchGrid, steps: prop.steps, guessCount: 0 };
    }

    const candidates = branchGrid[targetIdx].candidates;
    if (candidates.length === 0) {
      backtracks++;
      return null;
    }

    // 3. Speculatively collapse `targetIdx` to each candidate in turn.
    for (const value of candidates) {
      if (backtracks >= maxBacktracks) {
        aborted = true;
        return null;
      }

      const nextGrid = cloneGrid(branchGrid);
      nextGrid[targetIdx].value = value;
      nextGrid[targetIdx].candidates = [value];

      const { affectedPeers, contradictions } = eliminateFromPeers(
        nextGrid,
        targetIdx,
        value
      );

      if (contradictions.length > 0) {
        backtracks++;
        continue;
      }

      const guessStep = {
        index: targetIdx,
        value,
        type: 'guess',
        affectedPeers,
      };

      const result = search(nextGrid);
      if (result) {
        return {
          grid: result.grid,
          steps: [...prop.steps, guessStep, ...result.steps],
          guessCount: result.guessCount + 1,
        };
      }
      if (aborted) return null;
    }

    backtracks++;
    return null;
  }

  const outcome = search(cloneGrid(initialGrid));
  if (!outcome) {
    return {
      solved: false,
      aborted,
      grid: null,
      steps: [],
      guessCount: 0,
      backtracks,
    };
  }

  return {
    solved: true,
    aborted: false,
    grid: outcome.grid,
    steps: outcome.steps,
    guessCount: outcome.guessCount,
    backtracks,
  };
}

/**
 * Determines whether the Auto-Solve button should be enabled for the current board.
 *
 * @param {import('./grid.js').Cell[]} grid
 * @param {number} givenCount - Number of user-entered clues.
 * @param {number[]} contradictions - Active contradiction cell indices.
 * @returns {{ ready: boolean, reason: string }}
 */
export function getAutoSolveStatus(grid, givenCount, contradictions) {
  if (contradictions.length > 0) {
    return { ready: false, reason: 'Resolve highlighted conflicts first.' };
  }
  const hasOpenCells = grid.some((cell) => cell.value === null);
  if (!hasOpenCells) {
    return { ready: false, reason: 'Board is already solved.' };
  }
  if (givenCount < AUTO_SOLVE_THRESHOLD) {
    const remaining = AUTO_SOLVE_THRESHOLD - givenCount;
    return {
      ready: false,
      reason: `Add ${remaining} more clue${remaining === 1 ? '' : 's'} to unlock Auto-Solve (${givenCount}/${AUTO_SOLVE_THRESHOLD}).`,
    };
  }
  return { ready: true, reason: 'Ready to auto-collapse.' };
}
