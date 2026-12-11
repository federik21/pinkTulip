import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GameAction, GameState, PHYSICAL_TOKENS_PER_ROUND, Player, CENTRAL_ROOM_DISCARD_COST, forgeAttackTargets, getCentralDiscardOptions, getDiscardMoveCards, getMageMovement, getRoomEffect, hexDistance, hexKey, isInStartingRoom, mustLeaveCell, roomEffectNeedsTarget } from '@brw/game-engine';
import { targetModels } from './EvocationsPanel';

type Props = {
 game:GameState; me:Player; enabled:boolean; pending:boolean;
 exitCardId:string; setExitCardId:(id:string)=>void; clearSpell:()=>void;
 effectTargetId:string; setEffectTargetId:(id:string)=>void;
 beginRoomPick:()=>void;
 openEvocations?:()=>void;
 quickCard?:React.ReactNode; preparedCards?:React.ReactNode;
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

export function PhysicalActionsPanel({game,me,enabled,pending,exitCardId,setExitCardId,clearSpell,effectTargetId,setEffectTargetId,openEvocations,quickCard,preparedCards,send}:Props) {
 const [menuOpen,setMenuOpen]=useState(false);
 const active=game.activation;
 const physical=active?.physicalAction;
 const myTurn=enabled&&game.currentPlayerId===me.id&&!game.evocationActivation;
 const {currentRoom,inStart}=physicalContext(game,me,effectTargetId);
 useEffect(()=>{setEffectTargetId('');setMenuOpen(false);},[currentRoom?.id,active?.actionsUsed,game.currentPlayerId,game.round]);
 const charges=Math.min(me.actionTokens,PHYSICAL_TOKENS_PER_ROUND);
 const canBegin=myTurn&&!pending&&!physical&&!active?.exploring&&(active?.actionsUsed??2)<2&&me.actionTokens>0;
 const exitCards=getDiscardMoveCards(me,active?.playerId===me.id?active:null);
 useEffect(()=>{if(exitCardId&&!exitCards.some(c=>c.id===exitCardId))setExitCardId('');},[exitCardId,exitCards.map(c=>c.id).join('|')]);
 const begin=(kind:'EXPLORE'|'ATTACK')=>{
 clearSpell();setExitCardId('');send({type:'BEGIN_PHYSICAL_ACTION',playerId:me.id,kind});
 };
 const hasEvocations=game.evocations.some(e=>e.playerId===me.id);
 const evocationsAvailable=canBegin&&!inStart&&hasEvocations;
 const canOpenMenu=canBegin||evocationsAvailable;
 const closeAnd=(fn:()=>void)=>()=>{setMenuOpen(false);fn();};
 const actionOptions=[
  <button key="explore" className="primary" disabled={!canBegin} onClick={closeAnd(()=>begin('EXPLORE'))}>Explore<small>1 token · movement + room effect</small></button>,
  <button key="attack" disabled={!canBegin||inStart} onClick={closeAnd(()=>begin('ATTACK'))}>Attack<small>1 token · attack + room effect</small></button>,
  <button key="evocations" type="button" className="evocations-button" disabled={!evocationsAvailable} title={!hasEvocations?'You have no evocations':inStart?'Evocations cannot be activated from your starting room':undefined} onClick={closeAnd(()=>openEvocations?.())}>Activate evocations<small>{!hasEvocations?'No evocation available':inStart?'Leave your starting room first':'1 token \u00b7 opens the Evocations tab'}</small></button>,
 ];
 return <div className="actions-panel">{myTurn&&active?.forge&&<><ForgeBannerActions game={game} me={me} pending={pending} send={send}/></>}
  <div className="cards prepared action-grid">
    {quickCard??<span className="action-slot-empty" aria-hidden="true"/>}
    <button type="button" className={`action-token ${me.actionTokens>0?'available':'spent'}`} disabled={!canOpenMenu} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Physical action, ${charges} of ${PHYSICAL_TOKENS_PER_ROUND} charges left`} onClick={()=>setMenuOpen(open=>!open)}>Physical action<small>{charges}/{PHYSICAL_TOKENS_PER_ROUND}</small></button>
    {preparedCards}
  </div>
  {myTurn&&!active?.forge&&<>
   {menuOpen&&canOpenMenu&&createPortal(<div className="tray-popup action-token-menu" role="menu" aria-label="Choose an action">
    {actionOptions}
    <button type="button" className="close-menu" onClick={()=>setMenuOpen(false)}>Close</button>
   </div>,document.body)}
    {me.cubes.available===0&&<p className="notice">No cubes available: you cannot place room instability. Damage can still wound enemy models without placing a cube.</p>}
  </>}
 </div>;
}