import React, { useMemo, useState } from 'react';
import { createEvents, createQuests, getSandboxSpellCatalog, EVENT_BOARD_SIZE, GameAction, GameState, Player } from '@brw/game-engine';
import { MAGE_COLOR_NAMES, MAGE_SYMBOLS, mageStyle, ownerName } from './presentation';

type Tab = 'spells' | 'quests' | 'events' | 'rooms';
type Slot = 'rapid' | 'slot1' | 'slot2' | 'slot3';
const SLOT_LABELS: Record<Slot, string> = { rapid: 'Quick', slot1: 'Spell 1', slot2: 'Spell 2', slot3: 'Spell 3' };
const MAX_RESULTS = 40;

/** Sandbox-only toolbox: switch dummy mage, load any spell, remove active spells, add quests/events, build and reactivate rooms. */
export function SandboxPanel({ game, me, pending, send, setSelectedSlot }: {
 game: GameState; me: Player; pending: boolean; send: (action: GameAction) => void; setSelectedSlot: (slot: Slot | null) => void;
}) {
 const [tab, setTab] = useState<Tab>('spells');
 const [query, setQuery] = useState('');
 const [slot, setSlot] = useState<Slot>('rapid');
 const [questTarget, setQuestTarget] = useState('');
 const [questQuery, setQuestQuery] = useState('');
 const catalog = useMemo(() => getSandboxSpellCatalog(), []);
 const quests = useMemo(() => {
  const seen = new Set<string>();
  return createQuests().filter(q => !seen.has(q.name) && !!seen.add(q.name)).sort((a, b) => a.name.localeCompare(b.name));
 }, []);
 const events = useMemo(() => createEvents(), []);
 const needle = query.trim().toLowerCase();
 const matches = useMemo(() => catalog.filter(card => !needle || `${card.name} ${card.schoolId ?? ''}`.toLowerCase().includes(needle)), [catalog, needle]);
 const questNeedle = questQuery.trim().toLowerCase();
 const questMatches = quests.filter(q => !questNeedle || `${q.name} ${q.description}`.toLowerCase().includes(questNeedle));
 const target = game.players.find(p => p.id === questTarget) ?? me;
 const active = [...(game.readiedSpells ?? []), ...(game.ongoingSpells ?? [])];
 const board = Array.from({ length: EVENT_BOARD_SIZE }, (_, i) => game.eventBoard?.[i] ?? null);
 const onBoardEffects = new Set(board.flatMap(e => e?.effect ? [e.effect] : []));
 const rooms = game.board.rooms.filter(r => !r.startingFor);
 const act = (action: GameAction) => send(action);
 const tabButton = (id: Tab, label: string) => <button type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'chosen' : ''} onClick={() => setTab(id)}>{label}</button>;

 return <section className="sandbox-panel" aria-label="Sandbox tools" data-testid="sandbox-panel">
  <div className="section-heading"><div><span className="eyebrow">Sandbox · unlimited actions</span><h2>Dummy mages</h2></div></div>
  <div className="sandbox-mages" role="group" aria-label="Switch mage">
   {game.players.map(p => <button key={p.id} type="button" style={mageStyle(p.id)} className={p.id === me.id ? 'chosen' : ''} aria-pressed={p.id === me.id} disabled={pending}
    onClick={() => { if (p.id !== me.id) { setSelectedSlot(null); act({ type: 'SANDBOX_SWITCH_MAGE', playerId: p.id }); } }}>
    <span aria-hidden="true">{MAGE_SYMBOLS[p.id]}</span> {MAGE_COLOR_NAMES[p.id] ?? p.name}
   </button>)}
  </div>
  <div className="sandbox-tabs" role="tablist" aria-label="Sandbox tools">{tabButton('spells', 'Spells')}{tabButton('quests', 'Quests')}{tabButton('events', 'Events')}{tabButton('rooms', 'Rooms')}</div>

  {tab === 'spells' && <div role="tabpanel" aria-label="Spells" className="sandbox-body">
   <div className="sandbox-row">
    <input type="search" aria-label="Search spells" placeholder="Search any spell or school…" value={query} onChange={e => setQuery(e.target.value)} />
    <label>Slot <select aria-label="Spell slot" value={slot} onChange={e => setSlot(e.target.value as Slot)}>{(Object.keys(SLOT_LABELS) as Slot[]).map(key => <option key={key} value={key}>{SLOT_LABELS[key]}</option>)}</select></label>
   </div>
   <p className="hint">Loads into {me.name}'s {SLOT_LABELS[slot]} slot, replacing what is there. {matches.length} spell{matches.length === 1 ? '' : 's'} found{matches.length > MAX_RESULTS ? `; showing ${MAX_RESULTS}` : ''}.</p>
   <ul className="sandbox-list">
    {matches.slice(0, MAX_RESULTS).map(card => <li key={card.id}>
     <span className="sandbox-name"><strong>{card.name}</strong><small>{card.schoolId ?? 'personal'}</small></span>
     <span className="sandbox-buttons">
      <button type="button" disabled={pending} aria-label={`Load ${card.name} light side`} onClick={() => { act({ type: 'SANDBOX_GIVE_SPELL', playerId: me.id, cardId: card.id, face: 'LIGHT', slot }); setSelectedSlot(slot); }}>Light</button>
      {card.darkSide && !card.lightOnly && <button type="button" disabled={pending} aria-label={`Load ${card.name} dark side`} onClick={() => { act({ type: 'SANDBOX_GIVE_SPELL', playerId: me.id, cardId: card.id, face: 'DARK', slot }); setSelectedSlot(slot); }}>Dark</button>}
     </span>
    </li>)}
   </ul>
   <h3>Active spells</h3>
   {active.length === 0 ? <p className="hint">No spells are active.</p> : <ul className="sandbox-list">
    {active.map(a => <li key={a.id}>
     <span className="sandbox-name"><strong>{(a.printed ?? a.card).name}</strong><small>{ownerName(game, a.playerId)}</small></span>
     <button type="button" disabled={pending} aria-label={`Remove active spell ${(a.printed ?? a.card).name} of ${ownerName(game, a.playerId)}`} onClick={() => act({ type: 'SANDBOX_REMOVE_ACTIVE_SPELL', playerId: me.id, activeSpellId: a.id })}>Remove</button>
    </li>)}
   </ul>}
  </div>}

  {tab === 'quests' && <div role="tabpanel" aria-label="Quests" className="sandbox-body">
   <div className="sandbox-row">
    <input type="search" aria-label="Search quests" placeholder="Search quests…" value={questQuery} onChange={e => setQuestQuery(e.target.value)} />
    <label>Give to <select aria-label="Quest recipient" value={target.id} onChange={e => setQuestTarget(e.target.value)}>{game.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   </div>
   <ul className="sandbox-list">
    {questMatches.map(q => <li key={q.name}>
     <span className="sandbox-name"><strong>{q.name}</strong><small>{q.description} · +{q.reward} VP</small></span>
     <button type="button" disabled={pending} aria-label={`Add quest ${q.name} to ${target.name}`} onClick={() => act({ type: 'SANDBOX_ADD_QUEST', playerId: target.id, questName: q.name })}>Add</button>
    </li>)}
   </ul>
   <h3>Held quests</h3>
   {game.players.every(p => !p.quest && p.additionalQuests.length === 0) ? <p className="hint">No mage holds a quest.</p> : <ul className="sandbox-list">
    {game.players.flatMap(p => [p.quest, ...p.additionalQuests].flatMap(q => q ? [{ p, q }] : [])).map(({ p, q }) => <li key={q.id}>
     <span className="sandbox-name"><strong>{q.name}</strong><small>{p.name} · {q.completed ? 'completed' : `${q.progress ?? 0}/${q.amount}`}</small></span>
     <button type="button" disabled={pending} aria-label={`Remove quest ${q.name} from ${p.name}`} onClick={() => act({ type: 'SANDBOX_REMOVE_QUEST', playerId: p.id, questId: q.id })}>Remove</button>
    </li>)}
   </ul>}
  </div>}

  {tab === 'events' && <div role="tabpanel" aria-label="Events" className="sandbox-body">
   <p className="hint">Adding an event resolves it now. Ongoing events enter the event board (the oldest shifts out when full).</p>
   <ul className="sandbox-list">
    {events.map(e => {
     const blocked = !!e.effect && onBoardEffects.has(e.effect);
     return <li key={e.id}>
      <span className="sandbox-name"><strong>{e.name}</strong><small>{e.kind === 'ONGOING' ? 'ongoing' : 'instant'} · {e.description}</small></span>
      <button type="button" disabled={pending || blocked} title={blocked ? 'Already on the board' : undefined} aria-label={`Add event ${e.name}`} onClick={() => act({ type: 'SANDBOX_ADD_EVENT', playerId: me.id, eventId: e.id })}>Add</button>
     </li>;
    })}
   </ul>
   <h3>On the board</h3>
   <ul className="sandbox-list">
    {board.map((e, i) => e && <li key={i}>
     <span className="sandbox-name"><strong>{e.name}</strong><small>Slot {i + 1}</small></span>
     <button type="button" disabled={pending} aria-label={`Remove event ${e.name} from slot ${i + 1}`} onClick={() => act({ type: 'SANDBOX_REMOVE_EVENT', playerId: me.id, slot: i })}>Remove</button>
    </li>)}
    {board.every(e => !e) && <li><span className="hint">The event board is empty.</span></li>}
   </ul>
  </div>}

  {tab === 'rooms' && <div role="tabpanel" aria-label="Rooms" className="sandbox-body">
   <p className="hint">Build fills a room and unlocks its rebuilt effect; Unbuild clears it. Reactivate lets a used room be activated again.</p>
   <ul className="sandbox-list">
    {rooms.map(r => <li key={r.id} data-room-id={r.id}>
     <span className="sandbox-name"><strong><i className="sandbox-swatch" data-color={r.color ?? undefined} aria-hidden="true" />{r.name}</strong><small>{r.reconstructed ? 'built' : `${r.instability}/${r.instabilityLimit}`}{r.specialUsed ? ' · used' : ''}</small></span>
     <span className="sandbox-buttons">
      {r.reconstructed
       ? <button type="button" disabled={pending} aria-label={`Unbuild ${r.name}`} onClick={() => act({ type: 'SANDBOX_SET_ROOM_BUILT', playerId: me.id, roomId: r.id, built: false })}>Unbuild</button>
       : <button type="button" disabled={pending} aria-label={`Build ${r.name}`} onClick={() => act({ type: 'SANDBOX_SET_ROOM_BUILT', playerId: me.id, roomId: r.id, built: true })}>Build</button>}
      <button type="button" disabled={pending || !r.specialUsed} aria-label={`Reactivate ${r.name}`} onClick={() => act({ type: 'SANDBOX_REACTIVATE_ROOM', playerId: me.id, roomId: r.id })}>Reactivate</button>
     </span>
    </li>)}
   </ul>
  </div>}
 </section>;
}
