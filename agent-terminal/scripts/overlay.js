// OSC 52 clipboard. ttyd 1.7.7 registers no handler, so xterm.js dropped
// the sequence and a mouse drag stayed in the tmux buffer. Adapted from
// Claude Terminal ttyd-extras.js (heytcass #125). Clipboard READ requests
// (52;c;?) are refused: answering them would let anything that can write
// to the terminal read the user's clipboard.
(function (root) {
  "use strict";

  var OSC52_MAX = 1000000;
  var BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

  function b64ToBytes(b64) {
    if (typeof Buffer !== "undefined") return Uint8Array.from(Buffer.from(b64, "base64"));
    return Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
  }

  function decodeOsc52(data) {
    if (typeof data !== "string") return { kind: "invalid" };
    var i = data.indexOf(";");
    if (i === -1) return { kind: "invalid" };
    var payload = data.slice(i + 1);
    if (payload === "?") return { kind: "read" };
    if (payload.length > OSC52_MAX) return { kind: "oversize" };
    if (!BASE64.test(payload)) return { kind: "invalid" };
    try {
      return { kind: "write", text: new TextDecoder().decode(b64ToBytes(payload)) };
    } catch (e) {
      return { kind: "invalid" };
    }
  }

  var api = { decodeOsc52: decodeOsc52 };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }

  var win = root;
  var doc = win.document;

  function copyWithExecCommand(text) {
    var done = false;
    function onCopy(event) {
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
      event.stopImmediatePropagation();
      done = true;
    }
    doc.addEventListener("copy", onCopy, true);
    try {
      doc.execCommand("copy");
    } catch (e) {
      // Treated as not copied
    }
    doc.removeEventListener("copy", onCopy, true);
    return done;
  }

  function writeClipboard(text) {
    var clipboard = win.navigator.clipboard;
    if (win.isSecureContext && clipboard && typeof clipboard.writeText === "function") {
      return clipboard.writeText(text).then(
        function () { return true; },
        function () { return copyWithExecCommand(text); }
      );
    }
    return Promise.resolve(copyWithExecCommand(text));
  }

  var toast = null;
  var toastTimer = 0;
  function notify(message, ok) {
    if (!toast) {
      toast = doc.createElement("div");
      toast.setAttribute("role", "status");
      toast.style.cssText = "position:fixed;right:12px;bottom:72px;z-index:100000;" +
        "padding:6px 10px;border-radius:4px;font:13px sans-serif;" +
        "background:#1a1b26;pointer-events:none;transition:opacity .3s;";
      (doc.body || doc.documentElement).appendChild(toast);
    }
    toast.textContent = message;
    toast.style.color = ok ? "#c0caf5" : "#e0af68";
    toast.style.border = "1px solid " + (ok ? "#414868" : "#d97757");
    toast.style.opacity = "1";
    win.clearTimeout(toastTimer);
    toastTimer = win.setTimeout(function () { toast.style.opacity = "0"; }, ok ? 1500 : 5000);
  }

  function onOsc52(data) {
    var result = decodeOsc52(data);
    if (result.kind === "write" && result.text) {
      writeClipboard(result.text).then(function (ok) {
        notify(ok ? "Copied to clipboard"
          : "The browser blocked the copy. Hold Shift (Option on Mac) while dragging instead.", ok);
      });
    }
    return true;
  }

  var registered = null;
  function attach() {
    var term = win.term;
    if (!term || term === registered || !term.parser) return;
    registered = term;
    term.parser.registerOscHandler(52, onOsc52);
  }
  attach();
  win.setInterval(attach, 1000);
})(typeof self !== "undefined" ? self : this);

(function () {
  if (typeof document === "undefined") return;
  if (window.__grokBar) return;
  window.__grokBar = true;

  function termPaste(text) {
    if (!text) return;
    if (window.term && typeof window.term.paste === "function") {
      window.term.paste(text);
      return;
    }
    var ta = document.querySelector("textarea.xterm-helper-textarea");
    if (!ta) return;
    ta.focus();
    try {
      document.execCommand("insertText", false, text);
    } catch (e) {
      ta.value = text;
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  var bar = document.createElement("div");
  bar.id = "grok-bar";
  bar.innerHTML =
    '<button type="button" data-act="mic">Mic</button>' +
    '<button type="button" data-act="paste">Paste</button>' +
    '<button type="button" data-act="esc">Esc</button>' +
    '<button type="button" data-act="tab">Tab</button>' +
    '<button type="button" data-act="ctrlc">Ctrl-C</button>' +
    '<button type="button" data-act="enter">Enter</button>' +
    '<span id="grok-bar-status"></span>';

  var style = document.createElement("style");
  style.textContent =
    "#grok-bar{position:fixed;left:0;right:0;bottom:0;z-index:99999;" +
    "display:flex;gap:6px;align-items:center;flex-wrap:wrap;" +
    "padding:8px 10px calc(8px + env(safe-area-inset-bottom));" +
    "background:#16161e;border-top:1px solid #3b3b52;font:13px/1.2 system-ui,sans-serif}" +
    "#grok-bar button{background:#2a2a3d;color:#c0caf5;border:1px solid #414868;" +
    "border-radius:8px;padding:8px 10px;min-height:36px}" +
    "#grok-bar button.on{background:#7c3aed;border-color:#a78bfa;color:#fff}" +
    "#grok-bar-status{color:#9aa5ce;font-size:12px;flex:1;min-width:8em}" +
    ".xterm{padding-bottom:56px !important}";
  document.documentElement.appendChild(style);
  function mount() {
    if (!document.body) return;
    if (!document.getElementById("grok-bar")) document.body.appendChild(bar);
  }
  document.addEventListener("DOMContentLoaded", mount);
  mount();

  var status = function (t) {
    var el = document.getElementById("grok-bar-status");
    if (el) el.textContent = t || "";
  };

  var rec = null;
  var listening = false;
  var lastFinal = "";

  function stopMic() {
    listening = false;
    if (rec) {
      try { rec.stop(); } catch (e) {}
    }
    var btn = bar.querySelector('[data-act="mic"]');
    if (btn) btn.classList.remove("on");
  }

  function startMic() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      status("No speech API. Use Safari.");
      return;
    }
    rec = new SR();
    rec.lang = "en-CA";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    lastFinal = "";
    rec.onresult = function (ev) {
      var text = "";
      var final = false;
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        text += ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final = true;
      }
      text = (text || "").replace(/\s+/g, " ").trim();
      status(text || "Listening…");
      if (final && text && text !== lastFinal) {
        lastFinal = text;
        termPaste(text);
        stopMic();
        status("Inserted");
      }
    };
    rec.onerror = function (ev) {
      status(ev.error === "not-allowed" ? "Mic blocked. Open in a new Safari tab." : String(ev.error || "mic error"));
      stopMic();
    };
    rec.onend = function () {
      listening = false;
      var btn = bar.querySelector('[data-act="mic"]');
      if (btn) btn.classList.remove("on");
    };
    listening = true;
    bar.querySelector('[data-act="mic"]').classList.add("on");
    status("Listening…");
    try { rec.start(); } catch (e) {
      status("Mic failed");
      stopMic();
    }
  }

  bar.addEventListener("click", function (e) {
    var act = e.target && e.target.getAttribute && e.target.getAttribute("data-act");
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    if (act === "mic") {
      if (listening) stopMic();
      else startMic();
      return;
    }
    if (act === "paste") {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(termPaste).catch(function () {
          var t = window.prompt("Paste into terminal");
          if (t) termPaste(t);
        });
      } else {
        var t2 = window.prompt("Paste into terminal");
        if (t2) termPaste(t2);
      }
      return;
    }
    if (act === "esc") termPaste("\u001b");
    if (act === "tab") termPaste("\t");
    if (act === "ctrlc") termPaste("\u0003");
    if (act === "enter") termPaste("\r");
  });
})();
