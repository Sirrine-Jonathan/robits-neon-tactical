import React, { useCallback, useEffect, useState } from "react";
import { Mail } from "lucide-react";
import PasswordInput from "./common/PasswordInput";
import { API_BASE_URL } from "../../constants";
import {
  getEmailStatus,
  sendEmailVerificationCode,
  verifyEmailWithCode,
  requestEmailChange,
  confirmEmailChange,
} from "../services/authService";
import {
  isValidEmail,
  readLocalEmailUpdates,
  writeLocalEmailUpdates,
} from "../emailSettings";
import { track } from "../analytics";

/**
 * Own-profile email settings: current address + verified status,
 * optional OTP verification, change-email (password confirmed,
 * completes only when the new address verifies), and the game
 * update email opt-in. Unverified accounts keep full access;
 * updates only ever go to a verified, opted-in address.
 */
const EmailSettings: React.FC<{ token: string | null; fallbackEmail?: string }> = ({
  token,
  fallbackEmail,
}) => {
  const [email, setEmail] = useState<string | null>(fallbackEmail ?? null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [changeCode, setChangeCode] = useState("");
  const [changePendingFor, setChangePendingFor] = useState<string | null>(null);
  const [updatesEnabled, setUpdatesEnabled] = useState<boolean>(readLocalEmailUpdates());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    const status = await getEmailStatus();
    if (status.email) setEmail(status.email);
    setVerified(status.emailVerified);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Load the persisted opt-in; if the server column is not migrated
  // yet (stored: "device"), the local choice stands and is re-synced
  // on the next toggle once the server accepts it.
  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE_URL}/email-settings`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.stored === "server") {
          setUpdatesEnabled(data.emailUpdatesEnabled === true);
          writeLocalEmailUpdates(data.emailUpdatesEnabled === true);
        }
      })
      .catch(() => { /* local value stands */ });
  }, [token]);

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setError(null);
    setSuccess(null);
    try {
      setSuccess(await fn());
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const onSendCode = () =>
    run("send-code", async () => {
      if (!email) throw new Error("No email address on file.");
      await sendEmailVerificationCode(email);
      setCodeSent(true);
      return `Verification code sent to ${email}.`;
    });

  const onVerify = (e: React.FormEvent) => {
    e.preventDefault();
    run("verify", async () => {
      if (!email) throw new Error("No email address on file.");
      await verifyEmailWithCode(email, code.trim());
      setCode("");
      setCodeSent(false);
      // Show verified immediately; session refetch can lag behind.
      setVerified(true);
      await refreshStatus();
      setVerified(true);
      return "Email verified. Thanks!";
    });
  };

  const onChangeEmail = (e: React.FormEvent) => {
    e.preventDefault();
    run("change", async () => {
      if (!email) throw new Error("No email address on file.");
      const target = newEmail.trim();
      if (!isValidEmail(target)) throw new Error("Enter a valid new email address.");
      if (target.toLowerCase() === email.toLowerCase()) {
        throw new Error("That is already your email address.");
      }
      await requestEmailChange({ newEmail: target, password });
      setPassword("");
      setChangePendingFor(target);
      return `Code sent to ${target}. Enter it below to finish the change.`;
    });
  };

  const onConfirmChange = (e: React.FormEvent) => {
    e.preventDefault();
    run("confirm-change", async () => {
      const result = await confirmEmailChange(changeCode.trim());
      setChangeCode("");
      setChangePendingFor(null);
      setNewEmail("");
      if (result?.email) setEmail(result.email);
      setVerified(true);
      await refreshStatus();
      if (result?.email) setEmail(result.email);
      setVerified(true);
      return "Email address changed and verified.";
    });
  };

  const onToggleUpdates = async (enabled: boolean) => {
    track("settings_changed", { setting: "email_updates", enabled, surface: "profile_settings" });
    setUpdatesEnabled(enabled);
    writeLocalEmailUpdates(enabled);
    setError(null);
    setSuccess(
      enabled
        ? verified
          ? "Game update emails on."
          : "Game update emails on. They start once your address is verified."
        : "Game update emails off."
    );
    if (!token) return;
    try {
      await fetch(`${API_BASE_URL}/email-settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ emailUpdatesEnabled: enabled }),
      });
    } catch {
      // Local choice stands; next toggle re-syncs.
    }
  };

  const inputClass =
    "mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 disabled:opacity-50";
  const buttonClass =
    "bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-bold py-2 px-3 rounded uppercase tracking-widest text-xs";
  const labelClass = "block text-xs font-bold text-slate-400 uppercase tracking-wider";

  return (
    <section
      aria-label="Email settings"
      className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-4"
    >
      <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
        <Mail size={16} className="text-fuchsia-400" aria-hidden="true" /> Email Settings
      </h2>

      <div>
        <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
          Current email
        </p>
        <p className="font-bold text-slate-200 break-all">{email || "Unknown"}</p>
        <p className="mt-1 text-xs">
          {verified === true && (
            <span className="text-emerald-400 font-bold">Verified</span>
          )}
          {verified === false && (
            <span className="text-amber-300 font-bold">
              Not verified yet. Verification is optional; your account works either way.
            </span>
          )}
          {verified === null && <span className="text-slate-400">Verification status unknown.</span>}
        </p>
      </div>

      {verified !== true && (
        <div className="space-y-2">
          <button type="button" onClick={onSendCode} disabled={!!busy || !email} className={buttonClass}>
            {busy === "send-code" ? "Sending..." : codeSent ? "Resend verification code" : "Send verification code"}
          </button>
          {codeSent && (
            <form onSubmit={onVerify} className="space-y-2">
              <div>
                <label htmlFor="verification-code" className={labelClass}>
                  Verification code
                </label>
                <input
                  id="verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button type="submit" disabled={!!busy || code.trim().length === 0} className={buttonClass}>
                {busy === "verify" ? "Verifying..." : "Verify email"}
              </button>
            </form>
          )}
        </div>
      )}

      <form onSubmit={onChangeEmail} className="space-y-2 border-t border-slate-800 pt-3">
        <div>
          <label htmlFor="new-email" className={labelClass}>New email</label>
          <input
            id="new-email"
            type="email"
            autoComplete="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            aria-describedby="new-email-hint"
            className={inputClass}
          />
          <p id="new-email-hint" className="mt-1 text-xs text-slate-400">
            We email a code to the new address; your address changes only after you enter it.
          </p>
        </div>
        <div>
          <label htmlFor="current-password" className={labelClass}>Current password</label>
          <PasswordInput
            id="current-password"
            toggleLabel="current password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={!!busy || !newEmail.trim() || !password}
          className={buttonClass}
        >
          {busy === "change" ? "Changing..." : "Change email"}
        </button>
      </form>

      {changePendingFor && (
        <form onSubmit={onConfirmChange} className="space-y-2 border-t border-slate-800 pt-3">
          <div>
            <label htmlFor="change-email-code" className={labelClass}>
              Code sent to {changePendingFor}
            </label>
            <input
              id="change-email-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={changeCode}
              onChange={(e) => setChangeCode(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={!!busy || changeCode.trim().length === 0}
            className={buttonClass}
          >
            {busy === "confirm-change" ? "Confirming..." : "Confirm new email"}
          </button>
        </form>
      )}

      <div className="flex items-center justify-between gap-4 border-t border-slate-800 pt-3">
        <div>
          <p id="email-updates-label" className="text-sm font-bold text-slate-200">
            Email me game updates
          </p>
          <p className="text-xs text-slate-400">
            Off by default. Only sent to a verified address.
          </p>
        </div>
        <input
          type="checkbox"
          role="switch"
          aria-labelledby="email-updates-label"
          checked={updatesEnabled}
          onChange={(e) => onToggleUpdates(e.target.checked)}
          className="h-6 w-6 shrink-0 accent-cyan-500"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">{error}</p>
      )}
      {success && (
        <p role="status" aria-live="polite" className="text-sm text-emerald-400">{success}</p>
      )}
    </section>
  );
};

export default EmailSettings;
