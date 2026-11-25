import React, { useEffect, useState } from 'react';
import { GameAction, GameState, Player, ROOM_EFFECT_LABELS, CENTRAL_ROOM_DISCARD_COST, forgeAttackTargets, getCentralDiscardOptions, getDiscardMoveCards, getMageMovement, getRoomEffect, hexDistance, hexKey, isInStartingRoom, mustLeaveCell, roomEffectNeedsTarget } from '@brw/game-engine';
import { targetModels } from './EvocationsPanel';

type Props = {
 game:GameState; me:Player; enabled:boolean; pending:boolean;
 exitCardId:string; setExitCardId:(id:string)=>void; clearSpell:()=>void;
 momentum:boolean; setMomentum:(on:boolean)=>void;
 effectTargetId:string; setEffectTargetId:(id:string)=>void;
 beginRoomPick:()=>void;
 openEvocations?:()=>void;
 send:(action:GameAction)=>void;
};

export function physicalContext(game:GameState,me:Player,effectTargetId:string) {
 const currentRoom=game.board.rooms.find(r=>r.tiles.some(h=>hexKey(h)===hexKey(me.wizard.position)));
 const currentEffect=currentRoom?getRoomEffect(currentRoom):null;
 const inStart=isInStartingRoom(game,me);
 const targets=targetModels(game).filter(t=>t.playerId!==me.id&&hexDistance(me.wizard.position,t.position)===0&&!game.board.rooms.some(r=>r.startingFor&&r.tiles.some(h=>hexKey(h)===hexKey(t.position))));
 const effectTargets=game.board.rooms.filter(r=>!r.startingFor&&currentRoom&&Math.min(...currentRoom.tiles.flatMap(h=>r.tiles.map(t=>hexDistance(h,t))))<=1);
 const roomAvailable=!!currentEffect&&!inStart&&(!currentRoom?.reconstructed||!currentRoom.specialUsed)&&
  (!(currentEffect==='DRAW_POWERFUL'||currentEffect==='BR_STANDARD'||currentEffect==='BR_REBUILT')||!game.powerfulDeck.length||getCentralDiscardOptions(me).length>=CENTRAL_ROOM_DISCARD_COST);
 const targetValid=!effectTargetId||effectTargets.some(r=>r.id===effectTargetId);
 const activateRoom=(playerId:string):GameAction=>({type:'ACTIVATE_ROOM',playerId,...(roomEffectNeedsTarget(currentEffect)&&effectTargetId?{roomTargetId:effectTargetId}:{})});
 return {currentRoom,currentEffect,inStart,targets,effectTargets,roomAvailable,targetValid,activateRoom};
}

/** The rebuilt Forge, one step at a time: moves are picked on the map, the attack is offered here. */
export function ForgeBannerActions({game,me,pending,send}:Pick<Props,'game'|'me'|'pending'|'send'>) {
 const forge=game.activation?.forge;
 if(!forge)return null;
 const kind=forge.steps[forge.index];
 const targets=kind==='attack'?forgeAttackTargets(game,me):[];
 return <div className="physical-shortcuts forge-shortcuts" role="group" aria-label="Forge effect" data-forge-step={forge.index+1} data-forge-kind={kind}>
  <span className="forge-status" role="status"><strong>Forge · step {forge.index+1} of {forge.steps.length}</strong> {kind==='move'?'Click a highlighted room to move 1 space.':'You may attack a model on your space.'}</span>
  {kind==='attack'&&<>{targets.map(t=><button type="button" className="primary" key={t.id} disabled={pending} title={`Inflict ${me.wizard.attack} damage on ${t.label}`} onClick={()=>send({type:'FORGE_ATTACK',playerId:me.id,targetId:t.id})}>Attack {t.label}</button>)}
   <button type="button" disabled={pending} onClick={()=>send({type:'FORGE_SKIP',playerId:me.id})}>Skip attack</button></>}
 </div>;
}

/** Top-banner shortcuts that complete the chosen physical action without opening the dashboard. */
export function PhysicalBannerActions({game,me,pending,effectTargetId,beginRoomPick,send}:Pick<Props,'game'|'me'|'pending'|'effectTargetId'|'beginRoomPick'|'send'>) {
 const active=game.activation;
 const physical=active?.physicalAction;
 if(!physical)return null;
 const {currentRoom,currentEffect,targets,roomAvailable,targetValid,activateRoom}=physicalContext(game,me,effectTargetId);
 const exploring=!!active?.exploring;
 const mustMove=!!active?.mustExitCell&&isInStartingRoom(game,me);
 return <div className="physical-shortcuts" role="group" aria-label={`${physical.kind==='EXPLORE'?'Explore':'Attack'} shortcuts`} data-physical-kind={physical.kind}>
  {physical.kind==='EXPLORE'?(exploring
  ?<button type="button" disabled={pending||mustMove} onClick={()=>send({type:'END_EXPLORE',playerId:me.id})}>Finish moving early</button>
   :!physical.movementStarted&&!physical.mainEffectUsed&&<button type="button" className="primary" disabled={pending} onClick={()=>send({type:'PERFORM_MOVEMENT',playerId:me.id})}>Move {getMageMovement(me)}</button>)
   :!physical.mainEffectUsed&&targets.map(t=><button type="button" className="primary" key={t.id} disabled={pending} title={`Inflict ${me.wizard.attack} damage on ${t.name}`} onClick={()=>send({type:'INFLICT_ATTACK',playerId:me.id,targetId:t.id})}>Attack {t.name}</button>)}
  {roomAvailable&&!active?.roomEffectUsed&&!exploring&&<button type="button" disabled={pending||!targetValid} onClick={()=>roomEffectNeedsTarget(currentEffect)?beginRoomPick():send(activateRoom(me.id))}>Activate room</button>}
  <button type="button" disabled={pending||mustMove} title="Skip any remaining effects and finish this physical action" onClick={()=>send({type:'SKIP_PHYSICAL_EFFECTS',playerId:me.id})}>Finish action</button>
 </div>;
}

export function PhysicalActionsPanel({game,me,enabled,pending,exitCardId,setExitCardId,momentum,setMomentum,clearSpell,effectTargetId,setEffectTargetId,beginRoomPick,openEvocations,send}:Props) {
 const [choosingTarget,setChoosingTarget]=useState(false);
 const active=game.activation;
 const physical=active?.physicalAction;
 const myTurn=enabled&&game.currentPlayerId===me.id&&!game.evocationActivation;
 const {currentRoom,currentEffect,inStart,targets,roomAvailable,targetValid,activateRoom}=physicalContext(game,me,effectTargetId);
 useEffect(()=>{setEffectTargetId('');setChoosingTarget(false);},[currentRoom?.id,active?.actionsUsed,game.currentPlayerId,game.round]);
 const canBegin=myTurn&&!pending&&!physical&&!active?.exploring&&(active?.actionsUsed??2)<2&&me.actionTokens>0;
 const exitCards=getDiscardMoveCards(me,active?.playerId===me.id?active:null);
 useEffect(()=>{if(exitCardId&&!exitCards.some(c=>c.id===exitCardId))setExitCardId('');},[exitCardId,exitCards.map(c=>c.id).join('|')]);
 const mustMove=!!active?.mustExitCell&&inStart;
 const begin=(kind:'EXPLORE'|'ATTACK')=>{
  clearSpell();setExitCardId('');setMomentum(false);send({type:'BEGIN_PHYSICAL_ACTION',playerId:me.id,kind});
 };
 const momentumAvailable=myTurn&&!pending&&exitCards.length>0&&!active?.discardedExit&&(active?.actionsUsed??2)<2;
 const hasEvocations=game.evocations.some(e=>e.playerId===me.id);
 const evocationsAvailable=canBegin&&!inStart&&hasEvocations;
 const toggleMomentum=()=>{
  clearSpell();
  if(momentum||exitCardId){setExitCardId('');setMomentum(false);}else setMomentum(true);
 };
 return <section className="actions-panel"><span className="eyebrow">{myTurn?'Your turn':'Waiting'}</span><h2>{myTurn?(active?.forge?'Forge effect':physical?`${physical.kind==='EXPLORE'?'Explore':'Attack'} effects`:'Perform a Physical Action'):`${game.players.find(p=>p.id===game.currentPlayerId)?.name??'Other mage'} is acting`}</h2>
  {myTurn&&active?.forge&&<><ForgeBannerActions game={game} me={me} pending={pending} send={send}/><p className="hint">The rebuilt Forge: move 1, move 1, attack (optional), move 1, move 1. Each step happens on the map before the next begins.</p></>}
  {myTurn&&!active?.forge&&<>
    {mustLeaveCell(game,me)&&<p className="notice">Your last action must move your mage out of the cell. Explore or use Momentum to move; you cannot finish Explore without leaving.</p>}
   {!physical?<>
    <div className="action-choices"><button className="primary" disabled={!canBegin} onClick={()=>begin('EXPLORE')}>Explore<small>1 token · movement + room effect</small></button><button disabled={!canBegin||inStart} onClick={()=>begin('ATTACK')}>Attack<small>1 token · attack + room effect</small></button><button type="button" className={`momentum-button${momentum||exitCardId?' primary':''}`} aria-pressed={momentum||!!exitCardId} disabled={!momentumAvailable&&!(momentum||exitCardId)} title={exitCards.length?'Discard an unused prepared spell to move one space':'No unused prepared spells to discard'} onClick={toggleMomentum}>Momentum<small>{exitCardId?'Now pick an adjacent room':momentum?'Pick a prepared spell to discard':exitCards.length?'1 action · discard a spell to move 1':'No prepared spell to discard'}</small></button><button type="button" className="evocations-button" disabled={!evocationsAvailable} title={!hasEvocations?'You have no evocations':inStart?'Evocations cannot be activated from your starting room':undefined} onClick={()=>openEvocations?.()}>Activate evocations<small>{!hasEvocations?'No evocation available':inStart?'Leave your starting room first':'1 token \u00b7 opens the Evocations tab'}</small></button></div>
    {(momentum||exitCardId)&&<div className="notice momentum-help" role="status"><b>{inStart?'Momentum · starting-room exit':'Momentum'}</b><p>{exitCardId?'Spell chosen. Select an adjacent room on the map to move there.':'Choose an unused prepared spell below to discard.'} Costs 1 turn action and no physical token. Once per turn; you cannot enter a starting room. Any numbered or Quick slot is eligible, even a later numbered spell or after casting a numbered spell this turn. Cards held in hand, already cast or activated spells, and Forgotten spells cannot be discarded.</p></div>}
    {inStart&&!momentum&&!exitCardId&&<p className="hint">Starting rooms cannot be activated. Explore out, or use Momentum to move one space by discarding an unused prepared spell.</p>}
   </>:<div className="physical-effects" data-physical-kind={physical.kind}>
    <p>Choose either effect first, once each. Resolving effects costs no extra token. You may skip anything remaining.</p>
    {physical.kind==='EXPLORE'?<>
     <button className="primary" disabled={pending||physical.movementStarted||physical.mainEffectUsed} onClick={()=>send({type:'PERFORM_MOVEMENT',playerId:me.id})}>Perform {getMageMovement(me)} movements<small>{physical.mainEffectUsed?'Movement resolved':'Move one adjacent space at a time'}</small></button>
    {!!active?.exploring&&<div className="notice movement-progress"><strong>{active.exploring} movement remaining</strong><p>Select a highlighted adjacent hex.</p><button disabled={pending||mustMove} onClick={()=>send({type:'END_EXPLORE',playerId:me.id})}>Finish movement early</button></div>}
    </>:<>
     <button className="primary" disabled={pending||physical.mainEffectUsed||targets.length===0} onClick={()=>setChoosingTarget(true)}>Inflict {me.wizard.attack} damage to a model at distance 0<small>{physical.mainEffectUsed?'Attack resolved':'Choose an enemy in your room'}</small></button>
     {!physical.mainEffectUsed&&targets.length===0&&<p className="hint">No enemy model in this room. You can still activate the room or skip.</p>}
     {choosingTarget&&!physical.mainEffectUsed&&<div className="attack-targets" role="group" aria-label="Attack target">{targets.map(t=><button key={t.id} disabled={pending} onClick={()=>{send({type:'INFLICT_ATTACK',playerId:me.id,targetId:t.id});setChoosingTarget(false);}}>Inflict {me.wizard.attack} damage on {t.name}</button>)}</div>}
    </>}
    <div className="physical-room-effect"><p className="hint">{currentEffect?`${ROOM_EFFECT_LABELS[currentEffect]}${currentRoom?.reconstructed?` · ${currentRoom.specialUsed?'Used this Action phase':'Rebuilt effect'}`:''}.`:'Starting rooms cannot be activated.'}</p>
     {roomEffectNeedsTarget(currentEffect)&&!active?.roomEffectUsed&&!active?.exploring&&<p className="hint">Choose a non-starting target room within range 1 on the map, then confirm.</p>}
     <button disabled={pending||!roomAvailable||!!active?.roomEffectUsed||!!active?.exploring||!targetValid} onClick={()=>roomEffectNeedsTarget(currentEffect)?beginRoomPick():send(activateRoom(me.id))}>Activate the room<small>{active?.roomEffectUsed?'Room effect resolved':active?.exploring?'Finish movement before activating':roomEffectNeedsTarget(currentEffect)?'Choose the target room on the map':'Once with this physical action'}</small></button>
    </div>
    <button className="skip-effects" disabled={pending||mustMove} onClick={()=>send({type:'SKIP_PHYSICAL_EFFECTS',playerId:me.id})}>Skip remaining effects</button>
   </div>}
    <p className="hint">2 actions total per turn: physical actions, prepared spell casts, and Momentum each count. Physical actions also spend one of your 2 physical tokens for the round. Finish or skip pending effects before ending your turn from the top banner. Held forgotten spells are saved for a later Preparation and do not keep your Action phase alive.</p>
    {me.cubes.available===0&&<p className="notice">No cubes available: you cannot place room instability. Damage can still wound enemy models without placing a cube.</p>}
  </>}
 </section>;
}