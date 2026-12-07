/**
 * Round 1: Intended Use Unit Tests (Pass 1 & Pass 2)
 * Verifies core data model, peer topology, 17-clue threshold behavior,
 * bounded 3-cell wave propagation, MRV backtracking solver, step-trace replay,
 * preset integrity, and UI entropy shading.
 */

import assert from 'node:assert/strict';
import {
  CELL_COUNT,
  PEERS,
  ALL_CANDIDATES,
  toIndex,
  toCoords,
  createEmptyGrid,
  cloneGrid,
  toFlatValues,
} from '../src/grid.js';
import {
  AUTO_SOLVE_THRESHOLD,
  DEFAULT_COLLAPSE_STEP,
  buildGridFromClues,
  eliminateFromPeers,
  getForcedSingles,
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

function isValidCompleteBoard(grid) {
  if (grid.length !== 81) return false;
  for (let i = 0; i < 81; i++) {
    const v = grid[i].value;
    if (!Number.isInteger(v) || v < 1 || v > 9) return false;
    for (const p of PEERS[i]) {
      if (grid[p].value === v) return false;
    }
  }
  return true;
}

test('R1.1 Grid initializes 81 cells in full [1..9] superposition', () => {
  const g = createEmptyGrid();
  assert.equal(g.length, 81);
  assert.ok(g.every((c, i) => c.index === i && c.value === null && !c.isGiven && c.candidates.length === 9));
});

test('R1.2 Coordinate round-trip toIndex <-> toCoords across all 81 cells', () => {
  for (let i = 0; i < CELL_COUNT; i++) {
    const { row, col, box } = toCoords(i);
    assert.equal(toIndex(row, col), i);
    assert.ok(row >= 0 && row <= 8 && col >= 0 && col <= 8 && box >= 0 && box <= 8);
  }
});

test('R1.3 Precomputed PEERS table has exactly 20 symmetric unique peers per cell', () => {
  assert.equal(PEERS.length, 81);
  for (let i = 0; i < 81; i++) {
    assert.equal(PEERS[i].length, 20);
    assert.ok(!PEERS[i].includes(i));
    for (const p of PEERS[i]) {
      assert.ok(PEERS[p].includes(i), `Peer symmetry failed for ${i} <-> ${p}`);
    }
  }
});

test('R1.4 cloneGrid isolates candidate arrays from mutation', () => {
  const g = createEmptyGrid();
  const c = cloneGrid(g);
  c[10].candidates.pop();
  c[10].value = 9;
  assert.equal(g[10].candidates.length, 9);
  assert.equal(g[10].value, null);
});

test('R1.5 Sub-17 preset (teaser-16) holds forced singles uncollapsed & locks Auto-Solve', () => {
  const p16 = PRESETS.find((p) => p.id === 'teaser-16');
  const { grid, givenCount, contradictions } = buildGridFromClues(p16.clues);
  assert.equal(givenCount, 16);
  assert.equal(contradictions.length, 0);
  const forced = getForcedSingles(grid);
  assert.ok(forced.length >= 1, 'Expected at least 1 faded forced single');
  assert.equal(grid[forced[0]].value, null, 'Forced single must remain uncollapsed below 17 clues');
  const status = getAutoSolveStatus(grid, givenCount, contradictions);
  assert.equal(status.ready, false);
});

test('R1.6 Classic 30-clue puzzle collapses exactly 3 cells per bounded wave & records affectedPeers', () => {
  const p30 = PRESETS.find((p) => p.id === 'classic-30');
  const { grid, givenCount, contradictions } = buildGridFromClues(p30.clues);
  assert.equal(givenCount, 30);
  assert.equal(contradictions.length, 0);
  const wave = propagate(grid, { maxCollapses: DEFAULT_COLLAPSE_STEP });
  assert.equal(wave.ok, true);
  assert.equal(wave.collapsedIndices.length, 3);
  assert.equal(wave.steps.length, 3);
  assert.ok(wave.steps.every((s) => s.type === 'forced' && Array.isArray(s.affectedPeers)));
});

test('R1.7 Full WFC solver solves all 3 presets validly & replays step trace identically', () => {
  for (const preset of PRESETS) {
    const { grid } = buildGridFromClues(preset.clues);
    const beforeFlat = toFlatValues(grid);
    const res = solveWithWFC(grid);
    assert.equal(res.solved, true, `Preset ${preset.id} should solve`);
    assert.ok(isValidCompleteBoard(res.grid), `Preset ${preset.id} solution invalid`);
    // Ensure input grid was not mutated
    assert.deepEqual(toFlatValues(grid), beforeFlat);
    // Replay steps from initial grid
    const replay = cloneGrid(grid);
    for (const step of res.steps) {
      replay[step.index].value = step.value;
      replay[step.index].candidates = [step.value];
      eliminateFromPeers(replay, step.index, step.value);
    }
    assert.ok(isValidCompleteBoard(replay), `Step replay failed for ${preset.id}`);
  }
});

test('R1.8 UI entropy shading returns pure #FFFFFF at 9 and progressively tints 8..1', () => {
  assert.equal(getEntropyBackground(9), '#ffffff');
  const c8 = getEntropyBackground(8);
  const c1 = getEntropyBackground(1);
  assert.notEqual(c8, '#ffffff');
  assert.notEqual(c8, c1);
  assert.ok(c1.startsWith('rgb('));
});

const passed = results.filter((r) => r.pass).length;
console.log(JSON.stringify({ round: 'Round 1: Intended Use', passed, total: results.length, results }, null, 2));
if (passed !== results.length) process.exitCode = 1;
