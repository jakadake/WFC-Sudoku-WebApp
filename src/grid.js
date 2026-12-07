/**
 * @fileoverview Core Sudoku grid data model and precomputed peer topology.
 *
 * Isolates board representation, coordinate conversion, deep cloning, and
 * constraint-neighbor lookups from the Wave Function Collapse (WFC) engine
 * and UI layer.
 *
 * Design Philosophy:
 * - Flat 81-cell array (indices 0..80) for 1:1 mapping with both 81-number
 *   puzzle inputs and the 9x9 CSS Grid DOM.
 * - Human-readable arrays (`number[]`) for each cell's superposition of
 *   candidate values so algorithm state is easy to inspect and explain.
 */

/** Standard Sudoku dimension (9x9 grid, 3x3 boxes). */
export const GRID_SIZE = 9;
export const BOX_SIZE = 3;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE;

/** Full initial superposition for an unconstrained cell. */
export const ALL_CANDIDATES = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]);

/**
 * Converts a (row, col) coordinate pair into a flat 0..80 cell index.
 * Throws a RangeError if row or col is outside 0..8.
 * @param {number} row - Row index (0..8).
 * @param {number} col - Column index (0..8).
 * @returns {number} Flat cell index (0..80).
 */
export function toIndex(row, col) {
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(col) ||
    row < 0 ||
    row >= GRID_SIZE ||
    col < 0 ||
    col >= GRID_SIZE
  ) {
    throw new RangeError(`Invalid Sudoku coordinates: row=${row}, col=${col}`);
  }
  return row * GRID_SIZE + col;
}

/**
 * Converts a flat 0..80 cell index into its { row, col, box } coordinates.
 * Box indices run 0..8 from top-left to bottom-right.
 * Throws a RangeError if index is outside 0..80.
 * @param {number} index - Flat cell index (0..80).
 * @returns {{ row: number, col: number, box: number }}
 */
export function toCoords(index) {
  if (!Number.isInteger(index) || index < 0 || index >= CELL_COUNT) {
    throw new RangeError(`Invalid Sudoku cell index: ${index}`);
  }
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  const box = Math.floor(row / BOX_SIZE) * BOX_SIZE + Math.floor(col / BOX_SIZE);
  return { row, col, box };
}

/**
 * Computes the 20 unique peer indices (same row, same column, or same 3x3 box)
 * for a given cell index, excluding the cell itself.
 * @param {number} index - Flat cell index (0..80).
 * @returns {ReadonlyArray<number>} Sorted list of 20 peer indices.
 */
function buildPeersForCell(index) {
  const { row, col } = toCoords(index);
  const boxStartRow = Math.floor(row / BOX_SIZE) * BOX_SIZE;
  const boxStartCol = Math.floor(col / BOX_SIZE) * BOX_SIZE;

  const peerSet = new Set();

  for (let i = 0; i < GRID_SIZE; i++) {
    peerSet.add(toIndex(row, i));
    peerSet.add(toIndex(i, col));
  }

  for (let r = boxStartRow; r < boxStartRow + BOX_SIZE; r++) {
    for (let c = boxStartCol; c < boxStartCol + BOX_SIZE; c++) {
      peerSet.add(toIndex(r, c));
    }
  }

  peerSet.delete(index);
  return Object.freeze([...peerSet].sort((a, b) => a - b));
}

/**
 * Precomputed lookup table mapping each cell index (0..80) to its 20 peers.
 * Computed once at module load so propagation never repeats box/row/col math.
 * @type {ReadonlyArray<ReadonlyArray<number>>}
 */
export const PEERS = Object.freeze(
  Array.from({ length: CELL_COUNT }, (_, index) => buildPeersForCell(index))
);

/**
 * @typedef {Object} Cell
 * @property {number} index - Flat cell index (0..80).
 * @property {number} row - Row index (0..8).
 * @property {number} col - Column index (0..8).
 * @property {number} box - 3x3 box index (0..8).
 * @property {number | null} value - Collapsed digit (1..9), or null if open.
 * @property {boolean} isGiven - True if supplied by the user as an initial clue.
 * @property {number[]} candidates - Remaining valid digits (superposition).
 */

/**
 * Creates a fresh 81-cell grid where every cell is in full superposition [1..9].
 * @returns {Cell[]}
 */
export function createEmptyGrid() {
  return Array.from({ length: CELL_COUNT }, (_, index) => {
    const { row, col, box } = toCoords(index);
    return {
      index,
      row,
      col,
      box,
      value: null,
      isGiven: false,
      candidates: [...ALL_CANDIDATES],
    };
  });
}

/**
 * Deep-clones a grid so speculative WFC guesses and UI undo snapshots
 * never mutate shared candidate arrays.
 * @param {Cell[]} grid
 * @returns {Cell[]}
 */
export function cloneGrid(grid) {
  return grid.map((cell) => ({
    ...cell,
    candidates: [...cell.candidates],
  }));
}

/**
 * Serializes a grid back to an 81-number array (0 = open cell),
 * matching the classic flat puzzle format.
 * @param {Cell[]} grid
 * @returns {number[]}
 */
export function toFlatValues(grid) {
  return grid.map((cell) => cell.value ?? 0);
}
