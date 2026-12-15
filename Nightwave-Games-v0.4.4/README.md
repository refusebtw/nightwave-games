# Nightwave Games

A local Windows game library/launcher with bulk scanning, launch status, search, favourites, custom covers and GitHub Releases auto-updates.

## Run locally

Install Node.js LTS, then run:

```powershell
npm install
npm start
```

**Important:** `npm start` runs in development mode. Auto-update installation is available **only in the packaged Windows installer**.

## Build an installer

```powershell
npm run build:win
```

The installer will appear in `dist/`. Windows SmartScreen may warn on unsigned apps. Do not bypass those warnings unless you trust the build.

## Publish updates

1. Commit a version bump (for example `0.4.1` in `package.json` and `package-lock.json`).
2. Push a matching git tag (for example `v0.4.1`).
3. GitHub Actions builds Windows NSIS installer and publishes it to Releases, along with the `latest.yml` update manifest.
4. The **installed** launcher can check for, download and install that version. The user must click Restart & install.

A `workflow_dispatch` run also builds a release for the current commit, but only use it for a version not yet published.

## Privacy and local files

Library data is stored only in the local Electron app-data directory `nightwave-games/library.json`. Games and saves remain where they are. Do not upload games, library data or private credentials to this public repository.

## Artworks

Locally supplied images and game executable icons are supported; fetching from third-party websites is not integrated.

## Version 0.4.3
Use Match cover folder to match local PNG/JPEG/WebP files by normalized game title. Ambiguous matches and existing custom covers are skipped. Images are copied to local app data. F95Zone integration is not included. GitHub updates require a reachable public release repository with latest.yml and installer assets; no release has been published by this source archive.
