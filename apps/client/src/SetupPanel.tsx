import React from 'react';
import { GameAction, GameState, getDarkSide, getMageSignatureSpell, getSpellType, MageDefinition, MageDraftId, MAGE_DRAFT_POOL, Player } from '@brw/game-engine';
import { CardImage } from './CardImage';
import { SPELL_TYPE_LABELS } from './presentation';

function MageDraftOption({mage,disabled,onDraft}:{mage:MageDefinition;disabled:boolean;onDraft:()=>void}) {
 const spell=getMageSignatureSpell(mage.id);
 const dark=spell?getDarkSide(spell):undefined;
 const stats:[string,number][]=[['Health',mage.health],['Hand size',mage.handSize],['Strength',mage.attack],['Move',mage.movement],['Quest limit',mage.questLimit]];
 return <article className="mage-draft-option" data-mage-id={mage.id} aria-label={mage.name}>
  <h3>{mage.name}</h3>
  <dl className="mage-draft-stats" aria-label={`${mage.name} stats`}>{stats.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  {spell&&<div className="mage-draft-spell">
   <span className="eyebrow">Signature spell · {SPELL_TYPE_LABELS[getSpellType(spell)]}</span>
   <strong>{spell.name}</strong>
   <CardImage card={spell}/>
   {spell.rulesText&&<p><b>Light:</b> {spell.rulesText}</p>}
   {dark?.rulesText&&<p><b>Dark:</b> {dark.rulesText}</p>}
  </div>}
  <button type="button" className="primary" disabled={disabled} onClick={onDraft}>Draft {mage.name}</button>
 </article>;
}

export function SetupPanel({game,me,connected,pending,send}:{game:GameState;me:Player;connected:boolean;pending:boolean;send:(action:GameAction)=>void}) {
 const order=game.setupOrder??[];
 const draftOrder=game.setupStage==='MAGE'?[...order].reverse():order;
 const drafter=draftOrder.map(id=>game.players.find(player=>player.id===id)).find(player=>player&&(game.setupStage==='SCHOOL'?player.startingSchoolId==null:player.mageId==null));
 const schools=game.library.filter(deck=>!game.players.some(player=>player.startingSchoolId===deck.id));
 const mages=MAGE_DRAFT_POOL.filter(mage=>!game.players.some(player=>player.mageId===mage.id));
 const mageName=(id?:MageDraftId|null)=>MAGE_DRAFT_POOL.find(mage=>mage.id===id)?.name;
 const schoolName=(id?:string|null)=>game.library.find(deck=>deck.id===id)?.name;
 const canDraft=connected&&!pending&&drafter?.id===me.id;
 return <section className="phase-panel setup-panel">
  <div className="section-heading"><div><span className="eyebrow">Game setup</span><h2>{game.setupStage==='SCHOOL'?'Draft a school':'Draft a mage'}</h2></div><span className="badge">{drafter?`${drafter.name} picks`:'Draft complete'}</span></div>
  <p>{game.setupStage==='SCHOOL'?'Pick a school in randomized starting-player order. Each school can only be chosen once.':'Pick a mage in reverse order. Each mage adds their signature spell to their grimoire.'} Your starting rooms and first-player position were randomized when the game began.</p>
  <div className="setup-draft-order">{order.map((id,index)=>{
   const player=game.players.find(candidate=>candidate.id===id)!;
   const room=game.board.rooms.find(candidate=>candidate.startingFor===id);
   return <div className="seat" key={id}><div><strong>{index+1}. {player.name}</strong><small>{index===0?'Starting player':''}{room?` · ${room.name}`:''}</small><span className="seat-school">{player.startingSchoolId?schoolName(player.startingSchoolId):'School pending'}</span><span className="seat-school">{player.mageId?mageName(player.mageId):'Mage pending'}</span></div></div>;
  })}</div>
  {game.setupStage==='SCHOOL'?<div className="schools">{schools.map(deck=><button key={deck.id} disabled={!canDraft||deck.cards.length+deck.discard.length<6} onClick={()=>send({type:'DRAFT_SCHOOL',playerId:me.id,schoolId:deck.id})}><strong>{deck.name}</strong><small>{deck.cards.length} cards available · adds 6 random school cards</small></button>)}</div>:
   <div className="mage-draft-options">{mages.map(mage=><MageDraftOption key={mage.id} mage={mage} disabled={!canDraft} onDraft={()=>send({type:'DRAFT_MAGE',playerId:me.id,mageId:mage.id})}/>)}</div>}
  <p className="notice" role="status" aria-live="polite">{drafter?drafter.id===me.id?'It is your pick.':`Waiting for ${drafter.name} to draft.`:'Finishing setup.'}</p>
 </section>;
}
