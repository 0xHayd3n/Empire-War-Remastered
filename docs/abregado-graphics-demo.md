# Abregado Rae graphics demo

This is a playable, opt-in visual prototype for **stock Forces of Corruption**. It uses the mounted Universal window and the installed game's assets. It does not change the installed build, default graphics, or normal match setup.

1. Leave Universal running at `http://127.0.0.1:8590/`.
2. Double-click **Play Abregado Graphics Demo.cmd** in this checkout, or run `node tools/abregado-graphics-demo.cjs` with Node.js and Chrome installed.
3. In the upper-right toolbar, switch between **Original** and **Cinematic** while paused, then choose **Resume**. Select ships and issue orders with the normal battle controls. Close the separate Chrome window when done; its browser profile is disposable.

The visual treatment reframes the mounted planet as a larger horizon, lights the hulls and the blue limb from the same direction, and adds short, depth-tested engine wakes. Existing atmospheric compositing, hull material response, and impact lighting are enabled only in this demo. Both looks use the same ship models, team colors, HUD, and battle rules. This is a lighting and composition study, not an asset overhaul, ray-tracing or GPU-culling demo.

## Reproduce the screenshots

```sh
node tools/abregado-graphics-demo.cjs --capture
```

The launcher opens the stock battlefield through Universal and places both fleets using a seeded opening, with both original bases available. It captures **Original**, **Cinematic**, and **Original restored** at the same paused simulation time and camera, with the toolbar out of the image. It writes PNGs and a comparison receipt to a fresh directory under OS TEMP. The captures contain installed art; do not commit them.

The 1440×900 stock captures passed on WebGPU and on forced WebGL (`DEMO_BACKEND=webgl`). The headed toolbar check (`DEMO_CLOSE_MS=500`) switched both looks, resumed the battle, and sent a real move order to a selected Star Destroyer. This is not a performance result or a packaged release.
