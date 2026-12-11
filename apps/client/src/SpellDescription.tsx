import React from 'react';
import { AmountScale, Card, Moment, ELEMENT_GLYPHS, getDarkSide, getMainMoments, getSpellDescription, getSpellType, isUnstable } from '@brw/game-engine';
import { SPELL_TARGET_DESCRIPTIONS, SPELL_TYPE_LABELS } from './presentation';
import { SpellTypeIcon } from './SpellTypeIcon';

function momentConditionText(when: Moment['when']) {
 switch(when) {
  case 'TARGET_DEFEATED':return 'If target defeated · ';
  case 'UPGRADE_ASSIGNED':return 'If upgrade assigned · ';
  case 'EVOCATION_REMOVED':return 'If evocation removed · ';
  case 'VP_LOST':return 'If VP lost · ';
  case 'UPGRADE_DISCARDED':return 'If upgrade discarded · ';
  case 'TARGET_UPGRADED':return 'If target has an upgrade · ';
  case 'TARGET_HAS_3_NIGHTMARES':return 'If target has 3 Nightmares · ';
  case 'TARGET_JINXED':return 'If target has a jinx · ';
  case 'PAIN_RESOLVED':return 'If you suffer the Pain · ';
  case 'TARGET_IS_TOTEM':return 'If target is a Totem · ';
  case 'TARGET_HAS_NO_NIGHTMARES':return 'If target has no Nightmares · ';
  case 'CASTER_DEFEATED_BY_BR':return 'If you are defeated by BR · ';
  case 'CASTER_NOT_DEFEATED_BY_BR':return 'Otherwise · ';
  case 'QUEST_OR_JINX_DISCARDED':return 'If you discarded · ';
  default:return '';
 }
}

const SCALE_SOURCES: Record<AmountScale['from'], string> = {
 CASTER_BLACK_DAMAGE: 'BR damage on your mage',
 CASTER_DAMAGE: 'damage on your mage',
 TARGET_DAMAGE: 'damage on the target',
 EVENT_AMOUNT: 'damage suffered',
 DAMAGED_BLACK_DAMAGE: 'BR damage on the models damaged',
 REVEALED_ELEMENT: 'symbol (or wild) on your other revealed spells',
 HEALED: 'damage healed by this effect',
 TARGET_NIGHTMARES: 'Nightmare assigned to the target',
 DAMAGED_MODELS: 'model damaged by this effect',
 DEFEATED: 'mage defeated by this effect',
};
function scaleSource(scale: AmountScale) {
 return scale.from === 'REVEALED_ELEMENT' && scale.element ? `${scale.element} ${SCALE_SOURCES.REVEALED_ELEMENT}` : SCALE_SOURCES[scale.from];
}
function amountText(moment: { amount?: number; scale?: AmountScale; onEvent?: string }) {
 const { scale, amount = 0 } = moment;
 if (!scale) return String(amount);
 if (moment.onEvent && scale.from === 'EVENT_AMOUNT') return 'the same';
 return `${amount > 0 ? `${amount} + ` : ''}${scale.each} per ${scale.per > 1 ? `${scale.per} ` : ''}${scaleSource(scale)}${scale.max !== undefined ? ` (max ${scale.max})` : ''}`;
}

// Ongoing spells with several triggers (Cursed Bond) say which trigger each instruction answers.
const ON_EVENT_LABELS: Record<string, string> = { VP_CHANGED: 'When they gain VP', DAMAGE_DEALT: 'When they inflict damage', CUBE_PLACED: 'When they place cubes' };
function MomentChip({moment,target}:{moment:Moment;target:Card['target']}) {
 const {choose,onEvent}=moment as { choose?: { label: string }; onEvent?: string };
 const chip=<MomentChipBody moment={moment} target={target}/>;
 const label=choose?.label??(onEvent?ON_EVENT_LABELS[onEvent]:undefined);
 return label?<span className="choose-effect">{label}: {chip}</span>:chip;
}

function MomentChipBody({moment,target}:{moment:Moment;target:Card['target']}) {
 const prefix=momentConditionText(moment.when);
 switch(moment.effect) {
  case 'DAMAGE':return <span>⚔ {prefix}Inflict {amountText(moment)}{moment.area?moment.area.choose?` · a different model within range ${moment.area.range} of target`:` · each other mage within range ${moment.area.range} of target`:moment.scope==='TARGET_ROOM'?' · every model in target room':moment.scope==='CASTER_ROOM'?' · enemy models in your room':moment.scope==='ADJACENT_ROOMS'?' · enemy models in target room and rooms within range 1':moment.scope==='CHOSEN_MAGE'?' · that mage':target==='ROOM'?' · enemy models in target room':''}</span>;
  case 'PAIN':return <span>✦ {prefix}{moment.optional?'May suffer ':''}Pain {amountText(moment)}</span>;
  case 'INSTABILITY':return <span>◆ {prefix}{amountText(moment)} instability{moment.scope==='CASTER_ROOM'?' · caster’s room':target==='ROOM'?' · target room':''}</span>;
  case 'HEAL':return <span className="heal-effect">♥ {prefix}{moment.amount} heal{moment.scope==='TARGET_ROOM'?' · all models in target room':''}</span>;
  case 'CONVERT':return <span className="convert-effect">↻ {prefix}{moment.amount>=99?'All':moment.amount} convert · {moment.scope==='TARGET_ROOM'?'damage on every model in target room':moment.scope==='OTHER_MAGES'?'damage on each other mage':moment.scope==='CHOSEN_MAGE'?'damage on a mage of your choice':target==='ROOM'?'room cubes':'damage cubes'}</span>;
  case 'BLACK_ROSE_CONVERT':return <span className="convert-effect">✺ {prefix}BR convert {moment.amount}{moment.scope==='CASTER'?' · your mage · last damage from other mages':''}</span>;
  case 'SUMMON':return <span className="summon-effect">✧ {prefix}Summon {moment.kind==='CHOICE'?`an evocation of your choice${moment.maxHealth!==undefined?` (max ${moment.maxHealth} health)`:''}`:moment.kind==='EVENT_MODEL'?'the lost evocation again':moment.kind}</span>;
  case 'REMOVE_EVOCATION':return <span className="summon-effect">✕ {prefix}{moment.chosen?'Remove the target evocation':`May remove one of your ${moment.archetype==='UNDEAD'?'undead evocations':moment.archetype==='CONSTRUCT'?'constructs':'evocations'} in the target room`}</span>;
  case 'ACTIVATE_EVOCATION':return <span className="summon-effect">↝ {prefix}It activates{moment.attackBonus?` · +${moment.attackBonus} attack`:''} · move / attack in either order</span>;
  case 'REMOVE_NIGHTMARES':return <span>☾ {prefix}Remove up to {moment.max} Nightmares</span>;
  case 'ASSIGN_NIGHTMARE_PER_REMOVED':return <span>☾ {prefix}Assign an Umbra to any mage per removed Nightmare</span>;
  case 'LOSE_VP':return <span>★ {prefix}Lose {moment.amount} VP{moment.area?` · each other mage within range ${moment.area.range} of target`:''}</span>;
  case 'ATTACK_BONUS':return <span>⚔ {prefix}Next activation +{moment.amount} attack</span>;
  case 'MOVE_DAMAGED':return <span>→ {prefix}Move a damaged model up to {moment.distance}</span>;
  case 'ACTIVATE_ROOM':return <span>⌖ {prefix}Activate that room</span>;
  case 'ASSIGN_UPGRADE':return <span className="summon-effect">⚙ {prefix}Assign {moment.upgrade==='CHOICE'?'an upgrade of your choice':moment.upgrade==='RANDOM'?'a random upgrade':'an upgrade'}</span>;
  case 'DISCARD_UPGRADE':return <span className="summon-effect">⚙ {prefix}Discard the target’s upgrade</span>;
  case 'MOVE_TARGET':return <span>→ {prefix}{moment.scope==='CASTER'||target==='SELF'?'Move yourself':'Move the target'} up to {moment.distance}</span>;
  case 'SEARCH_GRIMOIRE':return <span>☷ {prefix}Draw {moment.keyword==='SUMMON'?'a Summon card':'a card'} from your grimoire</span>;
  case 'ACTIVATE_TARGET':return <span className="summon-effect">↝ {prefix}The target activates under your control</span>;
  case 'ACTIVATE_CHOICE':return <span className="summon-effect">↝ {prefix}Activate {moment.anyOwner?'any mage’s':'one of your'} {moment.archetype==='CONSTRUCT'?'constructs':'evocations'}{moment.attackBonus?` · +${moment.attackBonus} attack`:''}{moment.movementBonus?` · +${moment.movementBonus} movement`:''}{moment.near?` · within range ${moment.near.range} of the target`:''}</span>;
  case 'GAIN_VP':return <span>★ {prefix}Gain {amountText(moment)} VP</span>;
  case 'GAIN_VP_PER_ALTAR':return <span>★ {prefix}Gain 1 VP per Altar · max {moment.max}</span>;
  case 'COMPLETE_QUEST':return <span>☾ {prefix}Pay moon level in VP to complete an active quest</span>;
  case 'RESHUFFLE_DRAW':return <span>✧ {prefix}Shuffle discard into grimoire · reveal and draw {moment.amount}</span>;
  case 'DRAW_QUEST':return <span>☷ {prefix}Draw 1 quest</span>;
  case 'ACTIVATE_TARGET_ROOM':return <span>⌖ {prefix}Activate the target room</span>;
  case 'MOVE_MODEL':return <span>→ {prefix}Move any model to a room within range {moment.distance}</span>;
  case 'PLACE_ALTAR_CUBES':return <span>◆ {prefix}Place cubes equal to the Altars in play</span>;
  case 'PREVENT_SPELL':return <span>🛡 {prefix}Ignore that spell effect</span>;
  case 'BLACK_ROSE_ALTAR_TITHE':return <span>🛡 {prefix}{moment.placeCube?`Optionally damage an Altar to place 1 instability within range ${moment.placeCube.range} of it`:'Optionally damage an Altar for 1 BR VP'}</span>;
  case 'DRAW_QUESTS_KEEP':return <span>☷ {prefix}Draw {moment.draw} quests from the current or next moon · keep {moment.keep}</span>;
  case 'REMOVE_TOTEMS':return <span className="summon-effect">✕ {prefix}Remove up to {moment.max} Totems{moment.vpIfAll?` · gain ${moment.vpIfAll} VP if all removed`:''}</span>;
  case 'ACTIVATE_ROOM_NEAR_TARGET':return <span>⌖ {prefix}Activate a room within range {moment.range} of the target</span>;
  case 'DISCARD_EVENT':return <span>✕ {prefix}Discard 1 event</span>;
  case 'MOVE_ALTAR':return <span>→ {prefix}Move an Altar up to {moment.distance}</span>;
  case 'REDIRECT_DAMAGE':return <span>🛡 {prefix}One of your evocations may suffer the damage instead</span>;
  case 'CHOOSE_ONE':return <span>☰ {prefix}Choose one: {moment.options.map(option=>option.label).join(' · ')}</span>;
  case 'PULL_INTO_ROOM':return <span>→ {prefix}Place a model within range {moment.distance} inside the target room</span>;
  case 'PLACE_TARGET_IN_CASTER_ROOM':return <span>→ {prefix}Place the target in your room</span>;
  case 'DRAW_COMPLETED_QUESTS':return <span>☷ {prefix}Draw {moment.amount} completed {moment.moon===2?'second':'third'}-moon quests</span>;
  case 'DEFEAT_TARGET':return <span>☠ {prefix}Defeat {moment.scope==='ADJACENT_ROOMS'?'each other mage in target room and rooms within range 1':'the target'}{moment.noRewards?' · nobody gains defeat VP rewards':''}</span>;
 }
}

// Dark-side details remain face-specific; only the card name and instability are shared.
export function DarkSideDescription({card,showInstability=true,selected=false,chooseSide=false,onSelectSide,disabled=false}:{card:Card;showInstability?:boolean;selected?:boolean;chooseSide?:boolean;onSelectSide?:()=>void;disabled?:boolean}) {
 const dark=getDarkSide(card);
 const type=dark.spellType??'CONTINGENCY';
 const reactive=['TRAP','PROTECTION'].includes(type);
 const moments:Moment[]=reactive?(dark.triggerEffects??dark.moments):dark.ongoing?dark.ongoing.effects:dark.moments;
 const content=<>
  <span className="spell-meta-line"><span className="spell-type" data-spell-type={type}><SpellTypeIcon type={type}/><span>{SPELL_TYPE_LABELS[type]}</span></span><span>Range {dark.range===Number.POSITIVE_INFINITY?'∞':dark.range}</span><span>Target: {SPELL_TARGET_DESCRIPTIONS[dark.target]}</span>{dark.element&&<span className="spell-element" data-element={dark.element}>{ELEMENT_GLYPHS[dark.element]} {dark.element}</span>}{card.powerful&&<span>Remove after use</span>}</span>
  {dark.triggerText&&<span className="spell-trigger">{dark.triggerText}</span>}
  <span className="spell-dark-effects">{showInstability&&isUnstable(card)&&<span>◆ 1 instability · caster’s room</span>}{moments.map((moment,index)=><MomentChip key={index} moment={moment} target={reactive&&'target' in moment?(moment.target==='BOUND_ROOM'||moment.target==='EVENT_ROOM'?'ROOM':'MODEL'):dark.target}/>)}</span>
  {dark.enhancement&&<span className="spell-enhancement">⚗ {dark.enhancement.text}</span>}
  {dark.rulesText&&<span className="spell-rules">{dark.rulesText}</span>}
 </>;
 if(chooseSide)return <button type="button" className="spell-dark-side spell-face-select" data-side="DARK" data-selected={selected?true:undefined} aria-label={`Choose dark face of ${card.name}`} aria-pressed={selected} disabled={disabled} onClick={onSelectSide}>{content}</button>;
 return <span className="spell-dark-side" data-side="DARK">{content}</span>;
}

// Keep the condition above both printed moments and explanatory effect text.
// Reactive effects come from the instructions that actually resolve on reveal.
export function SpellDescription({card,showMoments=false,showInstability=true}:{card:Card;showMoments?:boolean;showInstability?:boolean}) {
 const {triggerText,rulesText}=getSpellDescription(card);
 const reactive=['TRAP','PROTECTION'].includes(getSpellType(card));
 const moments=reactive?(card.triggerEffects??getMainMoments(card)):getMainMoments(card);
 return <>
  {triggerText&&<span className="spell-trigger">{triggerText}</span>}
    {showMoments&&<span className="spell-effects">{showInstability&&isUnstable(card)&&<span>◆ 1 instability · caster’s room</span>}{moments.map((moment,index)=><MomentChip key={index} moment={moment} target={reactive&&'target' in moment?(moment.target==='BOUND_ROOM'||moment.target==='EVENT_ROOM'?'ROOM':'MODEL'):card.target}/>)}</span>}
  {card.enhancement&&<span className="spell-enhancement">⚗ {card.enhancement.text}</span>}
    {rulesText&&<span className="spell-rules">{rulesText}</span>}
 </>;
}