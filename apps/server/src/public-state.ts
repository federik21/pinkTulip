import type { Card, GameState, PlayerId } from '@brw/game-engine';
import { getDarkSide } from '@brw/game-engine';
import type { ActionHistory } from './action-history';

const hiddenCard = (index: number): Card => ({ id:`hidden-${index}`, name:'Hidden spell', kind:'SPELL', effects:[], range:0, target:'MODEL' });

export function publicState(game: GameState, viewer: PlayerId | null, history: ActionHistory): GameState {
 const copy=structuredClone(game);
 // The verbose trace can be long; clients fetch it on demand through the extended-log download.
 delete copy.trace;
 if(game.sandbox) {
  // One client controls all four dummy mages, so nothing is private.
  copy.history=history.status(game,viewer);copy.eventDeck=[];copy.questDeck=[];
  if(copy.pendingDecision)delete copy.pendingDecision.resume;
  return copy;
 }
 // Replace any stale metadata with this viewer's flags/labels, never snapshots.
 copy.history=history.status(game,viewer);
 // Never expose future draws, even to the owning player.
 copy.eventDeck=[]; copy.questDeck=[];
 // The paused action may embed private cards (e.g. a cast spell); only the prompt is public.
 if(copy.pendingDecision) {
  delete copy.pendingDecision.resume;
  // A trigger opportunity must not reveal the identity/condition of a hidden
  // card, even if the owner chooses to ignore it.
  if((copy.pendingDecision.kind==='REACTIVE_SPELL' || copy.pendingDecision.kind==='CHOICE') && copy.pendingDecision.playerId!==viewer)
   copy.pendingDecision={kind:'WAITING',playerId:copy.pendingDecision.playerId,key:'waiting'};
 }
 copy.powerfulDeck=copy.powerfulDeck.map((_,i)=>hiddenCard(i));
 for(const deck of copy.library) deck.cards=deck.cards.map((_,i)=>hiddenCard(i));
 // Mask the whole hidden instance: only its actual active type is public.
 // Never copy card metadata or bindings from the original instance.
 if(copy.readiedSpells) copy.readiedSpells=copy.readiedSpells.map((active,i)=>active.playerId===viewer
  ? active : {id:active.id,playerId:active.playerId,card:{...hiddenCard(i),
   ...(active.card.spellType ? {spellType:active.card.spellType} : {})}});
 for(const p of copy.players) {
  // Counts only; the quest cards themselves stay private to the owner.
  const held=[...(p.quest?[p.quest]:[]),...p.additionalQuests];
  p.questSummary={ongoing:held.filter(q=>!q.completed).length,completed:held.filter(q=>q.completed&&!q.claimed).length};
  // The school choice and personal discard are public. Future personal cards
  // stay hidden even from their owner; only the owner's hand is private-visible.
  p.personalDeck=p.personalDeck.map((_,i)=>hiddenCard(i));
  if(p.mageSpellSupply)p.mageSpellSupply=p.mageSpellSupply.map((_,i)=>hiddenCard(i));
  if(p.id===viewer) continue;
  // All four library eligibility IDs remain private, even after Study ends.
  delete p.studyCardIds;
  p.hand=p.hand.map((_,i)=>hiddenCard(i)); p.quest=null;p.additionalQuests=[];
  for(const key of ['rapid','slot1','slot2','slot3'] as const) {
   // Slot state (spent, light or dark face) is public; the card itself is not.
   // A spent spell has been cast openly, so only its element is also shown.
   const slot=p.prepared[key];
   if(slot) {
    const element=slot.used?(slot.side==='DARK'?getDarkSide(slot.card).element:slot.card.element):undefined;
    p.prepared[key]={card:{...hiddenCard(0),...(element?{element}:{})},used:slot.used,...(slot.side?{side:slot.side}:{})};
   }
  }
 }
 return copy;
}