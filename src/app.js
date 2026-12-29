(function () {
  "use strict";

  const A = window.RelayAtlasAnalysis;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const state = {
    report: null,
    reportCheck: null,
    summary: null,
    compareReport: null,
    compareCheck: null,
    gate: null,
    gateCheck: null,
    direction: null,
    mapClass: null,
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    applyAttrs(node, attrs);
    appendChildren(node, children);
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS(SVG_NS, tag);
    applyAttrs(node, attrs);
    appendChildren(node, children);
    return node;
  }

  function applyAttrs(node, attrs) {
    if (!attrs) return;
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null) continue;
      if (key === "class") node.setAttribute("class", value);
      else if (key === "text") node.textContent = String(value);
      else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, String(value));
    }
  }

  function appendChildren(node, children) {
    if (children === undefined || children === null) return;
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.append(document.createTextNode(String(child)));
      } else {
        node.append(child);
      }
    }
  }

  function pill(text, tone) {
    return el("span", { class: `pill ${tone || "neutral"}`, text });
  }

  function kpi(label, value, sub, tone) {
    return el("div", { class: `kpi ${tone || ""}` }, [
      el("div", { class: "kpi-label", text: label }),
      el("div", { class: "kpi-value", text: String(value) }),
      sub ? el("div", { class: "kpi-sub", text: String(sub) }) : null,
    ]);
  }

  function card(title, body, subtitle) {
    return el("section", { class: "card" }, [
      el("div", { class: "panel-head" }, [
        el("div", {}, [
          el("h2", { text: title }),
          subtitle ? el("p", { text: subtitle }) : null,
        ]),
      ]),
      body,
    ]);
  }

  function setStatus(message, tone) {
    const node = byId("load-status");
    if (!node) return;
    node.textContent = message || "";
    node.className = `load-status ${tone || ""}`;
  }

  function errorList(errors, title) {
    return el("div", { class: "card error-box" }, [
      el("h2", { text: title || "Dữ liệu bị chặn" }),
      el("ul", {}, errors.map((error) => el("li", { text: error }))),
    ]);
  }

  function loadReportFile(file) {
    if (!file) return;
    file.text().then((text) => {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new Error(`JSON không hợp lệ: ${error.message}`);
      }
      state.report = parsed;
      state.reportCheck = A.validatePilotReport(parsed);
      if (state.reportCheck.ok) {
        state.summary = A.summarizeReport(parsed);
        if (!state.summary.directions.includes(state.direction)) {
          state.direction = state.summary.directions[0] || null;
        }
        if (!state.summary.mapClasses.includes(state.mapClass)) {
          state.mapClass = state.summary.mapClasses[0] || null;
        }
        setStatus("Đã nạp pilot report và kiểm tra schema thành công.", "ok");
      } else {
        state.summary = null;
        setStatus(`Report bị chặn: ${state.reportCheck.errors[0]}`, "error");
      }
      render();
    }).catch((error) => {
      state.report = null;
      state.summary = null;
      state.reportCheck = { ok: false, errors: [error.message], warnings: [] };
      setStatus(`Không đọc được report: ${error.message}`, "error");
      render();
    });
  }

  function loadBundledArtifacts() {
    const bundled = window.RELAY_ATLAS_BUNDLED;
    if (!bundled || !bundled.report || !bundled.gate) {
      setStatus("Không tìm thấy bundled artifacts trong script cùng origin.", "error");
      return;
    }
    state.report = bundled.report;
    state.reportCheck = A.validatePilotReport(state.report);
    state.summary = state.reportCheck.ok ? A.summarizeReport(state.report) : null;
    state.gate = bundled.gate;
    state.gateCheck = A.summarizeGate(state.gate);
    if (state.summary) {
      if (!state.summary.directions.includes(state.direction)) {
        state.direction = state.summary.directions[0] || null;
      }
      if (!state.summary.mapClasses.includes(state.mapClass)) {
        state.mapClass = state.summary.mapClasses[0] || null;
      }
    }
    const ok = state.reportCheck.ok && state.gateCheck && state.gateCheck.ok;
    setStatus(
      ok
        ? `Đã nạp bundled development pilot thật (report ${String(bundled.reportSha256 || "").slice(0, 12)}…, gate ${String(bundled.gateSha256 || "").slice(0, 12)}…); không gọi mạng.`
        : `Bundled artifacts bị chặn: ${(state.reportCheck.errors || []).concat(state.gateCheck && state.gateCheck.errors || []).join(" · ")}`,
      ok ? "ok" : "error",
    );
    render();
  }

  function loadCompareFile(file) {
    if (!file) return;
    file.text().then((text) => {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new Error(`JSON không hợp lệ: ${error.message}`);
      }
      state.compareReport = parsed;
      state.compareCheck = A.validatePilotReport(parsed);
      setStatus(
        state.compareCheck.ok ? "Đã nạp report so sánh." : `Report so sánh bị chặn: ${state.compareCheck.errors[0]}`,
        state.compareCheck.ok ? "ok" : "error",
      );
      render();
    }).catch((error) => {
      state.compareReport = null;
      state.compareCheck = { ok: false, errors: [error.message], warnings: [] };
      setStatus(`Không đọc được report so sánh: ${error.message}`, "error");
      render();
    });
  }

  function loadGateFile(file) {
    if (!file) return;
    file.text().then((text) => {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new Error(`JSON không hợp lệ: ${error.message}`);
      }
      state.gate = parsed;
      state.gateCheck = A.summarizeGate(parsed);
      setStatus(
        state.gateCheck.ok ? "Đã nạp freeze gate artifact." : `Freeze gate bị chặn: ${state.gateCheck.errors[0]}`,
        state.gateCheck.ok ? "ok" : "error",
      );
      render();
    }).catch((error) => {
      state.gate = null;
      state.gateCheck = { ok: false, errors: [error.message], freezeReady: false, blockers: ["invalid_gate_artifact"] };
      setStatus(`Không đọc được freeze gate: ${error.message}`, "error");
      render();
    });
  }

  function renderBarChart(rows) {
    if (!rows.length) {
      return el("div", { class: "notice", text: "Không có dữ liệu map class để vẽ." });
    }
    const width = 660;
    const left = 112;
    const right = 64;
    const rowHeight = 36;
    const top = 16;
    const bottom = 26;
    const height = top + rows.length * rowHeight + bottom;
    const plotWidth = width - left - right;
    const half = plotWidth / 2;
    const zeroX = left + half;
    const maxAbs = Math.max(...rows.map((row) => Math.abs(row.mean)), 1e-9);
    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: String(width),
      height: String(height),
      role: "img",
      "aria-label": "Map class mean observed delta sym",
    });
    svg.append(
      svgEl("line", { x1: zeroX, y1: top - 6, x2: zeroX, y2: height - bottom + 4, stroke: "#55758a", "stroke-width": "1" }),
      svgEl("text", { x: left, y: height - 6, fill: "#8fa8ba", "font-size": "11", "font-family": "monospace" }, `-${A.formatNumber(-maxAbs, 3)}`),
      svgEl("text", { x: zeroX, y: height - 6, fill: "#8fa8ba", "font-size": "11", "font-family": "monospace", "text-anchor": "middle" }, "0"),
      svgEl("text", { x: width - right, y: height - 6, fill: "#8fa8ba", "font-size": "11", "font-family": "monospace", "text-anchor": "end" }, A.formatNumber(maxAbs, 3)),
    );
    rows.forEach((row, index) => {
      const yCenter = top + index * rowHeight + rowHeight / 2;
      const barWidth = (Math.abs(row.mean) / maxAbs) * half;
      const x = row.mean >= 0 ? zeroX : zeroX - barWidth;
      const fill = row.mean >= 0 ? "#ff8f8f" : "#57d8c8";
      svg.append(
        svgEl("text", { x: left - 10, y: yCenter + 4, fill: "#d8e8f2", "font-size": "12", "text-anchor": "end", "font-family": "monospace" }, row.mapClass),
        svgEl("rect", { x, y: yCenter - 10, width: Math.max(barWidth, 0.5), height: 20, rx: 5, fill, opacity: "0.9" }),
        svgEl("text", { x: row.mean >= 0 ? x + barWidth + 7 : x - 7, y: yCenter + 4, fill: "#d8e8f2", "font-size": "11", "font-family": "monospace", "text-anchor": row.mean >= 0 ? "start" : "end" }, A.formatNumber(row.mean, 3)),
      );
    });
    return el("div", { class: "chart" }, svg);
  }

  function heatmapCellClass(mean, maxAbs) {
    const ratio = Math.max(-1, Math.min(1, mean / (maxAbs || 1)));
    const alpha = 0.16 + 0.74 * Math.abs(ratio);
    const rgb = ratio >= 0 ? "255,123,123" : "73,211,194";
    return {
      background: `rgba(${rgb},${alpha.toFixed(3)})`,
      color: Math.abs(ratio) > 0.62 ? "#04121b" : "#e7f2f8",
    };
  }

  function renderHeatmap(grid) {
    if (!grid.cells.length) {
      return el("div", { class: "notice", text: "Không có cell nào cho bộ lọc này." });
    }
    const lookup = new Map(grid.cells.map((cell) => [`${cell.srcLayer}|${cell.dstLayer}`, cell]));
    const maxAbs = Math.max(...grid.cells.map((cell) => Math.abs(cell.mean)), 1e-9);
    const table = el("table", { class: "heatmap" });
    const header = el("tr", {}, [el("th", { class: "axis", text: "src \\ dst" })]);
    for (const dst of grid.dstLayers) {
      header.append(el("th", { class: "axis", text: `dst L${dst}` }));
    }
    table.append(header);
    for (const src of grid.srcLayers) {
      const row = el("tr", {}, [el("th", { class: "axis", text: `src L${src}` })]);
      for (const dst of grid.dstLayers) {
        const cell = lookup.get(`${src}|${dst}`);
        if (!cell) {
          row.append(el("td", {}, [el("div", { class: "heat-cell missing", text: "—" })]));
          continue;
        }
        const colors = heatmapCellClass(cell.mean, maxAbs);
        row.append(el("td", {}, [
          el("div", {
            class: "heat-cell",
            title: `src L${src} → dst L${dst}: mean Δsym=${A.formatNumber(cell.mean, 4)} [${A.formatNumber(cell.min, 4)}, ${A.formatNumber(cell.max, 4)}], n=${cell.count}`,
            style: colors,
            text: A.formatNumber(cell.mean, 3),
          }),
        ]));
      }
      table.append(row);
    }
    return el("div", { class: "table-wrap" }, table);
  }

  function gatePanel() {
    if (!state.gate) {
      return card(
        "Freeze gate",
        el("div", { class: "notice warn", text: "Freeze gate chưa được nạp. Không suy ra freeze_ready từ pilot report; hãy nạp relay_atlas_freeze_gate.json để xem blockers." }),
      );
    }
    const check = state.gateCheck;
    if (!check || !check.ok) {
      return card("Freeze gate", errorList(check ? check.errors : ["invalid gate"], "Freeze gate artifact không hợp lệ"));
    }
    const tone = check.freezeReady ? "good" : "danger";
    const statusText = check.freezeReady ? "freeze_ready: true" : "freeze_ready: false — FROZEN BLOCKED";
    const crossCheck = state.reportCheck && state.reportCheck.ok
      ? A.crossCheckGateReport(state.report, state.gate)
      : null;
    return card(
      "Freeze gate (metadata only)",
      el("div", { class: "stack" }, [
        el("div", { class: "badge-row" }, [
          pill(statusText, tone),
          pill(`eligible ${check.eligibleCount ?? "—"} / min ${check.minimumEligibleForFreeze ?? "—"}`, "neutral"),
          pill("metadata_only: true", "neutral"),
          crossCheck ? pill(crossCheck.ok ? "report/gate cross-check OK" : "report/gate mismatch", crossCheck.ok ? "good" : "danger") : null,
        ]),
        crossCheck && !crossCheck.ok
          ? el("div", { class: "notice danger", text: `Cross-check lỗi: ${crossCheck.errors.join(" · ")}` })
          : null,
        check.blockers.length
          ? el("div", { class: "blocker-list" }, check.blockers.map((code) => el("span", { class: "blocker-code", text: code })))
          : el("div", { class: "notice", text: "Không có blocker metadata. Lưu ý: gate chỉ kiểm tra metadata, không tự động preregister hay mở hidden split." }),
        check.note ? el("p", { class: "muted", text: check.note }) : null,
      ]),
      "Freeze chỉ dựa trên metadata; không mở hidden split.",
    );
  }

  function renderReport(report, summary) {
    const stack = el("div", { class: "stack" });
    const warnings = state.reportCheck.warnings || [];
    const pairPrediction = report.metrics.pair_prediction || {};
    const heldoutCount = pairPrediction.heldout_pair_count ?? "—";
    const gate = state.gateCheck && state.gateCheck.ok ? state.gateCheck : null;

    stack.append(el("section", { class: "card" }, [
      el("div", { class: "badge-row" }, [
        pill("pilot / development_exploratory", "warn"),
        pill("confirmatory_claim: false", "neutral"),
        pill(`source ${summary.sourceCommit || "—"}`, "neutral"),
        pill(summary.evidenceClass || "evidence class —", "neutral"),
      ]),
      el("div", { class: "kpi-grid" }, [
        kpi("Eligible families", summary.familyCount, summary.eligibleFamilies.join(", ") || "—", summary.familyCount < 3 ? "warn" : ""),
        kpi("Rows", summary.rowCount, `${summary.directions.length} direction(s)`),
        kpi("Seeds", summary.seedCount, summary.seeds.join(", ") || "—"),
        kpi("Held-out pairs", heldoutCount, pairPrediction.train_pair_count !== undefined ? `fit pairs: ${pairPrediction.train_pair_count}` : "prediction split"),
        kpi("Prediction MAE", A.formatNumber(summary.prediction.mae), `constant baseline ${A.formatNumber(summary.prediction.constantBaselineMae)}`),
        kpi("Spearman ρ", A.formatNumber(summary.prediction.spearmanRho), summary.prediction.maeImprovementVsConstant !== null ? `ΔMAE vs constant ${A.formatNumber(summary.prediction.maeImprovementVsConstant, 4)} nats` : "rank correlation"),
        kpi("Freeze gate", gate ? (gate.freezeReady ? "READY" : "BLOCKED") : "UNKNOWN", gate ? `${gate.blockers.length} blocker(s)` : "gate chưa nạp", gate ? (gate.freezeReady ? "good" : "danger") : "warn"),
      ]),
      warnings.length
        ? el("div", { class: "notice warn mt-12" }, [
            el("strong", { text: "Cảnh báo schema: " }),
            warnings.join(" · "),
          ])
        : null,
    ]));

    stack.append(card(
      "Held-out pair prediction & uncertainty",
      el("div", { class: "stack" }, [
        el("div", { class: "kpi-grid" }, [
          kpi("MAE", A.formatNumber(summary.prediction.mae), "held-out pair observations"),
          kpi("Constant baseline MAE", A.formatNumber(summary.prediction.constantBaselineMae), "mean predictor baseline"),
          kpi("ΔMAE vs constant", A.formatNumber(summary.prediction.maeImprovementVsConstant, 4), "nats (constant − model; positive = better)"),
          kpi("Spearman ρ", A.formatNumber(summary.prediction.spearmanRho), "rank ordering"),
          kpi("Bootstrap 95% MAE", `[${A.formatNumber(summary.bootstrapMaeLow)}, ${A.formatNumber(summary.bootstrapMaeHigh)}]`, "descriptive across seeds"),
          kpi("Bootstrap 95% ρ", `[${A.formatNumber(summary.bootstrapRhoLow)}, ${A.formatNumber(summary.bootstrapRhoHigh)}]`, "descriptive across seeds"),
        ]),
        el("div", { class: "notice", text: "Bootstrap intervals are descriptive summaries over development held-out pair groups, not confirmatory inference. H1 thresholds are not calibrated or frozen here." }),
      ]),
      `n=${summary.prediction.n ?? "—"} · development only`,
    ));

    const spread = A.seedSpreadByMapClass(report);
    if (spread.length) {
      stack.append(card(
        "Seed spread (declared per-cell ranges)",
        el("div", { class: "table-wrap" }, el("table", {}, [
          el("thead", {}, [el("tr", {}, [
            el("th", { text: "Map class" }),
            el("th", { class: "num", text: "cells" }),
            el("th", { class: "num", text: "mean seed spread" }),
            el("th", { class: "num", text: "max seed spread" }),
          ])]),
          el("tbody", {}, spread.map((item) => el("tr", {}, [
            el("td", { class: "mono", text: item.mapClass }),
            el("td", { class: "num", text: item.cells }),
            el("td", { class: "num", text: A.formatNumber(item.meanSpread, 4) }),
            el("td", { class: "num", text: A.formatNumber(item.maxSpread, 4) }),
          ]))),
        ])),
        "Spread được lấy từ uncertainties.per_cell_seed_ranges của report; không tự ước lượng lại.",
      ));
    }

    if (state.compareReport) {
      if (!state.compareCheck || !state.compareCheck.ok) {
        stack.append(errorList(state.compareCheck ? state.compareCheck.errors : ["report so sánh chưa kiểm tra"], "Report so sánh bị chặn"));
      } else {
        const comparison = A.compareReports(report, state.compareReport);
        if (!comparison.ok) {
          stack.append(errorList(comparison.errors, "Không thể so sánh report"));
        } else {
          const d = comparison.predictionDelta;
          stack.append(card(
            "So sánh với report đã nạp",
            el("div", { class: "stack" }, [
              el("div", { class: "kpi-grid" }, [
                kpi("Δ MAE (candidate − base)", A.formatNumber(d.mae, 4), "âm = tốt hơn"),
                kpi("Δ Spearman ρ", A.formatNumber(d.spearmanRho, 3), "candidate − base"),
                kpi("Δ ΔMAE-vs-constant", A.formatNumber(d.maeImprovementVsConstant, 4), "candidate − base"),
                kpi("Δ rows", comparison.rowCountDelta, "candidate − base"),
              ]),
              el("div", { class: "table-wrap" }, el("table", {}, [
                el("thead", {}, [el("tr", {}, [
                  el("th", { text: "Map class" }),
                  el("th", { class: "num", text: "base mean" }),
                  el("th", { class: "num", text: "candidate mean" }),
                  el("th", { class: "num", text: "delta" }),
                ])]),
                el("tbody", {}, comparison.mapClassDelta.map((item) => el("tr", {}, [
                  el("td", { class: "mono", text: item.mapClass }),
                  el("td", { class: "num", text: A.formatNumber(item.baseMean, 4) }),
                  el("td", { class: "num", text: A.formatNumber(item.candidateMean, 4) }),
                  el("td", { class: "num", text: A.formatNumber(item.delta, 4) }),
                ]))),
              ])),
            ]),
            "Cả hai report đều phải vượt qua validation fail-closed.",
          ));
        }
      }
    }

    const controlsTable = el("table", {}, [
      el("thead", {}, [el("tr", {}, [
        el("th", { text: "Control" }),
        el("th", { class: "num", text: "n" }),
        el("th", { class: "num", text: "mean target logP" }),
        el("th", { class: "num", text: "mean margin" }),
      ])]),
      el("tbody", {}, summary.controls.map((row) => el("tr", {}, [
        el("td", { class: "mono", text: row.name }),
        el("td", { class: "num", text: row.n ?? "—" }),
        el("td", { class: "num", text: A.formatNumber(row.meanTargetLogprob) }),
        el("td", { class: "num", text: A.formatNumber(row.meanMargin) }),
      ]))),
    ]);
    stack.append(card(
      "Controls",
      summary.controls.length ? el("div", { class: "table-wrap" }, controlsTable) : el("div", { class: "notice", text: "Không có controls trong report." }),
      "Descriptive means only; labels follow report metadata.",
    ));

    const directionSelect = el("select", {
      id: "direction-select",
      onchange: (event) => {
        state.direction = event.target.value;
        render();
      },
    }, summary.directions.map((direction) => el("option", {
      value: direction,
      text: direction,
      selected: direction === state.direction ? "selected" : undefined,
    })));
    const mapSelect = el("select", {
      id: "map-class-select",
      onchange: (event) => {
        state.mapClass = event.target.value;
        render();
      },
    }, summary.mapClasses.map((mapClass) => el("option", {
      value: mapClass,
      text: mapClass,
      selected: mapClass === state.mapClass ? "selected" : undefined,
    })));

    const rows = report.metrics.rows;
    const bars = A.mapClassSummary(rows, { direction: state.direction });
    const grid = A.aggregateCells(rows, { direction: state.direction, mapClass: state.mapClass });
    stack.append(card(
      "Layer grid & map-class atlas",
      el("div", {}, [
        el("div", { class: "controls-row" }, [
          el("label", { class: "control-label" }, ["Direction ", directionSelect]),
          el("label", { class: "control-label" }, ["Map class ", mapSelect]),
          pill(`mean across ${summary.seedCount} seeds`, "neutral"),
        ]),
        el("div", { class: "two-col" }, [
          el("div", {}, [
            el("h3", { text: "Mean observed Δsym by map class" }),
            renderBarChart(bars),
          ]),
          el("div", {}, [
            el("h3", { text: `Layer grid · ${state.mapClass || "—"} · ${state.direction || "—"}` }),
            renderHeatmap(grid),
          ]),
        ]),
      ]),
      "Cell màu = mean observed_delta_sym; hover để xem min/max/n.",
    ));

    stack.append(gatePanel());

    stack.append(el("div", { class: "two-col" }, [
      card(
        "Deviations (recorded honestly)",
        summary.deviations.length
          ? el("ul", { class: "list-clean" }, summary.deviations.map((item) => el("li", { text: item })))
          : el("p", { class: "muted", text: "Không có deviations được ghi." }),
      ),
      card(
        "Limits & non-claims",
        summary.limits.length
          ? el("ul", { class: "list-clean" }, summary.limits.map((item) => el("li", { text: item })))
          : el("p", { class: "muted", text: "Không có limits được ghi." }),
      ),
    ]));

    const artifactRows = Object.entries(summary.artifacts)
      .filter(([, value]) => typeof value === "string")
      .map(([key, value]) => el("tr", {}, [
        el("td", { class: "mono", text: key }),
        el("td", { class: "hash", text: value }),
      ]));
    stack.append(card(
      "Artifact hashes",
      artifactRows.length
        ? el("div", { class: "table-wrap" }, el("table", {}, [
            el("thead", {}, [el("tr", {}, [el("th", { text: "Field" }), el("th", { text: "Value" })])]),
            el("tbody", {}, artifactRows),
          ]))
        : el("div", { class: "notice", text: "Không có artifact hash dạng chuỗi trong report." }),
      "Dùng để đối chiếu report với artifact gốc trên máy.",
    ));

    return stack;
  }

  function render() {
    const root = byId("app-root");
    if (!root) return;
    clear(root);

    if (!state.report && !state.reportCheck) {
      root.append(card(
        "Chưa có report",
        el("div", {}, [
          el("p", { class: "muted", text: "Nạp relay_atlas_pilot_report.json để xem scope, controls, layer grid, prediction và giới hạn của pilot." }),
          el("p", { class: "muted", text: "App không hiển thị số liệu mẫu, không upload dữ liệu và không gọi mạng." }),
        ]),
      ));
      if (state.gate || state.gateCheck) root.append(gatePanel());
      return;
    }

    if (!state.reportCheck || !state.reportCheck.ok) {
      const errors = state.reportCheck ? state.reportCheck.errors : ["report chưa được kiểm tra"];
      root.append(errorList(errors, "Pilot report bị chặn (fail closed)"));
      if (state.gate || state.gateCheck) root.append(gatePanel());
      return;
    }

    root.append(renderReport(state.report, state.summary));
  }

  function init() {
    const reportInput = byId("report-file");
    const gateInput = byId("gate-file");
    const compareInput = byId("compare-file");
    const bundledButton = byId("load-bundled-button");
    const clearButton = byId("clear-button");
    if (reportInput) {
      reportInput.addEventListener("change", (event) => {
        const file = event.target.files && event.target.files[0];
        loadReportFile(file);
      });
    }
    if (gateInput) {
      gateInput.addEventListener("change", (event) => {
        const file = event.target.files && event.target.files[0];
        loadGateFile(file);
      });
    }
    if (compareInput) {
      compareInput.addEventListener("change", (event) => {
        const file = event.target.files && event.target.files[0];
        loadCompareFile(file);
      });
    }
    if (bundledButton) {
      bundledButton.addEventListener("click", loadBundledArtifacts);
    }
    if (clearButton) {
      clearButton.addEventListener("click", () => {
        state.report = null;
        state.reportCheck = null;
        state.summary = null;
        state.compareReport = null;
        state.compareCheck = null;
        state.gate = null;
        state.gateCheck = null;
        state.direction = null;
        state.mapClass = null;
        if (reportInput) reportInput.value = "";
        if (gateInput) gateInput.value = "";
        if (compareInput) compareInput.value = "";
        setStatus("Đã xóa dữ liệu đã nạp.", "");
        render();
      });
    }
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
