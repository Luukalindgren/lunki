# Julkaisu kavereille

Peli koostuu kahdesta osasta:

- **Asiakas** (selainpeli) on GitHub Pagesissa omalla verkkotunnuksella:
  <https://lunkinjarvi.com/>. Se päivittyy itsestään, kun main-haaraan
  yhdistetään PR (työnkulku _Julkaisu_). Vanha osoite
  `luukalindgren.github.io/lunki/` ohjautuu sinne.
- **Pelipalvelin** pyörii Luukan pelikoneella. Yksinpeli toimii ilman sitä;
  moninpeliin palvelimen pitää olla päällä.

GitHub Pages on HTTPS-sivu, joten selain hyväksyy vain suojatun
`wss://`-yhteyden palvelimeen. Siksi palvelin julkaistaan tunnelin kautta:
porttia ei tarvitse avata reitittimestä, ja tunneli hoitaa sertifikaatin.
Nykyinen osoite on `wss://peli.lunkinjarvi.com` (Cloudflare Tunnel).

Cloudflare katkaisee WebSocket-yhteyden 100 sekunnin hiljaisuuden jälkeen.
Palvelin pingaa kaikkia yhteyksiä 3 sekunnin välein (`PING_INTERVAL_MS`,
`packages/server/src/server.ts`), joten aulassa odottelu ei katkaise
yhteyttä. Cloudflaren omat huoltokatkot voivat silti pudottaa yhteyden; peli
yhdistää silloin uudelleen samaan kisaan.

## Kertaluonteiset asetukset

Windows-pelikoneen tarkat komennot, palvelin taustatehtäväksi ja etäkäynnistys
läppäriltä SSH:n yli: [windows-palvelin.md](windows-palvelin.md).

1. **GitHub Pages päälle:** repositorion _Settings → Pages → Build and
   deployment → Source: GitHub Actions_. Aja sitten _Actions → Julkaisu →
   Run workflow_ (tai yhdistä mikä tahansa PR).
2. **Node.js ja pnpm pelikoneelle:** asenna [Node.js 22](https://nodejs.org/) (vähintään 22.13)
   (LTS-asennin käy) ja aja PowerShellissä `corepack enable`.
3. **Koodi pelikoneelle:**
   ```powershell
   git clone https://github.com/Luukalindgren/lunki.git
   cd lunki
   pnpm install
   ```
4. **Tunneli (suositus: Cloudflare Tunnel omalla verkkotunnuksella):**
   1. Asenna `cloudflared`: `winget install Cloudflare.cloudflared`.
   2. Cloudflaren dashboard → _Zero Trust → Networks → Tunnels → Create
      tunnel_. Kopioi sieltä palvelun asennuskomento (sisältää tokenin) ja aja
      se järjestelmänvalvojan PowerShellissä. Tunneli käynnistyy sen jälkeen
      Windows-palveluna koneen mukana.
   3. Lisää tunneliin _Public hostname_: `peli.lunkinjarvi.com` →
      `http://localhost:2567`. Cloudflare luo DNS-tietueen itse.
   4. Pidä _Bot Fight Mode_ pois päältä (tai rajaa se pois `peli.`-osoitteesta):
      se estää WebSocket-kättelyn ja palautteiden haun GitHub Actionsista.
   5. Kokeile selaimella <https://peli.lunkinjarvi.com/__healthcheck>, vastaus
      on `OK`.
5. **Palvelimen osoite asiakkaalle:** repositorion _Settings → Secrets and
   variables → Actions → Variables → New repository variable_:
   - nimi `LUNKI_SERVER_URL`
   - arvo sama osoite `wss://`-alulla: `wss://peli.lunkinjarvi.com`

   Aja _Julkaisu_ uudelleen, niin peli käyttää tätä palvelinta.

6. **Oma verkkotunnus:** _Settings → Pages → Custom domain_ on
   `lunkinjarvi.com`, ja _Enforce HTTPS_ on päällä. Cloudflaren DNS:ssä
   juuriosoite osoittaa GitHub Pagesiin.

## Hakukoneet

Sivulla on valmiina hakukoneita ja linkkien esikatselua varten otsikko,
kuvaus, kanoninen osoite, Open Graph -tiedot, esikatselukuva
(`packages/client/public/esikatselu.png`, 1200×630), JSON-LD-kuvaus,
`robots.txt` ja `sitemap.xml`. Hakutuloksen sivustonimi tulee
JSON-LD:n `WebSite`-kuvauksesta ja kuvake 48 px:n monikertana olevista
faviconeista (`icons/favicon-96.png`, `icons/icon-192.png`). Kanoninen osoite on aina
`https://lunkinjarvi.com/`, joten kutsulinkit (`?huone=…`) eivät näy
hakutuloksissa omina sivuinaan.

Google Search Consolen käyttöönotto (kerran):

1. <https://search.google.com/search-console> → _Lisää omaisuus →
   Verkkotunnus_: `lunkinjarvi.com`. Vahvista lisäämällä Googlen antama
   TXT-tietue Cloudflaren DNS-asetuksiin.
2. _Sivukartat_ → lähetä `https://lunkinjarvi.com/sitemap.xml`.
3. _URL-tarkistus_ → `https://lunkinjarvi.com/` → _Pyydä indeksointia_.
   Tee tämä aina, kun otsikko, kuvaus tai kuvake muuttuu: muuten Google
   päivittää hakutuloksen vasta seuraavalla omalla käynnillään. Kuvaus
   päivittyy yleensä muutamassa päivässä, kuvake ja sivustonimi voivat
   viedä viikkoja.
4. Vapaaehtoinen: lisää osoite GitHub-repositorion _About → Website_
   -kenttään. Jo yksi linkki nopeuttaa löytymistä.

Haku "lunkinjarvi" löytää pelin yleensä muutamassa päivässä tai viikossa
indeksoinnin jälkeen. Esikatselukuvan voi vaihtaa korvaamalla tiedoston
samankokoisella kuvalla; WhatsApp ja Discord pitävät vanhaa kuvaa
välimuistissa jonkin aikaa.

## Pelipäivänä

1. Pelikoneella repositorion kansiossa:
   ```powershell
   git pull
   pnpm install
   pnpm run server
   ```
   Palvelin kertoo kuuntelevansa porttia 2567. Ikkuna pidetään auki pelin ajan.
   Ennätyslista tallentuu tiedostoon `packages/server/data/lunki.sqlite`
   (muutettavissa ympäristömuuttujalla `LUNKI_DB`), joten se säilyy
   uudelleenkäynnistysten yli. Varmuuskopioksi riittää tiedoston kopio.
2. Avaa <https://lunkinjarvi.com/> → **Moninpeli**. Rivi
   "Palvelin päällä" kertoo, että yhteys toimii.
3. **Luo uusi huone** ja lähetä kavereille kutsulinkki (_Kopioi kutsulinkki_)
   tai koodi (esim. `LUNKI-4F7K`). Kaverit avaavat linkin, kirjoittavat
   nimimerkin ja painavat **Valmis!**. Valitse asetukset ja **Aloita kisa**.

## Vaihtoehto: Tailscale Funnel (ei enää käytössä)

Palvelin oli ennen omaa verkkotunnusta Tailscale Funnelin takana. Funnel
korvattiin Cloudflare Tunnelilla lokakuussa 2026 (#245), ja sen voi sulkea
komennolla `tailscale funnel reset`. Tailscale on edelleen käytössä
pelikoneen etäkäyttöön (SSH), ks. [windows-palvelin.md](windows-palvelin.md).
Funnelin saa tarvittaessa takaisin komennolla `tailscale funnel --bg 2567`
(osoite `https://<kone>.<tailnet>.ts.net`, `LUNKI_SERVER_URL`iin
`wss://`-alulla).

## Vaihtoehto: Cloudflaren pikatunneli

Ilman Cloudflare-tiliä [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
antaa tilapäisen osoitteen:

```powershell
cloudflared tunnel --url http://localhost:2567
```

Osoite (esim. `https://satunnainen-nimi.trycloudflare.com`) vaihtuu joka
käynnistyksellä, joten sitä ei kannata laittaa `LUNKI_SERVER_URL`-muuttujaan.
Anna se sen sijaan pelin osoitteessa:
`https://lunkinjarvi.com/?palvelin=wss://satunnainen-nimi.trycloudflare.com`.
Kutsulinkki kuljettaa `palvelin`-parametrin mukanaan kavereille.

## Vaihtoehto: pilvipalvelin

Palvelimen voi ajaa myös pilvikoneella, jolloin moninpeli toimii pelikoneen
ollessa kiinni. Valmius Hetznerin Helsingin koneelle (kontti, tunneli,
päivitys itsestään, varmuuskopiot ja kone päälle tai pois kuvasta) on
ohjeessa [pilvipalvelin.md](pilvipalvelin.md). Repositorion `Dockerfile`
käy myös muille palveluntarjoajille: palvelin portissa 2567, tietokanta
hakemistossa `/data` (liitä pysyvään levyyn, muuten ennätykset katoavat).

## Slopfest-pelikirjasto

Peli julkaistaan myös yhteiseen pelikirjastoon osoitteessa
<https://lunkinjarvi.slopfest.dev> (#769). Kirjasto on kirjautumisen takana,
ja julkaisu on lisäys: lunkinjarvi.com ja pelipalvelin toimivat kuten ennenkin.

- Työnkulku _Deploy to Slopfest_ (`.github/workflows/slopfest.yml`) julkaisee
  aina, kun main päivittyy. Tiedosto on Slopfestin ohjesivulta
  <https://deploy.slopfest.dev/> sellaisenaan, eikä sitä muokata: se hakee
  julkaisukomennon Slopfestista joka ajolla. Salaisuuksia ei tarvita, koska
  GitHub allekirjoittaa ajolle tunnisteen, jonka Slopfest hyväksyy vain
  kytketystä repositoriosta ja haarasta.
- `slopfest.json` repositorion juuressa kertoo osoitteen (`slug`),
  build-komennon, julkaistavan kansion (`packages/client/dist`) ja pelin
  tiedot kirjaston sivulle. Tiedot täyttävät sivun vain kerran; sen jälkeen
  ne vaihdetaan Slopfestin sivulla.
- Työnkulku ei näe repositorion muuttujia, joten osoitteet ovat
  build-komennossa. Jos pelikoneen osoite (`LUNKI_SERVER_URL`) vaihtuu, vaihda
  `VITE_LUNKI_HTTP` myös `slopfest.json`iin.

### Moninpelin palvelin Slopfestissa

Slopfest ajaa pelin omaa palvelinta sivun vieressä (`server` `slopfest.json`issa),
joten Slopfestin moninpeli ei tarvitse pelikonetta.

- Build kokoaa palvelimen yhdeksi tiedostoksi `packages/server/slopfest/server.mjs`
  (`pnpm --filter @lunki/server bundle`, lähde `src/slopfest.ts`), ja Slopfest
  käynnistää sen komennolla `node server.mjs` portissa `$PORT`. Kansiossa ei
  ole `node_modules`ia, joten kaikki riippuvuudet ovat tiedostossa.
- Slopfest välittää palvelimelle vain WebSocket-yhteydet polusta `/lunki/*`.
  Colyseuksen paikanvaraus (`/matchmake/…`) ja terveystarkistus ovat HTTP:tä,
  joten ne kulkevat huoneen oven kautta (`/lunki/ovi`, `packages/server/src/door.ts`,
  selaimessa `net/door.ts`). Selain käyttää ovea aina, kun palvelimen osoitteessa
  on polku: build antaa `VITE_LUNKI_SERVER=/lunki`, joka tarkoittaa sivun omaa
  osoitetta. Pelikone ja LAN toimivat ilman polkua kuten ennenkin.
- Palvelimella ei ole verkkoa eikä pysyvää levyä, ja se sammuu kymmenen
  minuutin päästä viimeisestä pelaajasta. Siksi se ei tallenna ennätyksiä
  eikä palautetta: Slopfestin moninpelin saaliit eivät mene ennätyslistalle.
  Ennätykset, yksinpelin saaliit, palaute ja virheraportit menevät
  pelikoneelle (`VITE_LUNKI_HTTP=https://peli.lunkinjarvi.com`) ja jonoon, kun
  se on kiinni, kuten muuallakin.
- Slopfestin ja pelikoneen huoneet ovat eri palvelimilla: lunkinjarvi.comin
  pelaaja ei pääse Slopfestin huoneeseen eikä toisin päin.
- Slopfestin ylläpitäjä hyväksyy pelin ensimmäisen palvelimen kerran. Siihen
  asti polut vastaavat "waiting for approval", ja moninpelivalikko kertoo
  palvelimen olevan kiinni.
- Palvelimen voi kokeilla omalla koneella: `PORT=2567 node
packages/server/slopfest/server.mjs` ja peli osoitteella
  `?palvelin=ws://localhost:2567/lunki`.
- Kertaluonteisesti Slopfestin sivulla (vaatii kirjautumisen): _Add a game_
  osoitteella `lunkinjarvi`, pelin sivulla repositorion `Luukalindgren/lunki`
  ja haaran `main` kytkeminen sekä _Publish_.
- Jos ajo epäonnistuu viestiin `cannot deploy "lunkinjarvi"`, peliä ei ole
  lisätty tai repositoriota ei ole kytketty pelin sivulla.

## Pelin tiedostot laitteella (service worker)

Build kirjoittaa juureen `sw.js`-tiedoston, joka tallentaa pelin koodin,
fontit ja kuvakkeet selaimeen. Toisella avauskerralla peli aukeaa heti, ja
yksinpeliä voi pelata ilman nettiä (moninpeli tarvitsee yhteyden). Sivu
haetaan aina ensin verkosta, joten uusi julkaisu näkyy heti seuraavalla
avauksella. Jos peli on auki julkaisun aikana, päävalikkoon tulee nappi
_Uusi versio saatavilla – päivitä_. Kesken kisan versio ei vaihdu.

Modernin ilmeen tiedostot (buildin `modern/`-kansio, #650) eivät kuulu
asennukseen: ne tallennetaan omaan välimuistiinsa (`lunki-ilme`) vasta, kun
pelaaja valitsee ilmeen. Sellaisella laitteella uusi versio hakee ne jo
asennuksessa, joten ilme toimii päivityksen jälkeenkin ilman nettiä.

Jos vanha versio jää jostain syystä jumiin: selaimen kehitystyökalut →
_Application → Service workers → Unregister_ ja sivun uudelleenlataus.

## Kun pelipalvelin on kiinni

Pelikone on usein kiinni, joten vain moninpeli tarvitsee palvelimen:

- Moninpelivalikko kertoo "Moninpelipalvelin ei ole nyt päällä" noin kolmen
  sekunnin kuluttua, eikä mikään muu jää odottamaan.
- Yksinpelin saaliit jäävät selaimeen jonoon (enintään 50) ja lähtevät
  ennätyslistalle, kun palvelin seuraavan kerran vastaa. Päävalikko kertoo
  sinne päätyneet saaliit. Ennätys saa saaliin oikean päivämäärän, kun
  palvelin on päivitetty vähintään versioon #344 (`lunki uudelleen`).
- Palaute jää jonoon (enintään 10) ja lähtee seuraavalla avauskerralla.
- Virheilmoitusten lähetys lopetetaan ensimmäisen epäonnistumisen jälkeen.

## Palaute ja virheet

Testaajat voivat lähettää palautetta alkuvalikon **Palaute**-napista. Julkaistu
versio lähettää lisäksi selaimessa sattuneet käsittelemättömät virheet
palvelimelle (enintään 5 sivun latausta kohden, sama virhe kerran). Molemmat
tallentuvat samaan tietokantaan kuin ennätykset. Pelikoneella ne näkee
komennolla:

```powershell
pnpm report
```

Tulosteessa näkyy palautteen kirjoittaja, teksti sekä selain ja pelin versio
(commitin alku). Virheistä näkyy, montako kertaa sama virhe on toistunut.

## Vianetsintä

| Oire                            | Syy ja korjaus                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| "Palvelimeen ei saada yhteyttä" | Onko `pnpm run server` käynnissä ja tunneli päällä? Kokeile selaimella `https://<osoite>/__healthcheck`. |
| Toimii kotona, ei kavereilla    | `LUNKI_SERVER_URL` puuttuu tai Julkaisua ei ajettu muuttujan lisäämisen jälkeen.                         |
| "Huonetta ei löytynyt…"         | Koodi väärin tai huone täynnä. Huone katoaa, kun kaikki poistuvat.                                       |
| Pelaaja putosi kesken kisan     | Päävalikon "Palaa kisaan" tai sama huonekoodi palauttaa samaan renkaaseen ja saaliisiin.                 |
| Yhteysvirhe, healthcheck 403    | Cloudflaren Bot Fight Mode estää: ota se pois päältä tai rajaa `peli.lunkinjarvi.com` pois.              |
| Healthcheck 502                 | Tunneli on päällä, mutta palvelin ei: `lunki kaynnista`.                                                 |
| Healthcheck 530 (virhe 1033)    | Tunneli ei ole päällä: `lunki` näyttää `cloudflared`-palvelun tilan (`Start-Service cloudflared`).       |
