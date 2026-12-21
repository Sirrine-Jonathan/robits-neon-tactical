import React, { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import {
  PUSH_TYPES,
  PUSH_TYPE_LABELS,
  PushPreferences,
  PushType,
  defaultPushPreferences,
  normalizePushPreferences,
} from "../pushPreferences";
import {
  currentSubscription,
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  fetchPushSettings,
  isIosSafari,
  isStandalonePwa,
  pushSupported,
  savePushPreferences,
} from "../push";
import { track } from "../analytics";

/**
 * Push notification settings for the profile Settings modal:
 * master on/off (turn all off), per-type toggles, and this-device
 * subscription. In-app notifications always remain; these toggles
 * only govern push delivery.
 */
const PushNotificationSettings: React.FC<{ token: string | null }> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [preferences, setPreferences] = useState<PushPreferences>(defaultPushPreferences());
  const [subscribedHere, setSubscribedHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const supported = pushSupported();
  const iosNeedsInstall = isIosSafari() && !isStandalonePwa();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!token) { setLoading(false); return; }
      const [settings, subscription] = await Promise.all([
        fetchPushSettings(token),
        currentSubscription().catch(() => null),
      ]);
      if (cancelled) return;
      if (settings) {
        setConfigured(settings.configured);
        setVapidPublicKey(settings.vapidPublicKey);
        setEnabled(settings.enabled);
        setPreferences(normalizePushPreferences(settings.preferences));
      }
      setSubscribedHere(!!subscription);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [token]);

  const persist = async (nextEnabled: boolean, nextPrefs: PushPreferences) => {
    if (!token) return;
    setError(null);
    try {
      await savePushPreferences(token, nextEnabled, nextPrefs);
      setNotice("Notification settings saved.");
    } catch (e: any) {
      setError(e.message || "Could not save notification settings.");
    }
  };

  const toggleMaster = async (next: boolean) => {
    track("settings_changed", { setting: "push_master", enabled: next, surface: "profile_settings" });
    setEnabled(next);
    await persist(next, preferences);
  };

  const toggleType = async (type: PushType, next: boolean) => {
    track("settings_changed", { setting: "push_type", push_type: type, enabled: next, surface: "profile_settings" });
    const nextPrefs = { ...preferences, [type]: next };
    setPreferences(nextPrefs);
    await persist(enabled, nextPrefs);
  };

  const enableHere = async () => {
    if (!token || !vapidPublicKey) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await enablePushOnThisDevice(token, vapidPublicKey, preferences);
      setSubscribedHere(true);
      setEnabled(true);
      track("push_enabled", { surface: "profile_settings" });
      track("push_permission_result", { result: "granted", surface: "profile_settings" });
      setNotice("Push notifications enabled");
      toast.success("Push notifications enabled");
    } catch (e: any) {
      track("push_permission_result", { result: "failed", surface: "profile_settings" });
      const message = e.message || "Could not enable push notifications.";
      setError(message);
      toast.error(`Error enabling push notifications: ${message}`);
    } finally { setBusy(false); }
  };

  const disableHere = async () => {
    if (!token) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await disablePushOnThisDevice(token);
      setSubscribedHere(false);
      track("push_disabled", { surface: "profile_settings" });
      setNotice("Push notifications are off for this device.");
    } catch (e: any) {
      setError(e.message || "Could not disable push notifications.");
    } finally { setBusy(false); }
  };

  const switchRow = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (next: boolean) => void,
    disabled = false
  ) => (
    <div className="flex items-center justify-between gap-4 p-3 bg-slate-950/50 border border-slate-800 rounded-lg">
      <div className="space-y-0.5">
        <p className="text-sm font-bold text-slate-200">{label}</p>
        <p className="text-xs text-slate-400">{description}</p>
      </div>
      <label className="relative inline-flex items-center cursor-pointer shrink-0">
        <input
          type="checkbox"
          aria-label={label}
          className="sr-only peer"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="w-11 h-6 bg-slate-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400 peer-disabled:opacity-40 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></span>
      </label>
    </div>
  );

  return (
    <section aria-labelledby="push-settings-heading" className="space-y-3">
      <h2 id="push-settings-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
        <Bell size={14} className="text-cyan-500" aria-hidden="true" /> Push Notifications
      </h2>
      {loading ? (
        <p className="text-sm text-slate-400">Loading notification settings...</p>
      ) : !supported ? (
        <p className="text-sm text-slate-400">
          This browser does not support push notifications.
          {iosNeedsInstall && " On iPhone or iPad, add Robits to your Home Screen first, then open it from there to turn push on."}
        </p>
      ) : !configured ? (
        <p className="text-sm text-slate-400">
          Push notifications are not set up on the server yet. In-app notifications still work as usual.
        </p>
      ) : (
        <>
          {iosNeedsInstall && (
            <p className="text-sm text-amber-300">
              On iPhone or iPad, add Robits to your Home Screen and open it from there; push only works in the installed app.
            </p>
          )}
          {subscribedHere ? (
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-emerald-300">Push is on for this device.</p>
              <button type="button" onClick={disableHere} disabled={busy}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-bold px-3 py-2 rounded text-xs uppercase tracking-wider">
                Turn off on this device
              </button>
            </div>
          ) : (
            <button type="button" onClick={enableHere} disabled={busy || !vapidPublicKey}
              className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-bold py-2 rounded uppercase tracking-widest text-xs">
              {busy ? "Enabling..." : "Enable push on this device"}
            </button>
          )}
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          {notice && <p role="status" aria-live="polite" className="text-sm text-emerald-400">{notice}</p>}
          {switchRow(
            "All push notifications",
            "Master switch. Turn this off to silence every push type below.",
            enabled,
            toggleMaster
          )}
          <div className="space-y-2" aria-label="Push notification types">
            {PUSH_TYPES.map((type) => (
              <React.Fragment key={type}>
                {switchRow(
                  PUSH_TYPE_LABELS[type].label,
                  PUSH_TYPE_LABELS[type].description,
                  preferences[type],
                  (next) => toggleType(type, next),
                  !enabled
                )}
              </React.Fragment>
            ))}
          </div>
        </>
      )}
    </section>
  );
};

export default PushNotificationSettings;
