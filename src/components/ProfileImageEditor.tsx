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
import { setLocalPresetPattern, setLocalRobotShape } from "../profile/presetStorage";
import { SHIP_SHAPES, getShipShape } from "../profile/shapes";
import RobotPiece from "../profile/RobotPiece";

export interface ProfileImages {
  avatarUrl: string | null;
  patternUrl: string | null;
  patternPreset: string | null;
  robotShape?: string | null;
}

interface Props {
  token: string | null;
  username: string;
  images: ProfileImages;
  onChange: (images: ProfileImages) => void;
}

type Kind = "avatar" | "pattern";

/**
 * Own-profile editor: profile image upload, robot pattern upload,
 * and the preset pattern picker. Files are validated (MIME type and
 * magic bytes), center-cropped square, and resized in the browser;
 * the server re-validates and stores them in S3.
 */
const ProfileImageEditor: React.FC<Props> = ({ token, username, images, onChange }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busyKind, setBusyKind] = useState<Kind | null>(null);
  const [previews, setPreviews] = useState<Partial<Record<Kind, string>>>({});
  const avatarInput = useRef<HTMLInputElement>(null);
  const patternInput = useRef<HTMLInputElement>(null);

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
            patternUrl: data.patternUrl ?? null,
            patternPreset: data.patternPreset ?? null,
            robotShape: data.robotShape ?? images.robotShape ?? null,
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
      onChange(next);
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
    if (kind === "pattern") setLocalPresetPattern(username, null);
    const dataBase64 = await blobToBase64(prepared.blob);
    await run(
      kind,
      () => post({ kind, contentType: prepared.contentType, dataBase64 }, kind),
      kind === "avatar" ? "Profile image updated." : "Robot pattern updated."
    );
  };

  const selectedPreset = images.patternUrl ? "uploaded" : images.patternPreset ?? "none";

  // Live preview of the robot piece exactly as it renders in game:
  // same fallback chain (uploaded pattern, preset, profile image,
  // initial), same board clip shape, plus the score-bar avatar size.
  // A just-chosen upload previews from its local object URL before
  // the server round-trip finishes.
  const previewSource = {
    patternUrl: previews.pattern ?? images.patternUrl,
    patternPreset: images.patternPreset,
    avatarUrl: previews.avatar ?? images.avatarUrl,
    robotShape: images.robotShape,
  };
  const previewBackground = resolveRobotBackground(previewSource);
  const previewLabel =
    previewBackground.kind === "preset"
      ? `${getPresetPattern(previewBackground.presetId)?.label ?? previewBackground.label} preset pattern`
      : previewBackground.kind === "pattern-image"
        ? "your uploaded pattern"
        : previewBackground.kind === "avatar-image"
          ? "your profile image"
          : "your initial, no pattern";
  const robotPreview = (
    <figure
      role="img"
      aria-label={`Preview of your ${getShipShape(images.robotShape).label} robot piece using ${previewLabel}, shown at board size and score bar size`}
      className="flex items-end gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
    >
      <div aria-hidden="true" className="flex flex-col items-center gap-1">
        <div className="flex h-24 w-24 items-center justify-center rounded bg-slate-800/80">
          <RobotPiece testId="robot-piece-preview" source={previewSource} symbol={username.charAt(0).toUpperCase()} symbolClassName="font-orbitron text-xl font-black text-slate-950" className="h-4/5 w-4/5" />
        </div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">On the board</span>
      </div>
      <div aria-hidden="true" className="flex flex-col items-center gap-1 pb-5">
        <RobotPiece testId="robot-avatar-preview" source={previewSource} symbol={username.charAt(0).toUpperCase()} symbolClassName="font-orbitron text-[10px] font-black text-slate-950" className="h-6 w-6" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Score bar</span>
      </div>
      <figcaption aria-hidden="true" className="pb-5 text-xs text-slate-400">
        Your {getShipShape(images.robotShape).label} robot with {previewLabel}.
      </figcaption>
    </figure>
  );

  // Presets work immediately with no migration/S3: save on this
  // device first, apply at once, then sync to the database
  // best-effort (the server reports stored: "device" pre-migration
  // and the profile page re-syncs on later visits).
  const choosePreset = async (presetId: string | null, label: string) => {
    setError(null);
    setLocalPresetPattern(username, presetId);
    onChange({ ...images, patternUrl: null, patternPreset: presetId });
    setStatus(
      presetId
        ? `${label} pattern selected for your robot. Saved on this device.`
        : "No pattern selected. Your robot will use your profile image."
    );
    try {
      const next = await post(
        presetId ? { kind: "pattern", presetId } : { kind: "pattern", clear: true },
        "pattern"
      );
      onChange({ ...next, patternPreset: next.patternPreset ?? presetId });
    } catch {
      // Offline or pre-migration: local choice stands.
    } finally {
      setProgress(null);
    }
  };

  const chooseShape = async (shapeId: string, label: string) => {
    setError(null);
    setLocalRobotShape(username, shapeId);
    onChange({ ...images, robotShape: shapeId });
    setStatus(`${label} ship shape selected. Saved on this device.`);
    try {
      const next = await post({ kind: "shape", shapeId }, "pattern");
      onChange({ ...next, robotShape: next.robotShape ?? shapeId });
    } catch {
      // Offline or pre-migration: local choice stands.
    } finally {
      setProgress(null);
    }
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
        Profile Image &amp; Robot Pattern
      </h2>

      {robotPreview}

      {fileField("avatar", "Profile image", "PNG, JPEG, or WebP. Cropped square and resized before upload; 2 MB max after cropping.", avatarInput)}
      {images.avatarUrl && (
        <button
          type="button"
          disabled={busyKind !== null}
          onClick={() => run("avatar", () => post({ kind: "avatar", clear: true }, "avatar"), "Profile image removed.")}
          className="text-xs font-bold text-rose-400 hover:text-rose-300 uppercase tracking-wider disabled:opacity-50"
        >
          Remove profile image
        </button>
      )}

      <fieldset>
        <legend className="text-xs font-bold text-slate-300 uppercase tracking-wider">
          Ship shape
        </legend>
        <p className="mt-1 text-xs text-slate-400">
          Your robot piece shape in games. Patterns below preview on this shape.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Ship shape">
          {SHIP_SHAPES.map((shape) => (
            <label
              key={shape.id}
              className="flex items-center gap-2 rounded-lg border border-slate-700 p-2 cursor-pointer has-[:checked]:border-cyan-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400"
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
              <RobotPiece source={{ ...previewSource, robotShape: shape.id }} symbol={username.charAt(0).toUpperCase()} symbolClassName="font-orbitron text-sm font-black text-slate-950" className="h-10 w-10" />
              <span className="text-xs font-bold text-slate-200">{shape.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {fileField("pattern", "Upload your own robot pattern", "Used as your robot's background in games. PNG, JPEG, or WebP, cropped square.", patternInput)}
      {images.patternUrl && (
        <div className="flex items-center gap-3">
          <img
            src={images.patternUrl}
            alt={`${username}'s uploaded robot pattern`}
            className="h-12 w-12 rounded border border-slate-700 object-cover"
          />
          <button
            type="button"
            disabled={busyKind !== null}
            onClick={() => run("pattern", () => post({ kind: "pattern", clear: true }, "pattern"), "Robot pattern removed. Your profile image will be used instead.")}
            className="text-xs font-bold text-rose-400 hover:text-rose-300 uppercase tracking-wider disabled:opacity-50"
          >
            Remove uploaded pattern
          </button>
        </div>
      )}

      <fieldset>
        <legend className="text-xs font-bold text-slate-300 uppercase tracking-wider">
          Or choose a preset robot pattern
        </legend>
        <p className="mt-1 text-xs text-slate-400">
          Preset patterns are saved on this device right away and sync to your account when available. With no pattern chosen, your robot uses your profile image, then your initial.
        </p>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          <label className="flex items-center gap-2 rounded-lg border border-slate-700 p-2 cursor-pointer has-[:checked]:border-cyan-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400">
            <input
              type="radio"
              name="pattern-preset"
              value="none"
              checked={selectedPreset === "none"}
              disabled={busyKind !== null}
              onChange={() => choosePreset(null, "None")}
              className="sr-only"
            />
            <RobotPiece source={{ avatarUrl: previews.avatar ?? images.avatarUrl, robotShape: images.robotShape }} symbol={username.charAt(0).toUpperCase()} symbolClassName="font-orbitron text-sm font-black text-slate-950" className="h-10 w-10" />
            <span className="text-xs font-bold text-slate-200">None</span>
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
              <RobotPiece source={{ patternPreset: preset.id, robotShape: images.robotShape }} className="h-10 w-10" />
              <span className="text-xs font-bold text-slate-200">{preset.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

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
