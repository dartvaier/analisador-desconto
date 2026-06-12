(function () {
  const state = {
    fileName: "",
    lines: [],
    items: [],
    sessions: [],
    gaps: [],
    meta: {},
    reference: "month",
  };

  const els = {
    pdfInput: document.querySelector("#pdfInput"),
    dropZone: document.querySelector("#dropZone"),
    selectedFile: document.querySelector("#selectedFile"),
    detectedClient: document.querySelector("#detectedClient"),
    fileStatus: document.querySelector("#fileStatus"),
    monthlyValue: document.querySelector("#monthlyValue"),
    periodStart: document.querySelector("#periodStart"),
    periodEnd: document.querySelector("#periodEnd"),
    segments: Array.from(document.querySelectorAll(".segment")),
    discountValue: document.querySelector("#discountValue"),
    discountHint: document.querySelector("#discountHint"),
    downtimeValue: document.querySelector("#downtimeValue"),
    downtimeHint: document.querySelector("#downtimeHint"),
    availabilityValue: document.querySelector("#availabilityValue"),
    connectedValue: document.querySelector("#connectedValue"),
    trafficValue: document.querySelector("#trafficValue"),
    trafficHint: document.querySelector("#trafficHint"),
    timeline: document.querySelector("#timeline"),
    emptyGaps: document.querySelector("#emptyGaps"),
    gapList: document.querySelector("#gapList"),
    sessionsBody: document.querySelector("#sessionsBody"),
    copySummary: document.querySelector("#copySummary"),
    downloadCsv: document.querySelector("#downloadCsv"),
    toast: document.querySelector("#toast"),
  };

  document.addEventListener("DOMContentLoaded", () => {
    if (window.pdfjsLib) {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    wireEvents();
    updateAll();
    refreshIcons();
  });

  function wireEvents() {
    els.pdfInput.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) handleFile(file);
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      els.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        els.dropZone.classList.add("is-dragging");
      });
    });

    ["dragleave", "drop"].forEach((eventName) => {
      els.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        els.dropZone.classList.remove("is-dragging");
      });
    });

    els.dropZone.addEventListener("drop", (event) => {
      const file = event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    els.monthlyValue.addEventListener("focus", () => {
      if (parseCurrency(els.monthlyValue.value) === 0) els.monthlyValue.select();
    });

    els.monthlyValue.addEventListener("blur", () => {
      els.monthlyValue.value = formatCurrency(parseCurrency(els.monthlyValue.value));
      updateAll();
    });

    els.monthlyValue.addEventListener("input", updateAll);
    els.periodStart.addEventListener("change", updateAll);
    els.periodEnd.addEventListener("change", updateAll);

    els.segments.forEach((button) => {
      button.addEventListener("click", () => {
        state.reference = button.dataset.reference;
        els.segments.forEach((item) => item.classList.toggle("is-active", item === button));
        updateAll();
      });
    });

    els.copySummary.addEventListener("click", copySummary);
    els.downloadCsv.addEventListener("click", downloadCsv);
  }

  async function handleFile(file) {
    if (!window.pdfjsLib) {
      showToast("PDF.js não carregou. Verifique a conexão.");
      return;
    }

    state.fileName = file.name;
    setStatus("Lendo PDF", "loader-circle");
    els.selectedFile.textContent = file.name;

    try {
      const parsed = await readPdf(file);
      state.items = parsed.items;
      state.lines = groupLines(parsed.items);
      state.meta = parseMeta(state.lines);
      state.sessions = parseSessions(parsed.items);
      applyDetectedPeriod();
      renderDetectedMeta();
      updateAll();
      setStatus(`${state.sessions.length} sessões`, "check-circle-2");
      showToast("Relatório processado.");
    } catch (error) {
      console.error(error);
      setStatus("Erro no PDF", "circle-alert");
      showToast("Não consegui ler esse PDF.");
    } finally {
      refreshIcons();
    }
  }

  async function readPdf(file) {
    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjsLib.getDocument({ data, disableWorker: true });
    const pdf = await loadingTask.promise;
    const items = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent({ includeMarkedContent: false });
      content.items.forEach((item, order) => {
        const str = normalizeSpaces(item.str);
        if (!str) return;
        items.push({
          str,
          page: pageNumber,
          order,
          x: item.transform[4],
          y: item.transform[5],
        });
      });
    }

    return { items };
  }

  function groupLines(items) {
    const sorted = [...items].sort((a, b) => {
      if (a.page !== b.page) return a.page - b.page;
      if (Math.abs(a.y - b.y) > 2) return b.y - a.y;
      return a.x - b.x;
    });
    const lines = [];

    sorted.forEach((item) => {
      const current = lines[lines.length - 1];
      if (!current || current.page !== item.page || Math.abs(current.y - item.y) > 2.5) {
        lines.push({ page: item.page, y: item.y, items: [item] });
      } else {
        current.items.push(item);
      }
    });

    return lines.map((line) =>
      line.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    );
  }

  function parseMeta(lines) {
    const text = lines.join("\n");
    const dateMatches = [...text.matchAll(/\b\d{2}\/\d{2}\/\d{4}\b/g)].map((match) => match[0]);
    const reportMatch = text.match(/Data do Relat[oó]rio:\s*(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2})/i);
    const filterLine = lines.find((line) => line.includes("|") && /\d{2}\/\d{2}\/\d{4}/.test(line));
    const filterParts = filterLine ? filterLine.split("|").map((part) => part.trim()) : [];
    const filterDates = filterParts.filter((part) => /^\d{2}\/\d{2}\/\d{4}$/.test(part));
    const login = filterParts.find((part) => part.includes("@")) || "";
    const company = lines.find((line) => /LTDA|ME|EIRELI|S\.A\./i.test(line)) || "";

    return {
      company,
      login,
      filterStart: filterDates[0] ? parseBrDateOnly(filterDates[0], "start") : parseBrDateOnly(dateMatches[0], "start"),
      filterEnd: filterDates[1] ? parseBrDateOnly(filterDates[1], "end") : null,
      reportDate: reportMatch ? parseBrDateTime(reportMatch[1]) : null,
      generatedAtText: reportMatch ? reportMatch[1] : "",
    };
  }

  function parseSessions(items) {
    const dateTimeRegex = /^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2}$/;
    const starts = items.filter((item) => dateTimeRegex.test(item.str) && item.x >= 405 && item.x <= 455);
    const sessions = [];

    starts.forEach((startItem) => {
      const row = items.filter(
        (item) => item.page === startItem.page && Math.abs(item.y - startItem.y) <= 2.5
      );
      const continuation = items.filter(
        (item) =>
          item.page === startItem.page &&
          item.y < startItem.y - 4 &&
          item.y > startItem.y - 14 &&
          item.x < 330
      );
      const endItem = row
        .filter((item) => dateTimeRegex.test(item.str) && item.x > startItem.x + 35)
        .sort((a, b) => a.x - b.x)[0];

      if (!endItem) return;

      const durationItem = row.find((item) => parseDuration(item.str) !== null);
      const uploadItem = row.find((item) => item.x >= 640 && item.x < 710 && parseBytes(item.str) !== null);
      const downloadItem = row.find((item) => item.x >= 710 && item.x < 760 && parseBytes(item.str) !== null);
      const reason = row
        .filter((item) => item.x >= 755)
        .map((item) => item.str)
        .join(" ")
        .trim();
      const login = [
        ...row.filter((item) => item.x < 95).map((item) => item.str),
        ...continuation.filter((item) => item.x < 95).map((item) => item.str),
      ]
        .join("")
        .trim();
      const ip = (row.find((item) => item.x >= 90 && item.x < 170 && /[0-9a-f:.]/i.test(item.str)) || {}).str || "";

      const start = parseBrDateTime(startItem.str);
      const end = parseBrDateTime(endItem.str);
      const secondsFromDates = start && end ? Math.max(0, (end - start) / 1000) : 0;
      const secondsFromDuration = durationItem ? parseDuration(durationItem.str) : 0;

      sessions.push({
        login,
        ip,
        start,
        end,
        durationText: durationItem ? durationItem.str : formatDuration(secondsFromDates),
        seconds: secondsFromDates || secondsFromDuration,
        uploadBytes: uploadItem ? parseBytes(uploadItem.str) : 0,
        downloadBytes: downloadItem ? parseBytes(downloadItem.str) : 0,
        uploadText: uploadItem ? uploadItem.str : "0 B",
        downloadText: downloadItem ? downloadItem.str : "0 B",
        reason: reason || "-",
      });
    });

    return sessions.sort((a, b) => a.start - b.start);
  }

  function applyDetectedPeriod() {
    if (!state.meta.filterStart) return;

    const start = state.meta.filterStart;
    let end = state.meta.filterEnd;
    if (state.meta.filterEnd && state.meta.reportDate && sameDate(state.meta.filterEnd, state.meta.reportDate)) {
      end = state.meta.reportDate;
    }

    if (!end && state.sessions.length) {
      end = state.sessions[state.sessions.length - 1].end;
    }

    els.periodStart.value = toDateTimeLocal(start);
    if (end) els.periodEnd.value = toDateTimeLocal(end);
  }

  function renderDetectedMeta() {
    const parts = [];
    if (state.meta.login) parts.push(state.meta.login);
    if (state.meta.company) parts.push(state.meta.company);
    els.detectedClient.textContent = parts.join(" · ") || "Relatório de conexões detalhado";
  }

  function updateAll() {
    const period = getPeriod();
    const metrics = calculateMetrics(period);
    renderMetrics(metrics, period);
    renderTimeline(metrics, period);
    renderGaps(metrics.gaps);
    renderSessions();
    refreshIcons();
  }

  function getPeriod() {
    return {
      start: parseDateTimeLocal(els.periodStart.value),
      end: parseDateTimeLocal(els.periodEnd.value),
    };
  }

  function calculateMetrics(period) {
    const monthlyValue = parseCurrency(els.monthlyValue.value);
    const sessions = state.sessions.filter((session) => session.start && session.end);
    const totalSeconds =
      period.start && period.end && period.end > period.start ? Math.max(0, (period.end - period.start) / 1000) : 0;
    const intervals = mergeIntervals(
      sessions
        .map((session) => ({
          start: clampDate(session.start, period.start, period.end),
          end: clampDate(session.end, period.start, period.end),
        }))
        .filter((interval) => interval.start && interval.end && interval.end > interval.start)
    );
    const connectedSeconds = intervals.reduce((sum, interval) => sum + (interval.end - interval.start) / 1000, 0);
    const downtimeSeconds = Math.max(0, totalSeconds - connectedSeconds);
    const gaps = buildGaps(intervals, period);
    const referenceSeconds = getReferenceSeconds(period, totalSeconds);
    const discount = referenceSeconds > 0 ? monthlyValue * (downtimeSeconds / referenceSeconds) : 0;
    const downloadBytes = sessions.reduce((sum, session) => sum + session.downloadBytes, 0);
    const uploadBytes = sessions.reduce((sum, session) => sum + session.uploadBytes, 0);

    state.gaps = gaps;

    return {
      monthlyValue,
      totalSeconds,
      connectedSeconds,
      downtimeSeconds,
      availability: totalSeconds > 0 ? connectedSeconds / totalSeconds : 0,
      gaps,
      intervals,
      discount,
      referenceSeconds,
      downloadBytes,
      uploadBytes,
    };
  }

  function getReferenceSeconds(period, totalSeconds) {
    if (state.reference === "period") return totalSeconds;
    if (!period.start) return 0;
    const year = period.start.getFullYear();
    const month = period.start.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    return days * 24 * 60 * 60;
  }

  function renderMetrics(metrics) {
    els.discountValue.textContent = formatCurrency(metrics.discount);
    els.discountHint.textContent =
      state.reference === "month"
        ? `Base mensal: ${formatDuration(metrics.referenceSeconds)}`
        : `Base do período: ${formatDuration(metrics.referenceSeconds)}`;
    els.downtimeValue.textContent = formatDuration(metrics.downtimeSeconds);
    els.downtimeHint.textContent = `${metrics.gaps.length} ocorrência${metrics.gaps.length === 1 ? "" : "s"}`;
    els.availabilityValue.textContent = formatPercent(metrics.availability);
    els.connectedValue.textContent = `Conectado: ${formatDuration(metrics.connectedSeconds)}`;
    els.trafficValue.textContent = formatBytes(metrics.downloadBytes);
    els.trafficHint.textContent = `Upload: ${formatBytes(metrics.uploadBytes)}`;
  }

  function renderTimeline(metrics, period) {
    els.timeline.innerHTML = "";

    if (!period.start || !period.end || period.end <= period.start) {
      els.timeline.innerHTML = '<div class="timeline-empty">Período não definido</div>';
      return;
    }

    const pieces = [];
    let cursor = period.start;

    metrics.intervals.forEach((interval) => {
      if (interval.start > cursor) {
        pieces.push({ type: "off", start: cursor, end: interval.start });
      }
      pieces.push({ type: "on", start: interval.start, end: interval.end });
      cursor = interval.end;
    });

    if (cursor < period.end) {
      pieces.push({ type: "off", start: cursor, end: period.end });
    }

    if (!pieces.length) {
      pieces.push({ type: "off", start: period.start, end: period.end });
    }

    const totalMs = period.end - period.start;
    pieces.forEach((piece) => {
      const div = document.createElement("div");
      const percent = Math.max(0.2, ((piece.end - piece.start) / totalMs) * 100);
      div.className = `timeline-segment ${piece.type}`;
      div.style.width = `${percent}%`;
      div.title = `${piece.type === "on" ? "Conectado" : "Sem conexão"}: ${formatDateTime(piece.start)} a ${formatDateTime(piece.end)}`;
      els.timeline.appendChild(div);
    });
  }

  function renderGaps(gaps) {
    els.gapList.innerHTML = "";
    els.emptyGaps.classList.toggle("is-hidden", gaps.length > 0);

    gaps
      .sort((a, b) => b.seconds - a.seconds)
      .forEach((gap) => {
        const li = document.createElement("li");
        const strong = document.createElement("strong");
        const span = document.createElement("span");
        strong.textContent = formatDuration(gap.seconds);
        span.textContent = `${formatDateTime(gap.start)} até ${formatDateTime(gap.end)}`;
        li.append(strong, span);
        els.gapList.appendChild(li);
      });
  }

  function renderSessions() {
    els.sessionsBody.innerHTML = "";

    if (!state.sessions.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "placeholder";
      td.textContent = "Carregue um PDF para começar.";
      tr.appendChild(td);
      els.sessionsBody.appendChild(tr);
      return;
    }

    state.sessions.forEach((session) => {
      const tr = document.createElement("tr");
      [
        formatDateTime(session.start),
        formatDateTime(session.end),
        formatDuration(session.seconds),
        session.ip || "-",
        session.uploadText,
        session.downloadText,
        session.reason,
      ].forEach((value) => {
        const td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      els.sessionsBody.appendChild(tr);
    });
  }

  async function copySummary() {
    const period = getPeriod();
    const metrics = calculateMetrics(period);
    const summary = [
      "Resumo de desconto de conexão",
      `Arquivo: ${state.fileName || "-"}`,
      `Cliente/login: ${state.meta.login || "-"}`,
      `Período: ${formatDateTime(period.start)} até ${formatDateTime(period.end)}`,
      `Tempo conectado: ${formatDuration(metrics.connectedSeconds)}`,
      `Tempo sem conexão: ${formatDuration(metrics.downtimeSeconds)}`,
      `Disponibilidade: ${formatPercent(metrics.availability)}`,
      `Valor mensal: ${formatCurrency(metrics.monthlyValue)}`,
      `Desconto estimado: ${formatCurrency(metrics.discount)}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(summary);
      showToast("Resumo copiado.");
    } catch (error) {
      console.error(error);
      showToast("Não consegui copiar.");
    }
  }

  function downloadCsv() {
    if (!state.sessions.length) {
      showToast("Nenhuma sessão para exportar.");
      return;
    }

    const rows = [
      ["Inicio", "Fim", "Duracao", "IP", "Upload", "Download", "Motivo"],
      ...state.sessions.map((session) => [
        formatDateTime(session.start),
        formatDateTime(session.end),
        formatDuration(session.seconds),
        session.ip,
        session.uploadText,
        session.downloadText,
        session.reason,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "conexoes-desconto.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function buildGaps(intervals, period) {
    if (!period.start || !period.end || period.end <= period.start) return [];
    const gaps = [];
    let cursor = period.start;

    intervals.forEach((interval) => {
      if (interval.start > cursor) {
        gaps.push({ start: cursor, end: interval.start, seconds: (interval.start - cursor) / 1000 });
      }
      cursor = interval.end > cursor ? interval.end : cursor;
    });

    if (cursor < period.end) {
      gaps.push({ start: cursor, end: period.end, seconds: (period.end - cursor) / 1000 });
    }

    return gaps.filter((gap) => gap.seconds > 0);
  }

  function mergeIntervals(intervals) {
    const sorted = intervals.sort((a, b) => a.start - b.start);
    const merged = [];

    sorted.forEach((interval) => {
      const last = merged[merged.length - 1];
      if (!last || interval.start > last.end) {
        merged.push({ ...interval });
      } else if (interval.end > last.end) {
        last.end = interval.end;
      }
    });

    return merged;
  }

  function clampDate(value, min, max) {
    if (!value || !min || !max) return null;
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  function parseDuration(value) {
    const match = normalizeSpaces(value).match(/^(\d+)m\s+(\d+)d\s+(\d+)h\s+(\d+)m\s+(\d+)s$/i);
    if (!match) return null;
    const [, months, days, hours, minutes, seconds] = match.map(Number);
    return (((months * 30 + days) * 24 + hours) * 60 + minutes) * 60 + seconds;
  }

  function parseBytes(value) {
    const match = normalizeSpaces(value).match(/^([\d.,]+)\s*(B|KB|MB|GB|TB)$/i);
    if (!match) return null;
    const number = parseLocaleNumber(match[1]);
    const unit = match[2].toUpperCase();
    const power = { B: 0, KB: 1, MB: 2, GB: 3, TB: 4 }[unit];
    return number * Math.pow(1024, power);
  }

  function parseCurrency(value) {
    const cleaned = String(value || "").replace(/[^\d,.-]/g, "");
    return parseLocaleNumber(cleaned);
  }

  function parseLocaleNumber(value) {
    const raw = String(value || "").trim();
    if (!raw) return 0;
    const hasComma = raw.includes(",");
    const hasDot = raw.includes(".");
    let normalized = raw;

    if (hasComma && hasDot) {
      normalized = raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "");
    } else if (hasComma) {
      normalized = raw.replace(",", ".");
    }

    const number = Number(normalized);
    return Number.isFinite(number) ? number : 0;
  }

  function parseBrDateOnly(value, boundary) {
    if (!value) return null;
    const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return null;
    const [, day, month, year] = match.map(Number);
    return boundary === "end"
      ? new Date(year, month - 1, day, 23, 59, 59)
      : new Date(year, month - 1, day, 0, 0, 0);
  }

  function parseBrDateTime(value) {
    const match = String(value || "").match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
    if (!match) return null;
    const [, day, month, year, hour, minute, second] = match.map(Number);
    return new Date(year, month - 1, day, hour, minute, second);
  }

  function parseDateTimeLocal(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function sameDate(a, b) {
    return (
      a &&
      b &&
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function toDateTimeLocal(date) {
    if (!date) return "";
    const pad = (number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function formatDateTime(date) {
    if (!date) return "-";
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date);
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(value || 0);
  }

  function formatPercent(value) {
    return new Intl.NumberFormat("pt-BR", {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0);
  }

  function formatDuration(totalSeconds) {
    let remaining = Math.max(0, Math.round(totalSeconds || 0));
    const days = Math.floor(remaining / 86400);
    remaining %= 86400;
    const hours = Math.floor(remaining / 3600);
    remaining %= 3600;
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    const parts = [];

    if (days) parts.push(`${days}d`);
    if (hours || days) parts.push(`${hours}h`);
    if (minutes || hours || days) parts.push(`${minutes}min`);
    parts.push(`${seconds}s`);

    return parts.join(" ");
  }

  function formatBytes(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = Math.max(0, bytes || 0);
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    const digits = unit === 0 ? 0 : value >= 10 ? 1 : 2;
    return `${value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${units[unit]}`;
  }

  function normalizeSpaces(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function csvCell(value) {
    return `"${String(value || "").replace(/"/g, '""')}"`;
  }

  function setStatus(text, icon) {
    els.fileStatus.innerHTML = `<i data-lucide="${icon}"></i><span>${text}</span>`;
    refreshIcons();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => els.toast.classList.remove("is-visible"), 2200);
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }
})();
