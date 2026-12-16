# Robits WebMCP Bridge (Chrome extension, load unpacked)

Lists and invokes Robits WebMCP tools from a signed-in Robits tab,
for agents/browsers without a `navigator.modelContext` invocation
surface. Session-based: sign in through the Robits web app first.
This extension never sees, asks for, or handles passwords, and the
sign-in/create-account tools are excluded.

## Install (load unpacked)

1. Open `chrome://extensions`, enable Developer mode.
2. Click "Load unpacked" and select this `extension/` folder.
3. Open https://robits.fun (or https://dev--robits.netlify.app) and sign in.
4. Click the extension icon, "List tools", pick a tool, edit JSON
   arguments, "Invoke". Results/errors show in the popup.

The content script bridges to `window.__robitsWebMCP` on the page,
which calls the same tool execute path as WebMCP with your existing
session. Rate limits and game rules apply server-side.

For headless bots with no browser, use a personal API token instead
(Profile > Settings > API Tokens); see /developers and /llms.txt.
