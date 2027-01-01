# Replays

A development tool: any moment the user played can be recreated exactly and discussed.

## Principle

The sim is deterministic, so a replay stores inputs, not states: format version, game commit (and whether there were
uncommitted changes), seed, game options, and the ordered list of player actions. NPC actions follow from these.

- A state fingerprint is stored regularly, so playback detects the first point where it no longer matches.
- Replays follow the rules they were recorded with. After a rule change an old replay may diverge; it is then played
  on the commit it names. Divergence is always reported, never hidden.
- UI-only data that helps explain a moment is kept alongside, marked as such: map notes, open screen, flagged moments.

## Recording

- Every run is recorded from its first action, with no setup, and survives a reload or crash.
- One key flags the current moment with an optional short comment, such as "this looks wrong".
- With the dev server, replays are written to `replays/` in the project (not in git). Elsewhere, such as on a static page, the player saves them
  to a file with X (in the help box, at the end, on the crash screen) and sends it to whoever gave them the link.
- A run from another version whose rules changed cannot be resumed. The player is told why and can still save it, even one that this version
  cannot read.

- `npm run play` serves the stable build and saves recordings the same way. `npm run play:update -- [commit]` refreshes
  that build from a commit, only if every check passes and the game isn't being served.
- Crashes, freezes, reloads and closing mid-run are flagged as `crash-N`, `slow-N` and `closed-N`, with details in
  `ui.flags`.

## Playback

- Headless: `npm run replay -- <file> [--at <action or flag>]` prints the state, recent events and nearby contestants.
  With `--story [--from <action or flag>] [--to <action or flag>]` it tells what happened in order. See `doc/playtesting.md`.
  With `--explain <name or id>` it says why someone is as they are at that moment: their history, and what each part of it adds to
  hardening, hope and feelings. The dead are shown as they were when they died.
- In the game: load a replay, play, pause, change speed, step, jump to an action, a day or a flag, and take over from there.
