import { GAME_DEFAULTS, MAX_COINS_TO_WIN } from "../../../src/game/defaults";
import { CARD_TYPES, normalizeEnabledCards, resolveEnabledCards } from "../../../src/game/cards";
import type { CardType } from "../../../src/types";
import { SPECIAL_MOVE_OPTIONS } from "../../../src/game/specials";
import type { SpecialMove } from "../../../src/types";
import { ALLOWED_TURN_DEADLINE_HOURS } from "./turnDeadline";

/**
 * Create-game settings validation for the documented API.
 * Every supplied value (query string or JSON body; query wins when both
 * are supplied) must be valid, otherwise the caller returns 400.
 * Omitted values keep GAME_DEFAULTS. Nothing silently defaults.
 */
export interface CreateGameSettings {
  gridSize: number;
  coinsToWin: number;
  maxPlayers: number;
  turnDeadlineHours: number;
  specialMoves: SpecialMove[];
  /** Private card hand size: 0 = cards off, 3 or 6 = on. */
  cardHandSize: number;
  enabledCards: CardType[];
  humansOnly: boolean;
  fillWithBots: boolean;
}

type Result =
  | { ok: true; settings: CreateGameSettings }
  | { ok: false; message: string };

const VALID_SPECIALS = SPECIAL_MOVE_OPTIONS.map((o) => o.id as string);

function parseIntValue(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return parseInt(value.trim(), 10);
  }
  return null;
}

/** Validate one integer field from query and/or body. */
function intField(
  name: string,
  query: Record<string, string | undefined>,
  body: Record<string, unknown>,
  fallback: number,
  valid: (n: number) => boolean,
  requirement: string
): { value: number } | { message: string } {
  let value = fallback;
  // Body first, query overrides; both are validated when supplied.
  for (const supplied of [body[name], query[name]]) {
    if (supplied === undefined) continue;
    const parsed = parseIntValue(supplied);
    if (parsed === null || !valid(parsed)) {
      return { message: `${name} must be ${requirement}.` };
    }
    value = parsed;
  }
  return { value };
}

function parseSpecials(value: unknown): SpecialMove[] | null {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? (value.trim() === "" ? [] : value.split(","))
      : null;
  if (!list) return null;
  const picked = list.map((v) =>
    typeof v === "string" ? v.trim().toUpperCase() : ""
  );
  if (
    picked.length > 5 ||
    new Set(picked).size !== picked.length ||
    picked.some((v) => !VALID_SPECIALS.includes(v))
  ) {
    return null;
  }
  return picked as SpecialMove[];
}

export function parseCreateGameSettings(
  query: Record<string, string | undefined> | null | undefined,
  body: unknown
): Result {
  const q = query || {};
  const b: Record<string, unknown> =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  if (body !== undefined && body !== null && (typeof body !== "object" || Array.isArray(body))) {
    return { ok: false, message: "Request body must be a JSON object." };
  }

  const gridSize = intField("gridSize", q, b, GAME_DEFAULTS.gridSize,
    (n) => n >= 4 && n <= 24, "an integer between 4 and 24");
  if ("message" in gridSize) return { ok: false, message: gridSize.message };

  const coinsToWin = intField("coinsToWin", q, b, GAME_DEFAULTS.coinsToWin,
    (n) => n >= 1 && n <= MAX_COINS_TO_WIN, `an integer between 1 and ${MAX_COINS_TO_WIN}`);
  if ("message" in coinsToWin) return { ok: false, message: coinsToWin.message };

  const cardHandSize = intField("cardHandSize", q, b, GAME_DEFAULTS.cardHandSize,
    (n) => [0, 3, 6].includes(n), "0, 3, or 6");
  if ("message" in cardHandSize) return { ok: false, message: cardHandSize.message };

  const maxPlayers = intField("maxPlayers", q, b, GAME_DEFAULTS.maxPlayers,
    (n) => n >= 2 && n <= 10, "an integer between 2 and 10");
  if ("message" in maxPlayers) return { ok: false, message: maxPlayers.message };

  const turnDeadlineHours = intField(
    "turnDeadlineHours", q, b, GAME_DEFAULTS.turnDeadlineHours,
    (n) => ALLOWED_TURN_DEADLINE_HOURS.includes(n),
    `one of ${ALLOWED_TURN_DEADLINE_HOURS.join(", ")}`
  );
  if ("message" in turnDeadlineHours) {
    return { ok: false, message: turnDeadlineHours.message };
  }

  // specials / specialMoves is a legacy input: Laser is constant
  // and Shoot/Shield/Blast/Mine are cards now. A supplied legacy
  // selection is validated, stored as ["LASER"], and translated
  // into enabledCards below when enabledCards itself is omitted.
  let legacySpecials: SpecialMove[] | undefined;
  for (const supplied of [b.specials, b.specialMoves, q.specials, q.specialMoves]) {
    if (supplied === undefined) continue;
    const parsed = parseSpecials(supplied);
    if (!parsed) {
      return {
        ok: false,
        message: `specials must be 0-5 distinct values from ${VALID_SPECIALS.join(", ")} (legacy; Laser is constant and Shoot/Shield/Blast/Mine are cards).`,
      };
    }
    legacySpecials = parsed;
  }
  const specialMoves: SpecialMove[] = [...GAME_DEFAULTS.specialMoves] as SpecialMove[];

  let enabledCards: CardType[] = legacySpecials === undefined
    ? normalizeEnabledCards(GAME_DEFAULTS.enabledCards)
    : resolveEnabledCards(undefined, legacySpecials);
  for (const supplied of [b.enabledCards, q.enabledCards]) {
    if (supplied === undefined) continue;
    const list = Array.isArray(supplied)
      ? supplied
      : typeof supplied === "string"
        ? (supplied.trim() === "" ? [] : supplied.split(","))
        : null;
    const picked = list?.map((v) => typeof v === "string" ? v.trim().toUpperCase() : "");
    if (!picked || picked.length > CARD_TYPES.length ||
        new Set(picked).size !== picked.length ||
        picked.some((v) => !(CARD_TYPES as string[]).includes(v))) {
      return { ok: false, message: `enabledCards must be 0-${CARD_TYPES.length} distinct values from ${CARD_TYPES.join(", ")}.` };
    }
    enabledCards = normalizeEnabledCards(picked);
  }

  const boolField = (name: string): boolean | null => {
    let value = false;
    for (const supplied of [b[name], q[name]]) {
      if (supplied === undefined) continue;
      if (supplied === true || supplied === "true") value = true;
      else if (supplied === false || supplied === "false") value = false;
      else return null;
    }
    return value;
  };
  const humansOnly = boolField("humansOnly");
  const fillWithBots = boolField("fillWithBots");
  if (humansOnly === null || fillWithBots === null) {
    return { ok: false, message: "humansOnly and fillWithBots must be true or false." };
  }
  if (humansOnly && fillWithBots) {
    return { ok: false, message: "humansOnly and fillWithBots cannot both be true." };
  }

  return {
    ok: true,
    settings: {
      humansOnly,
      fillWithBots,
      gridSize: gridSize.value,
      coinsToWin: coinsToWin.value,
      maxPlayers: maxPlayers.value,
      turnDeadlineHours: turnDeadlineHours.value,
      specialMoves,
      cardHandSize: cardHandSize.value,
      enabledCards,
    },
  };
}
