import React, { useState, useEffect } from "react";
import { X, ExternalLink, ShieldCheck, Zap } from "lucide-react";
import { pushToDataLayer } from "../utils/gtm";
import { isPortalLocation } from "../portalMode";

interface AdOverlayProps {
  onClose: () => void;
  isPremium?: boolean;
}

const AdOverlay: React.FC<AdOverlayProps> = ({ onClose, isPremium }) => {
  const [countdown, setCountdown] = useState(5);
  const [canClose, setCanClose] = useState(false);
  const adsEnabled = !isPortalLocation() && import.meta.env.VITE_ADS_ENABLED === 'true';
  const publisherId = import.meta.env.VITE_ADS_PUBLISHER_ID || '1113625656789279';
  const adSlot = import.meta.env.VITE_ADS_AD_SLOT || 'YOUR_AD_SLOT';

  useEffect(() => {
    if (!adsEnabled) return;
    // Initialize Google AdSense
    try {
      (window as any).adsbygoogle = (window as any).adsbygoogle || [];
      (window as any).adsbygoogle.push({});
      
      pushToDataLayer({
        event: 'ad_impression',
        ad_format: 'interstitial_overlay'
      });
    } catch (e) {
      console.error("AdSense error:", e);
    }
  }, [adsEnabled]);

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      setCanClose(true);
    }
  }, [countdown]);

  if (isPremium || !adsEnabled) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center safe-area-overlay bg-black/90 backdrop-blur-xl">
      <div className="relative max-w-lg w-full bg-slate-900 border-2 border-cyan-500/30 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(6,182,212,0.2)] flex flex-col animate-in zoom-in duration-300">
        {/* Ad Content */}
        <div className="aspect-video bg-slate-950 relative flex flex-col items-center justify-center overflow-hidden min-h-[250px]">
          {/* AdSense Unit */}
          <ins className="adsbygoogle"
               style={{ display: 'block', width: '100%', height: '100%' }}
               data-ad-client={`ca-pub-${publisherId}`}
               data-ad-slot={adSlot}
               data-ad-format="auto"
               data-full-width-responsive="true"></ins>
          
          {/* Placeholder/Fallback when ad fails to load or during dev */}
          <div className="absolute inset-0 -z-10 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-800 to-slate-950">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyan-500 to-transparent" />
            <div className="z-10 space-y-4">
                <div className="w-16 h-16 bg-cyan-500/20 rounded-xl flex items-center justify-center mx-auto border border-cyan-500/50 animate-pulse">
                    <Zap size={32} className="text-cyan-400" />
                </div>
                <div>
                    <h3 className="text-2xl font-orbitron font-black text-white uppercase tracking-tighter">
                        NEURAL LINK UPGRADE
                    </h3>
                    <p className="text-cyan-400 text-xs font-bold tracking-[0.3em] mt-1">SPONSORED TRANSMISSION</p>
                </div>
                <p className="text-slate-400 text-sm font-rajdhani max-w-xs mx-auto">
                    Optimize your Robit's processing core with the latest Silicon-X integration.
                </p>
            </div>
          </div>
        </div>

        {/* Premium CTA */}
        <div className="bg-slate-950 p-4 border-t border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-fuchsia-500/10 rounded-lg border border-fuchsia-500/30">
                <ShieldCheck size={18} className="text-fuchsia-400" />
            </div>
            <div>
                <p className="text-[10px] text-fuchsia-400 font-black uppercase tracking-widest">Premium Access</p>
                <p className="text-[9px] text-slate-500 font-bold uppercase">Remove all tactical interruptions</p>
            </div>
          </div>
          <button 
            onClick={() => {
              pushToDataLayer({
                event: 'premium_upgrade_click',
                location: 'ad_overlay'
              });
              // Placeholder for future billing integration
              alert("Premium upgrade coming soon! This will remove all ads.");
            }}
            className="text-[10px] bg-fuchsia-600 hover:bg-fuchsia-500 text-white px-3 py-1.5 rounded font-black uppercase transition-all transform hover:scale-105 active:scale-95 shadow-[0_0_10px_rgba(232,121,249,0.3)]"
          >
            Go Ad-Free
          </button>
        </div>

        {/* Close Button / Countdown */}
        <button
          onClick={() => canClose && onClose()}
          disabled={!canClose}
          className={`absolute top-4 right-4 p-2 rounded-full transition-all ${
            canClose 
            ? "bg-slate-800/80 hover:bg-slate-700 text-white" 
            : "bg-black/50 text-slate-500 cursor-not-allowed"
          }`}
        >
          {canClose ? <X size={20} /> : <span className="text-xs font-black font-orbitron w-5 h-5 flex items-center justify-center">{countdown}</span>}
        </button>
      </div>
    </div>
  );
};

export default AdOverlay;
