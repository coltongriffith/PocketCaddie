"use strict";

const form = document.getElementById("run-form");
const companyInput = document.getElementById("company");
const dryRunInput = document.getElementById("dry-run");
const generateBtn = document.getElementById("generate");
const formNote = document.getElementById("form-note");

const progressSection = document.getElementById("progress");
const stagesEl = document.getElementById("stages");
const closeBtn = document.getElementById("close-browser");

const resultSection = document.getElementById("result");
const artifactsEl = document.getElementById("artifacts");

const logWrap = document.getElementById("logwrap");
const logEl = document.getElementById("log");

let currentRunId = null;
let eventSource = null;

// ---- company autocomplete -------------------------------------------------
async function loadCompanies() {
  try {
    const res = await fetch("/api/companies");
    const data = await res.json();
    const list = document.getElementById("company-list");
    list.innerHTML = "";
    (data.companies || []).forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      list.appendChild(opt);
    });
    if (data.error) {
      formNote.textContent = data.error;
    }
  } catch (err) {
    formNote.textContent = "Could not load company list: " + err;
  }
}

// ---- UI helpers -----------------------------------------------------------
function resetStages() {
  stagesEl.querySelectorAll(".stage").forEach((li) => {
    li.className = "stage pending";
  });
}

function setStage(stage, status) {
  const li = stagesEl.querySelector('[data-stage="' + stage + '"]');
  if (!li) return; // dynamic stages like "error" just go to the log
  if (status === "started") li.className = "stage running";
  else if (status === "ok") li.className = "stage ok";
  else if (status === "failed") li.className = "stage failed";
  else if (status === "info") li.className = "stage ok";
}

function appendLog(event) {
  const time = new Date((event.ts || Date.now() / 1000) * 1000).toLocaleTimeString();
  const line = document.createElement("div");
  let cls = "";
  if (event.status === "failed") cls = "log-fail";
  else if (event.status === "ok") cls = "log-ok";
  line.className = cls;
  line.textContent = `[${time}] ${event.stage} — ${event.status} ${event.message || ""}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function showArtifacts(result) {
  artifactsEl.innerHTML = "";
  if (!result || !result.artifacts || !result.artifacts.length) {
    artifactsEl.textContent = "No artifacts produced.";
    return;
  }
  result.artifacts.forEach((art) => {
    const wrap = document.createElement("div");
    wrap.className = "artifact";
    const cap = document.createElement("div");
    cap.className = "cap";
    cap.textContent = art.label || art.type;
    wrap.appendChild(cap);

    if (art.type === "png") {
      const img = document.createElement("img");
      img.src = `/outputs/${result.run_id}/${art.location}`;
      img.alt = art.label || "map";
      wrap.appendChild(img);
    } else if (art.type === "url") {
      const a = document.createElement("a");
      a.href = art.location;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = art.location;
      wrap.appendChild(a);
    } else {
      const a = document.createElement("a");
      a.href = `/outputs/${result.run_id}/${art.location}`;
      a.target = "_blank";
      a.textContent = art.location;
      wrap.appendChild(a);
    }
    artifactsEl.appendChild(wrap);
  });
}

function finishRun(result) {
  generateBtn.disabled = false;
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (result && Object.keys(result).length) {
    resultSection.hidden = false;
    showArtifacts(result);
    // Offer to close the browser if it was left open (success + keep_open).
    if (result.status === "succeeded") {
      closeBtn.hidden = false;
    }
  }
}

// ---- run lifecycle --------------------------------------------------------
async function startRun(company, dryRun) {
  generateBtn.disabled = true;
  formNote.textContent = "";
  resetStages();
  logEl.innerHTML = "";
  artifactsEl.innerHTML = "";
  resultSection.hidden = true;
  closeBtn.hidden = true;
  progressSection.hidden = false;
  logWrap.hidden = false;

  let res;
  try {
    res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company: company, dry_run: dryRun }),
    });
  } catch (err) {
    formNote.textContent = "Could not start run: " + err;
    generateBtn.disabled = false;
    return;
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    formNote.textContent = "Could not start run: " + (detail.detail || res.status);
    generateBtn.disabled = false;
    return;
  }

  const data = await res.json();
  currentRunId = data.run_id;
  streamEvents(currentRunId);
}

function streamEvents(runId) {
  eventSource = new EventSource(`/api/runs/${runId}/events`);

  eventSource.addEventListener("progress", (e) => {
    const event = JSON.parse(e.data);
    setStage(event.stage, event.status);
    appendLog(event);
  });

  eventSource.addEventListener("result", (e) => {
    const result = JSON.parse(e.data);
    finishRun(result);
  });

  eventSource.addEventListener("error", () => {
    // Connection dropped; fall back to a one-shot snapshot.
    fetch(`/api/runs/${runId}`)
      .then((r) => r.json())
      .then((snap) => {
        if (snap.done) finishRun(snap.result || {});
      })
      .catch(() => {});
  });
}

// ---- events ---------------------------------------------------------------
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const company = companyInput.value.trim();
  if (!company) return;
  startRun(company, dryRunInput.checked);
});

closeBtn.addEventListener("click", async () => {
  if (!currentRunId) return;
  closeBtn.disabled = true;
  try {
    await fetch(`/api/runs/${currentRunId}/close`, { method: "POST" });
    closeBtn.textContent = "Browser closed";
  } catch (err) {
    closeBtn.textContent = "Close failed";
  }
});

loadCompanies();
