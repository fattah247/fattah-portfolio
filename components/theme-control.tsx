"use client";

import { useId } from "react";
import { setThemeChoice, themeChoices, useShownTheme, useThemeChoice, type ThemeChoice } from "../lib/theme";
import { ThemeIcon } from "./icons";
import { useTrayPanel } from "./use-tray-panel";

const choiceLabel: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", device: "Same as device" };

/** The tray's sun or moon: what shows now. It opens three joined keys, like the sound key beside it. */
export function ThemeControl({ className = "" }: { className?: string }) {
  const choice = useThemeChoice();
  const shown = useShownTheme();
  const { open, setOpen, rootRef, toggleRef } = useTrayPanel();
  const titleId = useId();

  return (
    <div
      className={`sound-control theme-control ${className}`.trim()}
      data-open={open || undefined}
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
