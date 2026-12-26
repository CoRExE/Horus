import { useState } from "react";
import { ACCENT_PRESETS, isReadableAccent, resolveAccent } from "@horus/core";
import { useLibrary } from "../store/library";

/** Settings card: main colour of the interface, presets or a custom one. */
export function AccentSettings() {
  const accent = useLibrary((state) => resolveAccent(state.accent));
  const setAccent = useLibrary((state) => state.setAccent);
  const [rejected, setRejected] = useState(false);
  const custom = !ACCENT_PRESETS.some((preset) => preset.value === accent);

  const choose = (value: string) => {
    const readable = isReadableAccent(value);
    setRejected(!readable);
    if (readable) setAccent(value.toLowerCase());
  };

  return (
    <section className="settings-card accent-settings">
      <h2>Apparence</h2>
      <p>Couleur principale de l’interface. Le magenta reste réservé aux actions risquées.</p>
      <fieldset>
        <legend>Couleur principale</legend>
        <div className="accent-swatches">
          {ACCENT_PRESETS.map((preset) => (
            <label key={preset.value} className="accent-swatch">
              <input
                type="radio"
                name="accent"
                value={preset.value}
                checked={accent === preset.value}
                onChange={() => choose(preset.value)}
              />
              <span className="accent-chip" style={{ background: preset.value }} aria-hidden="true" />
              {preset.name}
            </label>
          ))}
          <label className="accent-swatch">
            <input
              type="color"
              value={accent}
              onChange={(event) => choose(event.target.value)}
              aria-describedby={rejected ? "accent-error" : undefined}
            />
            {custom ? `Personnalisée · ${accent.toUpperCase()}` : "Personnalisée"}
          </label>
        </div>
      </fieldset>
      {rejected && (
        <p id="accent-error" className="notice error" role="alert">
          Couleur trop sombre : elle ne resterait pas lisible sur le fond.
        </p>
      )}
    </section>
  );
}
