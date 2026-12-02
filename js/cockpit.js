// Cockpit: true first-person interior, built from Three.js geometry and
// attached to the player car (so it moves with the car). The camera sits
// at driver eye level inside it. Forward is local -Z.
// Contains: cockpit tub + side walls, dashboard panel with a glowing
// display strip, a steering wheel that rotates with steering input,
// and side mirrors. The nose / front wing of the player car are visible
// ahead through the cockpit opening.
'use strict';

export function createCockpit(THREE, accentColor) {
  const group = new THREE.Group();
  const carbon = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.6, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.8, metalness: 0.1 });
  const accent = new THREE.MeshStandardMaterial({ color: accentColor || 0xe10600, roughness: 0.4, metalness: 0.4 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x0a1420, emissive: 0x1f8fff, emissiveIntensity: 0.9, roughness: 0.3,
  });

  function add(mesh, x, y, z) { mesh.position.set(x, y, z); group.add(mesh); return mesh; }

  // Cockpit tub: floor + side walls around the driver.
  add(new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 1.6), carbon), 0, 0.62, 0.35);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 1.6), carbon), -0.52, 0.9, 0.35);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 1.6), carbon), 0.52, 0.9, 0.35);
  // Headrest behind the driver.
  add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.14), dark), 0, 1.0, 0.95);
  // Dashboard panel ahead of the driver, tilted towards the driver.
  const dash = add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.1), carbon), 0, 0.92, -0.62);
  dash.rotation.x = -0.35;
  // Glowing display strip on the dashboard.
  const display = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.03), screenMat), 0, 0.95, -0.68);
  display.rotation.x = -0.35;
  // Shift-light strip above the dashboard.
  const lights = new THREE.Group();
  const lightCols = [0x22c55e, 0x22c55e, 0xe10600, 0xe10600, 0x1f8fff];
  lightCols.forEach((c, i) => {
    const l = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.03, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 1.4 })
    );
    l.position.set(-0.2 + i * 0.1, 0, 0);
    lights.add(l);
  });
  lights.position.set(0, 1.12, -0.6);
  group.add(lights);

  // Steering wheel: torus rim + spokes + centre, facing the driver.
  // Its plane is XY and it spins around local Z (the steering column).
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 10, 28), carbon);
  wheel.add(rim);
  const gripL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.05), accent);
  gripL.position.set(-0.19, 0, 0); wheel.add(gripL);
  const gripR = gripL.clone(); gripR.position.x = 0.19; wheel.add(gripR);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.04), carbon);
  wheel.add(spoke);
  const centre = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05), accent);
  wheel.add(centre);
  // Small display on the wheel.
  const wheelScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.06, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x22c55e, emissiveIntensity: 0.8 })
  );
  wheelScreen.position.set(0, 0.06, 0.03);
  wheel.add(wheelScreen);
  wheel.position.set(0, 0.88, -0.42);
  wheel.rotation.x = -0.25; // tilted towards the driver
  group.add(wheel);

  // Side mirrors (visible at the cockpit edges).
  add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), dark), -0.62, 1.02, -0.55);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), dark), 0.62, 1.02, -0.55);

  group.userData.wheel = wheel;
  group.userData.display = display;
  return group;
}

// Rotate the wheel with steering input (-1..1 -> about +/-100 deg).
export function setWheelSteer(cockpit, steer) {
  const wheel = cockpit.userData.wheel;
  if (wheel) wheel.rotation.z = -steer * 1.75;
}
