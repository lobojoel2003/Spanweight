// Bump the version everywhere, roll the changelog, commit and tag.
//
//   npm run release:version -- 1.1.0        # or: patch | minor | major
//   git push origin main --follow-tags       # the tag starts the Release workflow
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const write = (p, data) => writeFileSync(new URL(p, root), JSON.stringify(data, null, 2) + '\n');
const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' }).toString().trim();

const PACKAGES = [
  'package.json',
  'packages/clearance/package.json',
  'packages/router/package.json',
  'tools/data/package.json',
  'apps/web/package.json',
];
const INTERNAL = ['@spanweight/clearance', '@spanweight/router'];

const arg = process.argv[2];
const current = read('package.json').version;
if (!arg) {
  console.error(
    `Usage: npm run release:version -- <version|patch|minor|major>  (current ${current})`,
  );
  process.exit(1);
}
const [maj, min, pat] = current.split('-')[0].split('.').map(Number);
const next =
  arg === 'patch'
    ? `${maj}.${min}.${pat + 1}`
    : arg === 'minor'
      ? `${maj}.${min + 1}.0`
      : arg === 'major'
        ? `${maj + 1}.0.0`
        : arg.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(next)) {
  console.error(`"${next}" is not a semantic version.`);
  process.exit(1);
}
if (git('status', '--porcelain')) {
  console.error('Commit or stash your changes first.');
  process.exit(1);
}

for (const file of PACKAGES) {
  const pkg = read(file);
  pkg.version = next;
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    for (const name of INTERNAL) if (pkg[field]?.[name]) pkg[field][name] = next;
  }
  write(file, pkg);
}

const changelogUrl = new URL('CHANGELOG.md', root);
const changelog = readFileSync(changelogUrl, 'utf8');
const today = new Date().toISOString().slice(0, 10);
if (!changelog.includes('## [Unreleased]')) {
  console.error('CHANGELOG.md needs an "## [Unreleased]" section.');
  process.exit(1);
}
const rolled = changelog
  .replace('## [Unreleased]', `## [Unreleased]\n\n## [${next}] - ${today}`)
  .replace(
    /\[Unreleased\]: (.*)\/compare\/v[^.]+\.[^.]+\.[^.]+\.\.\.HEAD/,
    `[Unreleased]: $1/compare/v${next}...HEAD\n[${next}]: $1/compare/v${current}...v${next}`,
  );
writeFileSync(changelogUrl, rolled);

execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], {
  cwd: root,
  stdio: 'inherit',
});
git('add', '-A');
git('commit', '-m', `Release v${next}`);
git('tag', '-a', `v${next}`, '-m', `Spanweight v${next}`);
console.log(`\nVersion ${current} → ${next}, committed and tagged v${next}.`);
console.log('Push with: git push origin main --follow-tags');
