import { API_BASE_URL } from "../constants";
import { PushPreferences } from "./pushPreferences";

/** Client helpers for Web Push subscription management. */

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  // The installed app launches fullscreen (standalone/minimal-ui
  // are manifest fallbacks), so every installed display mode
  // counts, not just standalone.
  return (
    ["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"].some(
      (mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches
    ) || (navigator as any).standalone === true
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export interface PushSettingsState {
  vapidPublicKey: string | null;
  configured: boolean;
  enabled: boolean;
  preferences: PushPreferences;
}

export async function fetchPushSettings(token: string): Promise<PushSettingsState | null> {
  const res = await fetch(`${API_BASE_URL}/push-subscriptions`, {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!res) return null;
  const data = await res.json().catch(() => null);
  if (!data) return null;
  return {
    vapidPublicKey: data.vapidPublicKey ?? null,
    configured: data.configured === true,
    enabled: data.enabled !== false,
    preferences: data.preferences,
  };
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/** Ask permission, subscribe this device, and save it server-side. */
export async function enablePushOnThisDevice(
  token: string,
  vapidPublicKey: string,
  preferences: PushPreferences
): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked for this site in your browser settings.");
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
  });
  const res = await fetch(`${API_BASE_URL}/push-subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: subscription.toJSON(), enabled: true, preferences }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || "Could not save this device for push notifications.");
  }
}

export async function disablePushOnThisDevice(token: string): Promise<void> {
  const subscription = await currentSubscription();
  if (subscription) {
    await fetch(`${API_BASE_URL}/push-subscriptions`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  }
}

export async function savePushPreferences(
  token: string,
  enabled: boolean,
  preferences: PushPreferences
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/push-subscriptions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ enabled, preferences }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || "Could not save notification settings.");
  }
}
