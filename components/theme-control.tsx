"use client";

import { useEffect, useId, useRef, useState } from "react";
import { setThemeChoice, themeChoices, useShownTheme, useThemeChoice, type ThemeChoice } from "../lib/theme";
import { ThemeIcon } from "./icons";

const choiceLabel: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", device: "Same as device" };

/** The tray's sun or moon: what shows now. It opens three joined keys, like the sound key beside it. */
export function ThemeControl({ className = "" }: { className?: string }) {
  const choice = useThemeChoice();
  const shown = useShownTheme();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);

  return (
    <div
      className={`sound-control theme-control ${className}`.trim()}
      data-open={open || undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        toggleRef.current?.focus();
      }}
      ref={rootRef}
    >
      <button aria-expanded={open} aria-label={choice ? `Appearance: ${choiceLabel[choice]}` : "Appearance"} className="sound-control-toggle" onClick={() => setOpen((value) => !value)} ref={toggleRef} style={shown ? undefined : { visibility: "hidden" }} type="button">
        <ThemeIcon dark={shown === "dark"} />
      </button>
      {open ? (
        <div className="sound-control-panel">
          <p id={titleId}>Appearance</p>
          <div aria-labelledby={titleId} className="sound-control-keys" role="group">
            {themeChoices.map((option) => (
              <button aria-pressed={choice === option} key={option} onClick={() => setThemeChoice(option)} type="button">
                {choiceLabel[option]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
