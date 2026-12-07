# WFC Sudoku Solver

An interactive, zero-dependency browser applet that demonstrates **Wave Function Collapse (WFC)** constraint propagation and **Minimum Remaining Values (MRV)** entropy solving on a 9×9 Sudoku grid.

Built with readability-first ES Modules, a custom **Retro Terminal** theme, and full automated QA coverage (**30/30 tests passing** across intended-use, edge-case, adversarial, and real-browser Chromium DOM E2E rounds).

---

## Features

- **Live Superposition Grid**: Every open square displays its remaining valid potentials (`1–9`) and shades progressively from pure white (`9` potentials) toward sky cyan (`#38BDF8`) as entropy drops.
- **17-Clue Threshold Mechanics**:
  - **Below 17 clues**: Direct peer elimination only—cells narrowed to 1 remaining potential stay uncollapsed as **faded-out final-digit previews**.
  - **At/above 17 clues** (the proven minimum for a unique 9×9 Sudoku): Adding clues triggers bounded **3-cell wave collapses**, unlocking **+3 Wave** stepping and full **Auto-Solve**.
- **Tick-by-Tick Wave Flash**: Every collapse replays in configurable ticks (`Slow`, `Normal`, `Fast`, `Instant`), flashing (`#FACC15`) both the collapsed cell and every peer whose candidate array shrank.
- **MRV Entropy Guess Markers**: Solved cells deduced via speculative lowest-entropy branching carry a subtle `#FACC15` corner pip and hover tooltip, contrasting pure constraint propagation against search branches.
- **Curated Presets**: Includes **16 Clues (1 Away)**, **17 Clues (Minimal)**, and **30 Clues (Wave Cascade)** for instant portfolio testing.

---

## Hosting & Live Demo (GitHub Pages)

> **Note on GitHub Webview:** GitHub's repository file viewer renders `.html` files as syntax-highlighted source code rather than executing scripts. To make this applet playable directly in the browser, enable **GitHub Pages** (zero build step required):

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose **`main`** and **`/ (root)`**, and click **Save**.
4. Your live interactive demo will be served at `https://<your-username>.github.io/<repo-name>/`.

*(A `.nojekyll` file is already included so GitHub Pages serves the ES modules directly.)*

---

## Running Locally & Testing

Because the app uses native ES Modules (`<script type="module">`), serve the repo folder over any local static server:

```bash
# Python 3
python3 -m http.server 8000
# Open http://localhost:8000
```

Run the 4-round automated test suite (Node 18+ for unit tests; Python 3 + Selenium/Chromium for DOM E2E):

```bash
node tests/round1_intended.test.js
node tests/round2_edge.test.js
node tests/round3_adversarial.test.js
python3 tests/round4_dom_e2e.py
```

---

## Project Structure

```text
wfc-sudoku/
├── index.html                      # Entry point (GitHub Pages root)
├── styles.css                      # Retro Terminal theme & entropy styles
├── package.json                    # Native ESM marker ("type": "module", zero deps)
├── .nojekyll                       # Disables Jekyll processing on GitHub Pages
├── LICENSE                         # MIT License
├── src/
│   ├── grid.js                     # 81-cell data model, bounds-checked coords, PEERS[81]
│   ├── wfc.js                      # Direct elimination, FIFO propagate(), MRV solveWithWFC()
│   ├── presets.js                  # 16-clue, 17-clue minimal, and 30-clue starter boards
│   ├── ui.js                       # DOM renderer, entropy blending, tooltips, flash ticks
│   └── main.js                     # App state, 17-clue gate, keyboard/keypad wiring
├── tests/
│   ├── round1_intended.test.js     # Round 1: Intended use (8/8)
│   ├── round2_edge.test.js         # Round 2: Edge cases (8/8)
│   ├── round3_adversarial.test.js  # Round 3: Adversarial hardening (7/7)
│   └── round4_dom_e2e.py           # Round 4: Headless Chromium DOM E2E (7/7)
├── docs/
│   ├── PROJECT_WRITEUP.md          # Full presentation write-up, Mermaid diagrams & review
│   └── wfc_sudoku_qa_report.pdf    # Retro Terminal themed QA & bug resolution report
└── legacy-python/
    ├── main.py                     # Original 2023 Python driver stub
    └── sudokuSolver.py             # Original 2023 Python WFC prototype
```

---

## Documentation

- **[Project Presentation Write-Up](docs/PROJECT_WRITEUP.md)** — Objectives, algorithmic breakdown, Mermaid dependency/call trees, and collaborative review.
- **[QA Sweep & Bug Resolution Report (PDF)](docs/wfc_sudoku_qa_report.pdf)** — Full unit & real-browser DOM E2E test results and documentation of all 6 resolved bugs.
