import { LoaderCircle, Star } from "lucide-react";
import {
  formatCatalogDate,
  formatDollars,
  formatRuntime,
  type CatalogDetails,
  type CatalogState,
} from "@horus/core";

const join = (values: string[]) => (values.length ? values.join(", ") : undefined);
const certification = (value?: string) =>
  !value ? undefined : value === "TP" || value === "U" ? "Tous publics"
    : /^-?\d+$/.test(value) ? `−${value.replace("-", "")} ans` : value;
const initials = (name: string) =>
  name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

function facts(details: CatalogDetails): [string, string | undefined][] {
  const movie = details.type === "movie";
  const ended = details.status === "Terminée" || details.status === "Annulé";
  return [
    [movie ? "Sortie" : "Première diffusion", formatCatalogDate(details.releaseDate)],
    [!movie && ended ? "Dernière diffusion" : "", !movie && ended ? formatCatalogDate(details.lastAirDate) : undefined],
    ["Statut", details.status],
    [movie ? "Durée" : "Durée d’un épisode", formatRuntime(details.runtimeMinutes)],
    ["Saisons", details.seasonCount ? `${details.seasonCount} · ${details.episodeCount ?? "?"} épisodes` : undefined],
    [movie ? "Réalisation" : "Création", join(details.directors)],
    ["Scénario", join(details.writers)],
    ["Musique", join(details.composers)],
    [movie ? "Production" : "Diffusion", join(details.companies)],
    ["Pays", join(details.countries)],
    ["Langue originale", details.originalLanguage],
    ["Budget", formatDollars(details.budget)],
    ["Recettes", formatDollars(details.revenue)],
  ];
}

export function CatalogSheet({ catalog, fallbackCover }: { catalog: CatalogState; fallbackCover?: string }) {
  if (catalog.status === "none") return null;
  if (catalog.status === "loading")
    return (
      <p className="loading-line">
        <LoaderCircle className="spin" size={20} /> Chargement de la fiche TMDB…
      </p>
    );
  if (catalog.status === "missing")
    return <p className="notice">Aucune fiche TMDB n’est disponible pour ce titre.</p>;
  if (catalog.status === "error")
    return (
      <p className="notice error" role="alert">
        Fiche TMDB indisponible : {catalog.message}
      </p>
    );

  const { details } = catalog;
  const poster = details.posterUrl ?? fallbackCover;
  const year = details.releaseDate?.slice(0, 4);
  const meta = [
    details.type === "movie" ? "Film" : "Série",
    year,
    formatRuntime(details.runtimeMinutes),
    certification(details.certification),
  ].filter(Boolean);

  return (
    <section className="catalog-sheet" aria-label="Fiche TMDB">
      <div
        className="catalog-hero"
        style={details.backdropUrl ? { backgroundImage: `url("${details.backdropUrl}")` } : undefined}
      >
        <div className="catalog-hero-shade">
          {poster && <img className="catalog-poster" src={poster} alt="" loading="lazy" />}
          <div className="catalog-headline">
            {details.originalTitle && <span className="eyebrow">{details.originalTitle}</span>}
            {details.tagline && <p className="catalog-tagline">{details.tagline}</p>}
            <p className="catalog-meta">{meta.join(" · ")}</p>
            {details.rating && (
              <p className="catalog-rating">
                <Star size={14} /> {details.rating.average.toFixed(1).replace(".", ",")}/10
                <small>{details.rating.count.toLocaleString("fr-FR")} votes TMDB</small>
              </p>
            )}
          </div>
        </div>
      </div>

      {details.genres.length > 0 && (
        <ul className="catalog-genres" aria-label="Genres">
          {details.genres.map((genre) => <li key={genre}>{genre}</li>)}
        </ul>
      )}

      <p className="catalog-overview">{details.overview ?? "Aucun synopsis disponible."}</p>

      <dl className="catalog-facts">
        {facts(details)
          .filter((fact): fact is [string, string] => Boolean(fact[0] && fact[1]))
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>

      {details.cast.length > 0 && (
        <div className="catalog-block">
          <h3 className="eyebrow">DISTRIBUTION</h3>
          <ul className="catalog-cast">
            {details.cast.map((person) => (
              <li key={`${person.name}-${person.character ?? ""}`}>
                {person.profileUrl ? (
                  <img src={person.profileUrl} alt="" loading="lazy" />
                ) : (
                  <span className="catalog-initials" aria-hidden="true">{initials(person.name)}</span>
                )}
                <strong>{person.name}</strong>
                {person.character && <small>{person.character}</small>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {details.seasons.length > 0 && (
        <div className="catalog-block">
          <h3 className="eyebrow">SAISONS</h3>
          <ul className="catalog-seasons">
            {details.seasons.map((season) => (
              <li key={season.number}>
                <span>{season.name}</span>
                <small>
                  {season.episodeCount} épisode{season.episodeCount > 1 ? "s" : ""}
                  {season.airDate ? ` · ${season.airDate.slice(0, 4)}` : ""}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}

      {details.imdbId && (
        <small className="muted">Données TMDB · IMDb {details.imdbId}</small>
      )}
    </section>
  );
}
