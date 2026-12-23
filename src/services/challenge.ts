import { API_BASE_URL } from "../game/utils";
import { getAuthToken } from "./authService";
import type {
  ChallengeKind,
  ChallengeRecordView,
  ChallengeSource,
} from "../game/challenge";
import type { BattleState } from "../types";

async function challengeFetch(path: string, init: RequestInit = {}): Promise<any> {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE_URL}/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error: any = new Error(data.message || `Request failed (${response.status}).`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export async function createChallenge(input: {
  kind: ChallengeKind;
  source: ChallengeSource;
  battle?: BattleState;
  gameId?: string | number;
}): Promise<{ challenge: ChallengeRecordView; path: string; existing?: boolean }> {
  return challengeFetch("create-challenge", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchChallenge(
  id: string
): Promise<{ challenge: ChallengeRecordView }> {
  return challengeFetch(`get-challenge?id=${encodeURIComponent(id)}`);
}

export async function acceptChallenge(id: string): Promise<any> {
  return challengeFetch("accept-challenge", {
    method: "POST",
    body: JSON.stringify({ id }),
  });
}

export const challengeUrl = (id: string): string =>
  `${window.location.origin}/challenge/${id}`;

/** Accepted arcade clone, handed from the landing page to /arcade. */
export interface StoredChallengeBattle {
  challengeId: string;
  battle: BattleState;
  targetScore: number;
  challengerName: string;
  source: ChallengeSource;
}

const battleKey = (id: string) => `robits_challenge_battle_${id}`;

export function storeChallengeBattle(value: StoredChallengeBattle): void {
  try {
    localStorage.setItem(battleKey(value.challengeId), JSON.stringify(value));
  } catch { /* storage blocked: accept again from the link */ }
}

export function loadChallengeBattle(id: string): StoredChallengeBattle | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(battleKey(id)) ?? "null");
    if (parsed?.battle?.playerRobot && Array.isArray(parsed.battle.enemies)) {
      return parsed as StoredChallengeBattle;
    }
  } catch { /* corrupt: fall through */ }
  return null;
}

/** Finished arcade battle stashed while a guest logs in to share it. */
const PENDING_KEY = "robits_pending_challenge_battle";
export function storePendingChallengeBattle(battle: BattleState): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(battle));
  } catch { /* best effort */ }
}
export function loadPendingChallengeBattle(): BattleState | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    if (parsed?.playerRobot && Array.isArray(parsed.enemies)) return parsed;
  } catch { /* corrupt */ }
  return null;
}
export function clearPendingChallengeBattle(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch { /* best effort */ }
}
