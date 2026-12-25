/**
 * RepoPulse explainable GitHub repository analytics engine.
 * Mirrors the Python CLI logic from src/repopulse/health.py and hotspots.py.
 */

export const README_FILENAMES = new Set([
  "readme",
  "readme.md",
  "readme.rst",
  "readme.txt",
]);

export const LICENSE_FILENAMES = new Set([
  "license",
  "license.md",
  "license.txt",
  "copying",
  "copying.txt",
]);

export const TEST_DIRECTORY_NAMES = new Set([
  "test",
  "tests",
  "spec",
  "specs",
]);

export const BUILD_CONFIG_FILENAMES = new Set([
  "pyproject.toml",
  "setup.py",
  "setup.cfg",
  "package.json",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "cargo.toml",
  "go.mod",
  "makefile",
]);

/**
 * Parse a GitHub repository input such as "owner/repo" or
 * "https://github.com/owner/repo(.git)".
 * Returns { owner, repo, fullName } or null if invalid.
 */
export function parseGitHubRepo(rawInput) {
  if (typeof rawInput !== "string") return null;
  let value = rawInput.trim();
  if (!value) return null;

  // Strip full GitHub URL prefixes
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      if (host !== "github.com" && host !== "www.github.com") {
        return null;
      }
      value = url.pathname;
    } catch {
      return null;
    }
  } else if (/^(www\.)?github\.com\//i.test(value)) {
    value = value.replace(/^(www\.)?github\.com\//i, "");
  }

  value = value.replace(/^\/+/, "").replace(/\/+$/, "");
  value = value.replace(/\.git$/i, "");

  const parts = value.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const [owner, repo] = parts;
  const validSegment = /^[A-Za-z0-9._-]+$/;
  if (!validSegment.test(owner) || !validSegment.test(repo)) return null;
  if (owner === "." || owner === ".." || repo === "." || repo === "..") {
    return null;
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
  };
}

/**
 * Exact parity with Python health.py calculate_onboarding_health_score().
 */
export function calculateOnboardingHealthScore({
  readme_present,
  license_present,
  ci_workflow_present,
  gitignore_present,
  test_directory_present,
  build_config_present,
}) {
  const signals = [
    Boolean(readme_present),
    Boolean(license_present),
    Boolean(ci_workflow_present),
    Boolean(gitignore_present),
    Boolean(test_directory_present),
    Boolean(build_config_present),
  ];
  const passed = signals.filter(Boolean).length;
  return Math.round((passed / signals.length) * 100);
}

/**
 * Exact parity with Python health.py get_onboarding_health_rating().
 */
export function getOnboardingHealthRating(score) {
  if (score === 100) return "Excellent";
  if (score >= 67) return "Good";
  if (score >= 34) return "Fair";
  return "Needs Attention";
}

/**
 * Exact parity with Python health.py get_missing_onboarding_signals().
 */
export function getMissingOnboardingSignals({
  readme_present,
  license_present,
  ci_workflow_present,
  gitignore_present,
  test_directory_present,
  build_config_present,
}) {
  const entries = [
    ["README", readme_present],
    ["License", license_present],
    ["CI workflow", ci_workflow_present],
    [".gitignore", gitignore_present],
    ["Test directory", test_directory_present],
    ["Build configuration", build_config_present],
  ];
  return entries.filter(([, present]) => !present).map(([name]) => name);
}

/**
 * Detect onboarding signals from GitHub root contents and .github/workflows entries.
 */
export function detectOnboardingSignals(rootEntries, workflowEntries) {
  const rootFiles = [];
  const rootDirs = [];

  for (const item of Array.isArray(rootEntries) ? rootEntries : []) {
    if (!item || typeof item.name !== "string") continue;
    const lower = item.name.toLowerCase();
    if (item.type === "file" || item.type === "blob") {
      rootFiles.push(lower);
    } else if (item.type === "dir" || item.type === "tree") {
      rootDirs.push(lower);
    }
  }

  const readme_present = rootFiles.some((name) => README_FILENAMES.has(name));
  const license_present = rootFiles.some((name) => LICENSE_FILENAMES.has(name));
  const gitignore_present = rootFiles.includes(".gitignore");
  const test_directory_present = rootDirs.some((name) =>
    TEST_DIRECTORY_NAMES.has(name)
  );
  const build_config_present = rootFiles.some((name) =>
    BUILD_CONFIG_FILENAMES.has(name)
  );
  const ci_workflow_present = (
    Array.isArray(workflowEntries) ? workflowEntries : []
  ).some((item) => {
    if (!item || typeof item.name !== "string") return false;
    const isFile = item.type === "file" || item.type === "blob";
    const lower = item.name.toLowerCase();
    return isFile && (lower.endsWith(".yml") || lower.endsWith(".yaml"));
  });

  const signals = {
    readme_present,
    license_present,
    ci_workflow_present,
    gitignore_present,
    test_directory_present,
    build_config_present,
  };

  const score = calculateOnboardingHealthScore(signals);
  const rating = getOnboardingHealthRating(score);
  const missing_signals = getMissingOnboardingSignals(signals);

  const signal_details = [
    {
      key: "readme_present",
      label: "README",
      present: readme_present,
      weight: 16.7,
      evidence: readme_present
        ? "Root README documentation file detected."
        : "No README, README.md, README.rst, or README.txt found at root.",
    },
    {
      key: "license_present",
      label: "License",
      present: license_present,
      weight: 16.7,
      evidence: license_present
        ? "Open-source license file detected at repository root."
        : "No LICENSE or COPYING file found at repository root.",
    },
    {
      key: "ci_workflow_present",
      label: "CI workflow",
      present: ci_workflow_present,
      weight: 16.7,
      evidence: ci_workflow_present
        ? "GitHub Actions YAML workflow found in .github/workflows."
        : "No .yml or .yaml workflow files found under .github/workflows.",
    },
    {
      key: "gitignore_present",
      label: ".gitignore",
      present: gitignore_present,
      weight: 16.7,
      evidence: gitignore_present
        ? ".gitignore rule file present at repository root."
        : "No .gitignore file found to prevent stray artifacts.",
    },
    {
      key: "test_directory_present",
      label: "Test directory",
      present: test_directory_present,
      weight: 16.7,
      evidence: test_directory_present
        ? "Standard test directory (test/tests/spec/specs) detected."
        : "No top-level test, tests, spec, or specs directory detected.",
    },
    {
      key: "build_config_present",
      label: "Build configuration",
      present: build_config_present,
      weight: 16.7,
      evidence: build_config_present
        ? "Standard build/dependency manifest detected at root."
        : "No package.json, pyproject.toml, Cargo.toml, go.mod, Makefile, etc. at root.",
    },
  ];

  return {
    ...signals,
    onboarding_health_score: score,
    onboarding_health_rating: rating,
    missing_onboarding_signals: missing_signals,
    signal_details,
  };
}

/**
 * Summarize commit list into RepoPulse commit metadata, daily activity, and contributors.
 */
export function summarizeCommits(commits) {
  const normalized = (Array.isArray(commits) ? commits : []).map((c) => {
    const isoDate =
      c?.commit?.author?.date || c?.commit?.committer?.date || "";
    const dateOnly = isoDate ? isoDate.slice(0, 10) : "unknown";
    const fullMessage = c?.commit?.message || "";
    const message = fullMessage.split("\n")[0].trim() || "(no message)";
    const author =
      c?.commit?.author?.name || c?.author?.login || "Unknown";
    return {
      hash: typeof c?.sha === "string" ? c.sha.slice(0, 7) : "",
      full_hash: typeof c?.sha === "string" ? c.sha : "",
      author,
      avatar_url: c?.author?.avatar_url || null,
      date: dateOnly,
      iso_date: isoDate,
      message,
    };
  });

  const activityMap = new Map();
  const contributorMap = new Map();

  for (const commit of normalized) {
    if (commit.date && commit.date !== "unknown") {
      activityMap.set(commit.date, (activityMap.get(commit.date) || 0) + 1);
    }
    contributorMap.set(
      commit.author,
      (contributorMap.get(commit.author) || 0) + 1
    );
  }

  const commit_activity = Object.fromEntries(
    [...activityMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  );

  const contributor_activity = Object.fromEntries(
    [...contributorMap.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  );

  return {
    sampled_commit_count: normalized.length,
    latest_commit: normalized[0] || null,
    earliest_sampled_commit:
      normalized.length > 0 ? normalized[normalized.length - 1] : null,
    recent_commits: normalized.slice(0, 12),
    commit_activity,
    contributor_activity,
  };
}

/**
 * Compute file change frequency, code churn, and combined change hotspots
 * from detailed GitHub commit payloads (with `.files`).
 */
export function computeHotspots(detailedCommits) {
  const fileChanges = new Map();
  const churnMap = new Map();

  for (const commit of Array.isArray(detailedCommits) ? detailedCommits : []) {
    const files = Array.isArray(commit?.files) ? commit.files : [];
    const seenInCommit = new Set();

    for (const file of files) {
      if (!file || typeof file.filename !== "string") continue;
      const path = file.filename;

      if (!seenInCommit.has(path)) {
        seenInCommit.add(path);
        fileChanges.set(path, (fileChanges.get(path) || 0) + 1);
      }

      const additions = Number.isFinite(file.additions) ? file.additions : 0;
      const deletions = Number.isFinite(file.deletions) ? file.deletions : 0;

      const prev = churnMap.get(path) || { additions: 0, deletions: 0 };
      churnMap.set(path, {
        additions: prev.additions + additions,
        deletions: prev.deletions + deletions,
      });
    }
  }

  const file_changes = Object.fromEntries(
    [...fileChanges.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
    )
  );

  const code_churn = Object.fromEntries(
    [...churnMap.entries()].sort((a, b) => {
      const totalA = a[1].additions + a[1].deletions;
      const totalB = b[1].additions + b[1].deletions;
      return totalB - totalA || a[0].localeCompare(b[0]);
    })
  );

  const change_hotspots = [...fileChanges.entries()]
    .map(([file, changes]) => {
      const c = churnMap.get(file) || { additions: 0, deletions: 0 };
      return {
        file,
        changes,
        additions: c.additions,
        deletions: c.deletions,
        churn: c.additions + c.deletions,
      };
    })
    .sort(
      (a, b) =>
        b.changes - a.changes ||
        b.churn - a.churn ||
        a.file.localeCompare(b.file)
    );

  return {
    file_changes,
    code_churn,
    change_hotspots,
  };
}
