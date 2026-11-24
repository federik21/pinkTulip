import { expect, test } from '@playwright/test';
import { applyAction, createGame, type Card, type GameAction, type GameState } from '../packages/game-engine/src';
import { assignPreparationCard, selectSpells } from './layout-ui';

function takeDistinctCards(game: GameState, count: number): Card[] {
  const taken: Card[] = [];
  const names = new Set<string>();
  for (const deck of game.library) {
    for (let index = 0; index < deck.cards.length && taken.length < count;) {
      const card = deck.cards[index];
      if (card.lightOnly || names.has(card.name)) { index++; continue; }
      names.add(card.name);
      taken.push(deck.cards.splice(index, 1)[0]);
    }
    if (taken.length === count) break;
  }
  expect(taken).toHaveLength(count);
  return taken;
}

async function mount(page: import('@playwright/test').Page, initial: GameState) {
  let game = structuredClone(initial);
  let socket: import('@playwright/test').WebSocketRoute | undefined;
  const actions: GameAction[] = [];
  await page.routeWebSocket('**', route => {
    socket = route;
    route.onMessage(data => {
      const message = JSON.parse(String(data));
      if (message.type === 'CREATE_ROOM') {
        route.send(JSON.stringify({ type: 'WELCOME', playerId: game.players[0].id, roomId: game.gameId }));
        route.send(JSON.stringify({ type: 'STATE', state: game }));
      } else if (message.action) {
        actions.push(message.action);
        game = applyAction(game, message.action);
        route.send(JSON.stringify({ type: 'STATE', state: game }));
        route.send(JSON.stringify({ type: 'ACTION_APPLIED', requestId: message.requestId }));
      }
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Online play', exact: true }).click();
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  const overlay = page.locator('.phase-overlay');
  if (await overlay.isVisible()) await overlay.click();
  await expect(overlay).toBeHidden();
  return {
    actions,
    update(state: GameState) {
      game = structuredClone(state);
      expect(socket).toBeDefined();
      socket!.send(JSON.stringify({ type: 'STATE', state: game }));
    },
  };
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`study card scans rotate without changing the two-new discard selection at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const game = createGame(2);
    game.gameId = `study-card-rotation-${viewport.width}`;
    game.phase = 'STUDY'; game.currentPlayerId = null; game.activation = null;
    game.players.forEach(player => { player.connected = true; });
    const me = game.players[0];
    const hand = takeDistinctCards(game, 6);
    me.hand = hand; me.studyDrawn = true; me.studyCardIds = hand.slice(2).map(card => card.id);

    const wire = await mount(page, game);
    const choices = page.locator('.phase-panel .spell');
    await expect(choices).toHaveCount(hand.length);
    for (const [index, card] of hand.entries()) {
      await expect(choices.nth(index).locator('.card-image img')).toHaveAttribute('alt', card.name);
      await expect(choices.nth(index).locator('.card-image')).toBeVisible();
    }

    const eligible = hand.slice(2);
    const rotatableIndex = hand.findIndex(card => card.id === eligible.find(candidate => !candidate.lightOnly)?.id);
    expect(rotatableIndex).toBeGreaterThanOrEqual(2);
    const rotateChoice = choices.nth(rotatableIndex);
    const rotate = rotateChoice.locator('.spell-rotate');
    await expect(rotate).toBeEnabled();
    await expect(rotateChoice).not.toHaveClass(/\bchosen\b/);
    await rotate.click();
    await expect(rotate).toHaveAttribute('aria-pressed', 'true');
    await expect(rotateChoice.locator('.card-image')).toHaveClass(/\bis-dark\b/);
    await expect(rotateChoice.locator('.card-image img')).toHaveAttribute('alt', `${hand[rotatableIndex].name} (dark side)`);
    await expect(rotateChoice).not.toHaveClass(/\bchosen\b/);

    await rotateChoice.locator('.spell-image-select').click();
    await expect(rotateChoice).toHaveClass(/\bchosen\b/);
    const otherEligibleIndex = hand.findIndex((card, index) => index >= 2 && index !== rotatableIndex);
    await choices.nth(otherEligibleIndex).locator('.spell-image-select').click();
    await expect(choices.nth(otherEligibleIndex)).toHaveClass(/\bchosen\b/);
    await expect(page.getByRole('button', { name: 'Discard selected (2/2)', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Discard selected (2/2)', exact: true }).click();
    await expect.poll(() => wire.actions.length).toBe(1);
    expect(wire.actions[0]).toEqual({ type: 'DISCARD_STUDY', playerId: me.id, cardIds: [hand[rotatableIndex].id, hand[otherEligibleIndex].id] });
  });
}

test('prepared and played scan cards show only the selected half, oriented to the selected side', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const game = createGame(2);
  game.gameId = 'card-image-halves'; game.phase = 'PREPARATION'; game.currentPlayerId = null; game.activation = null;
  game.players.forEach(player => { player.connected = true; });
  const me = game.players[0];
  const [darkCard, lightCard] = takeDistinctCards(game, 2);
  me.hand = [darkCard, lightCard];
  const wire = await mount(page, game);
  const choices = page.locator('.preparation-panel .cards .spell');
  await expect(choices).toHaveCount(2);

  const darkChoice = choices.nth(0);
  await darkChoice.locator('.spell-rotate').click();
  await expect(darkChoice.locator('.card-image')).toHaveClass(/\bis-dark\b/);
  await assignPreparationCard(page, darkChoice, 1);
  await assignPreparationCard(page, choices.nth(1), 2);

  const slots = page.locator('.preparation-order .preparation-destination');
  const darkSlot = slots.nth(0).locator('.card-image');
  const lightSlot = slots.nth(1).locator('.card-image');
  await expect(darkSlot).toHaveClass(/\bis-half\b/);
  await expect(darkSlot).toHaveClass(/\bis-dark\b/);
  await expect(lightSlot).toHaveClass(/\bis-half\b/);
  await expect(lightSlot).not.toHaveClass(/\bis-dark\b/);
  const halfRatio = await darkSlot.evaluate(element => {
    const { width, height } = element.getBoundingClientRect();
    return height / width;
  });
  expect(halfRatio).toBeCloseTo(516 / 744, 1);

  me.hand = [];
  me.preparationDone = true;
  me.prepared.slot1 = { card: darkCard, used: false, side: 'DARK' };
  me.prepared.slot2 = { card: lightCard, used: false };
  game.phase = 'ACTION'; game.currentPlayerId = me.id;
  game.activation = { playerId: me.id, actionsUsed: 0, exploring: 0, sequencedSpellUsed: false,
    spellsCast: 0, discardedExit: false, roomEffectUsed: false, physicalAction: null };
  game.turnRecapDraft = { playerId: game.players[1].id, logStart: 0, cards: [
    { at: 1, role: 'CAST', ownerId: game.players[1].id, card: darkCard, side: 'DARK' },
  ] };
  wire.update(game);
  const overlay = page.locator('.phase-overlay');
  if (await overlay.isVisible()) await overlay.click();
  await selectSpells(page);
  const prepared = page.locator('.prepared .spell');
  await expect(prepared).toHaveCount(2);
  await expect(prepared.nth(0).locator('.card-image')).toHaveClass(/\bis-half\b/);
  await expect(prepared.nth(0).locator('.card-image')).toHaveClass(/\bis-dark\b/);
  await expect(prepared.nth(1).locator('.card-image')).toHaveClass(/\bis-half\b/);
  await expect(prepared.nth(1).locator('.card-image')).not.toHaveClass(/\bis-dark\b/);
  await expect(page.locator('.map-played-card .card-image')).toHaveClass(/\bis-half\b/);
  await expect(page.locator('.map-played-card .card-image')).toHaveClass(/\bis-dark\b/);
});
