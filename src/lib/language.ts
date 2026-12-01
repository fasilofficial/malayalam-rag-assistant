export type DetectedLanguage = "Malayalam" | "English" | "Manglish";
export type ResponseLanguagePreference = "Auto" | "Malayalam" | "English";

const MALAYALAM_CHAR_REGEX = /[\u0D00-\u0D7F]/;

const MANGLISH_MARKERS = [
  "engane",
  "enthanu",
  "enthaanu",
  "entha",
  "enthokke",
  "enthina",
  "ethra",
  "evide",
  "eppol",
  "aarokke",
  "aarkku",
  "aarkkanu",
  "kittum",
  "labhikkum",
  "venam",
  "vendath",
  "cheyyam",
  "cheyyunnath",
  "cheyyendath",
  "apekshikkam",
  "apekshikkan",
  "nalkam",
  "nalkendath",
  "parayamo",
  "vishadeekarikkaamo",
  "vishadeekarikkamo",
  "eluppathil",
  "rekha",
  "rekhakal",
  "sevanam",
  "paddhathi",
  "padhathi",
  "puthiya",
  "thiruthal",
  "varumanam",
  "jananam",
  "cardinu",
  "certificatenu",
  "aanu",
  "alla",
  "illa",
  "undu",
  "undo",
  "mathi",
  "koodi",
  "pakshe",
  "pinne",
  "athu",
  "ithu",
  "ningal",
  "njan",
  "enikku",
];

export function detectLanguage(text: string): DetectedLanguage {
  if (!text || !text.trim()) return "English";

  if (MALAYALAM_CHAR_REGEX.test(text)) {
    return "Malayalam";
  }

  const lower = text.toLowerCase();
  const words = lower.split(/[^a-z0-9]+/).filter(Boolean);

  let manglishHits = 0;
  for (const word of words) {
    if (MANGLISH_MARKERS.includes(word)) {
      manglishHits++;
    }
    // Common Manglish suffixes like -inu, -il, -aanu, -undu
    if (
      word.length > 4 &&
      (word.endsWith("aanu") ||
        word.endsWith("cheyyam") ||
        word.endsWith("kkam") ||
        word.endsWith("unnu"))
    ) {
      manglishHits++;
    }
  }

  if (manglishHits >= 1) {
    return "Manglish";
  }

  return "English";
}

export function resolveResponseLanguage(
  detected: DetectedLanguage,
  preference: ResponseLanguagePreference = "Auto"
): "Malayalam" | "English" {
  if (preference === "Malayalam") return "Malayalam";
  if (preference === "English") return "English";

  // Auto mode: Malayalam -> Malayalam, Manglish -> Malayalam (default per spec), English -> English
  if (detected === "Malayalam" || detected === "Manglish") {
    return "Malayalam";
  }
  return "English";
}
