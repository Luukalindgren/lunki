import { describe, expect, it } from 'vitest';
import { askDoor, DoorUnreachable, doorUrl } from './door';

describe('huoneen ovi', () => {
  it('on polullisen palvelinosoitteen perässä', () => {
    expect(doorUrl('wss://lunkinjarvi.slopfest.dev/lunki')).toBe(
      'wss://lunkinjarvi.slopfest.dev/lunki/ovi',
    );
    expect(doorUrl('ws://localhost:2567/lunki/')).toBe('ws://localhost:2567/lunki/ovi');
  });

  it('puuttuu, kun osoitteessa ei ole polkua (pelikone, LAN)', () => {
    expect(doorUrl('wss://peli.lunkinjarvi.com')).toBeNull();
    expect(doorUrl('ws://192.168.1.5:2567/')).toBeNull();
    expect(doorUrl('ei osoite')).toBeNull();
  });

  it('kertoo tavoittamattomasta ovesta omalla virheellään (#946)', async () => {
    // Suljettu portti: yhteys katkeaa heti, ja liittyminen päättelee siitä
    // palvelimen olevan kiinni ilman erillistä terveystarkistusta.
    await expect(
      askDoor('ws://127.0.0.1:9/lunki/ovi', { method: 'ping' }, 2000),
    ).rejects.toBeInstanceOf(DoorUnreachable);
  });
});
