//! Audio language of multi-language HLS masters.
//!
//! Some sources (Moviez/uqload) serve one master per title with an audio
//! rendition per language, and mark whichever comes first as DEFAULT, often
//! English even for a French request. Players and TVs follow that flag, so the
//! relay puts the requested language first and alone as default. FFmpeg, which
//! would otherwise take the first (lowest) variant and every audio stream, gets
//! explicit inputs: the best variant and the labelled renditions.

/// "fr" (French dub) or "orig" (original audio: VO and VOSTFR), as sent by the
/// Desktop front end; anything else leaves the master untouched.
pub fn wanted(value: Option<&str>) -> Option<&'static str> {
    match value {
        Some("fr") => Some("fr"),
        Some("orig") => Some("orig"),
        _ => None,
    }
}

/// Reads `NAME="value"` or `NAME=value` from an HLS attribute list.
fn attribute<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let list = line.split_once(':')?.1;
    let mut rest = list;
    while !rest.is_empty() {
        let (key, after) = rest.split_once('=')?;
        let (value, next) = if let Some(quoted) = after.strip_prefix('"') {
            let end = quoted.find('"')?;
            (&quoted[..end], quoted[end + 1..].trim_start_matches(','))
        } else {
            match after.split_once(',') {
                Some((value, next)) => (value, next),
                None => (after, ""),
            }
        };
        if key.trim() == name {
            return Some(value);
        }
        rest = next;
    }
    None
}

/// Replaces (or appends) an unquoted enumerated attribute such as DEFAULT=YES.
fn set_flag(line: &str, name: &str, value: bool) -> String {
    let flag = format!("{name}={}", if value { "YES" } else { "NO" });
    for old in [format!("{name}=YES"), format!("{name}=NO")] {
        if let Some(index) = find_attribute(line, &old) {
            return format!("{}{}{}", &line[..index], flag, &line[index + old.len()..]);
        }
    }
    format!("{line},{flag}")
}

/// Position of `NAME=VALUE` as a whole attribute (not inside a quoted string
/// nor as the tail of another name).
fn find_attribute(line: &str, needle: &str) -> Option<usize> {
    let mut quoted = false;
    let bytes = line.as_bytes();
    for index in 0..line.len() {
        if bytes[index] == b'"' {
            quoted = !quoted;
        }
        if !quoted
            && (index == 0 || bytes[index - 1] == b',' || bytes[index - 1] == b':')
            && line[index..].starts_with(needle)
            && line[index + needle.len()..].chars().next().is_none_or(|c| c == ',')
        {
            return Some(index);
        }
    }
    None
}

fn is_audio(line: &str) -> bool {
    line.starts_with("#EXT-X-MEDIA:") && attribute(line, "TYPE") == Some("AUDIO")
}

/// Primary subtag, lowercase: "fr-FR" → "fr".
fn primary(language: &str) -> String {
    language.split(['-', '_']).next().unwrap_or("").to_ascii_lowercase()
}

fn matches(language: Option<&str>, wanted: &str) -> bool {
    let language = language.map(primary).unwrap_or_default();
    match wanted {
        "fr" => language == "fr" || language == "fra" || language == "fre",
        // Original audio: the first rendition that is not a French dub.
        _ => !language.is_empty() && !matches!(language.as_str(), "fr" | "fra" | "fre"),
    }
}

/// Puts the wanted language first in each audio group and makes it the only
/// default. A master without a matching rendition is returned unchanged.
pub fn prefer_audio(text: &str, wanted: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let mut groups: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        if is_audio(line) {
            let group = attribute(line, "GROUP-ID").unwrap_or("").to_string();
            match groups.iter_mut().find(|(name, _)| *name == group) {
                Some((_, members)) => members.push(index),
                None => groups.push((group, vec![index])),
            }
        }
    }
    let mut output: Vec<String> = lines.iter().map(|line| line.to_string()).collect();
    for (_, members) in groups {
        let Some(chosen) = members
            .iter()
            .position(|&index| matches(attribute(lines[index], "LANGUAGE"), wanted))
        else {
            continue;
        };
        let mut order = members.clone();
        let first = order.remove(chosen);
        order.insert(0, first);
        for (slot, source) in members.iter().zip(order.iter()) {
            let line = lines[*source];
            let selected = *source == first;
            let line = set_flag(line, "DEFAULT", selected);
            output[*slot] = if selected { set_flag(&line, "AUTOSELECT", true) } else { line };
        }
    }
    output.join("\n") + if text.ends_with('\n') { "\n" } else { "" }
}

#[derive(Debug, PartialEq)]
pub struct AudioInput {
    pub uri: String,
    /// ISO 639-2 code for the container, when the playlist names a language.
    pub language: Option<String>,
    pub name: Option<String>,
}

#[derive(Debug, PartialEq)]
pub struct MediaPlan {
    pub video: String,
    /// Empty when the variant carries its own audio.
    pub audio: Vec<AudioInput>,
}

/// The highest-bandwidth variant and, if it uses separate audio renditions,
/// those renditions in playlist order (wanted language first after
/// `prefer_audio`). None for a media playlist or a master FFmpeg can read as is.
pub fn plan(text: &str) -> Option<MediaPlan> {
    let lines: Vec<&str> = text.lines().map(str::trim).collect();
    let mut best: Option<(u64, String, Option<String>)> = None;
    for (index, line) in lines.iter().enumerate() {
        if !line.starts_with("#EXT-X-STREAM-INF:") {
            continue;
        }
        let Some(uri) = lines[index + 1..].iter().find(|next| !next.is_empty() && !next.starts_with('#')) else {
            continue;
        };
        let bandwidth = attribute(line, "BANDWIDTH").and_then(|value| value.parse().ok()).unwrap_or(0);
        if best.as_ref().is_none_or(|(current, ..)| bandwidth > *current) {
            best = Some((bandwidth, uri.to_string(), attribute(line, "AUDIO").map(String::from)));
        }
    }
    let (_, video, group) = best?;
    let renditions: Vec<&&str> = lines
        .iter()
        .filter(|line| is_audio(line) && group.as_deref().is_some_and(|group| attribute(line, "GROUP-ID") == Some(group)))
        .collect();
    // A rendition without URI lives in the variant itself: keep its audio.
    let audio = if renditions.is_empty() || renditions.iter().any(|line| attribute(line, "URI").is_none()) {
        Vec::new()
    } else {
        renditions
            .iter()
            .map(|line| AudioInput {
                uri: attribute(line, "URI").unwrap().to_string(),
                language: attribute(line, "LANGUAGE").and_then(iso639_2),
                name: attribute(line, "NAME").map(String::from),
            })
            .collect()
    };
    Some(MediaPlan { video, audio })
}

/// MP4 and MPEG-TS store three-letter ISO 639-2 codes; HLS uses BCP 47 tags.
pub fn iso639_2(language: &str) -> Option<String> {
    let code = primary(language);
    let mapped = match code.as_str() {
        "fr" => "fra",
        "en" => "eng",
        "es" => "spa",
        "de" => "deu",
        "it" => "ita",
        "pt" => "por",
        "ja" => "jpn",
        "ko" => "kor",
        "zh" => "zho",
        "ar" => "ara",
        "ru" => "rus",
        "nl" => "nld",
        "hi" => "hin",
        "tr" => "tur",
        "pl" => "pol",
        _ if code.len() == 3 && code.chars().all(|c| c.is_ascii_lowercase()) => code.as_str(),
        _ => return None,
    };
    Some(mapped.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Shape of a Moviez/uqload master (Harry Potter: English listed first and default).
    const MASTER: &str = "#EXTM3U\n\n\
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"audio0\",NAME=\"English\",LANGUAGE=\"en\",AUTOSELECT=YES,DEFAULT=YES,CHANNELS=\"1\",URI=\"en/index-a1.m3u8\"\n\
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"audio0\",NAME=\"Français\",LANGUAGE=\"fr\",AUTOSELECT=NO,DEFAULT=NO,CHANNELS=\"1\",URI=\"fr/index-a2.m3u8\"\n\n\
#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=555370,RESOLUTION=640x360,CODECS=\"avc1.64001e,mp4a.40.2\",AUDIO=\"audio0\"\n\
l/index-v1-a2.m3u8\n\
#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=4045178,RESOLUTION=1920x1080,CODECS=\"avc1.640028,mp4a.40.2\",AUDIO=\"audio0\"\n\
h/index-v1-a2.m3u8\n\
#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=1552538,RESOLUTION=1280x720,CODECS=\"avc1.64001f,mp4a.40.2\",AUDIO=\"audio0\"\n\
n/index-v1-a1.m3u8\n";

    fn audio_lines(text: &str) -> Vec<String> {
        text.lines().filter(|line| is_audio(line)).map(String::from).collect()
    }

    #[test]
    fn french_request_puts_french_first_and_alone_as_default() {
        let rewritten = prefer_audio(MASTER, "fr");
        let audio = audio_lines(&rewritten);
        assert!(audio[0].contains("LANGUAGE=\"fr\""));
        assert!(audio[0].contains("DEFAULT=YES") && audio[0].contains("AUTOSELECT=YES"));
        assert!(audio[1].contains("LANGUAGE=\"en\"") && audio[1].contains("DEFAULT=NO"));
        // Variants, URIs and line count are untouched.
        assert_eq!(rewritten.lines().count(), MASTER.lines().count());
        assert!(rewritten.contains("h/index-v1-a2.m3u8"));
        assert!(rewritten.ends_with('\n'));
    }

    #[test]
    fn original_audio_request_picks_the_first_non_french_rendition() {
        let french_first = prefer_audio(MASTER, "fr");
        let audio = audio_lines(&prefer_audio(&french_first, "orig"));
        assert!(audio[0].contains("LANGUAGE=\"en\"") && audio[0].contains("DEFAULT=YES"));
        assert!(audio[1].contains("LANGUAGE=\"fr\"") && audio[1].contains("DEFAULT=NO"));
    }

    #[test]
    fn master_without_the_wanted_language_or_audio_group_is_unchanged() {
        let english_only = MASTER.replace("LANGUAGE=\"fr\"", "LANGUAGE=\"de\"");
        assert_eq!(prefer_audio(&english_only, "fr"), english_only);
        let single = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8\n";
        assert_eq!(prefer_audio(single, "fr"), single);
        assert_eq!(prefer_audio("#EXTM3U\n#EXTINF:4,\na.ts\n", "orig"), "#EXTM3U\n#EXTINF:4,\na.ts\n");
    }

    #[test]
    fn flags_are_matched_as_whole_attributes() {
        let line = "#EXT-X-MEDIA:TYPE=AUDIO,NAME=\"DEFAULT=YES\",LANGUAGE=\"fr\",DEFAULT=NO,GROUP-ID=\"a\",URI=\"x\"";
        let rewritten = set_flag(line, "DEFAULT", true);
        assert!(rewritten.contains("NAME=\"DEFAULT=YES\""));
        assert!(rewritten.contains(",DEFAULT=YES,GROUP-ID"));
        assert_eq!(set_flag("#EXT-X-MEDIA:TYPE=AUDIO", "DEFAULT", false), "#EXT-X-MEDIA:TYPE=AUDIO,DEFAULT=NO");
    }

    #[test]
    fn plan_takes_the_best_variant_and_labelled_renditions_in_order() {
        let plan = plan(&prefer_audio(MASTER, "fr")).unwrap();
        assert_eq!(plan.video, "h/index-v1-a2.m3u8");
        assert_eq!(
            plan.audio,
            vec![
                AudioInput { uri: "fr/index-a2.m3u8".into(), language: Some("fra".into()), name: Some("Français".into()) },
                AudioInput { uri: "en/index-a1.m3u8".into(), language: Some("eng".into()), name: Some("English".into()) },
            ]
        );
    }

    #[test]
    fn plan_keeps_muxed_audio_and_ignores_media_playlists() {
        let muxed = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900\nhigh.m3u8\n";
        assert_eq!(plan(muxed), Some(MediaPlan { video: "high.m3u8".into(), audio: vec![] }));
        let inline = MASTER.replace(",URI=\"fr/index-a2.m3u8\"", "");
        assert_eq!(plan(&inline).unwrap().audio, vec![]);
        assert_eq!(plan("#EXTM3U\n#EXTINF:4,\na.ts\n"), None);
    }

    #[test]
    fn languages_become_iso_639_2_codes() {
        assert_eq!(iso639_2("fr").as_deref(), Some("fra"));
        assert_eq!(iso639_2("en-US").as_deref(), Some("eng"));
        assert_eq!(iso639_2("jpn").as_deref(), Some("jpn"));
        assert_eq!(iso639_2("x"), None);
        assert_eq!(wanted(Some("fr")), Some("fr"));
        assert_eq!(wanted(Some("VF")), None);
    }
}
