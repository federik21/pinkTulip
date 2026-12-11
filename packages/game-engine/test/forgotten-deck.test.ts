import { mainEffects, moment } from '../src/cards';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame, createPowerfulDeck, createShamanicDeck, ignoresSpellFrom } from '../src';
import type { Card, GameAction, GameState, Hex, Player, Quest, SpellSide } from '../src';

const activation=(playerId:string)=>({playerId,actionsUsed:0,exploring:0,spellsCast:0,sequencedSpellUsed:false,discardedExit:false,roomEffectUsed:false});
// p1 casts from the central room; the other mages start next to it unless a test moves them.
function fixture(positions:Hex[]=[{q:0,r:0},{q:1,r:0},{q:-1,r:0}]):GameState {
 const s=createGame(3);s.phase='ACTION';s.round=1;s.currentPlayerId='p1';s.firstPlayerId='p1';s.activation=activation('p1');
 s.players.forEach((p,i)=>{p.wizard.position={...positions[i]};});
 return s;
}
const forgotten=(name:string)=>createPowerfulDeck().find(card=>card.name===name)!;
const player=(s:GameState,id:string)=>s.players.find(p=>p.id===id)!;
// Where a defeated mage respawns.
const cell=(s:GameState,id:string)=>s.board.rooms.find(room=>room.id===player(s,id).wizard.startingRoomId)!.tiles[0];
function cast(s:GameState,card:Card,target:Partial<Extract<GameAction,{type:'CAST_SPELL'}>>={},side:SpellSide='LIGHT',by='p1') {
 s.currentPlayerId=by;s.activation=activation(by);
 player(s,by).prepared.rapid={card,used:false,...(side==='DARK'?{side}:{})};
 return applyAction(s,{type:'CAST_SPELL',playerId:by,slot:'rapid',...target} as GameAction);
}
function choose(s:GameState,choiceId:string|undefined) {
 const decision=s.pendingDecision!;
 expect(decision.kind).toBe('CHOICE');
 return applyAction(s,{type:'RESPOND_CHOICE',playerId:decision.playerId,key:decision.key,choiceId});
}
function wound(target:Player,source:Player,amount:number) {
 target.wizard.damageCubes+=amount;target.wizard.damageByPlayer[source.id]=(target.wizard.damageByPlayer[source.id]??0)+amount;
 source.cubes.available-=amount;source.cubes.onWizard+=amount;
}
const blast=(target:Card['target'],amount:number):Card=>({id:`blast-${target}`,name:'Blast',kind:'SPELL',spellType:'COMBAT',range:Number.POSITIVE_INFINITY,target,effects:mainEffects([moment.damage(amount)])});

describe('forgotten spell deck',()=>{
 it('replaces the supply with the ten two-sided forgotten spells, one copy each',()=>{
  const deck=createPowerfulDeck();
  expect(deck.map(card=>card.name).sort()).toEqual(["Ancient's Symbol",'Arcane Barrage','Cursed Bond','Killer Fog','Moskstraumen','Opera','Prismatic Cage','Supreme Fireball','Wish','Word of Death']);
  expect(new Set(deck.map(card=>card.id)).size).toBe(10);
  expect(deck.every(card=>card.powerful)).toBe(true);
  expect(deck.filter(card=>card.lightOnly).map(card=>card.name).sort()).toEqual(['Prismatic Cage','Wish']);
  expect(createGame(2).powerfulDeck).toHaveLength(10);
 });

 it.each([['LIGHT','ANCESTRAL_TOTEM'],['DARK','MYSTIC_TOTEM']] as const)("Ancient's Symbol (%s) summons its forgotten altar in any room",(side,kind)=>{
  const r=cast(fixture(),forgotten("Ancient's Symbol"),{roomId:'room-2,-2'},side);
  expect(r.evocations).toEqual([expect.objectContaining({kind,playerId:'p1',position:{q:2,r:-2}})]);
 });

 it('Killer Fog damages the target and converts 2 damage on every other mage except the caster',()=>{
  const s=fixture(),[p1,p2,p3]=s.players;
  wound(p3,p2,2);wound(p1,p2,2);
  const r=cast(s,forgotten('Killer Fog'),{targetPlayerId:'p2'});
  expect(player(r,'p2').wizard).toMatchObject({damageCubes:4,damageByPlayer:{p1:4}});
  expect(player(r,'p3').wizard.damageByPlayer).toEqual({p1:2});
  expect(player(r,'p1').wizard.damageByPlayer).toEqual({p2:2});
 });

 it('Moskstraumen lets the caster place nearby models in the target room before the 4 damage',()=>{
  // Target room-1,0; p2 stands next to it, p3 is two rooms away.
  const s=fixture([{q:0,r:0},{q:2,r:0},{q:-1,r:0}]);
  let r=cast(s,forgotten('Moskstraumen'),{roomId:'room-1,0'});
  expect(r.pendingDecision!.options.map(option=>option.id).sort()).toEqual([s.players[0].wizard.id,s.players[1].wizard.id].sort());
  r=choose(r,s.players[1].wizard.id);
  r=choose(r,undefined);r=choose(r,undefined);
  expect(player(r,'p2').wizard).toMatchObject({position:{q:1,r:0},damageCubes:4});
  expect(player(r,'p1').wizard).toMatchObject({position:{q:0,r:0},damageCubes:0});
  expect(player(r,'p3').wizard.damageCubes).toBe(0);
 });

 it('Opera grants 3 VP once and makes its mage ignore the spells of other mages',()=>{
  let r=cast(fixture(),forgotten('Opera'));
  expect(player(r,'p1').victoryPoints).toBe(3);
  expect(ignoresSpellFrom(r,'p1','p2')).toBe(true);
  expect(ignoresSpellFrom(r,'p1','p1')).toBe(false);
  expect(()=>cast(structuredClone(r),blast('MAGE',2),{targetPlayerId:'p1'},'LIGHT','p2')).toThrow(/ignores your spells/);
  r=cast(r,blast('ROOM',2),{roomId:'room-0,0'},'LIGHT','p2');
  expect(player(r,'p1').wizard.damageCubes).toBe(0);
 });

 it('Opera (dark) summons Albedo in any room and starts its activation',()=>{
  const r=cast(fixture(),forgotten('Opera'),{roomId:'room-2,-2'},'DARK');
  const albedo=r.evocations.find(e=>e.kind==='ALBEDO')!;
  expect(albedo).toMatchObject({playerId:'p1',position:{q:2,r:-2}});
  expect(r.evocationActivation).toMatchObject({playerId:'p1',evocationId:albedo.id});
 });

 it('Prismatic Cage can place the target in the caster’s room and inflict 1 damage',()=>{
  const s=fixture([{q:0,r:0},{q:2,r:0},{q:-1,r:0}]);
  let r=cast(s,forgotten('Prismatic Cage'),{targetPlayerId:'p2'});
  expect(r.pendingDecision!.options).toHaveLength(5);
  r=choose(r,'4');
  expect(player(r,'p2').wizard).toMatchObject({position:{q:0,r:0},damageCubes:1});
 });

 it('Supreme Fireball hits the target room and its neighbours, and Protection spells do not trigger',()=>{
  const setup=()=>{
   const s=fixture([{q:0,r:0},{q:2,r:0},{q:1,r:0}]);
   const totem=createShamanicDeck('shamanic','shamanic').find(card=>card.name==='Earth Totem')!;
   s.readiedSpells=[{id:'earth-totem',playerId:'p2',card:totem}];s.activeSpellOrder=['earth-totem'];
   return s;
  };
  const light=cast(setup(),forgotten('Supreme Fireball'),{roomId:'room-2,0'});
  expect(light.pendingDecision).toBeFalsy();
  expect(player(light,'p2').wizard.damageCubes).toBe(5);
  expect(player(light,'p3').wizard.damageCubes).toBe(2);
  expect(player(light,'p1').wizard.damageCubes).toBe(0);
  // The dark side keeps normal Protection timing.
  expect(cast(setup(),forgotten('Supreme Fireball'),{roomId:'room-2,0'},'DARK').pendingDecision?.kind).toBe('REACTIVE_SPELL');
 });

 it('Supreme Fireball (dark) places 2 instability per model it damaged',()=>{
  const r=cast(fixture([{q:0,r:0},{q:2,r:0},{q:2,r:0}]),forgotten('Supreme Fireball'),{roomId:'room-2,0'},'DARK');
  expect(r.players.slice(1).map(p=>p.wizard.damageCubes)).toEqual([5,5]);
  expect(r.board.rooms.find(room=>room.id==='room-2,0')!.cubesByPlayer.p1).toBe(4);
 });

 it('Word of Death (dark) defeats the target without defeat rewards and gives the caster 5 VP',()=>{
  const s=fixture();
  wound(s.players[1],s.players[2],3);
  const r=cast(s,forgotten('Word of Death'),{targetPlayerId:'p2'},'DARK');
  expect(player(r,'p2').wizard).toMatchObject({damageCubes:0,position:cell(r,'p2')});
  expect(r.players.map(p=>p.victoryPoints)).toEqual([5,0,0]);
  expect(player(r,'p1').trophies).toEqual(['p2']);
 });

 it('Word of Death defeats every other mage in and around the caster’s room for 2 VP each',()=>{
  const r=cast(fixture([{q:0,r:0},{q:0,r:0},{q:1,r:0}]),forgotten('Word of Death'),{roomId:'room-0,0'});
  expect(r.players.map(p=>p.victoryPoints)).toEqual([4,0,0]);
  expect(player(r,'p1').wizard.alive).toBe(true);
  expect(r.players.slice(1).map(p=>p.wizard.position)).toEqual([cell(r,'p2'),cell(r,'p3')]);
 });

 describe('Wish',()=>{
  function defeatWithWish(option:string) {
   const s=fixture([{q:1,r:0},{q:0,r:0},{q:-1,r:0}]);
   s.readiedSpells=[{id:'wish',playerId:'p1',card:forgotten('Wish')}];s.activeSpellOrder=['wish'];
   let r=cast(s,blast('MAGE',10),{targetPlayerId:'p1'},'LIGHT','p2');
   const reactive=r.pendingDecision!;
   expect(reactive).toMatchObject({kind:'REACTIVE_SPELL',playerId:'p1'});
   r=applyAction(r,{type:'RESPOND_REACTIVE_SPELL',playerId:'p1',key:reactive.key,activeSpellId:'wish'});
   return choose(r,option);
  }
  it('can cancel the defeat: heal all damage and gain 2 VP',()=>{
   const r=defeatWithWish('4');
   expect(player(r,'p1').wizard).toMatchObject({damageCubes:0,position:{q:1,r:0}});
   expect(player(r,'p1').victoryPoints).toBe(2);
   expect(player(r,'p2').trophies).toEqual([]);
  });
  it('can draw 2 completed second-moon quests to solve later as a free action',()=>{
   const r=defeatWithWish('0');
   const quests=[player(r,'p1').quest,...player(r,'p1').additionalQuests].filter((q):q is Quest=>!!q);
   expect(quests).toHaveLength(2);
   expect(quests.every(q=>q.completed&&!q.claimed)).toBe(true);
   expect(player(r,'p1').wizard.position).toEqual(cell(r,'p1'));
  });
 });

 it('Cursed Bond mirrors the VP and spell damage of its target',()=>{
  const s=fixture([{q:0,r:0},{q:1,r:0},{q:2,r:0}]);
  let r=cast(s,forgotten('Cursed Bond'),{targetPlayerId:'p2'});
  const spell:Card={...blast('MAGE',2),effects:mainEffects([moment.damage(2),{effect:'GAIN_VP',amount:1}])};
  r=cast(r,spell,{targetPlayerId:'p3'},'LIGHT','p2');
  expect(player(r,'p3').wizard.damageCubes).toBe(2);
  expect(player(r,'p1').victoryPoints).toBe(1);
  expect(player(r,'p2').wizard.damageByPlayer).toEqual({p1:2});
 });

 it('Cursed Bond (dark) mirrors quest VP and cubes, placing the cubes in the caster’s room',()=>{
  const s=fixture([{q:0,r:0},{q:1,r:0},{q:2,r:0}]);
  let r=cast(s,forgotten('Cursed Bond'),{targetPlayerId:'p2'},'DARK');
  const centre=()=>r.board.rooms.find(room=>room.id==='room-0,0')!.cubesByPlayer.p1??0;
  const before=centre();
  const rewardAction:Card={id:'reward',name:'Reward',kind:'SPELL',range:Number.POSITIVE_INFINITY,target:'ROOM',effects:mainEffects([moment.instability(2)])};
  player(r,'p2').quest={id:'bond-quest',name:'Bond quest',description:'',kind:'KILL',amount:1,reward:2,completed:true,claimed:false,rewardAction};
  r.currentPlayerId='p2';r.activation=activation('p2');
  r=applyAction(r,{type:'USE_QUEST_REWARD',playerId:'p2',questId:'bond-quest',roomId:'room-2,-2'});
  expect(player(r,'p1').victoryPoints).toBe(2);
  expect(centre()-before).toBe(2);
 });
});
