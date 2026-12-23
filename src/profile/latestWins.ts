/**
 * Latest-wins save queue for ship customization (shape / preset /
 * pattern style).
 *
 * Bug this fixes: toggling a customization back and forth fired one
 * request per click, each closing over the images state at click
 * time. Responses could land out of order, so an earlier pick's
 * response overwrote the current pick and the UI flipped back to the
 * previous selection (and the server could persist the stale value
 * last, so a reload also reverted).
 *
 * Semantics, per queue (one queue per customization field, so a
 * shape save never supersedes a preset save or vice versa):
 * - Saves are serialized: at most one request in flight.
 * - While one is in flight, only the newest queued value is kept;
 *   replaced values resolve "superseded" and are never sent.
 * - A value that was in flight when a newer value arrived resolves
 *   "stale" once its request finishes, so the caller must not apply
 *   its response over the newer local pick.
 * - Only the newest value resolves "sent"; its response is the one
 *   the caller may apply. Because requests are serialized and
 *   superseded values are dropped, the server also ends on the
 *   newest value.
 * - A failed send rejects that value's promise; a queued newer
 *   value is still sent afterwards.
 */
export type LatestWinsResult<T> =
  | { status: "sent"; value: T }
  | { status: "stale" }
  | { status: "superseded" };

interface Entry<T> {
  value: T;
  resolve: (result: LatestWinsResult<T>) => void;
  reject: (error: unknown) => void;
}

export class LatestWinsQueue<T> {
  private inFlight: Entry<T> | null = null;
  private pending: Entry<T> | null = null;

  constructor(private readonly send: (value: T) => Promise<void>) {}

  enqueue(value: T): Promise<LatestWinsResult<T>> {
    return new Promise<LatestWinsResult<T>>((resolve, reject) => {
      const entry: Entry<T> = { value, resolve, reject };
      if (!this.inFlight) {
        void this.run(entry);
      } else {
        // Newest queued value wins; the replaced one never sends.
        this.pending?.resolve({ status: "superseded" });
        this.pending = entry;
      }
    });
  }

  private async run(entry: Entry<T>): Promise<void> {
    this.inFlight = entry;
    try {
      await this.send(entry.value);
      // A newer pick arrived while this request was in flight: its
      // response must not overwrite the current selection.
      entry.resolve(
        this.pending ? { status: "stale" } : { status: "sent", value: entry.value }
      );
    } catch (error) {
      entry.reject(error);
    } finally {
      this.inFlight = null;
      const next = this.pending;
      this.pending = null;
      if (next) void this.run(next);
    }
  }
}
