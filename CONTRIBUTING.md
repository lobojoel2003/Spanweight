# Contributing to Spanweight

Thanks for helping farm machinery get home without dropping a bridge.

## Set up

```bash
nvm use            # Node 22 (24 works too)
npm ci
npm run dev        # builds the libraries and demo region, then starts the app on http://localhost:5173
```

## Before you open a pull request

```bash
npm run check      # prettier, eslint, typecheck, unit tests
npm run build
npm run test:e2e   # Playwright (run `npx playwright install chromium` in apps/web once)
```

- Keep changes focused and add tests. The clearance library aims for full coverage of every verdict path.
- If a change alters how a crossing is judged, explain the engineering basis in the pull request and in
  [docs/how-it-works.md](docs/how-it-works.md). Be conservative: when in doubt, caution rather than pass.
- Update [CHANGELOG.md](CHANGELOG.md) under **Unreleased**.

## Layout

| Path                 | What                                                     | License           |
| -------------------- | -------------------------------------------------------- | ----------------- |
| `packages/clearance` | Pass / caution / fail for one machine on one structure   | Apache-2.0        |
| `packages/router`    | Region format, road graph, routing, trip planning        | AGPL-3.0-or-later |
| `tools/data`         | Region builder (OSM + NBI) and the fictional demo county | AGPL-3.0-or-later |
| `apps/web`           | Web app and offline PWA                                  | AGPL-3.0-or-later |

## Releases

See [docs/releasing.md](docs/releasing.md).
