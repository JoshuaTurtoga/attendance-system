# 10 — Landing Page

`/` (`src/app/page.tsx`) shows `SplashScreen` until its `onComplete` fires, then `LandingPage`
(`src/components/landing-page.tsx`). Authenticated visitors are redirected to their last active
path or role default and the landing page is not rendered.

## Layout (`landing-page.tsx`)

- **Header** — `BrandLogo` with links to `/login` and `/register`; an `IntersectionObserver` on a
  header sentinel toggles `isHeaderScrolled`, which adds the `is-scrolled` class.
- **Hero** — `LandingTerrainBackground` behind the header area and `LandingHeroParticles` in the
  hero.
- **Feature rail** — `LandingCameraRail`.
- **Curtain-reveal footer** — the main content ("CURTAIN MAIN") lifts upward on scroll to reveal a
  fixed `Footer`. A scroll handler computes
  `scrollBottom = scrollHeight - (scrollY + innerHeight)` and
  `progress = 1 - max(0, scrollBottom / footerHeight)` once within the footer height. Reduced-motion
  users get a simpler scroll handler (`handleReducedScroll`).

## Three.js visuals

All three components create a `THREE.WebGLRenderer`, `THREE.Scene` and `THREE.PerspectiveCamera`
inside effects and dispose resources on unmount.

| Component | Technique |
|---|---|
| `landing-terrain-background.tsx` (`LandingTerrainBackground`) | `THREE.Points` over a `BufferGeometry` with a custom `ShaderMaterial` forming a particle terrain; pointer interaction via `Raycaster` against a horizontal `Plane` (normal `(0,1,0)`) |
| `landing-hero-particles.tsx` (`LandingHeroParticles`) | Particle field (`Points` + `ShaderMaterial`), camera FOV 42; pointer raycast against a vertical `Plane` (normal `(0,0,1)`) |
| `landing-camera-rail.tsx` (`LandingCameraRail`) | Scroll-driven camera flying along a centripetal `THREE.CatmullRomCurve3` of 10 control points that snakes ~36 units along −z, showcasing eight feature cards ("Eight system feature steps", e.g. "Attendance in a single keystroke.", "Categorized without zero penalties."). Shows scroll progress (%) and a back-to-top button after 5% progress |

Reduced motion is detected with `window.matchMedia("(prefers-reduced-motion: reduce)")`
(subscribed via `useSyncExternalStore`).

The rail's specification (feature copy, ordering) is covered by
`tests/landing-rail-features.test.ts` ("Landing Camera Rail Specification").

## Metadata

`src/app/layout.tsx` sets title template `%s | Koalify`, description, icons, and OpenGraph/Twitter
cards pointing to `https://koalify.joshuaturtoga.dev/koalify-images/banner.png`.
`src/app/opengraph-image.png`, `twitter-image.png`, `icon.png` and `apple-icon.png` are App Router
metadata files. Static brand assets live under `public/`.
