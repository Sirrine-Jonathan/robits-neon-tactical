import React, { useState } from 'react';
import { Bug } from 'lucide-react';
import DefectReportModal from './DefectReportModal';

interface FeedbackButtonProps {
  gameId?: string;
  variant?: 'nav' | 'sidebar' | 'footer';
  label?: string;
}

const FeedbackButton: React.FC<FeedbackButtonProps> = ({ gameId, variant = 'nav', label }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (variant === 'sidebar') {
    return (
      <>
        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-3 px-3 py-2 bg-slate-800/50 hover:bg-slate-700 text-slate-200 hover:text-red-400 rounded text-sm font-bold transition-all border border-slate-700/30 hover:border-red-500/30 group w-full"
        >
          <div className="p-1.5 bg-slate-900/50 rounded text-slate-300 group-hover:text-red-500 transition-colors">
            <Bug size={14} />
          </div>
          {label || "REPORT DEFECT"}
        </button>
        <DefectReportModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} gameId={gameId} />
      </>
    );
  }
  
  if (variant === 'footer') {
      return (
        <>
            <button
                onClick={() => setIsModalOpen(true)}
                className="flex items-center gap-2 text-slate-400 hover:text-red-400 transition-colors uppercase text-xs font-black tracking-widest group"
            >
                <Bug size={14} className="group-hover:animate-pulse" />
                {label || "Report Issue"}
            </button>
            <DefectReportModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} gameId={gameId} />
        </>
      )
  }

  // Nav default
  return (
    <>
      <button
        onClick={() => setIsModalOpen(true)}
        className="flex items-center gap-2 px-2 py-2 sm:px-4 rounded font-orbitron font-bold text-xs transition-all text-slate-200 hover:text-red-400 hover:bg-slate-800/50"
        aria-label="Report Bug"
      >
        <Bug size={18} />
        <span className="hidden sm:inline">{label || "BUG"}</span>
      </button>
      <DefectReportModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} gameId={gameId} />
    </>
  );
};

export default FeedbackButton;

