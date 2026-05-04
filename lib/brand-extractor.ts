// ═══════════════════════════════════════════════════════════════════════════
// BRAND EXTRACTOR
// ═══════════════════════════════════════════════════════════════════════════
//
// Resolve the canonical brand name (and optional product/sub-brand name)
// from a homepage's collected signals. Handles the common failure modes:
//
//   • Subdomain'd login apps  — kite.zerodha.com → "Zerodha" (+ product "Kite")
//   • Title with trailing tagline — "Login to Kite by Zerodha - Fast trading…"
//   • Promo / hero homepage titles — "Free shipping on $50+ | Allbirds"
//   • Auth/cart/error page titles  — "Sign in - Stripe"
//   • PWAs without og:site_name    — manifest.json short_name fallback
//
// Algorithm:
//   1. Use Public Suffix List (tldts) to extract registrable domain (eTLD+1)
//      and subdomain. The registrable label, titlecased, is the floor for
//      brand-name fallback.
//   2. Score every candidate string from every signal source. Higher score
//      = more confident. Validation filters out garbage (sentences, stop-
//      words, junk lengths).
//   3. Pick highest-scoring candidate; tie-break by source priority.
//   4. If the URL is on a generic subdomain (login., app., dashboard.…),
//      the caller should also pass `apexSignals` from the parent domain;
//      we prefer apex signals when both have valid candidates, and emit
//      the subdomain label as a product/sub-brand alias.
//
// All public functions are pure — no I/O. The fetch + manifest discovery
// lives in crawler.ts.
// ═══════════════════════════════════════════════════════════════════════════

import { parse as parseDomain } from "tldts";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface BrandSignals {
  hostname: string;                  // e.g. "kite.zerodha.com"
  title: string;                     // <title>
  ogTitle: string;                   // <meta property="og:title">
  ogSiteName: string;                // <meta property="og:site_name">
  applicationName: string;           // <meta name="application-name">
  twitterSite: string;               // <meta name="twitter:site"> ("@handle")
  manifestName: string;              // manifest.json `name`
  manifestShortName: string;         // manifest.json `short_name`
  jsonLdOrgName: string;             // Organization.name
  jsonLdWebSiteName: string;         // WebSite.name
  jsonLdAliases: string[];           // alternateName(s)
  jsonLdSameAs: string[];            // social URLs
}

export interface RegistrableInfo {
  hostname: string;
  registrable: string;     // "zerodha.com"
  domainLabel: string;     // "zerodha"
  publicSuffix: string;    // "com"
  subdomain: string;       // "kite" (or "" when none)
  isIp: boolean;
}

export interface BrandCandidate {
  source: string;          // e.g. "jsonLdOrgName", "title:cleaned"
  value: string;
  score: number;
}

export interface ResolvedBrand {
  brandName: string;                 // canonical brand
  productName?: string;              // sub-brand / product, if detected
  aliases: string[];                 // alternate names
  source: string;                    // which signal won
  candidates: BrandCandidate[];      // ranked list (debug + LLM input)
}

// ─── Constants ─────────────────────────────────────────────────────────────

// Subdomains that aren't a product/sub-brand — when we see one, we want to
// "promote" extraction up to the registrable domain.
const GENERIC_SUBDOMAINS = new Set([
  "www", "app", "apps", "my", "store", "shop", "blog", "help", "docs", "api",
  "admin", "dashboard", "login", "signin", "signup", "register", "auth", "sso",
  "account", "accounts", "secure", "portal", "m", "mobile", "static", "cdn",
  "assets", "media", "img", "images", "careers", "jobs", "support", "status",
  "mail", "webmail", "wiki", "forum", "community", "developer", "developers",
  "console",
]);

// Tokens that should never end up as a brand name on their own.
const TITLE_STOPWORDS = new Set([
  "home", "homepage", "welcome", "untitled", "index", "default", "page",
  "loading", "redirecting", "official", "official site", "official website",
  "official store", "the official site", "the official website",
]);

// Verb prefixes that mark a sentence ("Buy …", "Shop …", "Discover …").
const VERB_PREFIXES = new Set([
  "buy", "shop", "get", "find", "discover", "explore", "learn", "see",
  "browse", "compare", "save", "join", "try", "create", "build", "make",
  "watch", "read", "experience", "meet", "introducing",
]);

// Tokens that mark a legal-entity suffix on a registered company name.
// "Reliance Jio Infocomm Limited" is the legal name; consumer brand is
// "Jio". When we see one of these in a JSON-LD Organization name, we
// also emit a "cleaned" candidate that strips them off and scores higher.
const LEGAL_SUFFIX_TOKENS = new Set([
  "limited", "ltd", "ltd.", "inc", "inc.", "corp", "corp.", "corporation",
  "company", "co", "co.", "llc", "lp", "llp", "plc", "gmbh", "ag", "sa",
  "s.a.", "ab", "oy", "nv", "bv", "spa", "srl", "kg", "kgaa", "pvt",
  "pte", "private", "holdings", "group", "international", "intl", "intl.",
  "n.a.", "na",
]);

// Common acronym brands that should always render uppercase. Falls back
// to the heuristic "≤4 chars + matches registrable" rule below.
const FORCE_UPPERCASE_BRANDS = new Set([
  "bbc", "ibm", "hp", "bmw", "amd", "ge", "att", "kfc", "ups", "ups.com",
  "tcs", "hcl", "lg", "sap", "cnn", "espn", "hbo", "nfl", "nba", "fbi",
  "cia", "fda", "irs", "nasa", "nyse",
]);

// Auth/landing prefixes commonly stuck onto a clean brand name.
const LOGIN_PREFIX_RE =
  /^(?:login(?:\s+to)?|log\s*in(?:\s+to)?|sign\s*in(?:\s+to)?|signin(?:\s+to)?|sign\s*up(?:\s+for)?|signup(?:\s+for)?|register(?:\s+for)?|create\s+(?:a|your)?\s*account(?:\s+(?:on|at|with))?|welcome(?:\s+back)?(?:\s+to)?|account(?:\s+at)?)\s+/i;

// Trailing fluff tokens commonly tacked onto a brand in titles
// ("BBC Home", "Chase Online", "Acme Official Site"). When we see these,
// we emit a stripped sibling candidate at the same source-tier so the
// scorer can prefer the clean form.
const TRAILING_FLUFF_RE =
  /\s+(home|homepage|online|official(?:\s+(?:site|website|store))?|site|website|store|portal|hq|world|us|uk|india)\.?$/i;

// Title separator characters.
const TITLE_SEP_RE = /[|\-–—:·•»‹›]/;

// ─── Domain helpers ────────────────────────────────────────────────────────

/**
 * Public Suffix List–aware registrable-domain extraction. Critical for
 * sub-domain'd apps like kite.zerodha.com (registrable = zerodha.com,
 * not kite.zerodha) or co.uk sites (foo.co.uk → foo, not foo.co).
 */
export function getRegistrableInfo(input: string): RegistrableInfo {
  const hostname = (() => {
    try {
      return new URL(/^https?:\/\//.test(input) ? input : `https://${input}`)
        .hostname;
    } catch {
      return input;
    }
  })().toLowerCase();

  const parsed = parseDomain(hostname);
  const publicSuffix = parsed.publicSuffix ?? "";
  const registrable = parsed.domain ?? hostname;
  const domainLabel =
    parsed.domainWithoutSuffix ?? registrable.replace(/\.[^.]+$/, "");
  const subdomain = parsed.subdomain ?? "";
  return {
    hostname,
    registrable,
    domainLabel,
    publicSuffix,
    subdomain,
    isIp: !!parsed.isIp,
  };
}

/**
 * True when a subdomain is a generic infra/auth label and the caller should
 * "promote" — i.e. fetch the apex domain and use its signals as the primary
 * brand source. The subdomain becomes the product/sub-brand alias.
 *
 * For multi-label subdomains ("us.checkout.example.com"), we look at the
 * outermost label only — that's the one most likely to be a product name.
 */
export function shouldPromoteToApex(subdomain: string): boolean {
  if (!subdomain) return false;
  const outer = subdomain.split(".")[0];
  // www is the apex by convention — don't double-fetch.
  if (outer === "www") return false;
  return GENERIC_SUBDOMAINS.has(outer);
}

/** Titlecase a single domain label: "zerodha" → "Zerodha". Known acronyms
 *  (BBC, IBM, BMW...) keep their uppercase form via the FORCE_UPPERCASE
 *  list. Generic short words ("help", "kite", "blog") are NOT uppercased
 *  — that's only correct for actual acronym brands. */
export function titlecase(s: string): string {
  if (!s) return "";
  const lower = s.toLowerCase();
  if (FORCE_UPPERCASE_BRANDS.has(lower)) return s.toUpperCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Try to recover the consumer brand from a legal entity name.
 *   "Reliance Jio Infocomm Limited" + label "jio" → "Jio"
 *   "JPMorgan Chase Bank, N.A."     + label "chase" → "Chase"
 * Returns null if no token matches the registrable label.
 */
export function cleanLegalEntity(
  raw: string,
  domainLabel: string,
): string | null {
  if (!raw || !domainLabel) return null;
  const tokens = raw
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  // 1. Exact-match the registrable label as a token.
  for (const t of tokens) {
    if (t.toLowerCase() === domainLabel.toLowerCase()) {
      return titlecase(t);
    }
  }
  // 2. Strip trailing legal-suffix tokens — recovers cases like
  //    "Acme Holdings Ltd" → "Acme".
  let trimmed = [...tokens];
  while (
    trimmed.length > 1 &&
    LEGAL_SUFFIX_TOKENS.has(trimmed[trimmed.length - 1].toLowerCase().replace(/[,.]+$/, ""))
  ) {
    trimmed.pop();
  }
  if (trimmed.length < tokens.length) return trimmed.join(" ").replace(/[,]+$/, "").trim();
  return null;
}

// ─── Title cleanup ─────────────────────────────────────────────────────────

/** Drop "Login to ", "Sign in to ", "Welcome to " etc. */
export function stripLoginPrefix(s: string): string {
  return s.replace(LOGIN_PREFIX_RE, "").trim();
}

/** Split a title on common delimiters; trim and drop empty segments. */
export function splitTitle(title: string): string[] {
  return title
    .split(TITLE_SEP_RE)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * "X by Y" → Y is the operating brand, X is the product. Returns null if
 * the pattern doesn't apply. Tolerant of trailing punctuation/words on Y.
 */
export function splitByPattern(
  s: string,
): { brand: string; product: string } | null {
  // Match "<product> by <brand>" where brand is 2-40 chars of letters/
  // digits/&'/space/hyphen — but stop at first comma, period+space, or
  // separator. Anchored at start; brand goes to end-of-segment.
  const m = s.match(
    /^(.+?)\s+by\s+([\p{L}][\p{L}\d&'’\s\-]{1,40}?)(?=$|[,.;:!?]|\s+[\-–—|·•])/iu,
  );
  if (!m) return null;
  const product = m[1].trim();
  const brand = m[2].trim().replace(/[.,;:!?]+$/, "");
  if (brand.length < 2) return null;
  return { brand, product };
}

// ─── Validation ────────────────────────────────────────────────────────────

/**
 * Loose "looks like a brand name" check. Used to reject obvious junk
 * (sentences, stopwords, weird punctuation) before scoring.
 */
export function looksLikeBrand(value: string): boolean {
  if (!value) return false;
  const s = value.trim();
  if (s.length < 2 || s.length > 60) return false;

  // Reject HTML entities decoded to whitespace (Zerodha's <meta name=
  // "application-name" content="&nbsp;"/> case).
  if (!/\S/.test(s.replace(/[ ​﻿]/g, ""))) return false;
  if (TITLE_STOPWORDS.has(s.toLowerCase())) return false;

  // Reject sentences (≥6 tokens) and verb-led action copy.
  const tokens = s.split(/\s+/);
  if (tokens.length >= 6) return false;
  if (tokens[0] && VERB_PREFIXES.has(tokens[0].toLowerCase())) return false;

  // Reject anything ending in sentence-final punctuation (with text after
  // — "Hiut Denim Co." trailing period is OK, "Hello. World" isn't).
  if (/[.!?]\s+\S/.test(s)) return false;
  if (/[!?]$/.test(s)) return false;

  // Reject URL-like / path-like strings.
  if (/[\/\\?=]/.test(s)) return false;

  // Reject when more than one comma — typical of taglines.
  if ((s.match(/,/g) ?? []).length > 1) return false;

  return true;
}

// ─── Title → brand candidate ───────────────────────────────────────────────

/**
 * Pull brand candidates out of a title. Returns multiple candidates with
 * varying confidence so the scorer can pick the best one.
 *
 * Pipeline:
 *   1. Strip login/welcome prefix.
 *   2. Split on delimiters.
 *   3. For each segment, run through "X by Y" extraction.
 *   4. Emit each cleaned segment + extracted operator.
 */
export function titleCandidates(
  rawTitle: string,
  registrable: string,
): Array<{ value: string; subSource: string }> {
  if (!rawTitle) return [];
  const out: Array<{ value: string; subSource: string }> = [];

  const stripped = stripLoginPrefix(rawTitle);
  const segments = splitTitle(stripped);
  if (segments.length === 0) segments.push(stripped);

  for (const seg of segments) {
    if (!seg) continue;
    // "X by Y" split first — if it matches, Y wins regardless of length.
    const split = splitByPattern(seg);
    if (split) {
      out.push({ value: split.brand, subSource: "byPattern" });
      out.push({ value: split.product, subSource: "byPattern.product" });
    }
    // Also keep the segment itself as a candidate (after login-strip).
    const cleaned = stripLoginPrefix(seg).replace(/[.,;:!?]+$/, "").trim();
    if (cleaned) {
      out.push({ value: cleaned, subSource: "segment" });
      // Strip trailing fluff ("BBC Home" → "BBC", "Chase Online" → "Chase").
      const defluffed = cleaned.replace(TRAILING_FLUFF_RE, "").trim();
      if (defluffed && defluffed !== cleaned) {
        out.push({ value: defluffed, subSource: "segment" });
      }
    }
  }

  // Dedupe by lowercase value, preserve order.
  const seen = new Set<string>();
  const unique: typeof out = [];
  for (const c of out) {
    const key = c.value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }
  // Keep candidates that pass validation OR exact-match the registrable
  // (validation can be over-strict for short matched-host segments).
  return unique.filter(
    (c) =>
      looksLikeBrand(c.value) ||
      c.value.toLowerCase().replace(/[\s.]/g, "") === registrable,
  );
}

// ─── Scoring ───────────────────────────────────────────────────────────────

// Source priority — higher = more trustworthy when comparable scores tie.
const SOURCE_BASE_SCORE: Record<string, number> = {
  "jsonLdOrgName.cleaned": 105,    // beats raw legal name when available
  jsonLdOrgName: 100,
  jsonLdWebSiteName: 90,
  ogSiteName: 85,
  manifestShortName: 80,
  manifestName: 75,
  applicationName: 70,
  "title:byPattern": 65,
  "title:segment": 50,
  "ogTitle:byPattern": 55,
  "ogTitle:segment": 45,
  "ogTitle:byPattern.product": 30,
  twitterSite: 40,
  "title:byPattern.product": 35,    // intentionally low — products are aliases
  registrableFallback: 20,
};

interface ScoredCandidate extends BrandCandidate {
  passesValidation: boolean;
}

function scoreCandidate(
  source: string,
  value: string,
  registrable: string,
  domainLabel: string,
): ScoredCandidate {
  // Apex sources score the same as their non-apex counterparts plus a
  // small priority bump — apex is more authoritative than a subdomain
  // login/help page, but we still want apex jsonLdOrg to outrank a
  // subdomain title segment.
  const isApex = source.startsWith("apex:");
  const baseKey = isApex ? source.slice("apex:".length) : source;
  const base = (SOURCE_BASE_SCORE[baseKey] ?? 0) + (isApex ? 5 : 0);
  const passesValidation = looksLikeBrand(value);

  let bonus = 0;
  const lowered = value.toLowerCase();
  const norm = lowered.replace(/[\s.]/g, "");

  // Penalize "<label>.<publicSuffix>" style values (Chase.com, Amazon.com,
  // X.org). These are technically valid but the bare label is cleaner and
  // we always have it available via registrableFallback.
  if (
    /^[a-z0-9-]+\.[a-z.]{2,8}$/.test(lowered) &&
    lowered.startsWith(`${domainLabel}.`)
  ) {
    bonus -= 25;
  }

  // Strong bonus when the candidate matches the registrable label (eTLD+1).
  if (norm === domainLabel) bonus += 30;
  else if (norm.includes(domainLabel) && domainLabel.length >= 4) bonus += 10;
  else if (
    domainLabel.length >= 4 &&
    norm.length >= 4 &&
    domainLabel.includes(norm)
  )
    bonus += 8;

  // Mild bonus for short brand-shaped strings (1–2 tokens).
  const tokens = value.trim().split(/\s+/);
  if (tokens.length === 1 && value.length >= 2 && value.length <= 25)
    bonus += 5;
  else if (tokens.length === 2) bonus += 2;

  // Penalty when validation fails — but keep in candidate list for debugging.
  const score = passesValidation ? base + bonus : Math.min(base, 25) + bonus;

  return { source, value, score, passesValidation };
  void registrable; // reserved for future use
}

// ─── Main resolver ─────────────────────────────────────────────────────────

/**
 * Resolve the canonical brand from collected signals.
 *
 * `apexSignals`, when provided, comes from a separate fetch of the
 * registrable apex (e.g. https://zerodha.com when input was
 * https://kite.zerodha.com). When apex signals yield a confident brand,
 * they win over subdomain signals; the subdomain label becomes the
 * `productName` and an alias.
 */
export function resolveBrand(
  signals: BrandSignals,
  apexSignals?: BrandSignals,
): ResolvedBrand {
  const info = getRegistrableInfo(signals.hostname);
  const candidates: ScoredCandidate[] = [];

  // Helper to emit candidates from a signal bag.
  const collect = (s: BrandSignals, sourcePrefix = "") => {
    const sp = (k: string) => (sourcePrefix ? `${sourcePrefix}:${k}` : k);

    if (s.jsonLdOrgName) {
      candidates.push(
        scoreCandidate(sp("jsonLdOrgName"), s.jsonLdOrgName, info.registrable, info.domainLabel),
      );
      // Emit a sibling "cleaned" candidate when the legal entity name
      // contains the registrable label or has a strippable legal suffix.
      const cleaned = cleanLegalEntity(s.jsonLdOrgName, info.domainLabel);
      if (cleaned && cleaned.toLowerCase() !== s.jsonLdOrgName.toLowerCase()) {
        candidates.push(
          scoreCandidate(sp("jsonLdOrgName.cleaned"), cleaned, info.registrable, info.domainLabel),
        );
      }
    }
    if (s.jsonLdWebSiteName)
      candidates.push(
        scoreCandidate(sp("jsonLdWebSiteName"), s.jsonLdWebSiteName, info.registrable, info.domainLabel),
      );
    if (s.ogSiteName)
      candidates.push(
        scoreCandidate(sp("ogSiteName"), s.ogSiteName, info.registrable, info.domainLabel),
      );
    if (s.manifestShortName)
      candidates.push(
        scoreCandidate(sp("manifestShortName"), s.manifestShortName, info.registrable, info.domainLabel),
      );
    if (s.manifestName)
      candidates.push(
        scoreCandidate(sp("manifestName"), s.manifestName, info.registrable, info.domainLabel),
      );
    if (s.applicationName)
      candidates.push(
        scoreCandidate(sp("applicationName"), s.applicationName, info.registrable, info.domainLabel),
      );
    for (const c of titleCandidates(s.title, info.domainLabel)) {
      candidates.push(
        scoreCandidate(
          sp(`title:${c.subSource}`),
          c.value,
          info.registrable,
          info.domainLabel,
        ),
      );
    }
    if (s.ogTitle && s.ogTitle !== s.title) {
      for (const c of titleCandidates(s.ogTitle, info.domainLabel)) {
        candidates.push(
          scoreCandidate(
            sp(`ogTitle:${c.subSource}`),
            c.value,
            info.registrable,
            info.domainLabel,
          ),
        );
      }
    }
    if (s.twitterSite) {
      const handle = s.twitterSite.replace(/^@/, "").trim();
      if (handle && /^[a-z0-9_]{2,30}$/i.test(handle)) {
        candidates.push(
          scoreCandidate(sp("twitterSite"), titlecase(handle), info.registrable, info.domainLabel),
        );
      }
    }
  };

  if (apexSignals) collect(apexSignals, "apex");
  collect(signals);

  // Always include the registrable label as a guaranteed floor.
  candidates.push(
    scoreCandidate(
      "registrableFallback",
      titlecase(info.domainLabel),
      info.registrable,
      info.domainLabel,
    ),
  );

  // Sort: passing validation first, then by score desc.
  candidates.sort((a, b) => {
    if (a.passesValidation !== b.passesValidation)
      return a.passesValidation ? -1 : 1;
    return b.score - a.score;
  });

  const winner = candidates[0];
  let brandName = winner.value;
  const winnerSource = winner.source;

  // Aliases — pull from JSON-LD alternateName, sameAs handles, and the
  // "X by Y" product extraction. Caller may add more later.
  const aliasSet = new Set<string>();
  for (const a of signals.jsonLdAliases) if (a) aliasSet.add(a.trim());
  if (apexSignals) {
    for (const a of apexSignals.jsonLdAliases) if (a) aliasSet.add(a.trim());
  }

  // Product / sub-brand detection
  let productName: string | undefined;

  // 1. From "X by <brand>" patterns in the title — the X is the product.
  const fromTitle = titleCandidates(signals.title, info.domainLabel).find(
    (c) =>
      c.subSource === "byPattern.product" &&
      c.value.toLowerCase() !== brandName.toLowerCase(),
  );
  if (fromTitle) productName = fromTitle.value;

  // 2. From a non-generic subdomain — kite.zerodha.com → "Kite" if we
  //    promoted to apex (i.e. the brand came from apex signals).
  if (
    !productName &&
    info.subdomain &&
    shouldPromoteToApex(info.subdomain) === false &&
    apexSignals
  ) {
    productName = titlecase(info.subdomain.split(".")[0]);
  }
  if (
    !productName &&
    apexSignals &&
    info.subdomain &&
    info.subdomain !== "www"
  ) {
    // Even generic-looking subdomains can be products (Kite isn't generic
    // but our list might not catch every case — be permissive when we did
    // promote).
    productName = titlecase(info.subdomain.split(".")[0]);
  }

  if (productName && productName.toLowerCase() !== brandName.toLowerCase()) {
    aliasSet.add(productName);
    aliasSet.add(`${productName} by ${brandName}`);
    aliasSet.add(`${brandName} ${productName}`);
  }

  // Drop alias entries that equal the brand.
  aliasSet.delete(brandName);
  const aliases = [...aliasSet].filter(
    (a) => a.toLowerCase() !== brandName.toLowerCase(),
  );

  return {
    brandName,
    productName,
    aliases,
    source: winnerSource,
    candidates: candidates.map(({ source, value, score }) => ({
      source,
      value,
      score,
    })),
  };
}
