/**
 * @fileoverview Curated starter puzzles for testing WFC thresholds and behaviors.
 *
 * Separating preset data from solver and UI code keeps the engine pure and
 * lets portfolio visitors test key states (sub-threshold, minimal 17-clue
 * backtracking, and classic forced-wave cascades) in a single click.
 */

/**
 * @typedef {Object} PuzzlePreset
 * @property {string} id - Unique preset identifier.
 * @property {string} name - Short button label.
 * @property {string} description - Explains what WFC behavior this board showcases.
 * @property {number[]} clues - 81-element flat array (0 = empty cell, 1..9 = given clue).
 */

/** @type {ReadonlyArray<PuzzlePreset>} */
export const PRESETS = Object.freeze([
  {
    id: 'teaser-16',
    name: '16 Clues (1 Away)',
    description:
      'One clue below the 17-clue threshold. Center cell R5C5 is already a faded 1-candidate preview while bottom-right cells stay pure white (9 potentials). Add any valid digit to cross 17 and watch the first wave fire.',
    clues: [
      5, 3, 0, 0, 7, 0, 0, 0, 0,
      6, 0, 0, 1, 9, 5, 0, 0, 0,
      0, 9, 8, 0, 0, 0, 0, 0, 0,

      8, 0, 0, 0, 6, 0, 0, 0, 0,
      4, 0, 0, 8, 0, 3, 0, 0, 1,
      0, 0, 0, 0, 2, 0, 0, 0, 0,

      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
  },
  {
    id: 'minimal-17',
    name: '17 Clues (Minimal)',
    description:
      'Exact 17-clue minimum for a unique Sudoku. Forces WFC beyond pure propagation into lowest-entropy (MRV) guessing and backtracking.',
    clues: [
      0, 0, 0, 0, 0, 0, 0, 1, 0,
      4, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 2, 0, 0, 0, 0, 0, 0, 0,

      0, 0, 0, 0, 5, 0, 4, 0, 7,
      0, 0, 8, 0, 0, 0, 3, 0, 0,
      0, 0, 1, 0, 9, 0, 0, 0, 0,

      3, 0, 0, 4, 0, 0, 2, 0, 0,
      0, 5, 0, 1, 0, 0, 0, 0, 0,
      0, 0, 0, 8, 0, 6, 0, 0, 0,
    ],
  },
  {
    id: 'classic-30',
    name: '30 Clues (Wave Cascade)',
    description:
      'Classic puzzle rich in forced singles—ideal for clicking "+3 Wave" repeatedly or watching a pure constraint-propagation cascade.',
    clues: [
      5, 3, 0, 0, 7, 0, 0, 0, 0,
      6, 0, 0, 1, 9, 5, 0, 0, 0,
      0, 9, 8, 0, 0, 0, 0, 6, 0,

      8, 0, 0, 0, 6, 0, 0, 0, 3,
      4, 0, 0, 8, 0, 3, 0, 0, 1,
      7, 0, 0, 0, 2, 0, 0, 0, 6,

      0, 6, 0, 0, 0, 0, 2, 8, 0,
      0, 0, 0, 4, 1, 9, 0, 0, 5,
      0, 0, 0, 0, 8, 0, 0, 7, 9,
    ],
  },
]);
