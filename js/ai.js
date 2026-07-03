/* ============================================================================
   ai.js — AI 공급자 추상화 (데모 / Anthropic Claude / OpenAI 호환)
   ----------------------------------------------------------------------------
   API 키는 localStorage 에만 저장(브라우저 로컬). 데모 모드는 규칙 기반으로
   전 기능을 오프라인 체험 가능.
   계약(App.ai):
     getConfig()               -> {provider,model,key,endpoint}
     setConfig(cfg)            -> void (localStorage 저장)
     isLive()                  -> bool
     testConnection()          -> Promise<{ok,message}>
     suggest(kind, payload)    -> Promise<{text, live, blocks?}>
        kind: 'revise'|'polish'|'note'|'reasonGist'
   의존: 없음
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});
  var LS = "gjd_ai_config_v2";

  var DEFAULTS = {
    provider: "demo", // demo | anthropic | openai
    model: "",
    key: "",
    endpoint: ""
  };
  function getConfig() {
    try {
      var c = JSON.parse(global.localStorage.getItem(LS) || "{}");
      return Object.assign({}, DEFAULTS, c);
    } catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function setConfig(cfg) {
    var cur = getConfig();
    global.localStorage.setItem(LS, JSON.stringify(Object.assign(cur, cfg)));
  }
  function isLive() {
    var c = getConfig();
    if (c.provider === "demo") return false;
    return !!c.key && !!effectiveEndpoint(c);
  }
  function effectiveEndpoint(c) {
    if (c.endpoint) return c.endpoint;
    if (c.provider === "anthropic") return "https://api.anthropic.com/v1/messages";
    return ""; // openai 호환은 엔드포인트 필수
  }
  function defaultModel(c) {
    if (c.model) return c.model;
    return c.provider === "anthropic" ? "claude-3-5-sonnet-latest" : "gpt-4o-mini";
  }

  /* ---------- 실 호출 ---------- */
  function callLLM(prompt, maxTokens) {
    var c = getConfig(), url = effectiveEndpoint(c);
    if (!url || !c.key) return Promise.reject(new Error("API 엔드포인트 또는 키가 설정되지 않았습니다."));
    if (c.provider === "anthropic") return callAnthropic(c, url, prompt, maxTokens);
    return callOpenAI(c, url, prompt, maxTokens);
  }
  function callAnthropic(c, url, prompt, maxTokens) {
    return fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": c.key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({ model: defaultModel(c), max_tokens: maxTokens || 1024, messages: [{ role: "user", content: prompt }] })
    }).then(readResponse).then(function (data) {
      return (data.content && data.content[0] && data.content[0].text) || "";
    });
  }
  function callOpenAI(c, url, prompt, maxTokens) {
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "authorization": "Bearer " + c.key },
      body: JSON.stringify({ model: defaultModel(c), max_tokens: maxTokens || 1024, messages: [{ role: "user", content: prompt }] })
    }).then(readResponse).then(function (data) {
      return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
    });
  }
  function readResponse(res) {
    if (!res.ok) {
      return res.text().then(function (t) {
        throw new Error("API 응답 오류 (" + res.status + ")" + (t ? ": " + t.slice(0, 160) : ""));
      });
    }
    return res.json();
  }

  function testConnection() {
    var c = getConfig();
    if (c.provider === "demo") return Promise.resolve({ ok: true, message: "데모 모드입니다. 규칙 기반으로 동작합니다." });
    if (!c.key) return Promise.resolve({ ok: false, message: "API 키를 입력하세요." });
    if (!effectiveEndpoint(c)) return Promise.resolve({ ok: false, message: "엔드포인트 URL 을 입력하세요." });
    return callLLM("한 단어로만 답하세요: 연결", 16)
      .then(function () { return { ok: true, message: "연결에 성공했습니다." }; })
      .catch(function (e) { return { ok: false, message: e.message || "연결에 실패했습니다." }; });
  }

  /* ---------- 프롬프트 ---------- */
  function buildPrompt(kind, p) {
    var base = "당신은 한국 회사 규정 개정 실무 전문가입니다. 답변은 한국어로 간결하게, 법제 표준 용어를 사용하세요.\n\n";
    if (kind === "revise")
      return base + "다음 현행 조문과 개정 배경을 보고 (1) 개정안 초안 (2) 자구 다듬기 제안 (3) 신구대조표 비고 문구 (4) 검토 포인트를 제시하세요.\n\n[현행/대상]\n" + (p.target || "") + "\n\n[개정 배경]\n" + (p.bg || "(미입력)");
    if (kind === "polish")
      return base + "다음 조문의 자구를 법령 표준에 맞게 다듬어 개정안 문구만 출력하세요. 의미는 유지합니다.\n\n" + (p.target || "");
    if (kind === "note")
      return base + "다음 현행→개정안 변경에 대한 신구대조표 비고란 문구를 한 줄로 제시하세요(예: 자구수정, 신설, 제명변경).\n\n[현행]\n" + (p.cur || "") + "\n\n[개정안]\n" + (p.new || "");
    if (kind === "reasonGist")
      return base + "다음 신구대조표 변경 내역을 근거로 '개정 이유'와 '주요 골자'를 각각 3~5줄로 작성하세요. 형식:\n개정이유:\n- ...\n주요골자:\n- ...\n\n[변경 내역]\n" + (p.summary || "");
    return base + (p.target || "");
  }

  function suggest(kind, payload) {
    if (isLive()) {
      return callLLM(buildPrompt(kind, payload), 1200)
        .then(function (text) { return { text: text, live: true }; })
        .catch(function (e) {
          var demo = App.aiDemo.run(kind, payload);
          demo.fallbackError = e.message;
          return demo;
        });
    }
    return new Promise(function (r) { setTimeout(function () { r(App.aiDemo.run(kind, payload)); }, 300); });
  }

  App.ai = {
    getConfig: getConfig, setConfig: setConfig, isLive: isLive,
    testConnection: testConnection, suggest: suggest,
    effectiveEndpoint: effectiveEndpoint, defaultModel: defaultModel
  };

  /* ==========================================================================
     규칙 기반 데모 엔진 — 오프라인 전 기능 체험
     ========================================================================== */
  var ART_RE = /제\s*\d+\s*조(?:\s*의\s*\d+)?/;
  function demoRevise(p) {
    var t = (p.target || "").trim(), bg = (p.bg || "").trim();
    var m = t.match(ART_RE), num = m ? m[0].replace(/\s+/g, "") : "해당 조문";
    var body = t.replace(/^.*?제\s*\d+\s*조(?:\s*의\s*\d+)?\s*(\([^)]*\))?/, "").trim() || t;
    var refined = body.replace(/하여야 한다/g, "해야 한다").replace(/\s{2,}/g, " ").trim();
    var draft = num + " " + refined + (/(반차|반일)/.test(bg) ? " 이 경우 반일 단위로 분할하여 사용할 수 있다." : "");
    var note = /신설/.test(bg) ? "신설" : /(삭제|폐지)/.test(bg) ? "삭제" : "자구수정";
    var blocks = [
      { h: "개정안 초안", b: draft },
      { h: "자구 다듬기 제안", b:
        "· 「할 수 있다」(임의)와 「해야 한다」(의무)를 명확히 구분했습니다.\n" +
        "· 중복·모호 표현을 정리하고 법령 표준 용어에 맞췄습니다.\n" +
        (bg ? "· 개정 배경(\"" + bg.slice(0, 40) + (bg.length > 40 ? "…" : "") + "\")을 반영한 단서 조항을 검토하세요." : "· 개정 배경을 입력하면 맞춤 단서 조항을 제안합니다.") },
      { h: "비고란 문구", b: note + (/\(([^)]*)\)/.test(t) ? " · 제명 유지" : "") },
      { h: "검토 포인트", b: "· 상위 법령·타 규정과의 상충 여부\n· 부칙(시행일·경과조치) 필요 여부\n· 별표·서식 연동 조항 점검" }
    ];
    return { blocks: blocks, text: blocks.map(function (b) { return "[" + b.h + "]\n" + b.b; }).join("\n\n"), live: false };
  }
  function demoPolish(p) {
    var t = (p.target || "").trim();
    var out = t.replace(/하여야 한다/g, "해야 한다").replace(/\s{2,}/g, " ").replace(/등을 등을/g, "등을").trim();
    return { text: out, live: false, blocks: [{ h: "다듬은 문구", b: out }] };
  }
  function demoNote(p) {
    var sim = App.diff ? App.diff.similarity(p.cur || "", p.new || "") : 0.9;
    var note = !p.cur ? "신설" : !p.new ? "삭제" : sim >= 0.85 ? "자구수정" : sim >= 0.5 ? "일부개정" : "전부개정";
    return { text: note, live: false, blocks: [{ h: "비고 제안", b: note }] };
  }
  function demoReasonGist(p) {
    var s = (p.summary || "");
    var added = (s.match(/신설/g) || []).length, del = (s.match(/삭제/g) || []).length, mod = (s.match(/(자구수정|일부개정|전부개정)/g) || []).length;
    var reason =
      "개정이유:\n" +
      "- 관련 법령 개정 및 실무 운영상 변화를 반영하기 위함.\n" +
      "- 조문 간 용어·표현을 정비하여 해석상 혼선을 방지하기 위함.\n" +
      (added ? "- 규율 공백이 있던 사항에 대한 근거 조문을 신설하기 위함.\n" : "");
    var gist =
      "주요골자:\n" +
      (mod ? "- 총 " + mod + "개 조문의 자구를 정비함.\n" : "") +
      (added ? "- 신설 조문 " + added + "개를 추가함.\n" : "") +
      (del ? "- 불필요한 조문 " + del + "개를 삭제함.\n" : "") +
      "- 부칙에 시행일 및 경과조치를 규정함.";
    return { text: reason + "\n\n" + gist, live: false, blocks: [{ h: "개정 이유", b: reason }, { h: "주요 골자", b: gist }] };
  }
  App.aiDemo = {
    run: function (kind, p) {
      if (kind === "polish") return demoPolish(p);
      if (kind === "note") return demoNote(p);
      if (kind === "reasonGist") return demoReasonGist(p);
      return demoRevise(p);
    }
  };
})(window);
