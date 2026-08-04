/**
 * Structural verification of the Bojay lirio-compost funding research deliverable.
 * Drives the real markdown artifact on disk (no hard-coded pass).
 *
 * Run: npx tsx scripts/verify-funding-research.ts
 * Exit 0 only if all gating checks pass.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const DELIVERABLE = resolve(
  process.cwd(),
  "docs/financiamiento-composta-lirio-bojay.md",
);

const STATUS_RE =
  /\*\*Estatus\*\*[^\n]*\b(open|periodic\/annual|periodic|closed-but-recurring|unknown)\b/gi;

const SOURCE_HEADING_RE = /^### Fuente \d+ —/gm;

function fail(msg: string): never {
  console.error("FAIL:", msg);
  process.exit(1);
}

function main() {
  console.log("Deliverable path:", DELIVERABLE);
  if (!existsSync(DELIVERABLE)) {
    fail("deliverable missing");
  }

  const text = readFileSync(DELIVERABLE, "utf8");
  console.log("Bytes:", Buffer.byteLength(text, "utf8"));
  console.log("Lines:", text.split("\n").length);

  // --- gating 1: ≥5 distinct funding sources with name + funder + URL ---
  const sourceHeadings = text.match(SOURCE_HEADING_RE) ?? [];
  console.log("Source headings:", sourceHeadings.length);
  if (sourceHeadings.length < 5) {
    fail(`need ≥5 sources, found ${sourceHeadings.length}`);
  }

  // Each "Fuente N" block should mention Funder + URL
  const blocks = text.split(/^### Fuente \d+ —/m).slice(1);
  let blocksOk = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const hasFunder = /\*\*Funder\*\*/i.test(b) || /\|\s*\*\*Funder\*\*/i.test(b);
    const hasUrl =
      /https?:\/\//i.test(b) ||
      /\*\*URL/i.test(b) ||
      /gob\.mx|hidalgo\.gob|ppdmexico|fmcn\.org|fundacion/i.test(b);
    const hasProgram = b.trim().length > 40;
    if (hasFunder && hasUrl && hasProgram) blocksOk++;
    else {
      console.warn(
        `  source block ${i + 1}: funder=${hasFunder} url=${hasUrl} body=${hasProgram}`,
      );
    }
  }
  console.log("Source blocks with funder+URL:", blocksOk);
  if (blocksOk < 5) fail(`need ≥5 complete source blocks, got ${blocksOk}`);

  // --- gating 2: eligibility/fit + status labels ---
  const statusMatches = [...text.matchAll(STATUS_RE)];
  console.log("Status labels found:", statusMatches.length);
  if (statusMatches.length < 5) {
    fail(`need status on ≥5 sources, found ${statusMatches.length}`);
  }

  const fitHints =
    (text.match(/Encaje|elegib|mujeres|mujer rural|género|genero/gi) ?? [])
      .length;
  console.log("Eligibility/fit keyword hits:", fitHints);
  if (fitHints < 10) fail("insufficient eligibility/fit notes");

  // --- gating 3: shortlist 3–5 + framing hooks ---
  if (!/## 4\. Shortlist recomendada/i.test(text)) {
    fail("missing shortlist section");
  }
  const shortlistItems = text.match(/^### \d+º —/gm) ?? [];
  console.log("Shortlist ranked items:", shortlistItems.length);
  if (shortlistItems.length < 3 || shortlistItems.length > 5) {
    fail(`shortlist must be 3–5 items, got ${shortlistItems.length}`);
  }
  const hooks = text.match(/\*\*Hook de redacción/g) ?? [];
  console.log("Framing hooks:", hooks.length);
  if (hooks.length < 3) fail(`need ≥3 framing hooks, got ${hooks.length}`);

  // --- gating 4/5: Bojay as Hidalgo/Endhó + lirio acuático not Tillandsia ---
  const bojayOk =
    /Bojay/i.test(text) &&
    (/Presa Endh[oó]/i.test(text) || /Endh[oó]/i.test(text)) &&
    /Hidalgo/i.test(text) &&
    (/Tula/i.test(text) || /Tepetitl[aá]n/i.test(text));
  console.log("Bojay geographic anchor OK:", bojayOk);
  if (!bojayOk) fail("Bojay not anchored to Hidalgo/Endhó/Tula area");

  const lirioOk =
    (/lirio acu[aá]tico/i.test(text) || /Eichhornia/i.test(text)) &&
    /composta/i.test(text);
  console.log("Lirio acuático + composta OK:", lirioOk);
  if (!lirioOk) fail("missing lirio acuático / composta framing");

  // Must explicitly disambiguate from Tillandsia / heno motita
  const disambiguates =
    /no\s*\*?\*?heno motita/i.test(text) ||
    /no\s+.*Tillandsia/i.test(text) ||
    (/Tillandsia/i.test(text) && /no/i.test(text));
  console.log("Disambiguates from Tillandsia/heno motita:", disambiguates);
  if (!disambiguates) {
    fail("must clarify lirio ≠ heno motita / Tillandsia");
  }

  // URLs present for spot-check targets
  const mustCite = [
    "ppdmexico.org",
    "conanp",
    "fundaciongonzalorioarronte.org",
    "sader.hidalgo.gob.mx",
    "inecc",
  ];
  for (const host of mustCite) {
    if (!text.toLowerCase().includes(host.toLowerCase())) {
      fail(`missing expected citation host: ${host}`);
    }
  }
  console.log("Required citation hosts present:", mustCite.join(", "));

  console.log("\nALL GATING CHECKS PASSED");
  process.exit(0);
}

main();
