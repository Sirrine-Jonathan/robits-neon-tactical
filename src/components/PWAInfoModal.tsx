import React from "react";
import { X, Info } from "lucide-react";

interface PWAInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PWAInfoModal: React.FC<PWAInfoModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl">
      <div className="relative max-w-sm w-full bg-slate-900 border-2 border-cyan-500/30 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(6,182,212,0.2)] flex flex-col animate-in zoom-in duration-300">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/80 hover:bg-slate-700 text-white transition-colors"
        >
          <X size={20} />
        </button>

        <div className="p-6 space-y-4 text-center">
          <Info size={48} className="text-cyan-400 mx-auto" />
          <h3 className="text-xl font-orbitron font-black text-white uppercase tracking-tighter">
            Install Robits PWA
          </h3>
          <p className="text-slate-300 text-sm font-rajdhani leading-relaxed">
            Installing Robits as a Progressive Web App will give you a native app-like experience.
            You'll get a dedicated icon on your home screen or desktop, faster loading times, and potentially improved offline capabilities.
            Enjoy full-screen immersion without browser UI distractions!
          </p>
          <button
            onClick={onClose}
            className="mt-4 w-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black py-2 px-6 rounded-md text-sm transition-all transform hover:scale-105 active:scale-95 neon-glow-magenta"
          >
            Got It!
          </button>
        </div>
      </div>
    </div>
  );
};

export default PWAInfoModal;