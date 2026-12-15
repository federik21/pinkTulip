import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { turnActionLimit, getAllMoments, ELEMENT_GLYPHS, getEffectiveSpell, getSpellForSide, SpellSide, spellFilterAllows, ignoresSpellFrom, spellReaches, getSpellType, getDiscardMoveCards, canUseSpellDummy, spellCanTargetModel, upgradeLegacyCards, getMageEvocationCount, getRoomEffect, roomEffectNeedsTarget, Card, EventCard, GameAction, GameState, Player, Room, MAX_MAGES, MIN_MAGES, ROOM_COLORS, ROOM_EFFECT_LABELS, isInStartingRoom, isWithinSpellRange, mustLeaveCell, hexDistance, hexKey, isUnstable } from '@brw/game-engine';
import type { TurnRecapCard } from '@brw/game-engine';
import { ActiveEvocationControls, EvocationSupply, EvocationsPanel, evocationIcon, targetModels } from './EvocationsPanel';
import { ForgeBannerActions, PhysicalActionsPanel, PhysicalBannerActions, physicalContext } from './PhysicalActionsPanel';
import { useBoardZoom, ZoomControls } from './BoardZoom';
import { CombatFeedback, FeedbackPulse, useGameFeedback } from './CombatFeedback';
const MOMENT_MS=1500; // keep in sync with server SLOW_AI_STEP_MS
import { ControlBanner, ControlTab, QuickAccess } from './ControlBanner';
import { MageHud } from './MageHud';
import { ChronicleDrawer, downloadExtendedLog } from './ChronicleDrawer';
import { MageRoster } from './MageRoster';
import { ActiveSpellsPanel } from './ActiveSpellsPanel';
import { QuestsPanel, QuickReference } from './MorePanels';
import { SpellTypeIcon } from './SpellTypeIcon';
import { SpellDescription, DarkSideDescription } from './SpellDescription';
import { SchoolIcon } from './SchoolIcon';
import { CardImage } from './CardImage';
import { getCardImage } from './cardImages';
import { EventBoard, EventImage } from './EventBoard';
import { LobbyPanel } from './LobbyPanel';
import { SetupPanel } from './SetupPanel';
import { InfoPopup } from './InfoPopup';
import { SoulTithePrompt } from './SoulTithePrompt';
import { ChoicePrompt, isRoomChoice } from './ChoicePrompt';
import { ActivationConfirmation, ReactiveSpellPrompt } from './ReactiveSpellPrompt';
import { ModelEffectMarkers, RoomTrapTokens } from './ModelEffects';
import { SandboxPanel } from './SandboxPanel';
import { MAGE_SYMBOLS as emoji, MAGE_COLOR_NAMES, SPELL_TYPE_LABELS, SPELL_TARGET_LABELS, SPELL_TARGET_DESCRIPTIONS, cubeSegments, evocationNumber, mageStyle, ownerColor, ownerName, roomModelLayout, roomNameLines, roomStatus } from './presentation';
import { LegalPage, SiteFooter } from './LegalPages';
import './style.css';
import './legal.css';
import './quick-access.css';
import './preparation.css';
import './soul-tithe.css';
import './event-board.css';
import './card-images.css';
import './sandbox.css';

const WS_URL=import.meta.env.VITE_WS_URL??`${location.protocol==='https:'?'wss':'ws'}://${location.hostname}:8080`;
const phaseInfo={
 LOBBY:['✦','Gather the mages','2–4 mages. Once everyone is ready, randomize starting player and rooms, then draft schools and mages.'],
 SETUP:['✧','Draft schools and mages','Draft a school in starting-player order, then draft a mage in reverse order. Add 6 school cards and the mage’s signature spell to your grimoire. Shuffle it and discard the top card.'],
 BLACK_ROSE:['✺','BR','An event reshapes the lodge. Personal quests follow.'],
 STUDY:['▤','Study','Draw 2 personal spells, then 4 from any mix of schools. Discard 2 of those 4 library cards only.'],
 PREPARATION:['✧','Preparation','Choose a card, then tap its numbered or Quick slot. Place at least 2 spells, then tap Done.'],
 ACTION:['⚔','Action','Up to 2 actions total: Perform Physical Action or Cast Actions'],
 EVOCATION:['☠','Evocation','Activate each summon once. Move and attack in either order, or use only one, one model at a time.'],
 CLEANUP:['❖','Cleanup','Full rooms rebuild, award contribution points and return cubes once. Endgame follows when anyone reaches 30 VP, including BR.'],
 GAME_OVER:['♛','Game over','Final majorities and the first-player token have been scored. BR can win.'],
};
type Send=(action:GameAction)=>void;
type Slot='slot1'|'slot2'|'slot3'|'rapid';
const slotKeys:Slot[]=['slot1','slot2','slot3','rapid'];
const randomName=()=>['Ember','Moon','Storm','Rune','Thorn'][Math.floor(Math.random()*5)]+['Warden','Seer','Mancer','Sage','Bloom'][Math.floor(Math.random()*5)];
const isSandboxAvailable=()=>{
 const host=location.hostname;
 return import.meta.env.DEV || host==='localhost' || host==='127.0.0.1' || host==='0.0.0.0' || host.endsWith('.local');
};
function roomEffectLines(text:string):string[] {
 const lines:string[]=[];
 let line='';
 for(const word of text.split(' ')) {
  if(line&&`${line} ${word}`.length>18){lines.push(line);line=word;}
  else line=line?`${line} ${word}`:word;
 }
 if(line)lines.push(line);
 return lines;
}

function eventNotice(event:EventCard|undefined|null) {
 if(!event)return 'Waiting for the event to resolve.';
 const entry=event.entryPoints??event.ongoing?.entryPoints??0;
 const exit=event.exitPoints??event.ongoing?.exitPoints??0;
 const parts=[event.kind==='ONGOING'?'Ongoing event on the event board.':'Instant event resolved.'];
 if(event.crown)parts.push('Crown: the last player becomes first.');
 if(entry)parts.push(`BR gains ${entry} VP on entry.`);
 if(exit)parts.push(`BR gains ${exit} VP when it leaves.`);
 return `${parts.join(' ')} See the log for resolved effects.`;
}

function renderAlphaMarkdown(markdown:string) {
 const blocks=markdown.trim().split(/\n\s*\n/).filter(Boolean);
 return blocks.map((block,index)=>{
  const lines=block.split('\n').map(line=>line.trim()).filter(Boolean);
  if(lines.every(line=>line.startsWith('- '))) return <ul key={`alpha-list-${index}`}>{lines.map((line,liIndex)=><li key={`alpha-item-${index}-${liIndex}`}>{line.replace(/^-\s*/, '')}</li>)}</ul>;
  if(lines[0]?.startsWith('## ')) return <h3 key={`alpha-heading-${index}`}>{lines[0].replace(/^##\s*/, '')}</h3>;
  if(lines[0]?.startsWith('# ')) return <h2 key={`alpha-heading-${index}`}>{lines[0].replace(/^#\s*/, '')}</h2>;
  return <p key={`alpha-paragraph-${index}`}>{lines.join(' ')}</p>;
 });
}

function SpellCard({card,label,selected,disabled,dimmed=false,onClick,used=false,side,chooseSide=false,onSideChange,half=false}:{card:Card;label?:string;selected?:boolean;disabled?:boolean;dimmed?:boolean;onClick?:()=>void;used?:boolean;side?:SpellSide;chooseSide?:boolean;onSideChange?:(side:SpellSide)=>void;half?:boolean}) {
 const hasImage=!!getCardImage(card);
 const sideIsChosen=side!==undefined&&!chooseSide;
 const showLight=!sideIsChosen||side==='LIGHT';
 const showDark=!card.lightOnly&&(!sideIsChosen||side==='DARK');
 const lightType=getSpellType(card);
 const className=`spell ${card.powerful?'powerful':''} ${selected?'chosen':''} ${used?'used':''} ${disabled||dimmed?'is-disabled':''} ${chooseSide?'side-choice':''} ${hasImage?'spell-image':''}`;
 if(hasImage) {
  const dark=side==='DARK'&&!card.lightOnly;
  const labelNode=label&&<span className="spell-card-label">{label}</span>;
  const picture=<CardImage card={card} side={dark?'DARK':'LIGHT'} half={half} onSelect={onClick&&!disabled?onClick:undefined} onRotate={!card.lightOnly&&side!==undefined&&onSideChange&&chooseSide&&!disabled?()=>onSideChange(dark?'LIGHT':'DARK'):undefined}/>;
  const status=used&&<span className="spell-status" data-spell-status="SPENT">Spent</span>;
  const rotateButton=(!card.lightOnly && side!==undefined && onSideChange && chooseSide) ? <button type="button" className="spell-rotate" data-rotate-card={card.id} aria-label={`Rotate ${card.name} to its ${dark?'light':'dark'} side`} title={dark?'Showing dark side · rotate to light':'Rotate to dark side'} aria-pressed={dark} disabled={disabled} onClick={event=>{event.stopPropagation(); event.preventDefault(); onSideChange(dark?'LIGHT':'DARK');}}>↻</button> : null;
  if(chooseSide)return <article className={className} data-chosen-side={side}>
   {labelNode}
   <div className="spell-image-frame">
    <button type="button" className="spell-image-select" aria-pressed={!!selected} disabled={disabled} onClick={onClick}>{picture}</button>
    {rotateButton}
   </div>
  </article>;
  return <button type="button" className={className} data-chosen-side={side} aria-pressed={onClick?!!selected:undefined} disabled={disabled} onClick={onClick}>{labelNode}{picture}{status}</button>;
 }
 const instability=isUnstable(card)&&<span className="spell-instability-note">◆ 1 instability · caster’s room</span>;
 const lightContent=<>
  <span className="spell-meta-line"><span className="spell-type" data-spell-type={lightType}><SpellTypeIcon type={lightType}/><span>{SPELL_TYPE_LABELS[lightType]}{card.ongoing?' · Ongoing':''}</span></span><span>Range {card.range===Number.POSITIVE_INFINITY?'∞':card.range}</span><span>Target: {SPELL_TARGET_DESCRIPTIONS[card.target]}</span>{card.element&&<span className="spell-element" data-element={card.element} title={`${card.element} symbol`}>{ELEMENT_GLYPHS[card.element]} {card.element}</span>}{card.powerful&&<span>Remove after use</span>}</span>
  <SpellDescription card={card} showMoments showInstability={false}/>
 </>;
 const visual=<div className="spell-visual">
   {label&&<span className="spell-card-label">{label}</span>}
   <strong className="spell-title"><span className="spell-rune"><SchoolIcon schoolId={card.schoolId} powerful={card.powerful}/></span>{card.name}</strong>
   {instability}
   {showLight&&(chooseSide
    ?<button type="button" className="spell-light-side spell-face-select" data-side="LIGHT" data-selected={side==='LIGHT'?true:undefined} aria-label={`Choose light face of ${card.name}`} aria-pressed={side==='LIGHT'} disabled={disabled} onClick={()=>{onSideChange?.('LIGHT');onClick?.();}}>{lightContent}</button>
    :<span className="spell-light-side" data-side="LIGHT">{lightContent}</span>)}
   {showDark&&<DarkSideDescription card={card} showInstability={false} selected={chooseSide&&side==='DARK'} chooseSide={chooseSide} onSelectSide={()=>{onSideChange?.('DARK');onClick?.();}} disabled={disabled}/ >}
   {used&&<span className="spell-status" data-spell-status="SPENT">Spent</span>}
  </div>;
 if(chooseSide)return <article className={className} data-chosen-side={side}>{visual}</article>;
 return <button type="button" className={className} data-chosen-side={side} aria-pressed={onClick?!!selected:undefined} disabled={disabled} onClick={onClick}>{visual}</button>;
}

function StudyPanel({game,me,send}:{game:GameState;me:Player;send:Send}) {
 const [selected,setSelected]=useState<string[]>([]);
 const [schools,setSchools]=useState<string[]>([]);
 const [darkIds,setDarkIds]=useState<string[]>([]);
 const eligible=new Set(me.studyCardIds??[]);
 const validSelection=schools.length===4&&game.library.every(deck=>schools.filter(id=>id===deck.id).length<=deck.cards.length+deck.discard.length);
 const sideOf=(id:string):SpellSide=>darkIds.includes(id)?'DARK':'LIGHT';
 const setSide=(id:string,side:SpellSide)=>setDarkIds(old=>side==='DARK'?old.includes(id)?old:[...old,id]:old.filter(x=>x!==id));
 if(me.studyDone)return <div className="notice">✓ Study complete. Waiting for the other mages.</div>;
 return <section className="phase-panel"><div className="section-heading"><div><span className="eyebrow">The shared library</span><h2>Schools of magic</h2></div><span className="badge">Grimoire +2 ✓</span></div>
  {!me.studyDrawn?<><p>Choose 4 blind draws in any school combination. Tap a school once per card. Each school has 12 spells with 3 copies each.</p><div className="schools">{game.library.map(deck=>{const count=schools.filter(id=>id===deck.id).length;return <div className="school-choice" key={deck.id}><button data-school-id={deck.id} disabled={schools.length>=4||count>=deck.cards.length+deck.discard.length} onClick={()=>setSchools(old=>[...old,deck.id])}><span className="school-rune"><SchoolIcon schoolId={deck.id}/></span><strong>{deck.name}</strong><span className="hint">Damage · Instability</span><small>{deck.cards.length} draw · {deck.discard.length} discard</small><span className="school-selected">Selected: {count}</span></button>{count>0&&<button className="remove-school" aria-label={`Remove 1 ${deck.name} card`} onClick={()=>setSchools(old=>old.filter((_,index)=>index!==old.lastIndexOf(deck.id)))}>− Remove one</button>}</div>;})}</div><div className="button-row"><button disabled={!schools.length} onClick={()=>setSchools([])}>Reset selection</button><button className="primary" disabled={!validSelection} onClick={()=>send({type:'DRAW_STUDY',playerId:me.id,deckIds:schools})}>Draw selected cards ({schools.length}/4)</button></div></>:
  <><p>Discard exactly 2 of the 4 new library cards. Older hand cards and your 2 personal draws are protected and cannot be selected.</p><div className="cards card-view">{me.hand.map(card=><SpellCard key={card.id} card={card} disabled={!!card.powerful||!eligible.has(card.id)} selected={selected.includes(card.id)} side={sideOf(card.id)} chooseSide onSideChange={side=>setSide(card.id,side)} onClick={()=>{if(eligible.has(card.id))setSelected(old=>old.includes(card.id)?old.filter(id=>id!==card.id):old.length<2?[...old,card.id]:old);}}/>)}</div><button className="primary" disabled={selected.length!==2||selected.some(id=>!eligible.has(id))} onClick={()=>send({type:'DISCARD_STUDY',playerId:me.id,cardIds:selected})}>Discard selected ({selected.length}/2)</button></>}
 </section>;
}

function PreparationPanel({me,send}:{me:Player;send:Send}) {
 const [selected,setSelected]=useState<string|null>(null);
 const [placed,setPlaced]=useState<Record<Slot,string|null>>({slot1:null,slot2:null,slot3:null,rapid:null});
 const [darkIds,setDarkIds]=useState<string[]>([]);
 const sideOf=(id:string):SpellSide=>darkIds.includes(id)?'DARK':'LIGHT';
 const setSide=(id:string,side:SpellSide)=>setDarkIds(old=>side==='DARK'?old.includes(id)?old:[...old,id]:old.filter(x=>x!==id));
 const count=slotKeys.filter(slot=>placed[slot]!==null).length;
 const selectedCard=me.hand.find(card=>card.id===selected);
 const destination=(slot:Slot)=>slot==='rapid'?'Quick slot':`slot ${slot.slice(-1)}`;
 const place=(slot:Slot)=>{
  if(!selectedCard)return;
  setPlaced(old=>{
   const next={...old};
   for(const key of slotKeys)if(next[key]===selectedCard.id)next[key]=null;
   next[slot]=selectedCard.id;
   return next;
  });
  setSelected(null);
 };
 const submit=()=>{
  if(count<2)return;
  const preparedCardIds=[placed.slot1,placed.slot2,placed.slot3];
  while(preparedCardIds.length&&preparedCardIds[preparedCardIds.length-1]===null)preparedCardIds.pop();
  const sides:Record<string,SpellSide>={};
  for(const key of slotKeys){const id=placed[key];if(id&&darkIds.includes(id))sides[id]='DARK';}
  send({type:'PREPARE_CARDS',playerId:me.id,preparedCardIds,...(placed.rapid?{rapidCardId:placed.rapid}:{}),...(Object.keys(sides).length?{sides}:{})});
 };
 if(me.preparationDone)return <div className="notice">✓ Spells prepared. Waiting for the other mages.</div>;
 if(me.hand.length>me.cardLimit)return <HandLimitPanel me={me} send={send}/>;
 return <section className="phase-panel preparation-panel"><span className="eyebrow">Plan your sequence</span><h2>Prepare 2–4 spells</h2><p>Tap a dashed light or dark face to choose the spell and side, then tap a slot to place it. Numbered spells cast in order; the ✧ Quick spell can be cast on any turn. Place at least 2 spells. The highlighted face is the one you will use. Unplaced cards stay in hand.</p>
  <div className="preparation-toolbar">
   <div className="preparation-order" role="group" aria-label="Prepared spell slots">{slotKeys.map((slot,index)=>{
    const card=me.hand.find(card=>card.id===placed[slot]);
    return <div key={slot} className={`preparation-slot${card?' is-filled':''}`} data-preparation-slot={slot}>
    <button type="button" className="preparation-destination" aria-label={`Place in ${destination(slot)}`} disabled={!selectedCard} onClick={()=>place(slot)}><b>{slot==='rapid'?'✧ Quick':`Slot ${index+1}`}</b>{card&&getCardImage(card)?<CardImage card={card} side={sideOf(card.id)} half/>:<span>{card?card.name:'Empty slot'}</span>}</button>
     {card&&<button type="button" className="preparation-remove" aria-label={`Remove from ${destination(slot)}`} onClick={()=>setPlaced(old=>({...old,[slot]:null}))}>✕</button>}
    </div>;
   })}</div>
   <div className="preparation-status" role="status" aria-live="polite">{selectedCard?`${selectedCard.name} selected. Tap a slot to place it.`:`${count}/4 spells placed. ${count<2?'Place at least 2 to finish.':'Ready when you are.'}`}</div>
   <div className="button-row"><button type="button" disabled={!count&&!selected} onClick={()=>{setSelected(null);setPlaced({slot1:null,slot2:null,slot3:null,rapid:null});setDarkIds([]);}}>Reset selection</button><button type="button" className="primary" disabled={count<2} onClick={submit}>Done</button></div>
  </div>
  <div className="cards card-view">{me.hand.map(card=>{const slot=slotKeys.find(key=>placed[key]===card.id);return <div className="spell-choice" key={card.id}>
  <SpellCard card={card} label={slot?`In ${destination(slot)}`:'Choose this spell'} selected={selected===card.id} side={sideOf(card.id)} chooseSide onSideChange={side=>setSide(card.id,side)} onClick={()=>setSelected(card.id)}/>
  </div>;})}</div>
  <p className="hint">To move or replace a prepared spell, select its card and tap another slot. Use ✕ to empty a slot, or Reset selection to start again.</p>
 </section>;
}

function HandLimitPanel({me,send}:{me:Player;send:Send}) {
 const [selected,setSelected]=useState<string[]>([]);
 const excess=me.hand.length-me.cardLimit;
 return <section className="phase-panel hand-limit-panel"><span className="eyebrow">Before assigning spell slots</span><h2>Reduce your hand to {me.cardLimit} cards</h2><p>You hold {me.hand.length} cards. Choose exactly {excess} to discard before preparing spells. These cards go to your <b>personal discard</b>, including school and forgotten cards; this is the hand-limit exception.</p><div className="cards card-view">{me.hand.map(card=><SpellCard key={card.id} card={card} selected={selected.includes(card.id)} onClick={()=>setSelected(old=>old.includes(card.id)?old.filter(id=>id!==card.id):old.length<excess?[...old,card.id]:old)}/>)}</div><button className="primary" disabled={selected.length!==excess} onClick={()=>send({type:'DISCARD_HAND_LIMIT',playerId:me.id,cardIds:selected})}>Discard excess cards ({selected.length}/{excess})</button></section>;
}

function QuestLimitPanel({me,send}:{me:Player;send:Send}) {
 const [selected,setSelected]=useState<string[]>([]);
 const quests=[me.quest,...me.additionalQuests].filter((q):q is NonNullable<Player['quest']>=>!!q);
 const activeQuests=quests.filter(quest=>!quest.completed&&!quest.claimed);
 const excess=activeQuests.length-me.questLimit;
 if(excess<=0)return <div className="notice">Your active quests meet the limit of {me.questLimit}. Completed quests do not count. Waiting for the other mages to discard excess quests.</div>;
 return <section className="phase-panel quest-limit-panel"><span className="eyebrow">End of BR</span><h2>Keep up to {me.questLimit} active quests</h2><p>Choose exactly {excess} active quests to discard. Completed quests are kept and do not count toward your limit. Study will begin when all mages meet their limits.</p><div className="quest-choices">{activeQuests.map(quest=><button key={quest.id} className={selected.includes(quest.id)?'chosen':''} aria-pressed={selected.includes(quest.id)} onClick={()=>setSelected(old=>old.includes(quest.id)?old.filter(id=>id!==quest.id):old.length<excess?[...old,quest.id]:old)}><strong>{quest.name}</strong><span>{quest.description}</span><small>+{quest.reward} VP</small></button>)}</div><button className="primary" disabled={selected.length!==excess} onClick={()=>send({type:'DISCARD_QUESTS',playerId:me.id,questIds:selected})}>Discard excess quests ({selected.length}/{excess})</button></section>;
}

function RoseQuestDiscardPanel({game,me,send}:{game:GameState;me:Player;send:Send}) {
 const quests=[me.quest,...me.additionalQuests].filter((q):q is NonNullable<Player['quest']>=>!!q&&!q.completed&&!q.claimed);
 const used=(game.roseQuestDiscards??[]).includes(me.id);
 if(!quests.length&&!used)return null;
 if(used)return <div className="notice">You discarded a quest for the Black Rose this round.</div>;
 return <section className="quest-limit-panel"><span className="eyebrow">Before quests are drawn</span><h3>Discard a quest? (optional)</h3><p>Once per round you may discard one active quest. The Black Rose gains 1 VP.</p><div className="quest-choices">{quests.map(quest=><button key={quest.id} onClick={()=>send({type:'DISCARD_QUEST_FOR_ROSE',playerId:me.id,questId:quest.id})}><strong>{quest.name}</strong><span>{quest.description}</span><small>+{quest.reward} VP</small></button>)}</div></section>;
}

function App() {
 const [game,setGame]=useState<GameState|null>(null),[seatId,setPlayerId]=useState<string|null>(null);
 // Sandbox: this seat steers whichever dummy mage is deciding or active; elsewhere it is simply the seat.
 const playerId=game?.sandbox?(game.pendingDecision?.playerId??game.currentPlayerId??seatId):seatId;
 const [connected,setConnected]=useState(false),[error,setError]=useState('');
 const [entryMode,setEntryMode]=useState<'start'|'online'|'solo'|'sandbox'>('start');
 const [roomId,setRoomId]=useState('demo'),[playerName,setPlayerName]=useState(randomName),[roomPassword,setRoomPassword]=useState('');
 const [roomList,setRoomList]=useState<Array<{id:string;players:number;status:string;mages?:string[];passwordProtected?:boolean}>>([]);
 const [canSave,setCanSave]=useState(false);
 const [overlay,setOverlay]=useState<GameState['phase']|null>(null),[moonOverlay,setMoonOverlay]=useState<2|3|null>(null),[toast,setToast]=useState('');
 const [selectedSlot,setSelectedSlot]=useState<Slot|null>(null),[selectedRoom,setSelectedRoom]=useState<string|null>(null);
 const [selectedModelId,setSelectedModelId]=useState('');
 const [dummy,setDummy]=useState(false),[exitCardId,setExitCardId]=useState(''),[momentumConfirm,setMomentumConfirm]=useState(''),[spellChoice,setSpellChoice]=useState(''),[roomInfoShown,setRoomInfoShown]=useState(true),[roomInfoKey,setRoomInfoKey]=useState(0);
 const [retinueVisible,setRetinueVisible]=useState<Record<string,boolean>>({});
 const [controlTab,setControlTab]=useState<ControlTab>('phase');
 const [chronicleOpen,setChronicleOpen]=useState(false),[downloadingLog,setDownloadingLog]=useState(false);
 const [quickControls,setQuickControls]=useState(false),[quickMode,setQuickMode]=useState(false);
 const quickOpener=useRef<HTMLElement|null>(null);
 const [infoPopup,setInfoPopup]=useState<'lodge'|'reference'|null>(null);
 const [alphaVersionOpen,setAlphaVersionOpen]=useState(false);
 const [alphaVersionMarkdown,setAlphaVersionMarkdown]=useState('');
 const [showRoomEffects,setShowRoomEffects]=useState(false);
 const [historyRevision,setHistoryRevision]=useState(0);
 const [slowAi,setSlowAi]=useState(()=>localStorage.getItem('slowAi')==='1');
 const [playedCards,setPlayedCards]=useState<Array<{key:string;entry:TurnRecapCard}>>([]);
 const playedCardCursor=useRef<{gameId:string;seen:Set<string>}|null>(null);
 const [momentToast,setMomentToast]=useState('');
 const momentQueue=useRef<string[]>([]),momentSeen=useRef<{gameId:string;len:number}|null>(null),momentBusy=useRef(false);
 const moonQueue=useRef<Array<2|3>>([]),moonEventCursor=useRef<{gameId:string;seen:number}|null>(null);
 const [effectTargetId,setEffectTargetId]=useState('');
 const [pickingEmerald,setPickingEmerald]=useState(false);
 const [choicePick,setChoicePick]=useState<{key:string;roomId:string}|null>(null);
 const boardZoom=useBoardZoom();
 const feedback=useGameFeedback(game);
 const wsRef=useRef<WebSocket|null>(null);
 const requestRef=useRef<string|null>(null),requestCount=useRef(0);
 const [awaiting,setPending]=useState(false);
 // The server replays an action moment by moment; commands wait for the final state.
 const [playing,setPlaying]=useState(false);
 const playingRef=useRef(false);
 const pending=awaiting||playing;
 useEffect(()=>{
  if(!game||!playerId)return;
  const cursor=playedCardCursor.current;
  if(!cursor||cursor.gameId!==game.gameId) {
   setPlayedCards([]);
   const seen=new Set<string>();
   for(const recap of game.turnRecaps??[])for(const entry of recap.cards)seen.add(`${recap.id}:${entry.at}:${entry.role}:${entry.card.id}`);
   const draft=game.turnRecapDraft;
   if(draft)for(const entry of draft.cards)seen.add(`${game.round}:${draft.playerId}:${draft.logStart}:${entry.at}:${entry.role}:${entry.card.id}`);
   playedCardCursor.current={gameId:game.gameId,seen};
   return;
  }
  const entries:Array<{turnKey:string;entry:TurnRecapCard}>=[
   ...(game.turnRecaps??[]).flatMap(recap=>recap.cards.map(entry=>({turnKey:recap.id,entry}))),
   ...(game.turnRecapDraft?.cards??[]).map(entry=>({turnKey:`${game.round}:${game.turnRecapDraft!.playerId}:${game.turnRecapDraft!.logStart}`,entry})),
  ];
  const fresh=entries.filter(({turnKey,entry})=>{
   const key=`${turnKey}:${entry.at}:${entry.role}:${entry.card.id}`;
   if(playedCardCursor.current!.seen.has(key))return false;
   playedCardCursor.current!.seen.add(key);
   return entry.ownerId!==playerId&&(entry.role==='CAST'||entry.role==='TRIGGERED');
  });
  if(fresh.length)setPlayedCards(previous=>[...previous,...fresh.map(({turnKey,entry})=>({key:`${turnKey}:${entry.at}:${entry.role}:${entry.card.id}`,entry}))]);
 },[game,playerId]);
 useEffect(()=>{
  if(!playedCards.length)return;
  const timer=window.setTimeout(()=>setPlayedCards(previous=>previous.slice(1)),5000);
  return()=>window.clearTimeout(timer);
 },[playedCards[0]?.key]);
 useEffect(()=>{
  fetch('/alpha-version.md').then(response=>response.ok?response.text():Promise.reject(new Error('missing'))).then(setAlphaVersionMarkdown).catch(()=>setAlphaVersionMarkdown('# Alpha version\n\nThis is an early build of BRW Battles.\n\n- You can play a browser battle with friends or AI.\n- We are still testing the rules, visuals, and room flow.\n- Expect rough edges, balance changes, and resets while the prototype evolves.\n\n## What is included\n\nYou can create a room, invite mages, draft schools and a mage, then play through combat, room effects, and quests in a shared lobby.\n\n## What to keep in mind\n\nThis is an unfinished prototype for testing and feedback, not a final version of the game.'));
 },[]);
 useEffect(()=>{
  const ws=new WebSocket(WS_URL); wsRef.current=ws;
  ws.onopen=()=>setConnected(true);ws.onerror=()=>setError('Cannot reach the WebSocket server. Check that it is running on port 8080.');
    ws.onclose=()=>{setConnected(false);requestRef.current=null;setPending(false);setPlaying(false);playingRef.current=false;setError('Connection closed. Reload to reconnect to your room.');};
  ws.onmessage=e=>{
   const msg=JSON.parse(e.data);
   if(msg.type==='EXTENDED_LOG'){setDownloadingLog(false);downloadExtendedLog(String(msg.roomId),Array.isArray(msg.lines)?msg.lines:[]);}
   if(msg.type==='CONNECTED')setCanSave(!!msg.canSave);
   if(msg.type==='WELCOME'){setPlayerId(msg.playerId);setRoomId(msg.roomId);if(typeof msg.reconnectToken==='string')localStorage.setItem(`pinkTulip:reconnect:${msg.roomId}`,msg.reconnectToken);setRoomPassword('');}
   if(msg.type==='SESSION_SAVED'){setError('');setToast(`Session saved. Rejoin room "${msg.roomId}" from this browser to resume your mage seat.`);}
  if(msg.type==='STATE'){upgradeLegacyCards(msg.state);setGame(msg.state);playingRef.current=msg.playback===true;setPlaying(playingRef.current);setError('');}
   if(msg.type==='ROOM_LIST')setRoomList(msg.rooms);
    if(msg.type==='ERROR'){setError(msg.message);requestRef.current=null;setPending(false);}
    if(msg.type==='ACTION_APPLIED'&&msg.requestId===requestRef.current){requestRef.current=null;setPending(false);}
  };
  return()=>ws.close();
 },[]);
 const phase=game?.phase,round=game?.round;
 useEffect(()=>{
  setQuickControls(false);setPickingEmerald(false);
  setSelectedSlot(null);setSelectedRoom(null);setSelectedModelId('');setDummy(false);setExitCardId('');
  // Phases with a task for the mage (lobby, setup, study, preparation, events...) open their window over the map.
  if(phase&&phase!=='ACTION'&&phase!=='EVOCATION'){setControlTab('phase');setQuickMode(false);setQuickControls(true);}
  if(!phase||phase==='LOBBY'||game?.sandbox)return;
  setOverlay(phase);const timer=window.setTimeout(()=>setOverlay(null),2400);return()=>window.clearTimeout(timer);
 },[phase,round]);
 // Switching the controlled sandbox mage drops selections made for the previous one.
 useEffect(()=>{
  setSelectedSlot(null);setSelectedRoom(null);setSelectedModelId('');setDummy(false);setExitCardId('');setEffectTargetId('');setPickingEmerald(false);
 },[playerId]);
 useEffect(()=>{
  if(!game)return;
  const events=game.moonEvents??[];
  const cursor=moonEventCursor.current;
  if(!cursor||cursor.gameId!==game.gameId) {
   moonEventCursor.current={gameId:game.gameId,seen:events.length};
   moonQueue.current=[];
   setMoonOverlay(null);
   return;
  }
  if(events.length<cursor.seen)cursor.seen=events.length;
  if(events.length===cursor.seen)return;
  moonQueue.current.push(...events.slice(cursor.seen));
  cursor.seen=events.length;
  if(moonOverlay===null&&moonQueue.current.length)setMoonOverlay(moonQueue.current.shift()!);
 },[game,moonOverlay]);
 useEffect(()=>{
  if(moonOverlay===null)return;
  const timer=window.setTimeout(()=>setMoonOverlay(moonQueue.current.shift()??null),2400);
  return()=>window.clearTimeout(timer);
 },[moonOverlay]);
 const pendingChoiceKey=game?.pendingDecision?.kind==='CHOICE'?game.pendingDecision.key:'';
 useEffect(()=>{if(pendingChoiceKey)setQuickControls(false);},[pendingChoiceKey]);
 const myActivation=game?.activation?.playerId===playerId;
 const actionsUsed=game?.activation?.actionsUsed,exploring=game?.activation?.exploring;
 const activeEvocationId=game?.evocationActivation?.evocationId;
 const physicalKind=game?.activation?.physicalAction?.kind;
 const ownEvocationActive=!!playerId&&game?.evocationActivation?.playerId===playerId;
 useEffect(()=>{
  if(phase==='EVOCATION'||ownEvocationActive)setControlTab('evocations');
  else if(phase==='ACTION')setControlTab('phase');
 },[phase,ownEvocationActive]);
 useEffect(()=>{
  setSelectedSlot(null);
  if(phase!=='ACTION'){setToast('');return;}
  setToast(myActivation?(exploring?`Explore: ${exploring} adjacent step${exploring===1?'':'s'} remaining.`:physicalKind?'Resolve your physical action effects, or skip those remaining.':'Your turn · Choose an action: physical, spell, or Momentum.'):'Turn handed to the next mage.');
 },[phase,myActivation,actionsUsed,exploring,activeEvocationId,physicalKind]);
 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(''),3200);return()=>window.clearTimeout(t);},[toast]);
 useEffect(()=>{setRoomInfoShown(true);const t=window.setTimeout(()=>setRoomInfoShown(false),3000);return()=>window.clearTimeout(t);},[selectedRoom,roomInfoKey]);
 const dismissToasts=()=>{setToast('');setMomentToast('');momentQueue.current=[];momentBusy.current=false;};
 // Tell the server our AI pacing preferences (per room; last writer wins).
 useEffect(()=>{localStorage.setItem('slowAi',slowAi?'1':'0');if(playerId&&wsRef.current?.readyState===WebSocket.OPEN)wsRef.current.send(JSON.stringify({type:'SET_AI_SPEED',slow:slowAi}));},[slowAi,playerId]);
 // Moments of another mage's turn: queue new log lines, show one toast at a time.
 const logLen=game?.log.length,gameKey=game?.gameId;
 useEffect(()=>{
  if(!game||!playerId)return;
  const seen=momentSeen.current;
  if(!seen||seen.gameId!==game.gameId||game.log.length<seen.len){momentSeen.current={gameId:game.gameId,len:game.log.length};momentQueue.current=[];return;}
  const fresh=game.log.slice(seen.len);seen.len=game.log.length;
  const acting=game.activation?.playerId??game.evocationActivation?.playerId??game.currentPlayerId;
  if(game.phase!=='ACTION'&&game.phase!=='EVOCATION')return;
  if(!acting||acting===playerId)return;
  for(const line of fresh)momentQueue.current.push(line.length>110?`${line.slice(0,107)}…`:line);
  if(!momentBusy.current)drain();
  function drain(){
   const next=momentQueue.current.shift();
   if(!next){momentBusy.current=false;setMomentToast('');return;}
   momentBusy.current=true;setMomentToast(next);
   window.setTimeout(drain,MOMENT_MS);
  }
 },[logLen,gameKey]);
 const send:Send=action=>{
  if(wsRef.current?.readyState!==WebSocket.OPEN){setError('Server disconnected. Reload to reconnect.');return;}
    if(requestRef.current||playingRef.current)return;
    const requestId=`${Date.now()}-${++requestCount.current}`;
    requestRef.current=requestId;setPending(true);setPickingEmerald(false);
    if(action.type==='PERFORM_MOVEMENT'||action.type==='ACTIVATE_EVOCATION'||action.type==='DISCARD_EXIT')setQuickControls(false);
    if(action.type==='UNDO_ACTION'||action.type==='REDO_ACTION') {
     setSelectedSlot(null);setSelectedRoom(null);setSelectedModelId('');setDummy(false);setExitCardId('');setEffectTargetId('');setHistoryRevision(n=>n+1);
    }
    setError('');wsRef.current.send(JSON.stringify({action,requestId}));
 };
 const continuePhase=()=>{if(game&&playerId)send({type:'ADVANCE_PHASE',playerId,expectedPhase:game.phase,expectedRound:game.round});};
 const join=(create:boolean)=>{
  if(wsRef.current?.readyState!==WebSocket.OPEN){setError('Wait for the server connection.');return;}
  setError('');wsRef.current.send(JSON.stringify({type:create?'CREATE_ROOM':'JOIN',roomId,playerName,password:roomPassword,reconnectToken:localStorage.getItem(`pinkTulip:reconnect:${roomId}`)??''}));
 };
 const startOnlineEntry=()=>{setEntryMode('online');setError('');};
 const startSoloGame=()=>{
  const soloRoomId=`solo-${Date.now()}`;
  setPlayerName('You');
  setRoomId(soloRoomId);
  setRoomPassword('');
  setEntryMode('solo');
  setError('');
 };
 const startSandboxMode=()=>{
  const sandboxRoomId=`sandbox-${Date.now()}`;
  setPlayerName('You');
  setRoomId(sandboxRoomId);
  setRoomPassword('');
  setEntryMode('sandbox');
  setError('');
 };
 useEffect(()=>{
  if((entryMode==='solo'||entryMode==='sandbox')&&connected&&wsRef.current?.readyState===WebSocket.OPEN&&!game){
   const localRoomId=roomId;
   const localPlayerName=entryMode==='solo'?'You':'You';
   setPlayerName(localPlayerName);
   wsRef.current.send(JSON.stringify(entryMode==='sandbox'?{type:'CREATE_SANDBOX',roomId:localRoomId}:{type:'CREATE_ROOM',roomId:localRoomId,playerName:localPlayerName,password:'',reconnectToken:''}));
  }
 },[entryMode,connected,game,roomId]);
 if(!game || !playerId) {
  const alphaPopup=alphaVersionOpen&&<InfoPopup id="alpha-info" title="Alpha version: what is included" onClose={()=>setAlphaVersionOpen(false)}><div className="alpha-version-content">{alphaVersionMarkdown?renderAlphaMarkdown(alphaVersionMarkdown):<p>Loading the alpha overview…</p>}</div></InfoPopup>;
  if(entryMode==='start')return <div className="entry-shell"><div className="entry"><div className="entry-decoration">✺</div><div className="entry-card"><span className="eyebrow">A lodge of ambition and ruin</span><h1>BRW<br/><em>BATTLES</em></h1><p>Choose how you want to begin. Play online with friends, start a solo lodge against AI mages, or open a local sandbox.</p><button type="button" className="alpha-disclaimer" onClick={()=>setAlphaVersionOpen(true)}>This is an Alpha version: see what is included</button><div className="button-row"><button type="button" onClick={startOnlineEntry}>Online play</button><button type="button" className="primary" onClick={startSoloGame}>Solo play</button></div>{isSandboxAvailable()&&<div className="button-row"><button type="button" onClick={startSandboxMode}>Sandbox mode</button></div>}<span className="hint">{connected?'● Connected to the lodge':'○ Connecting to server…'}</span>{error&&<p className="error" role="alert">{error}</p>}</div>{alphaPopup}</div><SiteFooter/></div>;
  return <div className="entry-shell"><div className="entry"><div className="entry-decoration">✺</div><div className="entry-card"><span className="eyebrow">A lodge of ambition and ruin</span><h1>BRW<br/><em>BATTLES</em></h1><p>A {MIN_MAGES}–{MAX_MAGES} mage online battle. Build your grimoire. Shape the lodge. Claim BRW.</p><button type="button" className="alpha-disclaimer" onClick={()=>setAlphaVersionOpen(true)}>This is an Alpha version: see what is included</button><label>Mage name<input value={playerName} maxLength={32} onChange={e=>setPlayerName(e.target.value)}/></label><label>Room name<input value={roomId} maxLength={48} onChange={e=>setRoomId(e.target.value)}/></label><label>Room password<input type="password" autoComplete="current-password" value={roomPassword} maxLength={128} onChange={e=>setRoomPassword(e.target.value)}/></label><span className="hint">Optional for public rooms. Password-protected rooms require a password of at least 8 characters.</span><div className="button-row"><button disabled={!connected} onClick={()=>join(false)}>Join room</button><button className="primary" disabled={!connected} onClick={()=>join(true)}>Create room</button></div><span className="hint">{connected?'● Connected to the lodge':'○ Connecting to server…'}</span>{error&&<p className="error" role="alert">{error}</p>}{roomList.length>0&&<div className="room-list"><h3>Open lodges</h3>{roomList.map(r=><button key={r.id} onClick={()=>setRoomId(r.id)}><b>{r.passwordProtected?'🔒 ':''}{r.id}</b><span>{r.players}/{MAX_MAGES} · {r.status}{r.mages?`: ${r.mages.join(', ')}`:''}</span></button>)}</div>}</div>{alphaPopup}</div><SiteFooter/></div>;
 }
 const me=game.players.find(p=>p.id===playerId)!;
 const isHost=game.hostId===me.id;
 const paused=game.phase!=='LOBBY'&&!game.players.every(p=>p.connected);
 const enabled=connected&&!paused&&!game.pendingDecision;
 const myTurn=game.phase==='ACTION'&&game.currentPlayerId===me.id&&enabled&&!game.evocationActivation;
 const active=game.activation;
 const sandbox=!!game.sandbox;
 const turnActionsRemaining=myTurn?Math.max(0,turnActionLimit(game)-(active?.actionsUsed??0)):0;
 const inStart=isInStartingRoom(game,me);
 const activeEvocation=game.evocations.find(e=>e.id===game.evocationActivation?.evocationId);
 const movingEvocation=enabled&&game.evocationActivation?.playerId===me.id&&!!game.evocationActivation?.moving&&(game.evocationActivation?.movesRemaining??0)>0&&activeEvocation;
 const actingPlayer=enabled&&(game.phase==='ACTION'||game.phase==='EVOCATION')?game.players.find(p=>p.id===game.currentPlayerId):undefined;
 const orderStartId=game.firstPlayerId ?? game.currentPlayerId ?? game.players[0]?.id ?? null;
 const orderStartIndex=orderStartId===null?0:Math.max(0,game.players.findIndex(player=>player.id===orderStartId));
 const mapPlayerOrder=orderStartId===null?[...game.players]:[...game.players.slice(orderStartIndex),...game.players.slice(0,orderStartIndex)];
 // The free Evocation-phase activation is mine to make, or my activated model still needs finishing.
 const evocationDue=game.evocationActivation?game.evocationActivation.playerId===me.id:game.phase==='EVOCATION'&&game.currentPlayerId===me.id&&game.evocations.some(e=>e.playerId===me.id&&!e.activated);
 const turnActionsUsed=active?.actionsUsed??0;
 const showHistory=!sandbox&&!!game.history&&(game.history.canUndo||game.history.canRedo);
 const cellExitRequired=mustLeaveCell(game,me);
 const exitCards=getDiscardMoveCards(me,active?.playerId===me.id?active:null);
 const readyExitCard=!!exitCardId&&exitCards.some(card=>card.id===exitCardId);
 const momentumUsable=myTurn&&!pending&&!active?.physicalAction&&!active?.exploring&&!active?.forge&&exitCards.length>0&&(active?.actionsUsed??2)<2;
 // Momentum mode ends as soon as it can no longer be used (discard resolved, action spent, turn over).
 const momentumOn=!!exitCardId&&momentumUsable;
 const endTurnDisabled=pending||cellExitRequired||!!active?.physicalAction||!!active?.exploring||!!active?.forge||(turnActionsUsed<1&&!active?.spellsCast&&!active?.discardedExit);
 const openQuickControls=(tab:ControlTab)=>{
  quickOpener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setControlTab(tab);setQuickMode(true);setQuickControls(true);
  window.requestAnimationFrame(()=>document.querySelector<HTMLElement>('#lodge-controls .back-to-map')?.focus({preventScroll:true}));
 };
 const closeQuickControls=()=>{setQuickControls(false);quickOpener.current?.focus({preventScroll:true});};
 // Dock icons toggle their window: a second tap on the open one minimizes it back to the map.
 const toggleQuickControls=(tab:ControlTab)=>{if(quickControls&&controlTab===tab)closeQuickControls();else openQuickControls(tab);};
 const toggleRetinue=(playerId:string)=>{
  setRetinueVisible(prev=>({...prev,[playerId]:!prev[playerId]}));
  setControlTab('evocations');
 };
 const viewRetinue=(ownerId:string)=>{
  if(ownerId!==me.id)setRetinueVisible(prev=>({...prev,[ownerId]:true}));
  openQuickControls('evocations');
 };
 const printedPrepared=active?.physicalAction?null:selectedSlot?me.prepared[selectedSlot]:null;
 const printedSpell=printedPrepared?.card??null;
 // Enhancements change targeting only when the other revealed spells show the symbols.
 const spell=printedSpell?getSpellForSide(game,me,printedSpell,printedPrepared?.side):null;
 const activatingSpell=!!spell&&['TRAP','PROTECTION'].includes(getSpellType(spell));
 const nextSlot=(['slot1','slot2','slot3'] as Slot[]).find(key=>me.prepared[key]&&!me.prepared[key]!.used);
 const spellModelsInRoom=(room:Room)=>!spell||room.startingFor||inStart?[]:targetModels(game).filter(t=>spellCanTargetModel(spell,me.id,t.playerId,t.evocation?'EVOCATION':'MAGE')&&spellFilterAllows(spell,me.id,{playerId:t.playerId,evocation:game.evocations.find(e=>e.id===t.id)})&&!ignoresSpellFrom(game,t.id,me.id)&&room.tiles.some(h=>hexKey(h)===hexKey(t.position))&&spellReaches(game,spell,me.wizard.position,t.position));
 const canTarget=(room:Room)=>{
  if(!spell||activatingSpell||room.startingFor||inStart)return false;
  if(spell.target==='ROOM'||dummy&&canUseSpellDummy(spell))return room.tiles.some(h=>spellReaches(game,spell,me.wizard.position,h));
  return spellModelsInRoom(room).length>0;
 };
 const room=game.board.rooms.find(r=>r.id===selectedRoom);
 // Room-targeted activations are answered on the map and confirmed in the top bar.
 const emeraldCtx=pickingEmerald&&myTurn?physicalContext(game,me,effectTargetId):null;
 const emeraldPicking=!!emeraldCtx&&!!active?.physicalAction&&!active.roomEffectUsed&&!active.exploring&&emeraldCtx.roomAvailable&&roomEffectNeedsTarget(emeraldCtx.currentEffect);
 const pendingDecision=game.pendingDecision;
 const choiceDecision=pendingDecision?.kind==='CHOICE'&&pendingDecision.playerId===me.id&&isRoomChoice(pendingDecision)?pendingDecision:null;
 const choiceRoomId=choiceDecision&&choicePick?.key===choiceDecision.key?choicePick.roomId:'';
 const mapPick=choiceDecision
  ?{prompt:choiceDecision.prompt,rooms:new Set(choiceDecision.options.map(o=>o.roomId!)),chosen:choiceRoomId,cancelLabel:choiceDecision.optional?'Decline':'',select:(id:string)=>setChoicePick({key:choiceDecision.key,roomId:id})}
  :emeraldPicking&&emeraldCtx
  ?{prompt:'Choose the target room for this room effect.',rooms:new Set(emeraldCtx.effectTargets.map(r=>r.id)),chosen:effectTargetId||emeraldCtx.currentRoom?.id||'',cancelLabel:'Cancel',select:(id:string)=>setEffectTargetId(id===emeraldCtx.currentRoom?.id?'':id)}
  :null;
 const beginRoomPick=()=>{setEffectTargetId('');setSelectedSlot(null);setSelectedRoom(null);setPickingEmerald(true);if(quickControls)closeQuickControls();};
 const confirmMapPick=()=>{
  if(pending||!mapPick?.chosen)return;
  if(choiceDecision){const option=choiceDecision.options.find(o=>o.roomId===mapPick.chosen);if(option)send({type:'RESPOND_CHOICE',playerId:me.id,key:choiceDecision.key,choiceId:option.id});}
  else if(emeraldCtx)send(emeraldCtx.activateRoom(me.id));
 };
 const cancelMapPick=()=>{
  if(choiceDecision){if(!pending)send({type:'RESPOND_CHOICE',playerId:me.id,key:choiceDecision.key});}
  else setPickingEmerald(false);
 };
 const pickBar=mapPick&&<div className="room-pick-bar" role="group" aria-label="Choose a room on the map">
  <div role="status" aria-live="polite"><span className="eyebrow">Choose a room</span><strong>{mapPick.prompt}</strong><small>{mapPick.chosen?`Selected: ${game.board.rooms.find(r=>r.id===mapPick.chosen)?.name??''}`:'Click a highlighted room on the map.'}</small></div>
  <div className="room-pick-actions"><button type="button" className="primary" disabled={pending||!mapPick.chosen} onClick={confirmMapPick}>Confirm room</button>{mapPick.cancelLabel&&<button type="button" disabled={pending} onClick={cancelMapPick}>{mapPick.cancelLabel}</button>}</div>
 </div>;
 const cast=()=>{
  if(!selectedSlot||!spell)return;
  if(activatingSpell && !dummy) {
  send({type:'ACTIVATE_SPELL',playerId:me.id,slot:selectedSlot});
   setSelectedSlot(null);
   return;
  }
  if(!room||!canTarget(room))return;
  const candidates=spellModelsInRoom(room);
  const target=candidates.find(t=>t.id===selectedModelId)??candidates[0];
  const targeting=spell.target==='ROOM'||dummy?{roomId:room.id,...(dummy?{dummy:true}:{})}:target?.evocation?{targetEvocationId:target.id}:{targetPlayerId:target?.id};
  send({type:'CAST_SPELL',playerId:me.id,slot:selectedSlot,...targeting});
  setSelectedSlot(null);
 };
 const targetModes=spell&&!activatingSpell&&canUseSpellDummy(spell)?<>
      <div className="button-row target-mode">
       <button type="button" className={!dummy?'primary':''} aria-pressed={!dummy} onClick={()=>{setDummy(false);setSelectedRoom(null);setSelectedModelId('');}}>Target model</button>
       <button type="button" className={dummy?'primary':''} aria-pressed={dummy} onClick={()=>{setDummy(true);setSelectedRoom(null);setSelectedModelId('');}}>Target dummy · no damage</button>
      </div>
      {dummy&&<p className="hint dummy-target-help">Select any non-starting room in spell range, occupied or empty. Infinite range ignores line of sight. Only printed room instability resolves. Damage, healing, conversion and model-bound effects are ignored. The spell still costs its card and 1 turn action.</p>}
     </>:null;
 const selectedCardId=selectedSlot?me.prepared[selectedSlot]?.card.id:undefined;
 const dockedModes=!quickControls&&game.phase==='ACTION'&&targetModes?<>{targetModes}</>:null;
const toggleMomentumCard=(cardId:string)=>{setExitCardId(old=>old===cardId?'':cardId);setSelectedSlot(null);setSelectedRoom(null);setSelectedModelId('');setDummy(false);if(cardId!==exitCardId){if(quickControls)closeQuickControls();setToast('Choose an adjacent highlighted room to move there.');}};
const momentumCandidate=momentumUsable?exitCards.find(e=>e.id===momentumConfirm):undefined;
const momentumSlot=momentumCandidate?(Object.keys(me.prepared) as Slot[]).find(key=>me.prepared[key]?.card.id===momentumCandidate.id):undefined;
const castLockReason=!momentumSlot?'':inStart?'Leave your starting room before casting spells.':momentumSlot==='rapid'?'':active?.sequencedSpellUsed?'You already cast a numbered spell this turn; only your Quick spell can be cast as another action.':momentumSlot!==nextSlot?'Numbered spells are cast in order 1 → 2 → 3.':'';
const momentumPopup=momentumCandidate?createPortal(<div className="tray-popup momentum-popup" role="dialog" aria-label="Confirm Momentum"><strong>Momentum</strong>{castLockReason&&<p className="hint">Cannot cast now: {castLockReason}</p>}<p>Discard {momentumCandidate.name} to move 1 space. Costs 1 turn action and no physical token.</p><div className="button-row"><button type="button" className="primary" onClick={()=>{toggleMomentumCard(momentumCandidate.id);setMomentumConfirm('');}}>Confirm Momentum</button><button type="button" onClick={()=>setMomentumConfirm('')}>Cancel</button></div></div>,document.body):null;
const choiceCard=spellChoice&&spellChoice===selectedCardId?exitCards.find(e=>e.id===spellChoice):undefined;
const spellChoicePopup=choiceCard?createPortal(<div className="tray-popup spell-choice-popup" role="dialog" aria-label={activatingSpell?'Activate or Momentum':'Cast or Momentum'}><strong>{choiceCard.name}</strong><p>{activatingSpell?'Activate this spell face down, or discard it to move 1 space.':'Cast this spell, or discard it to move 1 space.'}</p><div className="button-row">{activatingSpell?<button type="button" className="primary" disabled={pending||!myTurn||turnActionsRemaining===0} onClick={()=>{setSpellChoice('');cast();}}>Activate</button>:<button type="button" className="primary" onClick={()=>setSpellChoice('')}>Cast</button>}<button type="button" onClick={()=>{setSpellChoice('');toggleMomentumCard(choiceCard.id);}}>Momentum</button><button type="button" onClick={()=>{setSpellChoice('');setSelectedSlot(null);setSelectedRoom(null);}}>Cancel</button></div></div>,document.body):null;
const renderPrepared=(key:Slot,i:number)=>{const c=me.prepared[key];if(!c)return null;const cardId=c.card.id;const momentumCard=momentumUsable&&exitCards.some(e=>e.id===cardId);const orderLocked=!sandbox&&key!=='rapid'&&(key!==nextSlot||!!active?.sequencedSpellUsed);const castBlocked=pending||!myTurn||turnActionsRemaining===0||inStart||!!active?.physicalAction||!!active?.exploring||!!active?.forge||c.used;return <SpellCard key={key} card={c.card} half side={c.side??'LIGHT'} used={c.used} label={key==='rapid'?'✧ Quick':`Spell ${i+1}`} selected={momentumOn?cardId===exitCardId:key===selectedSlot} dimmed={(orderLocked||inStart)&&!momentumOn} disabled={momentumCard?false:momentumOn||castBlocked||orderLocked} onClick={momentumCard&&momentumOn?()=>toggleMomentumCard(cardId):momentumCard&&(orderLocked||inStart)?()=>setMomentumConfirm(cardId):()=>{const face=getSpellForSide(game,me,c.card,c.side);const hidden=['TRAP','PROTECTION'].includes(getSpellType(face));setSpellChoice(selectedSlot!==key&&momentumCard&&!castBlocked&&!orderLocked?cardId:'');setSelectedSlot(old=>old===key?null:key);setSelectedRoom(!hidden&&selectedSlot!==key&&face.target==='SELF'?game.board.rooms.find(r=>r.tiles.some(h=>hexKey(h)===hexKey(me.wizard.position)))?.id??null:null);setSelectedModelId('');setDummy(false);setExitCardId('');if(quickControls)closeQuickControls();setToast(hidden?'Confirm activation. No room or target is chosen.':face.target==='SELF'?'Your mage is selected. Confirm the spell to cast on yourself.':'Choose a highlighted room, then an eligible target.');}}/>;};
 const panelOwnsGrid=game.phase==='ACTION'&&game.currentPlayerId===me.id&&!game.evocationActivation;
 const quickCard=renderPrepared('rapid',slotKeys.indexOf('rapid'));
 const numberedCards=slotKeys.filter(k=>k!=='rapid').map(k=>renderPrepared(k,slotKeys.indexOf(k)));
 const castControls=<>
    {game.phase==='ACTION'&&<section className="phase-panel cast-panel"><div className="section-heading"><div><h2></h2></div>{!myTurn&&<span className="badge">{me.passed?'Passed':'Waiting'}</span>}</div>
    {inStart&&<div className="notice">Leave your starting room with Explore or Momentum (discarding any unused prepared spell) before casting or attacking.</div>}
      {panelOwnsGrid?<PhysicalActionsPanel key={historyRevision} game={game} me={me} enabled={enabled} pending={pending} exitCardId={exitCardId} setExitCardId={setExitCardId} effectTargetId={effectTargetId} setEffectTargetId={setEffectTargetId} beginRoomPick={beginRoomPick} openEvocations={()=>setControlTab('evocations')} clearSpell={()=>{setSelectedSlot(null);setSelectedRoom(null);setSelectedModelId('');setDummy(false);}} quickCard={quickCard} preparedCards={numberedCards} send={send}/>:<div className="cards prepared">{slotKeys.map(renderPrepared)}</div>}
    {spell&&<>
    {activatingSpell}
    {spell.ongoing&&!dummy}
     {quickControls&&<>{targetModes}</>}
    </>}
    </section>}
 </>;
   // During your action, the spell and action tray sits below the map instead of inside the floating Phase panel.
   const spellTray=panelOwnsGrid?<section className="spell-tray" aria-label="Spells and physical actions">{castControls}</section>:null;
   const questsOpen=quickControls&&controlTab==='quests';
   const trayHidden=panelOwnsGrid&&(!!active?.physicalAction||!!spell&&!!activatingSpell||!!choiceCard||questsOpen);
   const phaseOverlayText=`Round ${game.round} · ${phaseInfo[game.phase][1]} · ${phaseInfo[game.phase][2]}`;
   return <div className={`app${panelOwnsGrid?' has-spell-tray':''}${trayHidden?' tray-hidden':''}`}>
  <div className="top-hud">
  <div className="top-hud-bar"><div className="phase-string-overlay" role="status" aria-live="polite">{phaseOverlayText}</div></div>
  {momentumOn&&<div className="notice top-hud-notice momentum-help" role="status"><b>Momentum</b><button type="button" onClick={()=>setExitCardId('')}>Cancel Momentum</button></div>}
  {error&&<div className="error notice top-hud-notice" role="alert">{error}</div>}
  {paused&&<div className="notice top-hud-notice">Game paused. Waiting for the disconnected mage to rejoin room <b>{roomId}</b>.</div>}
  {actingPlayer&&<div className="turn-banner" style={mageStyle(actingPlayer.id)}><span className="acting-mage-icon" aria-hidden="true">{emoji[actingPlayer.id]}</span><div className="turn-banner-text" role="status" aria-live="polite"><span className="eyebrow">{actingPlayer.id===me.id?'Your turn':'Mage acting'}</span><strong>{actingPlayer.name}</strong><small>{game.evocationActivation?'Controlling an evocation':game.phase==='EVOCATION'?'Choosing an evocation':'Taking an Action turn'}</small></div>
  {(showHistory||myTurn)&&<div className="turn-banner-controls">
    {myTurn&&active?.forge&&<ForgeBannerActions game={game} me={me} pending={pending} send={send}/>}
    {myTurn&&active?.physicalAction&&!active.forge&&<PhysicalBannerActions game={game} me={me} pending={pending} effectTargetId={effectTargetId} beginRoomPick={beginRoomPick} send={send}/>}
    {showHistory&&<div className="turn-history" role="group" aria-label="Action history"><button type="button" aria-label="Undo action" title={game.history?.undoLabel?`Undo: ${game.history.undoLabel}`:undefined} disabled={!enabled||pending||!game.history?.canUndo} onClick={()=>{setHistoryRevision(n=>n+1);send({type:'UNDO_ACTION',playerId:me.id});}}><span aria-hidden="true">↶ </span>Undo</button><button type="button" aria-label="Redo action" title={game.history?.redoLabel?`Redo: ${game.history.redoLabel}`:undefined} disabled={!enabled||pending||!game.history?.canRedo} onClick={()=>send({type:'REDO_ACTION',playerId:me.id})}>Redo<span aria-hidden="true"> ↷</span></button></div>}
    {myTurn&&cellExitRequired&&<small className="cell-exit-reminder" role="status">Use your last action to leave the cell.</small>}
    {myTurn&&!sandbox&&<button type="button" className="primary end-turn" disabled={endTurnDisabled} onClick={()=>{setExitCardId('');send({type:'END_ACTIVATION',playerId:me.id});}}>End turn <span className="turn-action-count">({turnActionsUsed}/{turnActionLimit(game)})</span></button>}
   </div>}
    {ownEvocationActive&&<ActiveEvocationControls game={game} playerId={me.id} enabled={enabled} pending={pending} send={send}/>}
    {pickBar}
  </div>}
  {!actingPlayer&&pickBar&&<div className="turn-banner">{pickBar}</div>}
  </div>
  {moonOverlay!==null&&<div className="phase-overlay" role="dialog" aria-modal="true" aria-label={`Entering ${moonOverlay===2?'second':'third'} moon`} onClick={()=>setMoonOverlay(moonQueue.current.shift()??null)}><h1>Entering {moonOverlay===2?'second':'third'} moon</h1><small>Click to continue</small></div>}
  {moonOverlay===null&&overlay&&<div className="phase-overlay" role="status" onClick={()=>setOverlay(null)}><span>{phaseInfo[overlay][0]}</span><small>ROUND {game.round}</small><h1>{phaseInfo[overlay][1]}</h1><p>{phaseInfo[overlay][2]}</p><small>Click to continue</small></div>}
  {toast&&!momentToast&&<div className="toast" role="status" onClick={dismissToasts}>{toast}</div>}
  {momentToast&&<div className="toast moment-toast" role="status" aria-live="polite" onClick={dismissToasts}>{momentToast}</div>}
  <CombatFeedback game={game} feedback={feedback}/>
  <SoulTithePrompt game={game} viewerId={me.id} connected={connected&&!paused} pending={pending} send={send}/>
  <ReactiveSpellPrompt game={game} viewerId={me.id} connected={connected&&!paused} pending={pending} send={send}/>
  <ChoicePrompt game={game} viewerId={me.id} connected={connected&&!paused} pending={pending} send={send}/>
  {spell&&activatingSpell&&!game.pendingDecision&&!choiceCard&&<ActivationConfirmation card={spell} disabled={pending||!myTurn||turnActionsRemaining===0} onConfirm={cast} onCancel={()=>{setSelectedSlot(null);setSelectedRoom(null);}}/>}
  <main>
   <div className="game-column">
    <ControlBanner selected={controlTab} floating={quickControls} onClose={closeQuickControls}
    phase={<>
    {game.phase==='LOBBY'&&<LobbyPanel game={game} me={me} connected={connected} pending={pending} send={send}/>}
    {game.phase==='SETUP'&&<SetupPanel game={game} me={me} connected={connected} pending={pending} send={send}/>}
    {game.phase==='BLACK_ROSE'&&<section className="phase-panel event-panel"><span className="eyebrow">Event revealed · Round {game.round}</span>{game.usedEvent&&<div className="event-panel-image"><EventImage event={game.usedEvent}/></div>}<h2>✺ {game.usedEvent?.name}{game.usedEvent?.crown&&<span className="event-crown" title="The last player becomes first"> ♛</span>}</h2><p>{game.usedEvent?.description}</p><div className="notice">{eventNotice(game.usedEvent)}</div><p className="hint">At the end of BR, discard excess active quests to meet your limit of {me.questLimit}; completed quests do not count. Study and its 2 grimoire draws wait until all mages meet their limits.</p>{game.blackRoseResolved?<fieldset disabled={!enabled||pending}><QuestLimitPanel key={`quests-${game.round}`} me={me} send={send}/></fieldset>:<><fieldset disabled={!enabled||pending}><RoseQuestDiscardPanel game={game} me={me} send={send}/></fieldset>{isHost?<button className="primary" disabled={!enabled||pending} onClick={continuePhase}>Receive quests & begin Study →</button>:<p className="waiting">Waiting for the creator to begin Study…</p>}</>}</section>}
    {game.phase==='STUDY'&&<fieldset disabled={!enabled||pending}><StudyPanel key={`study-${game.round}`} game={game} me={me} send={send}/></fieldset>}
    {game.phase==='PREPARATION'&&<fieldset disabled={!enabled||pending}><PreparationPanel key={`prep-${game.round}`} me={me} send={send}/></fieldset>}
    {game.phase==='CLEANUP'&&<section className="phase-panel"><span className="eyebrow">The end of the round</span><h2>❖ The lodge settles</h2><p>Full rooms have rebuilt, awarded contribution points and returned their cubes once. They accept no more instability; their double specials are now ready. Endgame follows Cleanup when any mage or the BR reaches 30 VP; there is no round limit.</p>{isHost?<button className="primary" disabled={!enabled||pending} onClick={continuePhase}>Begin round {game.round+1} →</button>:<p className="waiting">Waiting for the creator to begin the next round…</p>}</section>}
    {game.phase==='GAME_OVER'&&<section className="phase-panel victory"><span className="eyebrow">The Rose has chosen</span><h2>♛ {game.winner?ownerName(game,game.winner):'The lodge'} wins</h2><p>{[...game.players.map(p=>`${p.name}: ${p.victoryPoints} VP`),`BR: ${game.blackRose.victoryPoints} VP`].join(' · ')}</p><p className="hint">{game.endgameScored?'Final majorities and first-player bonus included.':'Final scores are being resolved.'}</p><button onClick={()=>location.reload()}>Return to lobby</button></section>}
    {game.phase==='EVOCATION'&&<div className="control-waiting"><h2>{phaseInfo[game.phase][0]} {phaseInfo[game.phase][1]}</h2><p>{phaseInfo[game.phase][2]}</p><p className="hint">Use the dock below for Evocations, Quests and Events.</p></div>}
    {game.phase==='ACTION'&&<>{!panelOwnsGrid&&<div className="control-waiting"><h2>{phaseInfo[game.phase][0]} {phaseInfo[game.phase][1]}</h2><p>{game.evocationActivation?'An evocation is active. Open Evocations to continue.':`${game.players.find(p=>p.id===game.currentPlayerId)?.name??'Another mage'} is acting.`}</p></div>}{panelOwnsGrid?null:castControls}</>}
    <ActiveSpellsPanel game={game} viewerId={me.id} send={send} disabled={!enabled||pending}/>
    {sandbox&&<SandboxPanel game={game} me={me} pending={pending} send={send} setSelectedSlot={setSelectedSlot}/>}
    <div className="map-controls" role="group" aria-label="Map controls"><span className="eyebrow">Map</span><div className="board-tools"><ZoomControls zoom={boardZoom.zoom} onZoomIn={boardZoom.zoomIn} onZoomOut={boardZoom.zoomOut} onReset={boardZoom.resetZoom}/><label className="board-effect-switch"><input type="checkbox" checked={showRoomEffects} onChange={event=>setShowRoomEffects(event.target.checked)}/> Effects</label>{canSave&&!sandbox&&game.phase!=='LOBBY'&&game.phase!=='GAME_OVER'&&<button type="button" className="info-button" onClick={()=>wsRef.current?.send(JSON.stringify({type:'SAVE_SESSION'}))}>Save</button>}<button type="button" className="info-button" aria-pressed={slowAi} title="Pace AI turns so each move is shown as a toast" onClick={()=>setSlowAi(v=>!v)}>Slow AI: {slowAi?'on':'off'}</button><button type="button" className="info-button" aria-label="Lodge information" onClick={()=>setInfoPopup('lodge')}>ⓘ Info</button></div></div>
    <SiteFooter/>
    </>}
     evocations={<>
      {game.phase==='EVOCATION'&&<section className="evocation-phase"><span className="eyebrow">After the mages act</span><h2>Evocation phase</h2><p>{game.currentPlayerId===me.id?'Choose an unused evocation from your retinue.':`${game.players.find(p=>p.id===game.currentPlayerId)?.name} is controlling their evocations.`} Each model activates once. Move and attack in either order, or use only one; attacks target an enemy in the same room. Active controls are in the top banner.</p></section>}
      <EvocationsPanel game={game} playerId={me.id} viewerId={me.id} enabled={enabled} pending={pending} send={send}/>
      <div className="opponent-retinue-toggles" role="group" aria-label="Opponent retinues">{game.players.filter(p=>p.id!==me.id).map(p=><button key={p.id} className="mini-toggle" aria-label={`${retinueVisible[p.id]?'Hide':'Show'} evocations for ${p.name} (${getMageEvocationCount(game,p.id)})`} aria-expanded={!!retinueVisible[p.id]} aria-controls={`retinue-${p.id}`} onClick={()=>toggleRetinue(p.id)}>{retinueVisible[p.id]?'Hide':'Show'} {p.name} evocations ({getMageEvocationCount(game,p.id)})</button>)}</div>
      {game.players.filter(p=>p.id!==me.id).map(p=><div key={p.id} hidden={!retinueVisible[p.id]}><EvocationsPanel game={game} playerId={p.id} viewerId={me.id} enabled={enabled} pending={pending} send={send}/></div>)}
      <EvocationSupply game={game}/>
     </>}
    quests={<QuestsPanel game={game} me={me} disabled={!enabled||pending} send={send}/>}
    events={<EventBoard game={game}/>} 
    mages={<MageRoster game={game} viewerId={me.id} actingPlayerId={actingPlayer?.id} onViewRetinue={viewRetinue}/>}
    />
    {spellTray}
    {momentumPopup}
    {spellChoicePopup}
    <section className="board-panel board-background">
      {game.phase!=='LOBBY'&&<MageHud game={game} players={mapPlayerOrder} actingPlayerId={actingPlayer?.id} onDetails={()=>openQuickControls('mages')}/>}
      {playedCards[0]&&<aside className="map-played-card" role="status" aria-label={`Card played by ${ownerName(game,playedCards[0].entry.ownerId)}`}><span className="eyebrow">Played by {ownerName(game,playedCards[0].entry.ownerId)}</span><SpellCard card={playedCards[0].entry.card} half side={playedCards[0].entry.side??'LIGHT'} label={playedCards[0].entry.role==='TRIGGERED'?'Revealed card':'Card played'} disabled/></aside>}
      <div className="board-viewport" ref={boardZoom.setViewport} style={boardZoom.viewportStyle} tabIndex={0} role="region" aria-label="Scrollable lodge board"><svg className="board" style={boardZoom.boardStyle} viewBox="-210 -165 420 330" role="group" aria-label="Hexagonal lodge board">{game.board.rooms.map(r=>{
      const h=r.tiles[0],x=(h.q+h.r/2)*62,y=h.r*54;
      const occupants=game.players.filter(p=>r.tiles.some(tile=>hexKey(p.wizard.position)===hexKey(tile)));
      const summons=game.evocations.filter(e=>r.tiles.some(tile=>hexKey(e.position)===hexKey(tile)));
      const modelLayout=roomModelLayout(occupants.length+summons.length);
      const contributions=Object.entries(r.cubesByPlayer).filter(([,n])=>n>0);
      const segments=cubeSegments(r.cubesByPlayer,r.instability,r.instabilityLimit);
      const evocationReachable=!!movingEvocation&&(game.evocationActivation?.movesRemaining??0)>0&&hexDistance(h,movingEvocation.position)===1&&!r.startingFor;
      const mageReachable=myTurn&&(!!active?.exploring||readyExitCard&&turnActionsRemaining>0&&!active?.physicalAction)&&hexDistance(h,me.wizard.position)===1&&!r.startingFor;
      // A Forge move names the exact adjacent tile, which matters for rooms of several hexes.
      const forgeMoving=myTurn&&active?.forge?.steps[active.forge.index]==='move';
      const forgeTile=forgeMoving&&!r.startingFor?r.tiles.find(tile=>hexDistance(tile,me.wizard.position)===1):undefined;
      const reachable=active?.forge?!!forgeTile:evocationReachable||mageReachable;
      const targetable=!mapPick&&myTurn&&turnActionsRemaining>0&&!!spell&&canTarget(r);
      const pickable=!!mapPick&&mapPick.rooms.has(r.id);
      const choose=()=>{
      if(pending)return;
      setRoomInfoKey(n=>n+1);
      if(mapPick){if(pickable)mapPick.select(r.id);return;}
      if(myTurn&&active?.forge){if(forgeTile)send({type:'FORGE_MOVE',playerId:me.id,destination:forgeTile});else{setSelectedRoom(r.id);setSelectedModelId('');}return;}
      if(evocationReachable)send({type:'EVOCATION_STEP',playerId:me.id,destination:h});
      else if(mageReachable&&exitCardId&&!active?.exploring){send({type:'DISCARD_EXIT',playerId:me.id,cardId:exitCardId,destination:h});setExitCardId('');}
      else if(reachable)send({type:'EXPLORE_STEP',playerId:me.id,destination:h});
      else {setSelectedRoom(r.id);setSelectedModelId('');}
      };
      return <g key={r.id} data-room-id={r.id} data-color={r.color??undefined} transform={`translate(${x},${y})`} className={`hex ${occupants.some(p=>p.id===actingPlayer?.id)?'acting-room':''} ${r.reconstructed?'rebuilt':''} ${r.startingFor?'start-room':''} ${r.id==='room-0,0'?'central':''} ${selectedRoom===r.id?'selected':''} ${reachable||targetable||pickable?'reachable':''} ${pickable&&mapPick?.chosen===r.id?'pick-chosen':''}`} role="button" tabIndex={0} aria-label={`${r.name}, ${r.startingFor?'protected starting room':roomStatus(r)}${!r.reconstructed?contributions.map(([id,n])=>`, ${ownerName(game,id)}: ${n} cubes`).join(''):''}${occupants.map(p=>`, ${p.name}`).join('')}${summons.map(e=>`, ${e.name} #${evocationNumber(game,e)} of ${ownerName(game,e.assignedTo??e.playerId)}`).join('')}`} onClick={choose} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}}}>
      <title>{r.name}{r.color?` · ${r.color}`:''} · {getRoomEffect(r)?ROOM_EFFECT_LABELS[getRoomEffect(r)!]:'Protected starting room'}{r.reconstructed?` · Rebuilt · ${roomStatus(r)}`:` · Rewards ${r.rewards.join('/')} VP`}</title><polygon points="0,-33 29,-16 29,16 0,33 -29,16 -29,-16"/>
          <FeedbackPulse feedback={feedback} kind="ROOM" targetId={r.id} svg/>
          <RoomTrapTokens game={game} viewerId={me.id} roomId={r.id}/>
      <text className={`room-name${showRoomEffects?' room-effect-name':''}`} aria-hidden="true">{(showRoomEffects?roomEffectLines(getRoomEffect(r)?ROOM_EFFECT_LABELS[getRoomEffect(r)!]:'Protected starting room'):roomNameLines(r.name)).map((line,i)=><tspan x={0} y={(showRoomEffects?-27:-21)+i*(showRoomEffects?5:7)} key={i}>{line}{i===0?' ':''}</tspan>)}</text>
          {occupants.length?occupants.map((p,i)=>{const token=modelLayout(i),radius=token.radius*1.12;return <g key={p.id} transform={`translate(${token.x},${token.y})`}><FeedbackPulse feedback={feedback} kind="MAGE" targetId={p.id} svg/><g className={p.id===actingPlayer?.id?'acting-mage-token':''} data-mage-id={p.id} style={mageStyle(p.id)}><title>{p.name} · {MAGE_COLOR_NAMES[p.id]}</title><circle className="mage-token-disc" r={radius}/><text className="occupants" style={{fontSize:radius*1.8}} y={radius*.6}>{emoji[p.id]}</text></g><ModelEffectMarkers game={game} viewerId={me.id} modelId={p.id} radius={radius}/></g>;}):!summons.length&&<text className="empty-room-icon" y={0}>{r.startingFor?'⌂':r.reconstructed?'❖':r.id==='room-0,0'?'✺':'·'}</text>}
          {summons.length>0&&<g className="evocation-markers">{summons.map((e,i)=>{const token=modelLayout(occupants.length+i);const big=e.kind==='COLOSSUS',tr=big?token.radius*1.35:token.radius,nightmare=e.archetype==='NIGHTMARE',colorOwner=nightmare?e.assignedTo??e.playerId:e.playerId;return <g className={`evocation-marker${big?' big-evocation':''}${nightmare?' nightmare-marker':''}`} data-evocation-id={e.id} data-owner-id={colorOwner} style={mageStyle(colorOwner)} transform={`translate(${token.x},${token.y})`} key={e.id}><title>{ownerName(game,colorOwner)} · {e.name} #{evocationNumber(game,e)}</title><FeedbackPulse feedback={feedback} kind="EVOCATION" targetId={e.id} svg/>{nightmare?<path className="nightmare-crescent" d="M 0 -5 A 5 5 0 1 0 0 5 A 3 5 0 1 1 0 -5 Z" transform={`rotate(${((e.slot??1)-1)*90}) scale(${tr/5})`}/>:<circle className="mage-token-disc evocation-token-disc" r={tr}/>}<text aria-hidden="true" style={{fontSize:tr*1.2}} y={tr*.4}>{evocationIcon(e)}</text><ModelEffectMarkers game={game} viewerId={me.id} modelId={e.id} radius={tr}/></g>;})}</g>}
      {r.startingFor?<text className="start-label" y={17}>START</text>:r.reconstructed?<g className={`rebuilt-badge ${r.specialUsed?'used':'ready'}`}><rect x={-18} y={10} width={36} height={12} rx={3}/><text y={18.5}>{roomStatus(r)}</text></g>:<g className="capacity-badge">
      <rect className="capacity-background" x={-18} y={10} width={36} height={12} rx={3}/>
      {segments.length?segments.map(segment=><rect className="capacity-fill" data-owner-id={segment.id} data-cubes={segment.count} key={segment.id} x={-17+34*segment.start} y={11} width={34*segment.fraction} height={10} style={{fill:ownerColor(segment.id)}}/>):<rect className="capacity-fill" x={-17} y={11} width={0} height={10}/>}
      <text className="cube-count" y={18.5}>◆ {r.instability}/{r.instabilityLimit}</text>
      </g>}
      {!r.startingFor&&!r.reconstructed&&contributions.map(([id,n],i)=><g className="cube-owner" transform={`translate(${(i-(contributions.length-1)/2)*5},26)`} key={id}><title>{ownerName(game,id)}: {n} cubes</title><circle r={2.5} fill={ownerColor(id)}/><text y={1.3}>{n}</text></g>)}
      </g>;
     })}</svg></div>
    {room&&(()=>{const detail=<div className={`room-detail${quickMode&&spell&&!quickControls?' quick-target':''}`}><div className={`room-info${roomInfoShown?'':' is-hidden'}`}><strong>{room.name} {room.reconstructed?'· Rebuilt':''}</strong><span>{room.startingFor?'Protected starting room · Exit only; no voluntary reentry':room.reconstructed?`Rebuilt · ${roomStatus(room)} · no further cube placement`:`${room.color??'Central'} · ${room.instability}/${room.instabilityLimit} instability · Rewards ${room.rewards.join(' / ')} VP${room.instability>=room.instabilityLimit?' · Full: locked to new cubes; rebuilds at Cleanup, then unlocks its rebuilt effect.':''}`}</span>
    {getRoomEffect(room)&&<span>{room.reconstructed?'Rebuilt effect':'Standard effect'}: {ROOM_EFFECT_LABELS[getRoomEffect(room)!]}{room.reconstructed?` · ${room.specialUsed?'Used this Action phase':'Ready · once per Action phase'}`:''}</span>}
    {!room.reconstructed&&<div className="contributions">{Object.entries(room.cubesByPlayer).filter(([,n])=>n>0).map(([id,n])=><span style={mageStyle(id)} key={id}>{emoji[id]??'✺'} {ownerName(game,id)}: {n}</span>)}</div>}</div>
    {dockedModes}
    {!activatingSpell&&spell&&spell.target!=='ROOM'&&spell.target!=='SELF'&&!dummy&&<label className="action-setting">Spell target model<select aria-label="Spell target model" value={selectedModelId} onChange={e=>setSelectedModelId(e.target.value)}><option value="">First eligible model in this room</option>{spellModelsInRoom(room).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    {!activatingSpell&&spell?.target==='SELF'&&<p className="hint">This spell targets only your mage.</p>}
    {spell&&!activatingSpell&&<button className="primary" disabled={pending||!myTurn||turnActionsRemaining===0||!canTarget(room)} onClick={cast}>Cast {spell.name} {spell.target==='SELF'?'on yourself':'here'}{dummy?' on dummy':''}</button>}
    </div>;return createPortal(detail,document.body);})()}
    {!room&&dockedModes&&quickMode&&createPortal(<div className="quick-modes">{dockedModes}</div>,document.body)}
    </section>
   </div>
  <ChronicleDrawer open={chronicleOpen} entries={game.log} players={game.players} onClose={()=>setChronicleOpen(false)} downloading={downloadingLog} onDownload={()=>{setDownloadingLog(true);wsRef.current?.send(JSON.stringify({type:'REQUEST_EXTENDED_LOG'}));}}/>
  {infoPopup==='reference'&&<InfoPopup id="quick-reference" title="Quick reference" onClose={()=>setInfoPopup(null)}><QuickReference game={game} me={me}/></InfoPopup>}
  {infoPopup==='lodge'&&<InfoPopup id="lodge-info" title="Lodge information" onClose={()=>setInfoPopup(null)}><p className="board-help">Select a chamber to inspect it or confirm a spell target. Scroll the board on smaller screens. Protected starting cells allow exits only. Segmented badges show instability / capacity by mage color; light gray is BR. Full rooms rebuild at Cleanup. Rebuilt rooms show READY / USED and use their listed rebuilt effect instead of their standard effect. Numbered circles are owner-colored evocations. Target models show shield, trap and ✧ ongoing-effect icons. Your hidden bindings are visible only to you; ongoing effects are public. Repeated effects show counts on mage and evocation cards.</p><div className="room-legend">{ROOM_COLORS.map(color=><span data-color={color} key={color}><i/>{color} · {game.board.rooms.filter(room=>room.color===color).length}</span>)}</div><div className="mage-legend" aria-label="Mage colors">{game.players.map(p=><span style={mageStyle(p.id)} data-player-id={p.id} key={p.id}><i aria-hidden="true"/>{emoji[p.id]} {p.name} · {MAGE_COLOR_NAMES[p.id]}</span>)}<span className="neutral-owner"><i aria-hidden="true"/>✺ BR · neutral</span></div><dl className="room-effect-reference">{ROOM_COLORS.map(color=><React.Fragment key={color}><dt>{color}</dt><dd>{ROOM_EFFECT_LABELS[game.board.rooms.find(room=>room.color===color)?.effect??'BR_STANDARD']}</dd></React.Fragment>)}</dl><p>The BR room costs 3 cards to draw a Forgotten spell and places a neutral cube. A full room rebuilds at Cleanup and then uses its distinct rebuilt effect once per Action phase.</p></InfoPopup>}
  </main>
  <QuickAccess selected={controlTab} expanded={quickControls} chronicleOpen={chronicleOpen} phaseIcon={phaseInfo[game.phase][0]} phaseDue={game.phase!=='ACTION'&&game.phase!=='EVOCATION'} readyQuests={[me.quest,...me.additionalQuests].filter(quest=>quest?.completed&&!quest.claimed).length} questIds={[me.quest,...me.additionalQuests].flatMap(quest=>quest?[quest.id]:[])} evocationDue={evocationDue} onSelect={toggleQuickControls} onChronicle={()=>setChronicleOpen(true)}/>
 </div>;
}

function Site() {
 const page = location.pathname.replace(/\/+$/, '');
 if(page === '/about')return <LegalPage page="about"/>;
 if(page === '/terms')return <LegalPage page="terms"/>;
 if(page === '/privacy')return <LegalPage page="privacy"/>;
 return <App/>;
}

createRoot(document.getElementById('root')!).render(<Site/>);