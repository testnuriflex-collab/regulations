/* ============================================================================
   export.js — 신구대조표 내보내기 (HTML / Word / Excel / 인쇄 / 클립보드)
   ----------------------------------------------------------------------------
   계약(App.export):
     run(kind, ctx) -> Promise|void
        kind: 'html'|'word'|'excel'|'print'|'clip'
        ctx : {title, rows:[{cur,new,note}], reason, gist, includeReasonGist}
   의존: App.util (esc), window.XLSX (선택)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});
  var esc = function (s) { return App.util.esc(s); };
  var B = "border:1px solid #000;border-collapse:collapse;";

  function tableHtml(ctx) {
    var h = '<table style="' + B + 'width:100%;font-family:sans-serif;font-size:13px">';
    h += "<thead><tr>" +
      '<th style="' + B + 'padding:8px;background:#eee;width:41%">현　행</th>' +
      '<th style="' + B + 'padding:8px;background:#eee;width:41%">개　정　안</th>' +
      '<th style="' + B + 'padding:8px;background:#eee;width:18%">비　고</th></tr></thead><tbody>';
    (ctx.rows || []).forEach(function (r) {
      h += "<tr>" +
        '<td style="' + B + 'padding:8px;vertical-align:top">' + esc(r.cur).replace(/\n/g, "<br>") + "</td>" +
        '<td style="' + B + 'padding:8px;vertical-align:top">' + esc(r.new).replace(/\n/g, "<br>") + "</td>" +
        '<td style="' + B + 'padding:8px;text-align:center;vertical-align:top">' + esc(r.note) + "</td></tr>";
    });
    h += "</tbody></table>";
    return h;
  }

  function reasonGistHtml(ctx) {
    if (!ctx.includeReasonGist) return "";
    var block = function (title, body) {
      if (!body || !body.trim()) return "";
      return '<h3 style="font-family:sans-serif;margin:18px 0 6px">' + esc(title) + "</h3>" +
        '<div style="font-family:sans-serif;font-size:13px;line-height:1.7;white-space:pre-wrap">' + esc(body) + "</div>";
    };
    return block("개정 이유", ctx.reason) + block("주요 골자", ctx.gist);
  }

  function docTitle(ctx) { return (ctx.title && ctx.title.trim()) || "신 · 구 조 문 대 조 표"; }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  function asHtml(ctx) {
    var doc = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(docTitle(ctx)) + "</title></head><body>" +
      '<h1 style="text-align:center;font-family:sans-serif">신 · 구 조 문 대 조 표</h1>' +
      '<p style="text-align:center;font-family:sans-serif;color:#555">' + esc(ctx.title || "") + "</p>" +
      tableHtml(ctx) + reasonGistHtml(ctx) +
      '<p style="font-family:sans-serif;font-size:12px;color:#888;text-align:right;margin-top:12px">규정 신구대조 도구로 생성</p></body></html>';
    download((ctx.title || "신구대조표") + ".html", doc, "text/html;charset=utf-8");
    App.ui.toast("HTML 파일을 저장했습니다.");
  }

  function asWord(ctx) {
    var doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' + esc(docTitle(ctx)) + "</title></head><body>" +
      '<h2 style="text-align:center">신 · 구 조 문 대 조 표</h2>' +
      '<p style="text-align:center">' + esc(ctx.title || "") + "</p>" +
      tableHtml(ctx) + reasonGistHtml(ctx) + "</body></html>";
    download((ctx.title || "신구대조표") + ".doc", "﻿" + doc, "application/msword");
    App.ui.toast("Word 문서를 저장했습니다.");
  }

  function asExcel(ctx) {
    var rows = ctx.rows || [];
    if (global.XLSX) {
      var aoa = [["현행", "개정안", "비고"]].concat(rows.map(function (r) { return [r.cur, r.new, r.note]; }));
      var ws = global.XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = [{ wch: 45 }, { wch: 45 }, { wch: 14 }];
      var wb = global.XLSX.utils.book_new();
      global.XLSX.utils.book_append_sheet(wb, ws, "신구대조표");
      if (ctx.includeReasonGist && (ctx.reason || ctx.gist)) {
        var ws2 = global.XLSX.utils.aoa_to_sheet([["개정 이유"], [ctx.reason || ""], [""], ["주요 골자"], [ctx.gist || ""]]);
        ws2["!cols"] = [{ wch: 90 }];
        global.XLSX.utils.book_append_sheet(wb, ws2, "개정이유·주요골자");
      }
      global.XLSX.writeFile(wb, (ctx.title || "신구대조표") + ".xlsx");
    } else {
      var doc = '<html><head><meta charset="utf-8"></head><body>' + tableHtml(ctx) + "</body></html>";
      download((ctx.title || "신구대조표") + ".xls", "﻿" + doc, "application/vnd.ms-excel");
    }
    App.ui.toast("Excel 파일을 저장했습니다.");
  }

  // 숨김 iframe 으로 인쇄 — 팝업 차단과 무관하게 항상 신구대조표만 인쇄된다
  // (앱 화면이 섞여 인쇄되던 global.print() 폴백 제거).
  function asPrint(ctx) {
    var doc = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(docTitle(ctx)) + "</title>" +
      "<style>body{font-family:sans-serif;padding:24px;margin:0}h1{text-align:center}table{width:100%}</style></head><body>" +
      "<h1>신 · 구 조 문 대 조 표</h1><p style='text-align:center'>" + esc(ctx.title || "") + "</p>" +
      tableHtml(ctx) + reasonGistHtml(ctx) + "</body></html>";
    var iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(iframe);
    var idoc = iframe.contentWindow.document;
    idoc.open(); idoc.write(doc); idoc.close();
    function fire() {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
      catch (e) { App.ui.toast("인쇄를 시작할 수 없습니다.", "error"); }
      setTimeout(function () { if (iframe.parentNode) iframe.remove(); }, 1500);
    }
    if (iframe.contentWindow.document.readyState === "complete") setTimeout(fire, 200);
    else iframe.onload = function () { setTimeout(fire, 200); };
  }

  function asClip(ctx) {
    var html = tableHtml(ctx);
    var plain = (ctx.rows || []).map(function (r) { return [r.cur, r.new, r.note].join("\t"); }).join("\n");
    if (global.navigator.clipboard && global.ClipboardItem) {
      return global.navigator.clipboard.write([new global.ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" })
      })]).then(function () {
        App.ui.toast("표를 복사했습니다. HWP 에서 골라 붙이기(HTML)로 붙여넣으세요.");
      }).catch(function () { legacyCopy(html); });
    }
    legacyCopy(html);
    return Promise.resolve();
  }
  function legacyCopy(html) {
    var tmp = document.createElement("div");
    tmp.innerHTML = html; document.body.appendChild(tmp);
    var range = document.createRange(); range.selectNode(tmp);
    var sel = global.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    try { document.execCommand("copy"); App.ui.toast("표를 복사했습니다(HWP 골라 붙이기)."); }
    catch (e) { App.ui.toast("복사에 실패했습니다. 표를 직접 선택해 복사하세요.", "error"); }
    sel.removeAllRanges(); tmp.remove();
  }

  var MAP = { html: asHtml, word: asWord, excel: asExcel, print: asPrint, clip: asClip };
  function run(kind, ctx) {
    var fn = MAP[kind];
    if (!fn) { App.ui.toast("알 수 없는 형식입니다.", "error"); return; }
    if (kind !== "print" && (!ctx.rows || !ctx.rows.length)) { App.ui.toast("먼저 대조를 실행하세요.", "error"); return; }
    return fn(ctx);
  }

  App.export = { run: run, tableHtml: tableHtml };
})(window);
