import { mainEffects } from '../src/cards';
import { describe, expect, it } from 'vitest';
import { applyAction, createAgonyDeck, createGame, createShamanicDeck, EVOCATION_MODEL_LIMITS, evocationAttack, getEvocationSupply, moment, spellFilterAllows, summonEvocation } from '../src';
import type { Card, GameState } from '../src';

const origin={q:0,r:0};
function fixture():GameState {
 const s=createGame(4);s.phase='ACTION';s.round=1;s.currentPlayerId='p1';s.firstPlayerId='p1';
 s.activation={playerId:'p1',actionsUsed:0,exploring:0,sequencedSpellUsed:false,spellsCast:0,discardedExit:false,roomEffectUsed:false};
 for(const p of s.players)p.wizard.position={...origin};
 return s;
}

describe('shared evocation model supplies',()=>{
 it('starts with the listed shared supplies, including five Totems',()=>{
  expect(EVOCATION_MODEL_LIMITS).toEqual({SUCCUBUS:3,CADAVER:6,COLOSSUS:3,NIGREDO:3,UMBRA:9,TOTEM:5,ALBEDO:1,ANCESTRAL_TOTEM:1,MYSTIC_TOTEM:1});
  expect(getEvocationSupply(fixture())).toEqual({SUCCUBUS:3,CADAVER:6,COLOSSUS:3,NIGREDO:3,UMBRA:9,TOTEM:5,ALBEDO:1,ANCESTRAL_TOTEM:1,MYSTIC_TOTEM:1});
 });
 it.each(['SUCCUBUS','CADAVER'] as const)('enforces the global %s supply across different owners',kind=>{
  const s=fixture(),limit=EVOCATION_MODEL_LIMITS[kind];
  for(let i=0;i<limit;i++)expect(summonEvocation(s,s.players[1+Math.floor(i/3)],kind,origin)).toBeDefined();
  const before=structuredClone(s.evocations);
  expect(getEvocationSupply(s)[kind]).toBe(0);
  expect(summonEvocation(s,s.players[0],kind,origin)).toBeUndefined();
  expect(s.evocations).toEqual(before);
  expect(s.log.at(-1)).toMatch(/shared supply/);
 });
 it('keeps the per-mage three-model cap separate from both shared supplies',()=>{
  const s=fixture(),p=s.players[0];
  summonEvocation(s,p,'CADAVER',origin);summonEvocation(s,p,'SUCCUBUS',origin);summonEvocation(s,p,'CADAVER',origin);
  expect(getEvocationSupply(s)).toEqual({SUCCUBUS:2,CADAVER:4,COLOSSUS:3,NIGREDO:3,UMBRA:9,TOTEM:5,ALBEDO:1,ANCESTRAL_TOTEM:1,MYSTIC_TOTEM:1});
  expect(summonEvocation(s,p,'SUCCUBUS',origin)).toBeUndefined();
  expect(summonEvocation(s,p,'CADAVER',origin)).toBeUndefined();
  expect(getEvocationSupply(s)).toEqual({SUCCUBUS:2,CADAVER:4,COLOSSUS:3,NIGREDO:3,UMBRA:9,TOTEM:5,ALBEDO:1,ANCESTRAL_TOTEM:1,MYSTIC_TOTEM:1});
  expect(summonEvocation(s,s.players[1],'SUCCUBUS',origin)).toBeDefined();
 });
 it.each(['SUCCUBUS','CADAVER'] as const)('returns a destroyed %s to supply for another mage',kind=>{
  const s=fixture(),limit=EVOCATION_MODEL_LIMITS[kind];
  for(let i=0;i<limit;i++)summonEvocation(s,s.players[1+Math.floor(i/3)],kind,origin);
  const victim=s.evocations[0];
  s.players[0].prepared.rapid={used:false,card:{id:'destroy',name:'Destroy servant',kind:'SPELL',target:'EVOCATION',range:0,effects:mainEffects([moment.damage(victim.health)])}};
  const before=structuredClone(s);
  const result=applyAction(s,{type:'CAST_SPELL',playerId:'p1',slot:'rapid',targetEvocationId:victim.id});
  expect(s).toEqual(before);
  expect(getEvocationSupply(result)[kind]).toBe(1);
  expect(getEvocationSupply(s)[kind]).toBe(0); // Undo/old snapshots retain their own inventory.
  expect(result.players[0].cubes.onEvocations).toBe(0);
  expect(result.players[0].cubes.available).toBe(s.players[0].cubes.available);
  expect(summonEvocation(result,result.players[3],kind,origin)).toMatchObject({playerId:'p4',kind});
  expect(getEvocationSupply(result)[kind]).toBe(0);
 });
 it('honors legacy model snapshots with no kind field and clamps malformed over-cap counts at zero',()=>{
  const s=fixture();
  const e=summonEvocation(s,s.players[0],'SUCCUBUS',origin)!;delete e.kind;
  e.name='Renamed servant';
  expect(getEvocationSupply(s)).toEqual({SUCCUBUS:2,CADAVER:6,COLOSSUS:3,NIGREDO:3,UMBRA:9,TOTEM:5,ALBEDO:1,ANCESTRAL_TOTEM:1,MYSTIC_TOTEM:1});
  s.evocations=Array.from({length:4},(_,i)=>({...e,id:`legacy-${i}`}));
  expect(getEvocationSupply(s).SUCCUBUS).toBe(0);
 });
 it('lets Cross and Delight finish Pain but never activates an old model when all Succubi are in play',()=>{
  const s=fixture();
  for(const p of s.players.slice(1))summonEvocation(s,p,'SUCCUBUS',origin);
  const card=createAgonyDeck('test').find(c=>c.name==='Cross and Delight')!;
  s.players[0].prepared.rapid={card,used:false};
  const result=applyAction(s,{type:'CAST_SPELL',playerId:'p1',slot:'rapid',roomId:'room-0,0'});
  expect(result.evocations).toHaveLength(3);
  expect(result.evocationActivation).toBeNull();
  expect(result.players[0].wizard.blackDamage).toBe(1);
  expect(result.activation?.actionsUsed).toBe(1);
  expect(getEvocationSupply(result).SUCCUBUS).toBe(0);
 });
 it.each([0,1])('summons only the %i remaining Cadavers from a Grey room',remaining=>{
  let s=fixture();
  for(let i=0;i<6-remaining;i++)summonEvocation(s,s.players[1+Math.floor(i/3)],'CADAVER',origin);
  const grey=s.board.rooms.find(r=>r.color==='grey')!;grey.scored=true;
  s.players[0].wizard.position={...grey.tiles[0]};
  const tokens=s.players[0].actionTokens;
  s=applyAction(s,{type:'BEGIN_PHYSICAL_ACTION',playerId:'p1',kind:'EXPLORE'});
  s=applyAction(s,{type:'ACTIVATE_ROOM',playerId:'p1'});
  expect(s.evocations.filter(e=>e.playerId==='p1')).toHaveLength(remaining);
  expect(s.evocations).toHaveLength(6);
  expect(getEvocationSupply(s).CADAVER).toBe(0);
  expect(s.log.filter(line=>line.includes(`summons Cadaver in ${grey.name}`))).toHaveLength(remaining);
  expect(s.board.rooms.find(r=>r.id===grey.id)!.specialUsed).toBe(false);
  expect(s.activation?.roomEffectUsed).toBe(true);
  expect(s.activation?.actionsUsed).toBe(1);
  expect(s.players[0].actionTokens).toBe(tokens-1);
 });
});

describe('blank Cadaver effect',()=>{
 it('keeps its base stats without a passive or triggered ability, even when wounded',()=>{
  const s=fixture(),cadaver=summonEvocation(s,s.players[0],'CADAVER',origin)!;
  expect(cadaver).toMatchObject({kind:'CADAVER',movement:2,attack:2,health:2});
  expect(cadaver.passive).toBeUndefined();expect(cadaver.ability).toBeUndefined();
  cadaver.damageCubes=1;expect(evocationAttack(cadaver)).toBe(2);
  cadaver.passive='WOUNDED_FURY'; // Older saved models must also have the blank effect.
  expect(evocationAttack(cadaver)).toBe(2);
 });
 it('deals only base damage through the actual wounded Cadaver activation',()=>{
  const s=fixture(),cadaver=summonEvocation(s,s.players[0],'CADAVER',origin)!;
  cadaver.damageCubes=1;
  const active=applyAction(s,{type:'ACTIVATE_EVOCATION',playerId:'p1',evocationId:cadaver.id});
  const result=applyAction(active,{type:'EVOCATION_ATTACK',playerId:'p1',targetId:'p2'});
  expect(result.players[1].wizard.damageCubes).toBe(2);
 });
 it('does not blank Succubus Wounded Fury or Soul Tithe',()=>{
  const s=fixture(),succubus=summonEvocation(s,s.players[0],'SUCCUBUS',origin)!;
  succubus.damageCubes=2;
  expect(evocationAttack(succubus)).toBe(3);
  expect(succubus.ability).toBe('SOUL_TITHE');
 });
});

describe('forgotten evocations',()=>{
 const asForgotten=(s:GameState,kind:'ALBEDO'|'ANCESTRAL_TOTEM'|'MYSTIC_TOTEM')=>{
  const e=summonEvocation(s,s.players[0],'CADAVER',origin)!;
  return Object.assign(e,{kind,name:kind==='ALBEDO'?'Albedo':kind==='ANCESTRAL_TOTEM'?'Ancestral Totem':'Mystic Totem',archetype:kind==='ALBEDO'?'CONSTRUCT':'ALTAR',movement:kind==='ALBEDO'?2:0,attack:kind==='ALBEDO'?5:0,health:kind==='ALBEDO'?4:7});
 };
 it('refuses to summon forgotten evocations outside a forgotten spell',()=>{
  const s=fixture();
  expect(summonEvocation(s,s.players[0],'ALBEDO',origin)).toBeUndefined();
  expect(s.log.at(-1)).toMatch(/only be summoned by a forgotten spell/);
  expect(getEvocationSupply(s).ALBEDO).toBe(1);
 });
 it('keeps Albedo out of every spell target',()=>{
  const s=fixture(),albedo=asForgotten(s,'ALBEDO'),anySpell={effects:[]} as unknown as Card;
  expect(spellFilterAllows(anySpell,'p1',{playerId:'p1',evocation:albedo})).toBe(false);
  expect(spellFilterAllows(anySpell,'p1',{playerId:'p1',evocation:{...albedo,kind:'SUCCUBUS'}})).toBe(true);
 });
 it('blocks removal spells from non-forgotten cards but not from forgotten ones',()=>{
  const s=fixture(),totem=asForgotten(s,'ANCESTRAL_TOTEM');
  const pyre=createShamanicDeck('shamanic','shamanic').find(c=>c.name==='Pyre Spirit')!;
  const target={playerId:'p1',evocation:totem};
  expect(spellFilterAllows({...pyre,targetFilter:{}},'p1',target)).toBe(false);
  expect(spellFilterAllows({...pyre,targetFilter:{},powerful:true},'p1',target)).toBe(true);
 });
 it('gives the controller 1 VP when an Ancestral Totem activates and finishes the activation',()=>{
  const s=fixture(),totem=asForgotten(s,'ANCESTRAL_TOTEM');
  const result=applyAction(s,{type:'ACTIVATE_EVOCATION',playerId:'p1',evocationId:totem.id});
  expect(result.players[0].victoryPoints).toBe(1);
  expect(result.evocationActivation ?? null).toBeNull();
 });
 it('lets the controller choose the room for a Mystic Totem to place 3 instability',()=>{
  const s=fixture(),totem=asForgotten(s,'MYSTIC_TOTEM');
  const pending=applyAction(s,{type:'ACTIVATE_EVOCATION',playerId:'p1',evocationId:totem.id});
  const decision=pending.pendingDecision!;
  const room=pending.board.rooms.find(r=>r.id===decision.options[0].id)!;
  const result=applyAction(pending,{type:'RESPOND_CHOICE',playerId:'p1',key:decision.key,choiceId:room.id});
  expect(result.board.rooms.find(r=>r.id===room.id)!.instability).toBe(room.instability+3);
 });
});
