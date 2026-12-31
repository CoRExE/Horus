import { expect, test } from "vitest";
import { sourcePayload, wantedAudio } from "../src/services/native";

const stream = (language: string) => ({
  url: "https://fixture.invalid/master.m3u8",
  language,
  quality: "auto",
  server: "Moviez",
});

test("la VF demande l'audio français, la VO et la VOSTFR l'audio d'origine", () => {
  expect(wantedAudio("VF")).toBe("fr");
  expect(wantedAudio("vff")).toBe("fr");
  expect(wantedAudio(undefined)).toBe("fr");
  expect(wantedAudio("VOSTFR")).toBe("orig");
  expect(wantedAudio("VO")).toBe("orig");
  expect(wantedAudio("VJ")).toBeNull();
});

test("la source transmise au relais porte la langue audio voulue", () => {
  expect(sourcePayload({ ...stream("VOSTFR"), headers: { Referer: "https://fixture.invalid/" } })).toEqual({
    url: "https://fixture.invalid/master.m3u8",
    headers: { Referer: "https://fixture.invalid/" },
    audio: "orig",
  });
  expect(sourcePayload(stream("VF"))).toEqual({
    url: "https://fixture.invalid/master.m3u8",
    headers: {},
    audio: "fr",
  });
});
