# Space Battlefront guest deployment

In a Space Battlefront multiplayer match, select **Hangar** and **Launch**. On foot, use the normal movement controls to approach a ready craft, then press **E**. The host confirms the exact pad and owns the new craft; while a request is pending the guest remains on foot. If the pad has changed, the guest stays on foot rather than launching from another pad. Leaving the hangar discards a pending board. The lift-off camera starts where the guest pressed E.

Browser Edition's `2d800490` is the reference for the walk/board flow. Universal keeps its existing deployment list, handoff, camera and HUD. A visible contact can show a pilot name over its marker and in its target panel. The mirror reveals the locally possessed craft on the pilot's page without lifting fog for other contacts.

## Check the stock route

With both clients on the same Universal build, host **LAN → Space Skirmish → Shipyards of Kuat** in Battlefront mode and have a guest join before launch. The stock LAN space Advanced Options panel currently shows the co-op handoff control instead of the Battlefront toggle; the harness gives the host a saved **Battlefront mode** preference in a fresh profile. No setup control or preference default is changed by this port.

```sh
npm ci --prefix lobby
node --test tools/test-space-battlefront-guest.mjs
BASE_URL=http://127.0.0.1:9576/ node tools/check-space-battlefront-guest.cjs --direct
BASE_URL=http://127.0.0.1:9576/ node tools/check-space-battlefront-guest.cjs
```

The mounted check uses a private LAN lobby with disposable profiles and the normal deployment controls. It walks to a ready pad using keyboard inputs, presses **E**, and compares guest and host ownership. Its controlled target-panel check passes the host's actual remote craft to the production canvas drawer and scores the drawn name. It is not a natural target-acquisition or marker-distance test. The direct option requires a direct link; the default forces relay. Internet/NAT, mixed-build multiplayer, hot join, touch or controller input and individual Workshop hangars are outside this check.
