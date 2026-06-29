# Exploration Maps Bot

A simple bot that builds maps on **explorationmaps.com** for you. Keep a list
of your companies in one file, type a company name in a small web page, click
**Generate**, and the bot opens the site, searches that company, builds the
map, and saves a screenshot — leaving the map open in the browser for you to
review.

- **You maintain:** a list of companies in `data/companies.json`.
- **You operate it from:** a tiny local web page (or the command line).
- **It produces:** a PNG screenshot of the map under `outputs/<run_id>/`, and
  leaves the browser open so you can keep working with the map.

> Built with Python + [Playwright](https://playwright.dev/python/). The site
> needs no login.
>
> **Runs on your own computer**, not a cloud service. It drives a real browser
> and leaves the map open for you, which only works locally — so don't deploy
> it to Vercel/serverless (the browser there is headless and gets torn down
> after each request). GitHub just stores the code; you clone it and run it
> here.

---

## 1. Setup (once)

```bash
# from the project folder
python3 -m pip install -r requirements.txt
python3 -m playwright install chromium      # one-time: download the browser
cp .env.example .env                         # defaults are fine to start
cp data/companies.example.json data/companies.json
```

On Windows use `python` instead of `python3`. (If you're on a managed/cloud
host that preinstalls Chromium and sets `PLAYWRIGHT_BROWSERS_PATH`, you can
skip the `playwright install` step — the bot auto-detects the browser when
`CHROMIUM_PATH` is left blank.)

Check the browser launches:

```bash
python3 -m app.cli --browser-check
```

---

## 2. Test your install (offline, no real site needed)

Before touching explorationmaps.com, confirm everything works end to end. The
self-test runs the full search → build → screenshot pipeline against a bundled
mock page — no internet, no calibration:

```bash
python3 -m app.cli --self-test
```

You want `PASS - pipeline works.` and a screenshot under `outputs/<run_id>/`.
That proves Python, Playwright, the browser, and the bot's flow are all good;
only the real site's selectors remain (next step).

Other offline checks:

```bash
python3 -m app.cli --list                 # your company list loads
python3 -m app.cli --lookup "NST"         # name/alias/fuzzy lookup works
```

---

## 3. Calibrate the site selectors (once) — IMPORTANT

The bot's logic is complete, but it needs to know *where* the search box, the
results, and the map are on explorationmaps.com. Those couldn't be inspected
when the bot was built, so they start as **placeholder guesses** in
`app/adapters/selectors.py`.

Spend ~5 minutes capturing the real ones (you only edit that one file):

```bash
python3 -m app.cli --calibrate
```

Follow **[tools/calibrate.md](tools/calibrate.md)** — it walks through
recording yourself using the site and pasting the selectors in. Until this is
done, runs will fail with a clear message telling you which selector to fix.

---

## 4. Maintain your company list

Edit `data/companies.json`. Only `name` is required; everything else is
optional. `search_terms` is what the bot types into the site (defaults to the
company name).

```json
{
  "version": 1,
  "companies": [
    {
      "name": "Northern Star Resources",
      "aliases": ["Northern Star", "NST"],
      "search_terms": ["Northern Star Resources"],
      "hq_location": "Perth, WA, Australia",
      "commodities": ["Gold"]
    }
  ]
}
```

A CSV file works too (set `COMPANIES_FILE=data/companies.csv`); columns:
`name,aliases,hq_location,commodities,search_terms,primary_lat,primary_lon,notes`
(use `;` to separate multiple values in a cell).

Check it loaded:

```bash
python3 -m app.cli --list
python3 -m app.cli --lookup "NST"
```

---

## 5. Run it

### Web page (recommended)

```bash
./run.sh
```

On Windows (or anywhere `./run.sh` doesn't work), run the same thing directly:

```bash
python -m uvicorn app.web.server:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000>, start typing a company (autocomplete helps),
click **Generate**, and watch the steps light up. The finished map screenshot
appears on the page, and the map is left open in the browser.

### Command line

```bash
# build a map, watch a visible browser, leave it open at the end:
python3 -m app.cli --company "Northern Star Resources" --headed

# just open the site (no search) to sanity-check:
python3 -m app.cli --company "Northern Star Resources" --dry-run --headed
```

Outputs land in `outputs/<run_id>/`: `map.png`, `result.json`, `run.log`
(and `FAIL_<step>.png` / `.html` if something went wrong).

---

## How it's put together

```
app/
  config.py          settings from .env
  data_loader.py     reads your company file, fuzzy name lookup
  browser.py         launches Chromium (explicit path; no download)
  adapters/
    selectors.py     << the ONE file you calibrate (all site selectors)
    exploration_maps.py  the search -> build -> capture flow
    base.py          adapter interface + failure screenshots
  orchestrator.py    company -> data -> adapter -> artifacts (+ progress)
  run_store.py       in-memory run state for the web UI
  web/server.py      FastAPI page + live progress (SSE) + artifact serving
  cli.py             command-line entry point
data/                your company list
outputs/             per-run artifacts (gitignored)
tools/calibrate.md   how to capture selectors
```

All website-specific knowledge lives in `app/adapters/`. If explorationmaps.com
changes its layout, re-calibrate `selectors.py` — nothing else needs to change.

---

## Settings (`.env`)

| Key | Default | Meaning |
|-----|---------|---------|
| `EXPLORATION_BASE_URL` | `https://explorationmaps.com` | site to drive |
| `HEADLESS` | `false` | `true` = hidden browser (no window) |
| `KEEP_OPEN` | `true` | leave the map open after a successful run (headed only) |
| `SLOWMO_MS` | `0` | slow each action down, to watch/debug |
| `CHROMIUM_PATH` | preinstalled path | Chromium binary location |
| `COMPANIES_FILE` | `data/companies.json` | your company list |
| `OUTPUTS_DIR` | `outputs` | where artifacts are saved |
| `WEB_HOST` / `WEB_PORT` | `127.0.0.1` / `8000` | web server address |

---

## Troubleshooting

- **A run fails naming a selector** → the site layout doesn't match the
  guesses (or has changed). Open the `FAIL_<step>.html` in the run folder, find
  the right selector, update `app/adapters/selectors.py`. See
  [tools/calibrate.md](tools/calibrate.md).
- **Browser won't launch** → run `python3 -m app.cli --browser-check`; if it
  fails, fix `CHROMIUM_PATH` in `.env`.
- **No window appears** → set `HEADLESS=false` in `.env` (it is by default).
  A visible browser needs a desktop/display; on a headless server use
  `HEADLESS=true` and rely on the saved screenshot.
- **Company not found** → `python3 -m app.cli --lookup "<name>"` shows close
  matches; check `data/companies.json`.
