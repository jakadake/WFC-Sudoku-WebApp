#!/usr/bin/env python3
"""
Round 4: Real-Browser DOM & End-to-End Integration Test Suite.

Drives headless Chromium via Selenium WebDriver against the built WFC Sudoku
web applet to verify zero console errors, live 81-cell DOM rendering, keypad
and keyboard input, 17-clue threshold wave triggers, conflict highlighting,
MRV guess hover tooltips, and single-viewport fit (zero vertical scroll).
"""

import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import time
from selenium import webdriver
from selenium.webdriver.chrome import options as chrome_options
from selenium.webdriver.chrome import service as chrome_service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

REPO_DIR = pathlib.Path(__file__).resolve().parent.parent
BUNDLE_FILE = REPO_DIR.parent / "wfc_sudoku_applet.html"


def build_from_modules():
    """Assembles the modular ES repo (index.html + styles.css + src/*.js) in memory."""
    html = (REPO_DIR / "index.html").read_text()
    css = (REPO_DIR / "styles.css").read_text()
    order = ["src/grid.js", "src/wfc.js", "src/presets.js", "src/ui.js", "src/main.js"]
    chunks = []
    for rel in order:
        code = (REPO_DIR / rel).read_text()
        code = re.sub(r'^import\s+[\s\S]*?from\s+[\'"][^\'"]+[\'"];\s*$', '', code, flags=re.MULTILINE)
        code = re.sub(r'^export\s+(?=(const|function|let|var|class)\b)', '', code, flags=re.MULTILINE)
        chunks.append(code.strip())
    bundle_js = "(function () {\n" + "\n\n".join(chunks) + "\n})();"
    doc = html.replace('<link rel="stylesheet" href="./styles.css" />', f"<style>\n{css}\n</style>")
    doc = doc.replace('<script type="module" src="./src/main.js"></script>', f"<script>\n{bundle_js}\n</script>")
    return doc


def make_driver(tmp_dir):
    xdg_config = os.path.join(tmp_dir, ".config")
    xdg_cache = os.path.join(tmp_dir, ".cache")
    os.makedirs(os.path.join(xdg_config, "chromium", "Crash Reports"), exist_ok=True)
    os.makedirs(xdg_cache, exist_ok=True)
    env = {
        **os.environ,
        "HOME": tmp_dir,
        "XDG_CONFIG_HOME": xdg_config,
        "XDG_CACHE_HOME": xdg_cache,
        "CHROME_CONFIG_HOME": xdg_config,
    }
    opts = chrome_options.Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu")
    opts.add_argument("--disable-crash-reporter")
    opts.add_argument("--allow-file-access-from-files")
    opts.add_argument("--window-size=1280,800")
    opts.add_argument(f"--user-data-dir={tmp_dir}")
    opts.add_argument(f"--crash-dumps-dir={tmp_dir}")
    opts.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    return webdriver.Chrome(options=opts, service=chrome_service.Service(env=env))


def load_html_via_cdp(driver, html_content):
    driver.get("about:blank")
    frame_id = driver.execute_cdp_cmd("Page.getFrameTree", {})["frameTree"]["frame"]["id"]
    driver.execute_cdp_cmd("Page.setDocumentContent", {"frameId": frame_id, "html": html_content})
    time.sleep(0.4)


def run_tests():
    results = []

    def check(name, fn):
        try:
            fn()
            results.append({"name": name, "pass": True})
        except Exception as exc:
            results.append({"name": name, "pass": False, "error": f"{type(exc).__name__}: {exc}"})

    tmp_dir = tempfile.mkdtemp(prefix="wfc_dom_e2e_")
    driver = None

    try:
        driver = make_driver(tmp_dir)
        load_html_via_cdp(driver, build_from_modules())

        def d1_boot_and_console():
            logs = [l for l in driver.get_log("browser") if l.get("level") in ("SEVERE", "ERROR")]
            assert len(logs) == 0, f"Browser console errors on boot: {logs}"
            cells = driver.find_elements(By.CSS_SELECTOR, "#sudokuBoard .cell")
            assert len(cells) == 81, f"Expected 81 cells, got {len(cells)}"
            assert driver.find_element(By.ID, "statClues").text == "16/17"
            assert driver.find_element(By.ID, "statForced").text == "1"
            center = driver.find_element(By.CSS_SELECTOR, '.cell[data-index="40"]')
            assert "forced-single" in center.get_attribute("class"), "R5C5 should be faded forced-single"
            assert driver.find_element(By.ID, "btnWave").get_attribute("disabled") is not None
            assert driver.find_element(By.ID, "btnAutoSolve").get_attribute("disabled") is not None

        check("D1 Boot & Console Audit (0 errors, 81 cells, 16/17 lock, faded R5C5)", d1_boot_and_console)

        def d2_threshold_crossing_and_wave():
            driver.find_element(By.CSS_SELECTOR, '.speed-pill[data-ms="0"]').click()
            driver.find_element(By.CSS_SELECTOR, '.cell[data-index="2"]').click()
            driver.find_element(By.XPATH, '//div[@id="keypad"]/button[text()="4"]').click()
            time.sleep(0.1)
            assert driver.find_element(By.ID, "statClues").text == "17/17"
            assert "unlocked" in driver.find_element(By.ID, "thresholdFill").get_attribute("class")
            assert driver.find_element(By.ID, "btnAutoSolve").get_attribute("disabled") is None
            center = driver.find_element(By.CSS_SELECTOR, '.cell[data-index="40"]')
            assert "solved" in center.get_attribute("class"), "Center forced single should collapse upon crossing 17 clues"
            assert center.text.strip() == "5"
            assert "forced-single propagation" in (center.get_attribute("title") or "")

        check("D2 Crossing 17 Clues via Keypad Fires Bounded Wave & Tooltips", d2_threshold_crossing_and_wave)

        def d3_conflict_and_backspace():
            cell3 = driver.find_element(By.CSS_SELECTOR, '.cell[data-index="3"]')
            cell3.click()
            cell3.send_keys("5")
            time.sleep(0.1)
            assert "conflict" in cell3.get_attribute("class"), "Duplicate 5 in Row 1 should trigger .conflict"
            assert "error" in driver.find_element(By.ID, "statusBanner").get_attribute("class")
            assert driver.find_element(By.ID, "btnAutoSolve").get_attribute("disabled") is not None
            cell3.send_keys(Keys.BACKSPACE)
            time.sleep(0.1)
            assert "conflict" not in cell3.get_attribute("class"), "Backspace should clear conflict"
            assert "error" not in driver.find_element(By.ID, "statusBanner").get_attribute("class")

        check("D3 Conflict Highlighting & Backspace Recovery", d3_conflict_and_backspace)

        def d4_keyboard_navigation():
            cell0 = driver.find_element(By.CSS_SELECTOR, '.cell[data-index="0"]')
            cell0.click()
            driver.switch_to.active_element.send_keys(Keys.ARROW_RIGHT)
            assert "selected" in driver.find_element(By.CSS_SELECTOR, '.cell[data-index="1"]').get_attribute("class")
            driver.switch_to.active_element.send_keys(Keys.ARROW_DOWN)
            assert "selected" in driver.find_element(By.CSS_SELECTOR, '.cell[data-index="10"]').get_attribute("class")
            driver.switch_to.active_element.send_keys(Keys.ARROW_LEFT)
            assert "selected" in driver.find_element(By.CSS_SELECTOR, '.cell[data-index="9"]').get_attribute("class")
            driver.switch_to.active_element.send_keys(Keys.ARROW_UP)
            assert "selected" in driver.find_element(By.CSS_SELECTOR, '.cell[data-index="0"]').get_attribute("class")

        check("D4 Keyboard Arrow Navigation Across Grid", d4_keyboard_navigation)

        def d5_presets_wave_and_autosolve():
            driver.find_element(By.XPATH, '//div[@id="presetGroup"]/button[contains(text(),"30 Clues")]').click()
            time.sleep(0.1)
            assert driver.find_element(By.ID, "statFilled").text == "30/81"
            driver.find_element(By.ID, "btnWave").click()
            time.sleep(0.1)
            assert driver.find_element(By.ID, "statFilled").text == "33/81", "+3 Wave should advance 30 -> 33"
            driver.find_element(By.ID, "btnResetWave").click()
            time.sleep(0.1)
            assert driver.find_element(By.ID, "statFilled").text == "30/81", "Reset Wave should restore 30 clues"
            driver.find_element(By.ID, "btnAutoSolve").click()
            time.sleep(0.2)
            assert driver.find_element(By.ID, "statFilled").text == "81/81"
            guesses30 = driver.find_elements(By.CSS_SELECTOR, ".cell.guess-badge")
            assert len(guesses30) == 0, "30-clue puzzle should solve with 0 MRV guesses"

            driver.find_element(By.XPATH, '//div[@id="presetGroup"]/button[contains(text(),"17 Clues")]').click()
            time.sleep(0.1)
            driver.find_element(By.ID, "btnAutoSolve").click()
            time.sleep(0.3)
            assert driver.find_element(By.ID, "statFilled").text == "81/81"
            guesses17 = driver.find_elements(By.CSS_SELECTOR, ".cell.guess-badge")
            assert len(guesses17) > 0, "17-clue minimal puzzle should display MRV .guess-badge markers"
            assert "MRV lowest-entropy guess" in (guesses17[0].get_attribute("title") or "")

        check("D5 Presets, +3 Wave, Reset Wave & Instant Auto-Solve (30-clue & 17-clue MRV)", d5_presets_wave_and_autosolve)

        def d6_clear_and_viewport_fit():
            driver.find_element(By.ID, "btnClearBoard").click()
            time.sleep(0.1)
            assert driver.find_element(By.ID, "statClues").text == "0/17"
            assert driver.find_element(By.ID, "statFilled").text == "0/81"
            metrics = driver.execute_script(
                "return { scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight };"
            )
            assert metrics["scrollH"] <= metrics["innerH"], (
                f"Vertical overflow at 1280x800: scrollHeight={metrics['scrollH']} > innerHeight={metrics['innerH']}"
            )

        check("D6 Clear Board & Zero-Scroll Single-Viewport Fit (1280x800)", d6_clear_and_viewport_fit)

        def d7_standalone_bundle():
            load_html_via_cdp(driver, BUNDLE_FILE.read_text())
            logs = [l for l in driver.get_log("browser") if l.get("level") in ("SEVERE", "ERROR")]
            assert len(logs) == 0, f"Standalone bundle console errors: {logs}"
            cells = driver.find_elements(By.CSS_SELECTOR, "#sudokuBoard .cell")
            assert len(cells) == 81

        check("D7 Standalone Canvas Bundle Smoke Test (0 console errors)", d7_standalone_bundle)

    finally:
        if driver is not None:
            try:
                driver.quit()
            except Exception:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)

    passed = sum(1 for r in results if r["pass"])
    print(json.dumps({"round": "Round 4: Real-Browser DOM E2E", "passed": passed, "total": len(results), "results": results}, indent=2))
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run_tests()
