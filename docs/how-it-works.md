# How Club Kit works

A short tour of how a club is built and how it sounds. The README has the full
reference; this is the overview.

## The idea

A club is **data first, drawing second**. Every room, door, stair, light, crowd
and viewpoint is written down as a typed plan in metres. The engine reads that
plan to know where you can walk, what you can see and what you hear. The
drawing (walls, bars, booths, signs) is laid over the plan afterwards and never
decides anything on its own.

Nothing is downloaded but code and map data. There are no 3D models, no photo
textures and no audio files: every surface is painted on a canvas when the page
loads, and every sound is synthesised in the browser.

## Three layers

| Layer | Folder | What it is |
|---|---|---|
| Engine | `src/engine/` | Renderer, walking, rooms, lights, crowds, city, audio. Names no club. |
| Kit | `src/kit/` | The components library: DJ gear, moving heads, mirror ball, strobe, speakers, bars, sofas, railings, trusses, people. |
| Venues | `src/venues/<id>/` | One folder per club: `mos` (Ministry of Sound, London), `berghain` (Berlin), `flex` (Vienna). |

A venue folder holds:

- `plan.ts`: the club as data.
- `build.ts`: the dressing, drawn with the kit.
- `copy.ts`: every word on the page.
- `surroundings.ts` and `osm.json`: the neighbourhood from OpenStreetMap.
- `index.ts`: ties them together as a `VenueModule`.

## Building a club, step by step

1. **Plan.** Rooms are floor areas with a level and a height. Links (doors,
   openings) and stairs join them. Obstacles say what stops a body. Each room
   has a `zone` that sets its light sets, fog, exposure and sound.
2. **Blockout.** `buildBlockout` turns the plan into plain floors, walls with
   holes where links go, ceilings and stairs. A measured club already looks
   like itself in grey.
3. **Dressing.** `build.ts` draws onto **stages** from the kit. A stage merges
   solid parts by material into one mesh (`Batch`), so a room of hundreds of
   parts costs a handful of draw calls. `mergeStatic` does the same for
   figures and fittings built from many pieces.
4. **City.** `engine/city.ts` builds the streets, buildings, rails, trees and
   lamps around the club from its OpenStreetMap data.
5. **People.** Crowds are data in the plan (dancers, talkers, queues, door
   staff). One figure is drawn hundreds of times with instancing, and its
   limbs are posed in the vertex shader in time with the beat. The figure has
   hips, knees, shoulders and elbows; a dancer keeps the feet planted, steps
   the weight from foot to foot and picks a new move every eight beats. Limbs
   taper, builds differ, and about one in three with hair wears it long.

## Running a club

- **Walking.** There is no physics engine. A step is allowed when the body
  stays on surfaces that belong together; the only way through a wall is a
  link. Blocked steps slide along the wall.
- **Rooms decide everything.** `nav.zoneAt()` finds the room the camera is in.
  Its zone switches on only the lights that room needs, sets the fog and
  exposure, picks the loop and filters the sound. Rooms that cannot be seen
  are not drawn.
- **Time of day.** Each time has two separate flags: `night` (the light) and
  `open` (the club). A closed club has no music, crowd or show lights, but you
  can still walk everywhere.
- **Picture.** three.js (r186) with ACES tone mapping and shadows, then a
  post-processing chain: render, ambient occlusion (Ultra only), bloom, output
  and film grain.
- **Quality.** Lite (phones), Balanced and Ultra differ in shadows, normal
  maps, crowd size, dust and ambient occlusion. Lite also halves the painted
  textures.
- **Resolution.** The picture starts at about 2.3 million pixels, never
  coarser than one pixel per point of the screen, so a large retina window is
  not drawn at full sharpness from the start. A governor then watches the
  frame time: when frames are slow it goes in one step to a resolution that
  should hold, and it climbs back only after about six calm seconds, never to
  a resolution that already proved too slow. Each change rebuilds every
  buffer, so changes are kept rare.
- **Loading.** The start page loads only the list of clubs. Choosing one
  fetches the engine and that club; three.js is its own cached file. During
  loading every shader is compiled and every viewpoint rendered once, so the
  first step into a room does not stutter.
- **Strobe.** Never faster than 2.9 flashes a second, and off when the
  system asks for reduced motion.

## Sound

All of it is in `engine/audio.ts` and uses the Web Audio API. Nothing is
sampled or licensed: every kick, clap, hat, bass note and chord is made from
oscillators and filtered noise at the moment it plays.

### The loops

Four loops of four bars, all in A minor, so that one can fade into another
without clashing:

| Loop | Tempo | What is in it |
|---|---|---|
| `techno` | the venue's (134 in Berghain and Flex) | A falling-sine kick, a low "rumble" between kicks, offbeat hats, a clap, a filtered three-note stab. |
| `house` | the venue's | A rounder kick, a bass line answering it on the offbeat, soft hats, a snap, electric-piano chords (Am7, Fmaj7, Dm7, Em7). |
| `beat` | the venue's | A plain house beat: kick, clap, open and closed hats, rim shot, a bass line. No chords. |
| `dnb` | always 160 | Drum and bass: a two-step break with ghost snares, a sine sub with a detuned "growl" an octave up, held ninth chords. |

The voices are small functions: `thump` (a sine that drops in pitch, the body
of every kick), `noiseHit` (filtered white noise for hats, claps and snares),
and saw or triangle oscillators through closing lowpass filters for stabs,
bass and keys.

### Scheduling

A timer runs every 25 ms and books every sixteenth that falls in the next
120 ms on the audio clock. All loops count from the same start, so they stay
in time with each other. Only the loop that is heard is played, plus one that
is still fading out.

### The mix and the room

```
loop faders ─► "wall" lowpass ─► compressor ─► master ─► speakers
                                     └─► delay ◄─ feedback ─► damped echo ─┘
room tone (ducts, fridge, 50 Hz hum) ─────────────────────► speakers
```

What you hear depends on where you stand. Each room's zone says:

- `track`: which loop is heard there, or `null` for none.
- `music`: how much gets through. It drives the "wall" lowpass from about
  140 Hz (the low end through concrete) to about 15 kHz (on the dance floor).
- `loudness`: the master level.
- `echo`: how much of the room's tail is mixed in. The echo comes back three
  sixteenths late, retimed to the tempo of what is heard.

Walking from a room with one loop into a room with another crossfades them in
about a second. When a club is closed, the music stops and only a faint room
tone remains: air in the ducts, a fridge and the mains hum.

### Beat-driven everything

The audio clock is also the beat clock. The lights, the strobe, the DJ decks'
screens and platters, and the dancers all follow the tempo of the loop heard
where you are. In Ministry of Sound's Baby Box the room drops to 160 for the
drum and bass, and the lights and crowd go with it. The clock allows for the
delay of the sound output, so the lights do not run ahead of what is heard.

### The light show

The lights go by what the loop plays, not by a metronome. Each loop is read
once with a rig that notes its drums instead of sounding them (`scoreAt`), so
there is no second copy of the patterns to fall out of step. Every frame a
venue's lights get:

- `pulse`, `snare`, `hat` and `accent`: how strongly the kick, the clap
  or snare, the hats and the stabs or chords are heard right now.
- `phrase`, `build` and `drop`: a phrase is eight bars. `build` rises
  over its last bar and `drop` marks the start of the next one.
- `strobe`, as described above.

The kit's `beamShow` moves the moving heads with these: they sweep, snap,
chase or bounce, change what they do with each phrase, draw in and dim before
a new one and come up together as it starts. Par cans alternate between kick
and snare. Kicks that follow each other faster than 2.9 times a second are
played but not lit.

### Who hears what

- **Ministry of Sound:** each DJ room has its own loop. The Box plays
  `techno`, The 103 `house`, The Loft `beat` and The Baby Box `dnb`. Nothing is
  heard on Gaunt Street.
- **Berghain:** `techno` throughout, filtered by the walls.
- **Flex:** `techno` in the hall, foyer and on the quay, and `house` in the
  café.

## Checking it

- In `npm run dev`, `window.__club` jumps between viewpoints, tests walking
  and measures frame times, draw calls and texture memory.
- `__club.audio()` shows the mix right now. `__club.measureLoop(id)` renders
  four bars of a loop offline and returns its levels, so loops can be compared
  without ears.
- `tools/test/` drives headless Chrome for walking tests, route checks and
  pixel comparisons. `lights.mjs` shoots a room beat by beat through a
  phrase, and `dance.mjs` with `dance.html` shows a row of figures alone
  (`?behavior=` picks what they do).
- A headless run does not show everything: frame times on a retina screen
  only show in a visible window.
