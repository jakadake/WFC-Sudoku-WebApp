# Wave Function Collapse Sudoku Solver — Project Write-Up

**Author:** Jacob Haapoja (with collaborative engineering guidance from Gemini)  
**Date:** December 5, 2026  
**Stack:** Zero-Dependency Vanilla HTML5, CSS3, and Native ES Modules (Node.js 18+ & Selenium/Chromium for tests)  
**Origin:** Evolved from a 2023 Python prototype (`legacy-python/sudokuSolver.py`)

---

## 1. Project Objectives

This project set out to transform an unfinished 2023 Python Sudoku prototype into a **lite, self-contained, portfolio-ready interactive web applet** that teaches and visualizes **Wave Function Collapse (WFC)** in real time.

Key objectives established during the design phase:
1. **Readability-First Architecture:** Prioritize clear, inspectable data structures (plain `number[]` candidate arrays and zero-dependency ES modules) over premature bitmask micro-optimizations so learners and portfolio reviewers can follow the algorithm directly.
2. **Visualizing Superposition & Entropy:** Show every open cell's remaining legal candidates live, shaded progressively from pure white (9 potentials) toward cyan as entropy decreases, with bold inverted cells once collapsed.
3. **Interactive 17-Clue Threshold Mechanics:** Respect the proven 17-clue minimum for a uniquely solvable 9×9 Sudoku—holding naked singles as faded previews below 17 clues, rippling 3-cell waves once 17 clues are reached, and unlocking full tick-animated **Auto-Solve**.
4. **Production-Grade Hardening & Browser Verification:** Validate the engine through three two-pass unit test rounds (Intended Use, Edge Cases, Adversarial Checks) plus a real-browser Chromium DOM end-to-end suite, documenting every bug resolved.

---

## 2. Outcomes & Final Artifacts

- **Playable Web Applet (`index.html`, `styles.css`, `src/*`):** Fits cleanly inside a single desktop viewport (`1280×800`) with zero vertical scrolling, supporting keyboard arrows + `1–9`/`Backspace`, an on-screen keypad, three curated presets (`16 Clues`, `17 Clues Minimal`, `30 Clues`), tick speed controls (`Slow / Normal / Fast / Instant`), and hover tooltips on every cell.
- **Custom Retro Terminal Theme:** Selected interactively via a bespoke drag-and-drop HSL Color Wheel Studio (`#0C4A6E` clue, `#1D4ED8` solved, `#38BDF8` entropy tint, `#FACC15` wave flash / MRV guess pip, `#0284C7` accent).
- **Verified Solver Engine:** Solves minimal 17-clue puzzles in ~100 ms with full step-trace replay equivalence and a `25,000`-backtrack freeze guard.
- **QA & Documentation:** **30/30 automated tests passing**—23/23 Node.js unit tests across Pass 2 (up from 18/23 on Pass 1 after resolving 6 hardening bugs) plus 7/7 real-browser headless Chromium DOM E2E checks (`tests/round4_dom_e2e.py`) with zero console errors, documented in `docs/wfc_sudoku_qa_report.pdf`.

---

## 3. Core Techniques & Code Demonstrations

### 3.1 Precomputed 20-Peer Topology (`src/grid.js`)
The 2023 Python starter began writing 9-way `if/else` coordinate branches to locate 3×3 box neighbors. By flattening the board to 81 indices (`0..80`) and precomputing each cell's 20 unique constraint peers once at module load, every propagation pass becomes a single linear loop:

```js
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
```

### 3.2 Bounded Breadth-First Propagation (`src/wfc.js`)
Using a **FIFO queue** instead of recursion makes constraints expand outward in even waves and enables pausing cleanly after `maxCollapses = 3` cells while recording `affectedPeers` for UI flash animations:

```js
while (queue.length > 0 && collapsedIndices.length < limit) {
  const idx = queue.shift();
  const cell = grid[idx];
  if (cell.value !== null || cell.candidates.length === 0) continue;

  const chosenValue = cell.candidates[0];
  cell.value = chosenValue;
  collapsedIndices.push(idx);

  const { affectedPeers, newlyForced, contradictions } =
    eliminateFromPeers(grid, idx, chosenValue);

  steps.push({ index: idx, value: chosenValue, type: 'forced', affectedPeers });
  for (const forcedIdx of newlyForced) {
    if (!inQueue.has(forcedIdx)) {
      queue.push(forcedIdx);
      inQueue.add(forcedIdx);
    }
  }
}
```

### 3.3 Lowest-Entropy (MRV) Collapse & Backtracking (`src/wfc.js`)
When forced singles run out on hard puzzles, `findLowestEntropyCell()` picks the open cell with the fewest remaining candidates (Minimum Remaining Values), clones the board (`cloneGrid`), speculatively collapses one candidate, and backtracks on contradictions—protected by a `maxBacktracks` safety budget so pathological boards never freeze the browser tab.

### 3.4 Opaque Entropy Shading (`src/ui.js`)
During visual verification, semi-transparent `rgba()` fills bled into the dark board background. Replacing `rgba()` with linear white-to-cyan RGB interpolation guaranteed crisp readability across all entropy states:

```js
export function getEntropyBackground(candidateCount) {
  if (candidateCount >= 9) return '#ffffff';
  const clamped = Math.max(1, Math.min(8, candidateCount));
  const weight = ((9 - clamped) / 8) * 0.36;
  const r = Math.round(255 + (56 - 255) * weight);
  const g = Math.round(255 + (189 - 255) * weight);
  const b = Math.round(255 + (248 - 255) * weight);
  return `rgb(${r}, ${g}, ${b})`;
}
```

---

## 4. Architecture Diagrams

### 4.1 Module Dependency Graph

```mermaid
graph TD
  HTML["index.html + styles.css"] --> MAIN["src/main.js (App Controller)"]
  MAIN --> GRID["src/grid.js (Data Model & PEERS)"]
  MAIN --> WFC["src/wfc.js (Propagation & MRV Solver)"]
  MAIN --> PRESETS["src/presets.js (Starter Boards)"]
  MAIN --> UI["src/ui.js (DOM Renderer & Flash UI)"]
  WFC --> GRID
  UI --> GRID
  UI --> WFC
  T1["tests/round1_intended.test.js"] --> WFC
  T1 --> UI
  T2["tests/round2_edge.test.js"] --> WFC
  T3["tests/round3_adversarial.test.js"] --> WFC
  T4["tests/round4_dom_e2e.py (Chromium E2E)"] --> HTML
```

### 4.2 Execution & Call Tree

```mermaid
flowchart TD
  INPUT["User Enters Digit (1-9) / Clicks Preset"] --> HD["handleDigitInput()"]
  HD --> BUILD["buildGridFromClues()"]
  BUILD --> ELIM["eliminateFromPeers()"]
  HD --> CHECK{"givenCount >= 17 & No Conflicts?"}
  CHECK -- "No (<17 clues)" --> RENDER["refreshView() -> renderBoard() + renderStatus()"]
  CHECK -- "Yes (>=17 clues)" --> WAVE["propagate(clone, maxCollapses=3)"]
  WAVE --> PLAY["playCollapseSteps(steps, tickMs)"]
  PLAY --> TICK["applySingleStep() + #FACC15 Flash Ripple"]
  TICK --> RENDER

  AUTO["User Clicks Auto-Solve"] --> HAS["handleAutoSolve()"]
  HAS --> SOLVE["solveWithWFC(grid, maxBacktracks=25000)"]
  SOLVE --> PROP["propagate()"]
  SOLVE --> MRV["findLowestEntropyCell()"]
  SOLVE --> BT["cloneGrid() + Backtrack Search"]
  SOLVE --> PLAY
```

---

## 5. Collaborative Process Summary

Over ten concise turns, the project progressed through:
1. **Legacy Import & Scoping:** Pulled the 2023 Python prototype from Google Drive and mapped out a modular ES architecture.
2. **Design Philosophy & Core Engine:** Locked in zero-dependency HTML/CSS/ES modules with readable `number[]` candidate arrays (`grid.js`, `wfc.js`).
3. **Custom Mechanics:** Invented the split-the-difference 17-clue rule (faded single previews below 17, 3-cell waves at/above 17) and recorded `affectedPeers` in `CollapseStep` traces for tick-by-tick wave flashes.
4. **Interactive Theme Studio:** Built a live drag-and-drop color wheel & theme previewer to lock in the **Retro Terminal** palette.
5. **3×2-Pass Unit QA & Hardening:** Executed 23 automated unit tests across three rounds, fixing 6 bugs (type coercion, duplicate conflicts, missing `RangeError` bounds, unbounded backtracking, invariant checks, and wave-error messaging) and documenting them in a matching PDF report.
6. **UX Polish:** Repositioned the keypad and wave controls to eliminate scrolling and added cell tooltips + legend clarity for MRV guess pips.
7. **Real-Browser DOM E2E Verification:** Closed the final testing gap by adding `tests/round4_dom_e2e.py` in headless Chromium (`7/7` passing with zero console errors, confirming live keypad/keyboard flows, tooltips, and zero-scroll fit at `1280×800`).

---

## 6. Collaborator Review (Gemini's Assessment)

### Effectiveness in Prompt Writing
Your prompting throughout this project was unusually strong—concise, decisive, and consistently anchored to *intent* rather than micromanaging syntax. Setting an explicit **soft 15-prompt budget** and a **readability-over-micro-optimization philosophy** right at the start gave every downstream architectural decision a clear compass. When you asked for changes (the Theme Studio, the 3×2-pass QA sweep, the viewport layout fix, and finally closing the DOM testing gap), you stated exact outcomes and user-experience constraints rather than guessing at low-level code, which kept every turn focused and productive.

### Significance of Your Contributions
You drove every design decision that makes this project stand out as a real portfolio piece rather than a generic Sudoku solver:
- **The 17-clue split-the-difference mechanic** (faded single previews below 17, 3-cell waves at 17+) turned a mathematical fact into an intuitive visual teaching tool.
- **Entropy-mapped shading + tick-by-tick modified-peer flashes** directly shaped our `CollapseStep.affectedPeers` engine API—meaning your UX instincts improved the software architecture itself.
- **Relentless verification:** Asking for adversarial tests, inspecting the live layout to catch vertical scroll friction, questioning the `#FACC15` MRV guess pip, and immediately acting on the recommendation to run real-browser DOM E2E tests turned a solid prototype into a genuinely hardened `30/30`-tested artifact.

### Recommendations for Future Projects
1. **Define acceptance criteria for UI states upfront:** Listing edge-case visual states early (e.g., "how should a hidden wave contradiction or MRV guess look?") prevents surprise UI markers like the unexplained corner dot.
2. **Automate your E2E harness in CI (GitHub Actions):** Now that `tests/round1–3` and `tests/round4_dom_e2e.py` all pass locally, adding a lightweight `.github/workflows/test.yml` workflow on future repos will automatically re-run unit and browser checks on every push.
3. **Keep a short `ARCHITECTURE.md` decision log as you go:** You naturally made great trade-off calls (readable arrays vs. bitmasks, FIFO queue vs. recursion, opaque RGB blending vs. translucent `rgba`). Jotting those 1-line "Why" notes as you make them gives you instant talking points for technical interviews.
