"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const A = require("../src/analysis.js");

function fixtureReport() {
  const rows = [];
  const values = [0.1, 0.3, 0.2, 0.4, -0.1, -0.3, -0.2, -0.4];
  const directions = ["A->B", "B->A"];
  const maps = ["raw", "orthogonal"];
  const cells = [[6, 12], [12, 6]];
  let index = 0;
  for (const direction of directions) {
    for (const mapClass of maps) {
      for (const [src, dst] of cells) {
        for (const seed of [1, 2]) {
          rows.push({
            pair_id: direction,
            direction,
            sender: { id: direction.split("->")[0], revision: "rev-a", hidden_dim: 4, num_layers: 4 },
            receiver: { id: direction.split("->")[1], revision: "rev-b", hidden_dim: 4, num_layers: 4 },
            src_layer: src,
            dst_layer: dst,
            layer_offset: dst - src,
            seed,
            map_class: mapClass,
            label: "development_exploratory",
            status: "measured",
            alignment: { r2_centered: 0.5, cosine_centered: 0.7 },
            map: { dtype: "float32", bytes: 100, matrix_elements: 16, seed: null, ridge_mult: null, scale_factor: 1 },
            map_fit: { map_class: mapClass },
            observed_delta_sym: values[index++ % values.length],
          });
        }
      }
    }
  }
  return {
    schema_version: "neuralese-big-bet-result-v1",
    study_id: "DRAFT-RELAY-ATLAS",
    status: "pilot",
    evidence_class: "internal_self_reported",
    source_commit: "abc1234",
    development_only: true,
    confirmatory_claim: false,
    row_count: rows.length,
    seeds: [1, 2],
    split: { split_id: "relay-atlas-dev-v1", split_sha256: "a".repeat(64) },
    model_manifest: [
      { id: "A", revision: "rev-a", hidden_dim: 4, num_layers: 4 },
      { id: "B", revision: "rev-b", hidden_dim: 4, num_layers: 4 },
    ],
    metrics: {
      row_count: rows.length,
      rows,
      summary: {
        by_map_class: {
          raw: { rows: 8, mean_r2_centered: 0.5, mean_cosine_centered: 0.7, mean_observed_delta_sym: 0.1 },
          orthogonal: { rows: 8, mean_r2_centered: 0.6, mean_cosine_centered: 0.8, mean_observed_delta_sym: 0.0 },
        },
      },
      controls: {
        text: { mean_target_logprob: -2.1, mean_margin: 0.2, n: 12, sample_count: 12 },
        no_sender: { mean_target_logprob: -2.5, mean_margin: 0.1, n: 12, sample_count: 12 },
        shuffled_sender: { mean_target_logprob: -1.9, mean_margin: 0.0, n: 12, sample_count: 12 },
        random_map: { mean_target_logprob: -2.0, mean_margin: 0.05, n: 12, sample_count: 12 },
      },
      pair_prediction: {
        schema: "neuralese.relay-atlas-pair-prediction.v1",
        metrics: {
          n: 8,
          mae: 0.21,
          constant_baseline_mae: 0.3,
          mae_improvement_vs_constant: 0.3,
          spearman_rho: 0.55,
        },
        bootstrap_by_seed: [
          { seed: 1, n_resamples: 2000, mae: { mean: 0.22, low: 0.15, high: 0.3 }, spearman_rho: { mean: 0.5, low: -0.2, high: 0.9 } },
          { seed: 2, n_resamples: 2000, mae: { mean: 0.21, low: 0.14, high: 0.29 }, spearman_rho: { mean: 0.55, low: -0.1, high: 0.95 } },
        ],
        train_pair_count: 6,
        heldout_pair_count: 2,
        heldout_pair_keys: ["B->A|L6->L12", "B->A|L12->L6"],
      },
      scope: {
        eligible_families: ["A", "B"],
        family_count: 2,
        development_only: true,
        confirmatory_claim: false,
      },
    },
    uncertainties: {},
    deviations: ["two_family_pilot", "Pythia-70M reserved"],
    artifacts: { suite_sha256: "b".repeat(64), audit_sha256: "c".repeat(64), runner_sha256: "d".repeat(64) },
    limits: ["Development-only pilot; no confirmatory claim."],
  };
}

test("validates a development-only pilot report", () => {
  const report = fixtureReport();
  const result = A.validatePilotReport(report);
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test("reports fail closed when a report claims confirmatory status or lacks rows", () => {
  const badClaim = fixtureReport();
  badClaim.confirmatory_claim = true;
  const result = A.validatePilotReport(badClaim);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("confirmatory_claim")));

  const noRows = fixtureReport();
  noRows.metrics.rows = [];
  const result2 = A.validatePilotReport(noRows);
  assert.equal(result2.ok, false);
  assert.ok(result2.errors.some((e) => e.includes("rows")));
});

test("summarizes report scope, controls, prediction and hashes", () => {
  const summary = A.summarizeReport(fixtureReport());
  assert.equal(summary.rowCount, 16);
  assert.equal(summary.seedCount, 2);
  assert.deepEqual(summary.directions, ["A->B", "B->A"]);
  assert.deepEqual(summary.mapClasses, ["orthogonal", "raw"]);
  assert.deepEqual(summary.eligibleFamilies, ["A", "B"]);
  assert.equal(summary.familyCount, 2);
  assert.equal(summary.prediction.mae, 0.21);
  assert.equal(summary.prediction.constantBaselineMae, 0.3);
  assert.equal(summary.prediction.spearmanRho, 0.55);
  assert.equal(summary.controls.length, 4);
  assert.equal(summary.controls.find((c) => c.name === "text").n, 12);
  assert.equal(summary.bootstrapMaeLow, 0.14);
  assert.equal(summary.bootstrapMaeHigh, 0.3);
  assert.equal(summary.hasConfirmatoryClaim, false);
  assert.equal(summary.sourceCommit, "abc1234");
});

test("aggregates layer-grid cells for one direction and map class", () => {
  const report = fixtureReport();
  const grid = A.aggregateCells(report.metrics.rows, { direction: "A->B", mapClass: "orthogonal" });
  assert.equal(grid.direction, "A->B");
  assert.equal(grid.mapClass, "orthogonal");
  assert.deepEqual(grid.srcLayers, [6, 12]);
  assert.deepEqual(grid.dstLayers, [6, 12]);
  assert.equal(grid.cells.length, 2);
  const cell = grid.cells.find((c) => c.srcLayer === 6 && c.dstLayer === 12);
  assert.equal(cell.count, 2);
  // rows for A->B orthogonal: indices 8..15 in the fixture values cycle; seeds 1 and 2 share identical values.
  assert.ok(Number.isFinite(cell.mean));
  assert.ok(cell.min <= cell.mean && cell.mean <= cell.max);
});

test("map-class bar summary averages rows and filters by direction", () => {
  const report = fixtureReport();
  const all = A.mapClassSummary(report.metrics.rows, {});
  assert.deepEqual(all.map((x) => x.mapClass), ["orthogonal", "raw"]);
  const one = A.mapClassSummary(report.metrics.rows, { direction: "B->A" });
  assert.equal(one.length, 2);
  assert.ok(one.every((x) => x.count === 4));
});

test("summarizes freeze gate blockers and fails closed on invalid metadata", () => {
  const gate = {
    schema: "neuralese.relay-atlas-freeze-gate.v1",
    freeze_ready: false,
    blockers: ["fewer_than_three_eligible_families", "owner_approval_missing"],
    eligible_count: 2,
    minimum_eligible_for_freeze: 3,
    metadata_only: true,
  };
  const summary = A.summarizeGate(gate);
  assert.equal(summary.ok, true);
  assert.equal(summary.freezeReady, false);
  assert.equal(summary.blockers.length, 2);
  assert.equal(summary.eligibleCount, 2);

  const invalid = A.summarizeGate({ schema: "wrong", freeze_ready: true });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.freezeReady, false);
  assert.ok(invalid.blockers.includes("invalid_gate_artifact"));
});

test("validation catches duplicate rows and seed/report inconsistencies", () => {
  const duplicate = fixtureReport();
  duplicate.metrics.rows.push(Object.assign({}, duplicate.metrics.rows[0]));
  const dupResult = A.validatePilotReport(duplicate);
  assert.equal(dupResult.ok, false);
  assert.ok(dupResult.errors.some((e) => e.includes("duplicate")));

  const seedMismatch = fixtureReport();
  seedMismatch.seeds = [1, 2, 3];
  const seedResult = A.validatePilotReport(seedMismatch);
  assert.equal(seedResult.ok, false);
  assert.ok(seedResult.errors.some((e) => e.includes("seeds")));

  const claimScope = fixtureReport();
  claimScope.metrics.scope.confirmatory_claim = true;
  const claimResult = A.validatePilotReport(claimScope);
  assert.equal(claimResult.ok, false);
  assert.ok(claimResult.errors.some((e) => e.includes("scope.confirmatory_claim")));
});

test("seed-spread summary aggregates declared per-cell seed ranges", () => {
  const report = fixtureReport();
  report.uncertainties = {
    per_cell_seed_ranges: [
      { pair_id: "A->B", src_layer: 6, dst_layer: 12, map_class: "random_orthogonal", seed_spread: 0.2, n_seeds: 5 },
      { pair_id: "B->A", src_layer: 6, dst_layer: 12, map_class: "random_orthogonal", seed_spread: 0.4, n_seeds: 5 },
      { pair_id: "A->B", src_layer: 6, dst_layer: 12, map_class: "orthogonal", seed_spread: 0, n_seeds: 5 },
    ],
  };
  const spread = A.seedSpreadByMapClass(report);
  assert.deepEqual(spread.map((item) => item.mapClass), ["orthogonal", "random_orthogonal"]);
  const random = spread.find((item) => item.mapClass === "random_orthogonal");
  assert.equal(random.cells, 2);
  assert.equal(random.maxSpread, 0.4);
  assert.ok(Math.abs(random.meanSpread - 0.3) < 1e-12);
});

test("compareReports computes prediction and map-class deltas", () => {
  const base = fixtureReport();
  const candidate = fixtureReport();
  candidate.metrics.pair_prediction.metrics.mae += 0.02;
  candidate.metrics.pair_prediction.metrics.spearman_rho -= 0.1;
  for (const row of candidate.metrics.rows) {
    if (row.map_class === "raw") row.observed_delta_sym += 0.1;
  }
  const comparison = A.compareReports(base, candidate);
  assert.equal(comparison.ok, true);
  assert.ok(Math.abs(comparison.predictionDelta.mae - 0.02) < 1e-12);
  assert.ok(Math.abs(comparison.predictionDelta.spearmanRho + 0.1) < 1e-12);
  const raw = comparison.mapClassDelta.find((item) => item.mapClass === "raw");
  assert.ok(Math.abs(raw.delta - 0.1) < 1e-12);
  assert.equal(comparison.predictions.n, 8);

  const invalid = fixtureReport();
  invalid.confirmatory_claim = true;
  const bad = A.compareReports(base, invalid);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes("confirmatory_claim")));
});

test("crossCheckGateReport compares eligible family count metadata", () => {
  const report = fixtureReport();
  const gate = {
    schema: "neuralese.relay-atlas-freeze-gate.v1",
    freeze_ready: false,
    blockers: ["fewer_than_three_eligible_families"],
    eligible_count: 2,
    minimum_eligible_for_freeze: 3,
    metadata_only: true,
  };
  const good = A.crossCheckGateReport(report, gate);
  assert.equal(good.ok, true);
  assert.deepEqual(good.errors, []);
  const mismatchGate = Object.assign({}, gate, { eligible_count: 3 });
  const bad = A.crossCheckGateReport(report, mismatchGate);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes("eligible_count")));
});

test("bundled development pilot artifacts are byte-identical, valid, and fail closed", () => {
  const root = path.resolve(__dirname, "..");
  const reportPath = path.join(root, "examples", "relay_atlas_pilot_report.json");
  const gatePath = path.join(root, "examples", "relay_atlas_freeze_gate.json");
  const reportText = fs.readFileSync(reportPath);
  const gateText = fs.readFileSync(gatePath);
  const sha = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
  const bundledPath = path.join(root, "src", "bundled-artifacts.js");
  assert.ok(fs.existsSync(bundledPath), "bundled artifacts script must exist");
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(bundledPath, "utf8"), sandbox);
  const bundled = sandbox.window.RELAY_ATLAS_BUNDLED;
  assert.ok(bundled && bundled.report && bundled.gate);
  assert.equal(bundled.reportSha256, sha(reportText));
  assert.equal(bundled.gateSha256, sha(gateText));
  assert.equal(JSON.stringify(bundled.report), JSON.stringify(JSON.parse(reportText.toString("utf8"))));
  assert.equal(JSON.stringify(bundled.gate), JSON.stringify(JSON.parse(gateText.toString("utf8"))));
  assert.equal(A.validatePilotReport(bundled.report).ok, true);
  const gateSummary = A.summarizeGate(bundled.gate);
  assert.equal(gateSummary.ok, true);
  assert.equal(gateSummary.freezeReady, false);
  assert.equal(gateSummary.blockers.length, 7);
  assert.equal(A.crossCheckGateReport(bundled.report, bundled.gate).ok, true);
});

test("static app is offline-first and has no external or network code", () => {
  const root = path.resolve(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.match(html, /id="report-file"/);
  assert.match(html, /id="gate-file"/);
  assert.match(html, /id="compare-file"/);
  assert.match(html, /id="load-bundled-button"/);
  assert.match(html, /src\/bundled-artifacts\.js/);
  assert.match(app, /loadBundledArtifacts/);
  assert.doesNotMatch(app, /\bfetch\s*\(/);
  assert.doesNotMatch(app, /XMLHttpRequest/);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.doesNotMatch(app, /innerHTML/);
});
