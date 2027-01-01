import { beforeEach, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LanguageSettings } from "../src/components/LanguageSettings";
import { useLibrary } from "../src/store/library";

beforeEach(() => {
  localStorage.clear();
  useLibrary.setState({ preferredLanguage: "VF" });
});

test("la langue préférée se choisit dans les paramètres et se conserve", () => {
  render(<LanguageSettings />);
  expect(screen.getByRole("radio", { name: /VF/ })).toHaveProperty("checked", true);
  fireEvent.click(screen.getByRole("radio", { name: /^VO Audio original$/ }));
  expect(screen.getByRole("radio", { name: /^VO Audio original$/ })).toHaveProperty("checked", true);
  expect(useLibrary.getState().preferredLanguage).toBe("VO");
  expect(JSON.parse(localStorage.getItem("horus-desktop-library")!).state.preferredLanguage).toBe("VO");
});
