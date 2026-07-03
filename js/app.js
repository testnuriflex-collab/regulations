/* ============================================================================
   app.js — 화면 라우팅 · 상태 · 조립 (컨트롤러)
   ----------------------------------------------------------------------------
   대시보드(프로젝트 목록) ↔ 프로젝트(4단계 워크플로) 를 오가며
   storage/parser/diff/table/ai/export/ui 모듈을 조립한다.
   의존: App.util, App.ui, App.storage, App.parser, App.diff, App.table, App.ai, App.export
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});
  var U = App.util, UI = App.ui;
  var $ = U.$, $$ = U.$$, esc = U.esc;

  var S = { current: null, view: "dashboard", dashSort: "updated", dashQuery: "" };
  var STEPS = [
    { label: "문서 입력" }, { label: "대조 검토" }, { label: "대조표 편집" }, { label: "내보내기" }
  ];
  var STATUS_LABEL = { draft: "작성중", review: "검토중", done: "완료" };

  /* ======================= 부팅 ======================= */
  function init() {
    App.storage.ready().then(function () {
      wireGlobal();
      route();
      global.addEventListener("hashchange", route);
    });
  }

  function route() {
    var h = (global.location.hash || "").replace(/^#/, "");
    var m = h.match(/^project\/(.+)$/);
    if (m) openProject(m[1]);
    else showDashboard();
  }

  function wireGlobal() {
    $("#btn-settings").addEventListener("click", openSettings);
  }

  /* ======================= 대시보드 ======================= */
  function showDashboard() {
    S.view = "dashboard"; S.current = null;
    $("#view-dashboard").classList.remove("hidden");
    $("#view-project").classList.add("hidden");
    renderDashboard();
  }

  function renderDashboard() {
    App.storage.list().then(function (all) {
      var q = S.dashQuery.trim().toLowerCase();
      var items = all.filter(function (p) {
        if (!q) return true;
        return (p.name + " " + (p.regulation || "") + " " + (p.revision || "")).toLowerCase().indexOf(q) >= 0;
      });
      items.sort(sorter(S.dashSort));
      var grid = $("#project-grid");
      if (!items.length) {
        grid.innerHTML = emptyDashboard(all.length === 0);
        var b = $("#empty-new"); if (b) b.addEventListener("click", createProject);
        return;
      }
      grid.innerHTML = items.map(cardHtml).join("");
      wireCards(grid);
    });
  }

  function sorter(key) {
    if (key === "name") return function (a, b) { return a.name.localeCompare(b.name, "ko"); };
    if (key === "created") return function (a, b) { return b.createdAt - a.createdAt; };
    return function (a, b) { return b.updatedAt - a.updatedAt; };
  }

  function changedCount(p) {
    return (p.rows || []).filter(function (r) { return r.status !== "same"; }).length;
  }

  function cardHtml(p) {
    var ch = changedCount(p);
    return '<article class="pcard" data-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="' + esc(p.name) + ' 열기">' +
      '<div class="pcard-top">' +
        '<span class="pstatus s-' + p.status + '">' + STATUS_LABEL[p.status] + "</span>" +
        '<div class="pcard-menu">' +
          '<button class="icon-btn" data-act="dup" title="복제" aria-label="복제">⧉</button>' +
          '<button class="icon-btn" data-act="del" title="삭제" aria-label="삭제">🗑</button>' +
        "</div>" +
      "</div>" +
      '<h3 class="pcard-name">' + esc(p.name) + "</h3>" +
      '<p class="pcard-sub">' + (p.regulation ? esc(p.regulation) : "규정명 미입력") +
        (p.revision ? ' <span class="dot">·</span> ' + esc(p.revision) : "") + "</p>" +
      '<div class="pcard-foot">' +
        '<span class="pmeta">변경 조문 <strong>' + ch + "</strong></span>" +
        '<span class="pmeta">' + U.fmtDate(p.updatedAt) + "</span>" +
      "</div></article>";
  }

  function wireCards(grid) {
    $$(".pcard", grid).forEach(function (card) {
      var id = card.dataset.id;
      card.addEventListener("click", function (e) {
        var act = e.target.getAttribute("data-act");
        if (act === "dup") { e.stopPropagation(); duplicateProject(id); return; }
        if (act === "del") { e.stopPropagation(); deleteProject(id); return; }
        global.location.hash = "project/" + id;
      });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); global.location.hash = "project/" + id; }
      });
    });
  }

  function emptyDashboard(first) {
    return '<div class="empty-state">' +
      '<div class="empty-ill">📄⇄📄</div>' +
      '<div class="em">' + (first ? "아직 진행 중인 개정 작업이 없습니다." : "검색 결과가 없습니다.") + "</div>" +
      '<p class="empty-sub">' + (first ? "새 프로젝트를 만들어 현행·개정안 문서를 올리면 신구대조표가 자동으로 만들어집니다." : "다른 검색어로 시도해 보세요.") + "</p>" +
      (first ? '<button class="btn btn-primary" id="empty-new" type="button">새 프로젝트 시작</button>' : "") +
      "</div>";
  }

  function createProject() {
    var p = App.storage.blank();
    App.storage.save(p).then(function () { global.location.hash = "project/" + p.id; });
  }
  function duplicateProject(id) {
    App.storage.duplicate(id).then(function () { UI.toast("프로젝트를 복제했습니다."); renderDashboard(); });
  }
  function deleteProject(id) {
    App.storage.get(id).then(function (p) {
      UI.confirm({
        title: "프로젝트 삭제", danger: true, okLabel: "삭제",
        message: "‘" + (p ? p.name : "이 프로젝트") + "’ 을(를) 삭제합니다. 저장된 문서·대조 결과가 모두 사라지며 되돌릴 수 없습니다."
      }).then(function (ok) {
        if (ok) App.storage.remove(id).then(function () { UI.toast("삭제했습니다."); renderDashboard(); });
      });
    });
  }

  function exportProjectJson() {
    if (!S.current) return;
    var data = JSON.stringify(S.current, null, 2);
    var blob = new Blob([data], { type: "application/json" });
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = (S.current.name || "프로젝트") + ".json";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    UI.toast("프로젝트를 JSON 으로 내보냈습니다.");
  }
  function importProjectJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var raw;
      try { raw = JSON.parse(reader.result); }
      catch (e) { UI.toast("가져오기 실패: JSON 형식이 올바르지 않습니다.", "error"); return; }
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) { UI.toast("가져오기 실패: 프로젝트 형식이 아닙니다.", "error"); return; }
      App.storage.save(normalizeImported(raw)).then(function () {
        UI.toast("프로젝트를 가져왔습니다."); renderDashboard();
      });
    };
    reader.readAsText(file);
  }
  // 누락·구버전 필드를 blank() 기본 스키마에 병합해 전 필드를 보정한다.
  function normalizeImported(raw) {
    var p = Object.assign(App.storage.blank(), raw);
    p.id = U.uuid();
    p.createdAt = typeof raw.createdAt === "number" ? raw.createdAt : Date.now();
    p.updatedAt = Date.now();
    p.name = (raw.name && String(raw.name)) || "가져온 프로젝트";
    if (typeof p.oldText !== "string") p.oldText = "";
    if (typeof p.newText !== "string") p.newText = "";
    if (typeof p.oldName !== "string") p.oldName = "";
    if (typeof p.newName !== "string") p.newName = "";
    if (typeof p.reason !== "string") p.reason = "";
    if (typeof p.gist !== "string") p.gist = "";
    if (!Array.isArray(p.rows)) p.rows = [];
    if (!p.edits || typeof p.edits !== "object" || Array.isArray(p.edits)) p.edits = {};
    if (["draft", "review", "done"].indexOf(p.status) < 0) p.status = "draft";
    if (typeof p.step !== "number" || p.step < 0 || p.step > 3) p.step = 0;
    return p;
  }

  /* ======================= 프로젝트 ======================= */
  var autosave = U.debounce(function () {
    if (!S.current) return;
    setSaveState("saving");
    App.storage.save(S.current).then(function () { setSaveState("saved"); });
  }, 700);

  function setSaveState(state) {
    var el = $("#save-indicator"); if (!el) return;
    if (state === "saving") { el.textContent = "저장 중…"; el.className = "save-ind saving"; }
    else { el.textContent = "저장됨 · " + U.fmtDate(S.current.updatedAt); el.className = "save-ind saved"; }
  }

  function openProject(id) {
    App.storage.get(id).then(function (p) {
      if (!p) { UI.toast("프로젝트를 찾을 수 없습니다.", "error"); global.location.hash = ""; return; }
      S.current = p; S.view = "project";
      $("#view-dashboard").classList.add("hidden");
      $("#view-project").classList.remove("hidden");
      bindProjectHeader();
      goStep(p.step || 0);
      setSaveState("saved");
    });
  }

  function bindProjectHeader() {
    var p = S.current;
    var name = $("#proj-name"), reg = $("#proj-reg"), rev = $("#proj-rev"), st = $("#proj-status");
    name.value = p.name; reg.value = p.regulation || ""; rev.value = p.revision || ""; st.value = p.status;
    name.oninput = function () { p.name = name.value || "제목 없는 개정안"; autosave(); };
    reg.oninput = function () { p.regulation = reg.value; autosave(); };
    rev.oninput = function () { p.revision = rev.value; autosave(); };
    st.onchange = function () { p.status = st.value; autosave(); };
  }

  function goStep(i) {
    var p = S.current;
    p.step = i; autosave();
    UI.renderStepper($("#stepper"), STEPS, i, function (target) {
      // 대조 결과가 없으면 2·3단계 진입 제한
      if (target > 0 && !(p.rows && p.rows.length)) { UI.toast("먼저 문서를 대조하세요.", "error"); return; }
      goStep(target);
    });
    for (var k = 0; k < STEPS.length; k++) $("#step-" + k).classList.toggle("hidden", k !== i);
    if (i === 0) renderStepInput();
    if (i === 1) renderStepCompare();
    if (i === 2) renderStepTable();
    if (i === 3) renderStepExport();
    var main = $("#view-project"); if (main) main.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- 단계 0: 문서 입력 ---------- */
  function renderStepInput() {
    var p = S.current;
    ["old", "new"].forEach(function (w) {
      var name = w === "old" ? p.oldName : p.newName;
      $("#fname-" + w).textContent = name || "";
      var txt = w === "old" ? p.oldText : p.newText;
      setInputStatus(w, txt ? previewLine(txt) : "");
    });
    updateReady();
  }
  function previewLine(text) {
    var arts = App.parser.parseArticles(text), st = App.parser.stats(arts);
    return "✅ 조문 " + st.articles + "개" + (st.addenda ? " · 부칙 " + st.addenda : "") + " · " + U.byteLen(text).toLocaleString() + "자";
  }
  function setInputStatus(w, html) { $("#status-" + w).innerHTML = html; }
  function updateReady() {
    var p = S.current, ok = p.oldText.trim() && p.newText.trim();
    $("#btn-run").disabled = !ok;
    $("#ready-hint").textContent = ok ? "준비 완료 — ‘대조 실행’을 누르세요." : "두 문서가 준비되면 대조를 실행할 수 있습니다.";
  }

  function handleFile(w, file) {
    if (!file) return;
    setInputStatus(w, UI.spinner("텍스트 추출 중…"));
    $("#fname-" + w).textContent = file.name;
    App.parser.extractText(file).then(function (text) {
      applyText(w, text, file.name);
    }).catch(function (err) {
      setInputStatus(w, "⚠️ " + esc(err.message));
      if (w === "old") S.current.oldText = ""; else S.current.newText = "";
      updateReady();
    });
  }
  function applyText(w, text, name) {
    var p = S.current;
    if (w === "old") { p.oldText = text; p.oldName = name; } else { p.newText = text; p.newName = name; }
    setInputStatus(w, previewLine(text));
    $("#fname-" + w).textContent = name;
    updateReady(); autosave();
  }

  function wireInputOnce() {
    ["old", "new"].forEach(function (w) {
      var drop = $("#drop-" + w), input = $("#file-" + w);
      drop.addEventListener("click", function () { input.click(); });
      drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
      input.addEventListener("change", function (e) { handleFile(w, e.target.files[0]); });
      ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("dragover"); }); });
      ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("dragover"); }); });
      drop.addEventListener("drop", function (e) { if (e.dataTransfer.files[0]) handleFile(w, e.dataTransfer.files[0]); });
    });
    $$(".paste-toggle").forEach(function (b) {
      b.addEventListener("click", function () { $("#paste-" + b.dataset.paste + "-wrap").classList.toggle("show"); });
    });
    $$("[data-applypaste]").forEach(function (b) {
      b.addEventListener("click", function () {
        var w = b.dataset.applypaste, val = $("#paste-" + w).value;
        if (!val.trim()) { UI.toast("붙여넣은 텍스트가 없습니다.", "error"); return; }
        applyText(w, val, w === "old" ? "직접 입력(현행)" : "직접 입력(개정안)");
        $("#paste-" + w + "-wrap").classList.remove("show");
      });
    });
    $("#btn-run").addEventListener("click", runCompare);
    $("#btn-sample").addEventListener("click", loadSample);
    $("#btn-clear").addEventListener("click", clearInput);
  }

  function runCompare() {
    var p = S.current;
    if (!p.oldText.trim() || !p.newText.trim()) { UI.toast("두 문서를 모두 준비하세요.", "error"); return; }
    p.rows = App.diff.build(p.oldText, p.newText);
    p.edits = {};
    autosave();
    goStep(1);
    UI.toast("대조 완료 · 조문 " + p.rows.length + "개 정렬됨.");
  }
  function loadSample() {
    var p = S.current;
    p.oldText = SAMPLE_OLD; p.newText = SAMPLE_NEW; p.oldName = "예시(현행)"; p.newName = "예시(개정안)";
    if (!p.regulation) p.regulation = "임직원 복무규정";
    if (!p.revision) p.revision = "제1차 개정(예시)";
    renderStepInput(); bindProjectHeader(); autosave();
    UI.toast("예시 데이터를 넣었습니다. ‘대조 실행’을 눌러 보세요.");
  }
  function clearInput() {
    UI.confirm({ title: "문서 초기화", message: "올린 문서와 대조 결과를 지웁니다. 계속할까요?", okLabel: "초기화", danger: true }).then(function (ok) {
      if (!ok) return;
      var p = S.current;
      p.oldText = p.newText = p.oldName = p.newName = ""; p.rows = []; p.edits = {};
      ["old", "new"].forEach(function (w) { $("#file-" + w).value = ""; $("#paste-" + w).value = ""; });
      renderStepInput(); autosave(); UI.toast("초기화했습니다.");
    });
  }

  /* ---------- 단계 1: 대조 검토 ---------- */
  function renderStepCompare() {
    var p = S.current;
    if (!(p.rows && p.rows.length)) { $("#cmp-nav").innerHTML = ""; $("#scroll-old").innerHTML = $("#scroll-new").innerHTML = ""; return; }
    renderCompareNav();
    renderCompareBody();
  }
  function renderCompareNav() {
    var nav = $("#cmp-nav"), rows = S.current.rows;
    nav.innerHTML = rows.map(function (r, i) {
      var badge = r.status === "same" ? "" : '<span class="nbadge b-' + r.status + '">' + statusShort(r) + "</span>";
      return '<button type="button" class="cmp-nav-item ' + (r.status === "same" ? "same" : "") + '" data-jump="' + i + '">' +
        '<span class="nnum">' + esc(r.num || ("행 " + (i + 1))) + "</span>" + badge + "</button>";
    }).join("");
    $$(".cmp-nav-item", nav).forEach(function (b) {
      b.addEventListener("click", function () {
        var el = $('.art[data-idx="' + b.dataset.jump + '"]', $("#scroll-new")) || $('.art[data-idx="' + b.dataset.jump + '"]', $("#scroll-old"));
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }
  function statusShort(r) { return r.status === "added" ? "신설" : r.status === "deleted" ? "삭제" : "수정"; }

  function renderCompareBody() {
    var changedOnly = $("#changed-only").checked;
    var L = $("#scroll-old"), R = $("#scroll-new"), rows = S.current.rows;
    L.innerHTML = ""; R.innerHTML = "";
    var shown = 0;
    rows.forEach(function (row, idx) {
      if (changedOnly && row.status === "same") return;
      shown++;
      L.appendChild(articleCard(row, idx, "old"));
      R.appendChild(articleCard(row, idx, "new"));
    });
    if (!shown) L.innerHTML = R.innerHTML = '<div class="empty-inline">표시할 조문이 없습니다.</div>';
    equalizeHeights(L, R);
  }
  function articleCard(row, idx, side) {
    var el = document.createElement("div");
    var isEmpty = (side === "old" && row.status === "added") || (side === "new" && row.status === "deleted");
    el.className = "art " + (isEmpty ? "empty" : "status-" + row.status);
    el.dataset.idx = idx;
    var head = esc(row.num || "") + (row.status === "modified" ? ' <span class="tag modified">' + esc(row.note) + "</span>" :
      row.status === "added" && side === "new" ? ' <span class="tag added">신설</span>' :
      row.status === "deleted" && side === "old" ? ' <span class="tag deleted">삭제</span>' : "");
    var bodyHtml;
    if (isEmpty) bodyHtml = side === "old" ? "(현행 없음 — 신설 조문)" : "(개정안에서 삭제됨)";
    else bodyHtml = (side === "old" ? row.curHtml : row.newHtml) || '<span class="muted">(내용 없음)</span>';
    el.innerHTML = '<div class="art-h">' + head + rematchTools(row, idx, side) + "</div><div class=\"art-b\">" + bodyHtml + "</div>";
    return el;
  }
  function rematchTools(row, idx, side) {
    // 우측 카드에만 재매칭 도구 노출
    if (side !== "new") return "";
    if (row.status === "modified") return ' <button class="mini-btn" data-split="' + idx + '" title="현행·개정안을 별개(삭제+신설)로 분리">분리</button>';
    if (row.status === "deleted") return ' <button class="mini-btn" data-mergefrom="' + idx + '" title="아래 신설 조문과 한 쌍으로 묶기">아래와 묶기</button>';
    return "";
  }
  function equalizeHeights(L, R) {
    var lc = $$(".art", L), rc = $$(".art", R);
    global.requestAnimationFrame(function () {
      for (var i = 0; i < lc.length; i++) {
        var h = Math.max(lc[i].offsetHeight, rc[i].offsetHeight);
        lc[i].style.minHeight = rc[i].style.minHeight = h + "px";
      }
    });
  }

  function deriveRow(cur, nv, num, title) {
    cur = cur || ""; nv = nv || "";
    var a = cur.replace(/\s+/g, " ").trim(), b = nv.replace(/\s+/g, " ").trim();
    var status, note, curHtml, newHtml;
    if (!a && b) { status = "added"; note = "신설"; curHtml = ""; newHtml = esc(nv); }
    else if (a && !b) { status = "deleted"; note = "삭제"; curHtml = esc(cur); newHtml = ""; }
    else if (a === b) { status = "same"; note = "-"; curHtml = esc(cur); newHtml = esc(nv); }
    else {
      var sim = App.diff.similarity(cur, nv);
      note = sim >= 0.85 ? "자구수정" : sim >= 0.5 ? "일부개정" : "전부개정";
      status = "modified"; var d = App.diff.renderDiffHtml(cur, nv); curHtml = d.left; newHtml = d.right;
    }
    return { status: status, note: note, num: num || "", title: title || "", kind: "article", cur: cur, new: nv, curHtml: curHtml, newHtml: newHtml };
  }

  function splitRow(idx) {
    var rows = S.current.rows, r = rows[idx];
    var del = deriveRow(r.cur, "", r.num, r.title);
    var add = deriveRow("", r.new, r.num, r.title);
    rows.splice(idx, 1, del, add);
    S.current.edits = {}; autosave(); renderStepCompare();
    UI.toast("조문을 삭제·신설로 분리했습니다.");
  }
  function mergeWithNext(delIdx) {
    var rows = S.current.rows;
    // delIdx 이후의 가장 가까운 added 행 찾기
    var addIdx = -1;
    for (var i = delIdx + 1; i < rows.length; i++) { if (rows[i].status === "added") { addIdx = i; break; } }
    if (addIdx < 0) { UI.toast("묶을 신설 조문이 없습니다.", "error"); return; }
    var d = rows[delIdx], a = rows[addIdx];
    var merged = deriveRow(d.cur, a.new, d.num || a.num, d.title || a.title);
    rows.splice(addIdx, 1); rows.splice(delIdx, 1, merged);
    S.current.edits = {}; autosave(); renderStepCompare();
    UI.toast("삭제·신설을 한 쌍으로 묶었습니다.");
  }

  function wireCompareOnce() {
    var L = $("#scroll-old"), R = $("#scroll-new"), lock = false;
    function sync(src, dst) {
      if (!$("#sync-scroll").checked || lock) return;
      lock = true;
      var ratio = src.scrollTop / (src.scrollHeight - src.clientHeight || 1);
      dst.scrollTop = ratio * (dst.scrollHeight - dst.clientHeight);
      global.requestAnimationFrame(function () { lock = false; });
    }
    L.addEventListener("scroll", function () { sync(L, R); });
    R.addEventListener("scroll", function () { sync(R, L); });
    $("#changed-only").addEventListener("change", renderCompareBody);
    R.addEventListener("click", function (e) {
      var sp = e.target.getAttribute("data-split"), mg = e.target.getAttribute("data-mergefrom");
      if (sp != null) splitRow(+sp);
      if (mg != null) mergeWithNext(+mg);
    });
    $("#btn-to-table").addEventListener("click", function () { goStep(2); });
  }

  /* ---------- 단계 2: 대조표 편집 ---------- */
  function renderStepTable() {
    var p = S.current;
    var scope = $$("[data-scope]").filter(function (b) { return b.getAttribute("aria-pressed") === "true"; })[0];
    var scopeVal = scope ? scope.dataset.scope : "changed";
    var res = App.table.render($("#std-body"), p.rows, {
      scope: scopeVal, edits: p.edits,
      onEdit: function (idx, field, value) {
        if (!p.edits[idx]) p.edits[idx] = {};
        p.edits[idx][field] = value; autosave();
      }
    });
    $("#table-count").textContent = "전체 " + p.rows.length + "개 조문 중 변경 " + res.changed + "개";
  }

  function wireTableOnce() {
    $$("[data-scope]").forEach(function (b) {
      b.addEventListener("click", function () {
        $$("[data-scope]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        renderStepTable();
      });
    });
    $("#btn-recalc").addEventListener("click", function () {
      var p = S.current, data = App.table.collect($("#std-body"));
      if (!data.length) { UI.toast("편집할 행이 없습니다.", "error"); return; }
      // 편집된 표를 원문으로 재조립 후 재대조
      p.oldText = data.map(function (r) { return r.cur; }).filter(function (t) { return t && t !== "<신 설>"; }).join("\n\n");
      p.newText = data.map(function (r) { return r.new; }).filter(function (t) { return t && t !== "<삭 제>"; }).join("\n\n");
      p.rows = App.diff.build(p.oldText, p.newText); p.edits = {};
      autosave(); renderStepTable(); UI.toast("편집 내용으로 다시 계산했습니다.");
    });
    $("#btn-ai-polish").addEventListener("click", aiPolishSelected);
    $("#btn-to-export").addEventListener("click", function () { goStep(3); });
    $("#btn-ai-open").addEventListener("click", openAiPanel);
  }

  function aiPolishSelected() {
    var sel = global.getSelection ? String(global.getSelection()) : "";
    if (!sel.trim()) { UI.toast("다듬을 문구를 표에서 드래그로 선택하세요.", "error"); return; }
    UI.toast("AI 가 자구를 다듬는 중…");
    App.ai.suggest("polish", { target: sel }).then(function (res) {
      UI.modal({
        title: "AI 자구 다듬기" + (res.live ? " · 실 API" : " · 데모"),
        bodyHtml: '<div class="ai-out">' + esc(res.text).replace(/\n/g, "<br>") + "</div>",
        actions: [
          { label: "복사", variant: "btn-ghost", onClick: function (close) { copyText(res.text); close(); } },
          { label: "닫기", variant: "btn-plain" }
        ]
      });
    });
  }

  /* ---------- AI 패널 (모달) ---------- */
  function openAiPanel() {
    var live = App.ai.isLive();
    var body =
      '<p class="modal-text">현행 조문과 개정 배경을 넣으면 개정안 초안·자구 다듬기·비고 문구를 제안합니다. ' +
      (live ? "실 API 로 호출됩니다." : "현재 <strong>데모 모드</strong> — 설정에서 API 를 연결하면 실제 모델이 작성합니다.") + "</p>" +
      '<label class="fld">대상 조항 / 현행 문구</label><textarea class="inp" id="ai-target" rows="3"></textarea>' +
      '<label class="fld" style="margin-top:10px">개정 배경 · 문제 상황</label><textarea class="inp" id="ai-bg" rows="3"></textarea>' +
      '<div class="ai-out" id="ai-out" style="margin-top:12px"><span class="muted">위 내용을 넣고 ‘제안 받기’를 누르세요.</span></div>';
    var m = UI.modal({
      title: "AI 개정 지원", bodyHtml: body,
      actions: [
        { label: "대조표에서 불러오기", variant: "btn-plain", onClick: function () { fillAiFromRows(); } },
        { label: "제안 받기", variant: "btn-primary", onClick: function () { runAiSuggest(); } },
        { label: "닫기", variant: "btn-plain" }
      ]
    });
    m.overlay.querySelector(".modal-box").style.maxWidth = "680px";
  }
  function fillAiFromRows() {
    var p = S.current;
    var r = (p.rows || []).filter(function (x) { return x.status === "modified"; })[0] ||
            (p.rows || []).filter(function (x) { return x.status !== "same"; })[0];
    if (!r) { UI.toast("먼저 대조를 실행하세요.", "error"); return; }
    $("#ai-target").value = (r.num ? r.num + " " : "") + (r.cur || r.new || "");
    if (!$("#ai-bg").value) $("#ai-bg").value = "해당 조문의 자구를 명확히 하고 최신 법령에 맞춰 정비.";
  }
  function runAiSuggest() {
    var target = $("#ai-target").value.trim(), bg = $("#ai-bg").value.trim();
    if (!target) { UI.toast("대상 조항을 입력하세요.", "error"); return; }
    var out = $("#ai-out"); out.innerHTML = UI.spinner("제안 생성 중…");
    App.ai.suggest("revise", { target: target, bg: bg }).then(function (res) {
      out.innerHTML = (res.blocks || [{ h: "제안", b: res.text }]).map(function (b) {
        return '<div class="ai-block"><h4>' + esc(b.h) + "</h4>" + esc(b.b).replace(/\n/g, "<br>") + "</div>";
      }).join("") + (res.live ? "" : '<div class="ai-foot">— 데모 제안. 설정에서 API 연결 시 실제 모델이 작성합니다.</div>') +
        (res.fallbackError ? '<div class="ai-foot err">API 오류로 데모로 대체: ' + esc(res.fallbackError) + "</div>" : "");
    });
  }

  /* ---------- 단계 3: 내보내기 ---------- */
  function renderStepExport() {
    var p = S.current;
    $("#exp-reason").value = p.reason || "";
    $("#exp-gist").value = p.gist || "";
  }
  function currentTableCtx() {
    var p = S.current;
    var rows;
    var body = $("#std-body");
    if (body && $$("tr[data-idx]", body).length) rows = App.table.collect(body);
    else rows = (p.rows || []).filter(function (r) { return r.status !== "same"; })
      .map(function (r) { return { cur: r.cur || "<신 설>", new: r.new || "<삭 제>", note: r.note }; });
    return {
      title: p.name, rows: rows, reason: p.reason, gist: p.gist,
      includeReasonGist: $("#inc-reason") ? $("#inc-reason").checked : false
    };
  }
  function wireExportOnce() {
    $$(".exp-btn").forEach(function (b) {
      b.addEventListener("click", function () { App.export.run(b.dataset.exp, currentTableCtx()); });
    });
    $("#exp-reason").addEventListener("input", function () { S.current.reason = this.value; autosave(); });
    $("#exp-gist").addEventListener("input", function () { S.current.gist = this.value; autosave(); });
    $("#btn-gen-reason").addEventListener("click", genReasonGist);
    $("#btn-export-json").addEventListener("click", exportProjectJson);
  }
  function genReasonGist() {
    var p = S.current;
    var summary = (p.rows || []).filter(function (r) { return r.status !== "same"; })
      .map(function (r) { return (r.num || "") + " " + r.note; }).join("; ");
    if (!summary) { UI.toast("먼저 대조를 실행하세요.", "error"); return; }
    UI.toast("AI 가 개정 이유·주요 골자를 작성하는 중…");
    App.ai.suggest("reasonGist", { summary: summary }).then(function (res) {
      // 텍스트에서 이유/골자 분리 시도
      var t = res.text || "";
      var gi = t.split(/주요\s*골자|주요골자/);
      p.reason = (gi[0] || t).replace(/^개정\s*이유:?/, "").trim();
      p.gist = (gi[1] || "").replace(/^:?/, "").trim();
      $("#exp-reason").value = p.reason; $("#exp-gist").value = p.gist;
      autosave();
      UI.toast(res.live ? "AI 초안을 작성했습니다." : "데모 초안을 작성했습니다. 직접 다듬으세요.");
    });
  }

  /* ---------- 설정 ---------- */
  function openSettings() {
    var c = App.ai.getConfig();
    var body =
      '<label class="fld">공급자</label>' +
      '<select class="inp" id="set-provider">' +
        opt("demo", "데모 모드 (오프라인 · 규칙 기반)", c.provider) +
        opt("anthropic", "Anthropic Claude", c.provider) +
        opt("openai", "OpenAI 호환 엔드포인트", c.provider) +
      "</select>" +
      '<div class="set-live" id="set-live">' +
      '<label class="fld" style="margin-top:12px">모델명</label><input class="inp" id="set-model" placeholder="' + esc(App.ai.defaultModel(c)) + '" value="' + esc(c.model) + '">' +
      '<label class="fld" style="margin-top:12px">엔드포인트 URL <span class="muted">(OpenAI 호환 필수, Anthropic 은 비워두면 기본값)</span></label><input class="inp" id="set-endpoint" placeholder="https://…/v1/messages" value="' + esc(c.endpoint) + '">' +
      '<label class="fld" style="margin-top:12px">API 키</label><input class="inp" id="set-key" type="password" placeholder="sk-…" value="' + esc(c.key) + '">' +
      '<p class="set-note">🔒 키는 이 브라우저에만 저장되며(localStorage) 외부로 전송되지 않습니다.</p>' +
      '<div id="set-test-result" class="set-test"></div>' +
      "</div>";
    var m = UI.modal({
      title: "AI 설정", bodyHtml: body,
      actions: [
        { label: "연결 테스트", variant: "btn-ghost", onClick: function () { doTest(); } },
        { label: "저장", variant: "btn-primary", onClick: function (close) { saveSettings(); close(); } },
        { label: "닫기", variant: "btn-plain" }
      ]
    });
    m.overlay.querySelector(".modal-box").style.maxWidth = "620px";
    var prov = $("#set-provider");
    function refresh() { $("#set-live").style.display = prov.value === "demo" ? "none" : "block"; }
    prov.addEventListener("change", refresh); refresh();
  }
  function opt(v, label, cur) { return '<option value="' + v + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function saveSettings() {
    App.ai.setConfig({
      provider: $("#set-provider").value,
      model: ($("#set-model") || {}).value || "",
      endpoint: ($("#set-endpoint") || {}).value || "",
      key: ($("#set-key") || {}).value || ""
    });
    UI.toast(App.ai.isLive() ? "AI 설정을 저장했습니다 (실 API)." : "데모 모드로 저장했습니다.");
  }
  function doTest() {
    // 입력값을 임시 저장 후 테스트
    saveSettings();
    var el = $("#set-test-result"); el.innerHTML = UI.spinner("연결 확인 중…");
    App.ai.testConnection().then(function (r) {
      el.className = "set-test " + (r.ok ? "ok" : "err");
      el.textContent = (r.ok ? "✅ " : "⚠️ ") + r.message;
    });
  }

  /* ---------- 공통 ---------- */
  function copyText(text) {
    if (global.navigator.clipboard) global.navigator.clipboard.writeText(text).then(function () { UI.toast("복사했습니다."); }, function () { UI.toast("복사 실패", "error"); });
    else UI.toast("복사를 지원하지 않는 환경입니다.", "error");
  }

  function wireProjectOnce() {
    $("#btn-back").addEventListener("click", function () { global.location.hash = ""; });
    wireInputOnce(); wireCompareOnce(); wireTableOnce(); wireExportOnce();
  }
  function wireDashboardOnce() {
    $("#btn-new").addEventListener("click", createProject);
    $("#dash-search").addEventListener("input", U.debounce(function (e) { S.dashQuery = e.target.value; renderDashboard(); }, 200));
    $("#dash-sort").addEventListener("change", function (e) { S.dashSort = e.target.value; renderDashboard(); });
    $("#btn-import").addEventListener("click", function () { $("#file-import").click(); });
    $("#file-import").addEventListener("change", function (e) { if (e.target.files[0]) importProjectJson(e.target.files[0]); e.target.value = ""; });
  }

  /* ---------- 예시 데이터 ---------- */
  var SAMPLE_OLD =
    "제1조(목적) 이 규정은 회사 임직원의 복무에 관한 기본적인 사항을 정함을 목적으로 한다.\n" +
    "제2조(적용범위) 이 규정은 회사에 근무하는 모든 임직원에게 적용한다.\n" +
    "제5조(근무시간) 임직원의 1일 근무시간은 8시간으로 하며, 시업 시각은 오전 9시로 한다.\n" +
    "제12조(연차휴가) 직원은 연 15일의 연차유급휴가를 사용할 수 있다.\n" +
    "제20조(징계) 회사는 임직원이 복무규정을 위반한 경우 징계할 수 있다.";
  var SAMPLE_NEW =
    "제1조(목적) 이 규정은 회사 임직원의 복무 및 근무에 관한 기본적인 사항을 정함을 목적으로 한다.\n" +
    "제2조(적용범위) 이 규정은 회사에 근무하는 모든 임직원에게 적용한다.\n" +
    "제5조(근무시간) 임직원의 1일 근무시간은 8시간으로 하며, 시업 시각은 오전 9시로 한다. 다만, 부서장의 승인을 받아 시차출퇴근제를 운영할 수 있다.\n" +
    "제12조(연차휴가) 직원은 연 15일의 연차유급휴가를 사용할 수 있으며, 반일 단위의 반차휴가를 사용할 수 있다.\n" +
    "제13조(경조휴가) 직원은 본인 및 가족의 경조사에 대하여 별표에서 정하는 바에 따라 경조휴가를 사용할 수 있다.";

  App.app = { init: init };
  App._test = { deriveRow: deriveRow, normalizeImported: normalizeImported }; // 자체 테스트용

  document.addEventListener("DOMContentLoaded", function () {
    wireDashboardOnce();
    wireProjectOnce();
    init();
  });
})(window);
