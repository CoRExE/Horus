import { STREAM_LANGUAGE_CHOICES, type PreferredStreamLanguage } from "@horus/core";
import { useLibrary } from "../store/library";

const DESCRIPTIONS: Record<PreferredStreamLanguage, string> = {
  VF: "Audio français",
  VOSTFR: "Audio original, sous-titres français",
  VO: "Audio original",
};

/** Settings card: version preselected when a title offers several. */
export function LanguageSettings() {
  const preferred = useLibrary((state) => state.preferredLanguage);
  const setPreferred = useLibrary((state) => state.setPreferredLanguage);

  return (
    <section className="settings-card language-settings">
      <h2>Langue préférée</h2>
      <p>
        Version cochée d’office dans la fiche d’un titre. Si elle manque, la plus proche est
        proposée ; vous pouvez toujours en choisir une autre.
      </p>
      <fieldset>
        <legend>Version</legend>
        {STREAM_LANGUAGE_CHOICES.map((language) => (
          <label key={language} className="language-choice">
            <input
              type="radio"
              name="preferred-language"
              value={language}
              checked={preferred === language}
              onChange={() => setPreferred(language)}
            />
            <strong>{language}</strong> <span>{DESCRIPTIONS[language]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}
