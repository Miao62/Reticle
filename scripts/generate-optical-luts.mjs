import { writeFileSync } from 'node:fs'
import { DataUtils } from 'three'
import { meter, report } from './spectrometer.mjs'
import { brdfIntegral, fresnel } from '../src/optics/reference.ts'
import { conductors, spec } from '../src/optics/constants.ts'
const save = (name, w, h, entry) => {
  const buf = Buffer.alloc(w * h * 8)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const pixel = entry(x, y)
      for (let c = 0; c < 4; c++) {
        const a = pixel[c] ?? 1
        if (!Number.isFinite(a)) throw Error(name + ': NaN')
        buf.writeUInt16LE(DataUtils.toHalfFloat(Math.max(0, a)), 8 * (w * y + x) + 2 * c)
      }
    }
  writeFileSync('src/optics/' + name + '.bin', buf)
  console.log(name, w + ' x ' + h, buf.byteLength + ' bytes')
}
save('fresnel', 256, conductors.length, (x, y) => {
  const id = conductors[y],
    { n, k } = report[id]
  return [...meter.reflect(id, x / 255), fresnel(n, k, x / 255)]
})
const { width: w, height: h, tiMax, siMax } = spec.film
save('thinfilm', w, h * 2, (x, y) =>
  meter.reflect(y < h ? 'Ti' : 'Si', x / (w - 1), ((y % h) * (y < h ? tiMax : siMax)) / (h - 1))
)
save('brdf', 64, 48, (x, y) => brdfIntegral(Math.max(0.005, x / 63), y / 47, 2048))
const emissions = spec.tube.peaks.map((p) => meter.gaussian(p))
const rainbow = Array.from({ length: 17 }, (_, i) => meter.gaussian(390 + 20 * i, 10).rgb)
writeFileSync('src/optics/integrals.json', JSON.stringify({ report, emissions, rainbow }, null, 2) + '\n')
