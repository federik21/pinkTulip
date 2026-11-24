import { expect, test } from '@playwright/test';
import { createGame, type Card, type GameState } from '../packages/game-engine/src';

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

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`library cards use scans while excluded cards keep text fallback at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());

    const game = createGame(2);
    game.gameId = `card-image-fallback-${viewport.width}`;
    game.phase = 'STUDY'; game.currentPlayerId = null; game.activation = null;
    game.players.forEach(player => { player.connected = true; });
    const player = game.players[0];
    const libraryCards = takeDistinctCards(game, 6);
    const forbidden = game.powerfulDeck.pop()!;
    player.hand = [...libraryCards, forbidden];
    player.studyDrawn = true;
    player.studyCardIds = libraryCards.slice(2).map(card => card.id);

    await page.routeWebSocket('**', route => {
      route.onMessage(data => {
        if (JSON.parse(String(data)).type === 'CREATE_ROOM') {
          route.send(JSON.stringify({ type: 'WELCOME', playerId: player.id, roomId: game.gameId }));
          route.send(JSON.stringify({ type: 'STATE', state: game }));
        }
      });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Online play', exact: true }).click();
    await page.getByRole('button', { name: 'Create room', exact: true }).click();
    const overlay = page.locator('.phase-overlay');
    if (await overlay.isVisible()) await overlay.click();
    await expect(overlay).toBeHidden();

    const cards = page.locator('.phase-panel .spell');
    await expect(cards).toHaveCount(7);
    for (const [index, card] of libraryCards.entries()) {
      const image = cards.nth(index).locator('.card-image img');
      await expect(image).toHaveAttribute('alt', card.name);
      await expect(image).toHaveAttribute('src', /\/assets\//);
      await expect(cards.nth(index).locator('.spell-title, .spell-rune, .spell-type')).toHaveCount(0);
      await expect(cards.nth(index).locator('.spell-image-select')).toHaveCount(1);
    }

    const excluded = cards.nth(6);
    await expect(excluded.locator('.card-image')).toHaveCount(0);
    await expect(excluded.locator('.spell-title')).toContainText(forbidden.name);
    await expect(excluded.locator('.spell-image-select')).toHaveCount(0);
    await expect(excluded).toHaveClass(/\bis-disabled\b/);
    expect(await excluded.locator('.spell-face-select').count()).toBeGreaterThan(0);
    await expect(excluded.locator('.spell-face-select').first()).toBeDisabled();
    await expect(excluded.locator('.spell-rotate')).toHaveCount(0);
    await expect(cards.nth(0).locator('.spell-rotate')).toBeDisabled();
    await expect(cards.nth(2).locator('.spell-rotate')).toBeEnabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
