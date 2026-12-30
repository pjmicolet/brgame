# brgame

A 2D survival game in 16-bit style, inspired by the *Battle Royale* novel and film.

You are one of 50 people sent out onto an island, each with an explosive collar, a little food and one random item. After 7 days, if
more than one of you is still alive, every collar goes off. Meeting someone is rare and frightening. You can hide, talk, team up,
threaten or fight, and so can they: everyone on the island lives by the same rules as you, whether you see them or not.

| The island | The hospital | An encounter |
|---|---|---|
| ![The player on the coast of the island, near two graves](doc/screenshots/island.png) | ![The entrance hall of the hospital in first person](doc/screenshots/hospital.png) | ![A man with a crossbow who came for revenge](doc/screenshots/encounter.png) |

- **A new island each run,** made from a seed, with permadeath.
- **People with pasts, goals and grudges,** who form groups, betray each other and seek revenge.
- **Closing danger zones,** announced every dawn.
- **Conversations and turn-based fights,** alone or in groups.
- **Threats, bluffs and betrayal.** You can demand food at gunpoint, or turn on a sleeping companion. Companions can turn on you, too.
- **One to three killers** each run, known to everyone, who hunt all the others.
- **An abandoned hospital** to find and walk through in first person, for medicine and for what was left behind to read.

The game is in development. It can be played from start to end, but it is not balanced yet, and changes to the rules can stop unfinished
runs from resuming. [What is in the game now](doc/features.md) lists what is built and what is still missing.

## Play

You need [Node.js](https://nodejs.org) 22.18 or later and a recent browser.

```sh
git clone https://github.com/pjmicolet/brgame.git
cd brgame
npm install
npm run dev
```

Then open the address it prints. Add `?seed=123` to it to play a certain island.

| Key | On the map |
|---|---|
| Arrows or WASD | Walk |
| E / F | Go in and search / look around |
| R / T / C | Rest / sleep / eat |
| B / M / N | Bag / map / write a note on the map |
| J | Goals, killers and what you have read |
| G | Turn to your group, once you have company |
| P | Flag this moment in the recording, when something looks wrong |
| V | Music on or off |
| H | Help, with every key for where you are |

## Contribute

Bug reports, ideas and pull requests are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md). Much of the game is written with
[Claude Code](https://claude.com/claude-code), under the direction of its owner. Agents follow [CLAUDE.md](CLAUDE.md).

## Licence

No licence has been chosen yet, so the usual copyright applies: please ask before you reuse the code, art or music.
