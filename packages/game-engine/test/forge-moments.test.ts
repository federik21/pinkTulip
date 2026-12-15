import { mainEffects } from '../src/cards';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../src';
import type { Card, GameState, Hex } from '../src';

function fixture(): GameState {
 const s = createGame(2); s.phase = 'ACTION'; s.round = 1; s.currentPlayerId = 'p1'; s.firstPlayerId = 'p1';
 s.activation = { playerId: 'p1', actionsUsed: 0, exploring: 0, sequencedSpellUsed: false, spellsCast: 0, discardedExit: false, roomEffectUsed: false };
 for (const p of s.players) p.connected = true;
 return s;
}

const distance = (a: Hex, b: Hex) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(-a.q - a.r + b.q + b.r));
const roomOf = (g: GameState, h: Hex) => g.board.rooms.find(r => r.tiles.some(t => t.q === h.q && t.r === h.r));
// Spaces the first mage may move into: adjacent, in another room, never a starting room.
const exits = (g: GameState) => g.board.tiles.filter(t => distance(g.players[0].wizard.position, t) === 1
 && !roomOf(g, t)?.startingFor && roomOf(g, t)?.id !== roomOf(g, g.players[0].wizard.position)?.id);
const forgeOf = (s: GameState) => {
 const forge = s.board.rooms.find(r => r.color === 'crimson' && !r.startingFor)!;
 forge.reconstructed = true; forge.rebuiltEffect = 'FORGE_REBUILT';
 return forge;
};
const prick = (): Card => ({
 id: 'prick', name: 'Prick', kind: 'SPELL', effects: mainEffects([]), range: 1, target: 'MAGE',
 ongoing: { trigger: { event: 'ENTER_ROOM', relation: 'ENEMY', scope: 'ANY' }, effects: [{ effect: 'DAMAGE', amount: 1, target: 'EVENT_ACTOR' }] },
});
const spark = (): Card => ({
 id: 'spark', name: 'Spark', kind: 'SPELL', effects: mainEffects([{ effect: 'ACTIVATE_ROOM' }]), range: 0, target: 'SELF',
});
const activate = (s: GameState) => applyAction(applyAction(s, { type: 'BEGIN_PHYSICAL_ACTION', playerId: 'p1', kind: 'ATTACK' }), { type: 'ACTIVATE_ROOM', playerId: 'p1' });

describe('rebuilt Forge: move, move, optional attack, move, move, optional attack, one visible step at a time', () => {
 it('activating the room moves nothing; each move commits and shows the new room', () => {
  const s = fixture(), forge = forgeOf(s);
  s.players[0].wizard.position = { ...forge.tiles[0] };
  let g = activate(s);
  expect(g.pendingDecision).toBeUndefined();
  expect(g.activation?.forge).toMatchObject({ index: 0, steps: ['move', 'move', 'attack', 'move', 'move', 'attack'] });
  expect(g.players[0].wizard.position).toEqual(forge.tiles[0]);
  expect(() => applyAction(g, { type: 'END_ACTIVATION', playerId: 'p1' })).toThrow(/Forge/);
  expect(() => applyAction(g, { type: 'FORGE_SKIP', playerId: 'p1' })).toThrow(/attack/);

  let destination = exits(g)[0];
  g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination });
  expect(g.players[0].wizard.position).toEqual(destination);
  expect(g.activation?.forge?.index).toBe(1);
  destination = exits(g)[0];
  g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination });
  expect(g.players[0].wizard.position).toEqual(destination);
  // No one to attack: the attack step is skipped and two more moves remain.
  expect(g.activation?.forge?.index).toBe(3);
  for (let i = 0; i < 2; i++) g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] });
  expect(g.activation?.forge).toBeUndefined();
  expect(() => applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] })).toThrow(/No Forge/);
 });

 it('offers an optional attack after the second move and another after the final two moves', () => {
  for (const decline of [false, true]) {
   const s = fixture(), forge = forgeOf(s);
   s.players[0].wizard.position = { ...forge.tiles[0] };
   let g = activate(s);
   g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] });
   const target = exits(g)[0];
   g.players[1].wizard.position = { ...target };
   g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: target });
   expect(g.activation?.forge?.index).toBe(2);
   expect(() => applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] })).toThrow(/attack/);
   expect(() => applyAction(g, { type: 'FORGE_ATTACK', playerId: 'p1', targetId: 'p1' })).toThrow(/own space/);
   const damage = g.players[1].wizard.damageCubes;
   g = applyAction(g, decline ? { type: 'FORGE_SKIP', playerId: 'p1' } : { type: 'FORGE_ATTACK', playerId: 'p1', targetId: 'p2' });
   expect(g.players[1].wizard.damageCubes).toBe(decline ? damage : damage + g.players[0].wizard.attack);
   expect(g.activation?.forge?.index).toBe(3);
   g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] });
   const finalDestination = exits(g)[0];
   g.players[1].wizard.position = { ...finalDestination };
   g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: finalDestination });
   expect(g.activation?.forge?.index).toBe(5);
   const finalDamage = g.players[1].wizard.damageCubes;
   g = applyAction(g, { type: 'FORGE_ATTACK', playerId: 'p1', targetId: 'p2' });
   expect(g.players[1].wizard.damageCubes).toBe(finalDamage + g.players[0].wizard.attack);
   expect(g.activation?.forge).toBeUndefined();
  }
 });

 it('a defeat on entering a room returns the mage to its cell, and the Forge continues from there', () => {
  const s = fixture(), forge = forgeOf(s);
  const [p1, p2] = s.players;
  p1.wizard.position = { ...forge.tiles[0] };
  // One more entry-triggered hit is lethal for p1.
  p1.wizard.damageCubes = 9; p1.wizard.damageByPlayer = { p2: 9 };
  p2.cubes.available -= 9; p2.cubes.onWizard = 9;
  s.ongoingSpells = [{ id: 'prick-active', playerId: 'p2', targetPlayerId: 'p2', card: prick() }];
  s.activeSpellOrder = ['prick-active'];

  let g = activate(s);
  g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination: exits(g)[0] });
  expect((g.feedbackEvents ?? []).filter(e => e.kind === 'MAGE_DEFEATED')).toHaveLength(1);
  expect(g.players[0].wizard.alive).toBe(true);
  expect(roomOf(g, g.players[0].wizard.position)?.startingFor).toBe('p1');
  expect(g.activation?.forge?.index).toBe(1);

  // Move 2 starts from the cell, not from the room the mage was defeated in.
  const destination = exits(g)[0];
  expect(destination).toBeDefined();
  g = applyAction(g, { type: 'FORGE_MOVE', playerId: 'p1', destination });
  expect(g.players[0].wizard.position).toEqual(destination);
  expect(g.activation?.forge?.index).toBe(3);
 });

 it('a defeat during a spell-activated Forge returns the mage to its cell before the next move', () => {
  const s = fixture(), forge = forgeOf(s);
  const [p1, p2] = s.players;
  p1.wizard.position = { ...forge.tiles[0] };
  p1.wizard.damageCubes = 9; p1.wizard.damageByPlayer = { p2: 9 };
  p2.cubes.available -= 9; p2.cubes.onWizard = 9;
  s.ongoingSpells = [{ id: 'prick-active', playerId: 'p2', targetPlayerId: 'p2', card: prick() }];
  s.activeSpellOrder = ['prick-active'];
  // The Forge runs inside the spell's own Moment, so its reactions used to wait for the whole spell to end.
  p1.prepared.rapid = { card: spark(), used: false };
  const cellRoom = s.board.rooms.find(r => r.id === p1.wizard.startingRoomId)!;
  const fromCell = new Set(s.board.tiles
   .filter(t => cellRoom.tiles.some(c => distance(c, t) === 1))
   .map(t => roomOf(s, t)?.id)
   .filter(id => id && !s.board.rooms.find(r => r.id === id)!.startingFor));

  let after = applyAction(s, { type: 'CAST_SPELL', playerId: 'p1', slot: 'rapid' });
  const prompts: Record<string, string[]> = {};
  while (after.pendingDecision?.kind === 'CHOICE') {
   const decision = after.pendingDecision;
   prompts[decision.prompt] = decision.options.map(o => o.roomId!);
   after = applyAction(after, { type: 'RESPOND_CHOICE', playerId: decision.playerId, key: decision.key, choiceId: decision.options[0].id });
  }
  expect((after.feedbackEvents ?? []).filter(e => e.kind === 'MAGE_DEFEATED')).toHaveLength(1);
  const secondMove = Object.entries(prompts).find(([prompt]) => prompt.startsWith('Forge move 2'))![1];
  expect(secondMove.sort()).toEqual([...fromCell].sort());
 });

 it('reports the state at the end of every moment, only for completed actions', () => {
  const s = fixture(), forge = forgeOf(s);
  s.players[0].wizard.position = { ...forge.tiles[0] };
  s.players[0].prepared.rapid = { card: spark(), used: false };

  // Without an observer nothing is collected; with one, each moment is a distinct, growing snapshot.
  const frames: GameState[] = [];
  let after = applyAction(s, { type: 'CAST_SPELL', playerId: 'p1', slot: 'rapid' }, frames);
  while (after.pendingDecision?.kind === 'CHOICE') {
   // A paused decision reverts to the pre-action state and reports no frames yet.
   expect(frames).toHaveLength(0);
   const decision = after.pendingDecision;
   after = applyAction(after, { type: 'RESPOND_CHOICE', playerId: decision.playerId, key: decision.key, choiceId: decision.options[0].id }, frames);
  }
  expect(frames.length).toBeGreaterThan(0);
  const lengths = frames.map(f => f.log.length);
  expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  expect(frames.every((f, i) => i === 0 || JSON.stringify(f) !== JSON.stringify(frames[i - 1]))).toBe(true);
  expect(frames.every(f => !f.pendingDecision)).toBe(true);
  expect(after.log.length).toBeGreaterThanOrEqual(lengths[lengths.length - 1]);
 });
});
