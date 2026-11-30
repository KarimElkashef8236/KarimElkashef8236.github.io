# ADR-0010: Media pipeline

Status: proposed (2026-11-30). M1 builds it; this records the design M0 leaves room for.

## Context

The site is mostly screenshots and screen recordings of my projects. Those files are the easiest
place for something private to slip out: a name in a browser tab, a notification, a file path,
GPS or device data in the metadata. They're also the heaviest bytes on every page. Every
committed binary in this repo is public for good, so the pipeline has to commit as little as it
can, strip everything it can, and keep pages fast.

## Decision

Where files live:

- Originals (raw captures, recordings, exports) never enter the repo. They live in a folder
  outside it, which the tools find through an environment variable in my own shell. No tracked
  file names that folder.
- Each project keeps its media next to its content, under `content/projects/<slug>/media/`, so one
  folder holds a whole project.
- What gets committed is only what the site serves (or the smallest set it can be built from),
  each file after a privacy pass: cropped, redacted where needed, and stripped of metadata. Every
  committed binary is checked and approved by its exact hash before it can be staged, and a
  re-encode counts as a new file that needs a new approval.

Images:

- `<picture>` with AVIF first and WebP as the fallback, at widths up to the source's own (never
  upscaled), with `width`, `height`, alt text from content, `decoding="async"` and lazy loading
  except for the page's main image.
- Built with sharp, which strips metadata by default. The pipeline rotates first, outputs sRGB,
  and a test reads every output and fails on any EXIF, ICC, XMP or IPTC block. Metadata test
  fixtures are generated in memory, never committed.
- Captures at 2x. Settings get tuned once on real screenshots so UI text stays crisp.

Video:

- Encoded locally with a hash-checked ffmpeg kept outside the repo; ffmpeg never runs in CI.
- Short silent loops: muted, looping, inline, no `autoplay` attribute, played by a client
  controller only while on screen and only when reduced motion isn't requested, with a visible
  pause button. Longer demos: controls, no preload, and captions as WebVTT that I write.
- H.264 MP4 always; an AV1 WebM source in front of it only if the container can be written with
  no metadata tags at all. Every encode drops metadata and chapters, and a check of each output
  fails on any tag outside a short allowlist.
- Posters are a frame picked in content, run through the image pipeline.

Budgets (enforced by `tooling/verify-build.ts` and Lighthouse):

- Committed media under 150 MB in total, every file under 8 MB, and under 3 MB of initial load per
  page, with video bytes counted only when a visitor plays it.
- No Git LFS.

## Evidence

- M0 already allows the media file types in `tooling/verify-build.ts` and knows their content
  types in `tooling/serve.ts`, and verify-build holds the 8 MB per file and 150 MB totals.
- [sharp output options](https://sharp.pixelplumbing.com/api-output/),
  [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
  [large files on GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).
- The tests come with M1: metadata reads on every output, the ffmpeg hash check, and the tag
  allowlist check.

## Consequences

- sharp brings native binaries; it gets its own review in M1 before it lands.
- Recording takes care: a clean browser profile, notifications off, viewport-only captures, and a
  full watch of every frame before anything is committed.
- If building images in CI makes the build too slow, M1 switches to committed derivatives with a
  drift test, in a new ADR that supersedes this one.
