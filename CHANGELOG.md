# Changelog

Everything notable that changes in Club Kit, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry says which layer it touches: the **engine** (`src/engine/`), the **kit** (`src/kit/`), or a venue.

## [Unreleased]

### Changed

- **Engine: the crowd dances like it is at a techno night.** Dancers used to roll from side to side on slow waves four beats long, each on a wave of their own, which looked like standing on a ferry. Now everyone moves to the same kick, each a few milliseconds early or late: the knees give on every beat with the feet on the floor, the head nods sharply, the bent arms pump, and the weight steps from one foot to the other. The slow turning is a third of what it was. People standing, talking or sitting only nod along. This changes every venue's dance floor.
- **Engine: a switch to turn the drag around.** The start card of every venue has a switch, above the credit, that turns both directions of a drag round: drag down to look up, drag left to look right, for people who expect to move the picture. The browser remembers it (`cw-invert` in local storage); the arrow keys are unchanged.
- **Engine: walk with the left thumb, look with the right.** On a touch screen, a thumb anywhere on the left of the screen is a joystick: the ring jumps to under it, walks while it is held and goes back when it lifts. A swipe on the right turns the view, at the same time, as on the Wienzeile tour. The ring at the bottom left still works as before. The touch hint on each venue's start card says so.
- **Engine: clubs open a third faster, with a loading bar that tells the truth.** Measured as a first visit to the production build in a fresh Chrome on a laptop at Balanced, old and new builds taking turns, on a busy machine (median of five): Berghain 6.7 s to 4.7 s, Ministry of Sound 6.6 s to 4.5 s, Flex 5.2 s to 3.4 s, and the longest moment the page stands still about halved (Berghain 3.7 s to 2.6 s, Ministry of Sound 1.9 s to 1.0 s, Flex 2.1 s to 1.2 s). The pictures are the same: every viewpoint of the three clubs rendered before and after differs by at most a few levels in 255. What changed:
  - The black-picture check no longer draws the first viewpoint straight to the screen when the post-processed frame is plainly not black. That direct frame needs dozens of shader programs of its own, built on the spot, and was the longest freeze of the start. A dark frame (night, a broken phone) is still compared as before.
  - Shader logs are read back only in development and with `?debug=1`: a round trip to the graphics process for every program.
  - Relief (normal maps) is worked out in a worker after the club opens (`engine/relief.ts`, `reliefLater`), on Berghain and Flex. Ministry of Sound keeps `relief`, since it hands its normal maps on as clones.
  - Grain is blended into pixels and drawn once (`engine/paint.ts`, `speckLayer`) instead of one `fillRect` with a new colour string per speck, in the engine's materials and in the Ministry of Sound and Flex textures.
  - Textures go to the graphics card a few at a time before the first frame, instead of all in one go.
  - The loading bar (`engine/loading.ts`) gives each stage its share of the time it really takes, from the venue's `loadCosts` in its plan, glides through long stages on the compositor so it keeps moving while the page is busy, shows a percentage, and creeps through the first few per cent while the script downloads. `buildWorld`'s step now takes a stage key and the words to show.
- **Tests: `tools/test/load.mjs`** times a cold load of any venue, stage by stage, with the longest freeze, against the production build. `--slow` is a phone screen at Lite with the CPU slowed fourfold, `--profile` lists the slowest functions.

### Fixed

- **Engine: the black-picture check is no longer fooled by the grain.** On a phone that says it can draw into half floats but cannot, the post-processing gives a black frame with only grain on it, and the check from the fix below took the grain for a picture. The start now draws the first viewpoint both ways, straight to the screen and through the chain, and drops the chain when the direct frame shows something and the chain gives less than a third of it. A phone that does not offer half floats at all now draws straight to the screen from the start (bytes clip the sky and the lights before tone mapping, and bloom and contact shadows need half floats of their own), and gets a plain ambient light in place of the room environment, whose prefiltering also draws into half floats.
- **Engine: black picture on some phones.** On a Samsung Galaxy A15 the model showed nothing but black while the sound and the controls worked. The start now checks the first frame it draws (from the first viewpoint, outside): if the post-processing gave nothing but black, the club is drawn straight to the screen instead, without bloom and grain. The post-processing buffer uses half floats only where the browser says it can draw into them, and plain bytes otherwise. `?post=0` turns post-processing off by hand, and `?debug=1` shows the graphics chip, how the picture is drawn and whether the WebGL context was lost, in the Detail button, for a screenshot from a phone.

### Added

- **Engine: the caption can be closed.** The words about a viewpoint or a room now have an X in their corner, as on the Wienzeile and Boxhagener Platz tours. On a phone the caption covers part of the view, so this lets the visitor put it away. It stays closed until the next viewpoint or room brings new words.
- **Engine: the tour.** A Tour button in the header (or T, or "Take the tour" on the start card) walks through every viewpoint of a club by itself: it flies to each, stays while its words can be read (7 to 14 seconds), looking slowly about, then flies on, round and round. Any key that moves, a drag, the wheel, the joystick or a viewpoint button takes over again. `?tour=1` starts it on load, for a screen that shows the club unattended. With reduced motion it does not look about.
- **Pages that describe themselves.** The build writes an `ai-summary` meta tag into the start page (what Clubs Worldwide is and which clubs it has) and into each venue's page (what that club is, who made the model, and that the rest of the collection and Club Kit exist). Each venue's page also gets a `description` of its own instead of the collection's.
- **Berghain: the man on the door.** A figure of his own stands beside the portal, in homage to Sven Marquardt: grey hair and beard, the left of the face tattooed, rings in the lip and the nose, all in black. He watches the queue; walk up and he turns his head to you, holds the look, nods twice and holds an arm out to the door. He takes the place of one of the three generic door staff. `doorman.ts` depends on nothing but three.js.
- **Engine: open and closed.** A time of day now says two things separately: what the light is (`night`) and whether the club is running (`open`). While a club is closed there is no music, only a faint room tone (air in the ducts, a fridge, the mains hum), no strobe, nobody there, and the fittings are switched off; the visitor can still walk everywhere. Daylight and open go together, as on Berghain's Sunday morning. The button that changes the time says so: "Daytime · closed".
- **README: what it looks like.** Screenshots of the three clubs (two of Berghain and Ministry of Sound, three of Flex) in `docs/screenshots/`, and the YouTube walkthrough of Berghain.
- **Contributing by pull request.** `CONTRIBUTING.md` says how to add a club or a component, what a new club's pull request needs, and what the license means for a contribution. Pull requests start from a template with the checks to run. `main` takes changes by pull request only.
- **Pages that read without JavaScript.** The build writes the chooser's cards into the start page, and each venue's name, city and opening line into its own page, so search engines and link previews see real text.
- **Hosting the build on a site of your own.** The build reads four optional settings: `SITE_URL` and `SHARE_IMAGE` add a canonical link and link-preview tags to the start page and to every venue's page, and `VITE_SITE_NAME` with `VITE_SITE_HOME` put a small link back to your site on the start page.
- **Start page, "Clubs Worldwide".** Opening the page without `?venue=` now lists the clubs to choose from: Berghain (Berlin), Ministry of Sound (London) and Flex (Vienna). Each card is a link, so a choice can be shared. A build made with `VITE_VENUE` still opens that venue directly.
- **Flex: the hall's bar.** The steel bar on the left of the hall, on its plinth, with crates lit blue behind it and the COCKTAILS sign in red letters and bulbs above.
- **Flex: the café, from photographs.** The bar now stands on a raised side along the canal, behind three winding concrete steps edged in red light, with red stools and blue crates. Red and black leather sofas on castors, a silver duct along the inner wall with its branch to the floor, strips of tube light on the red ceiling, and a plywood deck on scissor legs with old par cans, LED bars and the glass doors beside it.
- **Flex: outside.** The club's own logo over the door as a sign set with bulbs, an EINTRITT ticker beside the door, a railing along the water's edge, the quay walls sprayed from the quay to the street, and a wall of painted heads along the garden (invented, in the spirit of the boards that stood there).
- **Flex: toilets, cloakroom, seating.** Toilets with the wall of sweets, a cloakroom counter with coats, people sitting on the café's sofas, at its bar and at the picnic tables in the garden.
- **Kit:** `tree`, `bollard`, `lampPost`, `stool`, and `prism` (a slab over any outline, for curved steps and counters that are not square).
- **Start page: name and title.** The page is headed "Clubs Worldwide", and its HTML title is "Clubs Worldwide: Virtual Tours of Famous Nightclubs in 3D", with a description for search engines and link previews. The site is built with relative paths, so it can be served from any folder, for example `/projects/clubs/`.
- **Start page: who made each model.** Each card names the model's maker (Berghain and Flex by Nader Cserny, Ministry of Sound by Tim Huckle), and under the cards a line links to this repository: "Open source. Build your own club experience with Club Kit".
- **Credits:** the README names who made each model: Berghain and Flex by Nader Cserny, Ministry of Sound by Tim Huckle.
- **A skill for building a club**, shared by every agent that works here: `.claude/skills/build-a-club/SKILL.md`, linked from `AGENTS.md` and `CLAUDE.md`. It gives the order to work in, the kit component for each job, what makes a room look real, and how to check the result.
- **A walk test for any venue:** `tools/test/route.mjs` walks the routes in a JSON file and checks that what should stop a walker does. `tools/test/routes/flex.json` is Flex's.
- `AGENTS.md`, with the rules for working in this repository, and this changelog.

### Changed

- **Engine: the sound button is an icon.** The "Sound on" button in the header is now a round button with a speaker, crossed out while the sound is off, as on the other 3D pages of nader.io. Its label for screen readers and its tooltip say what a press will do.
- **Berghain: where Club Kit began.** The info card says that Berghain was the first club built, and that talking about it with a friend, Tim, who wanted to build Ministry of Sound, led to Club Kit, with a link to the repository.
- **Berghain on phones:** painted textures are made at half size on the Lite level, as Ministry of Sound's and Flex's already were. Texture memory on Lite falls from about 226 MB to a quarter of that.
- **Berghain: fewer draw calls.** The booth and the man on the door were built from a few hundred small parts, a draw call each. Their static parts are now merged under each moving joint, one mesh per material, and parts whose materials were set up alike count as one. On Lite, 684 draw calls on the main floor become 456, and 1,818 at the queue become 1,302. They look the same.
- **Kit: `mergeStatic`** does that merging for any figure or fitting built from many meshes, leaving alone what moves on its own.
- **A club served at an address of its own** can point its "Clubs Worldwide" link back to the start page: `data-home` on `#cw-home`.
- **A smaller first download.** The start page no longer loads the engine: it needs 2 kB of script instead of 188 kB (compressed). The engine is fetched once a club is chosen, together with that club. three.js is a file of its own, so a browser keeps it across clubs and across updates.
- **Ministry of Sound and Flex by day are closed:** silent but for the room tone, where the music used to play on in empty rooms. Berghain's Sunday morning stays open.
- **Crowds are there whenever the club is open** unless they name the times they are there, so a plan no longer lists the same time on every crowd. A crowd that belongs to a closed building (a cleaner, a sound engineer) names that time.
- **Kit:** what an animation is told is whether the club is `open`, where it used to be told whether it was night. Decks, screens, beams and signs follow that.
- **Ministry of Sound:** the crest is stored as lossless WebP instead of PNG. It is the same picture, pixel for pixel.
- **Addresses.** Every venue has an address of its own, `/berghain/`, `/mos/`, `/flex/`, in place of `?venue=berghain`. The build writes a page per venue, each with the venue's name in its title, and every venue page has a link back to the start page. Viewpoints and the time of day stay in the query (`/flex/?view=floor`). The old `?venue=` form is still read.
- **Berghain: the booth's decks.** The four turntables and the mixer on the main floor are now the kit's DJ equipment, the same finely made pieces that stand in Ministry of Sound and Flex. The drum machine, the record crate and the DJ stay Berghain's own, as does everything else about the room: only the DJ equipment is shared between the clubs.
- **Kit: `djPieces`** places single turntables, media players and mixers anywhere on a desk, for a booth that is not one of the two ready layouts. `DJ_SIZES` gives their sizes.
- **Flex: the hall, from photographs.** The stage is a deck on legs between two black pillars that carry the speaker columns, with the mouths of two bass horns and a red RAUCHVERBOT ticker under each end. A ring of truss hangs low in front of it with a lens ball in the middle. The raised side is only the last stretch before the stage, with curved concrete steps at its corner, red tube handrails and two square columns chalked "Rauchen verboten" and "VIP". A wire mesh covers the upper inland wall under a silver duct. The hall is 4.3 m high, not 4.6.
- **Flex: surfaces.** Plain colours are replaced by painted finishes: matt black masonry with tags, a pale worn screed, a dark polished floor in the café, quay paving, tiles, rippling water in the canal.
- **Flex: light.** The matrix over the dance floor and the LED bars on the pillars run amber, as the club runs them. By day a working light is on in the hall and the café's tubes are lit.
- **Flex: music.** The hall plays techno, with the booth as a homage to Electric Indigo.
- The link between Flex's café and hall moved along the wall to make room for the bar.

### Fixed

- **Engine: the tour no longer shakes before it moves on.** The look about at each viewpoint was timed against the seconds left, which shrink, so it sped up into a shake at the end. It is now one slow turn of the head to one side and back over the whole stay, about seven degrees, starting and ending at rest.
- **Flex: the way into the hall.** A sheet of sprayed wall stood in every doorway through the old quay wall, so from the foyer the way into the hall looked like a painted wall. The wall behind the pavilion is now drawn only above its roof, and the doorways are open. Over the foyer's two doorways hang red signs, HALLE and CAFÉ, and red light spills out of the passage into the hall.
- **Engine: the wheel no longer lifts a walker into the air.** Out of doors, scrolling toward a building while looking up at it climbed without end once the wall stopped the walk, and left the visitor hovering high over the scene. Someone standing on the ground now walks with the wheel, indoors and out; only someone already in the air (Q, or a viewpoint above) climbs and dives with it. E no longer drops to street level where there is no floor underneath. The route test can check this (`grounded` entries), and Flex's does.
- The README no longer carries a stale second copy of itself below the credits.
- **Engine:** in a room sunk below the street, the street's ground no longer held a walker up or lifted them to street level while they crossed a thick wall.
- **Engine:** a doorway through a thick wall now counts as part of the room it leads into, so light and sound no longer flick to "outdoors" in the doorway.

## [0.1.0] - 2026-11-19

The first version in this repository.

### Added

- **Engine:** the walkable 3D club engine: plans as data (rooms, links, stairs, platforms, lights, crowds, viewpoints, times of day), walking and collision without a physics engine, lights switched by zone, instanced crowds that move to the beat, synthesised music filtered by room, the surrounding city from OpenStreetMap, three levels of detail, a block model of any plan, and culling by room.
- **Engine:** sunken ground. A plan can declare a cut (a canal, a quay below the street) and the decks that bridge it; the city leaves the cut alone and nobody walks off the street into it.
- **Engine:** the map tool fetches water and bridges, and the city draws water where a venue has not sunk it.
- **Kit:** the components library. DJ equipment (`djBooth`, `djGear`), lighting (`movingHeads`, `mirrorBall`, `strobe`, `parCan`, `ledScreen`, `swirlScreen`, `playScreens`), sound (`speakerStack`, `speakerCabinet`), people (`dancers`, `talkers`, `bouncer`, `doorStaff`, `dj`, `queue`, wardrobes), structure (`railing`, truss, `openStair`, `barrierLine`), furniture (`barCounter`, `sofa`, `bottles`), `graffitiWall`, and the `Stage` that components are drawn onto.
- **Ministry of Sound** (`mos`): 103 Gaunt Street, fully dressed, now built on the kit. Rendering every viewpoint before and after the move gave identical images.
- **Berghain** (`berghain`): the former power station, fully dressed, with the virtual-tour title and "About the project" links from the latest version of the model.
- **Flex** (`flex`): a first pass, on the Donaukanal in Vienna, laid out from the club's technical drawings and OpenStreetMap, with the research in `docs/flex-research.md`.

### Fixed

- `?venue=` only accepts venues the build lists. Names every object inherits (`constructor`, `toString`) no longer leave the page on a blank loader.
