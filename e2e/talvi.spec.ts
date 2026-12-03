import { expect, test } from '@playwright/test';
import { raceRunning, soloUrl, timer, watchErrors } from './apu';

/**
 * Talvi ja pilkki (#140): kausi valitaan yksinpelin asetuksista, ja muu
 * vaihtuu sen mukana. Iso nappi kairaa avannon, laskee pilkin siihen ja
 * avannon näyttö kertoo pilkin syvyyden.
 */
test('talvi: avanto kairataan ja pilkki lasketaan siihen', async ({ page, isMobile }) => {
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
  // Botit tulevat jäälle samoilla säännöillä: ne kairaavat ja pilkkivät itse.
  await page
    .locator('.choice', { has: page.locator('.choice-label', { hasText: 'Botit' }) })
    .getByRole('button', { name: '3', exact: true })
    .click();
  await page.getByRole('button', { name: 'Aloita kisa' }).click();
  await raceRunning(page);
  // Puhelimella tulostaulu on taukovalikossa.
  if (!isMobile) await expect(page.locator('.hud-catches')).toContainText('Tulostaulu');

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
  // Botit ovat jäällä muiden kalastajien tavoin, kylttiä myöten.
  await expect(page.locator('.name-tag')).not.toHaveCount(0);
  errors.check();
});

/**
 * Talven yhteislähtö (#140): kelkat ovat rivissä rannan edessä, botit vieressä,
 * ja pilkkiopastus neuvoo ensimmäiseksi kairaamaan avannon.
 */
test('talvi: yhteislähtö rannasta bottien kanssa', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(soloUrl());
  await page.getByRole('button', { name: 'Pelaa' }).click();
  await page.getByRole('button', { name: 'Yksinpeli' }).click();
  await page
    .locator('.choice', { has: page.locator('.choice-label', { hasText: 'Vuodenaika' }) })
    .getByRole('button', { name: 'Talvi' })
    .click();
  await page.getByRole('button', { name: 'Yhteislähtö rannasta' }).click();
  await page
    .locator('.choice', { has: page.locator('.choice-label', { hasText: 'Botit' }) })
    .getByRole('button', { name: '3', exact: true })
    .click();
  await page.getByRole('button', { name: 'Aloita kisa' }).click();
  await raceRunning(page);
  await expect(page.locator('.hud-situation')).toContainText('Pilkkiopastus 1/4');
  // Botit ovat rivissä vieressä, joten kyltit näkyvät heti.
  await expect(page.locator('.name-tag')).not.toHaveCount(0);
  errors.check();
});

/**
 * Moninpelissä (#140) talvi on huoneen asetus: palvelin ajaa kelkkaa ja
 * kairausta samalla koodilla, ja avanto on huoneen yhteinen.
 */
test('talvi moninpelissä: huoneen avanto kairataan palvelimen kautta', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.goto('/?view=top');
  await page.getByRole('button', { name: 'Pelaa' }).click();
  await page.getByRole('button', { name: 'Moninpeli' }).click();
  await expect(page.getByText('Palvelin päällä')).toBeVisible();
  await page.getByLabel('Nimimerkki').fill('Pilkkijä');
  await page.getByRole('button', { name: 'Luo uusi huone' }).click();
  await expect(page.locator('.room-code')).toBeVisible();
  // Tyyni sää: tuulivaroitus ei peitä avannon ilmoitusta, eikä jäässä ole heikkoja kohtia.
  await page.getByRole('button', { name: 'Aina tyyni' }).click();
  await page
    .locator('.choice', { has: page.locator('.choice-label', { hasText: 'Vuodenaika' }) })
    .getByRole('button', { name: 'Talvi' })
    .click();
  // Talven säännöt aulassa: yhteiset avannot, jäihin putoaminen kaatumisen tilalla.
  await expect(page.locator('.hint', { hasText: 'Avannot ovat yhteisiä' })).toBeVisible();
  await expect(page.locator('.choice-label', { hasText: 'Jäihin putoaminen' })).toBeVisible();
  // Täyttökisan tilalla on talvella yhteislähtö rannasta.
  const launch = page.locator('.choice', {
    has: page.locator('.choice-label', { hasText: 'Kisan alku' }),
  });
  await expect(launch.getByRole('button', { name: 'Yhteislähtö rannasta' })).toBeVisible();
  await expect(launch.getByRole('button', { name: 'Täyttökisa rannalta' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Aloita kisa' }).click();
  await raceRunning(page);

  const situation = page.locator('.hud-situation');
  await expect(situation).toContainText('kairaa avanto');
  await page.keyboard.down('Space');
  await expect(situation).toContainText('Kairataan avantoa');
  await expect(page.locator('.hud-message')).toHaveText(/Avanto valmis/, { timeout: 30_000 });
  await page.keyboard.up('Space');
  await expect(situation).toContainText('laske pilkki');
  await page.keyboard.press('Space');
  const jig = page.locator('.hud-lure-sonar .hud-sonar-label');
  await expect(jig).toHaveText(/Pilkki/);
  // Avanto on palvelimen: kuittaamaton oma avanto katoaisi muutamassa
  // sekunnissa, ja pilkki nousisi sen mukana.
  const [min, sec] = (await timer(page)).split(':').map(Number);
  const left = min! * 60 + sec!;
  await expect
    .poll(
      async () => {
        const [m, s] = (await timer(page)).split(':').map(Number);
        return m! * 60 + s!;
      },
      { timeout: 40_000 },
    )
    .toBeLessThanOrEqual(left - 6);
  await expect(page.locator('.hud-lure-sonar')).toBeVisible();
  await expect(jig).toHaveText(/Pilkki/);
  errors.check();
});
