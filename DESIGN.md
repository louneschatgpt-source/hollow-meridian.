# Hollow Meridian: design document

*Two players. Two perspectives. One shared mystery.*

Built today: Chapter I as a mobile web game. Everything else in this document is a design or a plan.

## 1. Concept
A cooperative mystery adventure for exactly two players. A meridian, a line drawn across the sky by a lost people, the Ilun, has split one world into two readings of itself. Each player can read only one.

- **The Lantern** sees what has been hidden: signs, true paths, echoes. She cannot touch it.
- **The Archivist** holds the codex and can touch, pull and carry. He cannot see the hidden layer.

Identity: brass and black water, cold cyan for hidden things, warm amber for the living. Sound carries information, not just mood.

## 2. Universe and story
**Premise.** Ysolde and Teodor Vane, twin astronomers, vanished inside an observatory that sank overnight. Two descendants of their expedition receive half of the same letter each.

**The Ilun** learned that whatever two witnesses agree on becomes fixed. They built the Meridian to choose their own history, then could not agree, and were unmade.

**Characters**
- Ysolde Vane: speaks only through things the Lantern sees. Wants the Meridian woken.
- Teodor Vane: speaks only through the Archivist's marginal notes. Wants it sealed.
- The Surveyor: a polite figure met in chapter III who gives each player a different "truth".
- The Unwitnessed: things that move only while neither player's light is on them.

**Reveal arc.** I: the twins disagreed. II: the city above was erased by one of those disagreements. III: one twin never existed until the other insisted. IV: the two players are the new pair of witnesses. V: the decision.

**Endings.** Chapter I has three: Seal, Wake, Split (players disagree). Full game: each chapter's secret vote and the shards found unlock five finals: The Quiet Sky, The Second Dawn, Two Horizons, The Return of the Twin (all shards, matching votes throughout), and The Last Witness (votes split three times or more).

## 3. Cooperative mechanics
| Mechanic | Why one player cannot do it | Chapter |
|---|---|---|
| Twin seals | Two places held at once | I |
| Split knowledge lock | Signs seen by one, values known by the other | I |
| Blind crossing | One sees the path, only the other can walk it | I |
| Resonance relay | One hears, holds the circle; other rings | I |
| Secret vote | Both must choose, unseen | I |
| Remote hands | One inside a sealed room, one at its controls with a schematic | II |
| Light and shadow | One light freezes the Unwitnessed while the other works | III |
| Conflicting witness | Each sees a different room; only common features are real | III |

Rules: the server sends each client only its own secrets. Roles are fixed during a run. No puzzle relies on reflexes alone. Three shared hints.

## 4. Level design, chapters I to III
Each chapter: new place, objective, puzzles, 3 shards, hazard, discovery, team finale.

### I. The Sunken Observatory (built)
Objective: wake its heart. Target 15 to 25 minutes (not yet playtested with people).
1. **Gate of Two Weights.** Seals at opposite ends of the entry hall.
2. **Lectern of Signs.** Four of eight signs, shuffled each run, against a shuffled codex.
3. **Drowned Hall.** Random safe route. A wrong step returns the Archivist to the start. A lever on the far side raises the floor for the Lantern.
4. **Choir of Three.** Five-note melody heard by the Lantern, who holds the circle while the Archivist rings.
5. **The Heart.** Both stand on a stone; secret vote.

### II. The Glass City (abandoned laboratories and streets)
Objective: restart the pumps and reach the archive tower.
1. **Quarantine:** Archivist is sealed in a lab; Lantern, outside, sees pipe contents and routes valves, which the Archivist turns.
2. **Tram Lines:** each has half the switching map; guide one another's carriage through junctions.
3. **Negative Room:** photographs developed by the Archivist show positions of invisible furniture the Lantern must describe.
4. **Finale, Flood Clock:** water rises; both hold paired cranks in rhythm while swapping who reads the gauge.
Hazard: rising water. Discovery: the city was voted out of existence. Shards: hidden in photographs.

### III. The Root Galleries (underground temple)
Objective: find where Ysolde went.
1. **Still Ones:** statues advance in darkness; one keeps light on them while the other solves a floor mosaic.
2. **Two Rooms in One:** each sees a different chamber; only features both can describe are solid.
3. **The Surveyor's Bargain:** each gets a private claim; compare them to find the lie.
4. **Finale, The Naming:** assemble a sentence from alternating halves, then vote on whose memory survives.
Hazard: the Unwitnessed. Discovery: the Vanes may be one person.

IV (The Orrery) and V (The Meridian) are outline only: role reversal, then recombined mechanics.

## 5. Architecture
**Built:** Node 22 authoritative server (20 Hz), dependency-free WebSocket, HTML5 canvas client, WebAudio synthesis, JSON file storage.

```
shared/world.js   map and collision (server authority + client prediction)
server/index.js   rooms, matchmaking, friends, reconnection, loop
server/game.js    chapter logic and per-role views
server/store.js   profiles, stats, achievements, pair saves
server/ws.js      transport
public/           UI, input, rendering, audio
```

**Production recommendation:** Godot 4 client (3D lighting, fog, spatial audio, one codebase for Android and iOS), keeping this server model. Split story into data files, move storage to PostgreSQL, add Redis-backed room routing for several servers, sign in with Apple and Google.

| Area | v0.1 | Before release |
|---|---|---|
| Auth | Guest token, stored hashed | Platform sign-in, recovery |
| Scale | One process, rooms in memory | Room router, database |
| Friends | Code, added immediately | Accept, block, report |
| Matchmaking | First in queue | Region and language |
| Voice | Not built (text chat works) | WebRTC with a TURN relay |
| Visuals | 2D top-down, dynamic light and fog | 3D, animation, real shadows |
| Sound | Synthesized drone, bells, cues | Composed score, recorded effects |

## 6 to 10. Roadmap
1. Playtest Chapter I with real pairs. Watch where talk stops.
2. Harden: rate limits per address, message validation tests, persistence of live rooms across restarts, network latency and loss tests.
3. Godot vertical slice of Chapter I in 3D; check frame rate, memory and battery on a low-end phone.
4. Chapters II and III, then voice.
5. Android: build and sign an app bundle. A personal Play account created after 13 November 2023 needs a closed test with 12 testers opted in for 14 days straight.
6. iOS: needs a Mac for builds and the Apple Developer Program (USD 99 per year), then TestFlight and review.
