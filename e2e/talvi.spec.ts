import { expect, test } from '@playwright/test';
import { raceRunning, soloUrl, watchErrors } from './apu';

/**
 * Talvi ja pilkki (#140): kausi valitaan yksinpelin asetuksista, ja muu
 * vaihtuu sen mukana. Iso nappi kairaa avannon, laskee pilkin siihen ja
 * avannon näyttö kertoo pilkin syvyyden.
 */
test('talvi: avanto kairataan ja pilkki lasketaan siihen', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await page.goto(soloUrl());
  await page.getByRole('button', { name: 'Pelaa' }).click();
  await page.getByRole('button', { name: 'Yksinpeli' }).click();
  // Tyyni sää: tuulivaroitus ei peitä avannon ilmoitusta.
  await page.getByRole('button', { name: 'Aina tyyni' }).click();
  await page
    .locator('.choice', { has: page.locator('.choice-label', { hasText: 'Vuodenaika' }) })
    .getByRole('button', { name: 'Talvi' })
    .click();
  // Jäällä ei valita kulkupeliä: kaikilla on potkukelkka.
  await expect(page.locator('.choice-label', { hasText: 'Kulkupeli' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Aloita kisa' }).click();
  await raceRunning(page);

  const situation = page.locator('.hud-situation');
  await expect(situation).toContainText('kairaa avanto');
  await page.keyboard.down('Space');
  await expect(situation).toContainText('Kairataan avantoa');
  await expect(page.locator('.hud-message')).toHaveText(/Avanto valmis/, { timeout: 30_000 });
  await page.keyboard.up('Space');

  // Valmiin avannon ääressä sama nappi laskee pilkin.
  await expect(situation).toContainText('laske pilkki');
  await page.keyboard.press('Space');
  await expect(page.locator('.hud-lure-sonar .hud-sonar-label')).toHaveText(/Pilkki/);
  errors.check();
});
