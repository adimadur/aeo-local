// Maps the country names exposed in the onboarding dropdown
// (app/onboarding/client.tsx) to ISO-3166-1 alpha-2 codes, which is the format
// OpenAI Responses, Perplexity Sonar, and Anthropic web_search all expect for
// `user_location.country`.
//
// "Global" and unknown names return null — callers should omit user_location
// entirely in that case rather than guessing US.

const NAME_TO_ALPHA2: Record<string, string> = {
  "united states": "US",
  "usa": "US",
  "us": "US",
  "united kingdom": "GB",
  "uk": "GB",
  "great britain": "GB",
  "india": "IN",
  "canada": "CA",
  "australia": "AU",
  "germany": "DE",
  "france": "FR",
  "japan": "JP",
  "brazil": "BR",
  "mexico": "MX",
  "netherlands": "NL",
  "italy": "IT",
  "spain": "ES",
  "singapore": "SG",
  "uae": "AE",
  "united arab emirates": "AE",
  "south korea": "KR",
  "korea": "KR",
  "indonesia": "ID",
  "thailand": "TH",
  "philippines": "PH",
};

export function toAlpha2(country: string | null | undefined): string | null {
  if (!country) return null;
  const key = country.trim().toLowerCase();
  if (!key || key === "global") return null;
  return NAME_TO_ALPHA2[key] ?? null;
}
