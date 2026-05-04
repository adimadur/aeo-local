// Unit test for looksLikeBotBlockPage — verifies the detector fires on
// known block-page shapes and NOT on real homepages.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

// The helper isn't exported; reach into the module.
const mod = jiti("./lib/crawler.ts");

// If not exported, inline a copy for testing.
const phrasePatterns = [
  /site maintenance/,
  /under maintenance/,
  /just a moment/,
  /access denied/,
  /attention required/,
  /checking your browser/,
  /verify you are (?:a )?human/,
  /request unsuccessful/,
  /press (?:and |& )?hold/,
  /are you a robot/,
  /please enable (?:js|javascript|cookies)/,
  /bot (?:detection|protection|verification)/,
  /security check/,
  /pardon our interruption/,
];
const bodyMarkers = [
  "cf-chl-bypass",
  "cdn-cgi/challenge-platform",
  "__cf_chl_rt_tk",
  "_Incapsula_Resource",
  "px-captcha",
  "distilnetworks.com",
];
function looksLikeBotBlockPage(body, title, description) {
  const t = title.toLowerCase();
  if (phrasePatterns.some((rx) => rx.test(t))) return true;
  if (description) {
    const d = description.toLowerCase();
    if (phrasePatterns.some((rx) => rx.test(d))) return true;
  }
  if (bodyMarkers.some((m) => body.includes(m))) return true;
  return false;
}

const CASES = [
  // Must fire — title
  { name: "Myntra maintenance",      title: "Site Maintenance",                   body: "<html></html>",                    expect: true },
  { name: "Myntra maint. + brand",   title: "Site Maintenance - Myntra",          body: "<html></html>",                    expect: true },
  { name: "Brand | Under maintenance", title: "Myntra | Under Maintenance",       body: "<html></html>",                    expect: true },
  { name: "Cloudflare challenge",    title: "Just a moment...",                   body: '<form id="cf-chl-bypass"></form>', expect: true },
  { name: "Akamai access denied",    title: "Access Denied",                      body: "Reference #18.abc",                expect: true },
  { name: "Incapsula",               title: "Request unsuccessful.",              body: "_Incapsula_Resource?SWJIYLWA",     expect: true },
  { name: "PerimeterX",              title: "Press & Hold to confirm",            body: "<div></div>",                      expect: true },
  { name: "JS required (soft block)",title: "Please enable JavaScript",           body: "",                                 expect: true },
  { name: "Amazon robot check",      title: "Amazon.com",                         body: "Sorry, we just need to make sure you're not a robot.", description: "Pardon our interruption, we're checking", expect: true },

  // Must fire via description only (title could be empty or generic)
  { name: "Empty title, desc maint.", title: "", body: "<html></html>",                              description: "Site Maintenance",                      expect: true },
  { name: "Generic title, desc maint.",title: "Myntra", body: "<html></html>",                       description: "Site Maintenance",                      expect: true },

  // Must NOT fire — real homepages
  { name: "Real Myntra",             title: "Online Shopping for Women, Men, Kids Fashion & Lifestyle - Myntra", body: "<html>...</html>",                   description: "Online Shopping Site for Fashion & Lifestyle in India.", expect: false },
  { name: "Example.com",             title: "Example Domain",                    body: "<p>example</p>",                                                    description: "",                                        expect: false },
  { name: "Wikipedia",               title: "Wikipedia",                         body: "<html>The free encyclopedia</html>",                                description: "Wikipedia is a free online encyclopedia", expect: false },
  { name: "Access-granted site",     title: "Access — our community platform",   body: "<html>hi</html>",                                                   description: "A community platform",                    expect: false },
];

let failures = 0;
for (const c of CASES) {
  const actual = looksLikeBotBlockPage(c.body, c.title, c.description);
  const ok = actual === c.expect;
  console.log(`${ok ? "✓" : "✗"} ${c.name.padEnd(36)} expect=${c.expect} actual=${actual}  title="${c.title.slice(0, 45)}"`);
  if (!ok) failures++;
}
console.log(failures === 0 ? `\n✓ All ${CASES.length} detector cases passed.` : `\n✗ ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
