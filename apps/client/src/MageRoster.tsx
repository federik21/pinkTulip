import React, { useState } from 'react';
import { BLACK_ROSE_ID, Card, compareFinalStanding, ELEMENT_GLYPHS, ENDGAME_REWARDS, GameState, getContributionAwards, getDarkSide, getMageEvocationCount, getMageMovement, getSpellType, MAGE_DRAFT_POOL, Player } from '@brw/game-engine';
import { JinxList } from './JinxList';
import { DamageBar } from './DamageBar';
import { ModelEffects } from './ModelEffects';
import { CardImage } from './CardImage';
import { getCardImage } from './cardImages';
import { InfoPopup } from './InfoPopup';
import { SpellDescription } from './SpellDescription';
import { MAGE_SYMBOLS, MAGE_COLOR_NAMES, mageStyle, ownerColor, ownerName } from './presentation';

type Props = {
 game: GameState;
 viewerId: string;
 actingPlayerId?: string;
 onViewRetinue: (playerId:string) => void;
};

const SLOTS=[['slot1','Slot 1'],['slot2','Slot 2'],['slot3','Slot 3'],['rapid','Quick']] as const;

function CardFace({card}:{card:Card}) {
 return getCardImage(card)?<CardImage card={card}/>:<div className="mage-card-text"><strong>{card.name}</strong><SpellDescription card={card} showMoments/></div>;
}

/** Own hand: every card fully visible. */
function HandCards({cards}:{cards:Card[]}) {
 if(!cards.length)return <p className="hint">No cards in hand.</p>;
 return <div className="mage-card-grid">{cards.map(card=><div className="mage-card-entry" key={card.id}><CardFace card={card}/></div>)}</div>;
}

/** Public discard: compact names; click any one to disclose the full card. */
function DiscardCards({cards}:{cards:Card[]}) {
 const [open,setOpen]=useState<string[]>([]);
 if(!cards.length)return <p className="hint">The discard pile is empty.</p>;
 const toggle=(id:string)=>setOpen(old=>old.includes(id)?old.filter(value=>value!==id):[...old,id]);
 return <div className="mage-card-grid mage-discard-grid">{cards.map(card=>{
  const shown=open.includes(card.id);
  return <div className="mage-card-entry" data-disclosed={shown?'true':'false'} key={card.id}>
   <button type="button" className="mage-discard-toggle" aria-expanded={shown} aria-label={`${shown?'Hide':'Disclose'} ${card.name}`} onClick={()=>toggle(card.id)}>{card.name}<small>{shown?'Hide':'Disclose'}</small></button>
   {shown&&<CardFace card={card}/>}
  </div>;
 })}</div>;
}

function slotState(slot:Player['prepared'][keyof Player['prepared']]):{state:'empty'|'spent'|'light'|'dark';label:string} {
 if(!slot)return {state:'empty',label:'Empty'};
 if(slot.used){
  const masked=slot.card.id.startsWith('hidden-');
  const element=slot.side==='DARK'&&!slot.card.lightOnly&&!masked?getDarkSide(slot.card).element:slot.card.element;
  return {state:'spent',label:element?`Spent ${ELEMENT_GLYPHS[element]} ${element}`:'Spent'};
 }
 return slot.side==='DARK'?{state:'dark',label:'Dark'}:{state:'light',label:'Light'};
}

export function MageRoster({game,viewerId,actingPlayerId,onViewRetinue}: Props) {
 const [cardsPopup,setCardsPopup]=useState<{playerId:string;kind:'hand'|'discard'}|null>(null);
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const popupPlayer=cardsPopup?game.players.find(player=>player.id===cardsPopup.playerId):undefined;
 const trophyCounts={...Object.fromEntries(game.players.map(player=>[player.id,player.trophies.length])),[BLACK_ROSE_ID]:game.blackRose.trophies.length};
 const trophyAwards=getContributionAwards(trophyCounts,ENDGAME_REWARDS);
 const questAwards=getContributionAwards(Object.fromEntries(game.players.map(player=>[player.id,player.questsCompleted])),ENDGAME_REWARDS);
 const scores=[
  ...game.players.map(player=>{
   const trophyVP=trophyAwards.find(award=>award.playerId===player.id)?.points??0;
   const questVP=questAwards.find(award=>award.playerId===player.id)?.points??0;
   const firstPlayerVP=game.firstPlayerId===player.id?1:0;
   const endgameVP=trophyVP+questVP+firstPlayerVP;
   const currentVP=player.victoryPoints;
   return {id:player.id,name:player.name,trophies:player.trophies.length,quests:player.questsCompleted,trophyVP,questVP,firstPlayerVP,currentVP,finalVP:game.endgameScored?currentVP:currentVP+endgameVP,baseVP:game.endgameScored?currentVP-endgameVP:currentVP};
  }),
  {id:BLACK_ROSE_ID,name:'BR',trophies:game.blackRose.trophies.length,quests:0,trophyVP:trophyAwards.find(award=>award.playerId===BLACK_ROSE_ID)?.points??0,questVP:0,firstPlayerVP:0,currentVP:game.blackRose.victoryPoints,finalVP:game.blackRose.victoryPoints,baseVP:game.blackRose.victoryPoints},
 ];
 const leaderboard=[...scores].sort((a,b)=>compareFinalStanding(a,b,game.firstPlayerId));
 const vpLabel=(points:number)=>points?`+${points} VP`:'—';
 return <section className="players-panel" aria-labelledby="mages-heading">
  {game.players.map(p=>{
   const own=p.id===viewerId;
   const acting=p.id===actingPlayerId;
   const readied=(game.readiedSpells??[]).filter(active=>active.playerId===p.id);
    // Types and counts are public; card identities, rules and bindings are not.
    const types=readied.map(active=>getSpellType(active.card));
    const remaining=Object.values(p.prepared).filter(slot=>slot&&!slot.used).length;
   const status=!p.connected?'Disconnected':acting?game.phase==='EVOCATION'||game.evocationActivation?'Controlling evocations · acting now':'Acting now':p.passed?'Passed this round':p.studyDone&&game.phase==='STUDY'?'Study complete':p.preparationDone&&game.phase==='PREPARATION'?'Prepared':'In the lodge';
  const evocationCount=getMageEvocationCount(game,p.id);
  const contributions={...p.wizard.damageByPlayer};
  if(p.wizard.blackDamage>0)contributions[BLACK_ROSE_ID]=(contributions[BLACK_ROSE_ID]??0)+p.wizard.blackDamage;
  const segments=Object.entries(contributions).filter(([,count])=>count>0).sort(([a],[b])=>a===BLACK_ROSE_ID?1:b===BLACK_ROSE_ID?-1:a.localeCompare(b)).map(([id,count])=>({id,count}));
  const recent = p.wizard.damageOrder.slice(-6).filter(Boolean).map(id => ownerName(game,id));
  const held=[...(p.quest?[p.quest]:[]),...p.additionalQuests];
  const questSummary=p.questSummary??{ongoing:held.filter(q=>!q.completed).length,completed:held.filter(q=>q.completed&&!q.claimed).length};

  const detailsOpen=!!expanded[p.id];

    // Not <details>: the summary holds buttons (hand, discard), which must not sit inside <summary>.
    return <article className={`player mage-disclosure ${acting?'active-player':''}`} style={mageStyle(p.id)} data-player-id={p.id} data-open={detailsOpen?'true':'false'} aria-current={acting?'true':undefined} key={p.id}>
    <div className="mage-summary">
     <div className="player-heading"><span><span className={acting?'acting-mage-icon':''} aria-hidden="true">{MAGE_SYMBOLS[p.id]}</span> {p.name} {p.id===game.firstPlayerId&&<span className="first-player" role="img" aria-label="First player" title="First-player token · +1 VP at endgame">♛</span>} {own&&<small>(you)</small>}<small className="mage-color-name">{MAGE_COLOR_NAMES[p.id]}{p.mageId?` · ${MAGE_DRAFT_POOL.find(mage=>mage.id===p.mageId)?.name??p.mageId}`:''}</small></span><b>{p.victoryPoints}<small> VP</small></b></div>
     <DamageBar game={game} name={p.name} {...p.wizard} />
    <ModelEffects game={game} viewerId={viewerId} modelId={p.id}/>
     <div className="mage-critical-stats"><dl className="mage-attributes critical-attributes"><div><dt>Cards</dt><dd>{own?<button type="button" className="mage-card-button" aria-haspopup="dialog" aria-label={`Show your hand (${p.hand.length} of ${p.cardLimit} cards)`} title="Show the cards in your hand" onClick={()=>setCardsPopup({playerId:p.id,kind:'hand'})}>{p.hand.length}/{p.cardLimit}</button>:<>{p.hand.length}/{p.cardLimit}</>}</dd></div><div><dt>Discard</dt><dd><button type="button" className="mage-card-button" aria-haspopup="dialog" aria-label={`Show ${p.name}'s discard pile (${p.discard.length} cards)`} title="Show the discard pile" onClick={()=>setCardsPopup({playerId:p.id,kind:'discard'})}>{p.discard.length}</button></dd></div></dl><span className="player-stats">⚡ {p.actionTokens} tokens</span></div>
    <span className="remaining-spells" aria-label={`${p.name} spells remaining`}>Spells left: {remaining}</span>
    <ul className="slot-states" aria-label={`${p.name} prepared spell slots`}>{SLOTS.map(([key,label])=>{const info=slotState(p.prepared[key]);return <li key={key} data-slot={key} data-slot-state={info.state}><b>{label}</b><span>{info.label}</span></li>;})}</ul>
    <span className="quest-trophy-counts" aria-label={`${p.name} quests and trophies`}>Quests: {questSummary.ongoing} ongoing · {questSummary.completed} completed · {p.questsCompleted} solved · Trophies: {p.trophies.length}</span>
    <span className="active-magic-counts" aria-label={`${p.name} active magic`}>Trap: {types.filter(type=>type==='TRAP').length} · Protection: {types.filter(type=>type==='PROTECTION').length}</span>
     <small className={acting?'acting-label':'hint'}>{status}</small>
     <button type="button" className="mage-disclosure-hint hint" aria-expanded={detailsOpen} aria-controls={`mage-details-${p.id}`} onClick={()=>setExpanded(old=>({...old,[p.id]:!old[p.id]}))}><span>{detailsOpen?'Hide':'Show'} mage details<span className="visually-hidden"> for {p.name}</span></span><span aria-hidden="true">⌄</span></button>
    </div>
    <div className="mage-secondary" id={`mage-details-${p.id}`} hidden={!detailsOpen}>
     <dl className="mage-attributes secondary-attributes"><div><dt>Max HP</dt><dd>{p.wizard.health}</dd></div><div><dt>Attack</dt><dd>{p.wizard.attack}</dd></div><div><dt>Movement</dt><dd>{getMageMovement(p)}</dd></div><div><dt>Quest limit</dt><dd>{p.questLimit}</dd></div></dl>
     {!!p.jinxes?.length&&<JinxList jinxes={p.jinxes} owner={p.name}/>}
     {segments.length>0&&<div className="contributions damage-contributions">{segments.map(segment=><span key={segment.id} style={{'--mage-color':ownerColor(segment.id)} as React.CSSProperties}>{ownerName(game,segment.id)}: {segment.count}</span>)}</div>}
     {recent.length>0&&<div className="contributions damage-history"><span>Recent wounds: {recent.join(' → ')}</span></div>}
     <div className="player-stats"><span title="Available cubes">◆ {p.cubes.available} available</span></div>
     <div className="cube-pool hint">◆ On mages: {p.cubes.onWizard} · On evocations: {p.cubes.onEvocations} · In rooms: {p.cubes.onBoard}{!!p.cubes.onJinxes&&<> · On jinxes: {p.cubes.onJinxes}</>}</div>
     {p.cubes.available===0&&<p className="cube-warning hint">No cubes: room placement unavailable; damage can still wound without attribution.</p>}
     <p className="hint">Grimoire {p.personalDeck.length} · Personal discard {p.discard.length} · Evocations {evocationCount}/3</p>
    <div className="player-actions"><button className="mini-toggle" aria-label={`View evocations for ${p.name} (${evocationCount})`} aria-controls={`retinue-${p.id}`} onClick={()=>onViewRetinue(p.id)}>View evocations ({evocationCount})</button></div>
    </div>
   </article>;
  })}
    <div className="black-rose-score" data-owner-id={BLACK_ROSE_ID} aria-label="BR score"><div className="player-heading"><span>✺ BR</span><b>{game.blackRose.victoryPoints}<small> VP</small></b></div></div>
    <section className="endgame-score-panel" aria-labelledby="endgame-score-heading">
     <span className="eyebrow">{game.endgameScored?'Final standings':'Endgame preview'}</span>
     <h3 id="endgame-score-heading">Leaderboard</h3>
     <ol className="endgame-leaderboard">{leaderboard.map((score,index)=><li key={score.id} data-owner-id={score.id}><span><b>{index+1}.</b> {score.name}{score.id===game.firstPlayerId&&<span className="first-player" aria-label="First player">♛</span>}</span><b>{score.finalVP} VP</b></li>)}</ol>
     <h3>Final VP assignment</h3>
     <p className="hint">{game.endgameScored?'Scoring is complete; final VP includes the assignments below.':'Projected awards use the current trophy and solved-quest standings; ties follow the game rules.'}</p>
     <div className="endgame-score-table-wrap"><table className="endgame-score-table">
      <caption className="visually-hidden">Endgame victory-point assignment by player</caption>
      <thead><tr><th scope="col">Player</th><th scope="col">Trophies<br/><small>count · VP</small></th><th scope="col">Solved quests<br/><small>count · VP</small></th><th scope="col">First player</th><th scope="col">VP before bonuses</th><th scope="col">Final VP</th></tr></thead>
      <tbody>{scores.map(score=><tr key={score.id} data-owner-id={score.id}>
       <th scope="row">{score.name}</th>
       <td>{score.trophies} · {vpLabel(score.trophyVP)}</td>
       <td>{score.quests} · {vpLabel(score.questVP)}</td>
       <td>{score.firstPlayerVP?vpLabel(score.firstPlayerVP):'—'}</td>
       <td>{score.baseVP}</td>
       <td><b>{score.finalVP}</b></td>
      </tr>)}</tbody>
     </table></div>
    </section>
    {cardsPopup&&popupPlayer&&<InfoPopup id="mage-cards" title={cardsPopup.kind==='hand'?`Your hand (${popupPlayer.hand.length}/${popupPlayer.cardLimit})`:`${popupPlayer.name} · Discard (${popupPlayer.discard.length})`} onClose={()=>setCardsPopup(null)}>
     {cardsPopup.kind==='hand'&&popupPlayer.id===viewerId?<HandCards cards={popupPlayer.hand}/>:<><p className="hint">Click a card to disclose it.</p><DiscardCards cards={popupPlayer.discard}/></>}
    </InfoPopup>}
 </section>;
}