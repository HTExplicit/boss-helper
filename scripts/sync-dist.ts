import { access, cp, mkdir, readFile, rm } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

type PackageJson = { version: string }

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageJson = JSON.parse(
  await readFile(join(repositoryRoot, 'package.json'), 'utf8'),
) as PackageJson
const distRoot = resolve(repositoryRoot, 'dist')
const releaseRoot = resolve(distRoot, `BossHelper-v${packageJson.version}`)
const targets = [
  { name: 'Chrome', source: '.output/chrome-mv3' },
  { name: 'Edge', source: '.output/edge-mv3' },
  { name: 'Firefox', source: '.output/firefox-mv2' },
] as const

function assertInside(parent: string, target: string): void {
  const path = relative(parent, target)
  if (!path || path.startsWith(`..${sep}`) || path === '..' || resolve(parent, path) !== target) {
    throw new Error(`Refusing to modify path outside ${parent}: ${target}`)
  }
}

assertInside(distRoot, releaseRoot)
await mkdir(releaseRoot, { recursive: true })

for (const target of targets) {
  const source = resolve(repositoryRoot, target.source)
  const destination = resolve(releaseRoot, target.name)
  assertInside(releaseRoot, destination)
  await access(join(source, 'manifest.json'))
  await rm(destination, { recursive: true, force: true })
  await mkdir(destination, { recursive: true })
  await cp(source, destination, { recursive: true })
  console.log(`${target.name}: ${relative(repositoryRoot, destination)}`)
}

console.log(`Release directory updated: ${relative(repositoryRoot, releaseRoot)}`)
