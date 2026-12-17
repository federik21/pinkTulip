import React, { useEffect, useState } from 'react';
import { EVENT_BOARD_SIZE, EventCard } from '@brw/game-engine';
import { ScanImage } from './CardImage';
import { EVENT_CARD_RATIO, getEventImage } from './eventImages';

export function EventImage({ event }: { event: EventCard }) {
 const image = getEventImage(event);
 return image ? <ScanImage image={image} alt={event.name} className="card-image event-image" ratio={EVENT_CARD_RATIO} /> : null;
}

const questBacks = import.meta.glob('./assets/quest/**/back-quest-*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
function eventBack(moon = 1) {
 return questBacks[`./assets/quest/moon${moon}/back-quest-${moon}.png`] ?? questBacks['./assets/quest/moon1/back-quest-1.png'];
}

const SLOT_LABELS = ['Newest', 'Next out', 'Leaves next'];
const slotsOf = (board: (EventCard | null)[]) => Array.from({ length: EVENT_BOARD_SIZE }, (_, i) => board[i] ?? null);

function pointsText(event: EventCard) {
 const entryPoints = event.entryPoints ?? event.ongoing?.entryPoints ?? 0;
 const exitPoints = event.exitPoints ?? event.ongoing?.exitPoints ?? 0;
 return `Entered: BR +${entryPoints} VP · Shifts out: BR +${exitPoints} VP`;
}

/** Public ongoing-event board. Slot 1 is newest; the last slot shifts out first. */
export function EventBoard({ board }: { board: (EventCard | null)[] }) {
 const slots = slotsOf(board);
 return <section className="event-board" aria-label="Event board" data-testid="event-board">
  <div className="section-heading"><div><span className="eyebrow">Ongoing events</span><h2>Event board</h2></div></div>
  <ol className="event-board-slots">
   {slots.map((event, i) => <li key={i} className={`event-slot${event ? ' occupied' : ''}`} data-slot={i + 1} data-event-id={event?.id}>
    <small className="event-slot-label">{i + 1} · {SLOT_LABELS[i] ?? `Place ${i + 1}`}</small>
    {event
      ? <><EventImage event={event}/><strong>{event.name}{event.crown&&<span className="event-crown" title="Crown: the last player becomes first" aria-label="Crown: the last player becomes first"> ♛</span>}</strong><span className="event-slot-points">{pointsText(event)}</span><span className="hint">{event.description}</span></>
     : <span className="hint">Empty</span>}
   </li>)}
  </ol>
  <p className="hint">Each round, every ongoing event shifts one place before a new event is drawn. The last one shifts out.</p>
 </section>;
}

const REVEAL_AUTO_DISMISS_MS = 12000;
const REVEAL_STEP_MS = [1500, 3300, 4500];

/**
 * Round-start reveal: the board shifts right (the last card fades out), the new event flips in from its back,
 * then it takes its slot and pushes the others. `onDismiss` receives the final board to show on the page.
 */
export function EventReveal({ round, moon, before, after, event, onDismiss }: { round: number; moon?: number; before: (EventCard | null)[]; after: (EventCard | null)[]; event: EventCard; onDismiss: (board: (EventCard | null)[]) => void }) {
 const [step, setStep] = useState(0);
 useEffect(() => {
  const timers = [
   ...REVEAL_STEP_MS.map((ms, i) => window.setTimeout(() => setStep(i + 1), ms)),
   window.setTimeout(() => onDismiss(after), REVEAL_AUTO_DISMISS_MS),
  ];
  return () => timers.forEach(window.clearTimeout);
 }, [after, onDismiss]);
 const old = slotsOf(before), shifted = [null, ...old.slice(0, -1)], next = slotsOf(after);
 const cells = step === 0 ? old : step === 1 ? shifted : next;
 const captions = [
  'Ongoing events shift one place. The last one leaves the board.',
  'A new event is drawn.',
  `${event.name} takes its place and pushes the others along.`,
  event.description,
 ];
 return <div className="phase-overlay event-reveal" role="status" onClick={() => onDismiss(after)}>
  <small>ROUND {round}</small>
  <h1>Event board</h1>
  <p>{captions[step]}</p>
  <div className={`ev-stage${step === 1 ? ' ev-flipping' : ''}${step === 0 || step > 1 ? ' ev-hidden' : ''}`} aria-hidden="true">
   <div className="ev-flip-inner">
    <div className="ev-face ev-front"><EventImage event={event}/></div>
    <div className="ev-face ev-back"><img src={eventBack(moon)} alt="" draggable={false}/></div>
   </div>
  </div>
  <ol className="ev-board">
   {cells.map((card, i) => {
    if (!card) return <li key={i} className="ev-cell"><span className="hint">Empty</span></li>;
    const from = shifted.findIndex(c => c?.id === card.id), offset = from - i;
    let motion = '';
    if (step === 0) motion = i === old.length - 1 ? ' ev-exit' : ' ev-shift';
    else if (step === 2 && card.id === event.id) motion = ' ev-land';
    else if (step === 2 && offset !== 0 && from >= 0) motion = ' ev-push';
    const style = step === 2 && offset !== 0 && from >= 0 ? { '--dx': `calc(${offset} * (100% + 10px))` } as React.CSSProperties : undefined;
    return <li key={i} className="ev-cell"><div key={card.id} className={`ev-card${motion}`} style={style}><EventImage event={card}/></div></li>;
   })}
  </ol>
  {step >= 3 && <small>Click to continue</small>}
 </div>;
}
