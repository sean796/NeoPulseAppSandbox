#!/usr/bin/env node
import { callNeoMcp, loadAllClients } from "./schema-audit/lib-env.mjs";

const shade = loadAllClients().find((c) => c.host === "intheshadeflorida.com");
const laura = loadAllClients().find((c) => c.host === "interiorsbylaura.com");

const shadeFaq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  metadata: { title: "FAQ", type: "template", isPrimary: false },
  mainEntity: [
    {
      "@type": "Question",
      name: "Which Hunter Douglas plantation shutters hold up best in Florida humidity: Palm Beach or NewStyle?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Hunter Douglas Palm Beach Polysatin shutters are UV- and moisture-resistant, making them ideal for humid South Florida bathrooms, kitchens, and coastal rooms, while NewStyle hybrid shutters combine hardwood aesthetics with durable engineered materials for living spaces.",
      },
    },
    {
      "@type": "Question",
      name: "How do Hunter Douglas PowerView motorized blinds work and can I control them from my phone?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "PowerView Automation lets you operate custom blinds and shades from the PowerView smartphone app, Pebble Remote, or voice assistants (Apple Home, Alexa, Google Home) with automated sunrise and sunset schedules.",
      },
    },
    {
      "@type": "Question",
      name: "Does In the Shade handle measuring, quoting, and installation without multiple vendors?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. In the Shade provides full-service in-home consultations, laser measuring, custom quotes, and certified Hunter Douglas installation across Stuart, Port St. Lucie, and the Treasure Coast.",
      },
    },
    {
      "@type": "Question",
      name: "Are Roman shades or cellular shades better for a Florida bedroom with afternoon sun?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Hunter Douglas Duette honeycomb cellular shades trap heat at the glass for superior afternoon sun insulation and blackout sleep comfort, while Vignette Roman shades add tailored fabric softness with optional room-darkening liners.",
      },
    },
    {
      "@type": "Question",
      name: "Why choose a local Hunter Douglas dealer over a big-box store in South Florida?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "As a local authorized Hunter Douglas dealer with showrooms in Stuart and Port St. Lucie, In the Shade provides exact custom sizing, certified installers, and direct manufacturer warranty service that big-box stores do not match.",
      },
    },
  ],
};

const lauraBiz = {
  "@context": "https://schema.org",
  "@type": "HomeGoodsStore",
  metadata: { title: "LocalBusiness", type: "template", isPrimary: true },
  name: "Interiors By Laura",
  url: "https://interiorsbylaura.com/",
  description:
    "Authorized Hunter Douglas Gallery Dealer and luxury interior design studio in Jupiter, Florida serving Palm Beach and Martin counties with custom window treatments, PowerView motorized shades, blind repair, drapery, rugs, and wallpaper.",
  address: { "@type": "PostalAddress", addressLocality: "Jupiter", addressRegion: "FL", addressCountry: "US" },
  areaServed: ["Jupiter, FL", "Palm Beach County, FL", "Martin County, FL"],
  sameAs: ["https://www.houzz.com/professionals/window-treatments/interiors-by-laura-pfvwus-pf~185193262"],
};

const sB64 = Buffer.from(JSON.stringify(shadeFaq)).toString("base64");
const lB64 = Buffer.from(JSON.stringify(lauraBiz)).toString("base64");

await callNeoMcp(shade, "neo-mcp/php", "run", {
  code: `$d=json_decode(base64_decode('${sB64}'),true); update_post_meta(51,'rank_math_schema_FAQPage',wp_slash($d)); if(class_exists('Neo_Pulse_Wp_Cache_Flush')){Neo_Pulse_Wp_Cache_Flush::purge_html_caches();} if(function_exists('wp_cache_flush')) wp_cache_flush(); echo 'shade_ok';`,
});
await callNeoMcp(laura, "neo-mcp/php", "run", {
  code: `$d=json_decode(base64_decode('${lB64}'),true); update_post_meta(51,'rank_math_schema_LocalBusiness',wp_slash($d)); if(class_exists('Neo_Pulse_Wp_Cache_Flush')){Neo_Pulse_Wp_Cache_Flush::purge_html_caches();} if(function_exists('wp_cache_flush')) wp_cache_flush(); echo 'laura_ok';`,
});

for (const [label, url, needle] of [
  ["In the Shade", "https://intheshadeflorida.com/", "Palm Beach Polysatin"],
  ["Interiors by Laura", "https://interiorsbylaura.com/", "pfvwus-pf~185193262"],
]) {
  const html = await (await fetch(url, { headers: { "User-Agent": "NeoPulse-Verify/1.0" } })).text();
  const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || "MISSING";
  const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "MISSING";
  console.log(JSON.stringify({ label, title, desc: desc.slice(0, 100), schemaVerifiedInLiveHtml: html.includes(needle) }));
}
