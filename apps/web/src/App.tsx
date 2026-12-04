import { ArrowDown, Check, Download, Minus, Pause, Play, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

const DOWNLOAD_URL = import.meta.env.VITE_DOWNLOAD_URL_WIN as string | undefined
const VERSION = import.meta.env.VITE_APP_VERSION as string | undefined

function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="block">
      <path d="M3 6.5h9.5a5.5 5.5 0 0 1 0 11H3z" fill="var(--signal)" />
      <path d="M3 6.5h4v11H3z" fill="#1b0e06" opacity="0.3" />
      <path d="M19.5 12h2" stroke="var(--signal)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function DownloadButton({ className = '' }: { className?: string }) {
  if (!DOWNLOAD_URL) {
    return (
      <span className={`btn btn-off ${className}`} aria-disabled="true">
        Windows installer coming soon
      </span>
    )
  }
  return (
    <a className={`btn btn-ink ${className}`} href={DOWNLOAD_URL}>
      <Download size={17} strokeWidth={1.75} />
      Download for Windows
    </a>
  )
}

function Shot({ src, alt, className = '', eager = false }: { src: string; alt: string; className?: string; eager?: boolean }) {
  const [missing, setMissing] = useState(false)
  if (missing) return <div className={`aspect-[16/10] bg-panel ${className}`} role="img" aria-label={alt} />
  return (
    <img
      className={`block w-full ${className}`}
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      onError={() => setMissing(true)}
    />
  )
}

/**
 * The wireframe plant behind the page. Its code is fetched after the page has
 * drawn, so it costs the first paint nothing; the canvas then fades in.
 */
function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let stop: (() => void) | undefined
    let cancelled = false
    const start = () => {
      void import('./backdrop').then(({ mountBackdrop }) => {
        const canvas = ref.current
        if (cancelled || !canvas) return
        stop = mountBackdrop(canvas)
        canvas.dataset.ready = ''
      })
    }
    const idle = 'requestIdleCallback' in window
    const handle = idle ? requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 300)
    return () => {
      cancelled = true
      if (idle) cancelIdleCallback(handle)
      else clearTimeout(handle)
      stop?.()
    }
  }, [])
  return <canvas ref={ref} className="backdrop" aria-hidden />
}

/** Picks the smaller file for small screens. Both are the same 31 second loop. */
const demoSource = () => (innerWidth * Math.min(devicePixelRatio || 1, 2) >= 1400 ? '/demo/bullet-ai-demo-900.mp4' : '/demo/bullet-ai-demo-720.mp4')

/**
 * The demo reel. It sits small under the hero, grows as the page is scrolled until
 * it fills the window with a margin around it, holds there, then scrolls away.
 * The video file is not requested until the page has finished loading.
 */
function DemoReel() {
  const section = useRef<HTMLElement>(null)
  const pin = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stopped = useRef(false) // the visitor pressed pause, so scrolling must not restart it
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const sec = section.current
    const el = frame.current
    const vid = video.current
    if (!sec || !el || !vid) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) stopped.current = true
    vid.muted = true

    let visible = false
    const sync = () => {
      if (!visible || document.readyState !== 'complete') return vid.pause()
      if (!vid.getAttribute('src')) vid.src = demoSource()
      if (!stopped.current) vid.play().catch(() => {})
    }
    const watcher = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      sync()
    })
    watcher.observe(sec)
    addEventListener('load', sync)

    let raf = 0
    let from = 1
    let pinTop = 76
    let applied = ''
    const update = () => {
      raf = 0
      const span = innerHeight - pinTop
      const p = span > 0 ? Math.min(1, Math.max(0, (innerHeight - sec.getBoundingClientRect().top) / span)) : 1
      const next = `scale(${(from + (1 - from) * (1 - (1 - p) * (1 - p))).toFixed(4)})`
      if (next === applied) return
      applied = next
      el.style.transform = next
    }
    const onScroll = () => {
      raf ||= requestAnimationFrame(update)
    }
    const measure = () => {
      from = parseFloat(getComputedStyle(sec).getPropertyValue('--demo-from')) || 1
      pinTop = (pin.current && parseFloat(getComputedStyle(pin.current).top)) || 76
      update()
    }
    if (!reduce) {
      measure()
      addEventListener('scroll', onScroll, { passive: true })
      addEventListener('resize', measure)
    }
    return () => {
      watcher.disconnect()
      removeEventListener('load', sync)
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', measure)
      cancelAnimationFrame(raf)
    }
  }, [])

  const toggle = () => {
    const vid = video.current
    if (!vid) return
    if (!vid.paused) {
      stopped.current = true
      vid.pause()
      return
    }
    stopped.current = false
    if (!vid.getAttribute('src')) vid.src = demoSource()
    vid.play().catch(() => {})
  }

  return (
    <section ref={section} className="demo" aria-label="Product demo">
      <div ref={pin} className="demo-pin">
        <div ref={frame} className="demo-frame">
          <video
            ref={video}
            className="demo-video"
            poster="/demo/poster.webp"
            muted
            loop
            playsInline
            preload="none"
            aria-label="Bullet AI demo: a dashboard is described, built, opened in the code editor and published"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          <div className="mt-3 flex items-center justify-between gap-4">
            <p className="tag text-ink-3 uppercase">Demo, 30 seconds, no sound</p>
            <button type="button" className="tag flex items-center gap-2 text-ink-2 uppercase hover:text-ink" onClick={toggle}>
              {playing ? <Pause size={13} strokeWidth={2} /> : <Play size={13} strokeWidth={2} />}
              {playing ? 'Pause' : 'Play'}
            </button>
          </div>
        </div>
      </div>
      <div className="demo-hold" aria-hidden />
    </section>
  )
}

/** Section laid out like a drawing sheet: heading in the left margin, content on the right. */
function Section({ id, title, lead, children }: { id?: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} className="wrap">
      <div className="ruled grid grid-cols-12 gap-x-8 gap-y-8 pt-8 pb-28 max-lg:pb-20">
        <div className="col-span-4 max-lg:col-span-12">
          <h2 className="max-w-[16ch] text-[34px] leading-[1.08] font-semibold tracking-[-0.015em] max-md:text-[28px]">{title}</h2>
          {lead && <p className="mt-4 max-w-[38ch] text-[16px] text-ink-2">{lead}</p>}
        </div>
        <div className="col-span-8 max-lg:col-span-12">{children}</div>
      </div>
    </section>
  )
}

/** Where each callout balloon sits on the workspace screenshot, in percent. */
const CALLOUTS = [
  { n: 1, left: '27%', top: '8.4%', title: 'Builder', body: 'Say what the screen should show, in your own words.' },
  { n: 2, left: '52.5%', top: '19.6%', title: 'Live preview', body: 'The dashboard runs on live or simulated tags while it is built.' },
  { n: 3, left: '80%', top: '2.8%', title: 'Publish', body: 'One click serves the screen to your plant network.' },
]

const TITLE_BLOCK = [
  ['Data sources', 'MQTT, HTTP JSON'],
  ['Process access', 'Read-only'],
  ['Runs on', 'Your PC and network'],
  ['Platform', 'Windows 10 and 11'],
  ['You keep', 'A React project on disk'],
]

const STEPS = [
  {
    title: 'Describe it',
    body: 'Type what you want to see, with your own equipment names.',
    label: 'You type',
    sample: <>Boiler house overview with steam pressure, drum level and alarms for both boilers.</>,
  },
  {
    title: 'Watch it get built',
    body: 'Bullet writes the dashboard while the preview updates. Ask for changes the way you would ask a colleague.',
    label: 'Bullet reports',
    sample: (
      <span className="flex flex-col gap-1">
        {['Read src/App.tsx', 'Added 6 simulated tags', 'Checked the app'].map((l) => (
          <span key={l} className="flex items-center gap-2">
            <Check size={13} strokeWidth={2} className="flex-none text-ink-3" />
            {l}
          </span>
        ))}
      </span>
    ),
  },
  {
    title: 'Put it on the wall',
    body: 'Publish, then open the address on any screen on the plant network.',
    label: 'Anyone on the network opens',
    sample: <>http://engineering-pc:4300</>,
  },
]

const TEMPLATES = [
  { id: 'plant-overview', name: 'Plant overview', body: 'Line status, output, utilities and active alarms on one screen.' },
  { id: 'oee', name: 'OEE dashboard', body: 'Availability, performance and quality, with downtime by reason.' },
  { id: 'energy', name: 'Energy monitor', body: 'Site demand against the contract limit and consumption by area.' },
]

const REQUIREMENTS = [
  ['System', 'Windows 10 or 11, 64-bit'],
  ['To build', 'Internet access. No API key needed.'],
  ['To view', 'Any modern browser on the plant network'],
  ['Own AI key', 'Optional: Gemini, Groq, OpenRouter or xAI, added in Settings'],
]

const FAQ = [
  {
    q: 'Can a dashboard change anything in my process?',
    a: 'No. Bullet reads values. It has no way to write a setpoint or start a motor, so a dashboard can never change what your process is doing.',
  },
  {
    q: 'Where do the dashboards run?',
    a: 'Dashboards are built, stored and served from your own computer. Plant data is not uploaded anywhere to be displayed, and published screens are reached over your plant network.',
  },
  {
    q: 'Which data sources can I connect?',
    a: 'An MQTT broker or any HTTP endpoint that returns JSON. A built-in simulator gives realistic signals until your network is ready. OPC UA and Modbus are next.',
  },
  {
    q: 'Do I need an AI key?',
    a: 'No. The AI builder works as soon as you open the app. If you have your own Gemini, Groq, OpenRouter or xAI key, add it in Settings to use your own quota.',
  },
  {
    q: 'Can I edit what Bullet builds?',
    a: 'Yes. Every project is a plain React and TypeScript app in a folder on your disk. Edit it in the app, by hand, or take it elsewhere.',
  },
]

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-rule">
      <button className="flex w-full items-center gap-6 py-5 text-left [div:first-child>&]:pt-0" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex-1 text-[18px] font-medium">{q}</span>
        {open ? <Minus size={18} strokeWidth={1.5} className="flex-none text-ink-3" /> : <Plus size={18} strokeWidth={1.5} className="flex-none text-ink-3" />}
      </button>
      {open && <p className="max-w-[62ch] pb-6 text-[16px] text-ink-2">{a}</p>}
    </div>
  )
}

/** One row of the dark "for the plant" panel: the claim on the left, proof drawn as real UI on the right. */
function SpecRow({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-12 items-center gap-x-8 gap-y-5 border-t border-panel-rule py-9 first:border-0 first:pt-0 last:pb-0">
      <div className="col-span-5 max-lg:col-span-12">
        <h3 className="text-[21px] leading-snug font-semibold text-panel-ink">{title}</h3>
        <p className="mt-2 max-w-[40ch] text-[15.5px] text-panel-ink-2">{body}</p>
      </div>
      <div className="col-span-7 max-lg:col-span-12">{children}</div>
    </div>
  )
}

const TAGS = [
  ['boiler1.steam_pressure', '10.4', 'bar'],
  ['line1.rate', '119', 'units/min'],
  ['air.header_pressure', '6.8', 'bar'],
]

const ACCESS: [string, boolean][] = [
  ['Read values', true],
  ['Show trends', true],
  ['Raise alarms', true],
  ['Write a setpoint', false],
]

const LINES: [string, string, boolean][] = [
  ['Line 1, Filling', 'Running', true],
  ['Line 2, Packaging', 'Running', true],
  ['Line 3, Palletizing', 'Fault', false],
]

export function App() {
  return (
    <div className="relative isolate min-h-screen overflow-x-clip">
      <Backdrop />
      <header className="sticky top-0 z-30 border-b border-rule bg-paper">
        <div className="wrap flex h-[60px] items-center gap-10">
          <a className="flex items-center gap-2.5 font-display text-[17px] font-semibold [font-stretch:112%]" href="#top">
            <Logo size={22} />
            Bullet AI
          </a>
          <nav className="flex gap-7 text-[15px] text-ink-2 max-md:hidden" aria-label="Sections">
            <a className="hover:text-ink" href="#how">How it works</a>
            <a className="hover:text-ink" href="#plant">For the plant</a>
            <a className="hover:text-ink" href="#templates">Templates</a>
            <a className="hover:text-ink" href="#faq">Questions</a>
          </nav>
          <a className="btn btn-ink ml-auto h-9 px-4 text-[14px]" href="#download">
            Download
          </a>
        </div>
      </header>

      <main id="top">
        {/* Hero: the claim on the left, the real workspace on the right, annotated like a drawing. */}
        <section className="wrap">
          <div className="grid grid-cols-12 items-start gap-x-8 gap-y-12 pt-20 pb-12 max-lg:pt-14">
            <div className="col-span-5 max-lg:col-span-12">
              <h1 className="text-[58px] leading-[1.02] font-semibold tracking-[-0.02em] max-xl:text-[48px] max-md:text-[38px]">
                Describe the screen. Watch it get built.
              </h1>
              <p className="mt-6 max-w-[42ch] text-[18px] text-ink-2">
                Bullet AI is a desktop app that turns a plain-language description into a live dashboard on your own plant data, and puts it
                on the control-room wall in one click.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                <DownloadButton />
                <a className="link inline-flex items-center gap-2 text-[15px] font-medium" href="#how">
                  See how it works
                  <ArrowDown size={15} strokeWidth={1.75} />
                </a>
              </div>
              <p className="tag mt-5 text-ink-3">Windows 10 and 11, 64-bit{VERSION ? `, version ${VERSION}` : ''}</p>

              <ol className="mt-14 flex flex-col gap-4 border-t border-rule pt-6">
                {CALLOUTS.map((c) => (
                  <li key={c.n} className="flex gap-3.5">
                    <span className="balloon mt-0.5">{c.n}</span>
                    <p className="text-[15px] text-ink-2">
                      <span className="font-medium text-ink">{c.title}.</span> {c.body}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="col-span-7 max-lg:col-span-12">
              <figure className="relative lg:-mr-[22%]">
                <div className="overflow-hidden rounded-[8px] border border-ink bg-panel">
                  {/* workspace.webp is a lossless copy of workspace.png, about a fifth smaller. It is the first thing drawn, so it is not lazy. */}
                  <Shot
                    src="/shots/workspace.webp"
                    alt="The Bullet AI workspace: the builder on the left, the live plant dashboard on the right"
                    eager
                  />
                </div>
                {CALLOUTS.map((c) => (
                  <span key={c.n} className="balloon absolute -translate-x-1/2 -translate-y-1/2 ring-2 ring-panel" style={{ left: c.left, top: c.top }} aria-hidden>
                    {c.n}
                  </span>
                ))}
              </figure>
            </div>
          </div>
        </section>

        {/* Straight under the hero, so the top of the reel shows on the first screen. */}
        <DemoReel />

        <section className="wrap">
          <div className="h-14 max-lg:h-10" />
          {/* Title block, as in the corner of an engineering drawing. */}
          <dl className="grid grid-cols-5 border border-ink bg-paper max-lg:grid-cols-2">
            {TITLE_BLOCK.map(([k, v]) => (
              <div
                key={k}
                className="border-l border-ink px-4 py-3.5 first:border-l-0 max-lg:border-t max-lg:border-l-0 max-lg:[&:nth-child(-n+2)]:border-t-0 max-lg:[&:nth-child(even)]:border-l max-lg:last:col-span-2 max-lg:last:text-center"
              >
                <dt className="tag text-ink-3 uppercase">{k}</dt>
                <dd className="mt-1 text-[15.5px] font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="h-24 max-lg:h-16" />
        </section>

        <Section id="how" title="From a sentence to a screen on the wall" lead="Three steps, and none of them needs a developer.">
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-8 gap-x-8 gap-y-4 border-b border-rule py-8 first:pt-0 last:border-0 last:pb-0">
                <div className="col-span-4 flex gap-4 max-md:col-span-8">
                  <span className="balloon mt-1">{i + 1}</span>
                  <div>
                    <h3 className="text-[21px] leading-snug font-semibold">{s.title}</h3>
                    <p className="mt-2 max-w-[36ch] text-[15.5px] text-ink-2">{s.body}</p>
                  </div>
                </div>
                <div className="col-span-4 max-md:col-span-8">
                  <div className="tag text-ink-3 uppercase">{s.label}</div>
                  <div className="mt-2 rounded-[3px] border border-rule bg-sheet px-4 py-3.5 font-mono text-[13.5px] leading-relaxed text-ink">{s.sample}</div>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        {/* Dark panel: the page steps into the control room. */}
        <section id="plant" className="bg-panel">
          <div className="wrap py-24 max-lg:py-16">
            <h2 className="max-w-[20ch] text-[34px] leading-[1.08] font-semibold tracking-[-0.015em] text-panel-ink max-md:text-[28px]">
              Made for the plant floor, not adapted to it
            </h2>
            <div className="mt-14">
              <SpecRow
                title="Runs on your live data"
                body="Connect an MQTT broker or any HTTP endpoint that returns JSON and your signals show up as tags, ready to use. OPC UA and Modbus are next."
              >
                <table className="w-full border-collapse font-mono text-[13.5px]">
                  <tbody>
                    {TAGS.map(([t, v, u]) => (
                      <tr key={t} className="border-b border-panel-rule last:border-0">
                        <td className="py-2.5 text-panel-ink-2">{t}</td>
                        <td className="py-2.5 text-right text-panel-ink tabular-nums">{v}</td>
                        <td className="w-[92px] py-2.5 pl-3 text-panel-ink-2">{u}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </SpecRow>

              <SpecRow title="Alive before you connect anything" body="A built-in simulator produces realistic signals, so you can design and demo a screen today.">
                <div className="flex items-end gap-6">
                  <div>
                    <div className="tag text-panel-ink-2">chiller.load (simulated)</div>
                    <div className="mt-1 text-[30px] leading-none font-semibold text-panel-ink tabular-nums">
                      72.4<span className="ml-1.5 text-[15px] font-normal text-panel-ink-2">%</span>
                    </div>
                  </div>
                  <svg viewBox="0 0 320 56" className="h-14 min-w-0 flex-1" preserveAspectRatio="none" role="img" aria-label="Trend of the simulated chiller load">
                    <polyline
                      fill="none"
                      stroke="var(--panel-ink)"
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      points="0,38 16,34 32,36 48,28 64,31 80,24 96,29 112,22 128,27 144,19 160,25 176,21 192,30 208,26 224,18 240,23 256,16 272,22 288,14 304,19 320,12"
                    />
                  </svg>
                </div>
              </SpecRow>

              <SpecRow title="Read-only by design" body="A dashboard can never change what your process is doing.">
                <ul className="flex flex-col font-mono text-[13.5px]">
                  {ACCESS.map(([label, allowed]) => (
                    <li key={label} className="flex items-center justify-between border-b border-panel-rule py-2.5 last:border-0">
                      <span className={allowed ? 'text-panel-ink' : 'text-panel-ink-2 line-through'}>{label}</span>
                      {allowed ? (
                        <span className="flex items-center gap-2 text-panel-ink-2">
                          <Check size={14} strokeWidth={2} className="text-ok" /> Allowed
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 text-panel-ink-2">
                          <X size={14} strokeWidth={2} className="text-alarm" /> Not possible
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </SpecRow>

              <SpecRow title="Built for control rooms" body="Calm and grey in normal running. Colour only when something is out of range, always with a label.">
                <ul className="flex flex-col text-[15px]">
                  {LINES.map(([name, state, ok]) => (
                    <li key={name} className="flex items-center justify-between border-b border-panel-rule py-2.5 last:border-0">
                      <span className="text-panel-ink">{name}</span>
                      <span className={`flex items-center gap-2 ${ok ? 'text-panel-ink-2' : 'font-medium text-alarm'}`}>
                        <span className={`size-2 ${ok ? 'rounded-full bg-ok' : 'bg-alarm'}`} />
                        {state}
                      </span>
                    </li>
                  ))}
                </ul>
              </SpecRow>
            </div>
          </div>
        </section>

        <div className="h-20 max-lg:h-14" />

        <Section id="templates" title="Start from a screen that already works" lead="Each template opens with moving data. Change it by asking, then point it at your own tags.">
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 max-md:grid-cols-1">
            {TEMPLATES.map((t, i) => (
              <figure key={t.id} className={i === 0 ? 'col-span-2 max-md:col-span-1' : ''}>
                <div className="overflow-hidden rounded-[8px] border border-ink bg-panel">
                  <Shot src={`/shots/template-${t.id}.png`} alt={`${t.name} template`} className={i === 0 ? 'aspect-[16/8] object-cover object-top' : ''} />
                </div>
                <figcaption className={`mt-4 ${i === 0 ? 'flex items-baseline gap-4 max-md:block' : ''}`}>
                  <h3 className="flex-none text-[18px] font-semibold">{t.name}</h3>
                  <p className="text-[15px] text-ink-2">{t.body}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </Section>

        <Section
          id="download"
          title="Get Bullet AI for Windows"
          lead="Install it on the engineering PC or any Windows machine on the plant network. The builder works as soon as you open the app."
        >
          <div className="rounded-[8px] border border-ink bg-sheet">
            <dl>
              {REQUIREMENTS.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_1fr] gap-4 border-b border-rule px-6 py-4 max-md:grid-cols-1 max-md:gap-1">
                  <dt className="tag pt-0.5 text-ink-3 uppercase">{k}</dt>
                  <dd className="text-[15.5px]">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-5">
              <DownloadButton />
              {VERSION && <span className="tag text-ink-3">Version {VERSION}</span>}
            </div>
          </div>
        </Section>

        <Section id="faq" title="Questions plant teams ask">
          <div>
            {FAQ.map((f) => (
              <FaqItem key={f.q} {...f} />
            ))}
          </div>
        </Section>
      </main>

      <footer className="wrap">
        <div className="ruled flex items-center justify-between py-7 text-[14px] text-ink-3">
          <span className="flex items-center gap-2 font-medium text-ink">
            <Logo size={18} />
            Bullet AI
          </span>
          <span>© {new Date().getFullYear()} Bullet AI</span>
        </div>
      </footer>
    </div>
  )
}
