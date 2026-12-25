import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateOnboardingHealthScore,
  computeHotspots,
  detectOnboardingSignals,
  getMissingOnboardingSignals,
  getOnboardingHealthRating,
  parseGitHubRepo,
  summarizeCommits,
} from "../src/analyzer.js";

test("parseGitHubRepo handles shorthand, URLs, trailing slashes, and .git", () => {
  assert.deepEqual(parseGitHubRepo("pallets/flask"), {
    owner: "pallets",
    repo: "flask",
    fullName: "pallets/flask",
  });
  assert.deepEqual(
    parseGitHubRepo("https://github.com/tiangolo/fastapi.git/"),
    {
      owner: "tiangolo",
      repo: "fastapi",
      fullName: "tiangolo/fastapi",
    }
  );
  assert.deepEqual(parseGitHubRepo("github.com/vitejs/vite"), {
    owner: "vitejs",
    repo: "vite",
    fullName: "vitejs/vite",
  });
  assert.equal(parseGitHubRepo("https://gitlab.com/foo/bar"), null);
  assert.equal(parseGitHubRepo("just-one-word"), null);
  assert.equal(parseGitHubRepo(""), null);
});

test("calculateOnboardingHealthScore matches RepoPulse Python weights", () => {
  assert.equal(
    calculateOnboardingHealthScore({
      readme_present: true,
      license_present: true,
      ci_workflow_present: true,
      gitignore_present: true,
      test_directory_present: true,
      build_config_present: true,
    }),
    100
  );
  assert.equal(
    calculateOnboardingHealthScore({
      readme_present: true,
      license_present: true,
      ci_workflow_present: false,
      gitignore_present: true,
      test_directory_present: false,
      build_config_present: true,
    }),
    67
  );
  assert.equal(
    calculateOnboardingHealthScore({
      readme_present: false,
      license_present: false,
      ci_workflow_present: false,
      gitignore_present: false,
      test_directory_present: false,
      build_config_present: false,
    }),
    0
  );
});

test("getOnboardingHealthRating returns exact RepoPulse bands", () => {
  assert.equal(getOnboardingHealthRating(100), "Excellent");
  assert.equal(getOnboardingHealthRating(67), "Good");
  assert.equal(getOnboardingHealthRating(66), "Fair");
  assert.equal(getOnboardingHealthRating(34), "Fair");
  assert.equal(getOnboardingHealthRating(33), "Needs Attention");
  assert.equal(getOnboardingHealthRating(0), "Needs Attention");
});

test("detectOnboardingSignals evaluates root contents and workflows", () => {
  const result = detectOnboardingSignals(
    [
      { name: "README.md", type: "file" },
      { name: "pyproject.toml", type: "file" },
      { name: ".gitignore", type: "file" },
      { name: "tests", type: "dir" },
    ],
    [{ name: "ci.yml", type: "file" }]
  );
  assert.equal(result.onboarding_health_score, 83);
  assert.equal(result.onboarding_health_rating, "Good");
  assert.deepEqual(result.missing_onboarding_signals, ["License"]);
  assert.equal(result.signal_details.length, 6);
});

test("getMissingOnboardingSignals preserves display order", () => {
  const missing = getMissingOnboardingSignals({
    readme_present: true,
    license_present: false,
    ci_workflow_present: false,
    gitignore_present: true,
    test_directory_present: true,
    build_config_present: false,
  });
  assert.deepEqual(missing, ["License", "CI workflow", "Build configuration"]);
});

test("summarizeCommits aggregates daily activity and contributors", () => {
  const summary = summarizeCommits([
    {
      sha: "abcdef1234567890",
      commit: {
        author: { name: "Daksh", date: "2026-12-20T10:00:00Z" },
        message: "feat: add globe\n\nextended body",
      },
    },
    {
      sha: "1234567890abcdef",
      commit: {
        author: { name: "Daksh", date: "2026-12-20T12:00:00Z" },
        message: "fix: align gauge",
      },
    },
    {
      sha: "9999999000000000",
      commit: {
        author: { name: "Alex", date: "2026-12-19T08:00:00Z" },
        message: "docs: update README",
      },
    },
  ]);

  assert.equal(summary.sampled_commit_count, 3);
  assert.equal(summary.latest_commit.hash, "abcdef1");
  assert.equal(summary.latest_commit.message, "feat: add globe");
  assert.deepEqual(summary.commit_activity, {
    "2026-12-19": 1,
    "2026-12-20": 2,
  });
  assert.deepEqual(summary.contributor_activity, {
    Daksh: 2,
    Alex: 1,
  });
});

test("computeHotspots ranks by change frequency then churn", () => {
  const hotspots = computeHotspots([
    {
      files: [
        { filename: "src/app.js", additions: 20, deletions: 5 },
        { filename: "README.md", additions: 100, deletions: 10 },
      ],
    },
    {
      files: [{ filename: "src/app.js", additions: 10, deletions: 5 }],
    },
  ]);

  assert.equal(hotspots.change_hotspots[0].file, "src/app.js");
  assert.equal(hotspots.change_hotspots[0].changes, 2);
  assert.equal(hotspots.change_hotspots[0].churn, 40);
  assert.equal(hotspots.change_hotspots[1].file, "README.md");
  assert.equal(hotspots.change_hotspots[1].churn, 110);
});
