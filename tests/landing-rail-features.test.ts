import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("Landing Camera Rail Specification", () => {
  it("Landing hero particles component source exists and avoids em dashes", () => {
    const heroFilePath = path.join(process.cwd(), "src/components/landing-hero-particles.tsx");
    assert.ok(fs.existsSync(heroFilePath), "landing-hero-particles.tsx must exist");

    const content = fs.readFileSync(heroFilePath, "utf8");
    assert.strictEqual(content.includes("\u2014"), false, "Must not contain em dash (\\u2014)");
    assert.strictEqual(content.includes("\u2013"), false, "Must not contain en dash (\\u2013)");
    assert.ok(content.includes("DIGITALIZE YOUR"), "Must sample DIGITALIZE YOUR text targets");
    assert.ok(content.includes("ACADEMIC REALM"), "Must sample ACADEMIC REALM text targets");
    assert.ok(content.includes("168px"), "Must use extra prominent font size for particle targets");
    assert.ok(content.includes("N = 18000"), "Must use high particle density for huge lettering");
  });

  it("Landing terrain background component exists and avoids em dashes", () => {
    const terrainFilePath = path.join(process.cwd(), "src/components/landing-terrain-background.tsx");
    assert.ok(fs.existsSync(terrainFilePath), "landing-terrain-background.tsx must exist");

    const content = fs.readFileSync(terrainFilePath, "utf8");
    assert.strictEqual(content.includes("\u2014"), false, "Must not contain em dash (\\u2014)");
    assert.strictEqual(content.includes("\u2013"), false, "Must not contain en dash (\\u2013)");
    assert.ok(content.includes("SimplexNoise"), "Must use SimplexNoise for point terrain");
  });

  it("Landing camera rail component applies rounded-b curtain border radius and card 0 persistence", () => {
    const railFilePath = path.join(process.cwd(), "src/components/landing-camera-rail.tsx");
    assert.ok(fs.existsSync(railFilePath), "landing-camera-rail.tsx must exist");

    const content = fs.readFileSync(railFilePath, "utf8");
    assert.strictEqual(content.includes("\u2014"), false, "Must not contain em dash (\\u2014)");
    assert.strictEqual(content.includes("\u2013"), false, "Must not contain en dash (\\u2013)");
    assert.ok(
      content.includes("rounded-b-[36px] md:rounded-b-[48px]"),
      "Must apply rounded-b curtain radius to sticky host and container"
    );
    assert.ok(
      content.includes("prog - 0.005"),
      "Must show step 0 explanation quickly after scrolling a bit"
    );
  });

  it("Landing page component source exists and avoids em dashes", () => {
    const pageFilePath = path.join(process.cwd(), "src/components/landing-page.tsx");
    assert.ok(fs.existsSync(pageFilePath), "landing-page.tsx must exist");

    const content = fs.readFileSync(pageFilePath, "utf8");
    assert.strictEqual(content.includes("\u2014"), false, "Must not contain em dash (\\u2014)");
    assert.strictEqual(content.includes("\u2013"), false, "Must not contain en dash (\\u2013)");
  });

  it("Landing page imports and mounts LandingTerrainBackground, LandingHeroParticles and LandingCameraRail inside main", () => {
    const pageContent = fs.readFileSync(
      path.join(process.cwd(), "src/components/landing-page.tsx"),
      "utf8"
    );
    assert.ok(pageContent.includes("LandingTerrainBackground"), "Must import LandingTerrainBackground");
    assert.ok(pageContent.includes("<LandingTerrainBackground />"), "Must render <LandingTerrainBackground />");
    assert.ok(pageContent.includes("LandingHeroParticles"), "Must import LandingHeroParticles");
    assert.ok(pageContent.includes("<LandingHeroParticles />"), "Must render <LandingHeroParticles />");
    assert.ok(pageContent.includes("LandingCameraRail"), "Must import and include LandingCameraRail");
    assert.ok(pageContent.includes("<LandingCameraRail />"), "Must render <LandingCameraRail />");
  });

  it("Font configuration includes Righteous font", () => {
    const layoutContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/layout.tsx"),
      "utf8"
    );
    assert.ok(layoutContent.includes("Righteous"), "layout.tsx must import Righteous font");
    assert.ok(layoutContent.includes("--font-righteous"), "layout.tsx must define --font-righteous variable");

    const cssContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    assert.ok(cssContent.includes(".font-righteous"), "globals.css must define .font-righteous");
  });

  it("Morph header capsule has reduced length styles for compact appearance", () => {
    const cssContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    assert.ok(
      cssContent.includes("clip-path: inset(0 18% 0 18% round 999px);"),
      "globals.css must apply compact 18% inset for smaller capsule length"
    );
  });
});

