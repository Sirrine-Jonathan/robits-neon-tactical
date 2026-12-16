// Content script: bridges popup <-> page. The page exposes
// window.__robitsWebMCP (same tools/execute path as WebMCP).
// Session-based only; this extension never sees or handles passwords.
function pageCall(action, name, args) {
  return new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const onMessage = (event) => {
      if (event.source !== window || event.data?.__robitsBridge !== id) return;
      window.removeEventListener("message", onMessage);
      resolve(event.data);
    };
    window.addEventListener("message", onMessage);
    const script = document.createElement("script");
    script.textContent = `(${async (id, action, name, args) => {
      try {
        const bridge = window.__robitsWebMCP;
        if (!bridge) throw new Error("Robits WebMCP bridge not found on this page. Reload the Robits tab.");
        const result = action === "list" ? bridge.tools : await bridge.invoke(name, args);
        window.postMessage({ __robitsBridge: id, ok: true, result }, "*");
      } catch (e) {
        window.postMessage({ __robitsBridge: id, ok: false, error: e?.message || String(e) }, "*");
      }
    }})(${JSON.stringify(id)}, ${JSON.stringify(action)}, ${JSON.stringify(name)}, ${JSON.stringify(args ?? {})});`;
    document.documentElement.appendChild(script);
    script.remove();
    setTimeout(() => resolve({ ok: false, error: "Timed out waiting for page bridge." }), 30000);
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "robits-list-tools") {
    pageCall("list").then(sendResponse);
    return true;
  }
  if (message?.type === "robits-invoke") {
    pageCall("invoke", message.name, message.args).then(sendResponse);
    return true;
  }
  return false;
});
