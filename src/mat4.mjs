/* The four matrix operations this site needs, column-major to match WebGL.

   A matrix library is 40 lines here and a dependency everywhere else. The site
   ships as plain ES modules with no bundler and no npm install at deploy time,
   so anything imported has to be worth its weight — this is not. */

export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2)
  const nf = 1 / (near - far)
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ])
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function normalise(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

export function lookAt(eye, target, up = [0, 1, 0]) {
  const z = normalise(sub(eye, target))
  const x = normalise(cross(up, z))
  const y = cross(z, x)
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ])
}

export function multiply(a, b) {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++)
        s += a[k * 4 + r] * b[c * 4 + k]
      out[c * 4 + r] = s
    }
  }
  return out
}

/** Spherical camera position. azimuth/elevation in radians, radius in world units. */
export function orbitEye(azimuth, elevation, radius, centre = [0, 0, 0]) {
  return [
    centre[0] + radius * Math.cos(elevation) * Math.sin(azimuth),
    centre[1] + radius * Math.sin(elevation),
    centre[2] + radius * Math.cos(elevation) * Math.cos(azimuth),
  ]
}
