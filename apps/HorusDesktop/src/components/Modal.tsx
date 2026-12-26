import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Decrypt } from "../hud/Decrypt";
import { CLOSE_MS, prefersReducedMotion } from "../hud/motion";

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      window.clearTimeout(timer.current);
      dialog.close();
    };
  }, []);
  // The dialog folds back (reversed assembly) before the parent removes it.
  const requestClose = () => {
    if (closing) return;
    if (prefersReducedMotion()) return onClose();
    setClosing(true);
    timer.current = window.setTimeout(onClose, CLOSE_MS);
  };
  const classes = ["modal", wide && "wide", closing && "is-closing"].filter(Boolean).join(" ");
  return (
    <dialog
      ref={ref}
      className={classes}
      aria-label={title}
      inert={closing || undefined}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <header className="modal-header">
        <Decrypt as="h2" text={title} />
        <button className="icon-button" aria-label="Fermer" onClick={requestClose}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
