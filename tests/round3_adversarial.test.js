/**
 * Round 3: Adversarial & Hardening Unit Tests (Pass 1 & Pass 2)
 * Probes malformed inputs, non-integer/string/NaN clues, duplicate contradiction
 * reporting, out-of-bounds coordinates, solver backtrack-budget protection
 * against browser UI freezes, and invalid state guards.
 */

import assert from 'node:assert/strict';
import { toIndex, toCoords, createEmptyGrid } from '../src/grid.js';
import {
  buildGridFromClues,
  eliminateFromPeers,
  propagate,
  solveWithWFC,
} from '../src/wfc.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
  } catch (err) {
    results.push({ name, pass: false, error: err.message });
  }
}

test('R3.1 Malformed clue values (floats 3.5, strings "5", NaN, Infinity, -1, 10) must be ignored/rejected', () => {
  const clues = Array(81).fill(0);
  clues[0] = 3.5;       // float — BUG if `val >= 1 && val <= 9` accepts it!
  clues[1] = '5';       // string — BUG if type coercion accepts it!
  clues[2] = NaN;
  clues[3] = Infinity;
  clues[4] = -1;
  clues[5] = 10;
  clues[6] = null;
  clues[7] = undefined;
  clues[8] = 7;         // Only valid clue
  const { grid, givenCount } = buildGridFromClues(clues);
  assert.equal(givenCount, 1, `Expected only 1 valid integer clue, got ${givenCount}`);
  assert.equal(grid[0].value, null, 'Float 3.5 must not be placed as a clue');
  assert.equal(grid[1].value, null, 'String "5" must not be placed as a clue');
  assert.equal(grid[8].value, 7);
});

test('R3.2 Short or non-array clues input to buildGridFromClues does not crash', () => {
  const { grid, givenCount } = buildGridFromClues([5, 3]);
  assert.equal(grid.length, 81);
  assert.equal(givenCount, 2);
});

test('R3.3 eliminateFromPeers returns deduplicated contradiction indices when multiple peers collide', () => {
  const grid = createEmptyGrid();
  grid[0].value = 5; grid[0].candidates = [5];
  grid[1].value = 5; grid[1].candidates = [5];
  grid[2].value = 5; grid[2].candidates = [5];
  const { contradictions } = eliminateFromPeers(grid, 0, 5);
  const unique = new Set(contradictions);
  assert.equal(contradictions.length, unique.size, `Duplicate contradiction indices returned: ${JSON.stringify(contradictions)}`);
});

test('R3.4 toIndex and toCoords throw RangeError on out-of-bounds coordinates', () => {
  assert.throws(() => toIndex(-1, 0), RangeError);
  assert.throws(() => toIndex(9, 0), RangeError);
  assert.throws(() => toIndex(0, 10), RangeError);
  assert.throws(() => toCoords(-1), RangeError);
  assert.throws(() => toCoords(81), RangeError);
});

test('R3.5 propagate() rejects NaN or non-numeric maxCollapses safely without silent infinite loop or crash', () => {
  const clues = Array(81).fill(0);
  clues[1] = 1; clues[2] = 2; clues[3] = 3; clues[4] = 4;
  clues[5] = 5; clues[6] = 6; clues[7] = 7; clues[8] = 8; // cell 0 forced to 9
  const { grid } = buildGridFromClues(clues);
  const res = propagate(grid, { maxCollapses: NaN });
  assert.equal(res.collapsedIndices.length, 0, 'NaN maxCollapses should not collapse cells');
});

test('R3.6 Adversarial backtrack-budget guard prevents UI freeze on pathological/unsolvable search', () => {
  // Arto Inkala's notoriously hard Sudoku or a tight backtrack cap (maxBacktracks: 50)
  const hard17 = [
    0,0,0, 0,0,0, 0,1,0,
    4,0,0, 0,0,0, 0,0,0,
    0,2,0, 0,0,0, 0,0,0,
    0,0,0, 0,5,0, 4,0,7,
    0,0,8, 0,0,0, 3,0,0,
    0,0,1, 0,9,0, 0,0,0,
    3,0,0, 4,0,0, 2,0,0,
    0,5,0, 1,0,0, 0,0,0,
    0,0,0, 8,0,6, 0,0,0,
  ];
  const { grid } = buildGridFromClues(hard17);
  // Request a strict cap of 50 backtracks (hard17 normally takes 1439)
  const res = solveWithWFC(grid, { maxBacktracks: 50 });
  assert.equal(res.solved, false, 'Should abort when backtrack budget is exceeded');
  assert.equal(res.aborted, true, 'Should explicitly flag aborted: true when budget exceeded');
  assert.ok(res.backtracks <= 55, `Expected backtracks capped near 50, got ${res.backtracks}`);
});

test('R3.7 Corrupted cell state (value set but candidates empty or mismatched) caught as contradiction', () => {
  const g = createEmptyGrid();
  g[0].value = 5;
  g[0].candidates = [3]; // Mismatched invariant!
  const res = solveWithWFC(g);
  assert.equal(res.solved, false, 'Mismatched value/candidates state must be rejected');
});

const passed = results.filter((r) => r.pass).length;
console.log(JSON.stringify({ round: 'Round 3: Adversarial Checks', passed, total: results.length, results }, null, 2));
if (passed !== results.length) process.exitCode = 1;
