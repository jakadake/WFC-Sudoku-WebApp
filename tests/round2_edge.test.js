/**
 * Round 2: Edge Case Unit Tests (Pass 1 & Pass 2)
 * Tests boundary conditions: 0 clues, 81 clues, 16->17->16 threshold crossing,
 * maxCollapses=0/negative, unsolvable boards with 0 direct conflicts,
 * out-of-range entropy counts, and already-collapsed grids.
 */

import assert from 'node:assert/strict';
import { createEmptyGrid, cloneGrid } from '../src/grid.js';
import {
  AUTO_SOLVE_THRESHOLD,
  buildGridFromClues,
  propagate,
  findLowestEntropyCell,
  solveWithWFC,
  getAutoSolveStatus,
} from '../src/wfc.js';
import { PRESETS } from '../src/presets.js';
import { getEntropyBackground } from '../src/ui.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
  } catch (err) {
    results.push({ name, pass: false, error: err.message });
  }
}

test('R2.1 Completely empty board (0 clues): 0 contradictions, Auto-Solve locked, 0 forced singles', () => {
  const { grid, givenCount, contradictions } = buildGridFromClues(Array(81).fill(0));
  assert.equal(givenCount, 0);
  assert.equal(contradictions.length, 0);
  const prop = propagate(grid);
  assert.equal(prop.ok, true);
  assert.equal(prop.collapsedIndices.length, 0);
  const status = getAutoSolveStatus(grid, givenCount, contradictions);
  assert.equal(status.ready, false);
});

test('R2.2 Already-solved 81-clue board: findLowestEntropyCell returns -1 and Auto-Solve reports solved', () => {
  const p30 = PRESETS.find((p) => p.id === 'classic-30');
  const { grid: init } = buildGridFromClues(p30.clues);
  const solved = solveWithWFC(init).grid;
  const fullClues = solved.map((c) => c.value);
  const { grid, givenCount, contradictions } = buildGridFromClues(fullClues);
  assert.equal(givenCount, 81);
  assert.equal(contradictions.length, 0);
  assert.equal(findLowestEntropyCell(grid), -1);
  const status = getAutoSolveStatus(grid, givenCount, contradictions);
  assert.equal(status.ready, false);
  assert.match(status.reason, /already solved/i);
  const res = solveWithWFC(grid);
  assert.equal(res.solved, true);
  assert.equal(res.steps.length, 0);
});

test('R2.3 Exact 16 -> 17 -> 16 threshold oscillation toggles Auto-Solve readiness cleanly', () => {
  const p16 = PRESETS.find((p) => p.id === 'teaser-16');
  const clues = [...p16.clues];
  let b = buildGridFromClues(clues);
  assert.equal(getAutoSolveStatus(b.grid, b.givenCount, b.contradictions).ready, false);

  // Add valid 17th clue (4 at index 2 -> R1C3)
  clues[2] = 4;
  b = buildGridFromClues(clues);
  assert.equal(b.givenCount, AUTO_SOLVE_THRESHOLD);
  assert.equal(b.contradictions.length, 0);
  assert.equal(getAutoSolveStatus(b.grid, b.givenCount, b.contradictions).ready, true);

  // Remove it -> drops back below threshold
  clues[2] = 0;
  b = buildGridFromClues(clues);
  assert.equal(b.givenCount, 16);
  assert.equal(getAutoSolveStatus(b.grid, b.givenCount, b.contradictions).ready, false);
});

test('R2.4 propagate() with maxCollapses = 0 or negative collapses 0 cells safely', () => {
  const p30 = PRESETS.find((p) => p.id === 'classic-30');
  const { grid } = buildGridFromClues(p30.clues);
  const r0 = propagate(cloneGrid(grid), { maxCollapses: 0 });
  assert.equal(r0.collapsedIndices.length, 0);
  assert.equal(r0.steps.length, 0);
  const rNeg = propagate(cloneGrid(grid), { maxCollapses: -5 });
  assert.equal(rNeg.collapsedIndices.length, 0);
});

test('R2.5 Unsolvable board with ZERO direct peer conflicts fails cleanly during propagation/search', () => {
  // Cell (0,0) has peers containing all 9 digits 1..9 -> 0 direct clue conflicts, but cell 0 has 0 candidates!
  const clues = Array(81).fill(0);
  // Row 0 cols 1..5 -> 1,2,3,4,5
  clues[1] = 1; clues[2] = 2; clues[3] = 3; clues[4] = 4; clues[5] = 5;
  // Col 0 rows 1..4 -> 6,7,8,9
  clues[9] = 6; clues[18] = 7; clues[27] = 8; clues[36] = 9;
  const { grid, contradictions } = buildGridFromClues(clues);
  assert.ok(contradictions.includes(0), 'Cell 0 must be flagged as 0-candidate contradiction');
  const res = solveWithWFC(grid);
  assert.equal(res.solved, false);
});

test('R2.6 Deep contradiction (0 direct conflicts, 0 empty cells initially, but propagation hits dead end)', () => {
  // Two cells in same row both forced to 9 via column/box elimination:
  // Construct a board where direct elimination leaves candidates >= 1 everywhere,
  // yet propagation collapses a forced single that empties a peer.
  const p30 = PRESETS.find((p) => p.id === 'classic-30');
  const clues = [...p30.clues];
  // In classic-30, R5C5 (index 40) is forced to 5. Place a 5 elsewhere in a non-peer? No, force a contradiction:
  // Cell 40's true value is 5; place 5 at R1C3 (index 2) — legal against direct givens?
  // Row 0 has 5 at index 0, so try placing 4 at R1C3 (index 2) — actually let's place 1 at R1C3 (index 2) where solution has 4:
  clues[2] = 1; // No direct conflict in row 0, col 2, or box 0!
  const { grid, contradictions } = buildGridFromClues(clues);
  assert.equal(contradictions.length, 0, 'Should have 0 direct conflicts before solving');
  const res = solveWithWFC(grid);
  assert.equal(res.solved, false, 'Incorrect clue should be caught as unsolvable by WFC');
});

test('R2.7 getEntropyBackground handles extreme counts (0 and 12) without NaN or invalid CSS', () => {
  const c0 = getEntropyBackground(0);
  const c12 = getEntropyBackground(12);
  assert.ok(c0.startsWith('rgb(') && !c0.includes('NaN'));
  assert.equal(c12, '#ffffff');
});

test('R2.8 solveWithWFC on empty board finds a valid complete Sudoku quickly', () => {
  const g = createEmptyGrid();
  const res = solveWithWFC(g);
  assert.equal(res.solved, true);
  assert.equal(res.steps.length, 81);
});

const passed = results.filter((r) => r.pass).length;
console.log(JSON.stringify({ round: 'Round 2: Edge Cases', passed, total: results.length, results }, null, 2));
if (passed !== results.length) process.exitCode = 1;
