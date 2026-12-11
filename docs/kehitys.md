# Kehitysperiaatteet

Tämä ohje koskee jokaista muutosta, teki sen ihminen tai Claude. Pelin osat
on koottu lokakuussa 2026 yhtenäisiksi järjestelmiksi (PR:t #339–#344).
Uusi ominaisuus käyttää niitä eikä tee niiden rinnalle omaa versiota.

## Työtapa

- **Issuet ovat tehtävälista.** Jokainen muutos tehdään omassa haarassaan ja
  PR:ssä, joka viittaa issueen (`Closes #N`). main päivittyy vain
  yhdistettyjen PR:ien kautta; Claude saa yhdistää omat PR:nsä, kun CI on
  vihreä.
- **Ennen/jälkeen-kuvat.** Kun muutos näkyy käyttöliittymässä, PR:ään tai
  keskusteluun liitetään kuvakaappaukset ennen ja jälkeen: vähintään työpöytä
  (1280×720) sekä puhelin pystyssä ja vaakatasossa.
- **Tarkistukset.** `pnpm check` (lint, muotoilu, tyypit, testit) ennen
  PR:ää. Selaintestit (`pnpm build && pnpm e2e`) ajetaan CI:ssä Chromiumilla,
  Firefoxilla, WebKitillä, iPhonella ja Androidilla.
- **Palvelinkoodi.** Jos muutos koskee `packages/server`- tai
  `packages/shared`-koodia, pelikoneen palvelin käynnistetään uudelleen
  (`lunki uudelleen`), ks. [windows-palvelin.md](windows-palvelin.md).
  Pilvikone ([pilvipalvelin.md](pilvipalvelin.md)) päivittyy itse noin
  viiden minuutin kuluessa, kun kukaan ei pelaa. Slopfestin palvelin
  ([julkaisu.md](julkaisu.md)) vaihtuu jokaisen main-julkaisun mukana.

### Issueiden tunnisteet

| Tunniste            | Merkitys                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `ehdotus`           | Kehitysidea. Toteutetaan vasta, kun Luuka hyväksyy.                                                          |
| `hyväksytty`        | Luuka hyväksyi; öinen ajastettu tehtävä toteuttaa hyväksytyt vanhimmasta alkaen.                             |
| `työn alla`         | Toteutus käynnissä.                                                                                          |
| `toteutettu`        | Ehdotus on toteutettu ja yhdistetty.                                                                         |
| `palaute`           | Pelaajan palaute pelin Palaute-napista (työnkulku _Palautteet_). Ei työn alle ennen Luukan validointia.      |
| `Tutki lisää`       | Selvitetään ennen päätöstä: issueen kommentti löydöksistä ja suosituksesta, ei koodia. Sitten tunniste pois. |
| `tietoturva`        | Tietoturvalöydös.                                                                                            |
| `vaihe 1`–`vaihe 5` | Alkuperäisen tiekartan vaiheet (prototyyppi, moninpeli, oikea järvi, sää ja fysiikka, viimeistely).          |

Bugit saa korjata heti (issue + PR). Uudet ominaisuudet kirjataan
`ehdotus`-issueiksi, eikä niitä toteuteta ilman Luukan hyväksyntää.

## Yhtenäiset järjestelmät

Ennen kuin lisäät jotain, katso, kattaako jokin näistä sen jo. Kun muutos
korvaa vanhan tavan, poista vanha samassa PR:ssä.

### HUD ja ilmoitukset (PR #340)

Koodi: `packages/client/src/ui/hud.ts`, tyylit `style.css`.

- **Ilmoitukset vain `Hud.showMessage(text, seconds, level)`-kutsulla.**
  Tasot: `alert` (sää, trombi, iso aalto, sotku, salama), `event`
  (oletus, pelin tapahtumat) ja `info` (näkymän ja vieheen vaihdot,
  vinkit). Vähemmän tärkeä ilmoitus odottaa jonossa eikä peitä tärkeämpää.
  Kuva tekstin eteen `{ icon }`-valinnalla (esim. vieheen kuva
  `lureImage`, `ui/lureArt.ts`). Älä lisää omaa ilmoituslaatikkoa.
- **Tilanneohje `Hud.setSituation(text | null)`:** pysyvä ohje siihen, mitä
  pelaajan pitää nyt tehdä (sotku, viehe maalla, perhoheitto, ukkonen).
  Sama tieto ei saa toistua ilmoituksena, ohjeessa ja tilarivillä:
  vieheen ja pohjan syvyys ovat tilapaneelissa vain, kun vieheluotain ei
  näytä niitä (#786).
  Edistyminen osittain näkyy palkkeina samassa ohjeessa
  (`setSituation(text, bars)`, täyttökisan ponttoonit #482), ei omana
  laatikkona.
  Alimpana tasona on opastus ensimmäiseen kalaan (`game/guide.ts`, #370):
  uusi opastettava asia on uusi askel sen tilakoneeseen, ei oma ohjeruutu.
- **Ohjelaatikko on kisan alussa lyhyt** (#638): liike, heitto ja kelaus.
  {help} kiertää lyhyt → kaikki napit → piilossa, ja valinta jää laitteelle
  (`lunki.help`). Kosketuksella ohje on aluksi piilossa, ja ?-nappi avaa
  ja sulkee kaikkien nappien ohjeen ilmoitusten päälle. Uusi ohjerivi menee kaikkien nappien ohjeeseen (`HELP`);
  lyhyeen (`SHORT_HELP`) vain se, mitä ensimmäiseen kalaan tarvitaan.
- **Rangaistukset `Hud.setPenalties(rows)`** ajastimen alle (jäähy,
  kaatuminen, salama, maalle heitto), ei erillistä korttia. Jokaisen rivin
  syy ja ohje on rivin alla (`PenaltyRow.note`, #853).
- **Haastekisan tavoite** (#897) on saalislaatikon alin rivi oman rivin
  värillä (`challengeProgress`, `accentRow`): haastajan tulos ja ero omaan
  tulokseen kisan säännöllä ("Haaste: Luuka 2,50 kg · puuttuu 670 g").
  Kosketuksella saalislaatikko ei ole HUDissa, joten sama rivi on tauon
  kisatilanteessa (`RaceStatus.challenge`). Uusi kisan aikainen vertailu on
  rivi samaan laatikkoon, ei oma paneeli.
- **Asettelu kiinteissä vyöhykkeissä.** Ylhäällä keskellä olevat osat ovat
  ruudun keskilinjalla, vasemman reunan laatikot alkavat `--edge-l`:stä ja
  oikean reunan laatikot päättyvät `--edge-r`:ään (kosketuksella toinen
  sarake `--col2`). Ilmoitusalue on symmetrinen (`--ns`). Mitat tulevat
  HUD-yksiköistä `--m`/`--u` ja mitatuista korkeuksista (`--top-h`,
  `--timer-h`); **ei uusia kovakoodattuja pikselisiirtymiä**. HUD-koon
  liukusäädin skaalaa kaiken, ks. `ui/hudScale.ts`.
- **Puhelimella HUD ei saa viedä järveä** (#671). Pystypuhelimella
  yläreunan rivi on kello, kompassi, luotain ja täydellä ohjauksella
  kireysmittari; sää rivittyy niiden alle. Tulostaulu ja saalislista ovat
  kosketuksella taukovalikossa (`pauseScoreboard`), ja vieheluotain on
  alareunassa tatin ja ison napin välissä (`Hud.placeLureSonar`). Ilmoitusten
  paikka ei saa riippua sään rivimäärästä. Nappi, joka ei näkymässä tee mitään,
  on piilossa: zoomnapit näkyvät vain ylhäältä (#709). Kun lisäät tai siirrät HUDin osan,
  mittaa peitto ennen ja jälkeen 320–430 px leveillä ruuduilla: paneelien ja
  nappien peittämä osuus ruudusta ja suurin vapaa suorakulmio (lähtötaso
  marraskuussa 2026: yksinkertainen noin 30 % peitossa ja 50 % vapaana, täysi
  noin 45–55 % ja 13–30 %).

### Ohjaus (PR #343)

Koodi: `packages/client/src/game/controls.ts`.

- **Kaikki ohjaus `CONTROLS`-toimintokartan kautta.** Jokaisella
  toiminnolla on näppäimet, kosketusnappi tai ele, peliohjaimen napit (`pad`)
  ja nimi ohjeisiin. Peli kysyy toimintoja
  (`controls.wasPressed('castForward')`), ei näppäimiä.
- **Peliohjain** (Xbox, PlayStation, `engine/gamepad.ts`): syöte lukee
  ohjaimen joka askeleella koodeiksi (`Pad0` = A/✕, `PadLsUp` = vasen tatti
  ylös), ja kartan `pad`-kentät kytkevät ne toimintoihin. Ohjeet vaihtuvat
  ohjaimen napeiksi (`setControlMode('pad')`, Xbox- tai PS-merkinnät), kun
  pelaaja käyttää ohjainta. Valikoissa ohjain kulkee `MenuNav.pad`-kutsulla
  ja oikea tatti vierittää näkymää (`Screens.padScroll`). Pelissä
  oikea tatti tähtää heiton ylhäältä (`castControl.ts`), kääntää kalastajaa
  POV:ssa (`lookLeft`/`lookRight`), on perhoheitossa vapa (`backCast`/
  `forwardCast`, `flyCastControl.ts`) ja osoittaa pikavalikon lohkon
  (`HeldMenu`). Virvelin viehe vedessä tatin nopea nykäisy taakse on
  vavan nykäisy (`game/stickFlick.ts`, #595). Uusi toiminto saa `pad`-napin, jos sellainen on vapaana;
  muuten yhdistelmän `padWith`-kentällä (zoom on LT/L2 + ristiohjain, ohje piiloon LT/L2 + oikean tatin painallus), jolloin
  saman napin tavallinen toiminto väistää yhdistelmän ajaksi.
- **Näkymiä on kolme** (`ViewMode`, `game/chaseCamera.ts`, #691): kalastajan
  silmin, takaa ja ylhäältä, ja {view} kiertää ne tässä järjestyksessä
  (`nextView`; katsojalla vain silmin ja ylhäältä). Silmin ja takaa ovat
  järven tasolla (`lakeLevel`): sama perspektiivikamera (`PovCamera`),
  maisema, usva ja merkkien koot. Koodi, joka kysyy "perspektiivi vai
  kartta", käyttää `lakeLevel`-kutsua; `viewMode === 'pov'` tarkoittaa vain
  omin silmin piirrettäviä osia (oma vapa ja rengas edessä).
  - Takaa-näkymässä kamera kiertää kalastajaa yhtä kaarta (`ChaseOrbit`,
    `CHASE`): sivulle se kiertää pystyakselin ympäri, ylös se nousee ja
    loittonee. Kamera vain katsoo: liike ja heitto kulkevat kalastajan
    suuntaan, eikä palvelin tiedä kamerasta. Kamera jää siihen, mihin
    pelaaja sen käänsi: potkiminen ei palauta sitä selän taakse.
  - Kun kala on nostettavana (`fishing.landing`), kamera liukuu sivulle, jotta
    haavi ja kala eivät jää kalastajan taakse, ja palaa noston jälkeen
    (`CHASE.landing`, #707). Liuku on pelaajan oman kulman päällä
    (`ChaseOrbit.view`), ja pelaajan oma kääntö voittaa sen. Uusi automaattinen
    kameran liike tehdään samoin eikä muuta pelaajan asettamaa kulmaa.
  - Kameraa ohjataan nuolilla (`camLeft`…`camDown`), peliohjaimella LT/L2 +
    oikealla tatilla ja kosketuksella sormen vedolla järvellä
    (`Controls.cameraInput`). `setOrbitCamera` kertoo toimintokartalle, että
    takaa-näkymä on päällä: silloin nuolet eivät liikuta kalastajaa, sormi
    järvellä ei kelaa eikä heitä perhoa (napit toimivat), ja ohjetekstit
    jättävät nämä pois. Uusi sormen ele järvellä tai nuolinäppäimen käyttö
    tarkistaa saman tilan toimintokartasta eikä näkymästä.
  - Täyttökisan nuolisarjan ajan nuolet kuuluvat sarjalle eivätkä kameralle
    (`Controls.setArrowSequence`, #701). Vaihdon hetkellä pohjassa ollut nuoli
    ei tee mitään ennen irrotusta, ettei kameran kääntö irrota letkua.
  - Oikean tatin lukijat (heiton suunta, perhovapa, pikavalikko, nykäisy)
    käyttävät `Controls.aimStick`ia, joka on nolla, kun tatti kääntää kameraa.
  - Rannan lähellä kamera on puiden seassa. Puu tai kaislatupas, joka ulottuu
    kameran ja kalastajan väliselle janalle, jätetään piirtämättä
    (`world/sightLine.ts`, #703): peli asettaa janan joka ruudulla
    (`setSightLine`), ja kasvien pinta saa väistön `clearSightLine`-kutsulla.
    Uusi kuvan peittävä maiseman osa (`InstancedMesh`) tekee samoin eikä siirrä
    kameraa.
- Koko tulostaulu (#735): HUDin taulussa on kärki ja oma rivi, ja toiminto
  `scoreboard` (Tab, peliohjaimella LT/L2 + View/Share) näyttää kaikki rivit
  niin kauan kuin se on pohjassa (`HudPresenter.setFullScoreboard`). Taulun
  otsikko kertoo napin, kun kaikki eivät mahdu. Koko taulussa (myös
  lähetysnäkymässä) nimet ovat kokonaan ja rivillä on kalojen määrä
  otsikkoriveineen (`scoreboardRows(…, full)`, `scoreboardHead`, #743). Oma rivi on kaikissa tauluissa keltainen kuten tulossivulla (`ScoreRow.mine`, `isMineRow`, #778). Kosketuksella koko taulu on
  taukovalikossa.
- Peliohjaimen asetukset (#594, `engine/padSettings.ts`): kääntymisen
  herkkyys (`TurnPulse` jättää osan askelista väliin, koska käännös kulkee
  palvelimelle arvoina -1, 0 ja 1), perhoheiton tatti käänteisenä
  (`setFlyStickInverted` vaihtaa toimintojen napit ja ohjeet) ja kelaus
  kytkimenä (`ReelLatch`). Ohjeiden ohjainkuva (`ui/padDiagram.ts`) täytetään
  kartasta. Ohjaimen kytkeminen ja irtoaminen ilmoitetaan `info`-tasolla
  (`Input.onPadPresence`), ja yksinpeli menee tauolle ohjaimen irrotessa.
- Kosketusnapit painavat toimintoja (`controls.set` / `controls.tap`), eivät
  matki näppäimiä. Ei raakoja `KeyX`-tarkistuksia pelikoodissa eikä
  keksittyjä näppäinnimiä.
- Ohjetekstien `{toiminto}`-kohdat täytetään kartasta (`controlText`,
  `withKey`), joten näppäimen vaihto päivittää ohjeet, napit ja valikot
  kerralla. `{a|b}` on "a tai b" niistä, jotka ohjaustavalla on.
- Tilannenapit (iso nappi HEITÄ/KELAA/VETO, perhon SIIMA/NOSTA/KELALLE,
  KATKO/PERU) ratkaisee `contextActions`.
- Kisan ympyrävalikot (käsimerkit G, viehepakki R pohjassa, kalastustapa M)
  ovat yksi `ui/ringMenu.ts`. Uusi pikavalikko käyttää sitä ja pidon
  `game/heldMenu.ts`: valikko on auki napin ollessa pohjassa, ja irrotus
  valitsee osoitetun lohkon. Napautuksella auki jäänyt kalastustavan tai
  viehepakin valikko sulkeutuu valitsematta, kun heitto alkaa tai kala tarttuu
  (`LurePicker.step`, #832).

### Valo, sää ja välähdykset (PR #341, #409)

Koodi: `packages/client/src/game/skyView.ts`, `engine/retroRenderer.ts`.

- **Koko kuvan kirkkaus yhdestä sävytyksestä** (`SkyView.grade`):
  vuoden- ja vuorokaudenaika, pilvisyyden synkkyys ja salaman välähdys lasketaan
  samaan paletin jälkeiseen sävytykseen. Välähdyksen voimakkuus riippuu
  salaman etäisyydestä jatkuvana käyränä (`flashStrength`), ja aivan
  vieressä kuva kääntyy hetkeksi negatiiviksi (`grade.invert`). Salama
  itse on valonlähde kuten taivas (alfa 0): se ohittaa paletin, sävytyksen
  ja sumun.
- Älä lisää omia välähdyskerroksia (DOM-verhoja, valon kertoimia,
  pistevaloja) tai erillisiä tummennuksia. Valaistuksen himmennys rikkoo
  paletin: tummat vesisävyt kääntyvät vihreiksi.
- Pelaajan värit (rengas, räpylät, paita ja hattu) varjostetaan kolmella
  saman sävyn palettivärillä (`SHADE_RAMPS` `engine/palette.ts`:ssä,
  materiaali `game/playerColor.ts`). Uusi pelaajan valittava väri saa
  rampin, ja paletin uusi sävy tarkistetaan aamun, päivän, illan ja yön
  kuvista, ettei maisema pyöristy siihen (tumma turkoosi vei yöjärven).
- Usva ja kaukosumu ovat yksi kerros samalla värillä (`grade.mist`):
  usva kirjoittaa tiheytensä alfakanavaan (`game/mistView.ts`, ylhäältä vain
  veden päällä), ja kaukosumu lasketaan jälkikäsittelyssä syvyydestä
  (`grade.fog`). Three.js:n `scene.fog`ia ei käytetä.
  Järven tasolla usva on matalia valleja, joiden juurelta usva jatkuu
  vedenpinnalla kameraa kohti ohenevana helmana (`APRON`, #864): pystysuora
  verho päättyi vedenpintaan suorana viivana. Uusi usvan osa ei saa tehdä
  teräväreunaista rajaa veteen.
- Taivasta tummentava säämuutos tulee ukkosrintamana tuulen yläpuolelta
  (`game/stormFront.ts`, #414): rintama on taivaankuvun pilvikerroksen osa
  (`uFront`), ja sen alla on jo seuraavan sään taivas. Sade ja synkkyys
  alkavat, kun reuna on kohdalla (`WeatherView.darkness`/`rain`). Ylhäältä
  ei piirretä pilvenvarjoja; koko kuva tummuu sävytyksestä. Rintama on vain
  näkymää: kalat ja palvelin käyttävät `weatherAt`-arvoja. Kaukaiset
  salamat rintaman alla ovat vain kuvaa ja ääntä (`strike(pos, true)`).
  Realistisella tekstivaroituksia ei näytetä.
- Vaarojen suunnat ovat kompassinauhassa (#852, `CompassDisplay.setMarks`):
  varoitetun ison aallon tulosuunta punaisena aaltomerkkinä, kunnes aalto on
  ohi, ja lähin trombi harmaana niin kauan kuin säärivi kertoo sen. Näkyvän
  kaistaleen ulkopuolella merkki jää nauhan reunaan. Uusi suunnallinen vaara
  saa merkin samaan nauhaan eikä omaa osoitinta.

### Ilme (#674, #650)

Koodi: `packages/client/src/engine/look.ts`, `engine/retroRenderer.ts`,
modernin ilmeen osat `engine/modernHost.ts` ja `src/modern/`.

- Asetusten Näyttö-osion valinta **Ilme: Retro / Terävä / Moderni** on laitteen
  asetus (`lunki.look`). Oletus on Terävä jokaisella laitteella, jolla ilmettä
  ei ole valittu (`defaultLook`); Retro jää valittavaksi. Terävä piirtää saman
  kohtauksen näytön tarkkuudella ilman palettia ja reunat pehmennettyinä;
  sisältö, säännöt ja HUD ovat samat. Uusi ilme on uusi arvo samaan valintaan.
- **Pelaajalle ilmeet näkyvät nimillä Putkitelkkari (Retro), Taulutelkkari
  (Terävä) ja Kotiteatteri (Moderni)**; englanniksi Tube TV, Flat screen ja
  Home cinema. Koodi ja tämä ohje käyttävät nimiä Retro, Terävä ja Moderni
  (`retro`, `sharp`, `modern`). Pelaajan näkemä teksti käyttää aina
  sanakirjan nimiä (`settings.lookRetro`, `settings.lookSharp`,
  `settings.lookModern`).
- **Moderni (#650) on tietokoneelle tehty ilme:** maailma on tyyliä "Maalattu"
  (pehmeät muotoillut pinnat, varjot, sinivihreä vesi) ja käyttöliittymä
  "mökki ja eräkartta" (valikot tummalla lautaseinällä, kartat ja pikavalikot paperia ja mustetta). Kosketuslaitteella sen saa valita kokeiluna (Luuka
  16.11.2026): Asetusten vihje kertoo, että se voi olla raskas
  (`settings.lookModernTouchHint`), ja laadun oletus on siellä Matala
  (`TOUCH_QUALITY`). Oletukseksi se ei tule millään laitteella, eikä maisemaa
  karsita puhelimen takia. Leveämmän fontin takia Modernin valikot ja
  kosketusnapit tarkistetaan myös puhelimen pysty- ja vaakaruudulla. Säännöt, HUDin rakenne ja ohjaus ovat samat kuin muissa
  ilmeissä.
- **Modernin koodi, tyylit ja fontit ladataan vasta valittaessa**
  (`ModernHost`, `import('../modern/modernLook')`): kaikki, mitä vain Moderni
  tarvitsee (mallien rakentajat, varjot, teema), kuuluu kansioon `src/modern/`
  eikä pääkoodiin. Kerros liittyy pelin kohtaukseen `LookLayer`-rajapinnalla
  (`engine/lookLayer.ts`) eikä tiedä säännöistä. Lataus epäonnistuu
  aikarajaan, jolloin entinen ilme jää voimaan ja siitä kerrotaan; tallennettu
  Moderni aukeaa Retrona ja vaihtuu, kun lataus on valmis. Build vie tiedostot
  kansioon `modern/`, jota service worker ei tallenna asennuksessa
  (`optionalList`, [julkaisu.md](julkaisu.md)).
- **Laatu: Matala / Keskitaso / Korkea** (`lunki.look.quality`, taulukko
  `QUALITY`) näkyy vain Modernissa ja päättää piirron tarkkuuden
  (`lookDetail`: Korkea piirtää näyttöä tarkemmin ja selain pienentää kuvan)
  sekä varjokartan koon ja pehmeyden ja sen, kuinka kauas maiseman tarkat
  mallit piirretään (`detailRange`). Uusi laadusta riippuva asia on uusi
  kenttä taulukkoon, ei oma asetus. Monen näytteen puskuria (MSAA) ei käytetä:
  kohtauksen alfakanava on usvan tiheys, ja se sekoittuisi reunoilla.
- **Varjot** (`modern/shadows.ts`) tulevat pelin omasta auringon tai kuun
  valosta (`WeatherController`), ja varjokartta kulkee kameran mukana. Uusi
  valaistu osa saa varjot itsestään; veden päälle piirretty merkki tai
  tehoste lisätään `NO_CAST`-listaan nimellään. Kirkkaus tulee edelleen
  yhdestä sävytyksestä (`SkyView.grade`).
- **Modernin maisema** (`modern/scenery.ts`) rakennetaan samasta aineistosta
  kuin Retron (`StaticWorld`: kartta, ympäristö, `Ground`, `planVegetation`),
  joten puut, mökit, kaislat ja laiturit ovat samoilla paikoilla, eikä
  Modernille tehdä omaa karttaa. Se piirtää maan ja rantapenkan
  (`modern/land.ts`), puut (`trees.ts`), kaislat, rantaheinän ja kivet
  (`shoreDetail.ts`), mökit ja laiturit (`cottages.ts`) sekä pohjan kivet ja
  kasvit (`lakeBed.ts`), ja piilottaa Retron vastaavat osat. Maisema näkyy
  myös ylhäältä. Se rakennetaan kerran karttaa ja kautta kohden
  `StaticWorld.always`-ryhmään ja vapautetaan, kun ilme vaihtuu pois
  (`LookLayer.release`).
  - Muodot tehdään `modern/shapes.ts`:n osista (`blob`, `box`, `paint`,
    `mergeParts`, `scatter`) kärkiväreillä ja yhdellä pinnalla
    (`paintedMaterial`), ei tekstuureilla. Värit ovat kausittain taulukossa
    `SCENERY_COLORS` (`modern/sceneryColors.ts`).
  - Maan korkeus on `Land.heightAt`, ja peli lukee sen `Ground.surfaceAt`illa
    (`Ground.overlay`), jotta rannalla seisova kalastaja ja puiden tyvet ovat
    maan pinnalla. Rannan etäisyys kysytään `ShoreField`iltä.
  - Paljon toistuva osa piirretään lohkoittain (`scatter`) ja saa kevyemmät
    mallit kauemmas (`DetailLevels`, matkat `QUALITY.detailRange`ista). Uusi
    maiseman osa tekee samoin eikä piirrä koko järven tarkkoja malleja
    kerralla.
  - Piirtokutsut ja osien määrä ratkaisevat Modernin ruutunopeuden enemmän
    kuin kolmiot. Metsän lohkot kuuluvat alueisiin (`AREA`, `modern/trees.ts`):
    kokonaan hahmojen matkalla oleva alue piirretään yhdellä kutsulla lajia ja
    muotoa kohden. Paikallaan pysyvän maiseman matriisit lasketaan kerran
    (`freezeMatrices`, `sealMatrices`, `world/staticWorld.ts`), eikä kohtaus
    tai maiseman ryhmä päivitä omaa matriisiaan joka ruudulla. Jäädytettyyn
    ryhmään ei lisätä liikkuvaa osaa, ja toiseen kohtaukseen siirretty ryhmä
    saa `rehome`-kutsun. Mittaa piirtokutsut ja ruudun laskenta-aika ennen ja
    jälkeen, kun lisäät maisemaan paljon toistuvan osan.
  - Metsän takareunassa kulkee tumma tausta (`modern/forestBack.ts`), joka
    näkyy runkojen välistä metsän hämäränä: ilman sitä taivas paistoi
    puiden välistä. Se yltää latvusten alaosaan ja nousee edessä olevan mäen
    laelle (`backBase`). Metsää ei tihennetä taivaan peittämiseksi, eikä
    kapealle niemelle tai saarelle tule taustaa.
- **Kalastaja, kulkupelit ja varusteet ovat Modernissa pelin omia malleja
  pehmennettyinä** (`modern/soften.ts`, `modern/gear.ts`), eikä niille tehdä
  rinnakkaisia malleja: liike, värit ja säännöt ovat pelin.
  - `Softener` vaihtaa jokaisen valaistun perusmuodon (laatikko, pallo, lieriö,
    rengas) pyöristettyyn versioon samassa paikassa. Uusi samalla tavalla
    tehty osa pehmenee itsestään. Neli- ja kolmikulmainen lieriö, kuvallinen
    pinta ja kärki kerrallaan muokattu muoto jäävät ennalleen.
  - Osa, johon pyöristys ei riitä, saa pelissä nimen `userData.shape`, ja
    Modernin malli sille on taulukossa `SHAPES` (räpylä, `gearShapes.ts`).
  - Jos peli muokkaa osan kärkiä itse (täyttökisan lässähtävä ponttooni,
    `shoreView.ts`), se antaa lepomuodon `geometry.userData.rest`issä ja
    sovittaa vaihdetun muodon `userData.reshape`-kutsussa. Jos peli kallistaa
    normaaleja paletin takia (vene, `liftNormals`), oikeat normaalit ovat
    `geometry.userData.normals`issa ja Moderni valaisee niillä.
  - `Gear` lisää nimettyihin osiin sen, mitä muissa ilmeissä ei ole:
    ponttoonien tummat päälliset (`tube`, `pov-pontoon`), selkänojan (`seat`),
    kalastajan silmin vapaa pitävän käden ja kahvan (`pov-reel`) ja
    verkkotason kudoksen (`pov-net`). Kalastajan silmin tasavärisen kelan se
    vaihtaa valaistuksi.
    Uusi lisäosa on uusi sovitus `Gear`iin ja muoto `gearShapes.ts`:ään, ja
    kaikki palautetaan, kun ilme vaihtuu.
  - Pelaajan värit (`playerColorMaterial`) varjostuvat Modernissa liukuvasti
    (`uLookModern`), eivät kolmella palettisävyllä.
- **Eläimet ja veden pinnan merkit ovat Modernissa malleja pelin kuvien
  paikalla.** Peli piirtää ne edelleen itse (pikselikuva tai rengas) ja kertoo
  kuvan `userData`ssa, mitä se esittää; Moderni piirtää tilalle mallin samaan
  paikkaan ja kokoon joka ruudulla, joten liike, koko ja säännöt ovat pelin.
  - Linnut (`modern/birds.ts`, ryhmä `birds`): kuva kertoo asennon
    (`userData.bird`, `userData.grow`). Mallit ovat `modern/birdShapes.ts`:n
    taulukossa `BIRDS` (mitat ja värit lajeittain, uiva ja lentävä muoto,
    siivet lyövät asennon `flap`-vaiheen mukaan). Uusi laji on rivi siihen.
  - Nostettava kala ja haavi (`modern/landing.ts`, ryhmä `landing`): kuva
    kertoo lajin ja asennon (`userData.fish`). Kalan malli (`fishShape`)
    lasketaan samoista lajin tiedoista kuin pikselikuva (`fishLook`,
    `fishOutline`, `ui/fishArt.ts`), joten uusi laji tai muutettu muoto näkyy
    molemmissa. Haavi (`landing-net`) saa kehän, pussin ja varren.
  - Roiskerenkaat (`splash-rings`, `userData.shape = 'ripple'`) ovat väreitä,
    jotka haalistuvat renkaan iän (`userData.life`) mukana, ja vieheen merkki
    (`lure-marker`) on hiottu timantti tilan värissä (`modern/marks.ts`).
    Läpikuultava merkki ei kirjoita alfakanavaan (usvan tiheys). Tasaväriset
    renkaat ja ympyrät (tähtäin, oman paikan merkki) pyöristää `Softener`.
- **Sääilmiöt ovat Modernissa pelin omia osia pehmeinä**
  (`modern/weatherLook.ts`). Peli piirtää sateen, salaman, trombin ja ison
  aallon edelleen itse ja nimeää osansa; Moderni piilottaa pelin pinnan
  (`material.visible`, jolloin pelin oma näkyvyys kertoo yhä välkkeen ja
  sateen määrän) ja piirtää tilalle omansa samaan paikkaan. Paikka, ajoitus,
  välke ja säännöt ovat pelin. Uusi sääilmiö nimeää osansa ja saa oman
  luokkansa `WeatherLook`iin.
  - Sade (`rain`, `modern/rain.ts`): pisarat ovat alaspäin kirkastuvia juovia,
    ja pintaan pudonnut pisara jättää veteen pienen renkaan.
  - Salama (`lightning`: `bolt`, `bolt-halo`, `bolt-glow`, `bolt-ring`,
    `modern/bolts.ts`): ohut valkoinen ydin, sen ympärillä sinertävä hehku,
    iskukohdassa pehmeä valopallo ja shokkiaaltona kaksi ohutta rengasta, jotka
    haalistuvat renkaan iän (`userData.life`) mukana. Kaukainen salama
    (`userData.far`) hehkuu heikommin. Koko kuvan välähdys tulee edelleen
    sävytyksestä.
  - Trombi (`spouts`: `spout-funnel`, `spout-spray`, `spout-streaks`,
    `modern/spouts.ts`): sileä, kiertyvä pilvipatsas ja juurella roiskekumpu;
    ylhäältä himmeä pyörre, joka ei peitä järveä. Mitat ovat pelin
    (`SPOUT_FUNNEL`).
  - Iso aalto (`bigWave-crest`, `modern/swells.ts`): vaahtopätkien tilalla
    vyöryy maininki, jonka laella on katkonainen vaahto (`BIG_WAVE_CREST`).
    Pinta on valaisematon kuten järvi. Vaahtopäät ja lähiveden harjan vaahto
    ovat vesivarjostimen Modernin haara (`world/lakeMesh.ts`): pehmeitä
    laikkuja viivojen tilalla.
  - **Läpikuultava pinta käyttää `modern/veil.ts`:n sekoituksia**, koska
    kohtauksen alfakanava on viesti jälkikäsittelylle (0 = valonlähde, muuten
    usvan tiheys) ja kaukosumu lasketaan syvyydestä: `VEIL` (läpikuultava) ja
    `GLOW` (hehku) eivät kirjoita alfaan eivätkä syvyyteen, `LIGHT` on
    valonlähde kuten taivas (alfa 0). Taivasta vasten näkyvän läpikuultavan
    muodon tiheä osa leimataan `STAMP`illa (alfa täyteen ja syvyys), muuten se
    jää sävyttämättä ja saa taivaan etäisyyden sumun. Älä käytä three.js:n
    tavallista läpinäkyvyyttä (`transparent: true` yksinään) Modernin osissa.
  - Usva, kaukosumu, vuodenajat, yö, kuu ja revontulet tulevat Moderniin
    pelin omista järjestelmistä (`MistView`, `SkyView.grade`, `SEASON_LOOKS`,
    `SCENERY_COLORS`) ilman omaa versiota. Hämärällä osassa mökkien ikkunoista
    palaa valo (`WindowLights` `modern/cottages.ts`:ssä, raja ja osuus
    `WINDOW_LIGHTS`): peli kertoo päivänvalon määrän `scene.userData.daylight`issa,
    ja valaistu lasi on valonlähde (alfa 0), joka ei valaise ympäristöään.
- **Jää on Modernissa pelin omia osia pehmeinä** (`modern/iceLook.ts`, #140).
  Peli piirtää avannot ja heikon jään edelleen itse (`ice-holes`, `weak-ice`);
  Moderni piilottaa pelin pinnan ja piirtää omansa pelin omasta
  paikkataulukosta (`instanceMatrix`), joten paikat, koot ja määrät ovat pelin.
  Avanto on pyöreä: tumma vesi, jään vaalea reuna ja sohjo, joka häipyy
  lumeen. Heikko jää on märkä laikku, joka sulautuu reunaltaan mutta peittää
  vahvasti vaaran reunaan asti. Pinnat ovat läpikuultavia (`VEIL`) ja
  valaisemattomia kuten jää itse. Kalastajan silmin vapaa pitää rukkanen
  (`Gear`, `mittenShape`): peli kertoo värin `pov-reel`in `userData.glove`ssa
  (`PovRod.setGlove`, pelaajan räpylöiden väri). Pilkkivavassa on oma kahva
  (`userData.ownGrip`), joten virvelin kahvaa ei piirretä, ja pelin oma
  laatikkokäsi (`pov-hand`) piilotetaan pinnastaan (#899). Uusi jään merkki
  nimeää osansa ja saa muotonsa `IceLook`iin.
- **Sivun latausnäkymä on Modernissa samaa lautaseinää** (`modern/boot.css`,
  `modern/bootArt.ts`): kun tallennettu ilme on Moderni, sivun alun koodi
  antaa latausnäkymälle luokan `boot-modern` jo ennen pelin koodia, ja
  pikselikuvan tilalla on sama hauki-kohtaus sileänä vektorikuvana. Näkymä pysyy, kunnes Moderni on ladattu ja
  piirretty, joten Retro ei välähdä välissä. Koska näkymä näkyy ennen
  teemaa, `vite.config.ts` upottaa `boot.css`:n index.html:ään: seinän värit,
  laudoitus ja kehys (`--wall-planks`, `--wall-frame`) ovat siinä yhdessä
  paikassa, ja teema käyttää samoja muuttujia. Valikon latausanimaatio (`ui/loader.ts`: ennätykset, liittyminen) ottaa saman sileän hauen sivun latausnäkymästä, ja `boot.css` näyttää sen luokan `look-modern` alla pikselikuvan tilalla. Muilla ilmeillä latausnäkymä on ennallaan.
- **Modernin teema** (`modern/theme.css`) vaihtaa käyttöliittymän värit
  `style.css`:n `--c-`-muuttujilla ja kirjasimet luokan `.look-modern` alla.
  Uusi valikon tai HUDin osa käyttää näitä muuttujia eikä kirjoita värejä
  itse, jolloin se saa teeman ilman omaa sääntöä. Teema asettaa myös pelin
  fontin (`--font`) tekstifontikseen, ja ympyrävalikot ovat paperilohkoja
  musteen värisessä kehässä. Tekstifontin numerot ovat tasakorkuisia ja
  tasalevyisiä (`font-variant-numeric: lining-nums tabular-nums`, #745), jotta
  luvut ovat samalla viivalla ja allekkain.
  HUDin teksti on Modernissa ilman varjoa, koska se on paneelin sisällä:
  paneelin ulkopuolelle jäävä teksti (mittarin nimi) saa teemassa tumman
  reunuksen, ja uusi ilmoitusalueen kortti lisätään teeman paneelilistaan (#732).
  Valikon paneeli on mökin tumma lautaseinä puukehyksessä (Luukan valinta,
  #726): teksti on vaaleaa (`--wall-text`), ja napit ja kentät ovat
  paperilappuja. Laudoitus pysyy paikallaan sisällön vieriessä, ja paneelin
  reunaan tarttuva rivi (alanapit, ohjeiden osiot) on samaa laudoitusta ja
  rajautuu häivytyksellä, ei laatikkona. Abstraktia taustakuviota
  (korkeuskäyrät) ei käytetä: Luuka ei ymmärtänyt sitä.
  Värillinen nappi (`primary`, `selected`) pysyy värillisenä osoittimen alla.
- **Sisäinen tarkkuus on kummassakin ilmeessä sama** (`RetroRenderer.resolution`):
  kamerat, zoomitasot, merkkien koot ja HUDin mitta lasketaan siitä, joten
  näkyvä alue ei riipu ilmeestä. Terävä piirtää jokaisen sisäisen pikselin
  `scale` × `scale` kuvapisteenä (`renderSize`). Älä laske mitään näkymän
  osaa piirron tarkkuudesta.
- **Kameran liike on Terävässä ja Modernissa portaaton** (`cameraAngles`,
  `game/povCamera.ts`). Retrossa kameran suunta, nyökkäys ja kallistus
  porrastetaan sisäisiin pikseleihin, koska kiertyvä pikselikuva välkkyy.
  Näytön tarkkuudella sisäinen pikseli on monta kuvapistettä, ja porrastettuna
  aallokon keinunta nyki horisonttia. Uusi kameran tai kuvan liike porrastetaan
  vain Retrossa. Sama koskee ylhäältä katsovaa kameraa
  (`TopDownCamera.apply`): Retrossa se on sisäisen pikselin rajalla, muissa
  ilmeissä se liukuu portaatta.
- **Piirto liukuu kiinteiden askelten välillä.** Peli etenee 60 askelta
  sekunnissa (`FIXED_DT`), ja näyttö voi piirtää tiheämmin. `Game.render(alpha)`
  piirtää siksi edellisen ja nykyisen askeleen väliltä: kalastajan paikka ja
  suunta, ylhäältä katsova kamera (`TopDownCamera.apply(alpha)`), takaa-näkymän
  kierto (`ChaseOrbit.viewAt`) ja aallokon keinunta (`WeatherController.rockAt`).
  Uusi askeleessa laskettu arvo, joka liikuttaa kameraa tai koko kuvaa,
  säilyttää edellisen askeleen arvon ja piirretään samoin. Ilman tätä kuva
  nykii 120 ja 144 Hz:n näytöillä, vaikka ruutunopeus on korkea. Pysäytetty
  kisa piirretään viimeisen askeleen tilassa (`stepping`, `main.ts`).
- Ilmeestä riippuva varjostin lukee `LOOK_UNIFORMS`-arvot (`uLookSharp`,
  `uLookDetail`, `uLookModern`) eikä tee omaa kopiota materiaalista:
  esimerkkeinä pohjan syvyyssävyt (`world/depthShade.ts`, Terävällä omat
  sävyt, koska paletti ei pyöristä vihertävää siniseksi) ja kimalluksen rivit
  (`gl_FragCoord` jaetaan `uLookDetail`illa). `uLookSharp` on 1 myös
  Modernissa; `smoothLook(look)` kertoo saman koodille. Modernin vesi on
  saman vesivarjostimen haara (`world/lakeMesh.ts`): tasainen sinivihreä pinta
  ilman viivakuviota, väreet kulkevat vain tuulen mukana (`uDrift`), syvyyden
  sävy liukuu portaitta ja ylhäältä näkyvät syvyyskäyrät (`MODERN_DEPTH`).
  Sama väri on ylhäältä ja kalastajan silmin.
- Sävytys, usva ja kaukosumu tulevat Terävälläkin samasta sävytyksestä
  (`SkyView.grade`); reunanpehmennys tehdään valmiille kuvalle sen jälkeen.
  Viivat (siima, vapa, tähtäin, sade) piirretään Terävällä sisäisen pikselin
  levyisiksi (`thickenLines`), joten uusi viiva ei tarvitse omaa paksunnosta.
  Viiva, joka on mallin keskilinja ja pitää sen näkyvissä kaukaa (muiden
  pelaajien vapa, `userData.hairline`), jää järven tasolta katsottaessa
  kuvapisteen levyiseksi: paksunnettuna kaukainen vapa oli käsivarren paksuinen.
- **Pikselikuvista on Terävälle sileät versiot samasta piirroksesta**
  (`engine/smoothPixels.ts`): kuva piirretään kerran pikseleinä, ja Terävä
  tekee siitä nelinkertaisen tarkkuuden version, jossa portaat ovat sileitä
  eikä värejä sekoiteta. Järven kuvat (`pixelTexture`: linnut, vieheen
  merkki, nostettava kala) ja käyttöliittymän kuvat (`ui/lookArt.ts`:
  `paintPixels`, `lookArt`; kalat, vieheet, käsimerkit, palkinnot ja
  kulkupelin esikatselu) vaihtuvat ilmeen mukana itsestään
  (`activeLook`, `onLookChange`). Uusi pikselikuva käyttää näitä eikä piirrä
  omaa kangasta tai tekstuuria, eikä Terävälle tehdä rinnakkaista taidetta.
  Laskemalla piirretty kuva (vieheen timantti, `diamondPixels`) voi antaa
  `pixelTexture`lle saman muodon suoraan tarkempana. Maiseman tekstuurit
  (puiden lehvästö) ovat kummassakin ilmeessä samat.
- **Modernissa laskemalla piirretty käyttöliittymän kuva piirretään suoraan
  tarkkana.** Vieheiden ja kalojen kuvat (`lurePixels`, `fishPixels`) ovat
  muotofunktioita, joten ne antavat `paintPixels(canvas, px, fine)`-kutsulle
  saman kuvan nelinkertaisella tarkkuudella (`detail`): muoto, kuviot ja
  värit ovat samat, mutta reunat ovat sileitä ja ääriviiva ohuempi
  (`fineOutline`, `outlinePixels`). Käsin pikseleinä piirretyt kuvat
  (käsimerkit, palkinnot) jäävät sileiksi versioiksi kuten Terävällä. Uusi
  laskettu kuva antaa tarkan version samasta funktiosta, ei toista piirrosta.
- **Fontti vaihtuu ilmeen mukana** CSS-muuttujalla `--font`: Retrossa VT323,
  Terävällä Lunki Silea, joka on sama fontti portaat vinoviivoiksi suoristettuna
  (`scripts/fontti/sileafontti.py`, `src/assets/lunki-silea.woff2`). Fontti on
  kulmikas: mitään ei pyöristetä, viivojen päät ja risteykset ovat teräviä
  kulmia ja kaaret monikulmioita, kuten Terävän pikselikuvissa. Merkkien
  leveydet ovat samat, joten asettelu ei muutu. Uusi tyyli käyttää
  `font-family: var(--font)` ja kankaalle piirrettävä teksti `uiFont(px)`
  (`ui/lookArt.ts`), ei fontin nimeä. Modernissa kumpikin on teeman
  tekstifontti (`MODERN_FONT`), joka on leveämpi: kankaan teksti piirretään
  siksi hieman pienempänä, ja uusi tekstirivi mitoitetaan niin, että se
  mahtuu myös sillä.
- **Sarakkeisiin tasattu rivi käyttää `ui/columns.ts`:ää** (#730). Välilyönneillä
  tasattu teksti (`padEnd`, `padStart`) on kohdakkain vain tasalevyisellä
  fontilla, eikä Modernin tekstifontti ole sellainen. Rivi annetaan tasattuine
  osineen (`AlignedLine`), ja `lineNodes` käärii osat `.col`-sarakkeiksi, joiden
  leveys on osan pituus merkkeinä. Näin tehdään HUDin tulostaulu
  (`scoreboardRows`) ja tulossivun rivit; uusi tasattu lista tekee samoin eikä
  luota fontin leveyteen. Tulossivun lista on taulukko (#734): otsikkorivi
  (`results-head`) tehdään samoista sarakkeista kuin rivit, ja joka toinen
  rivi on tummempi (`--c-well`).
- **HUDin pienet näytöt** (kaikuluotain, vieheluotain, perhoheiton sivukuva)
  ottavat piirtopintansa `panelContext`illa (`ui/sonarArt.ts`): mitat ovat
  aina sisäisiä pikseleitä, ja Terävällä kankaassa on neljä kuvapistettä
  pikseliä kohden. Terävän kuva piirretään muotoina samoista tiedoista
  (pohja kaarena, kasvit varsina, kivet kumpuina, kalat kaarina); uusi
  rakenne tai näyttö käyttää näitä eikä omaa kangaskokoa. Värit kysytään
  `sonarColors()`-kutsulla: Modernissa vesi on järven sinivihreää, kaiut ja
  pohjan lajit ovat samat. Järvikartta tekee Terävälle sileän version samasta
  piirroksesta (`smoothPixels`).
- **Punnituskortti on ilmeen näköinen** (`ui/weighCard.ts`, taulukko
  `CARD_LOOKS`): Retrossa pikselikuva pelin paletilla (`anglerScene`),
  Terävällä sama kohtaus muotoina näytön tarkkuudella tasavärein ja Modernissa
  maalattuna (liukuvärit, hehku, kaukainen metsä, läpikuultava vesi) mökin
  lautaseinällä paperilapun kera (`ui/weighScene.ts`, `SCENE_LOOKS`).
  Asettelu (kalastaja, kala ja otteet) on kaikissa sama (`sceneLayout`), ja kala
  on lajin oma kuva laskettuna tarkkana (`fishPixels`). Kalastaja ja kulkupeli
  ovat yksi muotoluettelo (`figureShapes`, `ui/weighFigure.ts`), jonka Retro
  piirtää pikseleinä (`rasterizeShape`) ja muut kankaalle: renkaassa taso
  reisien päällä, polvet, sääret ja räpylät veden alla, paidan värinen hattu
  leukanaruineen, ja veneessä (`WeighCardInfo.craft`, ennätyksissä
  `RecordEntry.craft`) kylki renkaan värillä ja airo. Kortti käyttää kaikkia
  pelaajan värejä (rengas tai veneen kylki, räpylät, paita ja hattu, siima);
  uusi kortin osa lisätään samaan luetteloon. Lajin nimi ja paino ovat
  Modernissa teeman otsikkofontilla (`titleFont`). Uusi ilme on uusi rivi
  `CARD_LOOKS`iin, ja kortti piirtyy uudelleen ilmeen vaihtuessa (`lookArt`).
  Pystypuhelimella kortti on pystymuodossa, kuva ylhäällä ja tiedot alla
  (`preferredCardShape`, `cardGeometry`, #868), ja sama kuva tallennetaan ja
  jaetaan; uusi kortin osa sijoitetaan paneelin (`panel`) mukaan. Järvikartan värit kysytään `mapColors()`-kutsulla
  (`ui/mapColors.ts`): Modernissa kartta näyttää järven sellaisena kuin se on
  kisassa ylhäältä kesäpäivänä (#752: tumma sinivihreä vesi, vaalea matala
  ranta, vihreä maa, rannan puut latvuksina `planVegetation`in paikoilla ja
  vaaleat tekstit tummalla reunuksella), ja uusi kartan
  merkki tai teksti ottaa värinsä sieltä eikä kirjoita sitä itse.
- **Ilme ja laatu vaihtuvat vain pelaajan valinnasta.** Peli ei mittaa
  ruutunopeutta eikä kevennä laatua tai vaihda ilmettä itse (automaatti
  poistettiin: se vaihtoi ilmeen myös välilehteä vaihdettaessa). Hitaalla
  laitteella pelaaja valitsee kevyemmän ilmeen Asetuksista.
- Selaintestit ajetaan Retrolla: automaation ohjaama selain
  (`navigator.webdriver`) saa oletukseksi Retron, ja `e2e/ilme.spec.ts`
  vaihtaa ilmeen ja aloittaa kisan.

### Vuodenaika (#427)

Koodi: `packages/shared/src/weather/season.ts`, asiakkaalla
`game/skyView.ts` (`SEASON_LOOKS`) ja `world/seasonColors.ts`.

- Kisan kausi on asetus `season` (Kevät 5.5., Kesä 1.7., Syksy 1.10. ja
  Talvi 15.2., joka on jääkausi: ks. Talvi ja pilkki). `SEASONS`
  päättää kisapäivän auringon radan, vuorokaudenaikojen alkamisajat ja veden
  lämmön, ja `seasonOf(settings)` antaa kauden (puuttuva on kesä).
- Kauden ilme tulee samoista järjestelmistä kuin muukin: taivas ja valo
  `SEASON_LOOKS`-hetkistä yhteen sävytykseen, maiseman värit
  `SEASON_COLORS`-taulukosta. Jaettu maailma
  (`staticWorldFor(map, season)`) rakennetaan kerran kautta kohden.
- Revontulet ovat taivaankuvun osa (`uAurora`): `auroraFor(seed, season)`
  arpoo ne kisan siemenestä keväälle ja syksylle (`AURORA`), ja ne näkyvät
  tähtien tavoin vain pimeällä ja kirkkaalla taivaalla.
- Kuun vaihe arvotaan samoin siemenestä (`moonPhaseFor`), ja `moonAt`
  laskee kuun paikan vaiheen mukaan. Vajaa kuu hehkuu ja kimaltaa vähemmän
  (`moonIllumination`). Tähtitaivas kiertyy taivaannavan ympäri pelikellon
  mukana (`starTurn`).
- Uusi kaudesta riippuva asia lukee kauden näistä eikä tee omia
  päivämäärätarkistuksia.

### Talvi ja pilkki (#140)

Koodi: `packages/shared/src/fishing/ice.ts`, `physics/sled.ts`, pilkki
`fishing/gear.ts`:ssä (`ICE_LURES`, `ICE_ROD`) ja `fishing/fishing.ts`:ssä
(`stepIce`). Talvi on kausi muiden joukossa: kun kausi on jäällinen
(`hasIce(season)`), samat järjestelmät vaihtavat sisältönsä, eikä talvelle
tehdä omaa pelitilaa.

- **Kulkupeli on potkukelkka kaikilla** (`craftFor(craft, season)`): sama
  `stepTube` kelkan vakioilla (`SLED_PHYSICS`: kulkee menosuuntaan, jalakset
  pitävät sivuttain, vastapotku jarruttaa, pysähtyy kokonaan). Koodi, joka
  tarvitsee kulkupelin fysiikan tai törmäysmuodon, kysyy sen `craftFor`illa
  eikä `CRAFTS`-taulukosta.
- **Kalastustapa on pilkki** (`Method` `'ice'`, `seasonTackle(tackle, season)`):
  pelaajan avovesivarusteet säilyvät, ja jäällä käytössä ovat pilkki
  (`Tackle.iceLure`), siima ja peruke. Pilkkejä on kolme (`ICE_LURES`); uusi
  pilkki on rivi taulukkoon, kuva `ui/lureArt.ts`:ään ja nimi sanakirjaan.
  Varusteissa pilkin kuva on valintanapissa nimen yläpuolella (`choice`-kutsun
  `art`, `lureImage`, #909).
- **Avannot** (`ICE`, `drillSpot`, `holeInReach`, `drillBlock`, `stepDrill`,
  `addHole`): avanto kairataan vavan kärjen alle pysähdyksissä, kairaus vie
  aikaa ja kuntoa, ja avannot ovat kaikkien käytössä koko kisan. Kalastus saa
  avannon `FishingContext.hole`ssa; ilman avantoa pilkkiä ei voi laskea.
- **Pilkin ohjaus on kalastuksen syötteissä** (`FishingInput`): painallus
  avannolla laskee pilkin pohjan tuntumaan (`jigRest`), lyhyt painallus tai
  `twitch` nykäisee (tärpissä vastaisku), pito kelaa ylös, `cancel` kelaa
  pilkin pois ja `jigDepth` säätää syvyyttä. Kala väsytetään samalla
  `fight`-koodilla pystysuoralla siimalla ja nostetaan avannosta omalla
  painalluksella, aina käsin.
- **Kala ottaa nostelun rytmistä** (`jigAppeal`): nykäisy herättää, tauko on
  paras hetki ja pitkään paikallaan ollut pilkki kiinnostaa vain syötin
  verran. Jään alla kala ei näe kalastajaa (`LureInfo.covered`), huomaa pilkin
  lähempää (`ICE_SENSE`) ja ottaa harvemmin (`ICE_BITE`). Matalan veden
  kairaus (`drillSpook`) ja avannon alla riuhtova kala (`hookSpook`)
  hiljentävät lähikalat hetkeksi, joten hyvä avanto ehtyy ja kalaa etsitään
  kairaamalla. Lajien talvi on `SeasonHabit`eissa kuten muutkin kaudet.
- **Talven sää** tulee samasta suunnitelmasta (`SEASON_WEATHER.winter`):
  ukkosta, salamoita ja isoja aaltoja ei ole, sade on lumisadetta ja myrsky
  lumimyrsky. Tuuli ja myrsky eivät vaikuta kaloihin jään alla.
- **Lumisade on pelin sade** (`WeatherView.snow`, `SNOW`): samat viivat
  (`rain`, `userData.snow`) piirretään hiutaleina, jotka putoavat hitaasti,
  pysyvät paikallaan kelkan liikkuessa ja venyvät tuulessa lyhyiksi viiruiksi.
  Taivas menee lumisateessa umpipilveen ja vaihtuu pyryn harmaaseen, ja näkyvyys
  lyhenee samasta sävytyksestä (`SkyView.snow`, `SNOW_SKY`): lumimyrskyssä
  vastaranta katoaa. Pyryn harmaan kirkkaus tulee kaukosumun sävystä
  (`snowSkyColor`, #888), koska taivas ohittaa kuvan sävytyksen: kiinteä vaalea
  väri oli yöllä päivänvaalea. Säärivi ja sään vaihdon ilmoitus sanovat Lumisade ja
  Lumimyrsky (`skyName(sky, season)`). Jyrinää, ukkosvaroitusta ja rintaman
  salamoita ei jäällä ole. Modernissa hiutaleet ovat sateen juovien haara
  (`modern/rain.ts`, `FLAKE`) ilman renkaita.
- **Jään vaarat** (`weather/iceHazards.ts`, kuva `game/iceHazardsView.ts`)
  ovat talven kaatuminen: jäihin pudonnut saa saman rangaistuksen kuin
  kaatunut (`capsizePenalty`, `onCapsize('ice')`), ja sääntö näkyy talvella
  nimellä Jäihin putoaminen.
  - Heikko jää (`planWeakIce`, `WEAK_ICE`) arvotaan kisan siemenestä ja sään
    tasosta rantojen lähelle; Aina tyyni -säällä sitä ei ole. Kohta on tumma,
    märkä laikku, jää ritisee lähestyessä (`iceCreak`), ja jää pettää vain,
    kun laikulle ajetaan sen ulkopuolelta (`iceBreak`).
  - Railot (`planCracks`, `ICE_CRACK`) kuuluvat sään tasoille Paljon ja Kaaos:
    jää paukahtaa (`iceBoom`), ilmoitus kertoo suunnan ja railo repeää
    varoitusajan päästä kalastajan lähelle (`openCrack`, paikka ratkeaa
    paukkuhetkellä kuten salaman), etenee ja jäätyy umpeen noin minuutissa.
    Lähin railo on kompassinauhassa (`CompassMark.kind` `'crack'`).
  - Pudonnut kömpii ylös kantavalle jäälle aukon viereen (`ICE_BREAK.out`), ja
    aukko jää hetkeksi näkyviin (`IceHazardsView.addPlunge`). Realistisella
    tekstivaroituksia ei näytetä, mutta laikku, ritinä ja paukku ovat samat.
  - Uusi jään vaara on uusi syy `iceBreak`iin ja osa `IceHazardsView`hin, ei
    oma rangaistus tai osoitin. Yksinpelissä vaarat laskee selain; moninpelissä
    ne ratkaisee palvelin samalla koodilla.
- **Talven äänet** ovat äänikartan rivejä (`sledKick`, `drillTurn`,
  `holeDone`, `jigDrop`, `iceCreak`, `iceFell`, `iceBoom`). Jäällä ei kuulu
  sateen ropinaa, laululintuja eikä kuikkia (`audio/ambience.ts`).
- Saalistahti tarkistetaan simulaatiolla `iceAngler.test.ts`
  (`simulateIceAngler`), kun pilkkien, lajien tai vaikeustasojen arvoja
  muutetaan.
- **Kisassa jään osa on `IceController`** (`game/iceController.ts`): kisan
  avannot, kairaus ja kalastajan asento (seisoo jalaksilla, kairaa kelkan
  edessä, istuu pilkillä). Iso nappi on yksi tilannenappi kuten muillakin
  tavoilla (`contextActions`, toiminnot `drill`, `jigDrop`, `jig`): liikkeessä
  painettuna se jarruttaa kelkan ensin pysähdyksiin (`CraftHost.iceHold`) ja
  kairaa sitten samalla painalluksella. Kun kala on kiinni, nappi on KELAA
  kuten virvelillä, koska sitä pidetään pohjassa (#889). Kairauksen
  edistyminen on tilanneohjeen palkki, ei oma laatikko. Kosketusnappi, jonka
  nimi ei jäällä pidä paikkaansa, saa toimintokarttaan jään nimen ja vihjeen
  (`iceTouch`, `iceTitle`, `setIceTackle`: VIEHE on PILKKI, #893), jolloin
  ohjetekstit sanovat saman. Tilapaneelissa ei ole pilkin syvyyden rivejä,
  ennen kuin pilkki on laskettu.
- **Pilkkiopastus on opastuksen askelia** (`game/guide.ts`, `GuideView.ice`):
  kairaa avanto, laske pilkki, nostele (nykäisy ja tauko), vastaisku ja väsytys,
  ja ensimmäisen pilkkikalan jälkeen vinkki uuden avannon kairaamisesta.
  Askeleet ovat omiaan (`iceDrill`…`iceCatch`), joten avovedellä kalan saanut
  saa ne silti. `IceController.hint` kertoo vain kesken olevan kairauksen;
  uusi jäällä opastettava asia on askel opastukseen, ei jään oma ohje.
- **Kisan alku on talvella jäältä tai yhteislähtö rannasta** (`settings.inflate`
  jäällisessä kisassa, `launchName`): yhteislähdössä kelkat ovat rivissä jäällä
  rantaviivan edessä keula järvelle (`sledRow`, `fullSledRow`, `SLED_ROW`,
  `physics/shore.ts`; sama rivin haku kuin täyttökisassa, `shoreRow`). Botit
  ovat rivissä mukana ja potkivat siitä ensin kalapaikalle
  (`BotOptions.lineStart`). Yksinpelissä rivin laskee selain (`Game.startRow`).
- **Talven kalastaja on sama hahmo** (`game/sledFigure.ts`): `setSledFigure`
  piilottaa renkaan osat ja lisää kelkan, kairan ja talvivaatteet, ja
  `poseSled` asettaa asennon. Pelaajan värit siirtyvät: renkaan väri on
  kelkan, räpylöiden saappaiden ja rukkasten ja paidan pilkkihaalarin ja
  karvalakin. Kalastajan silmin piirretään sama hahmo ilman ylävartaloa
  (`showSledBody`), joten kelkka, kaira ja avanto ovat samat joka näkymässä,
  ja omat jalat näkyvät jalaksilla ja istuessa kuten renkaassa sääret ja
  räpylät (#903).
  Uusi talven varuste lisätään tähän hahmoon eikä omaksi mallikseen.
- **Pilkkivapa on puolavapa** (#899, `game/iceRodModel.ts`): lyhyt
  korkkikahva, kyljellä pyörivä puola, lyhyt aihio ja taipuva kärkilanka,
  jonka päässä on merkkihelmi. Sama malli (`buildIceRod`, mitat
  `ICE_ROD_MODEL`) piirretään kalastajan silmin (`PovRod`, `style.ice`) ja
  kalastajan kädessä (`createRod`, `setRodKind`: osat `rod-ice` ja
  `rod-bead`), kummassakin hieman luonnollista isompana, jotta sen erottaa.
  Puolan runko on kaikilla vihreä (`ROD_COLOR.iceSpool`), ja pelaajan siiman
  väri näkyy puolalla laippojen välistä ja kyljen rei'istä. Kalastajan silmin
  vapaa pitää rukkanen ja hiha kaikissa ilmeissä (`pov-hand`: räpylöiden ja
  paidan väri, `PovRod.setGlove`). Säännöt eivät muuttuneet: kärki on avannon
  yllä (`ICE_ROD.reach`, `tipHeight`). Kuvake (`iceRod`, `ui/lureArt.ts`),
  punnituskortti (`sledShapes`) ja värien esikatselu piirtävät saman vavan
  paletin väreillä. Pilkkivavan uusi osa lisätään malliin, ei näkymiin erikseen.
- **Jää on vesivarjostimen haara** (`uIce`, `world/lakeMesh.ts`): lumi, kinokset
  ja paljaan jään laikut samassa pinnassa, ilman aaltoja ja kimallusta.
  Retrossa lumi ottaa valosta vain kirkkauden, koska lämmin valo pyöristyisi
  paletissa hiekan väriin. Avannot piirtää `game/iceHolesView.ts` yhdellä
  piirtokutsulla, ja ylhäältä avanto on vähintään muutaman kuvapisteen
  kokoinen kuten vieheen merkki. Jää on läpinäkymätön: veden pinnan alle
  piirrettävät osat (pohjan kivet, kasvit ja uppopuut, kalan varjo ja merkit)
  ovat jäällisessä kisassa piilossa (#887). Yön sävytys on tehty tummalle
  vedelle, ja valkoinen hanki ottaisi siitä koko sinisen: talviyöllä on oma,
  harmaampi kuutamon sävynsä (`WINTER_NIGHT`, `game/skyView.ts`, #892).
  Modernissa puiden ylöspäin osoittavat pinnat saavat lumen värin
  (`SceneryColors.treeSnow`, `TREE_SNOW`, `modern/trees.ts`, #891); uusi
  latvuksen osa maalataan saman `snowy`-kutsun läpi.
- **Avannon näyttö on vieheluotain** (`LureSonarFrame.jig`): poikkileikkaus
  on avannon kohdalta, avanto keskellä. Avut ovat tasoittain
  (`HudPresenter.holeFish`): helpolla näkyvät avannon lähellä olevat kalat,
  normaalilla vain pilkistä kiinnostuneet ja realistisella pohja ja pilkki.
  Kala nousee avannosta pää edellä (`LandingView.update(…, hole)`), ja
  nostossa se asettuu kyljelleen poikittain jäälle avannon viereen
  (`LandingView.start(…, ice)`): pilkkivavan kärki on matalalla, joten
  siimassa roikkuva kala olisi kärjen yläpuolella. Nostetut kalat jäävät
  makaamaan riviin kalastajan vasemmalle puolelle (`ICE_PILE`, `pileSpot`,
  #913, #937), uusin edessä ja vanhemmat kelkan suuntaisesti taaksepäin, jotta
  avanto ja pilkin siima jäävät vapaiksi ja takaa kalat näkyvät; kaikkien
  kalastajien omat samalla `LandingView`llä, ja rivi tyhjenee, kun kalastaja
  lähtee avannolta (hän otti kalat mukaansa). Rivin kala on oma
  `landing`-ryhmänsä, joten Moderni piirtää siitä mallin. Pilkin
  merkki pysyy avannolla myös väsytyksessä: kala riuhtoo jään alla
  näkymättömissä.
- **Moninpelissä jään säännöt ratkaisee palvelin samalla koodilla**
  (protokolla 20, `ICE_PROTOCOL`, [moninpeli.md](moninpeli.md)). Kairaus on
  jaettu tilakone `stepDriller` (`fishing/ice.ts`), jota ajavat selain
  (`IceController`) ja palvelin (`stepSims`); iso nappi kulkee syötteen
  bitissä `main`. Avannot ovat huoneen tilassa (`LunkiState.holes`) ja
  kaikkien käytössä: selain näyttää palvelimen avannot ja oman juuri
  valmistuneen, kunnes palvelin kuittaa sen (`IceController.syncHoles`).
  Heikon jään ja railot ratkaisee palvelin (`ServerMsg.crack`,
  `ServerMsg.iceFall`). Siimat eivät sotkeudu jäällä. Uusi jään sääntö
  lisätään jaettuun koodiin, ei erikseen selaimeen ja palvelimelle.
- **Muiden pelaajien talvihahmo on sama hahmo** (`RemotePlayersView.poseOnIce`,
  `setSledFigure`, `poseSled`): kelkalla seisominen, kairaus
  (`PlayerState.drill`), pilkillä istuminen ja jäihin vajoaminen piirretään
  verkon tilasta, kala nousee avannosta ja väsytyksessä siima kulkee
  avannosta alas. Katsojan silmin -kuvassa on sama hahmo ilman ylävartaloa
  (`sledPoseOf`), ja tilarivi kertoo kairauksen ja pilkin vaiheen
  (`anglerState(…, ice)`: "Pilkki · kairaa 60 %").
- **Botit pilkkivät samoilla säännöillä** (`BotAngler.stepOnIce`, ks.
  Bottipelaajat): botti ajaa kelkalla paikalle, kairaa avannon samalla
  napilla kuin pelaaja ja nostelee pilkkiä. Avannot ovat yhteisiä myös
  boteille, ja botti voi pudota jäihin.
- **Kisan ympärillä talvi näkyy samoissa näkymissä** (#140), ei omissaan:
  - Punnituskortti (`cardCraft`, `ui/weighCard.ts`): jäällisen kauden kortissa
    kulkupeli on `'sled'`, jolloin sama muotoluettelo (`figureShapes`) piirtää
    kalastajan potkukelkan istuimella haalarissa ja karvalakissa, kairan
    hangessa ja pilkkivavan avannolla, ja tausta on hanki ja luminen metsä
    (`SkyLook.snow`, `WINTER_SKIES`, `SceneLook.winter`). Kaikki kolme ilmettä
    piirtävät sen samoista luetteloista kuin kesän kortin.
  - Värien esikatselu ja nimet (`drawSledPreview`, `SLED_PARTS`): talven
    kisassa Omat värit näyttää kelkan ja nimeää värit Potkukelkka, Saappaat ja
    rukkaset sekä Haalari ja karvalakki. Värit ovat samat neljä.
  - Ennätys kertoo pilkin (`RecordEntry.iceLure`): pilkki ei ole huoneen
    tilassa, joten palvelin ottaa sen varusteviestistä (`LunkiRoom.iceLures`)
    ja kirjaa tavaksi pilkin (`recordGear`). Aulan varusterivi näyttää kauden
    varusteet (`seasonTackle`), oma pilkki lähetetyistä varusteista.
  - Saaliskartta (#918, `ui/lakeMap.ts`): talvikisan kartalla järvi on jäätä
    ja hankea, ja syvyys näkyy vaaleina sävyinä (`mapColors(true)`,
    `LakeMapOptions.ice`). Kairatut avannot ovat tummia pisteitä: omat oman
    reitin värisellä reunuksella (`RaceLog.addHole`), muiden vaalealla kisan
    yhteisestä avantolistasta (`Game.raceMap`, `RaceHole`).
  - Palkinnot ja tilastot: pilkin lasku avantoon ei ole heitto
    (`RaceStats.drops`, `RaceStatsCounter.ice`), ja heittoihin perustuvat
    palkinnot laskevat yritykset (`tries`). Tulossivu sanoo talven sanoin
    (`ICE_TITLES`, `ICE_DETAILS`: Avantouimari, Ahkerin pilkkijä, Avannon
    vartija) ja jättää pois rivit, joita jäällä ei ole (`NOT_ON_ICE`). Uusi
    palkinto tai tilastorivi, joka ei päde jäällä, lisätään näihin. Talven
    omat tilastorivit ovat Kairatut avannot ja Pisin aika samalla avannolla
    (`RaceStats.holes`, `longestHole`, #919): `RaceStatsCounter.drilled` ja
    `atHole` laskevat ne pelaajalle (`IceController`) ja boteille samoin.
- **Jäällä ei ole** venettä, ankkuria, täyttökisan pumppausta, lintuja, kalan merkkejä
  eikä siimasotkuja; koodi kysyy tätä `hasIce`-kutsulla tai
  `IceController.active`ista eikä vertaa kautta itse. Vanhan palvelimen
  aulassa Talvi ei ole valittavissa (`LobbyView.canIce`), eikä vanha asiakas
  pääse talvihuoneeseen.

### Vesi (PR #339)

Koodi: `packages/client/src/world/lakeMesh.ts`.

- Vesi on tyynellä säällä lähes paikallaan ja liikkuu vain tuulen mukana
  (`uDrift`). Pintakuvio, mainingit, vaahtopäät, iso aalto ja trombin
  vaahtojuovat käyttävät samaa viivatyyliä ja samoja vaaleaa ja tummaa
  sävyä.
- Kuiva tila veden keskellä (veneen sisäpuoli) saa näkymättömän kannen
  `swellMask`-kutsulla: aaltoileva lähivesi piirretään sen jälkeen eikä näy
  pohjan läpi (#682). Älä nosta pohjaa tai litistä aaltoja aluksen kohdalta.
- **Veden alla näkyvä osa käyttää `submerge`-pintaa** (`world/submerged.ts`):
  vesi on läpinäkymätön, joten pinnan (y = 0) alla oleva osa piirretään veden
  jälkeen sen päälle hieman tummempana ja sitä läpikuultavampana, mitä syvemmällä se on
  (`SUBMERGED`, `SEE_THROUGH_DEPTH`), ja järven tasolta katsottuna se hiipuu
  pois kauempana. Syvyystesti tehdään vedenpinnan kohdalta, joten rengas ja
  muut pinnan päällä olevat kappaleet peittävät osan oikein. Näin piirretään
  kalastajan räpylät ja sääret (rengas kaikissa näkymissä, `pov-wet`) sekä
  Modernin matalan veden kivet, kasvit ja risukot (`modern/lakeBed.ts`), jotka
  ovat pohjassa oikealla syvyydellään. Retrossa paletti ei sekoita värejä, joten
  osa piirretään peittävänä omassa värissään, ja pelaajan väri on veden alla
  rampin astetta tummempi (#728). Osa kuultaa vain veteen: kappale saa
  `solidUnderwater`-kutsulla syvyytensä ennen väriä, joten toinen vedenalainen
  osa tai kappaleen oma takapuoli ei näy sen läpi. Uusi vedenalainen osa sijoitetaan
  oikeaan syvyyteen ja saa saman pinnan; älä sävytä sitä itse veden väriin,
  nosta sitä pintaan tai piirrä sitä ilman syvyystestiä.
- Paikallaan kääntyessä räpylät meloo vuorotellen (`game/turnScull.ts`): liike
  lasketaan renkaan suunnasta, joten se on sama omalla ja muiden renkaalla
  kaikissa näkymissä (`animateFins`, kalastajan silmin `finPose`).
- Uusi vesiefekti tehdään samalla viivatyylillä ja vain, jos se ei lisää
  levotonta liikettä. Hyväksytä ennen/jälkeen-kuvat tai GIFit ennen
  yhdistämistä.

### Asetukset ja valikot (PR #342)

Koodi: `packages/client/src/ui/screens.ts` (`showSettings`, `showPause`).

- **Pelaajan asetukset vain jaetussa Asetukset-näkymässä**
  (`Screens.showSettings`): Näyttö (HUD-koko, näkökenttä, ilme ja Modernin laatu, opastus), Ohjaus
  (ohjaustapa, #638), Äänet,
  Peliohjain (näkyy, kun ohjain on kytketty; myös värinä, #594) ja Kieli.
  Sama näkymä aukeaa päävalikosta ja taukovalikosta.
- Päävalikko on lyhyt: Pelaa (alavalikossa Yksinpeli ja Moninpeli),
  Varusteet, Järvikartta, Ennätykset, Ohjeet, Asetukset ja Tietoa ja palaute
  (alavalikossa Palaute sekä Tekijät ja lähteet). Uusi kohta menee
  alavalikkoon, ei päävalikon jatkoksi.
- Taukovalikko on lyhyt: Jatka, Varusteet, Asetukset, Ohjeet, Palaute,
  Lopeta kisa. Matalalla ruudulla (puhelin vaakana) napit ovat kahdessa
  sarakkeessa. Palaute on sama lomake ja jono kuin päävalikossa.
  Kisan tilanteen alla näkyvät kisan säännöt vain luettavina (`pauseRules`:
  vaikeus, sää, kausi, voittaja ja kesto); niitä ei vaihdeta kesken kisan.
  Kosketuksella tilanteen alla on koko tulostaulu (`pauseScoreboard`), koska
  se ei ole puhelimen HUDissa: sama taulu kuin työpöydällä Tab pohjassa
  (`fullScoreboard`, #771).
- Koko näyttö on pieni kuvake paneelin oikeassa yläkulmassa
  (`fullscreenButton`, `ui/fullscreen.ts`) päävalikossa ja tauolla, ei oma
  rivinsä valikossa.
- **Ohjeet** (`Screens.showManual`, sisältö `ui/manual.ts`, #401) kertovat
  mekaniikat osioittain päävalikosta ja tauolta. Ensimmäisenä aukeaa Alkuun-osio,
  joka vie ensikertalaisen samaa polkua kuin opastus (`game/guide.ts`): yksi
  nappi heittää, kelaa, iskee ja nostaa. Ohjaus täytetään
  `CONTROLS`-kartasta ja vaikeustason luvut `DIFFICULTIES`-taulukosta. Kun
  mekaniikka muuttuu, päivitä sen kuvaus samassa PR:ssä.
- Varusteet laitetaan kuntoon vain päävalikon Varusteet-näkymässä (#383).
  Yksinpelin asetuksissa ja aulassa ne näkyvät vain yhteenvetona, ja kisassa
  vieheet vaihdetaan viehepakin pikavalikosta (R) ja kalastustapa omasta
  pikavalikostaan (M). Taukovalikon Varusteet (`showPauseTackle`) vaihtaa
  kesken kisan siiman ja perukkeen (virvelin siima ja teräsperuke, perhosiima ja perhon peruke); vapa vaihdetaan vain päävalikossa. Värit ovat omana
  alanäkymänään yksinpelin asetusten ja aulan yhteenvetoriviltä.
- Aulassa voi harjoitella odottaessa (#638, `startPractice` `main.ts`:ssä):
  harjoitus on yksinpeli huoneen säännöillä ilman kelloa ja ennätyksiä, ja
  se vaihtuu kisaan, kun isäntä aloittaa. Huonetta käyttävä koodi kysyy
  kisan huoneen `raceSession()`-kutsulla, joka on harjoitellessa null.
  Harjoittelun taukovalikko (#668) on otsikolla Harjoittelu, ja kisan
  tilanteen paikalla on aulan tilanne (`pausePractice`: aulassa, valmiina,
  harjoiteltu) ja tulevan kisan säännöt; ne päivittyvät paikallaan
  (`updatePausePractice`).
- Kisan säännöt (kesto, sää, rangaistukset, lajit) kuuluvat yksinpelin
  asetuksiin ja moninpelin aulaan, eivät Asetukset-näkymään.

### Palvelin voi olla pois päältä (PR #320, #344)

Pelikone on usein kiinni. Vain moninpeli saa vaatia palvelimen.

- Jokaisella palvelinta tarvitsevalla toiminnolla on aikaraja ja toimiva
  vaihtoehto ilman palvelinta. Esimerkkejä: palaute jonoon
  (`lunki.feedback.pending`), yksinpelin saaliit jonoon ja ennätyslistalle
  myöhemmin (`net/soloQueue.ts`, `lunki.solo.pending`).
- Uusi palvelinta käyttävä toiminto saa tapauksen testiin
  `e2e/palvelin-pois.spec.ts`.
- Service worker (`src/sw/`) pitää pelin koodin laitteella, joten
  yksinpeli toimii ilman nettiä, ks. [julkaisu.md](julkaisu.md).

### Omat tiedot ja nimimerkki (#415)

Koodi: `packages/client/src/net/identity.ts`.

- Kirjautumista ei ole. Pelaajan omat tiedot (tilastot, saalispäiväkirja,
  varusteet, viehepakki, värit, kulkupeli) tallennetaan laitteelle
  nimimerkin profiiliin avaimella `profileKey('…')`. Nimimerkki asetetaan
  Pelaa-alavalikossa; uusi nimi aloittaa alusta, ja vanha tuo tiedot
  takaisin. Laitteen asetukset (HUD, äänet, kieli) eivät ole profiilissa.
- Uusi omaa edistymistä tallentava tieto lisätään `PROFILE_DATA`-listaan
  eikä omalle `lunki.`-avaimelle.
- Saalispäiväkirja (`game/journal.ts`) kirjaa omat saaliit vieheineen ja
  oloineen; viehepakki näyttää siitä saaliit ja parhaat olot.

### Pelin rakenne (#371)

Koodi: `packages/client/src/game/game.ts` ja sen osat.

- `Game` kokoaa kisan ja kutsuu osia järjestyksessä:
  - `WeatherController`: sää, valo, vesi, salamat, isot aallot ja trombit.
  - `CraftController`: rengas, vene, soutu, ankkuri ja paikanvaihto.
  - `FishingController`: heitto, kelaus, perho, tapahtumat ja saalis.
  - `HudPresenter`: mittarit, tilanneohje, tilarivi, luotaimet ja kello.
  - `NetBridge`: moninpelin viestit, muut pelaajat ja katsoja (ohjaaja
    `game/director.ts`, #564).
  - `Penalties`: jäähyt, kumossaolo ja niiden selitys.
- Uusi toiminto kuuluu siihen osaan, jota se koskee. Osat näkevät pelistä
  vain oman `…Host`-rajapintansa.
- Moninpelin erot ovat `NetBridge`-luokassa eivätkä `if (net)`-haaroina
  muualla, kun se on mahdollista.

### Bottipelaajat (#624)

Koodi: `packages/shared/src/bots/botAngler.ts`, palvelimella
`LunkiRoom` (`syncBots`, `stepBots`).

- Botti on `BotAngler`: se tuottaa samat syötteet kuin pelaaja (potkut ja
  `FishingInput`) ja kalastaa samalla `stepFishing`-koodilla omasta
  kalakannan kopiostaan. Botille ei tehdä omia oikoteitä sääntöihin: sen
  saalis kulkee saman tarkistuksen (`landCatch`) läpi kuin pelaajan.
- Moninpelissä botit ovat palvelimen pelaajia tunnisteella `bot:N`
  (`isBotId`). `PlayerState` on kenttärajalla, joten botin taito lasketaan
  tunnisteesta ja asetuksesta (`botSkillFor`), ei omasta kentästä.
- Botit ovat kisan sääntö (`settings.bots`, `settings.botLevel`) aulassa,
  eivät Asetukset-näkymässä. Ne täyttävät tyhjät paikat ja väistyvät
  liittyvän pelaajan tieltä. Botit eivät mene ennätyslistalle eivätkä
  pumppaa täyttökisassa.
- Yksinpelissä botit laskee selain (`game/soloBots.ts`, asetus
  `settings.soloBots` yksinpelin asetuksissa), koska yksinpeli toimii ilman
  palvelinta. Ne piirretään kuten muut pelaajat (`RemotePlayersView`), ja
  tulossivu on sama kuin moninpelissä (`showRaceResults`). Törmäykset ja
  siimasotkut lasketaan samoilla säännöillä kuin palvelimella
  (`collideTubes`, sotkujen kirjanpito `TangleBook` `net/tangle.ts`:ssä), ja
  oman sotkun ilmoitukset ovat yhteiset moninpelin kanssa
  (`game/tangleNotices.ts`).
- Taidot (`BOT_SKILL`) eroavat paikan valinnassa, tähtäyksessä ja kalan
  väsytyksessä. Uusi käytös on uusi kenttä taulukkoon, ja saalistahti
  tarkistetaan `botAngler.test.ts`:n simulaatiolla.
- Jäällä (#140) botti on sama `BotAngler` valinnalla `BotOptions.ice`:
  `stepOnIce` tuottaa kelkan potkut, kairan napin (`TubeInput.main`) ja pilkin
  syötteet, ja kairauksen ajaa isäntä samalla `stepDriller`illa kuin pelaajan
  (palvelin `stepSims`, yksinpeli `SoloBots.stepIce`). Botti näkee avannot,
  heikon jään ja railot aisteistaan (`BotSenses.hole`, `holes`, `cracks`,
  `BotOptions.weakIce`). Taidot eroavat nostelun rytmissä ja vastaiskussa
  (`jigBeat`, `jigReact`), kärsivällisyydessä (`jigPatience`) ja jään
  lukemisessa (`readsIce`, `minDepth`): aloittelija menee muiden avannoille
  ja voi ajaa kerran heikolle jäälle, tavallinen ja konkari kiertävät
  laikut ja väistävät repeävää railoa, ja konkari ei kairaa matalaan
  säikyttämään kaloja. Saalistahti tarkistetaan samassa testissä
  (`simulateIce`).
- Botti nostaa pintaan nousseen kalan pelaajan tahdissa (#823): kaikilla
  taidoilla vähintään noin sekunnin päästä (`landDelay`), ja haavikala odottaa
  lisäksi haavin ottamisen (`BOT.netWait`), jotta muut ja iso näyttö näkevät
  kalan pinnassa.

### Äänet (#371)

Koodi: `packages/client/src/audio/sounds.ts`.

- **Pelin tapahtumien äänet vain äänikartan `SOUNDS` kautta**
  (`sounds.play('escaped')`): kartta päättää tehosteen ja kalastajan
  repliikin. Peli ei kutsu `Sfx`-tehosteita suoraan.
- Muiden pelaajien tapahtumat soivat samoilla äänillä etäisyyden mukaan
  hiljempaa ja tummempina (`sounds.playAt`, kantama `EFFECT_RANGE`), ja muiden
  puhe kuuluu käsimerkeistä (`voiceAt`). Molemmat kuuluvat suunnastaan
  kuulijasta (`effectPan`, `Game.listener`: ruudun oikea laita ylhäältä,
  kalastajan oikea käsi POV:ssa).
- Omat tehosteet kuuluvat keskeltä. Sää kuuluu suunnastaan
  (`sounds.playFrom`: salama, iso aalto, trombi), samoin trombin pauhu ja
  kuikat; tuuli ja sade ympäröivät kuulijan.
- Miksaus on `audio/mix.ts`:ssä (#411): väylien voimakkuudet `MIX` ja väistö
  `DUCKS`. Tärkeä ääni (repliikki, isku, lähisalama) hiljentää ympäristöä ja
  musiikkia hetkeksi väylän perässä olevalla `GainNode`illa, ei
  kompressorilla. Uusi väistävä tapahtuma saa äänikarttaan `duck`-kentän.
- Onnistumisista kalastaja iloitsee: oma lajiennätys (`recordCatch`), kala
  pitkän odotuksen jälkeen (`reliefCatch`) ja kisan suurin (`raceBestCatch`)
  ratkaistaan `game/catchJoy.ts`:ssä päiväkirjasta ja kisan saaliista.
  Niissä kuuluu pelkkä repliikki; sävelmä (`fallback`) soi vain, kun
  repliikit ovat pois päältä, koska se peittäisi puheen.
- Peliohjaimen värinä (#592, `engine/rumble.ts`) lähtee samasta kartasta:
  rivin `rumble`-kenttä värähtää omassa tapahtumassa (`RUMBLES`), ja kiinni
  olevan kalan veto tulee `sounds.pull(kuorma)`-kutsusta. Peli ei kutsu
  `playEffect`ia itse. Värinä toimii vain, kun pelaaja käyttää ohjainta ja
  selain tukee sitä (Chrome, Edge); asetus on Asetusten Peliohjain-osiossa.
- Sää, linnut ja ukkonen kuuluvat vain kisassa (myös tauolla): ne kulkevat
  kisan äänten portin läpi (`Sfx.setRaceAudio`), jonka pääsilmukka avaa kisan
  ajaksi. Päävalikossa, aulassa ja tulossivulla soi vain musiikki ja nappien
  äänet. Uusi jatkuva tai viiveellä soiva kisan ääni kytketään samaan porttiin.
- Uusi ääni on uusi rivi karttaan. Väylät (tehosteet, ympäristö, musiikki,
  puhe, ukkonen) ovat `Sfx`-luokassa ja niiden voimakkuudet `MIX`-taulukossa.

### Vaikeustaso ja avut (#391)

- Ohjaustapa (#638, `game/controlStyle.ts`) on eri asia kuin vaikeustaso:
  Asetusten Ohjaus-osion valinta Yksinkertainen tai Täysi on pelaajan oma ja
  toimii kaikilla tasoilla. Yksinkertaisella yksi nappi heittää ja kelaa,
  kelaus nostaa kalan (täydellä nosto on oma painalluksensa, #395) ja
  tartuttaa myös ison kalan, kelausnopeus on 3, vieheenä on aina lippa,
  jarrua ei säädetä, perhoa ei ole ja ohje on aina lyhyt. HUD on riisuttu
  (#653, #657): tilapaneelia ja kireysmittaria ei ole (`Hud.setSimple`), luotain on kosketuksella oikeassa yläkulmassa (pystyssä sää rivittyy sen vasemmalle puolelle, #671), ilmoitukset nousevat POV:ssa heti sen alle, ja kosketuksella näkyvät vain tatti, iso
  nappi, tauko ja sen alla KAM (`TouchControls.setSimple`; zoom vain ylhäältä, KATKO
  vain kun viehe on jumissa tai siima sotkussa). Opastuksen rivit jättävät
  piilotetut napit pois (`HudPresenter.guideText`).
  Se ei muuta kalojen käytöstä eikä kisan sääntöjä, joten ennätyslistat ovat
  yhteiset. Uusi mekaniikka, jota ensikertalainen ei tarvitse, jätetään pois
  `simpleControls()`-kutsun mukaan eikä uudella vaikeustasolla. Oletustaso
  on Helppo.
- Uuden pelaajan oletukset ovat helpoimmat: ohjaustapa Yksinkertainen
  (`defaultStyle`; laite, jolla on jo saatu kala tai ohitettu opastus, jatkaa
  täydellä), taso Helppo ja kieli suomi selaimen kielestä riippumatta
  (`detectLang`; englannin saa päävalikosta ja Asetuksista). Tallennettua
  valintaa oletus ei muuta. Selaintestit valitsevat täyden ohjauksen
  (`fullControls`, `e2e/apu.ts`).
- Kalastuksen vaikeustaso (`settings.difficulty`) päättää myös näkyvät
  avut: helpolla saa olla pelimäisiä apuja, realistisella vain se, minkä
  oikeakin kalastaja näkee.
- Vieheen merkki järvellä on `game/lureMarker.ts`: tilan värinen
  pikselitimantti kaikilla tasoilla (Luuka testasi vesirajan ja vieheen
  kuvan, ja valitsi timantin). Sama merkki piirtää muiden pelaajien vieheet.
- Ongella (#570) vieheen merkin paikalla on koho (`game/floatMarker.ts`, ryhmä
  `pole-float`): silmin sivulta nähty pikselikoho, ylhäältä nuppi. Tärppi näkyy kohossa
  (näykintä nytkäyttää, vienti painaa pinnan alle), joten timanttia ei piirretä. Pitkä
  vapa vaihtuu `setRodKind`-kutsulla, ja NOSTA (`poleLift`) on sama iso nappi kuin
  kelaus; Q ja E (`floatShallower`, `floatDeeper`) säätävät kohon syvyyttä,
  kosketuksella KOHO− ja KOHO+ jarrun ja kelausnopeuden nappien paikalla (#793). Sormi
  järvellä ei nosta kohoa (`Controls.finger`): puhelimella nosto tulee vain NOSTA-napista.
  Modernissa koho on sorvattu malli (`floatShape`, `modern/marks.ts`) kuvan paikalla.
  Kun syötti on pohjassa eikä kohon syvyydellä, koho makaa kyljellään siiman
  suuntaisena (#799, `FloatInput.lie`, mallille `userData.lie`) ja nousee tärpissä
  pystyyn. Muiden ja katsojan kuvassa koho makaa samasta säännöstä (`floatLie`, #822):
  palvelin välittää kohon syvyyden varusteista (`ServerMsg.floatDepth`, myös
  liittyvälle), pohja tulee kartasta ja syötti vajoaa samaa tahtia (`sunkBait`).
  Palvelimen tilassa ei ole syöttiä eikä kohon syvyyttä, joten moninpelin kisa ottaa
  ne omista varusteista. Vieheluotain ja tilarivi sanovat ongella "Syötti" eivätkä "Viehe".
  Väsytyksessä onkivapa taipuu kevyelläkin kalalla kaarelle, NOSTA pohjassa
  pystympänä ja eniten, ja kalan syöksy (jännityksen nousu, sama kuorma kuin
  värinässä) nyökäyttää kärkeä (#800, `ROD_MOTION.pole`, `PoleNod` `game/rodMotion.ts`:ssä).
  Väsytyksen lopussa lyhyellä siimalla NOSTA nostaa vavan pystyyn (`FishingState.poleLift`,
  `POLE.uprightLine`), jolloin kärki ja kala tulevat virvelin kärjen kohdalle: kala pintautuu
  ja nostetaan renkaan edestä kuten virvelillä (#805, `poleFightTip`). Siima piirretään
  samasta kärjestä (`fishingTip`), ja vapa on pystyssä myös kuvassa (`poleUpright`).
- Tärppi näkyy merkissä kaikilla tasoilla (#440): timantti nykii siiman
  nykäysten tahdissa (`strikeTug`, silmin pinnan alle), ja jokainen nykäys
  nostaa renkaan (`STRIKE_SIGNS` `fishingView.ts`:ssä, ylhäältä
  kuvapisteinä). Näin ylhäältä voi kalastaa ilman luotaimia.
- Avut ovat tasoittain: kalan merkit (`FISH_SIGNS.difficulty`),
  vieheen pyörteet (`LURE_MARKER.signs`) ja perhoheiton merkki
  (`DIFFICULTIES[…].flyCast.marker`). Uusi apu lisätään näiden rinnalle eikä
  omaksi asetuksekseen.
- Linnut ovat näkymää (`game/birdsView.ts`, #571, #572). Kalaa pyytävät
  linnut (`game/fishBirds.ts`: lokit ja tiirat syövän ahvenparven päällä,
  kalasääski pintaveden kalan perässä) lukevat kalakantaa ja syöntijaksoja
  kuten kalojen merkit, eivätkä arvo mitään kalakantaan. Ne näkyvät kaikilla
  tasoilla, koska oikeakin kalastaja näkee ne; `FISH_BIRDS` päättää määrät
  tasoittain. Vesilinnut (`game/waterfowl.ts`) arvotaan kisan siemenestä
  kausittain ja väistävät kulkupelejä. Uusi lintu on uusi rivi näihin
  taulukoihin, kuva `game/birdArt.ts`:iin ja Modernin malli
  `modern/birdShapes.ts`:ään, ei oma järjestelmä.
- Pikselikuvat järvellä tehdään `game/pixelSprite.ts`:n tekstuureina
  (`alphaTest`, ei puoliläpinäkyvyyttä).
- Nostettavan kalan koko järvellä tulee sen pituudesta (`landedLength`,
  `game/landingView.ts`): pituus kertaa `LANDED_SCALE` (2, Luuka #776), sama kerroin joka
  kalalle ja joka näkymässä (silmin, takaa, ylhäältä), ja nostettu kala jää
  samaan paikkaan kalastajan eteen. Älä suurenna kalaa näkymän, zoomin tai
  kuvapisteiden mukaan: sama kala oli ylhäältä kolme metriä ja takaa
  mittansa kokoinen. Ylhäältä oman paikan nuoli väistyy, kun kala on pinnassa
  tai nostossa, ja kamera liukuu silloin lähimpään zoomiin ja noston jälkeen
  takaisin (`TopDownCamera.setCloseUp`, #837). Lähikuva on oma tasonsa kuten
  automaattinen loitonnus, eikä se muuta pelaajan zoomia (`zoomIndex`).
  Veneessä perän reuna peittäisi pinnassa olevan kalan silmin, joten noston
  ajaksi kalastaja nousee katsomaan perän yli (`BOAT_LAND_LEAN`, `game.ts`, #830);
  kalan paikka ei muutu.
- Muiden pelaajien ja katsojan kuvassa kalan pintaan nousu ja nosto ovat samat
  kuin kalastajalla (#813): kalastaja kertoo pintaan nousseen kalan lajin ja
  painon (`ClientMsg.surfaced`, botin palvelin), ja `RemotePlayersView`
  piirtää kalan pinnassa ja nostossa samalla `LandingView`llä saaliin
  tullessa. Nostotapa (heilautus, käsi, haavi) on `landingBy`, ja katsojan
  punnituskortti odottaa noston loppuun (`liftTime`). Uusi kalastajan oma
  animaatio näytetään muille samoin eikä omana versionaan.
- Katsojan tilarivillä on seurattavan kalastustapa, vaihe ja siiman pituus
  (`anglerState`, #814: "Onki · kala kiinni · 9,1 m"), myös lähetyksen
  alaotsikossa. Tiedot tulevat verkon yli tulevasta tilasta (`fly`, `pole`,
  `lureStage`, vieheen paikka); uusi seurattavan tieto lisätään samaan
  riviin eikä omaksi laatikokseen. Ongella rivillä on myös kohon syvyys, ja
  kun koho makaa kuvassa kyljellään, vaihe on "syötti pohjassa"
  (`RemotePlayersView.isFloatLying`, #828: "Onki · koho 4 m · syötti pohjassa · 9,2 m").

### Tekstit ja nimet

- Pelaajan näkemät tekstit vain sanakirjoissa `packages/client/src/i18n/`
  (`fi.ts` lähdekieli, `en.ts` käännös). Palvelin lähettää virhekoodeja.
- Pelaajalle näkyvä nimi on **Lunkinjärvi**. Koodi, repositorio, paketit ja
  huonekoodit (`LUNKI-4F7K`) käyttävät nimeä `lunki`.
- Kelluntarengas on U-muotoinen (edestä avoin), ei pyöreä rengas.
  Grafiikassa, kuvakkeissa ja logoissa sitä ei piirretä renkaaksi.

### Pelin fysiikka ja säännöt

Fysiikka, sää, kalakanta ja säännöt ovat `packages/shared`-paketissa, ja
asiakas ja palvelin laskevat ne samalla koodilla samasta siemenestä
([moninpeli.md](moninpeli.md), [saa.md](saa.md)). Kalakannan arvontaan
(`createFishPopulation`, `spawnFish`) ei lisätä satunnaislukukutsuja, ja uudet
lajit lisätään `SPECIES`-listan loppuun: muuten samalla siemenellä saadaan eri
kalat kuin vanhalla palvelimella. `fish.test.ts` vartioi tätä sormenjäljellä.
Vaikeustasojen saalismäärät tarkistetaan simulaatiolla `naiveAngler.test.ts`.

## Selaintestit (e2e)

CI ajaa selaintestit ohjelmistorenderöinnillä (SwiftShader, Mesa), joten
kuvat piirtyvät hitaasti ja kone voi olla kuormitettu. Testin pitää kestää
se ilman uusintaa; `retries: 1` on vain varaverkko, ja uusinnalla läpi
mennyt testi (`flaky` CI:n lokissa) on vika, joka korjataan.

- **Kisa kiinteällä siemenellä.** `startSolo` ja `soloUrl()`
  (`e2e/apu.ts`) lisäävät osoitteeseen `?seed=8`: aloituspaikka ja sää ovat
  joka kerta samat (tyyntä 18 minuuttia, avovettä selän takana). Ilman
  siementä tuulivaroitus voi peittää testin odottaman ilmoituksen, koska
  tärkeämpi ilmoitus vie vähemmän tärkeän paikan.
- **Kanvaasin kuva luetaan sivulla** (`canvasColors`), ei
  ruutukaappauksella: Chromiumin kaappaus WebGL-kuvasta kestää CI:ssä
  5–25 s.
- **Odota tilaa, älä aikaa.** Ei kiinteitä viiveitä (`waitForTimeout`)
  tilan odottamiseen; käytä `expect.poll`- ja `toHaveText`-odotuksia.
  Hidastettu verkko pidetään auki lupauksella, kunnes tarkistus on tehty.
  Hetken näkyvään tilaan reagoidaan sivulla (MutationObserver), ks. perhon
  rytmiheitto `peli.spec.ts`:ssä.
- **Palvelin on yhteinen.** Kaikki projektit, toistot ja uusinnat käyttävät
  samaa pelipalvelinta. Testin oma ennätys tehdään painavammaksi kuin listan
  kärki (`topWeight`), ettei se putoa viiden kalan listalta.
- **Modernin maisema on ohjelmistorenderöinnille liian raskas.** Koko järven
  maisema (päävalikon tausta) tai rannan puut vievät yli puoli sekuntia
  ruutua kohden, ja selain jää purkamaan piirtojonoa kymmeniksi sekunneiksi.
  Modernia käyttävä testi valitsee ilmeen kisan taukovalikosta keskeltä selkää
  (`OPEN_WATER`, `e2e/ilme.spec.ts`) eikä jää päävalikkoon Moderni päällä.
- **Raskaat testit erikseen.** Moninpelitestit avaavat useita selaimia, joten
  ne ovat oma Playwright-projektinsa `moninpeli` ja oma CI-ajonsa
  (`MULTIPLAYER` tiedostossa `playwright.config.ts`).
