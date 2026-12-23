import { describe, expect, it } from "vitest";
import { LatestWinsQueue } from "./latestWins";

/** A send whose completion the test controls, one gate per call. */
function gatedSend() {
  const sent: string[] = [];
  const gates: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  const send = (value: string) => {
    sent.push(value);
    return new Promise<void>((resolve, reject) => {
      gates.push({ resolve, reject });
    });
  };
  return { sent, gates, send };
}

describe("LatestWinsQueue (ship customization toggling)", () => {
  it("toggling current/previous rapidly ends on the last pick, never the previous one", async () => {
    const { sent, gates, send } = gatedSend();
    const queue = new LatestWinsQueue<string>(send);

    // User toggles bullet -> dart -> bullet -> dart quickly. Only
    // the first request is in flight; intermediate picks coalesce.
    const results = [
      queue.enqueue("dart"),
      queue.enqueue("bullet"),
      queue.enqueue("dart"),
      queue.enqueue("bullet"),
    ];
    expect(sent).toEqual(["dart"]);

    gates[0].resolve();
    // The in-flight first pick is stale and must not be applied.
    await expect(results[0]).resolves.toEqual({ status: "stale" });
    await expect(results[1]).resolves.toEqual({ status: "superseded" });
    await expect(results[2]).resolves.toEqual({ status: "superseded" });

    // Only the newest pick is sent next, so the server also ends
    // on the current selection rather than the previous one.
    expect(sent).toEqual(["dart", "bullet"]);
    gates[1].resolve();
    await expect(results[3]).resolves.toEqual({ status: "sent", value: "bullet" });
  });

  it("a single pick resolves sent with its value", async () => {
    const { gates, send } = gatedSend();
    const queue = new LatestWinsQueue<string>(send);
    const result = queue.enqueue("bulwark");
    gates[0].resolve();
    await expect(result).resolves.toEqual({ status: "sent", value: "bulwark" });
  });

  it("sequential picks each send in order", async () => {
    const sent: string[] = [];
    const queue = new LatestWinsQueue<string>(async (v) => {
      sent.push(v);
    });
    await expect(queue.enqueue("a")).resolves.toEqual({ status: "sent", value: "a" });
    await expect(queue.enqueue("b")).resolves.toEqual({ status: "sent", value: "b" });
    expect(sent).toEqual(["a", "b"]);
  });

  it("a failed send rejects but the queued newer pick still sends", async () => {
    const { sent, gates, send } = gatedSend();
    const queue = new LatestWinsQueue<string>(send);
    const first = queue.enqueue("dart");
    const second = queue.enqueue("bullet");
    gates[0].reject(new Error("offline"));
    await expect(first).rejects.toThrow("offline");
    expect(sent).toEqual(["dart", "bullet"]);
    gates[1].resolve();
    await expect(second).resolves.toEqual({ status: "sent", value: "bullet" });
  });
});
