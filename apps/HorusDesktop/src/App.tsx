import { groupStreamsByLanguage, normalizeStreamLanguage, sortStreamLanguages } from "@horus/core";
import { useAccent } from "./theme/accent";
import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Decrypt } from "./hud/Decrypt";
import { HudFrame, ShortcutBar } from "./hud/HudFrame";
import { LEAVE_MS, prefersReducedMotion } from "./hud/motion";
import { CatalogueScreen } from "./screens/CatalogueScreen";
import { LibraryScreen } from "./screens/LibraryScreen";
import { DownloadsScreen } from "./screens/DownloadsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { MediaDetailsDialog } from "./components/MediaDetailsDialog";
import { CastDialog } from "./components/CastDialog";
import { DownloadActivity } from "./components/DownloadActivity";
import { Player } from "./components/Player";
import { useLibrary } from "./store/library";
import { errorMessage, isTauri } from "./services/native";
import { offlineDetails, offlineSource } from "./services/offline";
import { useMediaDetails } from "./hooks/useMediaDetails";
import { useCatalogue } from "./hooks/useCatalogue";
import { useCasting } from "./hooks/useCasting";
import { useDownloads } from "./hooks/useDownloads";
import { usePlayback } from "./hooks/usePlayback";
import { useRuntimeInfo } from "./hooks/useRuntimeInfo";
import { useUpdates } from "./hooks/useUpdates";
import { UpdateNotice } from "./components/UpdateNotice";
import { useSettings } from "./hooks/useSettings";
import type { Section } from "./types/media";
const sections = [
  { id: "catalogue", label: "Films & séries" },
  { id: "anime", label: "Animés" },
  { id: "wishlist", label: "Ma liste" },
  { id: "history", label: "Historique" },
  { id: "downloads", label: "Téléchargements" },
  { id: "settings", label: "Paramètres" },
] as const;
export default function App() {
  useAccent();
  const library = useLibrary();
  const [focusDownloadSettings, setFocusDownloadSettings] = useState(false);
  const [section, setSection] = useState<Section>("catalogue");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { runtime, version, versionReady } = useRuntimeInfo(setError);
  const updates = useUpdates(runtime, version, versionReady);
  const {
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
  } = useMediaDetails();
  const {
    devices,
    scanning,
    deviceError,
    setDeviceError,
    castTarget,
    delivery,
    setDelivery,
    scan,
    openCast,
    closeCast,
    castTo,
  } = useCasting();
  const {
    offline,
    download,
    queue,
    removeQueued,
    isDownloading,
    refreshOffline,
    downloadMedia,
    downloadEpisodes,
    cancelDownload,
    removeDownload,
  } = useDownloads({ setError, setNotice, setDetailError, setDeviceError });
  const {
    playing,
    playerRef,
    starting,
    startPlayback,
    stopPlayback,
    playNext,
    retryPlayback,
    changeServer,
    changeLanguage,
    progress,
    nextEpisode,
  } = usePlayback({
    setError,
    setNotice,
    setDetailError,
    setDeviceError,
    closeDetails,
    closeCast,
    showEpisode,
  });
  const { query, setQuery, results, searched, searching, search, resetSearch } =
    useCatalogue(section, setError);
  const { apiInput, setApiInput, saveApiUrl } = useSettings(
    setError,
    setNotice,
  );
  // Leaving a screen plays the assembly animation in reverse, then switches.
  // The stage is inert meanwhile, so nothing is validated blindly.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef(0);
  const navigate = (next: Section) => {
    const apply = () => {
      setLeaving(false);
      setFocusDownloadSettings(false);
      resetSearch();
      setSection(next);
      setError("");
      setNotice("");
      if (next === "downloads")
        void refreshOffline().catch((error) => setError(errorMessage(error)));
    };
    window.clearTimeout(leaveTimer.current);
    if (next === section || prefersReducedMotion()) {
      apply();
      return;
    }
    setLeaving(true);
    leaveTimer.current = window.setTimeout(apply, LEAVE_MS);
  };
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector("dialog[open]")) return;
      const index = Number(event.key);
      if (Number.isInteger(index) && index >= 1 && index <= sections.length) {
        event.preventDefault();
        navigateRef.current(sections[index - 1].id);
      } else if (event.key === "/") {
        const input = document.querySelector<HTMLInputElement>(".search-form input");
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const current = sections.findIndex((item) => item.id === section);
  return (
    <div className="app-shell">
      <HudFrame version={version} native={isTauri()} />
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            navigate("catalogue");
          }}
        >
          <span className="logo" data-text="HORUS">HORUS</span>
          <small>TERMINAL DE VISIONNAGE</small>
        </a>
        <span className="nav-caption">▍ NAVIGATION</span>
        <nav aria-label="Navigation principale">
          {sections.map((item) => (
            <button
              key={item.id}
              className={section === item.id ? "nav-item active" : "nav-item"}
              aria-current={section === item.id ? "page" : undefined}
              aria-label={item.label}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-index" aria-hidden="true">{String(sections.indexOf(item) + 1).padStart(2, "0")}</span>
              <span>{item.label}</span>
              {item.id === "wishlist" && library.wishlist.length > 0 && (
                <small>{library.wishlist.length}</small>
              )}
            </button>
          ))}
        </nav>
        <dl className="sidebar-bottom">
          <div>
            <dt>MODE</dt>
            <dd>{isTauri() ? "BUREAU" : "APERÇU"}</dd>
          </div>
          <div>
            <dt>FFMPEG</dt>
            <dd className={runtime?.ffmpeg ? "ok" : "warn"}>{runtime?.ffmpeg ? "PRÊT" : "ABSENT"}</dd>
          </div>
        </dl>
      </aside>
      <main>
        <header className={leaving ? "page-header is-leaving" : "page-header"}>
          <span className="eyebrow">HORUS / {String(current + 1).padStart(2, "0")}</span>
          <Decrypt as="h1" text={sections[current]?.label ?? ""} />
        </header>
        {!isTauri() && (
          <p className="notice">
            Aperçu de l’interface. La recherche, la lecture et la diffusion
            nécessitent la fenêtre Tauri : <code>pnpm desktop</code>.
          </p>
        )}
        {error && (
          <div className="notice error" role="alert">
            {error}
            <button
              className="icon-button"
              aria-label="Masquer l’erreur"
              onClick={() => setError("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {notice && (
          <div className="notice success" role="status">
            <Check size={18} />
            {notice}
            <button
              className="icon-button"
              aria-label="Masquer le message"
              onClick={() => setNotice("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <UpdateNotice updates={updates} />
        {download && (
          <DownloadActivity
            download={download}
            cancelDownload={() =>
              cancelDownload().catch((error) => setError(errorMessage(error)))
            }
          />
        )}
        {playing && (
          <Player
            ref={playerRef}
            playback={playing}
            languageOptions={
              !playing.offlineId
                ? sortStreamLanguages(Object.keys(groupStreamsByLanguage(playing.alternatives)))
                : undefined
            }
            onLanguageChange={(language) => void changeLanguage(language)}
            serverOptions={
              !playing.offlineId
                ? playing.alternatives.filter(
                    (stream) => normalizeStreamLanguage(stream.language) === playing.language,
                  )
                : undefined
            }
            selectedServer={playing.stream}
            onServerChange={(stream) => void changeServer(stream)}
            serverBusy={starting}
            onStop={() =>
              void stopPlayback().catch((error) =>
                setError(errorMessage(error)),
              )
            }
            onProgress={progress}
            onNext={
              nextEpisode && !starting ? () => void playNext() : undefined
            }
            onRetry={
              !playing.offlineId ? () => void retryPlayback() : undefined
            }
          />
        )}
        <div key={section} className={leaving ? "hud-stage is-leaving" : "hud-stage"} inert={leaving || undefined}>
        {(section === "catalogue" || section === "anime") && (
          <CatalogueScreen
            {...{
              section,
              library,
              query,
              setQuery,
              searched,
              searching,
              error,
              results,
              search,
              openMedia,
            }}
            openSettings={() => navigate("settings")}
            isDesktop={isTauri()}
          />
        )}
        {(section === "wishlist" || section === "history") && (
          <LibraryScreen {...{ section, library, openMedia }} />
        )}
        {section === "downloads" && (
          <DownloadsScreen
            {...{ offline, starting, queue, removeQueued }}
            openDownloadSettings={() => {
              navigate("settings");
              setFocusDownloadSettings(true);
            }}
            playingOfflineId={playing?.offlineId}
            playOffline={(item) =>
              startPlayback(
                offlineDetails(item),
                offlineSource(item),
                undefined,
                item.id,
              )
            }
            castOffline={(item) =>
              openCast(offlineDetails(item), offlineSource(item), item.id)
            }
            removeDownload={removeDownload}
          />
        )}
        {section === "settings" && (
          <SettingsScreen
            downloadsBusy={!!download || queue.length > 0}
            focusDownloadSettings={focusDownloadSettings}
            {...{ apiInput, setApiInput, version, runtime }}
            saveApiUrl={saveApiUrl}
            updates={updates}
          />
        )}
        </div>
        <ShortcutBar
          items={[
            ["1–6", "SECTIONS"],
            ...(section === "catalogue" || section === "anime" ? [["/", "RECHERCHE"] as [string, string]] : []),
            ["ÉCHAP", "FERMER"],
          ]}
        />
      </main>
      {details && !castTarget && (
        <MediaDetailsDialog
          {...{
            details,
            library,
            closeDetails,
            detailError,
            catalog,
            playbackUnavailable,
            detailsBusy,
            starting,
            language,
            setLanguage,
            selectedStream,
            setSelectedStream,
            chooseEpisode,
            startPlayback,
            openCast,
            downloadMedia,
            downloadEpisodes,
          }}
          downloading={
            !!details &&
            isDownloading(
              details,
              (groupStreamsByLanguage(details.streams)[language] ?? [])[
                selectedStream
              ],
            )
          }
          ffmpeg={!!runtime?.ffmpeg}
        />
      )}
      {castTarget && (
        <CastDialog
          {...{
            castTarget,
            delivery,
            setDelivery,
            download,
            starting,
            scanning,
            scan,
            deviceError,
            devices,
          }}
          castTo={(device) => castTo(device, startPlayback, downloadMedia)}
          ffmpeg={!!runtime?.ffmpeg}
          cancelDownload={cancelDownload}
          closeCast={() => {
            if (!starting && !download) closeCast();
          }}
        />
      )}
    </div>
  );
}
