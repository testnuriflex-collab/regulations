/* ============================================================================
   diff.js — 조문 매칭 + 단어 단위 LCS diff + 변경 분류
   ----------------------------------------------------------------------------
   계약(App.diff):
     build(oldText, newText) -> row[]
        row = {status, note, num, title, kind, cur, new, curHtml, newHtml}
        status: 'same'|'added'|'deleted'|'modified'
     renderDiffHtml(a,b) -> {left,right}   (del/ins 마크업)
     similarity(a,b)     -> 0..1
   의존: App.parser (parseArticles), App.util (esc)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});

  function tokenize(s) { return (s || "").match(/[^\s]+|\s+/g) || []; }

  // DP 행렬 크기 상한(≈2000×2000). 초과 시 단어단위 정렬을 포기하고 블록 치환으로
  // 폴백해 O(n²) 프리즈를 방지한다.
  var MAX_PRODUCT = 4000000;

  /* 공통 접두/접미 토큰을 먼저 잘라내고(대부분의 개정은 일부 자구만 바뀜) 남은
     가운데 구간에만 LCS 를 수행한다. 가운데 구간이 상한을 넘으면 블록 치환. */
  function lcsDiff(a, b) {
    var aN = a.length, bN = b.length, pre = 0, suf = 0, k;
    while (pre < aN && pre < bN && a[pre] === b[pre]) pre++;
    while (suf < (aN - pre) && suf < (bN - pre) && a[aN - 1 - suf] === b[bN - 1 - suf]) suf++;
    var aMid = a.slice(pre, aN - suf), bMid = b.slice(pre, bN - suf);
    var ops = [];
    for (k = 0; k < pre; k++) ops.push({ t: "eq", v: a[k] });
    if (aMid.length * bMid.length > MAX_PRODUCT) {
      for (k = 0; k < aMid.length; k++) ops.push({ t: "del", v: aMid[k] });
      for (k = 0; k < bMid.length; k++) ops.push({ t: "ins", v: bMid[k] });
    } else {
      var mid = lcsCore(aMid, bMid);
      for (k = 0; k < mid.length; k++) ops.push(mid[k]);
    }
    for (k = 0; k < suf; k++) ops.push({ t: "eq", v: a[aN - suf + k] });
    return ops;
  }

  // 잘라낸 가운데 구간에 대한 실제 LCS(행렬 + 역추적)
  function lcsCore(a, b) {
    var n = a.length, m = b.length, i, j;
    if (!n && !m) return [];
    var dp = [];
    for (i = 0; i <= n; i++) dp[i] = new Uint32Array(m + 1);
    for (i = n - 1; i >= 0; i--)
      for (j = m - 1; j >= 0; j--)
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    var ops = []; i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push({ t: "eq", v: a[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: "del", v: a[i] }); i++; }
      else { ops.push({ t: "ins", v: b[j] }); j++; }
    }
    while (i < n) ops.push({ t: "del", v: a[i++] });
    while (j < m) ops.push({ t: "ins", v: b[j++] });
    return ops;
  }

  function renderDiffHtml(oldStr, newStr) {
    var ops = lcsDiff(tokenize(oldStr), tokenize(newStr));
    var left = "", right = "", esc = App.util.esc;
    ops.forEach(function (op) {
      var v = esc(op.v);
      if (op.t === "eq") { left += v; right += v; }
      else if (op.t === "del") { left += '<del class="d">' + v + "</del>"; }
      else { right += '<ins class="a">' + v + "</ins>"; }
    });
    return { left: left, right: right };
  }

  function similarity(a, b) {
    var at = tokenize(a).filter(trim), bt = tokenize(b).filter(trim);
    if (at.length === 0 && bt.length === 0) return 1;
    var ops = lcsDiff(at, bt), eq = 0;
    ops.forEach(function (o) { if (o.t === "eq") eq++; });
    return (2 * eq) / (at.length + bt.length || 1);
  }
  function trim(t) { return t.trim(); }

  /* ---------- 조문 정렬: 번호 우선 → 유사도 보조 ---------- */
  function align(oldArts, newArts) {
    // 조문 마커가 없는 문단(kind:"para")도 정렬에 참여시킨다. "(문단 N)" 라벨이
    // 서로 같으면 위치 기준으로 짝지어지고, 아니면 아래 유사도 경로로 넘어간다.
    var pairs = [], usedNew = new Set(), newByNum = new Map();
    newArts.forEach(function (a, i) {
      if (!newByNum.has(a.num)) newByNum.set(a.num, []);
      newByNum.get(a.num).push(i);
    });
    var matched = new Map();
    oldArts.forEach(function (oa, oi) {
      var cand = newByNum.get(oa.num);
      if (cand && cand.length) { var ni = cand.shift(); matched.set(oi, ni); usedNew.add(ni); }
    });

    var cursor = 0;
    function flushTo(limit) {
      while (cursor < limit) { if (!usedNew.has(cursor)) pairs.push({ old: null, new: newArts[cursor] }); cursor++; }
      cursor = Math.max(cursor, limit);
    }
    oldArts.forEach(function (oa, oi) {
      if (matched.has(oi)) {
        var ni = matched.get(oi); flushTo(ni);
        pairs.push({ old: oa, new: newArts[ni] }); cursor = ni + 1;
      } else {
        var best = -1, bestSim = 0;
        for (var k = cursor; k < newArts.length; k++) {
          if (usedNew.has(k)) continue;
          var sim = similarity(oa.full, newArts[k].full);
          if (sim > bestSim) { bestSim = sim; best = k; }
        }
        // 번호가 다른 조문끼리 묶을 때는 임계값을 높인다. 한국어 법령 상투구
        // (…할 수 있다 등)의 우연한 겹침으로 별개 조문이 오매칭되는 것을 막고,
        // 진짜 조번 이동은 사용자가 ‘아래와 묶기’로 복구하도록 유도한다.
        if (best >= 0 && bestSim >= 0.62) {
          flushTo(best); usedNew.add(best);
          pairs.push({ old: oa, new: newArts[best] }); cursor = best + 1;
        } else pairs.push({ old: oa, new: null });
      }
    });
    for (var k = cursor; k < newArts.length; k++) if (!usedNew.has(k)) pairs.push({ old: null, new: newArts[k] });
    return pairs;
  }

  /* ---------- 변경 분류 + 비고 ---------- */
  function classify(pair) {
    if (!pair.old && pair.new) return { status: "added", note: "신설" };
    if (pair.old && !pair.new) return { status: "deleted", note: "삭제" };
    var a = pair.old.full.replace(/\s+/g, " ").trim();
    var b = pair.new.full.replace(/\s+/g, " ").trim();
    if (a === b) return { status: "same", note: "-" };
    var sim = similarity(pair.old.full, pair.new.full), note;
    if (sim >= 0.85) note = "자구수정";
    else if (sim >= 0.5) note = "일부개정";
    else note = "전부개정";
    if (pair.old.title && pair.new.title && pair.old.title !== pair.new.title) note += "·제목변경";
    return { status: "modified", note: note };
  }

  /* ---------- 행 생성 ---------- */
  function build(oldText, newText) {
    var oldArts = App.parser.parseArticles(oldText);
    var newArts = App.parser.parseArticles(newText);
    var pairs = align(oldArts, newArts);
    return pairs.map(function (p) {
      var c = classify(p);
      var curFull = p.old ? p.old.full : "";
      var newFull = p.new ? p.new.full : "";
      var curHtml, newHtml;
      if (c.status === "modified") { var d = renderDiffHtml(curFull, newFull); curHtml = d.left; newHtml = d.right; }
      else { curHtml = App.util.esc(curFull); newHtml = App.util.esc(newFull); }
      return {
        status: c.status, note: c.note,
        num: (p.old && p.old.num) || (p.new && p.new.num) || "",
        title: (p.old && p.old.title) || (p.new && p.new.title) || "",
        kind: (p.old && p.old.kind) || (p.new && p.new.kind) || "article",
        cur: curFull, new: newFull, curHtml: curHtml, newHtml: newHtml
      };
    });
  }

  App.diff = { build: build, renderDiffHtml: renderDiffHtml, similarity: similarity, lcsDiff: lcsDiff, tokenize: tokenize };
})(window);
