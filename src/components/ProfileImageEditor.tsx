import React, { useRef, useState } from "react";
import { API_BASE_URL } from "../game/utils";
import { prepareImageUpload } from "../profile/cropImage";
import {
  PRESET_PATTERNS,
  getPresetPattern,
  presetPatternSvgUrl,
  resolveRobotBackground,
  robotBackgroundStyle,
} from "../profile/patterns";
import { getLocalPatternStyle, setLocalPatternStyle, setLocalPresetPattern, setLocalRobotShape } from "../profile/presetStorage";
import { SHIP_SHAPES, getShipShape } from "../profile/shapes";
import RobotPiece from "../profile/RobotPiece";
import PlayerCard from "./PlayerCard";

export interface ProfileImages {
  avatarUrl: string | null;
  patternPreset: string | null;
  robotShape?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
}

interface Props {
  token: string | null;
  username: string;
  images: ProfileImages;
  // Functional updates only: async save responses must merge into
  // the LATEST selection, never a stale `images` closure. Merging a
  // stale closure is what made the picker toggle between the current
  // and previous choice when saves resolved out of order.
  onChange: React.Dispatch<React.SetStateAction<ProfileImages>>;
}

type Kind = "avatar" | "pattern"; // "pattern" = preset/style saves, no uploads

/**
 * Own-profile editor: preset pattern picker with scale/colors and
 * robot shape. Upload-your-own-pattern was removed Dec 16. Files are validated (MIME type and
 * magic bytes), center-cropped square, and resized in the browser;
 * the server re-validates and stores them in S3.
 */
const ProfileImageEditor: React.FC<Props> = ({ token, username, images, onChange }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busyKind, setBusyKind] = useState<Kind | null>(null);
  const [previews, setPreviews] = useState<Partial<Record<Kind, string>>>({});
  // Latest-wins sequence per customization field. A save response
  // that resolves after a newer pick for the same field is dropped
  // instead of reverting the UI to the previous choice.
  const choiceSeq = useRef({ preset: 0, shape: 0, style: 0 });
  const imagesRef = useRef(images);
  imagesRef.current = images;

  const post = (payload: Record<string, unknown>, kind: Kind): Promise<ProfileImages> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE_URL}/upload-profile-image`);
      xhr.setRequestHeader("Content-Type", "application/json");
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      // Progress bar is for file uploads only; preset picks are tiny
      // JSON and must not leave an "Uploading… 100%" bar behind.
      if (typeof payload.dataBase64 === "string") {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
        };
      }
      xhr.onload = () => {
        let data: any = {};
        try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* keep {} */ }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({
            avatarUrl: data.avatarUrl ?? null,
            patternScale: data.patternScale ?? null,
            patternBg: data.patternBg ?? null,
            patternFg: data.patternFg ?? null,
            patternPreset: data.patternPreset ?? null,
            robotShape: data.robotShape ?? null,
          });
        } else {
          reject(new Error(data.message || `Could not save ${kind}.`));
        }
      };
      xhr.onerror = () => reject(new Error(`Could not save ${kind}. Check your connection.`));
      xhr.send(JSON.stringify(payload));
    });

  const run = async (kind: Kind, work: () => Promise<ProfileImages>, done: string) => {
    setError(null);
    setStatus(null);
    setBusyKind(kind);
    setProgress(null);
    try {
      const next = await work();
      // Merge only fields the server actually returned into the
      // latest state; nulls mean "not stored / not applicable",
      // never "clear the player's current pick".
      onChange((prev) => ({
        ...prev,
        ...(next.avatarUrl !== null ? { avatarUrl: next.avatarUrl } : {}),
        ...(next.patternPreset !== null ? { patternPreset: next.patternPreset } : {}),
        ...(next.robotShape ? { robotShape: next.robotShape } : {}),
        ...(next.patternScale !== null && next.patternScale !== undefined ? { patternScale: next.patternScale } : {}),
        ...(next.patternBg ? { patternBg: next.patternBg } : {}),
        ...(next.patternFg ? { patternFg: next.patternFg } : {}),
      }));
      setStatus(done);
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusyKind(null);
      setProgress(null);
    }
  };

  const handleFile = async (kind: Kind, file: File | undefined) => {
    if (!file) return;
    setError(null);
    let prepared;
    try {
      prepared = await prepareImageUpload(file);
    } catch (err: any) {
      setError(err.message || "That image could not be used.");
      return;
    }
    setPreviews((p) => ({ ...p, [kind]: prepared.previewUrl }));
    const dataBase64 = await blobToBase64(prepared.blob);
    await run(
      kind,
      () => post({ kind, contentType: prepared.contentType, dataBase64 }, kind),
      "Profile image updated."
    );
  };

  const selectedPreset = images.patternPreset ?? "none";
  const localStyle = getLocalPatternStyle(username);
  const patternScale = images.patternScale ?? localStyle.patternScale ?? 0;
  const selectedPresetDef = getPresetPattern(images.patternPreset);
  const patternBg = images.patternBg ?? localStyle.patternBg ?? selectedPresetDef?.background ?? "#06b6d4";
  const patternFg = images.patternFg ?? localStyle.patternFg ?? selectedPresetDef?.foreground ?? "#0f172a";

  // Live preview of the robot piece exactly as it renders in game:
  // same fallback chain (uploaded pattern, preset, profile image,
  // initial), same board clip shape, plus the score-bar avatar size.
  // A just-chosen upload previews from its local object URL before
  // the server round-trip finishes.
  const previewSource = {
    patternPreset: images.patternPreset,
    patternScale,
    patternBg,
    patternFg,
    robotShape: images.robotShape,
  };
  const previewBackground = resolveRobotBackground(previewSource);
  const previewLabel =
    previewBackground.kind === "preset"
      ? `${getPresetPattern(previewBackground.presetId)?.label ?? previewBackground.label} preset pattern`
      : "solid color, no pattern";
  // Sticky live preview: player card (robot avatar + name, as in
  // lists/score bar) beside the board-size robot, updating live
  // with pattern, scale, colors, and robot shape.
  const robotPreview = (
    <figure
      role="img"
      aria-label={`Preview of your ${getShipShape(images.robotShape).label} robot using ${previewLabel}, shown as a player card and at board size`}
      className="sticky top-2 z-20 flex items-start gap-4 rounded-lg border border-slate-700 bg-slate-950/95 p-3 shadow-lg"
    >
      <div aria-hidden="true" className="min-w-0 flex-1">
        <PlayerCard
          username={username}
          robotShape={images.robotShape}
          patternPreset={images.patternPreset}
          patternScale={patternScale}
          patternBg={patternBg}
          patternFg={patternFg}
          avatarSizeClass="h-10 w-10"
          linkProfile={false}
        >
          <span className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>{previewLabel}</span>
            <span className="font-bold text-slate-300">0/10</span>
          </span>
        </PlayerCard>
        <span className="mt-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">Player card</span>
      </div>
      <div aria-hidden="true" className="flex flex-col items-center gap-1">
        <div className="flex h-24 w-24 items-center justify-center rounded bg-slate-800/80">
          <RobotPiece testId="robot-piece-preview" source={previewSource} className="h-4/5 w-4/5" />
        </div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">On the board</span>
      </div>
    </figure>
  );

  // Presets work immediately with no migration/S3: save on this
  // device first, apply at once, then sync to the database
  // best-effort (the server reports stored: "device" pre-migration
  // and the profile page re-syncs on later visits).
  const choosePreset = async (presetId: string | null, label: string) => {
    const seq = ++choiceSeq.current.preset;
    setError(null);
    setLocalPresetPattern(username, presetId);
    onChange((prev) => ({ ...prev, patternPreset: presetId }));
    setStatus(
      presetId
        ? `${label} pattern selected for your robot. Saved on this device.`
        : "Solid pattern selected for your robot."
    );
    try {
      const next = await post(
        presetId ? { kind: "pattern", presetId } : { kind: "pattern", clear: true },
        "pattern"
      );
      if (seq !== choiceSeq.current.preset) return; // newer pick wins
      // Ack only: keep the player's latest preset/shape/style. The
      // server echo must not toggle the picker back to a previous
      // selection (pre-migration responses carry null fields).
      onChange((prev) => ({
        ...prev,
        patternPreset: presetId,
        ...(next.avatarUrl !== null ? { avatarUrl: next.avatarUrl } : {}),
      }));
    } catch {
      // Offline or pre-migration: local choice stands.
    } finally {
      setProgress(null);
    }
  };

  const chooseShape = async (shapeId: string, label: string) => {
    const seq = ++choiceSeq.current.shape;
    setError(null);
    setLocalRobotShape(username, shapeId);
    onChange((prev) => ({ ...prev, robotShape: shapeId }));
    setStatus(`${label} robot shape selected. Saved on this device.`);
    try {
      const next = await post({ kind: "shape", shapeId }, "pattern");
      if (seq !== choiceSeq.current.shape) return; // newer pick wins
      onChange((prev) => ({
        ...prev,
        robotShape: shapeId,
        ...(next.avatarUrl !== null ? { avatarUrl: next.avatarUrl } : {}),
      }));
    } catch {
      // Offline or pre-migration: local choice stands.
    } finally {
      setProgress(null);
    }
  };

  const updateStyle = (patch: Partial<ProfileImages>) => {
    const seq = ++choiceSeq.current.style;
    // Base the patch on the latest images (ref), not the render
    // closure: rapid slider/color input otherwise re-applies stale
    // values and the preview toggles current/previous.
    const latest = imagesRef.current;
    const next = {
      ...latest,
      patternScale: latest.patternScale ?? patternScale,
      patternBg: latest.patternBg ?? patternBg,
      patternFg: latest.patternFg ?? patternFg,
      ...patch,
    };
    imagesRef.current = next;
    setLocalPatternStyle(username, next);
    onChange((prev) => ({ ...prev, ...patch }));
    // Best-effort server sync; the response is intentionally not
    // merged back, so an out-of-order ack cannot revert the style.
    void seq;
    void post({ kind: "patternStyle", patternScale: next.patternScale, patternBg: next.patternBg, patternFg: next.patternFg }, "pattern").catch(() => {});
  };

  const fileField = (kind: Kind, label: string, hint: string, ref: React.RefObject<HTMLInputElement | null>) => (
    <div>
      <label htmlFor={`profile-${kind}-file`} className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
        {label}
      </label>
      <input
        id={`profile-${kind}-file`}
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busyKind !== null}
        aria-describedby={`profile-${kind}-hint`}
        onChange={(e) => {
          handleFile(kind, e.target.files?.[0]);
          e.target.value = "";
        }}
        className="mt-1 block w-full text-sm text-slate-300 file:mr-3 file:rounded file:border-0 file:bg-cyan-500 file:px-3 file:py-2 file:font-bold file:text-slate-950 disabled:opacity-50"
      />
      <p id={`profile-${kind}-hint`} className="mt-1 text-xs text-slate-400">{hint}</p>
      {previews[kind] && (
        <img
          src={previews[kind]}
          alt={`Preview of your new ${kind === "avatar" ? "profile image" : "robot pattern"}`}
          className="mt-2 h-20 w-20 rounded-lg border border-slate-700 object-cover"
        />
      )}
    </div>
  );

  return (
    <section
      aria-labelledby="profile-images-heading"
      className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-5"
    >
      <h2 id="profile-images-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">
        Robot Pattern
      </h2>

      {robotPreview}

      {/* Profile image upload hidden until that feature is locked in. */}

      <fieldset>
        <legend className="text-xs font-bold text-slate-300 uppercase tracking-wider">
          Robot shape
        </legend>
        <p className="mt-1 text-xs text-slate-400">
          Your robot shape in games. Patterns below preview on this shape.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Robot shape">
          {SHIP_SHAPES.map((shape) => (
            <label
              key={shape.id}
              className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-700 p-2 text-center cursor-pointer has-[:checked]:border-cyan-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400"
            >
              <input
                type="radio"
                name="robot-shape"
                value={shape.id}
                checked={getShipShape(images.robotShape).id === shape.id}
                disabled={busyKind !== null}
                onChange={() => chooseShape(shape.id, shape.label)}
                className="sr-only"
              />
              <RobotPiece source={{ ...previewSource, robotShape: shape.id }} className="h-10 w-10" />
              <span className="text-xs font-bold text-slate-200">{shape.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-xs font-bold text-slate-300 uppercase tracking-wider">
          Choose a preset robot pattern
        </legend>
        <p className="mt-1 text-xs text-slate-400">
          Preset patterns are saved on this device right away and sync to your account when available. Solid uses your background color.
        </p>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <label className="flex items-center gap-2 rounded-lg border border-slate-700 p-2 cursor-pointer has-[:checked]:border-cyan-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400">
            <input
              type="radio"
              name="pattern-preset"
              value="none"
              checked={selectedPreset === "none"}
              disabled={busyKind !== null}
              onChange={() => choosePreset(null, "Solid")}
              className="sr-only"
            />
            <RobotPiece source={{ robotShape: images.robotShape, patternBg, patternFg }} className="h-10 w-10" />
            <span className="text-xs font-bold text-slate-200">Solid</span>
          </label>
          {PRESET_PATTERNS.map((preset) => (
            <label
              key={preset.id}
              className="flex items-center gap-2 rounded-lg border border-slate-700 p-2 cursor-pointer has-[:checked]:border-cyan-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400"
            >
              <input
                type="radio"
                name="pattern-preset"
                value={preset.id}
                checked={selectedPreset === preset.id}
                disabled={busyKind !== null}
                onChange={() => choosePreset(preset.id, preset.label)}
                className="sr-only"
              />
              <RobotPiece source={{ patternPreset: preset.id, robotShape: images.robotShape, patternScale, patternBg, patternFg }} className="h-10 w-10" />
              <span className="text-xs font-bold text-slate-200">{preset.label}</span>
            </label>
          ))}
        </div>
      </fieldset>


      <div className="space-y-4">
        <div>
          <label htmlFor="pattern-scale" className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
            Pattern scale
          </label>
          <div className="mt-1 flex items-center gap-3">
            <span className="text-[11px] font-bold uppercase text-slate-400">Zoom out</span>
            <input
              id="pattern-scale"
              type="range"
              min={-50}
              max={50}
              step={0.5}
              value={patternScale}
              aria-valuetext={patternScale === 0 ? "Default scale" : patternScale > 0 ? `Zoomed in ${patternScale}` : `Zoomed out ${-patternScale}`}
              onChange={(e) => updateStyle({ patternScale: Number(e.target.value) })}
              className="min-h-[44px] flex-1 accent-cyan-400"
            />
            <span className="text-[11px] font-bold uppercase text-slate-400">Zoom in</span>
          </div>
          <p className="text-xs text-slate-400">Middle is the default scale. Up makes pattern elements bigger, down shows more of the pattern. Solid is unaffected.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pattern-bg" className="block text-xs font-bold text-slate-300 uppercase tracking-wider">Background color</label>
            <input id="pattern-bg" type="color" value={patternBg} onChange={(e) => updateStyle({ patternBg: e.target.value })} className="mt-1 h-11 w-full cursor-pointer rounded border border-slate-700 bg-slate-900" />
          </div>
          <div>
            <label htmlFor="pattern-fg" className="block text-xs font-bold text-slate-300 uppercase tracking-wider">Foreground color</label>
            <input id="pattern-fg" type="color" value={patternFg} onChange={(e) => updateStyle({ patternFg: e.target.value })} className="mt-1 h-11 w-full cursor-pointer rounded border border-slate-700 bg-slate-900" />
          </div>
        </div>
        <p className="text-xs text-slate-400">Background is the solid color and pattern backdrop; foreground is the pattern elements. Both apply to every pattern, including Solid.</p>
      </div>

      {progress !== null && (
        <div>
          <label htmlFor="profile-image-progress" className="text-xs font-bold text-slate-300">
            Uploading… {progress}%
          </label>
          <progress id="profile-image-progress" value={progress} max={100} className="block w-full" />
        </div>
      )}
      {busyKind !== null && progress === null && (
        <p role="status" className="text-sm text-slate-300">Saving…</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">{error}</p>
      )}
      {status && (
        <p role="status" aria-live="polite" className="text-sm text-emerald-400">{status}</p>
      )}
    </section>
  );
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result).split(",")[1];
      if (!base64) {
        reject(new Error("Could not read that image."));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(blob);
  });
}

export default ProfileImageEditor;
