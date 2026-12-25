import {
  computeHotspots,
  detectOnboardingSignals,
  parseGitHubRepo,
  summarizeCommits,
} from "./analyzer.js";

const GITHUB_API = "https://api.github.com";
const CACHE_TTL_SECONDS = 300;
const HOTSPOT_COMMIT_SAMPLE = 12;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function logEvent(level, event, data = {}) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      service: "repopulse",
      event,
      ...data,
    })
  );
}

function buildGitHubHeaders(env) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RepoPulse-Cloudflare-Worker/0.4.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (env?.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchGitHubJson(url, headers, timeoutMs = 8000) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return {
    ok: res.ok,
    status: res.status,
    rateLimitRemaining: res.headers.get("x-ratelimit-remaining"),
    rateLimitReset: res.headers.get("x-ratelimit-reset"),
    data: res.ok ? await res.json() : null,
  };
}

function mapGitHubError(status, resetHeader, repoFullName) {
  if (status === 404) {
    return jsonResponse(
      {
        error: `Repository "${repoFullName}" was not found or is private.`,
        code: "NOT_FOUND",
      },
      404
    );
  }
  if (status === 403 || status === 429) {
    const resetEpoch = Number(resetHeader);
    const retryAfter =
      Number.isFinite(resetEpoch) && resetEpoch > 0
        ? Math.max(10, Math.round(resetEpoch - Date.now() / 1000))
        : 60;
    return jsonResponse(
      {
        error:
          "GitHub API rate limit reached. Results are cached for 5 minutes — please retry shortly.",
        code: "RATE_LIMITED",
        retry_after_seconds: retryAfter,
      },
      429,
      { "Retry-After": String(retryAfter) }
    );
  }
  return jsonResponse(
    {
      error: `Upstream GitHub API returned HTTP ${status}.`,
      code: "UPSTREAM_ERROR",
    },
    502
  );
}

async function handleAnalyze(request, env, ctx) {
  const url = new URL(request.url);
  const rawRepo = url.searchParams.get("repo") || "";
  const parsed = parseGitHubRepo(rawRepo);

  if (!parsed) {
    return jsonResponse(
      {
        error:
          'Invalid repository. Use "owner/repo" or a full https://github.com/owner/repo URL.',
        code: "INVALID_REPO",
      },
      400
    );
  }

  // Normalized edge cache key (v2 invalidates any pre-fix cached responses)
  const cacheKeyUrl = new URL(url.origin);
  cacheKeyUrl.pathname = "/api/analyze";
  cacheKeyUrl.searchParams.set("v", "2");
  cacheKeyUrl.searchParams.set("repo", parsed.fullName.toLowerCase());
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });

  const bypassCache = url.searchParams.get("refresh") === "1";
  const cache = caches.default;
  if (!bypassCache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      logEvent("info", "analyze_cache_hit", { repo: parsed.fullName });
      const headers = new Headers(cached.headers);
      headers.set("X-RepoPulse-Cache", "HIT");
      return new Response(cached.body, {
        status: cached.status,
        headers,
      });
    }
  }

  const startedAt = Date.now();
  const ghHeaders = buildGitHubHeaders(env);
  const base = `${GITHUB_API}/repos/${encodeURIComponent(
    parsed.owner
  )}/${encodeURIComponent(parsed.repo)}`;

  try {
    // 1. Fetch repository metadata, root contents, workflows, and recent commits in parallel
    const [repoRes, contentsRes, workflowsRes, commitsRes] = await Promise.all([
      fetchGitHubJson(base, ghHeaders),
      fetchGitHubJson(`${base}/contents`, ghHeaders),
      fetchGitHubJson(`${base}/contents/.github/workflows`, ghHeaders),
      fetchGitHubJson(`${base}/commits?per_page=30`, ghHeaders),
    ]);

    if (!repoRes.ok) {
      logEvent("warn", "analyze_repo_error", {
        repo: parsed.fullName,
        status: repoRes.status,
      });
      return mapGitHubError(
        repoRes.status,
        repoRes.rateLimitReset,
        parsed.fullName
      );
    }

    if (!contentsRes.ok && contentsRes.status !== 404) {
      logEvent("warn", "analyze_contents_error", {
        repo: parsed.fullName,
        status: contentsRes.status,
      });
      return mapGitHubError(
        contentsRes.status,
        contentsRes.rateLimitReset,
        parsed.fullName
      );
    }

    if (!workflowsRes.ok && workflowsRes.status !== 404) {
      logEvent("warn", "analyze_workflows_error", {
        repo: parsed.fullName,
        status: workflowsRes.status,
      });
      return mapGitHubError(
        workflowsRes.status,
        workflowsRes.rateLimitReset,
        parsed.fullName
      );
    }

    if (!commitsRes.ok && commitsRes.status !== 409 && commitsRes.status !== 404) {
      logEvent("warn", "analyze_commits_error", {
        repo: parsed.fullName,
        status: commitsRes.status,
      });
      return mapGitHubError(
        commitsRes.status,
        commitsRes.rateLimitReset,
        parsed.fullName
      );
    }

    const repoMeta = repoRes.data;
    const rootEntries = contentsRes.ok && Array.isArray(contentsRes.data)
      ? contentsRes.data
      : [];
    const workflowEntries =
      workflowsRes.ok && Array.isArray(workflowsRes.data)
        ? workflowsRes.data
        : [];
    const rawCommits =
      commitsRes.ok && Array.isArray(commitsRes.data) ? commitsRes.data : [];

    // 2. Sample commit details for file-level hotspot and churn analysis
    const commitShas = rawCommits
      .slice(0, HOTSPOT_COMMIT_SAMPLE)
      .map((c) => c?.sha)
      .filter((sha) => typeof sha === "string" && sha.length >= 7);

    const detailResults = await Promise.allSettled(
      commitShas.map((sha) => fetchGitHubJson(`${base}/commits/${sha}`, ghHeaders))
    );

    const detailedCommits = detailResults
      .filter(
        (r) => r.status === "fulfilled" && r.value.ok && r.value.data
      )
      .map((r) => r.value.data);

    const onboarding = detectOnboardingSignals(rootEntries, workflowEntries);
    const commits = summarizeCommits(rawCommits);
    const hotspots = computeHotspots(detailedCommits);

    const payload = {
      repository: {
        full_name: repoMeta.full_name || parsed.fullName,
        owner: repoMeta.owner?.login || parsed.owner,
        name: repoMeta.name || parsed.repo,
        description: repoMeta.description || null,
        html_url: repoMeta.html_url || `https://github.com/${parsed.fullName}`,
        default_branch: repoMeta.default_branch || "main",
        language: repoMeta.language || null,
        stars: repoMeta.stargazers_count ?? 0,
        forks: repoMeta.forks_count ?? 0,
        open_issues: repoMeta.open_issues_count ?? 0,
        license_name: repoMeta.license?.spdx_id || null,
        pushed_at: repoMeta.pushed_at || null,
        topics: Array.isArray(repoMeta.topics) ? repoMeta.topics.slice(0, 6) : [],
      },
      onboarding,
      commits,
      hotspots: {
        sampled_commits_with_diff: detailedCommits.length,
        file_changes: Object.fromEntries(
          Object.entries(hotspots.file_changes).slice(0, 10)
        ),
        code_churn: Object.fromEntries(
          Object.entries(hotspots.code_churn).slice(0, 10)
        ),
        change_hotspots: hotspots.change_hotspots.slice(0, 12),
      },
      methodology: {
        score_formula: "round((present_signals / 6) * 100)",
        rating_bands: [
          "100: Excellent",
          "67–99: Good",
          "34–66: Fair",
          "0–33: Needs Attention",
        ],
        commit_window: `Latest ${rawCommits.length} commits (file churn sampled from ${detailedCommits.length} commits)`,
        limitations: [
          "High file churn or frequent edits do not automatically imply poor code quality.",
          "GitHub API rate limits apply when unauthenticated; results are edge-cached for 5 minutes.",
          "Onboarding checks evaluate repository root conventions and .github/workflows YAML files.",
        ],
      },
      meta: {
        analyzed_at: new Date().toISOString(),
        duration_ms: Date.now() - startedAt,
        rate_limit_remaining: repoRes.rateLimitRemaining,
      },
    };

    const response = jsonResponse(payload, 200, {
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}, s-maxage=${CACHE_TTL_SECONDS}`,
      "X-RepoPulse-Cache": "MISS",
    });

    ctx.waitUntil(cache.put(cacheKey, response.clone()));

    logEvent("info", "analyze_success", {
      repo: payload.repository.full_name,
      score: onboarding.onboarding_health_score,
      duration_ms: payload.meta.duration_ms,
      hotspots: payload.hotspots.change_hotspots.length,
    });

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logEvent("error", "analyze_exception", {
      repo: parsed.fullName,
      error: message,
    });
    return jsonResponse(
      {
        error: "Request timed out or failed while contacting GitHub. Please retry.",
        code: "FETCH_FAILED",
      },
      504
    );
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          ...SECURITY_HEADERS,
        },
      });
    }

    if (url.pathname === "/api/health") {
      return jsonResponse({
        status: "ok",
        service: "repopulse",
        version: "0.4.0",
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/analyze") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "Method not allowed." }, 405);
      }
      return handleAnalyze(request, env, ctx);
    }

    // Serve static flagship UI from ./public
    if (env?.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      const headers = new Headers(assetRes.headers);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        headers.set(k, v);
      }
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};
