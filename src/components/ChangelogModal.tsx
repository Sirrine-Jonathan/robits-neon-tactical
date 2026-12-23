import React, { useEffect, useState } from "react";
import Modal from "./common/Modal";
import { CHANGELOG_ENTRIES, type ChangelogEntry } from "../changelog";

/**
 * What's new modal. Presentational only: ChangelogGate decides
 * when the automatic announcement shows and what dismissal
 * records; the footer opens this same modal with every entry for
 * past changes, signed in or out, and that never marks seen.
 *
 * Accessibility comes from the shared Modal (role="dialog",
 * aria-modal, focus trap, Escape to close, focus returned to the
 * opener) plus real headings, a list of changes, and <time> dates
 * here, so a screen reader gets the same structure sighted
 * players see.
 */

const formatDate = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

export const ChangelogEntryList: React.FC<{ entries: ChangelogEntry[] }> = ({
  entries,
}) => (
  <div className="space-y-6">
    {entries.map((entry) => (
      <section key={entry.version} aria-labelledby={`changelog-v${entry.version}`}>
        <h3
          id={`changelog-v${entry.version}`}
          className="text-base font-orbitron font-bold text-cyan-300"
        >
          {entry.title}
        </h3>
        <p className="text-xs uppercase tracking-widest text-slate-400">
          <time dateTime={entry.date}>{formatDate(entry.date)}</time>
        </p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-left text-sm leading-relaxed text-slate-200">
          {entry.changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

interface ChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Entries to show first; past entries expand in place. */
  entries: ChangelogEntry[];
}

const ChangelogModal: React.FC<ChangelogModalProps> = ({
  isOpen,
  onClose,
  entries,
}) => {
  const [showPast, setShowPast] = useState(false);

  // Each opening starts from the entries it was opened with, not
  // wherever the past-changes toggle was left last time.
  useEffect(() => {
    if (isOpen) setShowPast(false);
  }, [isOpen]);

  const hasPast = entries.length < CHANGELOG_ENTRIES.length;
  const visible = showPast ? CHANGELOG_ENTRIES : entries;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <h2 className="text-lg font-orbitron font-black uppercase tracking-wide text-white">
          What&apos;s new in Robits
        </h2>
      }
      className="max-w-lg border-2 border-cyan-500/30 rounded-2xl shadow-[0_0_50px_rgba(6,182,212,0.2)]"
      overlayClassName="backdrop-blur-xl"
    >
      <div className="max-h-[75dvh] overflow-y-auto p-6">
        <ChangelogEntryList entries={visible} />
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-md bg-cyan-600 px-6 py-3 text-sm font-black uppercase tracking-widest text-white transition-colors hover:bg-cyan-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Got it
          </button>
          {hasPast && (
            <button
              type="button"
              onClick={() => setShowPast((value) => !value)}
              aria-expanded={showPast}
              className="w-full rounded-md px-6 py-2 text-sm font-bold text-cyan-300 underline underline-offset-4 transition-colors hover:text-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              {showPast ? "Hide past changes" : "See past changes"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default ChangelogModal;
