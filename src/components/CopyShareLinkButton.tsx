import React, { useState } from "react";
import { toast } from "sonner";

/** Copies the public share URL for a game, with aria-live confirmation. */
export default function CopyShareLinkButton({
  shareId,
  className = "",
}: {
  shareId: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/game/${shareId}`;
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast.success("Link copied");
          } catch {
            toast.info(url);
          }
        }}
        className={`bg-slate-800 hover:bg-slate-700 text-cyan-300 px-3 py-2 rounded border border-slate-600 font-bold uppercase tracking-wider focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 ${className}`}
      >
        Copy Link
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </>
  );
}
