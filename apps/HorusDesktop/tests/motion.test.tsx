import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "../src/App";
import { Modal } from "../src/components/Modal";
import { Decrypt } from "../src/hud/Decrypt";
import { CLOSE_MS, LEAVE_MS } from "../src/hud/motion";
import { useLibrary } from "../src/store/library";

vi.mock("../src/services/native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/services/native")>()),
  isTauri: () => false,
  invoke: vi.fn(),
}));

// The shared setup reports reduced motion; these tests run the animated path.
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.clear();
  useLibrary.setState({ apiUrl: "", wishlist: [], history: [] });
});
afterEach(() => {
  vi.useRealTimers();
});

test("changer d'écran joue l'assemblage inverse, ignore les clics, puis remplace l'écran", () => {
  const { container } = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Ma liste" }));
  const stage = container.querySelector(".hud-stage")!;
  expect(stage.classList).toContain("is-leaving");
  expect(stage.hasAttribute("inert")).toBe(true);
  expect(screen.getByRole("heading", { level: 1, name: "Films & séries" })).toBeTruthy();
  act(() => vi.advanceTimersByTime(LEAVE_MS));
  expect(screen.getByRole("heading", { level: 1, name: "Ma liste" })).toBeTruthy();
  expect(container.querySelector(".hud-stage")!.classList).not.toContain("is-leaving");
});

test("les chiffres ouvrent les sections, sauf pendant la saisie", () => {
  render(<App />);
  fireEvent.keyDown(window, { key: "6" });
  act(() => vi.advanceTimersByTime(LEAVE_MS));
  expect(screen.getByRole("heading", { level: 1, name: "Paramètres" })).toBeTruthy();
  const field = screen.getByRole("textbox", { name: /adresse/i });
  fireEvent.keyDown(field, { key: "1" });
  act(() => vi.advanceTimersByTime(LEAVE_MS));
  expect(screen.getByRole("heading", { level: 1, name: "Paramètres" })).toBeTruthy();
});

test("une fenêtre se replie avant d'être fermée", () => {
  const onClose = vi.fn();
  render(<Modal title="Fiche" onClose={onClose}>contenu</Modal>);
  fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
  expect(screen.getByRole("dialog").classList).toContain("is-closing");
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
  act(() => vi.advanceTimersByTime(CLOSE_MS));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("le texte déchiffré garde son nom accessible et se résout", () => {
  render(<Decrypt as="h2" text="Titre final" />);
  const heading = screen.getByRole("heading", { name: "Titre final" });
  expect(heading.textContent).not.toBe("Titre final");
  for (let frame = 0; frame < 40; frame++) act(() => vi.advanceTimersByTime(16));
  expect(heading.textContent).toBe("Titre final");
});
