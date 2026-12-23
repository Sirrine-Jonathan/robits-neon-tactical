/**
 * The multiplayer host is the PLAYER_1 seat (the creator, or the
 * bot that created a bot-hosted match). It is never derived from
 * games.ownerId (singleplayer only) or from display order: lobby
 * players are sorted by coins, so the first row is whoever leads,
 * not whoever hosts.
 */
export interface HostDerivablePlayer {
  username: string;
  isBot: boolean;
  team?: string | null;
}

export function withHostFlags<T extends HostDerivablePlayer>(players: T[]) {
  return players.map((player) => ({
    ...player,
    isHost: player.team === "PLAYER_1",
  }));
}

export function deriveHost<T extends HostDerivablePlayer & { isHost: boolean }>(
  players: T[]
): { hostName: string | undefined; hostIsBot: boolean } {
  const host = players.find((player) => player.isHost);
  return { hostName: host?.username, hostIsBot: !!host?.isBot };
}
