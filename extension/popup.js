const out = document.getElementById("out");
const toolSelect = document.getElementById("tool");

async function send(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab.");
  return chrome.tabs.sendMessage(tab.id, message);
}

document.getElementById("list").addEventListener("click", async () => {
  out.textContent = "Listing...";
  try {
    const res = await send({ type: "robits-list-tools" });
    if (!res?.ok) throw new Error(res?.error || "Could not list tools.");
    toolSelect.replaceChildren(...res.result
      .filter((t) => t.name !== "robits_create_account" && t.name !== "robits_sign_in")
      .map((t) => new Option(t.name, t.name)));
    out.textContent = JSON.stringify(res.result, null, 2);
  } catch (e) { out.textContent = `Error: ${e.message}`; }
});

document.getElementById("invoke").addEventListener("click", async () => {
  out.textContent = "Invoking...";
  try {
    const args = JSON.parse(document.getElementById("args").value || "{}");
    const res = await send({ type: "robits-invoke", name: toolSelect.value, args });
    if (!res?.ok) throw new Error(res?.error || "Invoke failed.");
    out.textContent = JSON.stringify(res.result, null, 2);
  } catch (e) { out.textContent = `Error: ${e.message}`; }
});
