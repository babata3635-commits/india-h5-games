/* KHELO24 Sun-Value bridge — shared by all exclusive local games.
 *
 * Games run inside an iframe on khelo24. This bridge talks to the parent
 * page over postMessage to spend Sun Value on in-game items.
 *
 * Protocol:
 *   game -> parent  { type: "khelo24:spend", id, sun, note }   (request)
 *   parent -> game  { type: "khelo24:balance", balance }        (push on change)
 *   parent -> game  { type: "khelo24:spend:result", id, ok, balance, reason }
 *
 * The bridge also listens for the parent's "khelo24:lang" push so in-game
 * item labels follow the site language (en | hi | zh).
 *
 * API:
 *   KHBridge.spend(id, sun, note, onOk) -> boolean  (false = request not sent)
 *   KHBridge.balance()                  -> number   (last known balance)
 *   KHBridge.on(event, fn)              -> subscribe: "balance" | "lang" | "ok" | "denied"
 *   KHBridge.lang()                     -> "en" | "hi" | "zh"
 *   KHBridge.t({en, hi, zh})            -> localized string
 */
(function (global) {
  "use strict";

  var listeners = { balance: [], lang: [], ok: [], denied: [] };
  var pending = {}; // id -> onOk callback
  var state = { balance: 0, lang: "en" };

  function send(msg) {
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*");
    } catch (e) { /* parent unreachable (e.g. opened as a file) */ }
  }

  function emit(event, payload) {
    (listeners[event] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { /* listener error must not break the game */ }
    });
  }

  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "khelo24:spend:result") {
      if (d.ok) {
        if (typeof d.balance === "number") state.balance = d.balance;
        emit("balance", state.balance);
        var cb = pending[d.id];
        delete pending[d.id];
        if (cb) cb();
        emit("ok", d);
      } else {
        if (typeof d.balance === "number") state.balance = d.balance;
        emit("balance", state.balance);
        emit("denied", d); // parent shows the recharge guide itself
      }
    } else if (d.type === "khelo24:balance") {
      if (typeof d.balance === "number") { state.balance = d.balance; emit("balance", state.balance); }
    } else if (d.type === "khelo24:lang") {
      if (d.lang) { state.lang = d.lang; emit("lang", d.lang); }
    }
  });

  // Ask for current state on load (parent replies via the messages above).
  send({ type: "khelo24:hello" });

  global.KHBridge = {
    spend: function (id, sun, note, onOk) {
      var reqId = id + "-" + Date.now() + "-" + Math.floor(Math.random() * 1e4);
      pending[reqId] = typeof onOk === "function" ? onOk : null;
      send({ type: "khelo24:spend", id: reqId, sun: sun, note: note || id });
      return true;
    },
    balance: function () { return state.balance; },
    on: function (event, fn) { if (listeners[event]) listeners[event].push(fn); },
    lang: function () { return state.lang; },
    t: function (strings) { return strings[state.lang] || strings.en; },
    fmt: function (n) { try { return n.toLocaleString("en-IN"); } catch (e) { return String(n); } },
  };
})(window);
