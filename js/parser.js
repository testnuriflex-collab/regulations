/* ============================================================================
   parser.js — 문서 텍스트 추출 + 조문(제N조) 분할
   ----------------------------------------------------------------------------
   계약(App.parser):
     extractText(file)  -> Promise<string>      (.docx/.pdf/.xlsx/.txt)
     parseArticles(txt) -> article[]            ({num,title,header,body,full,kind})
     stats(articles)    -> {total, articles, addenda}
   kind: 'article'(조문) | 'addendum'(부칙) | 'para'(문단)
   의존: 외부 라이브러리 window.mammoth / window.pdfjsLib / window.XLSX (CDN, 선택)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});

  var PDF_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  /* ---------- 텍스트 추출 ---------- */
  function extractText(file) {
    var name = (file.name || "").toLowerCase();
    return file.arrayBuffer().then(function (buf) {
      if (name.endsWith(".txt")) return new TextDecoder("utf-8").decode(buf);
      if (name.endsWith(".docx")) return fromDocx(buf);
      if (name.endsWith(".pdf")) return fromPdf(buf);
      if (name.endsWith(".xlsx") || name.endsWith(".xls")) return fromXlsx(buf);
      throw new Error("지원하지 않는 형식입니다: " + file.name + " (.docx·.pdf·.xlsx·.txt 만 가능)");
    });
  }
  function fromDocx(buf) {
    if (!global.mammoth) throw new Error("DOCX 파서를 불러오지 못했습니다. 인터넷 연결을 확인하거나 텍스트를 직접 붙여넣으세요.");
    return global.mammoth.extractRawText({ arrayBuffer: buf }).then(function (r) { return r.value || ""; });
  }
  function fromPdf(buf) {
    if (!global.pdfjsLib) throw new Error("PDF 파서를 불러오지 못했습니다. 인터넷 연결을 확인하거나 텍스트를 직접 붙여넣으세요.");
    global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
    return global.pdfjsLib.getDocument({ data: buf }).promise.then(function (pdf) {
      var chain = Promise.resolve(""), p;
      for (p = 1; p <= pdf.numPages; p++) chain = chain.then(pdfPage(pdf, p));
      return chain;
    });
  }
  function pdfPage(pdf, p) {
    return function (acc) {
      return pdf.getPage(p).then(function (page) { return page.getTextContent(); }).then(function (c) {
        var lastY = null, line = "", parts = [];
        c.items.forEach(function (it) {
          var y = it.transform[5];
          if (lastY !== null && Math.abs(y - lastY) > 3) { parts.push(line); line = ""; }
          line += it.str; lastY = y;
        });
        if (line) parts.push(line);
        return acc + parts.join("\n") + "\n";
      });
    };
  }
  function fromXlsx(buf) {
    if (!global.XLSX) throw new Error("Excel 파서를 불러오지 못했습니다. 인터넷 연결을 확인하거나 텍스트를 직접 붙여넣으세요.");
    var wb = global.XLSX.read(buf, { type: "array" }), out = "";
    wb.SheetNames.forEach(function (sn) {
      var rows = global.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, blankrows: false });
      rows.forEach(function (r) { out += r.filter(function (x) { return x != null && x !== ""; }).join("\t") + "\n"; });
    });
    return out;
  }

  /* ---------- 조문 분할 ---------- */
  var ART_G = /(^|\n)\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?)/g;
  var ADDENDUM = /(^|\n)\s*(부\s*칙)/;
  function normNum(raw) { return raw.replace(/\s+/g, ""); }

  function parseArticles(text) {
    text = (text || "").replace(/\r\n?/g, "\n");
    var idxs = [], m;
    ART_G.lastIndex = 0;
    while ((m = ART_G.exec(text))) idxs.push({ start: m.index + m[1].length, num: normNum(m[2]) });

    if (idxs.length === 0) return splitParagraphs(text);

    var arts = [];
    // 첫 조문 앞의 서두(제정문 등)는 무시. 부칙 시작 위치 계산.
    for (var i = 0; i < idxs.length; i++) {
      var start = idxs[i].start;
      var end = (i + 1 < idxs.length) ? idxs[i + 1].start : text.length;
      var chunk = text.slice(start, end).trim();
      var kind = "article";
      // 부칙이 이 조문 뒤에 붙어 있으면 분리
      var am = chunk.match(ADDENDUM);
      var addTail = "";
      if (am) { addTail = chunk.slice(am.index).trim(); chunk = chunk.slice(0, am.index).trim(); }
      arts.push(makeArticle(idxs[i].num, chunk, kind));
      if (addTail) arts.push(makeArticle("부칙", addTail, "addendum"));
    }
    return arts;
  }

  function makeArticle(num, chunk, kind) {
    var title = "", header = chunk.split("\n")[0].trim();
    var tm = chunk.match(/^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\(([^)]*)\)/);
    if (tm) title = tm[1].trim();
    var body = chunk.replace(/^\s*제\s*\d+\s*조(?:\s*의\s*\d+)?\s*(\([^)]*\))?\s*/, "").trim();
    return { num: num, title: title, header: header, body: body, full: chunk, kind: kind };
  }

  var MAX_ROW_TOK = 400; // 행 하나가 이보다 크면 문장 단위로 강제 분할 (diff 프리즈 방지)
  function tokCount(s) { return ((s || "").match(/\S+/g) || []).length; }

  function splitParagraphs(text) {
    text = text || "";
    var paras = text.split(/\n{2,}/).map(trimStr).filter(Boolean);
    if (paras.length <= 1) paras = text.split(/\n/).map(trimStr).filter(Boolean); // 통짜 → 줄 단위
    var out = [];
    paras.forEach(function (p) {
      if (tokCount(p) > MAX_ROW_TOK) chunkBySentence(p, MAX_ROW_TOK).forEach(function (c) { out.push(c); });
      else out.push(p);
    });
    if (!out.length && text.trim()) out = [text.trim()];
    return out.map(function (p, i) {
      return { num: "(문단 " + (i + 1) + ")", title: "", header: "", body: p, full: p, kind: "para" };
    });
  }
  function trimStr(s) { return s.trim(); }
  // 문장 종결부(다. / . / ! / ? / 。) 기준으로 나눠 maxTok 이하 청크로 묶는다.
  function chunkBySentence(p, maxTok) {
    var sentences = p.match(/[^.!?。\n]*[.!?。]+|\S[^.!?。\n]*$/g) || [p];
    var chunks = [], cur = "", curTok = 0;
    sentences.forEach(function (s) {
      var st = tokCount(s);
      if (curTok + st > maxTok && cur) { chunks.push(cur.trim()); cur = ""; curTok = 0; }
      cur += (cur ? " " : "") + s.trim(); curTok += st;
    });
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }

  function stats(articles) {
    var a = 0, ad = 0;
    (articles || []).forEach(function (x) { if (x.kind === "addendum") ad++; else a++; });
    return { total: (articles || []).length, articles: a, addenda: ad };
  }

  App.parser = { extractText: extractText, parseArticles: parseArticles, stats: stats, normNum: normNum };
})(window);
