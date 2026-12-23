import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { pushToDataLayer } from "../../utils/gtm";
import { track } from "../../analytics";

interface AccordionProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  tutorialTarget?: string;
}

export const Accordion: React.FC<AccordionProps> = ({
  title,
  icon,
  children,
  defaultOpen = false,
  tutorialTarget,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="shrink-0 border border-slate-800 rounded-md overflow-hidden bg-slate-900/30">
      <button
        data-tutorial-target={tutorialTarget}
        aria-expanded={isOpen}
        onClick={() => {
          const nextState = !isOpen;
          setIsOpen(nextState);
          track("sidebar_section_toggled", { section: title.toLowerCase().replaceAll(" ", "_"), open: nextState, surface: "desktop_sidebar" });
          if (nextState && title === "Game Info") track("game_info_opened", { surface: "desktop_sidebar" });
          if (nextState && title === "Intel") track("intel_opened", { surface: "desktop_sidebar" });
          if (nextState) {
            pushToDataLayer({
              event: "accordion_opened",
              title: title,
            });
          }
        }}
        className="w-full shrink-0 flex items-center justify-between p-2 text-xs font-black text-slate-400 uppercase tracking-widest hover:bg-slate-800/50 transition-colors" // Increased font size
      >
        <span className="flex items-center gap-2">
          {icon} {title}
        </span>
        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {/* No inner scroll region: the sidebar itself scrolls, so open
          accordions grow to full height and titles never clip. */}
      {isOpen && (
        <div role="region" aria-label={title} className="p-2 border-t border-slate-800/50">
          {children}
        </div>
      )}
    </div>
  );
};
