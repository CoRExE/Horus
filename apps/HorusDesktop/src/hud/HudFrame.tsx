import { useEffect, useState } from "react";

const SESSION = Math.random().toString(16).slice(2, 6).toUpperCase() + "-" +
  Math.random().toString(16).slice(2, 6).toUpperCase();
const clock = () => new Date().toLocaleTimeString("fr-FR", { hour12: false });

/** Fixed corner brackets and four micro-labels around the window. */
export function HudFrame({ version, native }: { version: string; native: boolean }) {
  const [time, setTime] = useState(clock);
  useEffect(() => {
    const timer = window.setInterval(() => setTime(clock()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="hud-frame" aria-hidden="true">
      <i className="hud-corner tl" />
      <i className="hud-corner tr" />
      <i className="hud-corner bl" />
      <i className="hud-corner br" />
      <span className="hud-label tl">SESSION {SESSION}</span>
      <span className="hud-label tr">{time}</span>
      <span className="hud-label bl">HORUS DESKTOP · v{version}</span>
      <span className={native ? "hud-label br ok" : "hud-label br warn"}>
        {native ? "SYSTÈME OPÉRATIONNEL" : "APERÇU NAVIGATEUR"}
      </span>
    </div>
  );
}

/** "[touche] ACTION" strip shown at the bottom of each screen. */
export function ShortcutBar({ items }: { items: [string, string][] }) {
  return (
    <footer className="shortcut-bar" aria-label="Raccourcis clavier">
      {items.map(([key, action]) => (
        <span key={key + action}>
          <kbd>{key}</kbd> {action}
        </span>
      ))}
    </footer>
  );
}
