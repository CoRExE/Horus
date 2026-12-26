import { beforeEach, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_ACCENT } from "@horus/core";
import { AccentSettings } from "../src/components/AccentSettings";
import { useAccent } from "../src/theme/accent";
import { useLibrary } from "../src/store/library";

function Harness() {
  useAccent();
  return <AccentSettings />;
}

beforeEach(() => {
  localStorage.clear();
  useLibrary.setState({ accent: DEFAULT_ACCENT });
  document.documentElement.style.removeProperty("--accent-rgb");
});

const accentRgb = () => document.documentElement.style.getPropertyValue("--accent-rgb");

test("choisir une couleur principale l'applique à l'interface et la conserve", () => {
  render(<Harness />);
  expect(screen.getByRole("radio", { name: "Cyan" })).toHaveProperty("checked", true);
  expect(accentRgb()).toBe("25, 243, 255");
  fireEvent.click(screen.getByRole("radio", { name: "Ambre" }));
  expect(screen.getByRole("radio", { name: "Ambre" })).toHaveProperty("checked", true);
  expect(accentRgb()).toBe("255, 184, 0");
  expect(JSON.parse(localStorage.getItem("horus-desktop-library")!).state.accent).toBe("#ffb800");
});

test("une couleur personnalisée trop sombre est refusée", () => {
  render(<Harness />);
  const picker = screen.getByLabelText("Personnalisée");
  fireEvent.change(picker, { target: { value: "#202020" } });
  expect(screen.getByRole("alert").textContent).toMatch(/trop sombre/);
  expect(useLibrary.getState().accent).toBe(DEFAULT_ACCENT);
  fireEvent.change(picker, { target: { value: "#ff9ec8" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(accentRgb()).toBe("255, 158, 200");
  expect(screen.getByText(/Personnalisée · #FF9EC8/)).toBeTruthy();
});

test("une couleur stockée invalide revient à la couleur par défaut", () => {
  useLibrary.setState({ accent: "#000000" });
  render(<Harness />);
  expect(accentRgb()).toBe("25, 243, 255");
});
