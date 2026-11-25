import React, { useState } from 'react';
import { BLACK_ROSE_ID, GameState } from '@brw/game-engine';
import { cubeSegments, MAGE_SYMBOLS, mageStyle, ownerColor } from './presentation';

type Props = {
 game: GameState;
 /** Mages in turn order, first player first. */
 players: GameState['players'];
 actingPlayerId?: string;
 onDetails: () => void;
};

/** Slim side column over the map: VP, colored damage, and actions left per mage. */
export function MageHud({game,players,actingPlayerId,onDetails}: Props) {
 const [collapsed,setCollapsed]=useState(()=>typeof window!=='undefined'&&window.matchMedia?.('(max-width:720px)').matches);
 return <aside className={`mage-hud${collapsed?' is-collapsed':''}`} aria-label="Mage status">
  <div className="mage-hud-tools">
   <button type="button" aria-expanded={!collapsed} aria-label={collapsed?'Expand mage status':'Minimize mage status'} title={collapsed?'Show damage and actions':'Minimize'} onClick={()=>setCollapsed(value=>!value)}><span aria-hidden="true">{collapsed?'▸':'▾'}</span></button>
   <button type="button" aria-label="Open mage details" title="Full mage details" onClick={onDetails}><span aria-hidden="true">ⓘ</span></button>
  </div>
  <ol className="mage-hud-list" aria-label={`Turn order, ${players[0]?.name} first`}>
   {players.map((player,index)=>{
    const wizard=player.wizard;
    const acting=player.id===actingPlayerId;
    const contributions={...wizard.damageByPlayer};
    if(wizard.blackDamage>0)contributions[BLACK_ROSE_ID]=(contributions[BLACK_ROSE_ID]??0)+wizard.blackDamage;
    const segments=cubeSegments(contributions,wizard.damageCubes,wizard.health);
    const spellsLeft=Object.values(player.prepared).filter(slot=>slot&&!slot.used).length;
    const danger=wizard.health>0&&wizard.damageCubes/wizard.health>=.7;
    return <li className={`mage-hud-row${acting?' is-acting':''}`} data-player-id={player.id} style={mageStyle(player.id)} title={player.name} key={player.id}
     aria-label={`${player.name}${index===0?', first in turn order':''}${acting?', acting now':''}: ${player.victoryPoints} VP, ${wizard.damageCubes} of ${wizard.health} damage, ${spellsLeft} spells left, ${player.actionTokens} physical actions left`}>
     <div className="mage-hud-head">
      <span className="mage-hud-icon" aria-hidden="true">{index===0&&<span className="mage-hud-crown">♛</span>}{MAGE_SYMBOLS[player.id]}</span>
      <span className="mage-hud-vp"><b>{player.victoryPoints}</b><small>VP</small></span>
     </div>
     {!collapsed&&<>
      <div className="mage-hud-damage" role="meter" aria-hidden="true" data-damage={wizard.damageCubes}>
       {segments.map(segment=><i data-owner-id={segment.id} data-cubes={segment.count} key={segment.id} style={{width:`${segment.fraction*100}%`,backgroundColor:ownerColor(segment.id)}}/>)}
       <em className={danger?'is-danger':undefined}>{wizard.damageCubes}/{wizard.health}</em>
      </div>
      <div className="mage-hud-actions" aria-hidden="true">
       <span title="Prepared spells left"><i>✧</i>{spellsLeft}</span>
       <span title="Physical actions left"><i>⚔</i>{player.actionTokens}</span>
      </div>
     </>}
    </li>;
   })}
   <li className="mage-hud-br" aria-label={`Black Rose: ${game.blackRose.victoryPoints} VP`} title="Black Rose"><span aria-hidden="true">✺</span><span className="mage-hud-vp"><b>{game.blackRose.victoryPoints}</b><small>BR</small></span></li>
  </ol>
 </aside>;
}
