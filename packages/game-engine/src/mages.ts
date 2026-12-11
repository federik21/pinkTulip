import { mainEffects, unstableEffects } from './cards';
import type { Card, MageDraftId } from './types';

export const MAGE_SPELL_COPIES = 3;

// A draftable mage: printed stats (strength = attack, move = movement, hand size = card limit) and its signature spell.
export type MageDefinition = {
 id: MageDraftId; name: string;
 health: number; handSize: number; attack: number; movement: number; questLimit: number;
 spell: Omit<Card, 'id' | 'kind' | 'schoolId'>;
};

export const MAGE_DRAFT_POOL: readonly MageDefinition[] = [
 {
  id: 'arianna', name: 'Arianna', health: 10, handSize: 8, attack: 2, movement: 2, questLimit: 2,
  spell: {
   name: 'Assembly Line', element: 'evil', spellType: 'CONTINGENCY', range: 0, target: 'ROOM',
   effects: unstableEffects([
    { effect: 'SUMMON', kind: 'CADAVER', position: 'TARGET' },
    { effect: 'ASSIGN_UPGRADE', upgrade: 'CHOICE', to: 'SUMMONED' },
    { effect: 'ACTIVATE_EVOCATION', kind: 'CADAVER' },
   ]),
   rulesText: 'Summon a Cadaver in your room and assign an upgrade of your choice to it. It activates.',
   darkSide: {
    element: 'evil', spellType: 'CONTINGENCY', range: Number.POSITIVE_INFINITY, target: 'EVOCATION',
    targetFilter: { own: true, archetype: 'UNDEAD', upgraded: true },
    moments: [
     { effect: 'REMOVE_EVOCATION', chosen: true },
     { effect: 'SUMMON', kind: 'COLOSSUS', position: 'CHOICE', when: 'EVOCATION_REMOVED' },
     { effect: 'ASSIGN_UPGRADE', upgrade: 'CHOICE', to: 'SUMMONED', when: 'EVOCATION_REMOVED' },
    ],
    rulesText: 'Remove one of your Undead with an assigned upgrade. If you do, summon a Colossus in a room of your choice and assign an upgrade of your choice to it.',
   },
  },
 },
 {
  id: 'baron-doria', name: 'Baron Doria', health: 10, handSize: 8, attack: 2, movement: 2, questLimit: 2,
  spell: {
   name: 'Wanderer\u2019s Dream', element: 'evil', spellType: 'CONTINGENCY', range: Number.POSITIVE_INFINITY, target: 'MAGE',
   effects: mainEffects([
    { effect: 'ASSIGN_NIGHTMARE', count: 1, when: 'TARGET_HAS_NO_NIGHTMARES' },
    { effect: 'ACTIVATE_NIGHTMARES', of: 'TARGET', attackBonus: 2, single: true },
   ]),
   rulesText: 'If the target has no assigned Nightmares, assign an Umbra to it. A Nightmare assigned to the target activates under your control with +2 attack.',
   darkSide: {
    element: 'evil', spellType: 'CONTINGENCY', range: 0, target: 'SELF',
    moments: [
     { effect: 'REMOVE_NIGHTMARES', max: 2 },
     { effect: 'ASSIGN_NIGHTMARE_PER_REMOVED' },
     { effect: 'ACTIVATE_NIGHTMARES', of: 'ASSIGNED' },
    ],
    rulesText: 'Remove up to 2 Nightmares from the lodge. For each removed Nightmare, assign an Umbra to any mage. Those Nightmares activate under your control.',
   },
  },
 },
 {
  id: 'rikkart', name: 'Rikkart', health: 11, handSize: 7, attack: 2, movement: 2, questLimit: 2,
  spell: {
   name: 'Cube of Lamentations', element: 'evil', spellType: 'COMBAT', range: 2, target: 'ROOM',
   effects: mainEffects([
    { effect: 'DAMAGE', amount: 2 },
    { effect: 'SUMMON', kind: 'SUCCUBUS', position: 'TARGET' },
    { effect: 'PAIN', amount: 2 },
    { effect: 'ACTIVATE_EVOCATION', kind: 'SUCCUBUS', attackBonus: 2, when: 'CASTER_DEFEATED_BY_BR' },
   ]),
   rulesText: 'Inflict 2 damage. Summon a Succubus in the target room. Pain 2. If you are defeated by BR, the Succubus activates with +2 attack.',
   darkSide: {
    element: 'evil', spellType: 'COMBAT', range: 2, target: 'ROOM',
    moments: [
     { effect: 'PAIN', amount: 2 },
     { effect: 'GAIN_VP', amount: 2, when: 'CASTER_DEFEATED_BY_BR' },
     { effect: 'DAMAGE', amount: 3, when: 'CASTER_NOT_DEFEATED_BY_BR' },
    ],
    rulesText: 'Pain 2. If you are defeated by BR, gain 2 VP; otherwise inflict 3 damage.',
   },
  },
 },
 {
  id: 'gramigna', name: 'Gramigna', health: 11, handSize: 7, attack: 2, movement: 2, questLimit: 2,
  spell: {
   name: 'Evil Eye', element: 'wild', spellType: 'CONTINGENCY', range: 2, target: 'MAGE',
   effects: mainEffects([
    { effect: 'GAIN_VP', amount: 1 },
    { effect: 'MOVE_TARGET', distance: 1, scope: 'CASTER' },
    { effect: 'ASSIGN_JINX', jinx: 'CHOICE' },
   ]),
   rulesText: 'Gain 1 VP. Move yourself up to 1. Assign a jinx of your choice to the target.',
   darkSide: {
    element: 'wild', spellType: 'CONTINGENCY', range: 1, target: 'ROOM',
    moments: [
     { effect: 'DISCARD_QUEST_OR_JINX' },
     { effect: 'GAIN_VP', amount: 1, when: 'QUEST_OR_JINX_DISCARDED' },
     { effect: 'DRAW_QUEST', when: 'QUEST_OR_JINX_DISCARDED' },
    ],
    rulesText: 'Discard 1 active quest or jinx assigned to you. If you do, gain 1 VP and draw 1 quest.',
   },
  },
 },
];

export const getMageDefinition = (id: MageDraftId | null | undefined): MageDefinition | undefined =>
 MAGE_DRAFT_POOL.find(mage => mage.id === id);

/** The mage's signature spell copies (ids `mage-<id>-1..3`); an unknown (legacy) mage has none. */
export function mageSpellCopies(mageId: MageDraftId): Card[] {
 const mage = getMageDefinition(mageId);
 if (!mage) return [];
 return Array.from({ length: MAGE_SPELL_COPIES }, (_, index) => ({
  ...structuredClone(mage.spell), id: `mage-${mageId}-${index + 1}`, schoolId: `mage-${mageId}`, kind: 'SPELL' as const,
 }));
}

/** One copy of the mage's signature spell, for previews. */
export const getMageSignatureSpell = (mageId: MageDraftId): Card | undefined => mageSpellCopies(mageId)[0];
