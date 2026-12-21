import React from "react";
import { Link, useParams } from "react-router-dom";
import { BOT_PROFILES, getBotProfile } from "../game/bots";
import { getColorHex } from "../game/utils";
import { getPresetPattern } from "../profile/patterns";
import { getShipShape } from "../profile/shapes";
import RobotPiece from "../profile/RobotPiece";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";
import { trackOncePerPageLoad } from "../analytics";

/** Profile page for an arcade bot: personality and robot appearance. */
const BotProfilePage: React.FC = () => {
  const { name } = useParams();
  const bot = getBotProfile(name ? decodeURIComponent(name) : null);
  React.useEffect(() => {
    trackOncePerPageLoad("bot-profile", "profile_viewed", { profile_kind: "bot", found: !!bot });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!bot) {
    return (
      <main className="mx-auto max-w-2xl p-4 text-slate-100">
        <h1 className="text-xl font-black uppercase tracking-widest">Bot not found</h1>
        <p className="mt-2 text-sm text-slate-300">
          No arcade bot by that name. Known bots:
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {BOT_PROFILES.map((b) => (
            <li key={b.name} className="flex items-center gap-2">
              <UserAvatar username={b.name} sizeClass="h-7 w-7" />
              <ProfileLink username={b.name} />
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const rows: [string, string][] = [
    ["Personality", bot.personalityLabel],
    ["Risk appetite", bot.riskAppetite],
    ["Special-move aversion", bot.specialMoveAversion],
    ["Play style", bot.playStyle],
    ["Ship shape", getShipShape(bot.robotShape).label],
    ["Pattern", getPresetPattern(bot.patternPreset)?.label ?? "Solid"],
    ["Pattern colors", `Background ${bot.patternBg}, foreground ${bot.patternFg}`],
  ];

  return (
    <main className="mx-auto max-w-2xl p-4 text-slate-100">
      <div className="flex items-center gap-4">
        <RobotPiece
          source={bot}
          color={getColorHex(bot.color)}
          className="h-24 w-24"
          testId="bot-profile-robot"
        />
        <div>
          <h1 className="text-2xl font-black uppercase tracking-widest">{bot.name}</h1>
          <p className="text-sm font-bold uppercase tracking-wider text-cyan-300">
            Arcade bot · {bot.personalityLabel}
          </p>
        </div>
      </div>
      <dl className="mt-6 flex flex-col gap-3">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
            <dt className="text-xs font-black uppercase tracking-widest text-slate-400">{label}</dt>
            <dd className="mt-1 text-sm text-slate-100">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-slate-300">
        Bots only ever see public board state, never your programmed moves.{" "}
        <Link to="/arcade" className="font-bold text-cyan-300 underline underline-offset-2">
          Play arcade
        </Link>
      </p>
    </main>
  );
};

export default BotProfilePage;
