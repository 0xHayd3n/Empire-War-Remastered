// Browser entry for renderer-stack/test/orbital-composer.test.mjs.
//
// The orbital module is normally loaded as its own bundle entry next to
// runtime.js. Bundling a harness entry beside it makes the page import Three
// from the same shared chunk the runtime and the composer use, so the fixture
// scene/camera are real instances of that Three build rather than a second copy.
//
// Build it with renderer-stack/build.mjs and `orbitalEntry` pointing here; the
// emitted orbital.js keeps the atmosphere tables reachable at ./tables/.
export { createSpaceAtmosphere } from '../../orbital.js';
export * as THREE from 'three';
