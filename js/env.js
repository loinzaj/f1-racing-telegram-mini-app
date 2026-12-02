// Sunset environment map (PMREM) for the F1 Racing scene.
// The old scene had NO environment map at all, so metallic / clearcoat
// paint had nothing to reflect and read as flat plastic. This builds a
// small procedural sunset scene — gradient sky, low bright sun, warm
// ground bounce — and converts it once with PMREMGenerator, so every
// MeshStandard/Physical material in the game gets warm sunset reflections.
// No external HDRI download is needed (the Poly Haven direct-download
// filenames 404 from this sandbox), and the env matches the in-game sky.
'use strict';
import { makeSkyTexture } from './textures.js';

export function buildSunsetEnvironment(THREE, renderer) {
  const envScene = new THREE.Scene();
  // Sky: reuse the game's sunset gradient as a big backside sphere.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.MeshBasicMaterial({ map: makeSkyTexture(THREE), side: THREE.BackSide })
  );
  envScene.add(sky);
  // Bright low sun disc — the main reflection highlight on the paint.
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(7, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff2c8 })
  );
  sun.position.set(-18, 6, -42);
  sun.lookAt(0, 0, 0);
  envScene.add(sun);
  // Warm ground bounce so undersides are not pitch black.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(48, 32),
    new THREE.MeshBasicMaterial({ color: 0x8a5a30 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  envScene.add(ground);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  sky.geometry.dispose();
  return envRT.texture;
}
