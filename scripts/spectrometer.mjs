import { readFileSync } from 'node:fs'
import { makeSpectrometer, interpolate } from '../src/optics/spectral.ts'
import { conductors } from '../src/optics/constants.ts'
import { fresnel } from '../src/optics/reference.ts'
function rows(filename) {
  return readFileSync('data/' + filename, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((l) =>
      l
        .trim()
        .split(/[,\s]+/)
        .map(Number)
    )
    .filter((row) => row.length >= 3 && row.every(Number.isFinite))
}
export const cie = rows('cie.csv')
const all = [...conductors, 'TiBB']
export const data = Object.fromEntries(all.map((name) => [name, rows(name + '.yml')]))
export const meter = makeSpectrometer(cie, data)
export const report = Object.fromEntries(
  all.map((id) => {
    const [n, k] = interpolate(data[id], 589)
    return [
      id,
      {
        n,
        k,
        R589: fresnel(n, k, 1),
        F0: meter.reflect(id, 1),
        F75: meter.reflect(id, Math.cos((75 * Math.PI) / 180))
      }
    ]
  })
)
