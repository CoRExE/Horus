import React from 'react';
import { HUD, hudStyles, tint, FONT } from './hud/theme';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  formatCatalogDate,
  formatDollars,
  formatRuntime,
  type CatalogDetails,
  type CatalogState,
} from '@horus/core';


const join = (values: string[]) => (values.length ? values.join(', ') : undefined);
const certification = (value?: string) =>
  !value ? undefined : value === 'TP' || value === 'U' ? 'Tous publics'
    : /^-?\d+$/.test(value) ? `−${value.replace('-', '')} ans` : value;
const initials = (name: string) =>
  name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

function facts(details: CatalogDetails): [string, string][] {
  const movie = details.type === 'movie';
  const ended = details.status === 'Terminée' || details.status === 'Annulé';
  const rows: [string, string | undefined][] = [
    [movie ? 'SORTIE' : 'PREMIÈRE DIFFUSION', formatCatalogDate(details.releaseDate)],
    ['DERNIÈRE DIFFUSION', !movie && ended ? formatCatalogDate(details.lastAirDate) : undefined],
    ['STATUT', details.status],
    [movie ? 'DURÉE' : 'DURÉE D’UN ÉPISODE', formatRuntime(details.runtimeMinutes)],
    ['SAISONS', details.seasonCount ? `${details.seasonCount} · ${details.episodeCount ?? '?'} épisodes` : undefined],
    [movie ? 'RÉALISATION' : 'CRÉATION', join(details.directors)],
    ['SCÉNARIO', join(details.writers)],
    ['MUSIQUE', join(details.composers)],
    [movie ? 'PRODUCTION' : 'DIFFUSION', join(details.companies)],
    ['PAYS', join(details.countries)],
    ['LANGUE ORIGINALE', details.originalLanguage],
    ['BUDGET', formatDollars(details.budget)],
    ['RECETTES', formatDollars(details.revenue)],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

export function CatalogSection({ catalog }: { catalog: CatalogState }) {
  if (catalog.status === 'none') return null;
  if (catalog.status === 'loading') {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="small" color={HUD.cyan} />
        <Text style={styles.statusText}>CHARGEMENT DE LA FICHE TMDB</Text>
      </View>
    );
  }
  if (catalog.status === 'missing') {
    return <Text style={styles.statusText}>Aucune fiche TMDB pour ce titre.</Text>;
  }
  if (catalog.status === 'error') {
    return <Text style={[styles.statusText, styles.error]}>Fiche TMDB indisponible : {catalog.message}</Text>;
  }

  const { details } = catalog;
  const meta = [
    details.type === 'movie' ? 'Film' : 'Série',
    details.releaseDate?.slice(0, 4),
    formatRuntime(details.runtimeMinutes),
    certification(details.certification),
  ].filter(Boolean).join(' · ');

  return (
    <View style={styles.container}>
      {details.originalTitle && <Text style={styles.original}>{details.originalTitle}</Text>}
      {details.tagline && <Text style={styles.tagline}>{details.tagline}</Text>}
      <Text style={styles.meta}>{meta}</Text>
      {details.rating && (
        <Text style={styles.rating}>
          ★ {details.rating.average.toFixed(1).replace('.', ',')}/10
          <Text style={styles.ratingCount}>  {details.rating.count.toLocaleString('fr-FR')} votes</Text>
        </Text>
      )}

      {details.genres.length > 0 && (
        <View style={styles.genres}>
          {details.genres.map(genre => (
            <Text key={genre} style={styles.genre}>{genre.toUpperCase()}</Text>
          ))}
        </View>
      )}

      <Text style={styles.overview}>{details.overview ?? 'Aucun synopsis disponible.'}</Text>

      <View style={styles.facts}>
        {facts(details).map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>

      {details.cast.length > 0 && (
        <>
          <Text style={styles.heading}>▍ DISTRIBUTION</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cast}>
            {details.cast.map(person => (
              <View key={`${person.name}-${person.character ?? ''}`} style={styles.person}>
                {person.profileUrl ? (
                  <Image source={{ uri: person.profileUrl }} style={styles.photo} />
                ) : (
                  <View style={[styles.photo, styles.initials]}>
                    <Text style={styles.initialsText}>{initials(person.name)}</Text>
                  </View>
                )}
                <Text style={styles.personName} numberOfLines={2}>{person.name}</Text>
                {person.character && <Text style={styles.character} numberOfLines={2}>{person.character}</Text>}
              </View>
            ))}
          </ScrollView>
        </>
      )}

      {details.seasons.length > 0 && (
        <>
          <Text style={styles.heading}>▍ SAISONS</Text>
          <View style={styles.seasons}>
            {details.seasons.map(season => (
              <View key={season.number} style={styles.season}>
                <Text style={styles.seasonName}>{season.name}</Text>
                <Text style={styles.seasonInfo}>
                  {season.episodeCount} ép.{season.airDate ? ` · ${season.airDate.slice(0, 4)}` : ''}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = hudStyles(() => ({
  container: { alignSelf: 'stretch', marginBottom: 20 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  statusText: { color: HUD.label, fontFamily: FONT.mono, fontSize: 11, letterSpacing: 1.5, marginBottom: 16, textAlign: 'center' },
  error: { color: HUD.magenta, letterSpacing: 0.5 },
  original: { color: HUD.label, fontFamily: FONT.mono, fontSize: 11, letterSpacing: 1.5, textAlign: 'center', marginBottom: 6 },
  tagline: { color: HUD.textDim, fontStyle: 'italic', textAlign: 'center', marginBottom: 8 },
  meta: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 12, textAlign: 'center', letterSpacing: 0.5 },
  rating: { color: HUD.cyan, fontFamily: FONT.mono, textAlign: 'center', marginTop: 6 },
  ratingCount: { color: HUD.label, fontFamily: FONT.mono, fontSize: 11 },
  genres: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 14 },
  genre: {
    color: HUD.cyan, fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1.5,
    borderWidth: 1, borderColor: tint(0.3), paddingHorizontal: 8, paddingVertical: 4,
  },
  overview: { color: HUD.text, fontFamily: FONT.mono, fontSize: 14, lineHeight: 21, marginTop: 16 },
  facts: { marginTop: 16, borderTopWidth: 1, borderColor: HUD.line },
  fact: {
    flexDirection: 'row', justifyContent: 'space-between', gap: 16,
    paddingVertical: 8, borderBottomWidth: 1, borderColor: HUD.line,
  },
  label: { color: HUD.label, fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1.5, paddingTop: 2 },
  value: { color: HUD.text, fontFamily: FONT.mono, fontSize: 13, flexShrink: 1, textAlign: 'right' },
  heading: { color: HUD.label, fontFamily: FONT.mono, fontSize: 11, letterSpacing: 2, marginTop: 20, marginBottom: 10 },
  cast: { gap: 10 },
  person: { width: 78 },
  photo: { width: 78, height: 104, borderWidth: 1, borderColor: HUD.line, backgroundColor: HUD.bg },
  initials: { justifyContent: 'center', alignItems: 'center' },
  initialsText: { color: HUD.label, fontFamily: FONT.mono, letterSpacing: 1 },
  personName: { color: HUD.text, fontFamily: FONT.mono, fontSize: 11, marginTop: 5 },
  character: { color: HUD.label, fontFamily: FONT.mono, fontSize: 10, marginTop: 2 },
  seasons: { borderWidth: 1, borderColor: HUD.line },
  season: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderColor: HUD.line,
  },
  seasonName: { color: HUD.text, fontFamily: FONT.mono, fontSize: 13 },
  seasonInfo: { color: HUD.label, fontFamily: FONT.mono, fontSize: 12 },
}));
