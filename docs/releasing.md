# Versions, builds and releases

## Version numbers

Spanweight follows [Semantic Versioning](https://semver.org/). All packages in the repository move together:
the root `package.json`, `@spanweight/clearance`, `@spanweight/router`, the data tools and the web app always
share one version.

- **Major**: a verdict can change for the same inputs in a less conservative direction, or the region file
  format changes incompatibly.
- **Minor**: new features, new rule sets, new region fields that older apps ignore.
- **Patch**: fixes.

## Build numbers

Every CI build is stamped with the GitHub Actions run number and the commit. The app shows it in **About**,
for example `v1.0.0 · build 42 · 3f9c1ab`, and each release lists its build number. Local builds say
`build local`; set `SPANWEIGHT_BUILD_NUMBER` to override.

## Cutting a release

1. Make sure `main` is green and **Unreleased** in [CHANGELOG.md](../CHANGELOG.md) describes the changes.
2. Bump, commit and tag:

   ```bash
   npm run release:version -- minor      # or patch, major, or an explicit 1.2.0
   git push origin main --follow-tags
   ```

3. The tag starts the **Release** workflow, which checks the tag matches every `package.json`, runs the
   checks, builds, and publishes a GitHub release with:
   - `spanweight-web-vX.Y.Z.zip`: the static web app (serve from a site root),
   - `spanweight-clearance-X.Y.Z.tgz` and `spanweight-router-X.Y.Z.tgz`: the npm packages,
   - `spanweight-demo-region-vX.Y.Z.json`: the demo region,
   - `BUILD-INFO.txt` and `SHA256SUMS.txt`.

   The notes come from the version's section of the changelog. If an `NPM_TOKEN` secret is set, the two
   libraries are also published to npm with provenance.

4. Pushing to `main` deploys the web app to GitHub Pages.

A release can be rebuilt from an existing tag with **Run workflow** on the Release workflow.
