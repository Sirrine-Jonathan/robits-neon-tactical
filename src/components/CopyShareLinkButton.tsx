import React, { useState } from "react";
import { toast } from "sonner";
import { track } from "../analytics";

/** Copies the public share URL for a game, with aria-live confirmation. */
export default function CopyShareLinkButton({
  shareId,
  className = "",
  label = "Copy Link",
}: {
  shareId: string;
  className?: string;
  label?: string;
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
            track("invite_link_copied", { surface: "share_link" });
            setCopied(true);
            toast.success("Invite link copied");
          } catch {
            toast.info(url);
          }
        }}
        className={`bg-slate-800 hover:bg-slate-700 text-cyan-300 px-3 py-2 rounded border border-slate-600 font-bold uppercase tracking-wider focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 ${className}`}
      >
        {label}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </>
  );
}
