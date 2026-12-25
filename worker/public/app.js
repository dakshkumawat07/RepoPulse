/* ──────────────────────────────────────────────────────────
   RepoPulse — Pure 3D Circular Globe + True Spherical
   Revolution Scroll Physics (delta-time damped 60–144fps)
   ────────────────────────────────────────────────────────── */

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

const isMobileViewport = () => window.innerWidth <= 960;

// ── 1. Pure Sculptural 3D Circular Globe (No Text Rings) ───
class PulseGlobe {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = 0;
    this.height = 0;

    this.rotY = 0.35;
    this.rotX = 0.2;
    this.targetRotY = 0.35;
    this.targetRotX = 0.2;
    this.autoSpeed = prefersReducedMotion ? 0 : 0.00014; // rad/ms

    this.scrollProgress = 0;
    this.smoothScroll = 0;

    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.velocityY = 0;

    this.accentRgb = [255, 90, 31];
    this.activeRatio = 0.25;

    this.points = this.buildFibonacciSphere(320);
    this.nodes = this.buildHotspotNodes(16);
    this.arcs = this.buildArcs(this.nodes);

    this.resize();
    this.bindEvents();
  }

  buildFibonacciSphere(count) {
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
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
      nodes.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, phase: i * 0.85 });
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
    if (score === 100) this.accentRgb = [48, 209, 88];
    else if (score >= 67) this.accentRgb = [168, 217, 108];
    else if (score >= 34) this.accentRgb = [255, 159, 10];
    else this.accentRgb = [255, 69, 58];
    this.activeRatio = Math.max(0.2, Math.min(1, score / 100));
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  bindEvents() {
    window.addEventListener("resize", () => this.resize(), { passive: true });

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
      this.targetRotX = Math.max(-1.05, Math.min(1.05, this.targetRotX + dy * 0.004));
      this.velocityY = dx * 0.0005;
    });

    window.addEventListener("pointerup", () => {
      this.dragging = false;
    });
  }

  project(p, cx, cy, R, cosY, sinY, cosX, sinX) {
    const x1 = p.x * cosY - p.z * sinY;
    const z1 = p.z * cosY + p.x * sinY;
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = z1 * cosX + p.y * sinX;
    const perspective = 3.1 / (3.1 - z2 * 0.72);
    return {
      sx: cx + x1 * R * perspective,
      sy: cy + y2 * R * perspective,
      z: z2,
      scale: perspective,
    };
  }

  render(time, dt, scrollProgress) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Frame-rate independent exponential smoothing
    const smoothK = 1 - Math.exp(-dt * 0.0085);
    this.smoothScroll += (scrollProgress - this.smoothScroll) * smoothK;

    if (!this.dragging) {
      this.targetRotY += this.autoSpeed * dt + this.velocityY;
      this.velocityY *= Math.pow(0.92, dt / 16.67);
    }

    // Globe revolves smoothly in lockstep with the page scroll
    const scrollRotY = this.smoothScroll * Math.PI * 2.6;
    const scrollRotX = Math.sin(this.smoothScroll * Math.PI * 1.4) * 0.34;

    const rotK = 1 - Math.exp(-dt * 0.009);
    this.rotY += (this.targetRotY + scrollRotY - this.rotY) * rotK;
    this.rotX += (this.targetRotX + scrollRotX - this.rotX) * rotK;

    const minDim = Math.min(this.width, this.height);
    const R = (isMobileViewport() ? minDim * 0.39 : minDim * 0.4) * (1 + Math.sin(this.smoothScroll * Math.PI) * 0.08);
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;

    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);
    const [ar, ag, ab] = this.accentRgb;

    // Atmospheric rim glow
    const rimGrad = ctx.createRadialGradient(cx, cy, R * 0.52, cx, cy, R * 1.24);
    rimGrad.addColorStop(0, "rgba(244, 242, 237, 0.015)");
    rimGrad.addColorStop(0.76, `rgba(${ar}, ${ag}, ${ab}, 0.06)`);
    rimGrad.addColorStop(1, "rgba(9, 9, 11, 0)");
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.24, 0, Math.PI * 2);
    ctx.fill();

    // Precision outer circular bezel
    ctx.strokeStyle = "rgba(244, 242, 237, 0.085)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.03, 0, Math.PI * 2);
    ctx.stroke();

    // Clean meridian grid lines
    ctx.strokeStyle = "rgba(244, 242, 237, 0.045)";
    ctx.lineWidth = 0.8;
    for (let m = 0; m < 8; m++) {
      const angle = (m / 8) * Math.PI;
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

    // Telemetry arcs
    ctx.lineWidth = 1;
    for (const [a, b] of this.arcs) {
      const pa = this.project(a, cx, cy, R, cosY, sinY, cosX, sinX);
      const pb = this.project(b, cx, cy, R, cosY, sinY, cosX, sinX);
      if (pa.z < -0.35 && pb.z < -0.35) continue;
      const pm = this.project(
        { x: (a.x + b.x) * 0.64, y: (a.y + b.y) * 0.64, z: (a.z + b.z) * 0.64 },
        cx, cy, R, cosY, sinY, cosX, sinX
      );
      const alpha = Math.max(0.05, Math.min(0.42, ((pa.z + pb.z) / 2 + 1) * 0.22));
      ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.quadraticCurveTo(pm.sx, pm.sy, pb.sx, pb.sy);
      ctx.stroke();
    }

    // Fibonacci sphere points
    for (const pt of this.points) {
      const pr = this.project(pt, cx, cy, R, cosY, sinY, cosX, sinX);
      const depth = (pr.z + 1) * 0.5;
      const size = 0.8 + depth * 1.45;
      const alpha = 0.08 + depth * 0.48;
      ctx.fillStyle = `rgba(244, 242, 237, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.sx, pr.sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing signal nodes
    const activeCount = Math.max(3, Math.round(this.nodes.length * this.activeRatio));
    this.nodes.forEach((node, idx) => {
      const pr = this.project(node, cx, cy, R, cosY, sinY, cosX, sinX);
      if (pr.z < -0.2) return;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.003 + node.phase);
      if (idx < activeCount) {
        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${(0.18 + pulse * 0.22).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 6 + pulse * 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.95)`;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(244, 242, 237, 0.34)";
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}

// ── 2. Unified Smooth Spherical Revolution Engine ───────────
// Single delta-time rAF loop driving BOTH globe & page bend
// so the entire website feels mounted on the sphere surface.
class SphericalStageEngine {
  constructor(globe) {
    this.globe = globe;
    this.panels = [...document.querySelectorAll(".orbital-panel")];
    this.arcCards = [...document.querySelectorAll("[data-arc-card]")];
    this.sections = [...document.querySelectorAll("[data-orbital-section]")];
    this.railDots = [...document.querySelectorAll(".rail-dot")];
    this.progressBar = document.getElementById("scroll-progress");
    this.header = document.getElementById("site-header");

    this.smoothScrollY = window.scrollY;
    this.lastTime = performance.now();
    this.vh = window.innerHeight;
    this.maxScroll = 1;
    this.sectionCenters = [];
    this.sectionHeights = [];
    this.cardCenters = [];

    this.measure();
    window.addEventListener("resize", () => this.measure(), { passive: true });

    // Re-measure cleanly whenever dynamic analyzer content resizes the page
    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(document.body);

    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  measure() {
    this.vh = window.innerHeight;
    this.maxScroll = Math.max(1, document.documentElement.scrollHeight - this.vh);

    this.sectionCenters = this.sections.map((sec) => {
      const top = sec.offsetTop;
      return top + sec.offsetHeight * 0.5;
    });
    this.sectionHeights = this.sections.map((sec) => sec.offsetHeight);

    this.cardCenters = this.arcCards.map((card) => {
      const rect = card.getBoundingClientRect();
      return rect.top + window.scrollY + rect.height * 0.5;
    });
  }

  clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  tick(now) {
    const dt = Math.min(50, Math.max(1, now - this.lastTime));
    this.lastTime = now;

    // Smoothly damp scroll position for silkier motion on mouse wheels & trackpads
    const targetY = window.scrollY;
    const damp = 1 - Math.exp(-dt * 0.0115);
    this.smoothScrollY += (targetY - this.smoothScrollY) * damp;
    if (Math.abs(targetY - this.smoothScrollY) < 0.08) {
      this.smoothScrollY = targetY;
    }

    const progress = this.clamp(this.smoothScrollY / this.maxScroll, 0, 1);

    // 1. Render 3D globe in exact lockstep with damped scroll
    this.globe?.render(now, dt, progress);

    // 2. Top progress hairline + header border state
    if (this.progressBar) {
      this.progressBar.style.width = `${(progress * 100).toFixed(2)}%`;
    }
    this.header?.classList.toggle("is-scrolled", targetY > 36);

    const viewCenter = this.smoothScrollY + this.vh * 0.5;

    // 3. Highlight active section in orbital rail
    let activeIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.sectionCenters.length; i++) {
      const d = Math.abs(this.sectionCenters[i] - viewCenter);
      if (d < bestDist) {
        bestDist = d;
        activeIdx = i;
      }
    }
    const activeId = this.sections[activeIdx]?.dataset.orbitalSection || "top";
    for (const dot of this.railDots) {
      dot.classList.toggle("is-active", dot.dataset.section === activeId);
    }

    if (!prefersReducedMotion) {
      const mobile = isMobileViewport();
      // Sphere curvature parameters — feels unmistakably wrapped around the globe
      const maxAngleRad = mobile ? 0.3 : 0.56; // ~17° mobile / ~32° desktop
      const sphereDepth = mobile ? 140 : 340;
      const arcShiftY = mobile ? 24 : 58;

      // 4. Cylindrical / spherical revolution for each page panel
      // Keep the active reading band strictly transform-free so text renders razor-sharp.
      for (let i = 0; i < this.panels.length; i++) {
        const panel = this.panels[i];
        const sec = this.sections[i];
        const isAnalyzer = sec?.dataset.orbitalSection === "analyzer";
        const center = this.sectionCenters[i];
        const height = this.sectionHeights[i];

        // Tall analyzer dashboard stays strictly flat while ANY part is comfortably in view
        if (isAnalyzer) {
          const top = center - height * 0.5;
          const bottom = center + height * 0.5;
          const viewTop = this.smoothScrollY;
          const viewBottom = viewTop + this.vh;
          const comfortablyVisible = top < viewBottom - this.vh * 0.12 && bottom > viewTop + this.vh * 0.12;
          if (comfortablyVisible) {
            panel.style.transform = "";
            panel.style.opacity = "1";
            continue;
          }
        }

        const span = Math.max(this.vh * 0.9, height * 0.62);
        const rawT = (center - viewCenter) / span;
        const t = this.clamp(rawT, -1.15, 1.15);

        // Generous flat dead-zone so focused text has ZERO GPU resampling blur
        const absT = Math.abs(t);
        const soft = absT < 0.34 ? 0 : (absT - 0.34) / 0.81;
        const eased = soft * soft * (3 - 2 * soft);

        if (eased < 0.004) {
          panel.style.transform = "";
          panel.style.opacity = "1";
          continue;
        }

        const sign = t < 0 ? -1 : 1;
        const theta = sign * eased * maxAngleRad;

        const rotateXDeg = (-theta * 180) / Math.PI;
        const translateZ = -(1 - Math.cos(theta)) * sphereDepth;
        const translateY = -Math.sin(theta) * arcShiftY;
        const scale = 1 - (1 - Math.cos(theta)) * (mobile ? 0.14 : 0.24);
        const opacity = this.clamp(1 - eased * 0.38, 0.52, 1);

        panel.style.transform =
          `translate3d(0, ${translateY.toFixed(1)}px, ${translateZ.toFixed(1)}px) ` +
          `rotateX(${rotateXDeg.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
        panel.style.opacity = opacity.toFixed(3);
      }

      // 5. Horizontal spherical fan only for outer non-data cards (never blur JSON/commits/tables)
      for (let i = 0; i < this.arcCards.length; i++) {
        const card = this.arcCards[i];
        if (mobile || card.closest("#analyzer")) {
          card.style.transform = "";
          continue;
        }
        const dir = Number(card.dataset.arcCard || 0);
        if (dir === 0) {
          card.style.transform = "";
          continue;
        }
        const dist = this.clamp(
          Math.abs(this.cardCenters[i] - viewCenter) / (this.vh * 0.92),
          0,
          1
        );
        const s = dist < 0.32 ? 0 : (dist - 0.32) / 0.68;
        const curve = s * s * (3 - 2 * s);
        if (curve < 0.004) {
          card.style.transform = "";
          continue;
        }
        const rotateY = -dir * curve * 12;
        const translateZ = -curve * 48;
        card.style.transform = `translate3d(0, 0, ${translateZ.toFixed(1)}px) rotateY(${rotateY.toFixed(2)}deg)`;
      }
    }

    requestAnimationFrame(this.tick);
  }
}

// ── 3. Boot Globe & Unified Scroll Engine ──────────────────
const globeCanvas = document.getElementById("pulse-globe");
const globe = globeCanvas ? new PulseGlobe(globeCanvas) : null;
const stageEngine = new SphericalStageEngine(globe);

// ── 4. RepoPulse Analyzer Client ───────────────────────────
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
  requestAnimationFrame(() => stageEngine.measure());
}

function showError(msg) {
  errorMessage.textContent = msg;
  errorBanner.classList.remove("is-hidden");
  resultsShell.classList.add("is-hidden");
  emptyState.classList.remove("is-hidden");
  requestAnimationFrame(() => stageEngine.measure());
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

  globe?.setHealthTheme(onb.onboarding_health_score);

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
  document.getElementById("res-issues").textContent = formatCompact(repo.open_issues);
  document.getElementById("res-latency").textContent = `${data.meta.duration_ms}ms`;

  const score = onb.onboarding_health_score;
  const circumference = 2 * Math.PI * 74;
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

  document.getElementById("res-signals").innerHTML = onb.signal_details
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

  document.getElementById("res-commit-window").textContent = `LATEST ${commits.sampled_commit_count}`;
  const activityEntries = Object.entries(commits.commit_activity || {}).slice(-14);
  const maxAct = Math.max(1, ...activityEntries.map(([, c]) => c));
  document.getElementById("res-activity-chart").innerHTML =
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

  const contribEntries = Object.entries(commits.contributor_activity || {});
  document.getElementById("res-contrib-count").textContent = `${contribEntries.length} AUTHOR${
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

  document.getElementById("res-hotspot-sample").textContent = `${hotspots.sampled_commits_with_diff} DIFFS SAMPLED`;
  const rows = hotspots.change_hotspots || [];
  document.getElementById("res-hotspots").innerHTML =
    rows.length === 0
      ? `<tr><td colspan="4" style="color:var(--ink-muted)">No diff hotspot data available for this sample.</td></tr>`
      : rows
          .map((h) => {
            const total = Math.max(1, h.additions + h.deletions);
            const addPct = Math.round((h.additions / total) * 100);
            const delPct = 100 - addPct;
            return `
              <tr>
                <td class="file-path-cell" title="${escapeText(h.file)}">${escapeText(h.file)}</td>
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

  document.getElementById("res-commits").innerHTML = (commits.recent_commits || [])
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

  document.getElementById("res-json").textContent = JSON.stringify(data, null, 2);

  document.getElementById("res-limitations").innerHTML = (data.methodology?.limitations || [])
    .map((line) => `<li>${escapeText(line)}</li>`)
    .join("");

  emptyState.classList.add("is-hidden");
  errorBanner.classList.add("is-hidden");
  resultsShell.classList.remove("is-hidden");
  requestAnimationFrame(() => stageEngine.measure());
}

async function analyzeRepo(raw) {
  const value = (raw || "").trim();
  if (!value) return;
  input.value = value;

  setLoading(true);
  analyzerSection.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const res = await fetch(`/api/analyze?repo=${encodeURIComponent(value)}`);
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
