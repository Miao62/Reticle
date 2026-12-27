// Contact darkness, diffuse shadow and the warm transmitted fringe share
// an 8-bit texture. A single node adds floor(gain * (1 - k*r²)²)
// to a channel. Outside the disc where this reaches one code value,
// writing the texel would leave it unchanged. Clip each row to that disc.
export const mapSize = 144

function splat(
  data: Uint16Array,
  x: number,
  z: number,
  channel: number,
  k: number,
  attenuation: number,
  scale: number
) {
  const peak = attenuation * scale
  if (peak < 1) return
  const radius2 = (1 - 1 / Math.sqrt(peak)) / k + 1e-9
  const radius = Math.sqrt(radius2)
  const bottom = Math.min(mapSize - 1, Math.floor(z + radius))
  for (let j = Math.max(0, Math.ceil(z - radius)); j <= bottom; j++) {
    const dz2 = (j - z) * (j - z)
    const span = Math.sqrt(Math.max(0, radius2 - dz2))
    const right = Math.min(mapSize - 1, Math.floor(x + span))
    let i = Math.max(0, Math.ceil(x - span))
    let q = 4 * (i + j * mapSize) + channel
    for (; i <= right; i++, q += 4) {
      const a = 1 - (dz2 + (i - x) * (i - x)) * k
      data[q] = Math.min(255, data[q] + ((a * a * attenuation * scale) | 0))
    }
  }
}

export function contactShadow(image: Uint8Array, p: Float32Array, data: Uint16Array) {
  // Cap accumulation at 255. A new fracture can have a different
  // number of nodes on every shot, including dense contact patches.
  data.fill(0)
  for (let i = 0; i < p.length; i += 3) {
    const x = ((p[i] * 100) / 32 + 0.5) * mapSize
    const z = ((p[i + 2] * 100) / 32 + 0.5) * mapSize
    const y = p[i + 1] * 100
    const f = Math.exp(-y * 0.175)
    splat(data, x, z, 0, 0.0057, Math.exp(-y * 1.17), 109)
    splat(data, x, z, 1, 0.00345, f, 15)
    splat(data, x, z, 2, 0.011, f, 42)
  }
  for (let i = 0; i < data.length; i++) image[i] = Math.min(255, data[i])
}
