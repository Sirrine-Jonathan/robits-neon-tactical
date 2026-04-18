import React from "react";
import { Info } from "lucide-react";
import Modal from "./common/Modal";

interface PWAInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PWAInfoModal: React.FC<PWAInfoModalProps> = ({ isOpen, onClose }) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-sm border-2 border-cyan-500/30 rounded-2xl shadow-[0_0_50px_rgba(6,182,212,0.2)]"
      overlayClassName="backdrop-blur-xl"
      showCloseButton={true}
    >
      <div className="p-6 space-y-4 text-center">
        <Info size={48} className="text-cyan-400 mx-auto" />
        <h3 className="text-xl font-orbitron font-black text-white uppercase tracking-tighter">
          Install Robits PWA
        </h3>
        <p className="text-slate-100 text-sm font-rajdhani leading-relaxed">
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
    </Modal>
  );
};

export default PWAInfoModal;
