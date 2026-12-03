# Multiplayer hot join in Universal

In LAN staging, the host can turn **Hot join** on and leave a seat open. When the match is running, a new player uses **Join by Code** and chooses **Take this slot**. The mode is opt-in per room; passwords and exact build/data checks still apply. Hot join and experimental co-op reserve handoff are mutually exclusive. Normal starts, matchmaking and saved-game staging keep their existing routes.

- Land and space Battlefront let the late player enter on the selected side, from the running host's roster. The existing host continues the battle.
- Land and space skirmish and Instant Battle load a host snapshot at a new lockstep epoch. Open seats fight as AI until taken. Galactic Conquest follows the same handoff when the galaxy is between tactical battles.
- In Instant Battle, turn on **Hot Join** in the fleet board before starting. In Galactic Conquest, choose an open faction in a campaign with multiple playable sides.

## Verification

The reference behavior is Browser Edition through `b2d1821d`. The mounted stock tests choose both Battlefront and both RTS maps (Clash on Tatooine and Shipyards of Kuat), stock Kuat Instant Battle and Heart of the Maw. They start the match before opening the guest context, choose the real staging seat, check the distinct assigned side, then compare ongoing host/client state. On lockstep routes the guest and host must agree on the new epoch and their overlapping state hashes.

```sh
npm ci --prefix lobby
node --test tools/test-hot-join.mjs
BASE_URL=http://127.0.0.1:9616/ node tools/check-universal-hot-join.cjs
```

The browser matrix uses a private local relay with matching stock data. It does not establish WAN connectivity, mixed builds, Workshop compatibility, or a hosted lobby rollout. Listing games already in battle needs a server that preserves the `hotjoin` listing field; private join codes do not depend on that listing feature.
