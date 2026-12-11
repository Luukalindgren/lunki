/**
 * Pelipalvelin Slopfestissa (docs/julkaisu.md). Slopfest käynnistää sen
 * pelin sivun viereen, välittää sille vain WebSocket-yhteydet poluista
 * `/lunki/*` ja sammuttaa sen, kun pelaajia ei ole ollut kymmeneen minuuttiin.
 *
 * Kansio on vain luettava eikä palvelimella ole verkkoa eikä pysyvää levyä,
 * joten ennätyksiä ja palautteita ei tallenneta täällä: pelin sivu lähettää
 * ne edelleen pelikoneen palvelimelle, kun se on päällä. Huoneet kulkevat
 * oven kautta (door.ts), koska Colyseuksen HTTP-paikanvaraus ei pääse läpi.
 * node:sqlite jää pois, ettei palvelin riipu Noden versiosta.
 */
import { GAME_NAME } from '@lunki/shared';
import { openDoor } from './door';
import { createServer } from './server';

export const SLOPFEST_PREFIX = '/lunki';

const port = Number(process.env.PORT ?? 2567);
const server = createServer();
await server.listen(port);
openDoor(server.transport.server!, SLOPFEST_PREFIX);
console.log(`${GAME_NAME}-palvelin (Slopfest) kuuntelee porttia ${port}`);
