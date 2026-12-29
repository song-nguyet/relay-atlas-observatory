(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.RelayAtlasAnalysis = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const REPORT_SCHEMA_VERSION = "neuralese-big-bet-result-v1";
  const REPORT_STUDY_ID = "DRAFT-RELAY-ATLAS";
  const GATE_SCHEMA = "neuralese.relay-atlas-freeze-gate.v1";

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function isInteger(value) {
    return typeof value === "number" && Number.isInteger(value);
  }

  function validatePilotReport(report) {
    const errors = [];
    const warnings = [];
    if (!isObject(report)) {
      return { ok: false, errors: ["report must be a JSON object"], warnings };
    }
    if (report.schema_version !== REPORT_SCHEMA_VERSION) {
      errors.push(`schema_version must be ${REPORT_SCHEMA_VERSION}`);
    }
    if (report.study_id !== REPORT_STUDY_ID) {
      errors.push(`study_id must be ${REPORT_STUDY_ID}`);
    }
    if (report.status !== "pilot") {
      errors.push("status must be pilot (confirmatory reports are not accepted here)");
    }
    if (report.evidence_class !== "internal_self_reported") {
      errors.push("evidence_class must be internal_self_reported");
    }
    if (report.development_only !== true) {
      errors.push("development_only must be true");
    }
    if (report.confirmatory_claim !== false) {
      errors.push("confirmatory_claim must be false; confirmatory claims are blocked");
    }
    const metrics = report.metrics;
    if (!isObject(metrics)) {
      errors.push("metrics must be an object");
      return { ok: false, errors, warnings };
    }
    if (isObject(metrics.scope) && metrics.scope.confirmatory_claim !== undefined && metrics.scope.confirmatory_claim !== false) {
      errors.push("metrics.scope.confirmatory_claim must be false");
    }
    if (!Array.isArray(metrics.rows) || metrics.rows.length === 0) {
      errors.push("metrics.rows must be a non-empty array");
    } else {
      const rowKeys = new Set();
      const rowSeeds = new Set();
      metrics.rows.forEach((row, index) => {
        if (!isObject(row)) {
          errors.push(`metrics.rows[${index}] must be an object`);
          return;
        }
        if (typeof row.pair_id !== "string" || !row.pair_id) {
          errors.push(`metrics.rows[${index}].pair_id must be non-empty`);
        }
        if (typeof row.map_class !== "string" || !row.map_class) {
          errors.push(`metrics.rows[${index}].map_class must be non-empty`);
        }
        if (!isInteger(row.src_layer) || !isInteger(row.dst_layer)) {
          errors.push(`metrics.rows[${index}] needs integer src_layer/dst_layer`);
        }
        if (!isInteger(row.seed)) {
          errors.push(`metrics.rows[${index}].seed must be an integer`);
        } else {
          rowSeeds.add(row.seed);
        }
        if (!isFiniteNumber(row.observed_delta_sym)) {
          errors.push(`metrics.rows[${index}].observed_delta_sym must be finite`);
        }
        if (row.label !== "development_exploratory") {
          errors.push(`metrics.rows[${index}].label must be development_exploratory`);
        }
        const rowKey = [
          String(row.direction || row.pair_id || ""),
          row.src_layer,
          row.dst_layer,
          row.map_class,
          row.seed,
        ].join("|");
        if (rowKeys.has(rowKey)) {
          errors.push(`metrics.rows[${index}] duplicate row key ${rowKey}`);
        }
        rowKeys.add(rowKey);
      });
      if (metrics.row_count !== undefined && metrics.row_count !== metrics.rows.length) {
        errors.push("metrics.row_count must match metrics.rows length");
      }
      if (report.row_count !== undefined && report.row_count !== metrics.rows.length) {
        errors.push("report.row_count must match metrics.rows length");
      }
      if (Array.isArray(report.seeds)) {
        const declared = Array.from(new Set(report.seeds)).sort((a, b) => a - b);
        const observed = Array.from(rowSeeds).sort((a, b) => a - b);
        if (declared.length !== observed.length || declared.some((value, index) => value !== observed[index])) {
          errors.push("report.seeds must match the distinct seeds present in metrics.rows");
        }
      }
    }
    if (!isObject(metrics.controls) || Object.keys(metrics.controls).length === 0) {
      warnings.push("metrics.controls is missing or empty");
    }
    if (!isObject(metrics.pair_prediction) || !isObject(metrics.pair_prediction.metrics)) {
      warnings.push("metrics.pair_prediction.metrics is missing");
    }
    if (!Array.isArray(report.deviations) || report.deviations.length === 0) {
      warnings.push("deviations list is missing or empty");
    }
    if (!Array.isArray(report.limits) || report.limits.length === 0) {
      warnings.push("limits list is missing or empty");
    }
    return { ok: errors.length === 0, errors, warnings };
  }

  function summarizeReport(report) {
    const metrics = report.metrics || {};
    const rows = Array.isArray(metrics.rows) ? metrics.rows : [];
    const directions = Array.from(new Set(rows.map((row) => String(row.direction || row.pair_id || "")))).filter(Boolean).sort();
    const mapClasses = Array.from(new Set(rows.map((row) => String(row.map_class || "")))).filter(Boolean).sort();
    const seeds = Array.from(new Set(rows.map((row) => row.seed))).filter((value) => value !== undefined && value !== null).sort((a, b) => a - b);
    const scope = isObject(metrics.scope) ? metrics.scope : {};
    const eligibleFamilies = Array.isArray(scope.eligible_families)
      ? scope.eligible_families.map(String)
      : Array.isArray(report.model_manifest)
        ? report.model_manifest.map((model) => String(model.id))
        : [];
    const prediction = isObject(metrics.pair_prediction) && isObject(metrics.pair_prediction.metrics)
      ? metrics.pair_prediction.metrics
      : {};
    const bootstrap = isObject(metrics.pair_prediction) && Array.isArray(metrics.pair_prediction.bootstrap_by_seed)
      ? metrics.pair_prediction.bootstrap_by_seed
      : [];
    const maeLows = bootstrap.map((entry) => entry && entry.mae ? entry.mae.low : NaN).filter(Number.isFinite);
    const maeHighs = bootstrap.map((entry) => entry && entry.mae ? entry.mae.high : NaN).filter(Number.isFinite);
    const rhoLows = bootstrap.map((entry) => entry && entry.spearman_rho ? entry.spearman_rho.low : NaN).filter(Number.isFinite);
    const rhoHighs = bootstrap.map((entry) => entry && entry.spearman_rho ? entry.spearman_rho.high : NaN).filter(Number.isFinite);
    const controls = Object.entries(isObject(metrics.controls) ? metrics.controls : {}).map(([name, control]) => ({
      name,
      n: isObject(control) ? control.n : null,
      sampleCount: isObject(control) ? control.sample_count : null,
      meanTargetLogprob: isObject(control) ? control.mean_target_logprob : null,
      meanMargin: isObject(control) ? control.mean_margin : null,
    }));
    return {
      rowCount: rows.length,
      seedCount: seeds.length,
      seeds,
      directions,
      mapClasses,
      eligibleFamilies,
      familyCount: isInteger(scope.family_count) ? scope.family_count : eligibleFamilies.length,
      scopeDevelopmentOnly: scope.development_only === true,
      scopeConfirmatoryClaim: scope.confirmatory_claim === true,
      prediction: {
        n: prediction.n ?? null,
        mae: prediction.mae ?? null,
        constantBaselineMae: prediction.constant_baseline_mae ?? null,
        maeImprovementVsConstant: prediction.mae_improvement_vs_constant ?? null,
        spearmanRho: prediction.spearman_rho ?? null,
      },
      bootstrapMaeLow: maeLows.length ? Math.min(...maeLows) : null,
      bootstrapMaeHigh: maeHighs.length ? Math.max(...maeHighs) : null,
      bootstrapRhoLow: rhoLows.length ? Math.min(...rhoLows) : null,
      bootstrapRhoHigh: rhoHighs.length ? Math.max(...rhoHighs) : null,
      controls,
      deviations: Array.isArray(report.deviations) ? report.deviations.map(String) : [],
      limits: Array.isArray(report.limits) ? report.limits.map(String) : [],
      hypotheses: [],
      artifacts: isObject(report.artifacts) ? report.artifacts : {},
      sourceCommit: typeof report.source_commit === "string" ? report.source_commit : "",
      status: typeof report.status === "string" ? report.status : "",
      evidenceClass: typeof report.evidence_class === "string" ? report.evidence_class : "",
      hasConfirmatoryClaim: report.confirmatory_claim === true,
    };
  }

  function aggregateCells(rows, options) {
    const opts = isObject(options) ? options : {};
    const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
      const direction = String(row.direction || row.pair_id || "");
      if (opts.direction && direction !== opts.direction) return false;
      if (opts.mapClass && row.map_class !== opts.mapClass) return false;
      return isFiniteNumber(row.observed_delta_sym);
    });
    const groups = new Map();
    for (const row of filtered) {
      const key = `${row.src_layer}|${row.dst_layer}`;
      if (!groups.has(key)) {
        groups.set(key, {
          srcLayer: row.src_layer,
          dstLayer: row.dst_layer,
          values: [],
        });
      }
      groups.get(key).values.push(row.observed_delta_sym);
    }
    const cells = Array.from(groups.values()).map((group) => ({
      srcLayer: group.srcLayer,
      dstLayer: group.dstLayer,
      count: group.values.length,
      mean: group.values.reduce((a, b) => a + b, 0) / group.values.length,
      min: Math.min(...group.values),
      max: Math.max(...group.values),
    })).sort((a, b) => (a.srcLayer - b.srcLayer) || (a.dstLayer - b.dstLayer));
    const srcLayers = Array.from(new Set(cells.map((cell) => cell.srcLayer))).sort((a, b) => a - b);
    const dstLayers = Array.from(new Set(cells.map((cell) => cell.dstLayer))).sort((a, b) => a - b);
    return {
      direction: opts.direction || null,
      mapClass: opts.mapClass || null,
      srcLayers,
      dstLayers,
      cells,
    };
  }

  function mapClassSummary(rows, options) {
    const opts = isObject(options) ? options : {};
    const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
      const direction = String(row.direction || row.pair_id || "");
      if (opts.direction && direction !== opts.direction) return false;
      return isFiniteNumber(row.observed_delta_sym);
    });
    const groups = new Map();
    for (const row of filtered) {
      const key = String(row.map_class || "");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row.observed_delta_sym);
    }
    return Array.from(groups.entries()).map(([mapClass, values]) => ({
      mapClass,
      count: values.length,
      mean: values.reduce((a, b) => a + b, 0) / values.length,
    })).sort((a, b) => a.mapClass.localeCompare(b.mapClass));
  }

  function seedSpreadByMapClass(report) {
    const uncertainties = isObject(report) && isObject(report.uncertainties) ? report.uncertainties : {};
    const ranges = Array.isArray(uncertainties.per_cell_seed_ranges) ? uncertainties.per_cell_seed_ranges : [];
    const groups = new Map();
    for (const range of ranges) {
      if (!isObject(range) || typeof range.map_class !== "string") continue;
      if (!isFiniteNumber(range.seed_spread)) continue;
      const key = range.map_class;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(range.seed_spread);
    }
    return Array.from(groups.entries()).map(([mapClass, values]) => ({
      mapClass,
      cells: values.length,
      meanSpread: values.reduce((a, b) => a + b, 0) / values.length,
      maxSpread: Math.max(...values),
    })).sort((a, b) => a.mapClass.localeCompare(b.mapClass));
  }

  function compareReports(baseReport, candidateReport) {
    const baseCheck = validatePilotReport(baseReport);
    const candidateCheck = validatePilotReport(candidateReport);
    const errors = [
      ...baseCheck.errors.map((error) => `base: ${error}`),
      ...candidateCheck.errors.map((error) => `candidate: ${error}`),
    ];
    if (errors.length) {
      return { ok: false, errors, predictions: null, predictionDelta: null, rowCountDelta: null, mapClassDelta: [] };
    }
    const base = summarizeReport(baseReport);
    const candidate = summarizeReport(candidateReport);
    const baseMaps = mapClassSummary(baseReport.metrics.rows, {});
    const candidateMaps = mapClassSummary(candidateReport.metrics.rows, {});
    const baseByName = new Map(baseMaps.map((item) => [item.mapClass, item.mean]));
    const candidateByName = new Map(candidateMaps.map((item) => [item.mapClass, item.mean]));
    const mapClasses = Array.from(new Set([...baseByName.keys(), ...candidateByName.keys()])).sort();
    const predictionDelta = {
      mae: candidate.prediction.mae === null || base.prediction.mae === null ? null : candidate.prediction.mae - base.prediction.mae,
      constantBaselineMae: candidate.prediction.constantBaselineMae === null || base.prediction.constantBaselineMae === null
        ? null : candidate.prediction.constantBaselineMae - base.prediction.constantBaselineMae,
      maeImprovementVsConstant: candidate.prediction.maeImprovementVsConstant === null || base.prediction.maeImprovementVsConstant === null
        ? null : candidate.prediction.maeImprovementVsConstant - base.prediction.maeImprovementVsConstant,
      spearmanRho: candidate.prediction.spearmanRho === null || base.prediction.spearmanRho === null
        ? null : candidate.prediction.spearmanRho - base.prediction.spearmanRho,
    };
    return {
      ok: true,
      errors: [],
      predictions: { base: base.prediction, candidate: candidate.prediction, n: candidate.prediction.n },
      predictionDelta,
      rowCountDelta: candidate.rowCount - base.rowCount,
      mapClassDelta: mapClasses.map((mapClass) => {
        const baseMean = baseByName.has(mapClass) ? baseByName.get(mapClass) : null;
        const candidateMean = candidateByName.has(mapClass) ? candidateByName.get(mapClass) : null;
        return {
          mapClass,
          baseMean,
          candidateMean,
          delta: baseMean === null || candidateMean === null ? null : candidateMean - baseMean,
        };
      }),
    };
  }

  function crossCheckGateReport(report, gate) {
    const reportCheck = validatePilotReport(report);
    const gateSummary = summarizeGate(gate);
    const errors = [
      ...reportCheck.errors.map((error) => `report: ${error}`),
      ...(gateSummary.ok ? [] : gateSummary.errors.map((error) => `gate: ${error}`)),
    ];
    if (reportCheck.ok && gateSummary.ok) {
      const reportSummary = summarizeReport(report);
      if (reportSummary.familyCount !== gateSummary.eligibleCount) {
        errors.push(`eligible_count mismatch: report=${reportSummary.familyCount} gate=${gateSummary.eligibleCount}`);
      }
      if (gateSummary.metadataOnly !== true) {
        errors.push("gate metadata_only must be true");
      }
    }
    return { ok: errors.length === 0, errors, gate: gateSummary };
  }

  function summarizeGate(gate) {
    const errors = [];
    if (!isObject(gate)) {
      return {
        ok: false,
        errors: ["gate must be a JSON object"],
        freezeReady: false,
        blockers: ["invalid_gate_artifact"],
        eligibleCount: null,
        minimumEligibleForFreeze: null,
        metadataOnly: false,
        note: "",
      };
    }
    if (gate.schema !== GATE_SCHEMA) errors.push(`schema must be ${GATE_SCHEMA}`);
    if (typeof gate.freeze_ready !== "boolean") errors.push("freeze_ready must be boolean");
    if (!Array.isArray(gate.blockers) || gate.blockers.some((item) => typeof item !== "string")) {
      errors.push("blockers must be an array of strings");
    }
    if (gate.metadata_only !== true) errors.push("metadata_only must be true");
    if (!isInteger(gate.eligible_count) || gate.eligible_count < 0) {
      errors.push("eligible_count must be a non-negative integer");
    }
    if (gate.freeze_ready === true && Array.isArray(gate.blockers) && gate.blockers.length > 0) {
      errors.push("freeze_ready cannot be true while blockers are present");
    }
    if (errors.length) {
      return {
        ok: false,
        errors,
        freezeReady: false,
        blockers: ["invalid_gate_artifact"],
        eligibleCount: null,
        minimumEligibleForFreeze: null,
        metadataOnly: false,
        note: "",
      };
    }
    return {
      ok: true,
      errors: [],
      freezeReady: gate.freeze_ready,
      blockers: gate.blockers.slice(),
      eligibleCount: gate.eligible_count,
      minimumEligibleForFreeze: gate.minimum_eligible_for_freeze ?? null,
      metadataOnly: true,
      note: typeof gate.note === "string" ? gate.note : "",
    };
  }

  function formatNumber(value, digits) {
    if (!isFiniteNumber(value)) return "—";
    return value.toFixed(digits === undefined ? 3 : digits);
  }

  function formatPercent(value, digits) {
    if (!isFiniteNumber(value)) return "—";
    return `${(value * 100).toFixed(digits === undefined ? 1 : digits)}%`;
  }

  return {
    REPORT_SCHEMA_VERSION,
    REPORT_STUDY_ID,
    GATE_SCHEMA,
    validatePilotReport,
    summarizeReport,
    aggregateCells,
    mapClassSummary,
    seedSpreadByMapClass,
    compareReports,
    crossCheckGateReport,
    summarizeGate,
    formatNumber,
    formatPercent,
  };
});
