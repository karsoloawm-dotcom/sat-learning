"""Smoke-test the locally built walkthrough, its water and its door interaction."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
html = root / 'Suzume - courtyard walkthrough.html'
with TemporaryDirectory() as profile, sync_playwright() as playwright:
    browser = playwright.chromium.launch_persistent_context(profile, channel='chrome')
    page = browser.pages[0]
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.goto(html.as_uri() + '?capture=1&lang=en')
    page.wait_for_function('window.courtyardReady && !document.querySelector("#enter").disabled')
    assert page.evaluate('Object.keys(window.courtyardViews).length') == 6
    page.emulate_media(reduced_motion='reduce')
    page.locator('#enter').click()
    page.keyboard.press('t')
    page.wait_for_function('window.courtyardLighting.mode === "midnight"')
    page.keyboard.down('w')
    try:
        page.wait_for_function("""() => {
            const hint = document.querySelector('#hint');
            return !hint.hidden && hint.textContent === CourtyardStrings.t('tryLatchKey','en');
        }""", timeout=18000)
    finally:
        page.keyboard.up('w')
    page.keyboard.press('e')
    page.wait_for_function("document.querySelector('#hint').textContent === CourtyardStrings.t('doorLocked','en')")
    assert page.evaluate('window.courtyardRenderStats.calls > 0')
    assert not errors, errors
    browser.close()
print('Passed standalone entry, lighting, reduced motion, walking and latch.')
