import { describe, expect, it } from 'vitest';
import { applyAction, BLACK_ROSE_ID, createGame, getSpellForSide, mageSpellCopies, spellFilterAllows, summonEvocation } from '../src';
import type { Card, GameState, MageDraftId, SpellSide } from '../src';

function fixture(): GameState {
 const s = createGame(3); s.round = 1; s.phase = 'ACTION'; s.currentPlayerId = 'p1'; s.firstPlayerId = 'p1';
 s.activation = { playerId: 'p1', actionsUsed: 0, exploring: 0, spellsCast: 0, sequencedSpellUsed: false, discardedExit: false, roomEffectUsed: false };
 for (const p of s.players) { p.connected = true; p.wizard.position = { q: 0, r: 0 }; p.wizard.health = 30; }
 return s;
}
const signature = (mageId: MageDraftId): Card => mageSpellCopies(mageId)[0];
const centerRoom = (s: GameState) => s.board.rooms.find(r => r.tiles.some(h => h.q === 0 && h.r === 0))!.id;
type Target = { targetPlayerId?: string; targetEvocationId?: string; roomId?: string };
function cast(s: GameState, mageId: MageDraftId, side: SpellSide, target: Target = {}) {
 s.players[0].prepared.rapid = { used: false, card: signature(mageId), side };
 return applyAction(s, { type: 'CAST_SPELL', playerId: 'p1', slot: 'rapid', ...target });
}
const answer = (s: GameState, choiceId?: string) => {
 const d = s.pendingDecision;
 if (d?.kind !== 'CHOICE') throw new Error(`Expected a choice, got ${d?.kind}`);
 return applyAction(s, { type: 'RESPOND_CHOICE', playerId: d.playerId, key: d.key, ...(choiceId ? { choiceId } : {}) });
};
const firstOption = (s: GameState) => (s.pendingDecision as { options: { id: string }[] }).options[0].id;
function umbra(s: GameState, mageId: string, slot: number) {
 const mage = s.players.find(p => p.id === mageId)!;
 s.evocations.push({ id: `umbra-${mageId}-${slot}`, playerId: BLACK_ROSE_ID, assignedTo: mageId, slot, number: slot, kind: 'UMBRA', name: 'Umbra', archetype: 'NIGHTMARE', movement: 0, attack: 1, health: 2, position: { ...mage.wizard.position }, damageCubes: 0, damageByPlayer: {}, activated: true });
}
// Pain 2 defeats the caster.
function nearlyDefeated(s: GameState) {
 const w = s.players[0].wizard; w.health = 10; w.damageCubes = 8; w.blackDamage = 8;
}

describe('Rikkart · Cube of Lamentations', () => {
 it('dark: gains 2 VP when its Pain defeats the caster, otherwise inflicts 3', () => {
  let s = fixture(); nearlyDefeated(s);
  s = cast(s, 'rikkart', 'DARK', { roomId: centerRoom(s) });
  expect(s.players[0].victoryPoints).toBe(2);
  expect(s.players[1].wizard.damageCubes).toBe(0);

  s = fixture();
  s = cast(s, 'rikkart', 'DARK', { roomId: centerRoom(s) });
  expect(s.players[0].victoryPoints).toBe(0);
  expect(s.players[0].wizard.damageCubes).toBe(2);
  expect(s.players[1].wizard.damageCubes).toBe(3);
 });

 it('light: the Succubus activates with +2 attack only if the caster is defeated by BR', () => {
  let s = fixture(); nearlyDefeated(s);
  s = cast(s, 'rikkart', 'LIGHT', { roomId: centerRoom(s) });
  // The freshly summoned Succubus offers to take the Pain (Soul Tithe); decline it so the Pain defeats the caster.
  expect(s.pendingDecision?.kind).toBe('SOUL_TITHE');
  s = applyAction(s, { type: 'RESPOND_SOUL_TITHE', playerId: 'p1', accept: false });
  const succubus = s.evocations.find(e => e.playerId === 'p1' && e.kind === 'SUCCUBUS')!;
  expect(succubus).toBeDefined();
  expect(s.evocationActivation?.evocationId).toBe(succubus.id);
  expect(succubus.bonusAttack).toBe(2);

  s = fixture();
  s = cast(s, 'rikkart', 'LIGHT', { roomId: centerRoom(s) });
  s = applyAction(s, { type: 'RESPOND_SOUL_TITHE', playerId: 'p1', accept: false });
  expect(s.evocations.some(e => e.playerId === 'p1' && e.kind === 'SUCCUBUS')).toBe(true);
  expect(s.evocationActivation).toBeFalsy();
  expect(s.players[1].wizard.damageCubes).toBe(2);
 });
});

describe('Baron Doria · Wanderer’s Dream', () => {
 it('light: assigns an Umbra only to a target without Nightmares, then activates one with +2 attack', () => {
  let s = fixture();
  s = cast(s, 'baron-doria', 'LIGHT', { targetPlayerId: 'p2' });
  s = answer(s, firstOption(s));
  expect(s.evocations.filter(e => e.assignedTo === 'p2')).toHaveLength(1);
  expect(s.players[1].wizard.damageCubes).toBe(3);

  s = fixture(); umbra(s, 'p2', 1); umbra(s, 'p2', 2);
  s = cast(s, 'baron-doria', 'LIGHT', { targetPlayerId: 'p2' });
  s = answer(s, 'umbra-p2-2');
  expect(s.evocations.filter(e => e.assignedTo === 'p2')).toHaveLength(2);
  expect(s.players[1].wizard.damageCubes).toBe(3);
 });

 it('dark: removes up to 2 Nightmares, reassigns one Umbra per removal and activates them', () => {
  let s = fixture(); umbra(s, 'p2', 1); umbra(s, 'p2', 2);
  s = cast(s, 'baron-doria', 'DARK');
  s = answer(s, 'umbra-p2-1');
  s = answer(s, 'umbra-p2-2');
  for (let i = 0; i < 2; i++) { s = answer(s, 'p3'); s = answer(s, firstOption(s)); }
  expect(s.evocations.filter(e => e.assignedTo === 'p2')).toHaveLength(0);
  expect(s.evocations.filter(e => e.assignedTo === 'p3')).toHaveLength(2);
  expect(s.players[2].wizard.damageCubes).toBe(2);
 });
});

describe('Arianna · Assembly Line', () => {
 it('dark: only targets your own upgraded Undead, and replaces it with an upgraded Colossus', () => {
  let s = fixture();
  const cadaver = summonEvocation(s, s.players[0], 'CADAVER', { q: 0, r: 0 })!;
  const dark = getSpellForSide(s, s.players[0], signature('arianna'), 'DARK');
  expect(spellFilterAllows(dark, 'p1', { playerId: 'p1', evocation: cadaver })).toBe(false);
  cadaver.upgrade = 'MUSCULAR_IMPLANT';
  expect(spellFilterAllows(dark, 'p1', { playerId: 'p1', evocation: cadaver })).toBe(true);
  expect(spellFilterAllows(dark, 'p2', { playerId: 'p1', evocation: cadaver })).toBe(false);

  s = cast(s, 'arianna', 'DARK', { targetEvocationId: cadaver.id });
  s = answer(s, firstOption(s));
  s = answer(s, 'REINFORCED_DERMIS');
  expect(s.evocations.some(e => e.id === cadaver.id)).toBe(false);
  expect(s.evocations.find(e => e.playerId === 'p1' && e.kind === 'COLOSSUS')?.upgrade).toBe('REINFORCED_DERMIS');
 });
});

describe('Gramigna · Evil Eye', () => {
 it('dark: gains 1 VP and draws a quest only after discarding a quest or jinx', () => {
  let s = fixture();
  s = cast(s, 'gramigna', 'DARK', { roomId: centerRoom(s) });
  expect(s.players[0].victoryPoints).toBe(0);
  expect(s.players[0].quest).toBeNull();

  s = fixture();
  s.players[0].jinxes = [{ id: 'jinx-1', name: 'WEAKNESS', cubes: 0 }];
  s = cast(s, 'gramigna', 'DARK', { roomId: centerRoom(s) });
  expect(s.players[0].jinxes ?? []).toHaveLength(0);
  expect(s.players[0].victoryPoints).toBe(1);
  expect(s.players[0].quest).not.toBeNull();
 });
});
