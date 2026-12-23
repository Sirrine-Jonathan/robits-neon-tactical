import React from "react";
import { Download, ExternalLink, Info } from "lucide-react";
import PWAEnvironmentBadge from "./PWAEnvironmentBadge";
import PWAInfoModal from "./PWAInfoModal";
import { track } from "../analytics";
import {
  detectPwaPlatform,
  getPwaInstallSnapshot,
  initPwaInstallCapture,
  promptPwaInstall,
  subscribePwaInstall,
} from "../pwa";
import { pwaIdentityForHost } from "../pwaIdentity";

/**
 * Permanent homepage install entry point.
 *
 * Shown whenever the player is in a browser tab, regardless of
 * whether the browser has offered an install prompt and regardless
 * of any earlier dismissal. Hidden only when this page is already
 * running as the installed PWA (display-mode / iOS standalone).
 * When the platform reports the app is already installed, the card
 * switches to an Open action with honest fallback instructions for
 * browsers that will not transfer the navigation themselves.
 */
const PWAInstallCard: React.FC = () => {
  const snapshot = React.useSyncExternalStore(
    subscribePwaInstall,
    getPwaInstallSnapshot,
    getPwaInstallSnapshot
  );
  const identity = React.useMemo(
    () => pwaIdentityForHost(window.location.hostname),
    []
  );
  const platform = React.useMemo(() => detectPwaPlatform(navigator), []);
  const [dialogMode, setDialogMode] = React.useState<"install" | "open" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const headingId = React.useId();
  const copyId = React.useId();
  const detectedTracked = React.useRef(false);

  React.useEffect(() => {
    initPwaInstallCapture();
  }, []);

  const installed = snapshot.installedDetected || snapshot.justInstalled;
  const installState = snapshot.runningAsPwa
    ? "running_as_pwa"
    : installed
      ? "installed"
      : snapshot.promptAvailable
        ? "prompt_available"
        : "manual";

  React.useEffect(() => {
    if (installed && !snapshot.runningAsPwa && !detectedTracked.current) {
      detectedTracked.current = true;
      track("pwa_installed_detected", {
        surface: "landing",
        platform,
        pwa_environment: identity.environment,
        just_installed: snapshot.justInstalled,
      });
    }
  }, [installed, snapshot.runningAsPwa, snapshot.justInstalled, platform, identity.environment]);

  if (snapshot.runningAsPwa) return null;

  const environmentNote = identity.badgeLabel
    ? installed
      ? ` This is the ${identity.label.toLowerCase()} environment, not production Robits: the app is named ${identity.appName} and its icon carries a ${identity.badgeLabel} badge.`
      : ` This installs the ${identity.label.toLowerCase()} environment, not production Robits: the app is named ${identity.appName} and its icon carries a ${identity.badgeLabel} badge.`
    : "";

  const heading = installed
    ? `${identity.appName} is installed`
    : platform === "ios"
      ? `Add ${identity.appName} to your Home Screen`
      : `Install ${identity.appName} as an app`;

  const copy = installed
    ? snapshot.justInstalled
      ? `Installation finished. Open ${identity.appName} to play in its own window.${environmentNote}`
      : `This device already has ${identity.appName} installed. Open it to play in its own window instead of a browser tab.${environmentNote}`
    : snapshot.promptAvailable
      ? `Install ${identity.appName} for a home-screen or desktop icon, its own window, and faster launches.${environmentNote}`
      : platform === "ios"
        ? `Tap Share, then Add to Home Screen, then Add. ${identity.appName} will open from its own Home Screen icon.${environmentNote}`
        : `Install ${identity.appName} from your browser menu for a home-screen or desktop icon and its own window.${environmentNote}`;

  const openDialog = (mode: "install" | "open") => {
    track("cta_clicked", {
      cta: mode === "open" ? "pwa_open_instructions" : "pwa_install_instructions",
      surface: "landing",
      platform,
      pwa_environment: identity.environment,
      install_state: installState,
    });
    setDialogMode(mode);
  };

  const handleInstall = async () => {
    track("cta_clicked", {
      cta: "pwa_install",
      surface: "landing",
      platform,
      pwa_environment: identity.environment,
      install_state: installState,
    });
    setBusy(true);
    setMessage(null);
    const outcome = await promptPwaInstall();
    setBusy(false);
    track("pwa_install_prompt_result", {
      surface: "landing",
      platform,
      pwa_environment: identity.environment,
      outcome,
    });
    if (outcome === "accepted") {
      setMessage(`${identity.appName} install accepted.`);
    } else if (outcome === "dismissed") {
      setMessage(
        "Install prompt dismissed. You can install anytime from this card or your browser menu."
      );
    } else {
      setMessage(
        "This browser did not offer an install prompt. Use the install steps instead."
      );
    }
  };

  const primaryClass =
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-cyan-500 px-5 py-2.5 font-orbitron text-sm font-black uppercase tracking-widest text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-wait disabled:opacity-70";
  const secondaryClass =
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-500 px-5 py-2.5 font-orbitron text-sm font-bold uppercase tracking-widest text-slate-100 transition-colors hover:border-cyan-400 hover:text-cyan-300";

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={copyId}
      data-testid="pwa-install-card"
      data-pwa-environment={identity.environment}
      data-install-state={installState}
      className="mb-10 w-full max-w-3xl rounded-2xl border border-cyan-500/40 bg-slate-900/70 p-5 text-left shadow-[0_0_24px_rgba(6,182,212,0.15)] sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <img
          src={identity.icon192}
          alt=""
          width={72}
          height={72}
          className="h-[72px] w-[72px] shrink-0 rounded-2xl"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id={headingId}
              className="font-orbitron text-xl font-black uppercase tracking-wide text-slate-100"
            >
              {heading}
            </h2>
            <PWAEnvironmentBadge identity={identity} />
          </div>
          <p id={copyId} className="text-base leading-relaxed text-slate-200">
            {copy}
          </p>
          {platform === "ios" && !installed && (
            <p className="text-sm font-bold text-slate-200">
              Already added it? Launch {identity.appName} from your Home Screen.
              This browser cannot tell whether the app is installed.
            </p>
          )}
          {message && (
            <p role="status" aria-live="polite" className="text-sm font-bold text-cyan-300">
              {message}
            </p>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            {installed ? (
              <>
                <a
                  href={identity.openUrl}
                  onClick={() =>
                    track("cta_clicked", {
                      cta: "pwa_open",
                      surface: "landing",
                      platform,
                      pwa_environment: identity.environment,
                      install_state: installState,
                    })
                  }
                  className={primaryClass}
                >
                  <ExternalLink size={18} aria-hidden="true" />
                  Open {identity.appName}
                </a>
                <button type="button" onClick={() => openDialog("open")} className={secondaryClass}>
                  <Info size={18} aria-hidden="true" />
                  How to open it
                </button>
              </>
            ) : snapshot.promptAvailable ? (
              <>
                <button
                  type="button"
                  onClick={handleInstall}
                  disabled={busy}
                  className={primaryClass}
                >
                  <Download size={18} aria-hidden="true" />
                  {busy ? "Opening install prompt…" : `Install ${identity.appName}`}
                </button>
                <button type="button" onClick={() => openDialog("install")} className={secondaryClass}>
                  <Info size={18} aria-hidden="true" />
                  Install instructions
                </button>
              </>
            ) : (
              <button type="button" onClick={() => openDialog("install")} className={primaryClass}>
                <Download size={18} aria-hidden="true" />
                Show install steps
              </button>
            )}
          </div>
        </div>
      </div>
      <PWAInfoModal
        isOpen={dialogMode !== null}
        onClose={() => setDialogMode(null)}
        identity={identity}
        platform={platform}
        mode={dialogMode ?? "install"}
      />
    </section>
  );
};

export default PWAInstallCard;
