import React, { useMemo, useState } from "react";
import { WEBMCP_TOOLS } from "../services/webmcp";
import { getAuthToken } from "../services/authService";

/**
 * In-page WebMCP tester for agents/browsers without a
 * navigator.modelContext invocation surface. Lists the registered
 * tools, lets you pick one, edit JSON arguments, and invoke it
 * through the exact same execute path WebMCP uses, with the
 * existing signed-in session. Sign-in / create-account tools are
 * excluded: never type a password into this tester; sign in
 * through the normal login page first.
 */
const EXCLUDED = new Set(["robits_create_account", "robits_sign_in"]);

function exampleArgs(schema: any): string {
  const props = schema?.properties ?? {};
  const example: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries<any>(props)) {
    if (prop?.type === "integer" || prop?.type === "number") example[key] = 1;
    else if (prop?.type === "array") example[key] = [];
    else if (prop?.type === "boolean") example[key] = true;
    else example[key] = "";
  }
  return JSON.stringify(example, null, 2);
}

const WebMcpTester: React.FC = () => {
  const tools = useMemo(
    () => WEBMCP_TOOLS.filter((t) => !EXCLUDED.has(t.name)),
    []
  );
  const [selectedName, setSelectedName] = useState(tools[0]?.name ?? "");
  const selected = tools.find((t) => t.name === selectedName) ?? tools[0];
  const [argsText, setArgsText] = useState(() =>
    selected ? exampleArgs(selected.inputSchema) : "{}"
  );
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = !!getAuthToken();
  const modelContextAvailable =
    typeof navigator !== "undefined" && !!(navigator as any).modelContext;

  const choose = (name: string) => {
    setSelectedName(name);
    const tool = tools.find((t) => t.name === name);
    setArgsText(tool ? exampleArgs(tool.inputSchema) : "{}");
    setResult(null);
    setError(null);
  };

  const invoke = async () => {
    if (!selected) return;
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const args = argsText.trim() ? JSON.parse(argsText) : {};
      const output = await selected.execute(args);
      setResult(JSON.stringify(output, null, 2));
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="webmcp-tester-heading" className="space-y-3">
      <h2 id="webmcp-tester-heading" className="text-lg font-black uppercase tracking-widest">
        WebMCP tester (no modelContext needed)
      </h2>
      <p className="text-sm text-slate-300">
        Some agent browsers can sign in but cannot call{" "}
        <code>navigator.modelContext</code> tools. This tester invokes the same
        registered tools through the same execute path, using your existing
        session. Session:{" "}
        <strong>{signedIn ? "signed in" : "not signed in"}</strong>.{" "}
        <code>navigator.modelContext</code> in this browser:{" "}
        <strong>{modelContextAvailable ? "available" : "not available"}</strong>.
      </p>
      <p role="note" className="rounded border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-200">
        Sign-in and create-account tools are excluded here on purpose. Never
        type a password into this tester or its JSON editor. Sign in through
        the normal login page first, then use the tools below.
      </p>
      <div>
        <label htmlFor="webmcp-tool" className="block text-xs font-bold uppercase tracking-wider text-slate-300">
          Tool
        </label>
        <select
          id="webmcp-tool"
          value={selectedName}
          onChange={(e) => choose(e.target.value)}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
        >
          {tools.map((tool) => (
            <option key={tool.name} value={tool.name}>
              {tool.name}
            </option>
          ))}
        </select>
        {selected && <p className="mt-1 text-sm text-slate-400">{selected.description}</p>}
      </div>
      <div>
        <label htmlFor="webmcp-args" className="block text-xs font-bold uppercase tracking-wider text-slate-300">
          Arguments (JSON)
        </label>
        <textarea
          id="webmcp-args"
          value={argsText}
          onChange={(e) => setArgsText(e.target.value)}
          rows={6}
          spellCheck={false}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
        />
        {selected && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-cyan-300">
              Input schema
            </summary>
            <pre className="mt-1 overflow-x-auto rounded bg-slate-950 p-3 text-xs text-slate-300">
              {JSON.stringify(selected.inputSchema, null, 2)}
            </pre>
          </details>
        )}
      </div>
      <button
        type="button"
        onClick={invoke}
        disabled={busy || !selected}
        className="rounded bg-cyan-500 px-4 py-2 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
      >
        {busy ? "Invoking..." : `Invoke ${selected?.name ?? "tool"}`}
      </button>
      {error && (
        <div role="alert" className="rounded border border-red-500/50 bg-red-500/10 p-3">
          <p className="text-xs font-black uppercase tracking-wider text-red-300">Error</p>
          <pre className="mt-1 whitespace-pre-wrap text-sm text-red-200">{error}</pre>
        </div>
      )}
      {result !== null && (
        <div role="status" className="rounded border border-emerald-500/50 bg-emerald-500/10 p-3">
          <p className="text-xs font-black uppercase tracking-wider text-emerald-300">Result</p>
          <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap text-sm text-emerald-100">{result}</pre>
        </div>
      )}
    </section>
  );
};

export default WebMcpTester;
