import {
  AnimeSamaProvider,
  MoviezProvider,
  type SearchResult,
  type HorusProvider,
} from "@horus/core";
import { useLibrary } from "../store/library";

export function providerFor(media: Pick<SearchResult, "providerId">): HorusProvider {
  return media.providerId === "anime-sama"
    ? new AnimeSamaProvider()
    // The TMDB catalogue keeps its historical "vidzy" id; Moviez now plays it.
    : new MoviezProvider({ catalogApiUrl: useLibrary.getState().apiUrl });
}

export async function searchMedia(
  section: "anime" | "catalogue",
  query: string,
) {
  return providerFor({
    providerId: section === "anime" ? "anime-sama" : "vidzy",
  }).search(query);
}
