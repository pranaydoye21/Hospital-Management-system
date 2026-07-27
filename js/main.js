(function () {
  const STORE = "smartQueueData";
  const AUTH = "smartQueueAdmin";
  const DEPTS = ["General", "Admission", "Accounts", "Library"];
  const AVG_MINUTES = 3;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function readData() {
    const raw = localStorage.getItem(STORE);
    if (raw) return JSON.parse(raw);
    const data = {
      sequence: { General: 104, Admission: 98, Accounts: 72, Library: 40 },
      currentIndex: -1,
      tokens: []
    };
    const seed = [
      ["A-98", "General", "Current", -50],
      ["A-99", "General", "Waiting", -45],
      ["A-100", "Admission", "Waiting", -42],
      ["A-101", "Accounts", "Waiting", -37],
      ["A-102", "Library", "Waiting", -35],
      ["A-103", "General", "Waiting", -31],
      ["A-104", "Admission", "Waiting", -24],
      ["G-88", "General", "Completed", -88],
      ["L-39", "Library", "Cancelled", -75]
    ];
    data.tokens = seed.map(([number, department, status, minutes], index) => ({
      id: Date.now() + index,
      number,
      department,
      status,
      createdAt: new Date(Date.now() + minutes * 60000).toISOString()
    }));
    data.currentIndex = 0;
    writeData(data);
    return data;
  }

  function writeData(data) {
    localStorage.setItem(STORE, JSON.stringify(data));
    window.dispatchEvent(new Event("queueDataChanged"));
  }

  function stats(data = readData()) {
    const today = new Date().toDateString();
    const todaysTokens = data.tokens.filter(token => new Date(token.createdAt).toDateString() === today);
    return {
      total: todaysTokens.length,
      waiting: data.tokens.filter(token => token.status === "Waiting").length,
      completed: data.tokens.filter(token => token.status === "Completed").length,
      cancelled: data.tokens.filter(token => token.status === "Cancelled").length,
      current: data.tokens.find(token => token.status === "Current") || null,
      next: data.tokens.find(token => token.status === "Waiting") || null
    };
  }

  function prefix(dept) {
    return { General: "A", Admission: "AD", Accounts: "AC", Library: "L" }[dept] || "Q";
  }

  function showToast(message) {
    let wrap = $(".toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "toast-wrap";
      document.body.appendChild(wrap);
    }
    const toast = document.createElement("div");
    toast.className = "app-toast";
    toast.textContent = message;
    wrap.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  function statusBadge(status) {
    const cls = {
      Waiting: "badge-waiting",
      Completed: "badge-completed",
      Current: "badge-current",
      Cancelled: "badge-cancelled"
    }[status] || "badge-waiting";
    return `<span class="badge-soft ${cls}">${status}</span>`;
  }

  function escapeHtml(value) {
    return String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function patientSummary(token) {
    if (!token.patient || !token.patient.name) return "Walk-in Patient";
    const age = token.patient.age ? `, ${token.patient.age} yrs` : "";
    const phone = token.patient.phone ? `<div class="metric-note">${escapeHtml(token.patient.phone)}</div>` : "";
    const reason = token.patient.reason ? `<div class="metric-note">${escapeHtml(token.patient.reason)}</div>` : "";
    return `<strong>${escapeHtml(token.patient.name)}${escapeHtml(age)}</strong>${phone}${reason}`;
  }

  function setText(id, value) {
    $$(`#${id}`).forEach(el => {
      el.textContent = value;
    });
  }

  function animateNumber(el, value) {
    if (!el) return;
    const target = Number(value) || 0;
    const start = Number(el.textContent) || 0;
    const duration = 500;
    const started = performance.now();
    function tick(now) {
      const p = Math.min((now - started) / duration, 1);
      el.textContent = Math.round(start + (target - start) * p);
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function updateMetrics() {
    const s = stats();
    const values = {
      todayTokens: s.total,
      waitingTokens: s.waiting,
      completedTokens: s.completed,
      cancelledTokens: s.cancelled,
      currentToken: s.current ? s.current.number : "--",
      nextToken: s.next ? s.next.number : "--",
      waitingCount: s.waiting,
      estimatedTime: `${s.waiting * AVG_MINUTES} Minutes`
    };
    Object.entries(values).forEach(([id, value]) => {
      $$(`#${id}`).forEach(el => {
        if (el.classList.contains("counter")) animateNumber(el, value);
        else el.textContent = value;
      });
    });
    const progress = $("#queueProgress");
    if (progress) {
      const active = s.waiting + (s.current ? 1 : 0);
      const pct = Math.min(100, Math.round((s.completed / Math.max(active + s.completed, 1)) * 100));
      progress.style.width = `${pct}%`;
      progress.setAttribute("aria-valuenow", pct);
    }
  }

  function generateToken(department, patient) {
    const data = readData();
    data.sequence[department] = (data.sequence[department] || 0) + 1;
    const token = {
      id: Date.now(),
      number: `${prefix(department)}-${data.sequence[department]}`,
      department,
      patient,
      status: "Waiting",
      createdAt: new Date().toISOString()
    };
    data.tokens.push(token);
    writeData(data);
    localStorage.setItem("smartQueueMyToken", token.number);
    return token;
  }

  function waitingPosition(number, data = readData()) {
    const waiting = data.tokens.filter(token => token.status === "Waiting");
    return waiting.findIndex(token => token.number.toUpperCase() === String(number).toUpperCase()) + 1;
  }

  function renderTable(selector, rows) {
    const body = $(selector);
    if (!body) return;
    body.innerHTML = rows.length ? rows.map(token => `
      <tr>
        <td><strong>${token.number}</strong></td>
        <td>${patientSummary(token)}</td>
        <td>${token.department}</td>
        <td>${statusBadge(token.status)}</td>
        <td>${new Date(token.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td>
      </tr>
    `).join("") : `<tr><td colspan="5"><div class="empty-state">No queue records found.</div></td></tr>`;
  }

  function refreshTables() {
    const data = readData();
    renderTable("#recentQueueRows", data.tokens.slice().reverse().slice(0, 8));
    renderTable("#reportRows", data.tokens.slice().reverse());
    renderTable("#adminQueueRows", data.tokens.filter(token => token.status !== "Completed").slice(0, 12));
  }

  function adminMove(direction) {
    const data = readData();
    const current = data.tokens.find(token => token.status === "Current");
    if (direction === "next") {
      if (current) current.status = "Completed";
      const next = data.tokens.find(token => token.status === "Waiting");
      if (next) next.status = "Current";
      showToast(next ? `Current token is ${next.number}` : "No waiting token available");
    }
    if (direction === "previous") {
      const completed = data.tokens.filter(token => token.status === "Completed").pop();
      if (current) current.status = "Waiting";
      if (completed) completed.status = "Current";
      showToast(completed ? `Returned to ${completed.number}` : "No previous completed token");
    }
    writeData(data);
    refreshAll();
  }

  function adminUpdateCurrent(status) {
    const data = readData();
    const current = data.tokens.find(token => token.status === "Current");
    if (!current) {
      showToast("No current token selected");
      return;
    }
    current.status = status;
    const next = data.tokens.find(token => token.status === "Waiting");
    if (next) next.status = "Current";
    writeData(data);
    refreshAll();
    showToast(`${current.number} marked ${status.toLowerCase()}`);
  }

  function renderChart() {
    const chart = $("#departmentChart");
    if (!chart) return;
    const data = readData();
    const counts = DEPTS.map(dept => ({
      dept,
      count: data.tokens.filter(token => token.department === dept).length
    }));
    const max = Math.max(...counts.map(item => item.count), 1);
    chart.innerHTML = counts.map(item => `
      <div class="bar-item">
        <div class="bar" style="height:${Math.max(8, (item.count / max) * 210)}px"></div>
        <span>${item.dept}</span>
        <strong>${item.count}</strong>
      </div>
    `).join("");
  }

  function searchToken(number) {
    const data = readData();
    const token = data.tokens.find(item => item.number.toUpperCase() === String(number).trim().toUpperCase());
    const result = $("#searchResult");
    if (!result) return;
    if (!token) {
      result.innerHTML = `<div class="empty-state">Token not found.</div>`;
      return;
    }
    const pos = waitingPosition(token.number, data);
    result.innerHTML = `
      <div class="card card-body">
        <div class="d-flex justify-content-between gap-3 flex-wrap">
          <div><div class="metric-label">Token</div><div class="token-big">${token.number}</div></div>
          <div><div class="metric-label">Patient</div><div class="h5 mb-0">${escapeHtml(token.patient?.name || "Walk-in Patient")}</div><div class="metric-note">${escapeHtml(token.patient?.phone || "")}</div><div class="metric-note">${escapeHtml(token.patient?.reason || "")}</div></div>
          <div><div class="metric-label">Department</div><div class="h5 mb-0">${escapeHtml(token.department)}</div></div>
          <div><div class="metric-label">Status</div>${statusBadge(token.status)}</div>
          <div><div class="metric-label">Position</div><div class="metric-value">${pos > 0 ? pos : "-"}</div></div>
          <div><div class="metric-label">Estimated</div><div class="metric-value">${pos > 0 ? pos * AVG_MINUTES : 0}</div><div class="metric-note">Minutes</div></div>
        </div>
      </div>
    `;
  }

  function refreshAll() {
    updateMetrics();
    refreshTables();
    renderChart();
    const myToken = localStorage.getItem("smartQueueMyToken");
    if (myToken) setText("myToken", myToken);
    window.smartQueueApp = {
      ready: true,
      stats: stats(),
      tokenCount: readData().tokens.length
    };
  }

  function bindForms() {
    const tokenForm = $("#tokenForm");
    if (tokenForm) {
      tokenForm.addEventListener("submit", event => {
        event.preventDefault();
        const patient = {
          name: $("#patientName").value.trim(),
          age: $("#patientAge").value.trim(),
          phone: $("#patientPhone").value.trim(),
          reason: $("#patientReason").value.trim()
        };
        if (!patient.name || !patient.age || !patient.phone) {
          showToast("Please fill patient name, age, and mobile number");
          return;
        }
        const token = generateToken($("#department").value, patient);
        const pos = waitingPosition(token.number);
        setText("generatedNumber", token.number);
        setText("generatedWaiting", `${pos} Persons`);
        setText("generatedTime", `${pos * AVG_MINUTES} Minutes`);
        setText("generatedPatient", patient.name);
        tokenForm.reset();
        showToast(`Token ${token.number} generated for ${patient.name}`);
        refreshAll();
      });
    }

    const searchForm = $("#searchForm");
    if (searchForm) {
      searchForm.addEventListener("submit", event => {
        event.preventDefault();
        searchToken($("#searchInput").value);
      });
    }

    const loginForm = $("#loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", event => {
        event.preventDefault();
        const username = $("#username").value.trim();
        const password = $("#password").value.trim();
        if (username === "admin" && password === "admin123") {
          localStorage.setItem(AUTH, "true");
          showToast("Login successful");
          setTimeout(() => location.href = "admin.html", 500);
        } else {
          showToast("Invalid username or password");
        }
      });
    }

    const reportSearch = $("#reportSearch");
    if (reportSearch) {
      reportSearch.addEventListener("input", event => {
        const q = event.target.value.toLowerCase();
        const data = readData().tokens.filter(token =>
          token.number.toLowerCase().includes(q) ||
          token.department.toLowerCase().includes(q) ||
          token.status.toLowerCase().includes(q) ||
          (token.patient?.name || "").toLowerCase().includes(q) ||
          (token.patient?.phone || "").toLowerCase().includes(q)
        );
        renderTable("#reportRows", data.slice().reverse());
      });
    }

    $$(".next-btn").forEach(btn => btn.addEventListener("click", () => adminMove("next")));
    $$(".previous-btn").forEach(btn => btn.addEventListener("click", () => adminMove("previous")));
    $$(".complete-btn").forEach(btn => btn.addEventListener("click", () => adminUpdateCurrent("Completed")));
    $$(".cancel-btn").forEach(btn => btn.addEventListener("click", () => adminUpdateCurrent("Cancelled")));
    $$(".logout-btn").forEach(btn => btn.addEventListener("click", () => {
      localStorage.removeItem(AUTH);
      location.href = "login.html";
    }));
    $$(".dark-toggle").forEach(btn => btn.addEventListener("click", toggleDarkMode));
  }

  function initClock() {
    function tick() {
      const now = new Date();
      setText("clock", now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setText("date", now.toLocaleDateString([], { weekday: "short", year: "numeric", month: "short", day: "numeric" }));
    }
    tick();
    setInterval(tick, 1000);
  }

  function toggleDarkMode() {
    document.body.classList.toggle("dark");
    localStorage.setItem("smartQueueTheme", document.body.classList.contains("dark") ? "dark" : "light");
  }

  function applyTheme() {
    if (localStorage.getItem("smartQueueTheme") === "dark") document.body.classList.add("dark");
  }

  function protectAdmin() {
    if (document.body.dataset.admin === "true" && localStorage.getItem(AUTH) !== "true") {
      location.href = "login.html";
    }
  }

  function hideLoader() {
    setTimeout(() => {
      const loader = $(".loader");
      if (loader) loader.classList.add("hidden");
    }, 280);
  }

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme();
    readData();
    protectAdmin();
    initClock();
    bindForms();
    refreshAll();
    hideLoader();
  });

  window.addEventListener("storage", refreshAll);
  window.addEventListener("queueDataChanged", refreshAll);
})();
