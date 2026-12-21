// Compare npm lockfiles locally. No package names, versions or keys leave this machine.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const semver = require('semver');

function affected(version, item) {
  if (item.versions?.includes(version)) return true;
  return (item.ranges || []).some(range => {
    if (range.type !== 'SEMVER') return false;
    let inRange = false;
    for (const event of range.events) {
      if (event.introduced && (event.introduced === '0' || semver.gte(version, event.introduced))) inRange = true;
      if (event.fixed && semver.gte(version, event.fixed)) inRange = false;
      if (event.last_affected && semver.gt(version, event.last_affected)) inRange = false;
      if (event.limit && event.limit !== '*' && semver.gte(version, event.limit)) inRange = false;
    }
    return inRange;
  });
}

function check(archive) {
  if (!archive || !fs.existsSync(archive)) throw new Error('Pass the path to the OSV npm all.zip archive.');
  const packages = new Map();
  const projects = ['backend', 'frontend', 'mobile-app'];
  for (const project of projects) {
    const lock = require(path.resolve(__dirname, '../..', project, 'package-lock.json'));
    for (const [key, item] of Object.entries(lock.packages)) {
      if (!key.includes('node_modules/') || item.link) continue;
      const name = item.name || key.split('node_modules/').pop();
      if (!semver.valid(item.version)) throw new Error('Invalid package version for ' + name);
      if (!packages.has(name)) packages.set(name, []);
      packages.get(name).push({ project, version: item.version, dev: !!item.dev });
    }
  }
  // Stream the archive with Python's standard library. Never extract files from it.
  const scan = spawnSync(process.env.PYTHON || 'python', ['-c', `
import json, sys, zipfile
names = set(json.load(sys.stdin))
with zipfile.ZipFile(sys.argv[1]) as archive:
    for entry in archive.infolist():
        if not entry.filename.endswith('.json'):
            continue
        advisory = json.loads(archive.read(entry))
        if advisory.get('withdrawn'):
            continue
        for item in advisory.get('affected', []):
            pkg = item.get('package', {})
            if pkg.get('ecosystem') == 'npm' and pkg.get('name') in names:
                print(json.dumps([advisory['id'], pkg['name'], item.get('ranges', []), item.get('versions', [])]))
`, archive], { input: JSON.stringify([...packages.keys()]), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (scan.error) throw scan.error;
  if (scan.status || !scan.stdout.trim()) throw new Error(scan.stderr || 'No matching npm records in archive.');
  const hits = new Set();
  for (const row of scan.stdout.trim().split('\n')) {
    const [id, name, ranges, versions] = JSON.parse(row);
    for (const { project, version, dev } of packages.get(name)) {
      if (affected(version, { ranges, versions })) hits.add([project, dev ? 'dev' : 'prod', name, version, id].join(' '));
    }
  }
  for (const hit of [...hits].sort()) console.log(hit);
  for (const project of projects) {
    const count = kind => [...hits].filter(line => line.startsWith(project + ' ' + kind + ' ')).length;
    console.log(project, 'production matches', count('prod'), 'development matches', count('dev'));
  }
  if (hits.size) process.exitCode = 1;
}

if (require.main === module) check(process.argv[2]);
module.exports = { affected };
