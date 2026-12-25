/* ──────────────────────────────────────────────────────────
   RepoPulse — Interactive 3D Circular Globe + Live UI Engine
   ────────────────────────────────────────────────────────── */

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

// ── 1. Responsive 3D Circular Globe (Scroll + Drag + Data) ──
class PulseGlobe {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = 0;
    this.height = 0;

    // Rotation state
    this.rotY = 0.4;
    this.rotX = 0.24;
    this.targetRotY = 0.4;
    this.targetRotX = 0.24;
    this.autoSpeed = prefersReducedMotion ? 0 : 0.0022;

    // Scroll choreography state
    this.scrollProgress = 0;
    this.smoothScroll = 0;

    // Pointer interaction
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.velocityY = 0;

    // Data-reactive accent color (updated when a repo is analyzed)
    this.accentRgb = [255, 90, 31]; // Signal Vermilion default
    this.activeRatio = 0.2;

    // Fibonacci lattice points
    this.points = this.buildFibonacciSphere(280);
    // Meridian arcs / orbital hotspots
    this.nodes = this.buildHotspotNodes(14);
    this.arcs = this.buildArcs(this.nodes);

    this.resize();
    this.bindEvents();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildFibonacciSphere(count) {
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        seed: (i * 1.37) % (Math.PI * 2),
      });
    }
    return pts;
  }

  buildHotspotNodes(count) {
    const nodes = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 0.85 - (i / (count - 1)) * 1.7;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i * 3.1;
      nodes.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        phase: i * 0.85,
      });
    }
    return nodes;
  }

  buildArcs(nodes) {
    const arcs = [];
    for (let i = 0; i < nodes.length - 1; i += 2) {
      arcs.push([nodes[i], nodes[(i + 3) % nodes.length]]);
    }
    return arcs;
  }

  setHealthTheme(score) {
    if (score === 100) {
      this.accentRgb = [48, 209, 88]; // Excellent
    } else if (score >= 67) {
      this.accentRgb = [168, 217, 108]; // Good
    } else if (score >= 34) {
      this.accentRgb = [255, 159, 10]; // Fair
    } else {
      this.accentRgb = [255, 69, 58]; // Needs Attention
    }
    this.activeRatio = Math.max(0.18, Math.min(1, score / 100));
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  updateScroll() {
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
    this.scrollProgress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
  }

  bindEvents() {
    window.addEventListener("resize", () => this.resize(), { passive: true });
    window.addEventListener("scroll", () => this.updateScroll(), {
      passive: true,
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.targetRotY += dx * 0.0055;
      this.targetRotX = Math.max(
        -1.05,
        Math.min(1.05, this.targetRotX + dy * 0.004)
      );
      this.velocityY = dx * 0.0005;
    });

    window.addEventListener("pointerup", () => {
      this.dragging = false;
    });
  }

  project(p, cx, cy, R, cosY, sinY, cosX, sinX) {
    // Rotate Y
    const x1 = p.x * cosY - p.z * sinY;
    const z1 = p.z * cosY + p.x * sinY;
    // Rotate X
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = z1 * cosX + p.y * sinX;

    const perspective = 3.2 / (3.2 - z2 * 0.65);
    return {
      sx: cx + x1 * R * perspective,
      sy: cy + y2 * R * perspective,
      z: z2,
      scale: perspective,
    };
  }

  draw(time) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Smooth scroll interpolation
    this.smoothScroll += (this.scrollProgress - this.smoothScroll) * 0.07;

    if (!this.dragging) {
      this.targetRotY += this.autoSpeed + this.velocityY;
      this.velocityY *= 0.94;
    }

    // Add scroll-linked orbital rotation & tilt
    const scrollRotY = this.smoothScroll * Math.PI * 2.2;
    const scrollRotX = Math.sin(this.smoothScroll * Math.PI) * 0.35;

    this.rotY += (this.targetRotY + scrollRotY - this.rotY) * 0.08;
    this.rotX += (this.targetRotX + scrollRotX - this.rotX) * 0.08;

    const baseR = Math.min(this.width, this.height) * 0.36;
    // Subtle circular choreography on scroll: hero center → analyzer right drift → calm settle
    const wave = Math.sin(this.smoothScroll * Math.PI);
    const R = baseR * (1 + wave * 0.14);
    const cx =
      this.width * 0.5 +
      (this.width > 900 ? wave * (this.width * 0.17) : 0);
    const cy = this.height * 0.5 - wave * (this.height * 0.03);

    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);
    const [ar, ag, ab] = this.accentRgb;

    // 1. Subtle atmospheric rim glow
    const rimGrad = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.18);
    rimGrad.addColorStop(0, "rgba(244, 242, 237, 0.02)");
    rimGrad.addColorStop(0.76, `rgba(${ar}, ${ag}, ${ab}, 0.055)`);
    rimGrad.addColorStop(1, "rgba(9, 9, 11, 0)");
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // 2. Outer circular precision ring (Apple Watch / Pro hardware feel)
    ctx.save();
    ctx.strokeStyle = "rgba(244, 242, 237, 0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.03, 0, Math.PI * 2);
    ctx.stroke();

    // Equatorial rotating orbital ring
    ctx.translate(cx, cy);
    ctx.rotate(this.rotX * 0.35 - 0.18);
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.2)`;
    ctx.setLineDash([4, 10]);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.24, R * 0.27, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Meridian latitude lines
    ctx.strokeStyle = "rgba(244, 242, 237, 0.045)";
    ctx.lineWidth = 0.8;
    for (let m = 0; m < 6; m++) {
      const angle = (m / 6) * Math.PI;
      ctx.beginPath();
      for (let s = 0; s <= 40; s++) {
        const phi = (s / 40) * Math.PI * 2;
        const p = {
          x: Math.sin(phi) * Math.cos(angle),
          y: Math.cos(phi),
          z: Math.sin(phi) * Math.sin(angle),
        };
        const pr = this.project(p, cx, cy, R, cosY, sinY, cosX, sinX);
        if (s === 0) ctx.moveTo(pr.sx, pr.sy);
        else ctx.lineTo(pr.sx, pr.sy);
      }
      ctx.stroke();
    }

    // 4. Curved telemetry arcs between hotspot nodes
    ctx.lineWidth = 1;
    for (const [a, b] of this.arcs) {
      const pa = this.project(a, cx, cy, R, cosY, sinY, cosX, sinX);
      const pb = this.project(b, cx, cy, R, cosY, sinY, cosX, sinX);
      if (pa.z < -0.35 && pb.z < -0.35) continue;

      const mx = (a.x + b.x) * 0.62;
      const my = (a.y + b.y) * 0.62;
      const mz = (a.z + b.z) * 0.62;
      const pm = this.project({ x: mx, y: my, z: mz }, cx, cy, R, cosY, sinY, cosX, sinX);
      const alpha = Math.max(0.05, Math.min(0.45, ((pa.z + pb.z) / 2 + 1) * 0.24));

      ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.quadraticCurveTo(pm.sx, pm.sy, pb.sx, pb.sy);
      ctx.stroke();
    }

    // 5. Fibonacci sphere points
    for (const pt of this.points) {
      const pr = this.project(pt, cx, cy, R, cosY, sinY, cosX, sinX);
      const depth = (pr.z + 1) * 0.5; // 0 back -> 1 front
      const size = 0.8 + depth * 1.45;
      const alpha = 0.08 + depth * 0.48;
      ctx.fillStyle = `rgba(244, 242, 237, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.sx, pr.sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Pulsing signal nodes
    const activeCount = Math.max(2, Math.round(this.nodes.length * this.activeRatio));
    this.nodes.forEach((node, idx) => {
      const pr = this.project(node, cx, cy, R, cosY, sinY, cosX, sinX);
      if (pr.z < -0.2) return;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.003 + node.phase);
      const isActive = idx < activeCount;

      if (isActive) {
        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${(0.18 + pulse * 0.22).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 6 + pulse * 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.95)`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(244, 242, 237, 0.35)";
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  loop(time) {
    this.draw(time);
    requestAnimationFrame(this.loop);
  }
}

// ── 2. Boot Globe & Scroll Reveals ─────────────────────────
const globeCanvas = document.getElementById("pulse-globe");
const globe = globeCanvas ? new PulseGlobe(globeCanvas) : null;

const header = document.getElementById("site-header");
window.addEventListener(
  "scroll",
  () => {
    header?.classList.toggle("is-scrolled", window.scrollY > 36);
  },
  { passive: true }
);

const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        revealObserver.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);

document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

// ── 3. RepoPulse Analyzer Client ───────────────────────────
const form = document.getElementById("hero-form");
const input = document.getElementById("repo-input");
const analyzeBtn = document.getElementById("analyze-btn");
const errorBanner = document.getElementById("error-banner");
const errorMessage = document.getElementById("error-message");
const loadingShell = document.getElementById("loading-shell");
const emptyState = document.getElementById("empty-state");
const resultsShell = document.getElementById("results-shell");
const analyzerSection = document.getElementById("analyzer");

let lastReport = null;

function formatCompact(num) {
  if (!Number.isFinite(num)) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

function getRatingColor(score) {
  if (score === 100) return "#30D158";
  if (score >= 67) return "#A8D96C";
  if (score >= 34) return "#FF9F0A";
  return "#FF453A";
}

function setLoading(isLoading) {
  analyzeBtn.disabled = isLoading;
  analyzeBtn.classList.toggle("is-loading", isLoading);
  analyzeBtn.querySelector(".btn-label").textContent = isLoading
    ? "Analyzing..."
    : "Analyze";

  if (isLoading) {
    errorBanner.classList.add("is-hidden");
    emptyState.classList.add("is-hidden");
    resultsShell.classList.add("is-hidden");
    loadingShell.classList.remove("is-hidden");
  } else {
    loadingShell.classList.add("is-hidden");
  }
}

function showError(msg) {
  errorMessage.textContent = msg;
  errorBanner.classList.remove("is-hidden");
  resultsShell.classList.add("is-hidden");
  emptyState.classList.remove("is-hidden");
}

function escapeText(str) {
  return String(str ?? "").replace(/[&<>"']/g, (ch) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[ch];
  });
}

function renderReport(data, cacheStatus) {
  lastReport = data;
  const repo = data.repository;
  const onb = data.onboarding;
  const commits = data.commits;
  const hotspots = data.hotspots;

  // Update 3D globe theme
  globe?.setHealthTheme(onb.onboarding_health_score);

  // Meta bar
  const link = document.getElementById("res-repo-link");
  link.textContent = repo.full_name;
  link.href = repo.html_url;
  document.getElementById("res-branch").textContent = repo.default_branch;
  document.getElementById("res-lang").textContent = repo.language || "Mixed";
  document.getElementById("res-cache").textContent =
    cacheStatus === "HIT" ? "EDGE HIT" : "LIVE";
  document.getElementById("res-desc").textContent =
    repo.description || "No repository description provided.";
  document.getElementById("res-stars").textContent = formatCompact(repo.stars);
  document.getElementById("res-forks").textContent = formatCompact(repo.forks);
  document.getElementById("res-issues").textContent = formatCompact(
    repo.open_issues
  );
  document.getElementById("res-latency").textContent = `${data.meta.duration_ms}ms`;

  // Animated circular score gauge
  const score = onb.onboarding_health_score;
  const circumference = 2 * Math.PI * 74; // ~465
  const offset = circumference - (score / 100) * circumference;
  const color = getRatingColor(score);
  const gaugeFill = document.getElementById("gauge-fill");
  gaugeFill.style.strokeDasharray = `${circumference}`;
  gaugeFill.style.stroke = color;
  requestAnimationFrame(() => {
    gaugeFill.style.strokeDashoffset = `${offset}`;
  });

  document.getElementById("res-score").textContent = score;
  const ratingEl = document.getElementById("res-rating");
  ratingEl.textContent = onb.onboarding_health_rating;
  ratingEl.style.color = color;
  ratingEl.style.borderColor = `${color}55`;

  const missing = onb.missing_onboarding_signals;
  document.getElementById("res-missing-summary").textContent =
    missing.length === 0
      ? "All six onboarding signals detected."
      : `Missing: ${missing.join(", ")}`;

  // 6 Signal cards
  const signalsEl = document.getElementById("res-signals");
  signalsEl.innerHTML = onb.signal_details
    .map(
      (s) => `
      <div class="signal-item ${s.present ? "pass" : "miss"}">
        <div class="signal-top">
          <span class="signal-name">${escapeText(s.label)}</span>
          <span class="signal-badge ${s.present ? "pass" : "miss"}">
            ${s.present ? "Present" : "Missing"}
          </span>
        </div>
        <p class="signal-ev">${escapeText(s.evidence)}</p>
      </div>
    `
    )
    .join("");

  // Commit activity bar chart
  document.getElementById(
    "res-commit-window"
  ).textContent = `LATEST ${commits.sampled_commit_count}`;
  const activityEntries = Object.entries(commits.commit_activity || {}).slice(-14);
  const maxAct = Math.max(1, ...activityEntries.map(([, c]) => c));
  const chartEl = document.getElementById("res-activity-chart");
  chartEl.innerHTML =
    activityEntries.length === 0
      ? `<p class="section-copy">No commit activity returned.</p>`
      : activityEntries
          .map(([date, count]) => {
            const pct = Math.max(8, Math.round((count / maxAct) * 100));
            return `
              <div class="bar-col" title="${escapeText(date)}: ${count} commit(s)">
                <div class="bar-fill" style="height:${pct}%"></div>
                <span class="bar-label">${escapeText(date.slice(5))}</span>
              </div>
            `;
          })
          .join("");

  // Contributors
  const contribEntries = Object.entries(commits.contributor_activity || {});
  document.getElementById(
    "res-contrib-count"
  ).textContent = `${contribEntries.length} AUTHOR${
    contribEntries.length === 1 ? "" : "S"
  }`;
  const maxContrib = Math.max(1, ...contribEntries.map(([, c]) => c));
  document.getElementById("res-contributors").innerHTML = contribEntries
    .slice(0, 7)
    .map(([author, count]) => {
      const pct = Math.max(6, Math.round((count / maxContrib) * 100));
      return `
        <div class="contrib-row">
          <span class="contrib-name">${escapeText(author)}</span>
          <div class="contrib-track">
            <div class="contrib-bar" style="width:${pct}%"></div>
          </div>
          <span class="contrib-count">${count}</span>
        </div>
      `;
    })
    .join("");

  // Hotspots table
  document.getElementById(
    "res-hotspot-sample"
  ).textContent = `${hotspots.sampled_commits_with_diff} DIFFS SAMPLED`;
  const hotspotsBody = document.getElementById("res-hotspots");
  const rows = hotspots.change_hotspots || [];
  hotspotsBody.innerHTML =
    rows.length === 0
      ? `<tr><td colspan="4" style="color:var(--ink-muted)">No diff hotspot data available for this sample.</td></tr>`
      : rows
          .map((h) => {
            const total = Math.max(1, h.additions + h.deletions);
            const addPct = Math.round((h.additions / total) * 100);
            const delPct = 100 - addPct;
            return `
              <tr>
                <td class="file-path-cell" title="${escapeText(h.file)}">${escapeText(
              h.file
            )}</td>
                <td class="num">${h.changes}</td>
                <td class="num">${formatCompact(h.churn)}</td>
                <td>
                  <div class="churn-bar">
                    <div class="churn-split">
                      <span class="churn-add" style="width:${addPct}%"></span>
                      <span class="churn-del" style="width:${delPct}%"></span>
                    </div>
                    <span class="churn-text">+${h.additions} / -${h.deletions}</span>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");

  // Recent commits
  document.getElementById("res-commits").innerHTML = (
    commits.recent_commits || []
  )
    .map(
      (c) => `
      <li class="commit-item">
        <span class="commit-msg">${escapeText(c.message)}</span>
        <span class="commit-meta">
          <span>${escapeText(c.hash)}</span>
          <span>${escapeText(c.author)}</span>
          <span>${escapeText(c.date)}</span>
        </span>
      </li>
    `
    )
    .join("");

  // Raw JSON
  document.getElementById("res-json").textContent = JSON.stringify(
    data,
    null,
    2
  );

  // Limitations
  document.getElementById("res-limitations").innerHTML = (
    data.methodology?.limitations || []
  )
    .map((line) => `<li>${escapeText(line)}</li>`)
    .join("");

  emptyState.classList.add("is-hidden");
  errorBanner.classList.add("is-hidden");
  resultsShell.classList.remove("is-hidden");
}

async function analyzeRepo(raw) {
  const value = (raw || "").trim();
  if (!value) return;
  input.value = value;

  setLoading(true);
  analyzerSection.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const res = await fetch(
      `/api/analyze?repo=${encodeURIComponent(value)}`
    );
    const cacheStatus = res.headers.get("X-RepoPulse-Cache") || "MISS";
    const data = await res.json();

    if (!res.ok) {
      showError(data.error || `Request failed with HTTP ${res.status}.`);
      return;
    }

    renderReport(data, cacheStatus);
  } catch {
    showError("Network error while contacting RepoPulse API. Please retry.");
  } finally {
    setLoading(false);
  }
}

form?.addEventListener("submit", (e) => {
  e.preventDefault();
  analyzeRepo(input.value);
});

document.querySelectorAll("[data-repo]").forEach((btn) => {
  btn.addEventListener("click", () => analyzeRepo(btn.dataset.repo));
});

document.querySelectorAll("[data-demo]").forEach((btn) => {
  btn.addEventListener("click", () => analyzeRepo(btn.dataset.demo));
});

document.getElementById("copy-json-btn")?.addEventListener("click", async (e) => {
  if (!lastReport) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2));
    const btn = e.currentTarget;
    btn.textContent = "Copied";
    setTimeout(() => (btn.textContent = "Copy"), 1500);
  } catch {
    // ignore clipboard errors
  }
});

document.getElementById("download-json-btn")?.addEventListener("click", () => {
  if (!lastReport) return;
  const slug = lastReport.repository.full_name.replace("/", "-");
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `repopulse-${slug}.json`;
  a.click();
  URL.revokeObjectURL(url);
});
