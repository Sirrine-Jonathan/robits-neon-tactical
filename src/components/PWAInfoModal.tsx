import React from "react";
import Modal from "./common/Modal";
import PWAEnvironmentBadge from "./PWAEnvironmentBadge";
import type { PwaPlatform } from "../pwa";
import type { PwaIdentity } from "../pwaIdentity";

interface PWAInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  identity: PwaIdentity;
  platform: PwaPlatform;
  mode: "install" | "open";
}

function installSteps(identity: PwaIdentity, platform: PwaPlatform): string[] {
  const verify = identity.badgeLabel
    ? `Check the name says ${identity.appName} and the icon carries the ${identity.badgeLabel} badge before you confirm. That is how you know this is the ${identity.label.toLowerCase()} environment, not production Robits.`
    : `Check the name says ${identity.appName} before you confirm.`;
  switch (platform) {
    case "ios":
      return [
        "Tap Share in the browser toolbar. If you do not see Share, open the page menu (the … button) and choose Share.",
        "Scroll down and tap Add to Home Screen.",
        verify,
        "Keep Open as Web App switched on if it is shown, then tap Add.",
        `Launch ${identity.appName} from your Home Screen. iOS keeps the installed app separate from the browser tab, so you may need to sign in again there.`,
      ];
    case "android":
      return [
        "Use the Install button on the homepage if it is offered. Otherwise open the browser menu (⋮) and tap Install app or Add to Home screen.",
        verify,
        `Confirm Install. ${identity.appName} then opens from your home screen or app drawer like a native app.`,
      ];
    case "desktop":
      return [
        "Use the Install button on the homepage if it is offered. Otherwise use the install icon in the address bar, or the browser menu's Install page as app / Apps option.",
        verify,
        `Confirm Install. ${identity.appName} then opens in its own window from your desktop, dock, or app launcher.`,
      ];
    default:
      return [
        "Open your browser menu and look for Install app, Add to Home screen, or Install page as app.",
        verify,
        `Confirm, then launch ${identity.appName} from the new icon.`,
      ];
  }
}

function openSteps(identity: PwaIdentity, platform: PwaPlatform): string[] {
  const check = identity.badgeLabel
    ? `Look for the ${identity.appName} name and the ${identity.badgeLabel} badge on the icon, so you open the ${identity.label.toLowerCase()} environment and not production Robits.`
    : `Look for the ${identity.appName} icon.`;
  if (platform === "ios") {
    return [
      check,
      `Tap the ${identity.appName} icon on your Home Screen. iOS does not let a browser tab open the installed app for you.`,
    ];
  }
  return [
    "The Open button asks your browser to hand this page to the installed app. Some browsers only do that when link handling for the app is enabled.",
    "If you stayed in the browser, check the browser menu for an Open in app option.",
    `${check} Launching that icon always works.`,
  ];
}

/**
 * Platform-specific install/open instructions. This is the fallback
 * for every browser that cannot show a programmatic install prompt
 * (all of iOS, Firefox, Safari) and for opening an installed app
 * when the platform will not transfer the navigation itself.
 */
const PWAInfoModal: React.FC<PWAInfoModalProps> = ({
  isOpen,
  onClose,
  identity,
  platform,
  mode,
}) => {
  const title = mode === "open" ? `Open ${identity.appName}` : `Install ${identity.appName}`;
  const steps = mode === "open" ? openSteps(identity, platform) : installSteps(identity, platform);
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={<span className="font-orbitron font-black uppercase tracking-wide text-slate-100">{title}</span>}
      className="max-w-md border-2 border-cyan-500/40 rounded-2xl shadow-[0_0_50px_rgba(6,182,212,0.2)]"
      overlayClassName="backdrop-blur-xl"
      showCloseButton={true}
    >
      <div className="flex max-h-[75dvh] flex-col">
        <div
          className="space-y-4 overflow-y-auto p-6 pb-4"
          role="region"
          aria-label={`${title} instructions`}
          tabIndex={0}
        >
          <div className="flex items-center gap-4">
            <img
              src={identity.icon192}
              alt=""
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl"
            />
            <div className="space-y-1">
              <p className="font-orbitron text-lg font-black uppercase tracking-wide text-slate-100">
                {identity.appName}
              </p>
              <PWAEnvironmentBadge identity={identity} />
              {identity.badgeLabel && (
                <p className="text-sm font-bold text-slate-200">
                  {identity.label} environment, not production.
                </p>
              )}
            </div>
          </div>
          <ol className="list-decimal space-y-3 pl-6 text-base leading-relaxed text-slate-200">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="p-6 pt-2">
          <button
            onClick={onClose}
            className="min-h-11 w-full rounded-md bg-cyan-500 px-6 py-2 font-orbitron text-sm font-black uppercase tracking-widest text-slate-950 transition-colors hover:bg-cyan-400"
          >
            Got it
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default PWAInfoModal;
