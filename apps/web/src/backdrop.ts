/*
 * The page backdrop: a wireframe process plant, drawn the way the rest of the
 * site is set (ink lines on drafting paper), that the camera travels through as
 * the page is scrolled.
 *
 * Cost is kept low on purpose. It is one 2D canvas with a few hundred line
 * segments per frame, it has no library behind it, and a frame is drawn only
 * while the scroll position is changing. A page that is standing still does no
 * work at all.
 */

const TILE = 48 // spacing of the repeating pieces: pipe rack bays, floor lines
const LOOP = TILE * 30 // the plant repeats after this distance
const FAR = 620 // lines fade to nothing at this distance
const NEAR = 3
const SPEED = 0.2 // plant units travelled per pixel scrolled
const EYE = 13 // camera height above the floor

const INK = '#121517'
const SIGNAL = '#d9480f'

interface Part {
  z: number
  min: number
  max: number
  /** Opacity of the lines when right in front of the camera. */
  ink: number
  /** How far away the lines stay visible, as a share of FAR. */
  reach: number
  /** Line endpoints relative to `z`: x1, y1, z1, x2, y2, z2. */
  segs: Float32Array
}

/** A numbered callout balloon, like the ones on the workspace screenshot. */
interface Balloon {
  x: number
  y: number
  z: number
  n: number
}

interface Plant {
  parts: Part[]
  balloons: Balloon[]
}

type Segs = number[]

const line = (s: Segs, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
  s.push(x1, y1, z1, x2, y2, z2)
}

function ring(s: Segs, x: number, y: number, z: number, r: number, sides: number) {
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2
    const b = ((i + 1) / sides) * Math.PI * 2
    line(s, x + r * Math.cos(a), y, z + r * Math.sin(a), x + r * Math.cos(b), y, z + r * Math.sin(b))
  }
}

function box(s: Segs, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) {
  for (const y of [y1, y2]) {
    line(s, x1, y, z1, x2, y, z1)
    line(s, x2, y, z1, x2, y, z2)
    line(s, x2, y, z2, x1, y, z2)
    line(s, x1, y, z2, x1, y, z1)
  }
  const corners: [number, number][] = [[x1, z1], [x2, z1], [x2, z2], [x1, z2]]
  for (const [x, z] of corners) line(s, x, y1, z, x, y2, z)
}

function buildPlant(): Plant {
  const parts: Part[] = []
  const balloons: Balloon[] = []
  const add = (z: number, s: Segs, ink = 0.25, reach = 1) => {
    let min = Infinity
    let max = -Infinity
    for (let i = 2; i < s.length; i += 3) {
      min = Math.min(min, s[i]!)
      max = Math.max(max, s[i]!)
    }
    // Mirrored left to right: see the note at the end of this function.
    for (let i = 0; i < s.length; i += 3) s[i] = -s[i]!
    parts.push({ z, min, max, ink, reach, segs: new Float32Array(s) })
  }

  for (let i = 0; i < LOOP / TILE; i++) {
    const z = i * TILE

    // Floor: a wide drafting grid. It has no lines close to the camera's path,
    // because those would fan out across the middle of the page, under the text.
    const floor: Segs = []
    line(floor, -260, 0, 0, 260, 0, 0)
    for (const x of [-96, 96, -176, 176]) line(floor, x, 0, 0, x, 0, TILE)
    add(z, floor, 0.11, 0.6)

    // Pipe rack along the left: a portal frame per bay carrying five lines.
    const rack: Segs = []
    line(rack, -58, 0, 0, -58, 27, 0)
    line(rack, -40, 0, 0, -40, 27, 0)
    line(rack, -58, 20, 0, -40, 20, 0)
    line(rack, -58, 27, 0, -40, 27, 0)
    line(rack, -58, 12, 0, -52, 20, 0)
    line(rack, -40, 12, 0, -46, 20, 0)
    for (const x of [-54, -49, -44]) line(rack, x, 21, 0, x, 21, TILE)
    for (const x of [-52, -46]) line(rack, x, 28, 0, x, 28, TILE)
    add(z, rack)

    // Conveyor along the right, in two runs, with a crate in each bay.
    if ((i >= 2 && i <= 10) || (i >= 19 && i <= 25)) {
      const belt: Segs = []
      line(belt, 22, 6, 0, 22, 6, TILE)
      line(belt, 30, 6, 0, 30, 6, TILE)
      line(belt, 22, 0, 0, 22, 6, 0)
      line(belt, 30, 0, 0, 30, 6, 0)
      line(belt, 22, 3, 0, 30, 3, 0)
      for (let r = 6; r < TILE; r += 8) line(belt, 22, 6, r, 30, 6, r)
      const c = 12 + ((i * 17) % 22)
      box(belt, 23.5, 6, c, 28.5, 9.5 + (i % 3), c + 6)
      add(z, belt)
    }
  }

  const tank = (x: number, z: number, r: number, h: number, balloon = 0) => {
    const s: Segs = []
    const sides = 14
    ring(s, x, 0, 0, r, sides)
    ring(s, x, h * 0.62, 0, r, sides)
    ring(s, x, h, 0, r, sides)
    const top = h + r * 0.3
    for (let i = 0; i < sides; i += 2) {
      const a = (i / sides) * Math.PI * 2
      const px = x + r * Math.cos(a)
      const pz = r * Math.sin(a)
      line(s, px, 0, pz, px, h, pz)
      line(s, px, h, pz, x, top, 0)
    }
    line(s, x, top, 0, x, top + 3, 0)
    // Ladder on the side that faces the walkway.
    const side = x > 0 ? -1 : 1
    const lx = x + side * (r + 0.6)
    line(s, lx, 0, -1.2, lx, h, -1.2)
    line(s, lx, 0, 1.2, lx, h, 1.2)
    for (let y = 4; y < h; y += h / 6) line(s, lx, y, -1.2, lx, y, 1.2)
    if (balloon) {
      line(s, x, top + 3, 0, x + side * 7, top + 13, 0)
      balloons.push({ x: x + side * 7, y: top + 13, z, n: balloon })
    }
    add(z, s)
  }

  const coolingTower = (x: number, z: number, r: number, h: number, balloon = 0) => {
    const s: Segs = []
    const sides = 14
    const levels = 6
    const radius = (t: number) => r * (0.6 + 0.4 * ((t - 0.72) / 0.72) ** 2)
    for (let k = 0; k <= levels; k++) {
      ring(s, x, (h * k) / levels, 0, radius(k / levels), sides)
      if (k === levels) break
      const r1 = radius(k / levels)
      const r2 = radius((k + 1) / levels)
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2
        const b = ((i + 1) / sides) * Math.PI * 2
        line(s, x + r1 * Math.cos(a), (h * k) / levels, r1 * Math.sin(a), x + r2 * Math.cos(b), (h * (k + 1)) / levels, r2 * Math.sin(b))
      }
    }
    if (balloon) {
      const side = x > 0 ? -1 : 1
      line(s, x + side * radius(1), h, 0, x + side * (radius(1) + 14), h + 16, 0)
      balloons.push({ x: x + side * (radius(1) + 14), y: h + 16, z, n: balloon })
    }
    add(z, s, 0.2)
  }

  const stack = (x: number, z: number, h: number) => {
    const s: Segs = []
    const taper = (t: number) => 5.5 - 2.3 * t
    for (const t of [0, 0.34, 0.67, 0.96, 1]) ring(s, x, h * t, 0, taper(t), 8)
    for (let i = 0; i < 8; i += 2) {
      const a = (i / 8) * Math.PI * 2
      line(s, x + taper(0) * Math.cos(a), 0, taper(0) * Math.sin(a), x + taper(1) * Math.cos(a), h, taper(1) * Math.sin(a))
    }
    add(z, s)
  }

  const hall = (x1: number, x2: number, z: number, depth: number, h: number) => {
    const s: Segs = []
    box(s, x1, 0, 0, x2, h, depth)
    const mid = (x1 + x2) / 2
    const ridge = h + (x2 - x1) * 0.16
    for (const d of [0, depth]) {
      line(s, x1, h, d, mid, ridge, d)
      line(s, x2, h, d, mid, ridge, d)
    }
    line(s, mid, ridge, 0, mid, ridge, depth)
    // Bay posts and a door on the wall that faces the walkway.
    const wall = Math.abs(x1) < Math.abs(x2) ? x1 : x2
    for (let k = 1; k < 4; k++) line(s, wall, 0, (depth * k) / 4, wall, h, (depth * k) / 4)
    line(s, wall, 0, depth * 0.56, wall, h * 0.55, depth * 0.56)
    line(s, wall, h * 0.55, depth * 0.56, wall, h * 0.55, depth * 0.69)
    line(s, wall, 0, depth * 0.69, wall, h * 0.55, depth * 0.69)
    add(z, s)
  }

  // Pipe bridge across the walkway: the camera passes under it.
  const gantry = (z: number) => {
    const s: Segs = []
    for (const x of [-48, 48]) line(s, x, 0, 0, x, 36, 0)
    line(s, -48, 30, 0, 48, 30, 0)
    line(s, -48, 36, 0, 48, 36, 0)
    for (let k = 0; k < 12; k++) {
      const x = -48 + k * 8
      line(s, x, k % 2 ? 36 : 30, 0, x + 8, k % 2 ? 30 : 36, 0)
    }
    line(s, -58, 37.5, 0, 70, 37.5, 0)
    add(z, s)
  }

  // Operator panel on a stand, the kind of screen Bullet builds.
  const panel = (x: number, z: number) => {
    const s: Segs = []
    line(s, x, 0, 0, x, 6.5, 0)
    box(s, x - 3.2, 6.5, -0.4, x + 3.2, 11, 0.4)
    line(s, x - 2.2, 7.4, -0.4, x - 0.8, 9.2, -0.4)
    line(s, x - 0.8, 9.2, -0.4, x + 0.4, 8.2, -0.4)
    line(s, x + 0.4, 8.2, -0.4, x + 2.2, 10, -0.4)
    add(z, s)
  }

  tank(78, 70, 15, 34, 1)
  tank(108, 150, 12, 46)
  tank(84, 330, 19, 30, 2)
  tank(72, 610, 13, 40)
  tank(104, 640, 13, 40, 3)
  tank(86, 690, 16, 26)
  tank(-104, 420, 17, 36, 2)
  tank(-112, 830, 14, 44)
  tank(80, 1010, 15, 38, 1)
  tank(112, 1090, 18, 30)
  tank(-100, 1200, 16, 32, 3)
  tank(76, 1310, 12, 42, 2)
  coolingTower(232, 250, 44, 120)
  coolingTower(-214, 640, 48, 130, 1)
  coolingTower(226, 1240, 40, 110)
  stack(150, 830, 96)
  stack(-150, 1110, 84)
  stack(142, 480, 70)
  hall(-196, -104, 150, 110, 30)
  hall(138, 232, 880, 96, 28)
  hall(-204, -112, 960, 100, 26)
  for (const z of [360, 864, 1380]) gantry(z)
  for (const z of [130, 520, 760, 1060, 1340]) panel(-19, z)
  for (const z of [580, 800, 1290]) panel(17, z)

  // Everything above is laid out with the pipe rack on the left. The page keeps its
  // headings on the left and its cards on the right, so the plant is mirrored to put
  // the rack, its busiest part, behind the cards.
  for (const b of balloons) b.x = -b.x
  return { parts, balloons }
}

/** Distance ahead of the camera of something at plant position `z`, taking the loop into account. */
function ahead(z: number, min: number, max: number, travel: number): number | null {
  let d = (((z - travel) % LOOP) + LOOP) % LOOP
  if (d + min > FAR) d -= LOOP
  return d + max < NEAR || d + min > FAR ? null : d
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, travel: number, plant: Plant) {
  ctx.clearRect(0, 0, w, h)
  const focal = 0.9 * Math.max(h, w * 0.6)
  // On a wide window the vanishing point sits right of centre, behind the column
  // that holds the cards and screenshots, which keeps the headings on the left clear.
  const vx = w * (w >= 1024 ? 0.62 : 0.5)
  const vy = h * 0.42
  // The walkway is not dead straight: a slow sway keeps the ride from feeling like a zoom.
  const yaw = 0.06 * Math.sin(travel / 210)
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const eyeX = 5 * Math.sin(travel / 330 + 1)

  ctx.lineWidth = 1
  ctx.strokeStyle = INK
  for (const part of plant.parts) {
    const d = ahead(part.z, part.min, part.max, travel)
    if (d === null) continue
    const fade = 1 - Math.max(0, d + (part.min + part.max) / 2) / (FAR * part.reach)
    if (fade <= 0.02) continue
    ctx.globalAlpha = fade * fade * part.ink
    ctx.beginPath()
    const s = part.segs
    for (let i = 0; i < s.length; i += 6) {
      let ax = s[i]! - eyeX
      let ay = s[i + 1]! - EYE
      let az = s[i + 2]! + d
      let bx = s[i + 3]! - eyeX
      let by = s[i + 4]! - EYE
      let bz = s[i + 5]! + d
      let t = ax * cos - az * sin
      az = ax * sin + az * cos
      ax = t
      t = bx * cos - bz * sin
      bz = bx * sin + bz * cos
      bx = t
      if (az < NEAR && bz < NEAR) continue
      if (az < NEAR) {
        const k = (NEAR - az) / (bz - az)
        ax += (bx - ax) * k
        ay += (by - ay) * k
        az = NEAR
      } else if (bz < NEAR) {
        const k = (NEAR - bz) / (az - bz)
        bx += (ax - bx) * k
        by += (ay - by) * k
        bz = NEAR
      }
      const x1 = vx + (ax * focal) / az
      const y1 = vy - (ay * focal) / az
      const x2 = vx + (bx * focal) / bz
      const y2 = vy - (by * focal) / bz
      if ((x1 < 0 && x2 < 0) || (x1 > w && x2 > w) || (y1 < 0 && y2 < 0) || (y1 > h && y2 > h)) continue
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
    }
    ctx.stroke()
  }

  const project = (x: number, y: number, d: number): [number, number, number] | null => {
    const px = x - eyeX
    const z = px * sin + d * cos
    if (z < NEAR) return null
    return [vx + ((px * cos - d * sin) * focal) / z, vy - ((y - EYE) * focal) / z, focal / z]
  }

  // Signals running down two of the rack's pipes. They move with the scroll, a little faster than the camera.
  ctx.strokeStyle = SIGNAL
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  const pipes: [number, number, number][] = [[49, 21, 0], [46, 28, 95]]
  for (const [x, y, offset] of pipes) {
    for (let n = 0; n < LOOP; n += 180) {
      const d = (((n + offset + travel * 0.6) % LOOP) + LOOP) % LOOP
      if (d < NEAR + 9 || d > FAR) continue
      const a = project(x, y, d)
      const b = project(x, y, d + 8)
      if (!a || !b) continue
      const fade = 1 - d / FAR
      ctx.globalAlpha = fade * fade * 0.85
      ctx.beginPath()
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.stroke()
    }
  }
  ctx.lineCap = 'butt'

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const b of plant.balloons) {
    const d = ahead(b.z, 0, 0, travel)
    if (d === null) continue
    const p = project(b.x, b.y, d)
    if (!p) continue
    const r = Math.min(13, Math.max(2, 2.8 * p[2]))
    if (p[0] < -r || p[0] > w + r || p[1] < -r || p[1] > h + r) continue
    const fade = 1 - d / FAR
    ctx.globalAlpha = fade * fade * 0.9
    ctx.fillStyle = SIGNAL
    ctx.beginPath()
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2)
    ctx.fill()
    if (r >= 7) {
      ctx.fillStyle = '#fff'
      ctx.font = `500 ${Math.round(r)}px 'IBM Plex Mono', Consolas, monospace`
      ctx.fillText(String(b.n), p[0], p[1] + 0.5)
    }
  }
  ctx.globalAlpha = 1
}

/** Starts the backdrop on `canvas`. Returns a function that stops it. */
export function mountBackdrop(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const plant = buildPlant()
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const modest = matchMedia('(max-width: 820px)').matches || (navigator.hardwareConcurrency ?? 8) <= 4

  let width = 0
  let height = 0
  let raf = 0
  let last = 0
  let target = still ? 0 : scrollY * SPEED
  let travel = target

  const paint = () => draw(ctx, width, height, travel, plant)

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h || (w === width && h === height)) return
    width = w
    height = h
    const ratio = Math.min(devicePixelRatio || 1, modest ? 1.25 : 1.75)
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    paint()
  }

  // Ease towards the scroll position, then stop asking for frames.
  const frame = (now: number) => {
    const dt = last ? Math.min(64, Math.max(0, now - last)) / 1000 : 1 / 60
    last = now
    travel += (target - travel) * (1 - Math.exp(-dt * 9))
    if (Math.abs(target - travel) < 0.02) {
      travel = target
      raf = 0
    } else {
      raf = requestAnimationFrame(frame)
    }
    paint()
  }

  const onScroll = () => {
    target = scrollY * SPEED
    if (raf) return
    last = 0
    raf = requestAnimationFrame(frame)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  if (!still) addEventListener('scroll', onScroll, { passive: true })

  return () => {
    observer.disconnect()
    removeEventListener('scroll', onScroll)
    cancelAnimationFrame(raf)
  }
}
