// Annonce la dernière version PUBLIÉE aux anciennes installations (V1 PHP).
//
//   npm run release:announce            → montre ce qui changerait, n'écrit rien
//   npm run release:announce -- --yes   → écrit
//
// À lancer APRÈS « Publish release » : la version vient de la release `latest` de
// GitHub, qui n'est jamais un brouillon ni une préversion (cf. RELEASE.md §A.1).
//   - 0.9.3 : lit `version.json` de l'ancien dépôt lmustatsviewer/lmustatsviewer.
//     Écrit en ligne par l'API, avec `gh` connecté (compte cparfait).
//   - 0.9.4 et plus : lit le `version.json` de ce dépôt, sur `main`. Seul le fichier
//     local est modifié ; le commit et le push restent à faire.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = 'cparfait/lmustatsviewer'
const LEGACY = 'lmustatsviewer/lmustatsviewer'
const LEGACY_FILES = ['version.json', 'version_dev.json']
const LATEST_URL = `https://github.com/${REPO}/releases/latest`
const write = process.argv.includes('--yes')

const gh = (args, input) =>
  JSON.parse(execFileSync('gh', ['api', ...args], { input, encoding: 'utf8' }))

const release = gh([`repos/${REPO}/releases/latest`])
const version = release.tag_name.replace(/^v/, '')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version inattendue : ${release.tag_name}`)
console.log(`Dernière version publiée : ${version}${write ? '' : '  (essai, rien ne sera écrit)'}`)

for (const file of LEGACY_FILES) {
  const remote = gh([`repos/${LEGACY}/contents/${file}`])
  const data = JSON.parse(Buffer.from(remote.content, 'base64').toString('utf8').replace(/^﻿/, ''))
  const before = data.latest_version
  if (before === version) {
    console.log(`  ${LEGACY}/${file} : déjà à ${version}`)
    continue
  }
  if (write) {
    data.latest_version = version
    data.release_url = LATEST_URL
    data.download_url = LATEST_URL
    // Affiché par la page de mise à jour de la V1 : une seule entrée 1.x, remise à jour.
    const old = Object.entries(data.changelog ?? {}).filter(([v]) => v.startsWith('0.'))
    data.changelog = {
      [version]: {
        date: release.published_at.slice(0, 10),
        notes: [
          'New application: LMU Stats Viewer has been completely rebuilt',
          'Download and run the new installer from the GitHub page',
          'Future updates are then offered directly inside the application',
        ],
      },
      ...Object.fromEntries(old),
    }
    // `sha` : GitHub refuse l'écriture si le fichier a changé entre-temps.
    gh(['-X', 'PUT', `repos/${LEGACY}/contents/${file}`, '--input', '-'], JSON.stringify({
      message: `Update ${file}: ${version}`,
      content: Buffer.from(JSON.stringify(data, null, 2) + '\n').toString('base64'),
      sha: remote.sha,
      branch: 'main',
    }))
  }
  console.log(`  ${LEGACY}/${file} : ${before} → ${version}${write ? '  (en ligne)' : ''}`)
}

const local = fileURLToPath(new URL('../version.json', import.meta.url))
const raw = readFileSync(local, 'utf8')
const before = JSON.parse(raw).latest_version
if (before === version) {
  console.log(`  version.json (ce dépôt) : déjà à ${version}`)
} else {
  if (write) {
    writeFileSync(local, raw.replace(/("latest_version"\s*:\s*")[^"]+"/, (_, key) => `${key}${version}"`))
  }
  console.log(`  version.json (ce dépôt) : ${before} → ${version}${write ? '  (à commiter et pousser sur main)' : ''}`)
}
