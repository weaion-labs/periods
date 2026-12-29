import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { formatCount, formatDayTime, formatRelativeTime } from '../lib/format'
import type { Attacker } from '../types/periods'

const DOOR: Record<string, string> = {
  ssh: 'SSH',
  fake_ssh: 'Fake SSH port',
  web: 'Sites',
  key: 'Fake key',
  login: 'Got in',
}

const DID: Record<string, string> = {
  ssh: 'Tried SSH',
  fake_ssh: 'Touched the fake SSH port',
  web: 'Scanned sites',
  key: 'Used a fake key',
  login: 'Logged in over SSH',
}

const SHOWN = 10

const MOOD = 'Grumpy Sneaky Sleepy Clumsy Hungry Nosy Soggy Dizzy Rusty Smelly Bored Lost Greedy Wobbly Cranky Itchy Noisy Lazy Fuzzy Sweaty Confused Dusty Jumpy Moldy'.split(' ')
const BEAST = 'Goblin Raccoon Pigeon Gremlin Toad Weasel Troll Seagull Possum Hamster Imp Crab Ferret Badger Goose Newt Mole Vulture Ogre Moth Leech Donkey Magpie Slug'.split(' ')

/** The same address always gets the same silly name. */
function nickname(ip: string) {
  let h = 2166136261
  for (let i = 0; i < ip.length; i++) h = Math.imul(h ^ ip.charCodeAt(i), 16777619) >>> 0
  return `${MOOD[h % MOOD.length]} ${BEAST[Math.floor(h / 4096) % BEAST.length]}`
}

/** Addresses that did more than knock on one door. Everyone else is only a number. */
export function AttackersCard({ list }: { list: Attacker[] }) {
  const [all, setAll] = useState(false)
  const [openIp, setOpenIp] = useState<string | null>(null)
  const rows = all ? list : list.slice(0, SHOWN)
  return (
    <section className="rule shadow-hard bg-[var(--paper-bright)]" aria-label="Attackers">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
        <h3 className="font-display text-[13px]">Attackers</h3>
        {list.length > SHOWN && (
          <button type="button" onClick={() => setAll((v) => !v)} className="btn !py-1 !px-2.5 !text-[11.5px]">
            {all ? `Top ${SHOWN}` : `All ${list.length}`}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-[var(--ink-3)]">
          Nobody yet. An address shows up here when it tries more than one way in or uses a fake key.
        </p>
      ) : (
        <div className="divide-y divide-[var(--rule-soft)]">
          {rows.map((a) => (
            <Row key={a.ip} a={a} open={openIp === a.ip} onToggle={() => setOpenIp((v) => (v === a.ip ? null : a.ip))} />
          ))}
        </div>
      )}
    </section>
  )
}

function Row({ a, open, onToggle }: { a: Attacker; open: boolean; onToggle: () => void }) {
  const hot = a.got_in || a.fake_keys > 0
  const ago = formatRelativeTime(a.last_seen)
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-start gap-3 px-5 py-3 text-left cursor-pointer hover:bg-[var(--paper-dim)]"
      >
        <span className="seed mt-1" style={{ backgroundColor: hot ? 'var(--seed-tangerine)' : 'var(--seed-sun)' }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold">
            {nickname(a.ip)} <span className="font-mono-tech text-[12px] font-normal text-[var(--ink-3)] break-all">{a.ip}</span>
          </span>
          <span className="flex flex-wrap gap-1.5 mt-1.5">
            {a.doors.map((d) => (
              <span
                key={d}
                className={`px-1.5 py-0.5 text-[11px] font-semibold ${
                  d === 'key' || d === 'login' ? 'bg-[var(--tangerine)] text-[var(--on-accent)]' : 'bg-[var(--paper-dim)] text-[var(--ink-2)]'
                }`}
              >
                {DOOR[d] ?? d}
              </span>
            ))}
            {a.known && <span className="px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-3)]">You logged in from here before</span>}
          </span>
        </span>
        <span className="shrink-0 text-right font-mono-tech text-[11px] text-[var(--ink-3)]">
          <span className="block">{ago === 'Now' ? 'Now' : `${ago} ago`}</span>
          <span className="block mt-1">{a.tries === 1 ? '1 try' : `${formatCount(a.tries)} tries`}</span>
        </span>
      </button>
      {open && <Steps ip={a.ip} stamp={a.last_seen} />}
    </div>
  )
}

function Steps({ ip, stamp }: { ip: string; stamp: string }) {
  const [data, setData] = useState<Attacker | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let on = true
    api.getAttacker(ip).then(
      (d) => on && setData(d),
      () => on && setFailed(true),
    )
    return () => {
      on = false
    }
  }, [ip, stamp])
  if (!data) return <p className="px-5 pb-4 pl-[42px] text-[12.5px] text-[var(--ink-3)]">{failed ? 'Could not load this one.' : 'Loading...'}</p>
  return (
    <ol className="px-5 pt-2.5 pb-4 pl-[42px] space-y-2.5 text-[12.5px]">
      {data.steps.map((s, i) => (
        <li key={i} className="border-l-[1.5px] border-[var(--line)] pl-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold">
              {DID[s.door] ?? s.door}
              {s.count > 1 && `, ${formatCount(s.count)} times`}
            </span>
            <span className="font-mono-tech text-[11px] text-[var(--ink-3)]">{formatDayTime(s.time)}</span>
          </div>
          <div className="font-mono-tech text-[11.5px] text-[var(--ink-3)] break-all">{s.text}</div>
        </li>
      ))}
    </ol>
  )
}
