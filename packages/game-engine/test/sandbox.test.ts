import { describe, expect, it } from 'vitest';
import { applyAction, canPlayerAct, createGame, createSandboxGame, getAllMoments, getSandboxSpellCatalog, getSpellType, GameRuleError, SANDBOX_ACTION_LIMIT, turnActionLimit } from '../src';
import type { GameAction, GameState } from '../src';

const act=(g:GameState,action:GameAction)=>applyAction(g,action);
const roomOf=(g:GameState,id:string)=>g.board.rooms.find(r=>r.tiles.some(h=>h.q===g.players.find(p=>p.id===id)!.wizard.position.q&&h.r===g.players.find(p=>p.id===id)!.wizard.position.r))!;
const give=(g:GameState,playerId:string,cardId:string,extra:Partial<Extract<GameAction,{type:'SANDBOX_GIVE_SPELL'}>>={})=>act(g,{type:'SANDBOX_GIVE_SPELL',playerId,cardId,...extra});

describe('sandbox mode',()=>{
 it('starts in the Action phase with four color-named mages in regular rooms',()=>{
  const g=createSandboxGame();
  expect(g.sandbox).toBe(true);expect(g.phase).toBe('ACTION');
  expect(g.players.map(p=>p.name)).toEqual(['Rose','Blue','Amber','Green']);
  expect(g.players.every(p=>p.connected&&p.ready)).toBe(true);
  expect(g.currentPlayerId).toBe('p1');
  const rooms=g.players.map(p=>roomOf(g,p.id));
  expect(new Set(rooms.map(r=>r.id)).size).toBe(4);
  expect(rooms.every(r=>!r.startingFor)).toBe(true);
  expect(turnActionLimit(g)).toBe(SANDBOX_ACTION_LIMIT);expect(turnActionLimit(createGame())).toBe(2);
  expect(JSON.parse(JSON.stringify(g)).sandbox).toBe(true);
 });

 it('allows unlimited actions without ending the turn and rejects turn/phase endings',()=>{
  let g=createSandboxGame();
  for(let i=0;i<6;i++) {
   g=act(g,{type:'BEGIN_PHYSICAL_ACTION',playerId:'p1',kind:'EXPLORE'});
   g=act(g,{type:'SKIP_PHYSICAL_EFFECTS',playerId:'p1'});
  }
  expect(g.currentPlayerId).toBe('p1');expect(g.phase).toBe('ACTION');
  expect(g.activation?.actionsUsed).toBe(6);expect(g.players[0].actionTokens).toBeGreaterThan(0);
  expect(canPlayerAct(g,g.players[0])).toBe(true);
  for(const type of ['END_ACTIVATION','PASS_ROUND'] as const)expect(()=>act(g,{type,playerId:'p1'})).toThrow(GameRuleError);
 });

 it('switches the active mage',()=>{
  let g=createSandboxGame();
  g=act(g,{type:'SANDBOX_SWITCH_MAGE',playerId:'p3'});
  expect(g.currentPlayerId).toBe('p3');expect(g.activation?.playerId).toBe('p3');
  g=act(g,{type:'BEGIN_PHYSICAL_ACTION',playerId:'p3',kind:'EXPLORE'});
  expect(g.activation?.physicalAction).toBeTruthy();
  g=act(g,{type:'SANDBOX_SWITCH_MAGE',playerId:'p2'});
  expect(g.currentPlayerId).toBe('p2');expect(g.activation?.physicalAction).toBeFalsy();
 });

 it('gives any spell, casts numbered slots in any order, and keeps granted copies out of the decks',()=>{
  let g=createSandboxGame();
  const catalog=getSandboxSpellCatalog();
  expect(catalog.length).toBeGreaterThan(50);
  expect(new Set(catalog.map(c=>`${c.schoolId}|${c.name}`)).size).toBe(catalog.length);
  expect(catalog.some(c=>c.id==='mage-rikkart-1')).toBe(true);
  // A plain room spell that resolves without prompts.
  const roomSpell=catalog.find(c=>c.target==='ROOM'&&!c.powerful&&getSpellType(c)==='COMBAT'&&getAllMoments(c).every(m=>m.effect==='DAMAGE'||m.effect==='INSTABILITY'))!;
  g=give(g,'p1',roomSpell.id,{slot:'slot3'});
  g=give(g,'p1',roomSpell.id,{slot:'slot1'});
  expect(g.players[0].prepared.slot3?.card.id.startsWith('sandbox-')).toBe(true);
  const room=roomOf(g,'p1');
  for(const slot of ['slot3','slot1'] as const) {
   g=act(g,{type:'CAST_SPELL',playerId:'p1',slot,roomId:room.id});
   expect(g.players[0].prepared[slot]?.used).toBe(true);
  }
  expect(g.players[0].discard.some(c=>c.id.startsWith('sandbox-'))).toBe(false);
  expect(g.library.some(d=>d.discard.some(c=>c.id.startsWith('sandbox-')))).toBe(false);
  const dark=catalog.find(c=>c.darkSide&&!c.lightOnly)!;
  g=give(g,'p2',dark.id,{face:'DARK',slot:'rapid'});
  expect(g.players[1].prepared.rapid?.side).toBe('DARK');
  const powerful=catalog.find(c=>c.powerful&&c.lightOnly)!;
  expect(()=>give(g,'p2',powerful.id,{face:'DARK'})).toThrow(GameRuleError);
  expect(()=>give(g,'p2','missing-card')).toThrow(GameRuleError);
 });

 it('removes active spells',()=>{
  let g=createSandboxGame();
  const spell=getSandboxSpellCatalog().find(c=>c.ongoing&&c.target==='SELF');
  const card=spell??getSandboxSpellCatalog().find(c=>c.trigger&&['TRAP','PROTECTION'].includes(c.spellType??''))!;
  g=give(g,'p1',card.id);
  g=act(g,spell?{type:'CAST_SPELL',playerId:'p1',slot:'rapid'}:{type:'ACTIVATE_SPELL',playerId:'p1',slot:'rapid'});
  const active=[...g.readiedSpells!,...g.ongoingSpells!];
  expect(active.length).toBe(1);
  g=act(g,{type:'SANDBOX_REMOVE_ACTIVE_SPELL',playerId:'p1',activeSpellId:active[0].id});
  expect(g.readiedSpells!.length+g.ongoingSpells!.length).toBe(0);
  expect(g.activeSpellOrder).toEqual([]);
  expect(()=>act(g,{type:'SANDBOX_REMOVE_ACTIVE_SPELL',playerId:'p1',activeSpellId:'nope'})).toThrow(GameRuleError);
 });

 it('adds and removes quests',()=>{
  let g=createSandboxGame();
  g=act(g,{type:'SANDBOX_ADD_QUEST',playerId:'p2',questName:g.questDeck[0].name});
  g=act(g,{type:'SANDBOX_ADD_QUEST',playerId:'p2',questName:g.questDeck[1].name});
  expect(g.players[1].quest).toBeTruthy();expect(g.players[1].additionalQuests.length).toBe(1);
  expect(g.questDeck.length).toBeGreaterThan(0);
  g=act(g,{type:'SANDBOX_REMOVE_QUEST',playerId:'p2',questId:g.players[1].quest!.id});
  expect(g.players[1].quest?.id).toBeTruthy();expect(g.players[1].additionalQuests.length).toBe(0);
  expect(()=>act(g,{type:'SANDBOX_ADD_QUEST',playerId:'p1',questName:'No such quest'})).toThrow(GameRuleError);
 });

 it('adds and removes board events',()=>{
  let g=createSandboxGame();
  const ongoing=g.eventDeck.find(e=>e.kind==='ONGOING')!;
  g=act(g,{type:'SANDBOX_ADD_EVENT',playerId:'p1',eventId:ongoing.id});
  const slot=g.eventBoard!.findIndex(e=>e?.id===ongoing.id);
  expect(slot).toBeGreaterThanOrEqual(0);
  expect(()=>act(g,{type:'SANDBOX_ADD_EVENT',playerId:'p1',eventId:ongoing.id})).toThrow(GameRuleError);
  g=act(g,{type:'SANDBOX_REMOVE_EVENT',playerId:'p1',slot});
  expect(g.eventBoard![slot]).toBeNull();
 });

 it('builds, unbuilds and reactivates rooms',()=>{
  let g=createSandboxGame();
  const room=g.board.rooms.find(r=>!r.startingFor&&r.id!==roomOf(g,'p1').id&&r.color)!;
  g=act(g,{type:'SANDBOX_SET_ROOM_BUILT',playerId:'p1',roomId:room.id,built:true});
  let built=g.board.rooms.find(r=>r.id===room.id)!;
  expect(built.reconstructed).toBe(true);expect(built.scored).toBe(true);
  built.specialUsed=true;
  g=act(g,{type:'SANDBOX_REACTIVATE_ROOM',playerId:'p1',roomId:room.id});
  expect(g.board.rooms.find(r=>r.id===room.id)!.specialUsed).toBe(false);
  g=act(g,{type:'SANDBOX_SET_ROOM_BUILT',playerId:'p1',roomId:room.id,built:false});
  built=g.board.rooms.find(r=>r.id===room.id)!;
  expect(built.reconstructed).toBe(false);expect(built.scored).toBe(false);expect(built.instability).toBe(0);
  const start=g.board.rooms.find(r=>r.startingFor)!;
  expect(()=>act(g,{type:'SANDBOX_SET_ROOM_BUILT',playerId:'p1',roomId:start.id,built:true})).toThrow(GameRuleError);
 });

 it('returns instability cubes to their owners when a room is built or unbuilt',()=>{
  let g=createSandboxGame();
  const room=g.board.rooms.find(r=>!r.startingFor&&r.color&&r.id!==roomOf(g,'p1').id)!;
  const live=g.board.rooms.find(r=>r.id===room.id)!;
  live.cubesByPlayer={p1:2};live.instability=2;g.players[0].cubes.available=23;g.players[0].cubes.onBoard=2;
  g=act(g,{type:'SANDBOX_SET_ROOM_BUILT',playerId:'p1',roomId:room.id,built:false});
  expect(g.players[0].cubes.available).toBeGreaterThanOrEqual(25);expect(g.players[0].cubes.onBoard).toBe(0);
 });

 it('rejects sandbox actions in a normal game',()=>{
  const g=createGame(2);
  expect(()=>act(g,{type:'SANDBOX_SWITCH_MAGE',playerId:'p1'})).toThrow(GameRuleError);
 });
});
