import type { MouseEvent } from "react";

/** Safari doesn't focus a clicked button or link. This does, without a ring, so the next key starts from there. */
export function focusClicked(event: MouseEvent<HTMLElement>) {
  // A key, a screen reader or a script clicks without a pointer's count, and leaves the focus where it is.
  if (event.detail === 0) return;
  const control = (event.target as Element).closest<HTMLElement>("a[href], button");
  if (!control || !event.currentTarget.contains(control) || control === document.activeElement) return;
  control.focus({ focusVisible: false, preventScroll: true });
}
