/* ============================================================================
   storage.js — 프로젝트 영속 저장소 (IndexedDB 우선 · localStorage 폴백)
   ----------------------------------------------------------------------------
   file:// 더블클릭 실행에서 IndexedDB 가 막히는 브라우저를 대비해
   IDB 실패 시 localStorage 로 자동 폴백한다.
   계약(App.storage):
     ready()            -> Promise (초기화)
     list()             -> Promise<project[]>   (updatedAt 내림차순)
     get(id)            -> Promise<project|null>
     save(project)      -> Promise<project>      (updatedAt 자동 갱신)
     remove(id)         -> Promise
     duplicate(id)      -> Promise<project>
   프로젝트 스키마: App.storage.blank() 참조
   의존: App.util (uuid)
   ============================================================================ */
(function (global) {
  "use strict";
  var App = (global.App = global.App || {});
  var DB_NAME = "gyujeong_daejo_v2";
  var STORE = "projects";
  var LS_KEY = "gjd_projects_v2";
  var db = null;
  var mode = "idb"; // 'idb' | 'ls'

  function blank() {
    var now = Date.now();
    return {
      id: App.util.uuid(),
      name: "제목 없는 개정안",
      regulation: "",   // 규정명
      revision: "",     // 개정 차수 (예: 제3차 개정)
      status: "draft",  // draft | review | done
      createdAt: now,
      updatedAt: now,
      step: 0,
      oldText: "", newText: "",
      oldName: "", newName: "",
      rows: [],
      edits: {},        // { rowIndex: {cur,new,note} }
      reason: "",       // 개정 이유
      gist: ""          // 주요 골자
    };
  }

  /* ---------- IndexedDB ---------- */
  function openIDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error("no-idb"));
      var req;
      try { req = global.indexedDB.open(DB_NAME, 1); }
      catch (e) { return reject(e); }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("idb-open-fail")); };
      req.onblocked = function () { reject(new Error("idb-blocked")); };
    });
  }
  function tx(store, writable) {
    return db.transaction(store, writable ? "readwrite" : "readonly").objectStore(store);
  }
  function idbReq(request) {
    return new Promise(function (res, rej) {
      request.onsuccess = function () { res(request.result); };
      request.onerror = function () { rej(request.error); };
    });
  }

  /* ---------- localStorage 폴백 ---------- */
  function lsAll() {
    try { return JSON.parse(global.localStorage.getItem(LS_KEY) || "{}"); }
    catch (e) { return {}; }
  }
  function lsWrite(map) { global.localStorage.setItem(LS_KEY, JSON.stringify(map)); }

  /* ---------- public ---------- */
  var readyPromise = null;
  function ready() {
    if (readyPromise) return readyPromise;
    readyPromise = openIDB().then(function (d) {
      db = d; mode = "idb";
    }).catch(function () {
      mode = "ls"; // 조용히 폴백
    });
    return readyPromise;
  }

  function list() {
    return ready().then(function () {
      if (mode === "idb") {
        return idbReq(tx(STORE).getAll()).then(sortDesc);
      }
      var map = lsAll();
      return sortDesc(Object.keys(map).map(function (k) { return map[k]; }));
    });
  }
  function sortDesc(arr) {
    return (arr || []).sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
  }

  function get(id) {
    return ready().then(function () {
      if (mode === "idb") return idbReq(tx(STORE).get(id)).then(function (r) { return r || null; });
      return lsAll()[id] || null;
    });
  }

  function save(project) {
    project.updatedAt = Date.now();
    return ready().then(function () {
      if (mode === "idb") return idbReq(tx(STORE, true).put(project)).then(function () { return project; });
      var map = lsAll(); map[project.id] = project; lsWrite(map); return project;
    });
  }

  function remove(id) {
    return ready().then(function () {
      if (mode === "idb") return idbReq(tx(STORE, true).delete(id));
      var map = lsAll(); delete map[id]; lsWrite(map);
    });
  }

  function duplicate(id) {
    return get(id).then(function (src) {
      if (!src) throw new Error("복제할 프로젝트를 찾을 수 없습니다.");
      var copy = JSON.parse(JSON.stringify(src));
      copy.id = App.util.uuid();
      copy.name = src.name + " (사본)";
      copy.createdAt = copy.updatedAt = Date.now();
      copy.status = "draft";
      return save(copy);
    });
  }

  App.storage = {
    blank: blank,
    ready: ready,
    list: list,
    get: get,
    save: save,
    remove: remove,
    duplicate: duplicate,
    mode: function () { return mode; }
  };
})(window);
