import { describe, expect, it } from 'vitest';
import { planWeather } from '@lunki/shared';
import type * as THREE from 'three';
import { WeatherView, weatherLine, windName } from './weatherView';

describe('sään näkymä', () => {
  it('tuuli nimetään suunnasta, josta se tulee', () => {
    // Puhaltaa pohjoiseen = tulee etelästä.
    expect(windName(Math.PI / 2)).toBe('etelätuuli');
    expect(windName(0)).toBe('länsituuli');
    expect(windName(Math.PI)).toBe('itätuuli');
    expect(windName(-Math.PI / 4)).toBe('luoteistuuli');
  });

  it('tyynellä säärivi ei nimeä tuulen suuntaa (#835)', () => {
    expect(weatherLine({ sky: 'calm', windSpeed: 0, windDir: 0.6 })).toBe('Tyyni');
    expect(weatherLine({ sky: 'rain', windSpeed: 0.3, windDir: 0 })).toBe('Sade · tyyntä');
    expect(weatherLine({ sky: 'windy', windSpeed: 6.2, windDir: 0 })).toBe(
      'Tuulinen · länsituuli 6 m/s',
    );
  });

  it('varoittaa muutoksesta kerran ja kertoo muutoksen', () => {
    const plan = planWeather(3, 'chaos', 600);
    const view = new WeatherView(plan);
    const messages: string[] = [];
    let rumbles = 0;
    const events = { message: (m: string) => messages.push(m), rumble: () => rumbles++ };
    for (let t = 0; t < 600; t += 0.5)
      view.update(0.5, t, { x: 0, y: 0 }, { metersPerPixel: 1, width: 400 }, events);
    const changes = plan.segments.filter((s) => s.start > 0.5 && s.start < 600).length;
    expect(messages.filter((m) => m.startsWith('Sää muuttuu')).length).toBe(changes);
    // Ei samaa varoitusta kahdesti peräkkäin saman muutoksen aikana.
    const warnings = messages.filter((m) => !m.startsWith('Sää muuttuu'));
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.length).toBeLessThanOrEqual(changes * 3);
    expect(rumbles).toBeGreaterThan(0);
  });

  it('realistisella ei tekstivaroituksia, mutta jyrinä kuuluu (#414)', () => {
    const plan = planWeather(3, 'chaos', 600);
    const view = new WeatherView(plan, false);
    const messages: string[] = [];
    let rumbles = 0;
    const events = { message: (m: string) => messages.push(m), rumble: () => rumbles++ };
    for (let t = 0; t < 600; t += 0.5)
      view.update(0.5, t, { x: 0, y: 0 }, { metersPerPixel: 1, width: 400 }, events);
    expect(messages.every((m) => m.startsWith('Sää muuttuu'))).toBe(true);
    expect(rumbles).toBeGreaterThan(0);
  });
});

describe('lumisade (#140)', () => {
  const events = { message: () => {}, rumble: () => {} };

  it('talvella sade on lumisadetta ja myrsky lumimyrsky', () => {
    expect(weatherLine({ sky: 'rain', windSpeed: 0.3, windDir: 0 }, 'winter')).toBe(
      'Lumisade · tyyntä',
    );
    expect(weatherLine({ sky: 'storm', windSpeed: 12, windDir: 0 }, 'winter')).toBe(
      'Lumimyrsky · länsituuli 12 m/s',
    );
    expect(weatherLine({ sky: 'windy', windSpeed: 6, windDir: 0 }, 'winter')).toBe(
      'Tuulinen · länsituuli 6 m/s',
    );
  });

  it('hiutaleet putoavat hitaasti ja pysyvät paikallaan, kun kalastaja liikkuu', () => {
    const plan = planWeather(3, 'chaos', 600, 'winter');
    const snowing = plan.segments.find((s) => s.sky === 'rain' || s.sky === 'storm')!;
    const view = new WeatherView(plan);
    expect(view.snow).toBe(true);
    const drops = view.group.getObjectByName('rain') as THREE.LineSegments;
    expect(drops.userData.snow).toBe(true);
    const t = snowing.start + 60;
    view.update(0.1, t, { x: 0, y: 0 }, null, events);
    expect(drops.visible).toBe(true);
    const pos = drops.geometry.getAttribute('position');
    const before = [pos.getX(0), pos.getY(0), pos.getZ(0)];
    // Tuuleton hetki olisi sattumaa: verrataan kahta päivitystä, joissa kalastaja siirtyy metrin.
    view.update(0.1, t + 0.1, { x: 1, y: 0 }, null, events);
    const fell = before[1]! - pos.getY(0);
    expect(fell).toBeGreaterThan(0);
    expect(fell).toBeLessThan(0.4);
    // Metrin siirto ei vie hiutaletta metriä: se liikkuu vain tuulen ja leijunnan verran.
    const wind = view.now.windSpeed * 0.1;
    expect(Math.abs(pos.getX(0) - before[0]!)).toBeLessThan(wind + 0.2);
    // Hiutale on tyynellä piste ja tuulessa lyhyt viiru kulkusuuntaansa, ei sadeviiru.
    const length = Math.hypot(
      pos.getX(1) - pos.getX(0),
      pos.getY(1) - pos.getY(0),
      pos.getZ(1) - pos.getZ(0),
    );
    expect(length).toBeGreaterThan(0.05);
    expect(length).toBeLessThan(Math.max(0.08, (view.now.windSpeed + 1.5) * 0.03));
  });

  it('lumimyrsky ei jyrise eikä varoita ukkosesta', () => {
    const plan = planWeather(3, 'chaos', 600, 'winter');
    const view = new WeatherView(plan);
    const messages: string[] = [];
    let rumbles = 0;
    const heard = { message: (m: string) => messages.push(m), rumble: () => rumbles++ };
    for (let t = 0; t < 600; t += 0.5) view.update(0.5, t, { x: 0, y: 0 }, null, heard);
    expect(rumbles).toBe(0);
    expect(messages.some((m) => m.includes('jyrinää'))).toBe(false);
    expect(messages.some((m) => m.includes('Lumi'))).toBe(true);
  });

  it('kesällä sade on viiruja', () => {
    const view = new WeatherView(planWeather(3, 'chaos', 600));
    expect(view.snow).toBe(false);
  });
});
