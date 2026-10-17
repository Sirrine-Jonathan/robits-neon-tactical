/** Only visible mounted viewers renew the five-minute presence lease.
 * Hiding/unmounting stops renewals; the existing lease expires naturally.
 * This avoids one hidden tab deleting another visible tab's shared presence.
 */
export function startPresenceHeartbeat(send: () => Promise<void>) {
  const refresh = () => {
    if (document.visibilityState === 'visible') void send();
  };
  refresh();
  const timer = setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
  };
}
