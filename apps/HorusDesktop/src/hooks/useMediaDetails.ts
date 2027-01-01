import { useRef, useState } from "react";
import {
  catalogTmdbId,
  fetchCatalogDetails,
  groupStreamsByLanguage,
  pickStreamLanguage,
  type CatalogState,
  type Episode,
  type SearchResult,
} from "@horus/core";
import { providerFor } from "../services/providers";
import { useLibrary } from "../store/library";
import { errorMessage } from "../services/native";
import type { MediaDetails as Details } from "../types/media";

// Moviez, the only film/series source, can disappear: its failures then mean
// "no playback", not an error, and the TMDB page stays the main content.
const isCatalogue = (media: SearchResult) => media.providerId === "vidzy";

export function useMediaDetails() {
  const [details, setDetails] = useState<Details>();
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [language, setLanguage] = useState("VF");
  const [selectedStream, setSelectedStream] = useState(0);
  const [catalog, setCatalog] = useState<CatalogState>({ status: "none" });
  const [playbackUnavailable, setPlaybackUnavailable] = useState(false);
  const detailsGeneration = useRef(0);
  // Episode changes bump detailsGeneration; the TMDB page only follows the media.
  const catalogGeneration = useRef(0);
  const closeDetails = () => {
    detailsGeneration.current++;
    catalogGeneration.current++;
    setDetails(undefined);
    setDetailsBusy(false);
    setDetailError("");
    setCatalog({ status: "none" });
    setPlaybackUnavailable(false);
  };
  const loadCatalog = async (media: SearchResult) => {
    const generation = ++catalogGeneration.current;
    if (!catalogTmdbId(media)) {
      setCatalog({ status: "none" });
      return;
    }
    const apiUrl = useLibrary.getState().apiUrl;
    if (!apiUrl.trim()) {
      setCatalog({ status: "error", message: "l’adresse de l’API Horus n’est pas configurée (Paramètres)." });
      return;
    }
    setCatalog({ status: "loading" });
    try {
      const result = await fetchCatalogDetails(apiUrl, media);
      if (generation !== catalogGeneration.current) return;
      setCatalog(result ? { status: "ready", details: result } : { status: "missing" });
    } catch (error) {
      if (generation === catalogGeneration.current)
        setCatalog({ status: "error", message: errorMessage(error) });
    }
  };
  const chooseEpisode = async (current: Details, episode: Episode) => {
    const generation = ++detailsGeneration.current;
    setDetails({ ...current, episode, streams: [] });
    setDetailsBusy(true);
    setDetailError("");
    setPlaybackUnavailable(false);
    setLanguage("VF");
    setSelectedStream(0);
    try {
      const streams = await providerFor(current.media).getStreams(episode.id, episode, current.media);
      if (generation !== detailsGeneration.current) return;
      setDetails({ ...current, episode, streams });
      // Preselect the preferred version; the dialog still lets the user switch.
      setLanguage(
        pickStreamLanguage(
          Object.keys(groupStreamsByLanguage(streams)),
          useLibrary.getState().preferredLanguage,
        ) ?? "VF",
      );
      if (!streams.length) {
        if (isCatalogue(current.media)) setPlaybackUnavailable(true);
        else setDetailError("Aucun serveur disponible pour cet épisode.");
      }
    } catch (error) {
      if (generation !== detailsGeneration.current) return;
      if (isCatalogue(current.media)) setPlaybackUnavailable(true);
      else setDetailError(errorMessage(error));
    } finally {
      if (generation === detailsGeneration.current) setDetailsBusy(false);
    }
  };

  const openMedia = async (media: SearchResult, resume?: Episode) => {
    const generation = ++detailsGeneration.current;
    setDetails({ media, episodes: [], streams: [] });
    setDetailsBusy(true);
    setDetailError("");
    setPlaybackUnavailable(false);
    void loadCatalog(media);
    try {
      const episodes = await providerFor(media).getEpisodes(media.id, media);
      if (generation !== detailsGeneration.current) return;
      const current = { media, episodes, streams: [] };
      setDetails(current);
      if (!episodes.length) {
        if (isCatalogue(media)) setPlaybackUnavailable(true);
        else setDetailError("Aucun épisode disponible pour ce média.");
      }
      const initial = resume
        ? episodes.find((item) => item.id === resume.id)
        : episodes.length === 1
          ? episodes[0]
          : undefined;
      if (initial) {
        await chooseEpisode(current, initial);
        return;
      }
    } catch (error) {
      if (generation !== detailsGeneration.current) return;
      if (isCatalogue(media)) setPlaybackUnavailable(true);
      else setDetailError(errorMessage(error));
    } finally {
      if (generation === detailsGeneration.current) setDetailsBusy(false);
    }
  };

  const showEpisode = (details: Details, language: string) => {
    setDetails(details);
    void loadCatalog(details.media);
    setLanguage(language);
    setSelectedStream(0);
    setDetailError(
      `La piste ${language} est indisponible. Choisissez une autre langue pour continuer.`,
    );
  };
  return {
    details,
    detailsBusy,
    detailError,
    catalog,
    playbackUnavailable,
    language,
    selectedStream,
    setLanguage,
    setSelectedStream,
    setDetailError,
    closeDetails,
    chooseEpisode,
    openMedia,
    showEpisode,
  };
}
