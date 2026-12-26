import { useEffect } from "react";
import { accentRgb, resolveAccent } from "@horus/core";
import { useLibrary } from "../store/library";

/** Applies the chosen main colour to every accent-derived CSS token. */
export function useAccent() {
  const accent = useLibrary((state) => state.accent);
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--accent-rgb",
      accentRgb(resolveAccent(accent)).join(", "),
    );
  }, [accent]);
}
