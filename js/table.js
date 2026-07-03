/* ============================================================================
   table.js — 신구대조표 렌더 · 편집 · 데이터 수집
   ----------------------------------------------------------------------------
   법제 실무 표준 2단표(현행 | 개정안) + 비고.
     - 신설: 현행칸 "<신 설>",  삭제: 개정안칸 "<삭 제>"
     - modified 행은 밑줄(신)·취소선(구) diff 마크업 표시
   계약(App.table):
     render(tbody, rows, opts) -> {changed,shown}
        opts: {scope:'changed'|'all', edits:{}, onEdit(idx,field,value)}
     collect(tbody)  -> [{cur,new,note}]   (편집 반영된 현재 표)
     cellText(td)    -> string
   의존: App.util (esc)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});
  var esc = function (s) { return App.util.esc(s); };

  function brk(s) { return esc(s).replace(/\n/g, "<br>"); }

  // 조문 머리(제N조(제목) / 부칙)를 art-num 한 곳에만 표기하기 위한 헬퍼
  function hasHeader(row) { return /^제\s*\d+\s*조/.test(row.num || "") || (row.num || "") === "부칙"; }
  function headerLabel(row) {
    if ((row.num || "") === "부칙") return "부칙";
    return (row.num || "") + (row.title ? "(" + row.title + ")" : "");
  }
  // 본문 선행 "제N조(제목)" 또는 "부칙" 중복 제거 (art-num 과 겹치지 않도록)
  function stripHeader(text, row) {
    if (!hasHeader(row)) return text || "";
    if ((row.num || "") === "부칙") return (text || "").replace(/^\s*부\s*칙\s*/, "");
    return (text || "").replace(/^\s*제\s*\d+\s*조(?:\s*의\s*\d+)?\s*(\([^)]*\))?\s*/, "");
  }

  function render(tbody, rows, opts) {
    opts = opts || {};
    var scope = opts.scope || "changed";
    var edits = opts.edits || {};
    tbody.innerHTML = "";
    var shown = 0, changed = 0;

    rows.forEach(function (row, idx) {
      if (row.status !== "same") changed++;
      if (scope === "changed" && row.status === "same") return;
      shown++;
      var e = edits[idx] || {};
      // art-num 은 조문 머리를 한 번만 표시. edits 에는 머리를 제외한 본문만 저장되고,
      // row.cur/new 는 전체 문안이므로 stripHeader 로 통일한다.
      var numLabel = hasHeader(row) ? '<span class="art-num" contenteditable="false">' + esc(headerLabel(row)) + "</span>" : "";
      var curText = e.cur != null ? e.cur : stripHeader(row.cur, row);
      var newText = e.new != null ? e.new : stripHeader(row.new, row);
      var noteText = e.note != null ? e.note : row.note;

      var curInner = row.status === "added" ? "&lt;신 설&gt;" : (numLabel + brk(curText));
      var newInner = row.status === "deleted" ? "&lt;삭 제&gt;" : (numLabel + brk(newText));

      var tr = document.createElement("tr");
      tr.className = "r-" + row.status;
      tr.dataset.idx = idx;
      tr.innerHTML =
        '<td class="cur" data-role="cur" contenteditable="true" role="textbox" aria-label="현행 조문">' + curInner + "</td>" +
        '<td class="new" data-role="new" contenteditable="true" role="textbox" aria-label="개정안 조문">' + newInner + "</td>" +
        '<td class="note" data-role="note" contenteditable="true" role="textbox" aria-label="비고">' + esc(noteText) + "</td>";
      tbody.appendChild(tr);
    });

    if (shown === 0) {
      tbody.innerHTML = '<tr><td colspan="3"><div class="empty-inline">' +
        (scope === "changed" ? "변경된 조문이 없습니다. ‘전체 보기’로 전환해 확인하세요." : "표시할 조문이 없습니다.") +
        "</div></td></tr>";
    }

    if (opts.onEdit) wireEdit(tbody, opts.onEdit);
    return { changed: changed, shown: shown };
  }

  function wireEdit(tbody, onEdit) {
    var handler = App.util.debounce(function (e) {
      var td = e.target.closest("td[data-role]");
      if (!td) return;
      var tr = td.closest("tr[data-idx]");
      if (!tr) return;
      onEdit(+tr.dataset.idx, td.dataset.role, cellText(td));
    }, 400);
    tbody.addEventListener("input", handler);
  }

  function cellText(td) {
    if (!td) return "";
    var clone = td.cloneNode(true);
    App.util.$$(".art-num", clone).forEach(function (e) { e.remove(); });
    var t = clone.innerHTML.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
    t = t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
    return t.trim();
  }

  // art-num(조문 머리) 텍스트만 추출
  function headerText(td) {
    if (!td) return "";
    var h = td.querySelector(".art-num");
    return h ? h.textContent.trim() : "";
  }
  // 머리 + 본문을 다시 합쳐 완전한 조문 문안을 만든다 (재계산·내보내기용)
  function fullCellText(td) {
    var head = headerText(td), body = cellText(td);
    if (!head) return body;
    if (!body || body === "<신 설>" || body === "<삭 제>") return body || head;
    return head + " " + body;
  }

  function collect(tbody) {
    return App.util.$$("tr[data-idx]", tbody).map(function (tr) {
      return {
        cur: fullCellText(tr.querySelector('[data-role="cur"]')),
        new: fullCellText(tr.querySelector('[data-role="new"]')),
        note: cellText(tr.querySelector('[data-role="note"]'))
      };
    });
  }

  App.table = { render: render, collect: collect, cellText: cellText };
})(window);
