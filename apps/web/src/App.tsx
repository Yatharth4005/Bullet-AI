import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  Database,
  Download,
  FileCode2,
  Globe,
  KeyRound,
  Lock,
  MonitorUp,
  PlayCircle,
  PlugZap,
  Radio,
  ServerOff,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

const DOWNLOAD_URL = import.meta.env.VITE_DOWNLOAD_URL_WIN as string | undefined
const VERSION = import.meta.env.VITE_APP_VERSION as string | undefined

function Logo({ size = 22, mono = false }: { size?: number; mono?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="block">
      <path d="M3 6.5h9.5a5.5 5.5 0 0 1 0 11H3z" fill={mono ? '#fff' : 'var(--brand)'} />
      <path d="M3 6.5h4v11H3z" fill={mono ? '#c7d2ff' : '#0b1640'} opacity={mono ? 0.6 : 0.3} />
      <path d="M19.5 12h2" stroke={mono ? '#fff' : 'var(--brand)'} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function DownloadButton({ className = '' }: { className?: string }) {
  const cls = `inline-flex h-11 items-center justify-center gap-2 rounded-[10px] px-5 text-[15px] font-medium text-white shadow-[0_1px_0_rgb(255_255_255/0.25)_inset,0_6px_16px_-6px_rgb(70_100_240/0.6)] bg-gradient-to-b from-[#6b8bfb] to-[#4d6ef5] ${className}`
  if (!DOWNLOAD_URL) {
    return (
      <span className={`${cls} cursor-default opacity-80`} aria-disabled="true">
        <Download size={17} />
        Windows installer coming soon
      </span>
    )
  }
  return (
    <a className={`${cls} hover:from-[#7896fb] hover:to-[#5a79f6]`} href={DOWNLOAD_URL}>
      <Download size={17} />
      Download for Windows
    </a>
  )
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <div className="text-[13px] font-semibold tracking-[0.08em] text-brand uppercase">{children}</div>
}

function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: string }) {
  return (
    <div className="mx-auto max-w-[720px] text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-[40px] leading-[1.1] font-semibold tracking-[-0.02em] text-balance text-ink max-md:text-[30px]">{title}</h2>
      {sub && <p className="mx-auto mt-4 max-w-[60ch] text-[17px] leading-relaxed text-pretty text-ink-2">{sub}</p>}
    </div>
  )
}

function Shot({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [missing, setMissing] = useState(false)
  if (missing) return <div className={`aspect-[16/10] bg-[#1b1c20] ${className}`} role="img" aria-label={alt} />
  return <img className={`block w-full ${className}`} src={src} alt={alt} loading="lazy" onError={() => setMissing(true)} />
}

/** Small floating UI fragments around the hero, drawn from what the app really shows. */
function HeroLeft() {
  return (
      <div className="pointer-events-none hidden self-end pb-2 xl:block" aria-hidden>
        <div className="rounded-[12px] border border-line bg-white p-3 shadow-[0_8px_24px_-12px_rgb(30_40_90/0.18)]">
          <div className="text-[11px] font-medium text-ink-3">You</div>
          <div className="mt-1 text-[12.5px] leading-snug text-ink">Boiler house overview with steam pressure, drum level and alarms for both boilers</div>
        </div>
        <div className="mt-2 ml-6 flex flex-col gap-1 rounded-[12px] border border-line bg-white/80 p-3 font-mono text-[11px] text-ink-2">
          <span className="flex items-center gap-1.5"><Check size={12} className="text-[#22a06b]" /> Read src/App.tsx</span>
          <span className="flex items-center gap-1.5"><Check size={12} className="text-[#22a06b]" /> Added 6 simulated tags</span>
          <span className="flex items-center gap-1.5"><Check size={12} className="text-[#22a06b]" /> Checked the app</span>
        </div>
      </div>
  )
}

function HeroRight() {
  return (
      <div className="pointer-events-none hidden self-center xl:block" aria-hidden>
        <div className="rounded-[12px] border border-line bg-white p-3 shadow-[0_8px_24px_-12px_rgb(30_40_90/0.18)]">
          <div className="flex items-center justify-between text-[11px] text-ink-3">
            <span className="font-mono">boiler1.steam_pressure</span>
            <span className="size-1.5 rounded-full bg-[#22a06b]" />
          </div>
          <div className="mt-1 text-[22px] font-semibold text-ink tabular-nums">
            10.4 <span className="text-[13px] font-normal text-ink-3">bar</span>
          </div>
          <svg viewBox="0 0 200 36" className="mt-1 h-9 w-full">
            <polyline fill="none" stroke="var(--brand)" strokeWidth="1.6" points="0,24 15,20 30,22 45,14 60,18 75,12 90,16 105,10 120,15 135,9 150,13 165,8 180,12 200,7" />
          </svg>
        </div>
        <div className="mt-2 mr-8 flex items-center gap-2 rounded-[10px] border border-line bg-white/80 px-3 py-2 text-[12px] text-ink">
          <span className="flex size-4 items-center justify-center rounded-full bg-[#fde7e4] text-[10px] font-bold text-[#d9443a]">!</span>
          Drum level low, Boiler 2
        </div>
      </div>
  )
}

const FACTS: { icon: LucideIcon; value: string; label: string }[] = [
  { icon: PlugZap, value: 'MQTT + HTTP', label: 'Live data sources' },
  { icon: Lock, value: 'Read-only', label: 'Never writes to the process' },
  { icon: ServerOff, value: 'On-site', label: 'Served from your network' },
  { icon: MonitorUp, value: 'Windows', label: 'Desktop app, 10 and 11' },
]

const STEPS = [
  {
    title: 'Describe it',
    body: 'Type what you want to see, in your own words and with your own equipment names.',
    sample: '"Boiler house overview with steam pressure, drum level and alarms for both boilers."',
  },
  {
    title: 'Watch it get built',
    body: 'Bullet writes the dashboard while the live preview updates. Ask for changes the way you would ask a colleague.',
    sample: '"Move the alarms to the top and raise the drum level limit to 65%."',
  },
  {
    title: 'Put it on the wall',
    body: 'One click publishes the screen to your plant network. Open the address on any screen.',
    sample: 'http://engineering-pc:4300',
  },
]

const TEMPLATES = [
  { id: 'plant-overview', name: 'Plant overview', body: 'Line status, output, utilities and active alarms on one screen.' },
  { id: 'oee', name: 'OEE dashboard', body: 'Availability, performance and quality, with downtime by reason.' },
  { id: 'energy', name: 'Energy monitor', body: 'Site demand against the contract limit and consumption by area.' },
]

const FAQ: { icon: LucideIcon; q: string; a: string }[] = [
  {
    icon: ShieldCheck,
    q: 'Can a dashboard change anything in my process?',
    a: 'No. Bullet reads values. It has no way to write a setpoint or start a motor, so a dashboard can never change what your process is doing.',
  },
  {
    icon: ServerOff,
    q: 'Where do the dashboards run?',
    a: 'Dashboards are built, stored and served from your own computer. Plant data is not uploaded anywhere to be displayed, and published screens are reached over your plant network.',
  },
  {
    icon: Database,
    q: 'Which data sources can I connect?',
    a: 'An MQTT broker or any HTTP endpoint that returns JSON. A built-in simulator gives realistic signals until your network is ready. OPC UA and Modbus are next.',
  },
  {
    icon: KeyRound,
    q: 'Do I need an AI key?',
    a: 'No. The AI builder works as soon as you open the app. If you have your own Gemini, Groq, OpenRouter or xAI key, add it in Settings to use your own quota.',
  },
  {
    icon: Code2,
    q: 'Can I edit what Bullet builds?',
    a: 'Yes. Every project is a plain React and TypeScript app in a folder on your disk. Edit it in the app, by hand, or take it elsewhere.',
  },
]

function FaqItem({ icon: Icon, q, a }: { icon: LucideIcon; q: string; a: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-[14px] border border-line bg-[#f7f8fb]">
      <button className="flex w-full items-center gap-4 px-6 py-5 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon size={19} className="flex-none text-ink-3" />
        <span className="flex-1 text-[17px] font-medium text-ink">{q}</span>
        <ChevronDown size={18} className={`flex-none text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <p className="px-6 pb-5 pl-[60px] text-[15px] leading-relaxed text-ink-2">{a}</p>}
    </div>
  )
}

function IconBox({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="flex size-14 items-center justify-center rounded-[12px] border border-line bg-white text-ink-2 shadow-[0_2px_6px_-2px_rgb(30_40_90/0.1)]" title={label}>
      <Icon size={22} />
    </div>
  )
}

export function App() {
  return (
    <div className="min-h-screen bg-page pb-6 text-ink">
      {/* Navigation */}
      <header className="sticky top-3 z-30 mx-auto max-w-[1180px] px-4">
        <div className="flex h-16 items-center gap-6 rounded-[16px] border border-line bg-white/90 px-5 shadow-[0_8px_30px_-18px_rgb(30_40_90/0.35)] backdrop-blur">
          <a className="flex items-center gap-2 text-[18px] font-semibold" href="#top">
            <Logo size={24} />
            Bullet AI
          </a>
          <nav className="mx-auto flex gap-8 text-[15px] text-ink-2 max-md:hidden" aria-label="Sections">
            <a className="hover:text-ink" href="#how">How it works</a>
            <a className="hover:text-ink" href="#features">Features</a>
            <a className="hover:text-ink" href="#templates">Templates</a>
            <a className="hover:text-ink" href="#faq">FAQ</a>
          </nav>
          <a className="inline-flex h-10 items-center rounded-[10px] bg-brand px-4 text-[14px] font-medium text-white hover:bg-[#4d6ef5] max-md:ml-auto" href="#download">
            Download
          </a>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="relative mx-auto -mt-16 max-w-[1440px] overflow-hidden bg-gradient-to-b from-white via-white to-[#eef1fd] px-4 pt-40 pb-20">
          <div className="relative mx-auto grid max-w-[1360px] gap-8 xl:grid-cols-[210px_minmax(0,1fr)_210px]">
          <HeroLeft />
          <div className="relative mx-auto max-w-[860px] text-center">
            <Eyebrow>Plant dashboards from plain words</Eyebrow>
            <h1 className="mt-5 text-[68px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance max-md:text-[44px]">
              Describe the screen.
              <br />
              <span className="inline-flex items-center gap-4 max-md:gap-2">
                <span className="inline-flex size-[72px] -rotate-6 items-center justify-center rounded-[18px] bg-gradient-to-br from-[#7b97fc] to-[#4766f0] shadow-[0_12px_28px_-10px_rgb(70_100_240/0.7)] max-md:size-12">
                  <Logo size={40} mono />
                </span>
                Watch it get built.
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-[46ch] text-[19px] leading-relaxed text-ink-2">
              Bullet AI is a desktop app that turns a plain-language description into a live dashboard on your own plant data, and puts it on
              the control-room wall in one click.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <DownloadButton />
              <a className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-line bg-white px-5 text-[15px] font-medium text-ink hover:border-[#c9cdda]" href="#how">
                See how it works
                <PlayCircle size={17} className="text-ink-3" />
              </a>
            </div>
            <p className="mt-4 text-[13px] text-ink-3">Windows 10 and 11, 64-bit{VERSION ? `, version ${VERSION}` : ''}</p>
          </div>
          <HeroRight />
          </div>

          <dl className="relative mx-auto mt-20 grid max-w-[1100px] grid-cols-4 gap-6 max-lg:grid-cols-2">
            {FACTS.map((f) => (
              <div key={f.value} className="flex items-center gap-4">
                <div className="flex size-12 flex-none items-center justify-center rounded-[12px] border border-line bg-white text-brand">
                  <f.icon size={20} />
                </div>
                <div>
                  <dt className="text-[22px] leading-tight font-semibold">{f.value}</dt>
                  <dd className="text-[14px] text-ink-3">{f.label}</dd>
                </div>
              </div>
            ))}
          </dl>
        </section>

        {/* Sheet: product */}
        <section className="sheet">
          <SectionHead
            eyebrow="The workspace"
            title={
              <>
                From a sentence to a screen <span className="text-brand">on the wall</span>
              </>
            }
            sub="Chat with the builder on the left, watch the live preview on the right. The code, the data sources and the build log are one click away."
          />
          <div className="relative mx-auto mt-14 max-w-[1080px]">
            <div className="overflow-hidden rounded-[14px] border border-[#d7dae5] bg-[#1b1c20] shadow-[0_40px_80px_-40px_rgb(30_40_90/0.45)]">
              <Shot src="/shots/workspace.png" alt="Bullet AI building a plant dashboard: the builder chat on the left, the live dashboard on the right" />
            </div>
          </div>
        </section>

        {/* Sheet: features (bento) */}
        <section id="features" className="sheet">
          <SectionHead
            eyebrow="Why Bullet"
            title="Made for the plant floor, not adapted to it"
            sub="Built around how plants run: live signals, calm screens, nothing that can touch the process."
          />
          <div className="mx-auto mt-14 grid max-w-[1080px] grid-cols-3 gap-5 max-lg:grid-cols-1">
            <article className="card col-span-3 grid grid-cols-[1fr_1.1fr] items-center gap-8 max-lg:col-span-1 max-lg:grid-cols-1">
              <div className="flex h-full flex-col justify-between gap-10">
                <h3 className="text-[28px] font-semibold tracking-[-0.01em]">Runs on your live data</h3>
                <p className="max-w-[44ch] text-[16px] leading-relaxed text-ink-2">
                  Connect an MQTT broker or any HTTP endpoint that returns JSON and your signals show up as tags, ready to use. OPC UA and Modbus
                  are next.
                </p>
              </div>
              <div className="grid grid-cols-5 grid-rows-3 place-items-center gap-y-4 rounded-[14px] bg-[linear-gradient(to_right,#eef0f6_1px,transparent_1px),linear-gradient(to_bottom,#eef0f6_1px,transparent_1px)] bg-[size:20%_33.33%] py-4">
                <div className="col-start-2"><IconBox icon={Radio} label="MQTT" /></div>
                <div className="col-start-4"><IconBox icon={Globe} label="HTTP" /></div>
                <div className="col-start-1 row-start-2"><IconBox icon={Activity} label="Simulator" /></div>
                <div className="col-start-3 row-start-2 flex flex-col items-center gap-2">
                  <div className="flex size-[76px] items-center justify-center rounded-[18px] bg-gradient-to-br from-[#7b97fc] to-[#4766f0] shadow-[0_14px_30px_-10px_rgb(70_100_240/0.7)]">
                    <Logo size={40} mono />
                  </div>
                  <span className="rounded-full bg-[#14172a] px-2.5 py-0.5 text-[11px] text-white">Tag gateway</span>
                </div>
                <div className="col-start-5 row-start-2"><IconBox icon={MonitorUp} label="Wall screens" /></div>
                <div className="col-start-2 row-start-3"><IconBox icon={Database} label="Historian" /></div>
                <div className="col-start-4 row-start-3"><IconBox icon={FileCode2} label="Your app" /></div>
              </div>
            </article>

            <article className="card flex flex-col">
              <div className="rounded-[12px] border border-line bg-white p-4 shadow-[0_8px_20px_-14px_rgb(30_40_90/0.3)]">
                <div className="flex items-center justify-between text-[13px] font-medium">
                  Simulated signals
                  <span className="size-2 rounded-full bg-[#22a06b]" />
                </div>
                {[
                  ['line1.rate', '119', 'units/min'],
                  ['chiller.load', '72.4', '%'],
                  ['air.header_pressure', '6.8', 'bar'],
                ].map(([t, v, u]) => (
                  <div key={t} className="mt-2.5 flex items-baseline justify-between border-t border-line pt-2.5 text-[12.5px]">
                    <span className="font-mono text-ink-2">{t}</span>
                    <span className="font-medium tabular-nums">
                      {v} <span className="font-normal text-ink-3">{u}</span>
                    </span>
                  </div>
                ))}
              </div>
              <h3 className="mt-8 text-[22px] leading-snug font-semibold">Alive before you connect anything</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">A built-in simulator produces realistic signals, so you can design and demo a screen today.</p>
            </article>

            <article className="card flex flex-col">
              <div className="rounded-[12px] border border-line bg-white p-4 shadow-[0_8px_20px_-14px_rgb(30_40_90/0.3)]">
                <div className="flex items-center gap-2.5 text-[13px]">
                  <span className="flex size-8 items-center justify-center rounded-[8px] border border-line text-brand"><Lock size={15} /></span>
                  <div>
                    <div className="font-medium">Write setpoint</div>
                    <div className="text-[12px] text-ink-3">Not available in Bullet</div>
                  </div>
                </div>
                <div className="mt-3 flex gap-1.5 text-[11px]">
                  <span className="rounded-[6px] border border-line px-2 py-0.5 text-ink-2">Read values</span>
                  <span className="rounded-[6px] border border-line px-2 py-0.5 text-ink-2">Show trends</span>
                  <span className="rounded-[6px] border border-brand/40 px-2 py-0.5 text-brand">Raise alarms</span>
                </div>
              </div>
              <h3 className="mt-8 text-[22px] leading-snug font-semibold">Read-only by design</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">A dashboard can never change what your process is doing.</p>
            </article>

            <article className="card flex flex-col">
              <div className="rounded-[12px] border border-line bg-white p-4 shadow-[0_8px_20px_-14px_rgb(30_40_90/0.3)]">
                {[
                  ['Line 1, Filling', 'Running', 'bg-[#22a06b]'],
                  ['Line 2, Packaging', 'Running', 'bg-[#22a06b]'],
                  ['Line 3, Palletizing', 'Fault', 'bg-[#d9443a]'],
                ].map(([n, s, c]) => (
                  <div key={n} className="flex items-center justify-between border-b border-line py-2 text-[12.5px] last:border-0">
                    <span>{n}</span>
                    <span className="flex items-center gap-1.5 text-ink-2">
                      <span className={`size-2 rounded-full ${c}`} />
                      {s}
                    </span>
                  </div>
                ))}
              </div>
              <h3 className="mt-8 text-[22px] leading-snug font-semibold">Built for control rooms</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">Calm and grey in normal running. Color only when something is out of range, always with a label.</p>
            </article>
          </div>
        </section>

        {/* Sheet: how it works */}
        <section id="how" className="sheet">
          <SectionHead eyebrow="How it works" title="Three steps, no developers" />
          <ol className="mx-auto mt-14 grid max-w-[1080px] grid-cols-3 gap-5 max-lg:grid-cols-1">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card flex flex-col">
                <span className="flex size-9 items-center justify-center rounded-[10px] bg-[#eef1fe] text-[15px] font-semibold text-brand">{i + 1}</span>
                <h3 className="mt-6 text-[22px] font-semibold">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                <p className="mt-auto rounded-[10px] border border-line bg-white px-4 py-3 pt-3 font-mono text-[12.5px] leading-relaxed text-ink-2 [margin-top:24px]">{s.sample}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Sheet: templates */}
        <section id="templates" className="sheet">
          <SectionHead eyebrow="Templates" title="Start from a screen that already works" sub="Each template opens with moving data. Change it by asking, then point it at your own tags." />
          <div className="mx-auto mt-14 grid max-w-[1080px] grid-cols-3 gap-5 max-lg:grid-cols-1">
            {TEMPLATES.map((t) => (
              <figure key={t.id} className="overflow-hidden rounded-[18px] border border-line bg-[#f7f8fb]">
                <div className="overflow-hidden border-b border-line">
                  <Shot src={`/shots/template-${t.id}.png`} alt={`${t.name} template`} />
                </div>
                <figcaption className="p-6">
                  <h3 className="text-[18px] font-semibold">{t.name}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-2">{t.body}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Sheet: download */}
        <section id="download" className="sheet">
          <SectionHead
            eyebrow="Download"
            title="Get Bullet AI for your desktop"
            sub="Install it on the engineering PC or any Windows machine on the plant network. The AI builder works as soon as you open the app."
          />
          <div className="mx-auto mt-14 grid max-w-[920px] grid-cols-2 items-end gap-6 max-md:grid-cols-1">
            <div className="rounded-[18px] border border-line bg-white p-8">
              <div className="flex items-center gap-3">
                <KeyRound size={20} className="text-ink-2" />
                <h3 className="text-[20px] font-semibold">Your own AI key</h3>
              </div>
              <p className="mt-2 text-[14.5px] text-ink-2">Optional. Use your own quota instead of the built-in one.</p>
              <ul className="mt-6 flex flex-col gap-3 border-t border-line pt-6 text-[15px]">
                {['Gemini, Groq, OpenRouter or xAI', 'Added in the app settings', 'Stored on your computer'].map((x) => (
                  <li key={x} className="flex items-center gap-3">
                    <Check size={17} className="text-ink-3" />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
            <div className="overflow-hidden rounded-[18px] border border-brand/60 bg-white">
              <div className="bg-gradient-to-r from-[#5b7cfa] to-[#7b97fc] py-2 text-center text-[12px] font-semibold tracking-[0.08em] text-white uppercase">
                Windows installer
              </div>
              <div className="p-8">
                <div className="flex items-center gap-3">
                  <MonitorUp size={20} className="text-brand" />
                  <h3 className="text-[20px] font-semibold">Bullet AI desktop</h3>
                </div>
                <p className="mt-2 text-[14.5px] text-ink-2">Everything you need to build and publish screens.</p>
                <ul className="mt-6 flex flex-col gap-3 border-t border-line pt-6 text-[15px]">
                  {['Windows 10 or 11, 64-bit', 'Internet access to build, no API key needed', 'Any modern browser to view published screens'].map((x) => (
                    <li key={x} className="flex items-center gap-3">
                      <Check size={17} className="text-brand" />
                      {x}
                    </li>
                  ))}
                </ul>
                <DownloadButton className="mt-8 w-full" />
              </div>
            </div>
          </div>
        </section>

        {/* Sheet: FAQ */}
        <section id="faq" className="sheet">
          <SectionHead eyebrow="FAQ" title="Questions plant teams ask" />
          <div className="mx-auto mt-12 flex max-w-[860px] flex-col gap-4">
            {FAQ.map((f) => (
              <FaqItem key={f.q} {...f} />
            ))}
            <div className="mt-2 flex items-center gap-6 rounded-[14px] bg-[#0b0d1f] px-7 py-6 text-white max-md:flex-col max-md:items-start">
              <div className="flex-1">
                <div className="text-[17px] font-semibold">Ready to build your first screen?</div>
                <div className="mt-1 text-[14.5px] text-[#a9aecb]">Describe it, watch it get built, put it on the wall.</div>
              </div>
              <a className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-brand px-5 text-[15px] font-medium hover:bg-[#4d6ef5]" href="#download">
                Get Bullet AI
                <ArrowRight size={16} />
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto mt-8 flex max-w-[1180px] items-center justify-between px-6 text-[14px] text-ink-3">
        <span className="flex items-center gap-2 font-medium text-ink">
          <Logo size={18} />
          Bullet AI
        </span>
        <span>© {new Date().getFullYear()} Bullet AI</span>
      </footer>
    </div>
  )
}
