import React from "react";
import { PlayerTag } from "./PlayerTags";

/** Back-compat wrapper: the BOT tag now shares the unified PlayerTag style. */
const BotBadge: React.FC<{ name?: string }> = ({ name }) => <PlayerTag kind="bot" name={name} />;
export default BotBadge;
