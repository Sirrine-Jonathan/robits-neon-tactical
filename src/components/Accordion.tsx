import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
export const Accordion: React.FC<{
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}> = ({ title, icon, children, defaultOpen = false }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-800 rounded-md overflow-hidden bg-slate-900/30">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2 text-xs font-black text-slate-400 uppercase tracking-widest hover:bg-slate-800/50 transition-colors" // Increased font size
      >
        <span className="flex items-center gap-2">
          {icon} {title}
        </span>
        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {isOpen && (
        <div className="p-2 border-t border-slate-800/50">{children}</div>
      )}
    </div>
  );
};
