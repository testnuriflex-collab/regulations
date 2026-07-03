/* ============================================================================
   ui.js — 공통 유틸 + UI 프리미티브
   ----------------------------------------------------------------------------
   계약(App.util): $, $$, esc, escAttr, debounce, uuid, fmtDate, byteLen
   계약(App.ui):  toast(msg,type), spinner(label), confirm(opts)->Promise<bool>,
                  modal(opts)->{close}, renderStepper(el, steps, active, onJump)
   의존: 없음 (가장 먼저 로드)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});

  /* ---------- util ---------- */
  var util = {
    $: function (sel, root) { return (root || document).querySelector(sel); },
    $$: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); },
    esc: function (s) {
      return (s == null ? "" : String(s)).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    },
    escAttr: function (s) { return util.esc(s).replace(/\n/g, " "); },
    debounce: function (fn, wait) {
      var t;
      return function () {
        var ctx = this, args = arguments;
        clearTimeout(t);
        t = setTimeout(function () { fn.apply(ctx, args); }, wait);
      };
    },
    uuid: function () {
      if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
      return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    },
    fmtDate: function (ts) {
      if (!ts) return "-";
      var d = new Date(ts), now = Date.now(), diff = now - ts;
      if (diff < 60000) return "방금 전";
      if (diff < 3600000) return Math.floor(diff / 60000) + "분 전";
      if (diff < 86400000) return Math.floor(diff / 3600000) + "시간 전";
      var pad = function (n) { return n < 10 ? "0" + n : "" + n; };
      return d.getFullYear() + "." + pad(d.getMonth() + 1) + "." + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    },
    byteLen: function (s) { return (s || "").replace(/\s/g, "").length; }
  };
  App.util = util;

  /* ---------- toast ---------- */
  var toastTimer;
  function ensureToast() {
    var t = document.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.className = "toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    return t;
  }
  function toast(msg, type) {
    var t = ensureToast();
    t.textContent = msg;
    t.className = "toast show" + (type ? " toast-" + type : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "toast"; }, type === "error" ? 4200 : 2600);
  }

  function spinner(label) {
    return '<span class="spinner" aria-hidden="true"></span>' + (label ? " " + util.esc(label) : "");
  }

  /* ---------- modal ---------- */
  function modal(opts) {
    opts = opts || {};
    var overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    if (opts.title) overlay.setAttribute("aria-label", opts.title);

    var box = document.createElement("div");
    box.className = "modal-box";
    box.innerHTML =
      (opts.title ? '<h3 class="modal-title">' + util.esc(opts.title) + "</h3>" : "") +
      (opts.bodyHtml ? '<div class="modal-body">' + opts.bodyHtml + "</div>" : "") +
      '<div class="modal-actions"></div>';
    overlay.appendChild(box);

    var lastFocus = document.activeElement;
    function close() {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); close(); if (opts.onCancel) opts.onCancel(); }
      if (e.key === "Tab") {
        var f = util.$$("button,input,textarea,select,[tabindex]", box).filter(function (x) { return !x.disabled; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    overlay.addEventListener("mousedown", function (e) {
      if (e.target === overlay && opts.dismissable !== false) { close(); if (opts.onCancel) opts.onCancel(); }
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);

    var actions = util.$(".modal-actions", box);
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement("button");
      b.className = "btn " + (a.variant || "btn-plain") + " btn-sm";
      b.type = "button";
      b.textContent = a.label;
      b.addEventListener("click", function () { if (a.onClick) a.onClick(close); else close(); });
      actions.appendChild(b);
    });
    var focusEl = util.$("[autofocus]", box) || util.$("button", actions) || box;
    if (focusEl && focusEl.focus) focusEl.focus();
    return { close: close, box: box, overlay: overlay };
  }

  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      modal({
        title: opts.title || "확인",
        bodyHtml: '<p class="modal-text">' + util.esc(opts.message || "") + "</p>",
        actions: [
          { label: opts.cancelLabel || "취소", variant: "btn-plain", onClick: function (close) { close(); resolve(false); } },
          { label: opts.okLabel || "확인", variant: opts.danger ? "btn-danger" : "btn-primary", onClick: function (close) { close(); resolve(true); } }
        ],
        onCancel: function () { resolve(false); }
      });
    });
  }

  /* ---------- stepper ---------- */
  function renderStepper(el, steps, active, onJump) {
    el.innerHTML = "";
    steps.forEach(function (s, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "step" + (i === active ? " current" : "") + (i < active ? " done" : "");
      b.setAttribute("aria-current", i === active ? "step" : "false");
      b.disabled = !!s.locked;
      b.innerHTML = '<span class="step-num">' + (i < active ? "✓" : (i + 1)) + "</span>" +
        '<span class="step-label">' + util.esc(s.label) + "</span>";
      b.addEventListener("click", function () { if (onJump) onJump(i); });
      el.appendChild(b);
    });
  }

  App.ui = {
    toast: toast,
    spinner: spinner,
    modal: modal,
    confirm: confirmDialog,
    renderStepper: renderStepper
  };
})(window);
