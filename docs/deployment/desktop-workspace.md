# Instatic Workspace

The desktop shell opens self-hosted Instatic instances in tabs and runs the fork locally with its packaged Bun server and SQLite. The Windows x64 build produces a per-user NSIS installer. Users can run the packaged app without installing Bun or Docker.

## Use

The website library renders the Toolcraft Pixel Field behind its controls. Reduced-motion mode shows a still frame. Opening a site tab releases the canvas.

- Choose **Website verbinden**, enter the site's HTTPS address and sign in on its ordinary Instatic login screen. HTTP is available for loopback addresses.
- Choose **Lokale Website erstellen**, name the site, choose its parent folder and create the owner account. The application opens the editor after setup. Each site has its own subfolder, SQLite database, uploads and instance key.
- The toolbar opens the library, switches between tabs, navigates history and opens the public preview of a site in another tab. The library retains sites between launches. Each site gets its own persistent browser session.
- A local site starts on its assigned loopback port when opened. Exiting Workspace shuts down the servers it started. Copy the complete site subfolder with the app closed to back up its files. The list of connections lives in the Electron user-data directory.

## Desktop updates

Open **Settings → Updates** in a site tab. The update dialog opens over Settings. Closing it returns you to the same settings section. Choose **Nach Updates suchen** to check stable desktop releases for this operating system and CPU. Workspace downloads the selected installer and checks its SHA-256 digest before enabling installation.

Windows opens the setup wizard. Linux replaces the running AppImage and restarts Workspace. On macOS, open the verified disk image and drag Workspace into Applications. For the first upgrade from 0.1.4, download the installer from the GitHub release.

## Build on Windows x64

From the repository root with the project's pinned Bun version installed:

```powershell
bun install --frozen-lockfile
bun run build
bun run release:server-artifacts windows-x64
cd desktop
bun install --frozen-lockfile
bun x --no-install install-electron
bun run typecheck
bun run package
```

The desktop build verifies the archive against the checksums created by the server build. The installer and the unpacked application are written to `desktop/release/`. Signing depends on the certificate available to electron-builder.

Run `bun smoke.ts` from `desktop/` to exercise local creation, URL login, preview tabs and restart with an isolated temporary profile. Set `DESKTOP_TEST_EXE` to an absolute executable path to run the same checks against the packaged app.

The desktop UI shares the fork’s global design tokens, Button and Input components and vendored Pixelarticons by Gerrit Halfmann. The setup flow and site tabs take inspiration from [Instatic Pro](https://instatic.com/pro).

