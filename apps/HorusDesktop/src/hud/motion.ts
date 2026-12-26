/** Duration of the reversed assembly played before a screen is replaced. */
export const LEAVE_MS = 200;
/** Duration of the reversed assembly of a closing dialog. */
export const CLOSE_MS = 170;

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
