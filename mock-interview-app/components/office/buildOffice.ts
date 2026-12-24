import * as THREE from "three";

/**
 * A warm, low-poly interview office built from primitives (no downloaded assets).
 * Units are centimetres, matching the avatars: the interviewer stands at the origin facing +z,
 * the desk is in front of them, and the visitor (camera) side is toward +z.
 */
export interface Office {
  group: THREE.Group;
  /** The interviewer's own chair (pushed back while they stand). Hidden when a seated interviewer brings their own. */
  interviewerChair: THREE.Group;
  dispose(): void;
}

/** Seat surface height of buildChair() at scale 1 (cm). */
export const CHAIR_SEAT = 50;

/**
 * A standalone office chair for a seated interviewer, facing +z with its back toward -z.
 * Scale its y so the seat meets the avatar's hips. Used in the office and the setup preview.
 */
export function buildChair({ lite = false, shadows = false }: { lite?: boolean; shadows?: boolean } = {}) {
  const group = new THREE.Group();
  group.name = "interviewer-chair";
  const geometries: THREE.BufferGeometry[] = [];
  const mats = new Map<number, THREE.Material>();
  const mat = (color: number) => {
    let m = mats.get(color);
    if (!m) mats.set(color, (m = new THREE.MeshLambertMaterial({ color, flatShading: true })));
    return m;
  };
  const add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    geometries.push(g);
    const m = new THREE.Mesh(g, mat(color));
    m.position.set(x, y, z);
    if (shadows) m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z);
  if (lite) add(new THREE.CylinderGeometry(26, 28, 4, 5), C.metal, 0, 2, 0);
  else
    for (let k = 0; k < 5; k++) {
      const leg = box(4, 3, 30, C.metal, 0, 2, 0);
      leg.rotation.y = (k / 5) * Math.PI * 2;
      leg.translateZ(14);
    }
  add(new THREE.CylinderGeometry(2.5, 2.5, 38, 6), C.metal, 0, 4 + 19, 0);
  box(52, 8, 50, C.fabric, 0, CHAIR_SEAT - 8, 0);
  const back = box(48, 58, 7, C.fabric, 0, CHAIR_SEAT + 2, -24);
  back.rotation.x = -0.12;
  box(4, 4, 28, C.metal, -27, CHAIR_SEAT + 12, -2);
  box(4, 4, 28, C.metal, 27, CHAIR_SEAT + 12, -2);
  return {
    group,
    dispose() {
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}

export interface OfficeOptions {
  /** Phones and low-power devices: fewer props, no shadows. */
  lite: boolean;
  shadows: boolean;
  name: string;
  title: string;
  anisotropy: number;
}

/* Warm palette tuned to the reference (oak, walnut, plaster, forest-green fabric, amber accents). */
const C = {
  plaster: 0xefe5d6,
  ceiling: 0xf6f0e6,
  slatBack: 0x4a3122,
  slat: 0xa8744a,
  baseboard: 0x3b2a1e,
  deskTop: 0xc28d5c,
  deskDark: 0x2f2925,
  fabric: 0x2f4a3c,
  fabricLight: 0x47685a,
  metal: 0x34383a,
  walnut: 0x6e4a31,
  white: 0xf4f0e8,
  black: 0x1c1d1f,
  sky: 0xdcebf2,
  blind: 0xf5f0e6,
  frame: 0x3a2a1e,
  pot: 0xe5ddcf,
  leaf: 0x3f7d4e,
  leafLight: 0x5c9a60,
  rug: 0xd8c8ab,
  amber: 0xd08a2c,
  sofa: 0x4d6a5b,
  water: 0x9fd0e8,
};

const BOOK_COLORS = [0x1d4b35, 0xb45309, 0xe4c9a0, 0x7c2d12, 0x2f6b4f, 0xd6a75c, 0x3d4f63, 0xefe6d6];

/** Deterministic pseudo-random numbers, so the room looks the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildOffice(opts: OfficeOptions): Office {
  const group = new THREE.Group();
  group.name = "office";
  const geometries: THREE.BufferGeometry[] = [];
  const materials = new Map<string, THREE.Material>();
  const textures: THREE.Texture[] = [];
  const rand = rng(7);

  const geo = <T extends THREE.BufferGeometry>(g: T) => (geometries.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (textures.push(t), t);
  /** Flat-shaded Lambert material, cached per colour. */
  const mat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}, key = "") => {
    const k = `${color}:${key}`;
    let m = materials.get(k);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
      materials.set(k, m);
    }
    return m;
  };
  const shadow = (m: THREE.Object3D, cast = true, receive = true) => {
    if (opts.shadows) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
    return m;
  };
  /** Box by its bottom-centre position. */
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, color: number | THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), typeof color === "number" ? mat(color) : color);
    m.position.set(x, y + h / 2, z);
    parent.add(shadow(m));
    return m;
  };
  const cyl = (parent: THREE.Object3D, rTop: number, rBottom: number, h: number, seg: number, color: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo(new THREE.CylinderGeometry(rTop, rBottom, h, seg)), mat(color));
    m.position.set(x, y + h / 2, z);
    parent.add(shadow(m));
    return m;
  };
  const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d")!);
    const t = tex(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = opts.anisotropy;
    return t;
  };

  /* ---------- Room shell ---------- */
  // Herringbone oak floor: 16 planks tile a 256px canvas seamlessly; the texture is turned 45°.
  const floorTex = canvasTexture(256, 256, (g) => {
    const W = 32;
    const L = 128;
    const S = 256;
    const tones = ["#c08a5c", "#b47e51", "#cb9768", "#a9744a", "#c4915f", "#b88556"];
    const r = rng(3);
    const plank = (x: number, y: number, w: number, h: number, tone: string) => {
      for (const dx of [-S, 0, S])
        for (const dy of [-S, 0, S]) {
          g.fillStyle = tone;
          g.fillRect(x + dx, y + dy, w, h);
          g.strokeStyle = "rgba(60,35,20,0.45)";
          g.lineWidth = 1.5;
          g.strokeRect(x + dx + 0.75, y + dy + 0.75, w - 1.5, h - 1.5);
        }
    };
    for (let n = 0; n < 8; n++) {
      plank(n * W, n * W, L, W, tones[Math.floor(r() * tones.length)]);
      plank(n * W, n * W + W, W, L, tones[Math.floor(r() * tones.length)]);
    }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.center.set(0.5, 0.5);
  floorTex.rotation = Math.PI / 4;
  floorTex.repeat.set(8.5, 10);
  const floor = new THREE.Mesh(geo(new THREE.PlaneGeometry(600, 700)), new THREE.MeshLambertMaterial({ map: floorTex }));
  materials.set("floor", floor.material as THREE.Material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 200);
  if (opts.shadows) floor.receiveShadow = true;
  group.add(floor);

  const wall = (w: number, h: number, color: number, x: number, z: number, ry: number) => {
    const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, h)), mat(color));
    m.position.set(x, h / 2, z);
    m.rotation.y = ry;
    if (opts.shadows) m.receiveShadow = true;
    group.add(m);
    return m;
  };
  wall(600, 300, C.plaster, 0, -150, 0); // back
  wall(700, 300, C.plaster, -300, 200, Math.PI / 2); // left (window)
  wall(700, 300, C.plaster, 300, 200, -Math.PI / 2); // right
  const ceiling = new THREE.Mesh(geo(new THREE.PlaneGeometry(600, 700)), mat(C.ceiling));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 300, 200);
  group.add(ceiling);
  box(group, 600, 10, 2, C.baseboard, 0, 0, -149);
  box(group, 2, 10, 700, C.baseboard, -299, 0, 200);
  box(group, 2, 10, 700, C.baseboard, 299, 0, 200);

  // Slatted walnut feature wall behind the interviewer (one instanced draw call).
  box(group, 372, 300, 2, C.slatBack, 0, 0, -148);
  const slatCount = 41;
  const slats = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(5, 300, 4)), mat(C.slat), slatCount);
  const m4 = new THREE.Matrix4();
  for (let k = 0; k < slatCount; k++) {
    m4.makeTranslation(-180 + k * 9, 150, -145);
    slats.setMatrixAt(k, m4);
  }
  group.add(shadow(slats, false, true));

  // Window with blinds on the left wall; daylight comes from here.
  const win = new THREE.Group();
  win.position.set(-298, 0, 70);
  win.rotation.y = Math.PI / 2;
  group.add(win);
  const sky = new THREE.Mesh(geo(new THREE.PlaneGeometry(210, 150)), new THREE.MeshBasicMaterial({ color: C.sky }));
  materials.set("sky", sky.material as THREE.Material);
  sky.position.set(0, 165, 0.5);
  win.add(sky);
  for (const [w, h, x, y] of [
    [222, 6, 0, 87],
    [222, 6, 0, 237],
    [6, 156, -108, 87],
    [6, 156, 108, 87],
    [4, 150, 0, 90],
  ] as const)
    box(win, w, h, 4, C.white, x, y, 2);
  box(win, 230, 3, 14, C.white, 0, 84, 7); // sill
  const blindCount = opts.lite ? 10 : 16;
  const blinds = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(206, 4.5, 0.6)), mat(C.blind), blindCount);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.9);
  for (let k = 0; k < blindCount; k++) {
    m4.compose(new THREE.Vector3(0, 232 - k * (opts.lite ? 7.5 : 5), 5), q, new THREE.Vector3(1, 1, 1));
    blinds.setMatrixAt(k, m4);
  }
  win.add(blinds);

  // Rug on the visitor side.
  box(group, 230, 0.6, 160, C.rug, 0, 0, 205);

  /* ---------- Interviewer's desk ---------- */
  const desk = new THREE.Group();
  desk.position.set(0, 0, 60);
  group.add(desk);
  box(desk, 164, 4, 74, C.deskTop, 0, 73, 0);
  box(desk, 4, 73, 70, C.deskDark, -78, 0, 0);
  box(desk, 4, 73, 70, C.deskDark, 78, 0, 0);
  box(desk, 152, 42, 2, C.deskDark, 0, 31, 32); // modesty panel on the visitor side
  // Monitor, angled toward the interviewer.
  const monitor = new THREE.Group();
  monitor.position.set(52, 77, -12);
  monitor.rotation.y = -(Math.PI - 0.82); // screen turned toward the interviewer
  desk.add(monitor);
  box(monitor, 22, 1.5, 16, C.metal, 0, 0, 0);
  box(monitor, 4, 26, 4, C.metal, 0, 1.5, -3);
  box(monitor, 60, 36, 3, C.black, 0, 18, 0);
  const screen = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(56, 32)),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(256, 148, (g) => {
        g.fillStyle = "#16261e";
        g.fillRect(0, 0, 256, 148);
        g.fillStyle = "#2f6b4f";
        g.fillRect(0, 0, 256, 18);
        const r = rng(11);
        for (let k = 0; k < 9; k++) {
          g.fillStyle = k % 3 === 0 ? "#d6a75c" : "#9fdcb9";
          g.globalAlpha = 0.75;
          g.fillRect(14 + (k % 2) * 12, 30 + k * 12, 60 + r() * 150, 5);
        }
      }),
    }),
  );
  materials.set("screen", screen.material as THREE.Material);
  screen.position.set(0, 38, 1.6);
  monitor.add(screen);
  // Keyboard, mouse, papers, mug.
  const kb = box(desk, 42, 1.6, 14, C.black, 4, 77, -14);
  kb.rotation.y = 0.08;
  box(desk, 6, 2, 10, C.black, 34, 77, -12);
  const paper = box(desk, 21, 0.4, 29, C.white, -34, 77, -8);
  paper.rotation.y = -0.2;
  cyl(desk, 4.2, 3.8, 10, 10, C.white, -62, 77, 14);
  cyl(desk, 4.3, 4.3, 2.4, 10, C.fabric, -62, 82, 14);
  // Nameplate facing the visitor: walnut base with a brass-coloured plate.
  const plate = new THREE.Group();
  plate.position.set(-34, 77, 28);
  desk.add(plate);
  box(plate, 36, 2, 8, C.walnut, 0, 0, 0);
  const nameTex = canvasTexture(512, 128, (g) => {
    g.fillStyle = "#2a1f17";
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = "#c9a26a";
    g.lineWidth = 4;
    g.strokeRect(8, 8, 496, 112);
    g.textAlign = "center";
    g.fillStyle = "#f0d49c";
    g.font = "600 50px system-ui, -apple-system, Segoe UI, sans-serif";
    g.fillText(opts.name, 256, 64);
    g.fillStyle = "#d8bf8f";
    g.font = "400 28px system-ui, -apple-system, Segoe UI, sans-serif";
    g.fillText(opts.title.toUpperCase(), 256, 102);
  });
  const face = new THREE.Mesh(geo(new THREE.PlaneGeometry(34, 8.5)), new THREE.MeshLambertMaterial({ map: nameTex }));
  materials.set("nameplate", face.material as THREE.Material);
  face.position.set(0, 6.4, 1.4);
  face.rotation.x = -0.32;
  plate.add(face);
  box(plate, 34, 8.5, 1.5, C.walnut, 0, 2, 0).rotation.x = -0.32;

  /* ---------- Chairs ---------- */
  const officeChair = (x: number, z: number, ry: number, color: number) => {
    const c = new THREE.Group();
    c.position.set(x, 0, z);
    c.rotation.y = ry;
    group.add(c);
    if (opts.lite) cyl(c, 26, 28, 4, 5, C.metal, 0, 0, 0);
    else
      for (let k = 0; k < 5; k++) {
        const leg = box(c, 4, 3, 30, C.metal, 0, 2, 0);
        leg.rotation.y = (k / 5) * Math.PI * 2;
        leg.translateZ(14);
      }
    cyl(c, 2.5, 2.5, 38, 6, C.metal, 0, 4, 0);
    box(c, 52, 8, 50, color, 0, 42, 0);
    const back = box(c, 48, 58, 7, color, 0, 52, -24);
    back.rotation.x = -0.12;
    box(c, 4, 4, 28, C.metal, -27, 62, -2);
    box(c, 4, 4, 28, C.metal, 27, 62, -2);
    return c;
  };
  // The interviewer's chair, pushed back beside them (they stand to greet you).
  const interviewerChair = officeChair(-72, -55, 0.55, C.fabric);
  // Visitor chair on the camera side, facing the desk.
  const visitor = new THREE.Group();
  // The camera "sits" here at the end of the walk-in.
  visitor.position.set(0, 0, 268);
  visitor.rotation.y = Math.PI;
  group.add(visitor);
  for (const [x, z] of [
    [-21, -19],
    [21, -19],
    [-21, 19],
    [21, 19],
  ])
    box(visitor, 3.5, 44, 3.5, C.walnut, x, 0, z);
  box(visitor, 50, 8, 48, C.fabricLight, 0, 44, 0);
  box(visitor, 50, 40, 6, C.fabricLight, 0, 56, -24);

  /* ---------- Bookshelf ---------- */
  const shelf = new THREE.Group();
  shelf.position.set(205, 0, -132);
  group.add(shelf);
  box(shelf, 3, 196, 32, C.walnut, -46, 0, 0);
  box(shelf, 3, 196, 32, C.walnut, 46, 0, 0);
  box(shelf, 95, 196, 2, C.slatBack, 0, 0, -15);
  const shelfYs = [4, 44, 84, 124, 164, 193];
  for (const y of shelfYs) box(shelf, 92, 3, 30, C.walnut, 0, y, 0);
  const books: { w: number; h: number; x: number; y: number; tilt: number; color: number }[] = [];
  for (let s = 0; s < shelfYs.length - 1; s++) {
    let x = -42;
    const end = opts.lite ? 10 : 40;
    while (x < end) {
      const w = opts.lite ? 14 + rand() * 10 : 3 + rand() * 4;
      const h = 22 + rand() * 12;
      books.push({ w, h, x: x + w / 2, y: shelfYs[s] + 3, tilt: !opts.lite && rand() < 0.08 ? 0.25 : 0, color: BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)] });
      x += w + 0.6;
    }
  }
  const bookMesh = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(1, 1, 22)), mat(0xffffff, {}, "books"), books.length);
  const col = new THREE.Color();
  books.forEach((b, k) => {
    m4.compose(
      new THREE.Vector3(b.x, b.y + b.h / 2, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), b.tilt),
      new THREE.Vector3(b.w, b.h, 1),
    );
    bookMesh.setMatrixAt(k, m4);
    bookMesh.setColorAt(k, col.setHex(b.color));
  });
  shelf.add(shadow(bookMesh));
  // A small plant and a sphere ornament on the top shelf.
  cyl(shelf, 7, 5.5, 10, 8, C.pot, 26, 196, 2);
  const sprig = new THREE.Mesh(geo(new THREE.IcosahedronGeometry(9, 0)), mat(C.leafLight));
  sprig.position.set(26, 212, 2);
  shelf.add(shadow(sprig));

  /* ---------- Plant ---------- */
  const plant = new THREE.Group();
  plant.position.set(-245, 0, -100);
  group.add(plant);
  cyl(plant, 22, 16, 42, 8, C.pot, 0, 0, 0);
  const leafGeo = geo(new THREE.ConeGeometry(11, 70, 4));
  const leaves = opts.lite ? 5 : 9;
  for (let k = 0; k < leaves; k++) {
    const leaf = new THREE.Mesh(leafGeo, mat(k % 2 ? C.leaf : C.leafLight));
    const a = (k / leaves) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 8, 72 + (k % 3) * 8, Math.sin(a) * 8);
    leaf.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
    leaf.scale.set(1, 1 + (k % 3) * 0.2, 0.45);
    plant.add(shadow(leaf));
  }

  /* ---------- Pendant lamps ---------- */
  const lampGeo = geo(new THREE.ConeGeometry(20, 22, 12, 1, true));
  const lampMat = new THREE.MeshLambertMaterial({ color: C.fabric, side: THREE.DoubleSide });
  materials.set("lamp", lampMat);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0 });
  materials.set("bulb", bulbMat);
  const lamp = (x: number, z: number, drop: number) => {
    cyl(group, 0.4, 0.4, 300 - drop, 4, C.black, x, drop, z);
    const shade = new THREE.Mesh(lampGeo, lampMat);
    shade.position.set(x, drop - 4, z);
    group.add(shade);
    const bulb = new THREE.Mesh(geo(new THREE.SphereGeometry(6, 10, 6)), bulbMat);
    bulb.position.set(x, drop - 14, z);
    group.add(bulb);
  };
  lamp(-35, 70, 232);
  if (!opts.lite) lamp(40, 70, 226);

  /* ---------- Framed certificate ---------- */
  const cert = new THREE.Group();
  cert.position.set(-122, 142, -141); // hung on the slat wall, in the seated view
  group.add(cert);
  box(cert, 52, 40, 2.5, C.frame, 0, 0, 0);
  const certFace = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(45, 33)),
    new THREE.MeshLambertMaterial({
      map: canvasTexture(256, 188, (g) => {
        g.fillStyle = "#fbf6ea";
        g.fillRect(0, 0, 256, 188);
        g.strokeStyle = "#c9a26a";
        g.lineWidth = 5;
        g.strokeRect(10, 10, 236, 168);
        g.fillStyle = "#1d4b35";
        g.textAlign = "center";
        g.font = "700 20px Georgia, serif";
        g.fillText("CERTIFICATE", 128, 56);
        g.font = "400 12px Georgia, serif";
        g.fillText("of excellence", 128, 76);
        g.fillStyle = "#8a7a64";
        for (let k = 0; k < 3; k++) g.fillRect(60, 98 + k * 14, 136, 3);
        g.fillStyle = "#d08a2c";
        g.beginPath();
        g.arc(200, 148, 14, 0, Math.PI * 2);
        g.fill();
      }),
    }),
  );
  materials.set("cert", certFace.material as THREE.Material);
  certFace.position.set(0, 20, 1.4);
  cert.add(certFace);

  /* ---------- Desktop-only extras: sofa and water cooler ---------- */
  if (!opts.lite) {
    const sofa = new THREE.Group();
    sofa.position.set(-255, 0, 330);
    sofa.rotation.y = Math.PI / 2;
    group.add(sofa);
    box(sofa, 170, 40, 75, C.sofa, 0, 6, 0);
    box(sofa, 170, 42, 18, C.sofa, 0, 40, -30);
    box(sofa, 16, 26, 75, C.sofa, -86, 40, 0);
    box(sofa, 16, 26, 75, C.sofa, 86, 40, 0);
    box(sofa, 74, 12, 62, C.fabricLight, -38, 46, 6);
    box(sofa, 74, 12, 62, C.fabricLight, 38, 46, 6);
    for (const x of [-80, 80]) for (const z of [-30, 30]) box(sofa, 4, 6, 4, C.walnut, x, 0, z);

    const cooler = new THREE.Group();
    cooler.position.set(262, 0, 20);
    group.add(cooler);
    box(cooler, 32, 96, 32, C.white, 0, 0, 0);
    box(cooler, 16, 10, 2, C.metal, 0, 62, 16.5);
    const bottle = new THREE.Mesh(
      geo(new THREE.CylinderGeometry(14, 14, 40, 10)),
      new THREE.MeshLambertMaterial({ color: C.water, transparent: true, opacity: 0.6 }),
    );
    materials.set("water", bottle.material as THREE.Material);
    bottle.position.set(0, 96 + 20, 0);
    cooler.add(bottle);
  }

  /* ---------- Lights: soft sky fill, warm daylight from the window, a touch of fill from the visitor side ---------- */
  group.add(new THREE.HemisphereLight(0xfff4e6, 0x6e5440, 1.7));
  const sun = new THREE.DirectionalLight(0xffeed8, 2.1);
  sun.position.set(-420, 330, 170);
  sun.target.position.set(0, 60, 40);
  group.add(sun, sun.target);
  if (opts.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -320;
    cam.right = 320;
    cam.top = 320;
    cam.bottom = -320;
    cam.near = 50;
    cam.far = 1100;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.8;
    sun.shadow.radius = 3;
  }
  const fill = new THREE.DirectionalLight(0xffffff, 0.55);
  fill.position.set(160, 220, 520);
  group.add(fill);
  if (!opts.lite) {
    // Warm pool of light from the pendants over the desk (no falloff; cut off past 380cm).
    const glow = new THREE.PointLight(0xffd29a, 0.9, 380, 0);
    glow.position.set(0, 200, 70);
    group.add(glow);
  }

  return {
    group,
    interviewerChair,
    dispose() {
      sun.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
}
