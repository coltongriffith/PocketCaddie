# Calibrating the explorationmaps.com selectors

The bot's logic is finished, but the **selectors** in
`app/adapters/selectors.py` are educated guesses made without seeing the live
site (it couldn't be inspected from the build environment). You calibrate them
once, on a machine that can reach `https://explorationmaps.com`, and then the
bot works. You only ever edit **one file**: `app/adapters/selectors.py`.

You do *not* need to touch any other code.

---

## Step 1 — Record yourself using the site (easiest)

Playwright ships a "codegen" recorder. It opens a real browser; you do the task
by hand (search a company, open/build its map) and it writes the matching
selectors for you.

```bash
# from the project root, with deps installed (pip install -r requirements.txt)
PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers \
python3 -m playwright codegen https://explorationmaps.com --browser chromium
```

or simply:

```bash
python3 -m app.cli --calibrate
```

(That convenience command runs the same codegen against your configured
`EXPLORATION_BASE_URL`.)

In the recorder window:
1. Dismiss any cookie/consent banner.
2. Type a company name into the search box and run the search.
3. Click the result (if there is a result list) and let the map render.

As you click, the Inspector pane shows the selector for each element (and the
generated Python). Those are the strings you need.

> No display available? Run codegen on your laptop/desktop instead — you only
> need the resulting selector strings, which you then paste into
> `selectors.py`. The site never has to load on the server.

---

## Step 2 — Paste the selectors into `app/adapters/selectors.py`

Each constant is tagged `# CALIBRATE`. Replace the guesses with what you saw.
You can keep a list of fallbacks per field — the adapter uses the first that
matches.

| Constant        | What it is                                              |
|-----------------|---------------------------------------------------------|
| `BASE_PATH`     | The landing path to start on (often just `"/"`).        |
| `COOKIE_ACCEPT` | The "Accept cookies" button (optional; ok if missing).  |
| `SEARCH_INPUT`  | The box you type a company name into.                   |
| `SEARCH_SUBMIT` | The search button (if Enter works, this can stay empty).|
| `RESULT_ITEM`   | A search-result row to click (skip if search updates the map directly). |
| `MAP_READY`     | An element that exists only once the map has rendered.  |

Prefer robust selectors (Playwright syntax):
- `get_by_role`-style: `"role=button[name='Search']"`
- by placeholder: `"input[placeholder='Search']"`
- by visible text: `"text=Accept"`
See https://playwright.dev/python/docs/locators.

---

## Step 3 — Test it

```bash
# 1. Just open the site and screenshot the landing page (no search):
python3 -m app.cli --company "Northern Star Resources" --dry-run --headed

# 2. Full run, visible browser, so you can watch it:
python3 -m app.cli --company "Northern Star Resources" --headed
```

Check `outputs/<run_id>/map.png`. If a step can't find its element, the run
fails with a message naming the **step** and the **selector** it tried, and
saves `FAIL_<step>.png` + `FAIL_<step>.html` in the run folder — open the
`.html` to find the correct selector, update `selectors.py`, and re-run.

That's the whole loop: record → paste → test.
