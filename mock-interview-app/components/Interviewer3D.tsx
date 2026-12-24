"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIPS, MIXAMO_SOURCE, POLYGON_BONES, POLYGON_TEXTURE, avatarById, type AvatarInfo } from "@/lib/avatars";
import { speechActivity } from "@/lib/speech";
import { buildChair, buildOffice, CHAIR_SEAT, type Office } from "./office/buildOffice";
import type { InterviewerPose } from "@/lib/types";

export type Cue = { kind: "greet" | "handshake"; key: number } | null;
type Status = "loading" | "ready" | "fallback";

/* ---------- Asset cache (shared across mounts) ---------- */
const manager = new THREE.LoadingManager();
// FBX files reference their textures by absolute paths from the artist's machine;
// redirect any image to the POLYGON atlas so nothing 404s.
manager.setURLModifier((url) => (/\.(png|tga|jpe?g|psd)$/i.test(url) ? POLYGON_TEXTURE : url));
const fbxCache = new Map<string, Promise<THREE.Group>>();
const clipCache = new Map<string, Promise<THREE.AnimationClip>>();
let atlas: Promise<THREE.Texture> | null = null;

function loadFbx(url: string) {
  let p = fbxCache.get(url);
  if (!p) {
    p = new FBXLoader(manager).loadAsync(encodeURI(url));
    p.catch(() => fbxCache.delete(url));
    fbxCache.set(url, p);
  }
  return p;
}

/** First non-empty clip, with horizontal root motion removed so the avatar stays in frame. */
function loadClip(url: string) {
  let p = clipCache.get(url);
  if (!p) {
    p = loadFbx(url).then((g) => {
      const src = g.animations.find((a) => a.tracks.length);
      if (!src) throw new Error(`No animation in ${url}`);
      const clip = src.clone();
      clip.name = url;
      const hips = clip.tracks.find((t) => t.name.endsWith("Hips.position"));
      if (hips) {
        const v = hips.values;
        for (let k = 0; k < v.length; k += 3) {
          v[k] = v[0];
          v[k + 2] = v[2];
        }
      }
      return clip;
    });
    p.catch(() => clipCache.delete(url));
    clipCache.set(url, p);
  }
  return p;
}

/* ---------- Seated pose: lower body from "Sitting Idle", upper body from the other clips ---------- */
/** Mixamo tracks the seated pose keeps: hips, lowest spine bone and legs. */
const LOWER_BODY = /^mixamorig(Hips|Spine|(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End))\./;

/** A copy of `clip` with only the lower-body tracks (lower = true) or only the upper-body ones. */
function bodyPart(clip: THREE.AnimationClip, lower: boolean) {
  const part = clip.clone();
  part.name = `${clip.name}#${lower ? "lower" : "upper"}`;
  part.tracks = part.tracks.filter((t) => LOWER_BODY.test(t.name) === lower);
  return part;
}

function loadAtlas() {
  if (!atlas) {
    atlas = new THREE.TextureLoader().loadAsync(POLYGON_TEXTURE).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    atlas.catch(() => (atlas = null));
  }
  return atlas;
}

/* ---------- Retargeting: Mixamo skeleton → POLYGON skeleton ---------- */
// Copies each bone's world-space rotation change since the rest pose (both rigs are T-posed).
function makeRetarget(src: THREE.Object3D, tgt: THREE.Object3D) {
  src.updateMatrixWorld(true);
  tgt.updateMatrixWorld(true);
  const srcHeight = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3()).y || 1;
  const tgtHeight = new THREE.Box3().setFromObject(tgt).getSize(new THREE.Vector3()).y || 1;
  const bonePair = (m: string) => [src.getObjectByName(`mixamorig${m}`), tgt.getObjectByName(POLYGON_BONES[m])] as const;
  const pairs = Object.keys(POLYGON_BONES).flatMap((m) => {
    const [s, t] = bonePair(m);
    if (!s || !t || !t.parent) return [];
    const [as, at] = AIM[m] ? bonePair(AIM[m]) : [undefined, undefined];
    return [
      {
        s,
        t,
        parent: t.parent,
        aim: as && at ? ([as, at] as const) : null,
        sRestInv: s.getWorldQuaternion(new THREE.Quaternion()).invert(),
        tRest: t.getWorldQuaternion(new THREE.Quaternion()),
        sRestPos: s.getWorldPosition(new THREE.Vector3()),
        tRestPos: t.getWorldPosition(new THREE.Vector3()),
        hips: m === "Hips",
      },
    ];
  });
  const q = new THREE.Quaternion();
  const pq = new THREE.Quaternion();
  const swing = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const ratio = tgtHeight / srcHeight;
  const setWorld = (t: THREE.Object3D, parent: THREE.Object3D, world: THREE.Quaternion) => {
    parent.getWorldQuaternion(pq).invert();
    t.quaternion.copy(pq.multiply(world));
    t.updateMatrixWorld(true);
  };
  return () => {
    src.updateMatrixWorld(true);
    for (const p of pairs) {
      // 1. Same rotation change since the rest pose (keeps the bone's twist).
      p.s.getWorldQuaternion(q).multiply(p.sRestInv).multiply(p.tRest);
      if (p.hips) {
        p.s.getWorldPosition(v);
        v.set(p.tRestPos.x, p.tRestPos.y + (v.y - p.sRestPos.y) * ratio, p.tRestPos.z);
        p.t.position.copy(p.parent.worldToLocal(v));
      }
      setWorld(p.t, p.parent, q);
      // 2. Swing the bone so it points exactly where the source bone points. The two rigs'
      //    rest poses differ slightly, and without this the error shows as wide arms and splayed legs.
      if (p.aim) {
        p.aim[0].getWorldPosition(a).sub(p.s.getWorldPosition(v)).normalize();
        p.aim[1].getWorldPosition(b).sub(p.t.getWorldPosition(v)).normalize();
        swing.setFromUnitVectors(b, a);
        setWorld(p.t, p.parent, p.t.getWorldQuaternion(q).premultiply(swing));
      }
    }
  };
}

/** Mixamo bone → child bone that gives its direction (used for the swing correction). */
const AIM: Record<string, string> = {
  Spine: "Spine1",
  Spine1: "Spine2",
  Spine2: "Neck",
  Neck: "Head",
  LeftShoulder: "LeftArm",
  LeftArm: "LeftForeArm",
  LeftForeArm: "LeftHand",
  LeftHand: "LeftHandMiddle1",
  RightShoulder: "RightArm",
  RightArm: "RightForeArm",
  RightForeArm: "RightHand",
  RightHand: "RightHandMiddle1",
  LeftUpLeg: "LeftLeg",
  LeftLeg: "LeftFoot",
  LeftFoot: "LeftToeBase",
  RightUpLeg: "RightLeg",
  RightLeg: "RightFoot",
  RightFoot: "RightToeBase",
};

/** Small nod around the world X axis, layered on top of the animation. */
function nod(bone: THREE.Object3D, angle: number) {
  if (!bone.parent || Math.abs(angle) < 1e-4) return;
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
  const parentInv = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(parentInv.multiply(turn.multiply(world)));
}

/* ---------- Office camera: walk in from the door, then sit down facing the desk ---------- */
/** Seated, eye-level framing over the desk (cm). */
const SEAT = { pos: new THREE.Vector3(0, 122, 262), look: new THREE.Vector3(0, 128, 0), fov: 30 };
/** Doorway on the right-hand front of the room. */
const DOOR = { pos: new THREE.Vector3(215, 166, 530), look: new THREE.Vector3(-30, 140, 0), fov: 52 };
const WALK_PATH = new THREE.CatmullRomCurve3([
  DOOR.pos.clone(),
  new THREE.Vector3(150, 165, 420),
  new THREE.Vector3(55, 164, 330),
  new THREE.Vector3(6, 160, 290),
]);
const WALK_S = 2.4;
const SIT_S = 0.9;
const ENTRANCE_S = WALK_S + SIT_S;
/** Longest wait for the avatar before the interview starts anyway (seconds). */
const LOAD_TIMEOUT_MS = 9000;

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

/** Camera pose at entrance time t (seconds). */
function entrancePose(t: number, out: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }) {
  if (t < WALK_S) {
    const p = easeInOut(t / WALK_S);
    WALK_PATH.getPointAt(p, out.pos);
    // A gentle step bob that fades out as you arrive.
    out.pos.y += Math.sin(p * Math.PI * 9) * 1.6 * (1 - p);
    out.look.lerpVectors(DOOR.look, SEAT.look, p * 0.85);
    out.fov = DOOR.fov + (SEAT.fov + 8 - DOOR.fov) * p;
  } else {
    const p = easeOut(Math.min(1, (t - WALK_S) / SIT_S));
    out.pos.lerpVectors(WALK_PATH.getPointAt(1), SEAT.pos, p);
    out.look.lerpVectors(DOOR.look.clone().lerp(SEAT.look, 0.85), SEAT.look, p);
    out.fov = SEAT.fov + 8 - 8 * p;
  }
  return out;
}

/* ---------- Component ---------- */
interface Controls {
  setSpeaking(on: boolean): void;
  cue(kind: "greet" | "handshake"): void;
}

type Phase = "arriving" | "walking" | "seated";

export default function Interviewer3D({
  avatarId,
  speaking,
  cue,
  className = "",
  variant = "portrait",
  entrance = false,
  onEntered,
  pose = "stand",
}: {
  avatarId: string;
  speaking: boolean;
  cue: Cue;
  className?: string;
  /** "portrait": the avatar alone (setup preview). "office": the interview room with a walk-in. */
  variant?: "portrait" | "office";
  /** Office only: play the walk-in from the door (skipped automatically with reduced motion). */
  entrance?: boolean;
  /** Office only: called once when the camera has settled (or the walk-in was skipped or failed). */
  onEntered?: () => void;
  /** Standing behind the desk, or seated on a chair. */
  pose?: InterviewerPose;
}) {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controls | null>(null);
  const want = useRef({ speaking, cue });
  const entered = useRef(onEntered);
  const skipRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<Status>("loading");
  const [phase, setPhase] = useState<Phase>(variant === "office" && entrance ? "arriving" : "seated");
  const avatar = avatarById(avatarId);
  const office = variant === "office";
  const sit = pose === "sit";

  useEffect(() => {
    entered.current = onEntered;
  }, [onEntered]);

  useEffect(() => {
    want.current.speaking = speaking;
    ctl.current?.setSpeaking(speaking);
  }, [speaking]);

  useEffect(() => {
    want.current.cue = cue;
    if (cue) ctl.current?.cue(cue.kind);
  }, [cue]);

  // Esc skips the walk-in.
  useEffect(() => {
    if (phase === "seated") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let raf = 0;
    let visible = true;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Phones and touch tablets get a lighter room: no shadows, fewer props, lower pixel ratio.
    const lite = office && window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;

    /* Entrance state (office only). */
    let walkFrom = -1; // seconds into the render loop when the walk started; -1 = not started
    let seated = !office || !entrance || reduceMotion;
    let greeted = false;
    let notified = false;
    const notifyEntered = () => {
      if (notified) return;
      notified = true;
      entered.current?.();
    };
    let playCueRef: ((kind: "greet" | "handshake") => void) | null = null;
    const greetOnce = () => {
      if (greeted || !playCueRef) return;
      greeted = true;
      playCueRef("greet");
    };
    const finishEntrance = () => {
      if (seated && notified) return;
      seated = true;
      if (!disposed) setPhase("seated");
      greetOnce();
      notifyEntered();
    };
    skipRef.current = finishEntrance;
    if (office && seated)
      queueMicrotask(() => {
        if (disposed) return;
        setPhase("seated");
        notifyEntered();
      });

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: !office,
        powerPreference: office && !lite ? "high-performance" : "low-power",
      });
    } catch {
      queueMicrotask(() => {
        if (disposed) return;
        setStatus("fallback");
        setPhase("seated");
        notifyEntered();
      });
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1.5 : 2));
    renderer.domElement.className = "block size-full";
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 1, 2000);
    let room: Office | null = null;
    const pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: SEAT.fov };

    if (office) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      if (!lite) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
      }
      scene.background = new THREE.Color(0xefe5d6);
      room = buildOffice({
        lite,
        shadows: !lite,
        name: avatar.name,
        title: avatar.title,
        anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
      });
      scene.add(room.group);
      const start = seated ? SEAT : DOOR;
      pose.pos.copy(start.pos);
      pose.look.copy(start.look);
      pose.fov = start.fov;
    } else {
      // Standing: waist-up framing with room above the head for waves and gestures.
      // Seated: lower, to show the whole figure on its chair.
      if (sit) {
        camera.position.set(0, 104, 330);
        camera.lookAt(0, 84, 0);
      } else {
        camera.position.set(0, 142, 305);
        camera.lookAt(0, 124, 0);
      }
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8888aa, 2.4));
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(80, 220, 260);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xa5b4fc, 1.2);
      rim.position.set(-160, 180, -120);
      scene.add(rim);
    }
    const applyPose = () => {
      camera.position.copy(pose.pos);
      camera.lookAt(pose.look);
      if (camera.fov !== pose.fov) {
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
      }
    };
    if (office) applyPose();

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    // Don't keep the room waiting forever on a slow connection.
    const loadTimer = office && !seated ? window.setTimeout(finishEntrance, LOAD_TIMEOUT_MS) : 0;

    async function build(info: AvatarInfo) {
      // The Mixamo rig always drives the motion; POLYGON characters copy it.
      const [srcGroup, talk0, greet] = await Promise.all([loadFbx(MIXAMO_SOURCE), loadClip(CLIPS.talk[0]), loadClip(CLIPS.greet)]);
      // Listening pose: the greeting's first frame is a calm, neutral stance. It's held still,
      // and breathing and small nods are added in the render loop.
      const listen = greet.clone();
      listen.name = "listen";
      const src = cloneSkinned(srcGroup);
      let shown: THREE.Object3D = src;
      let head = src.getObjectByName("mixamorigHead");
      let retarget: (() => void) | null = null;

      if (info.rig === "polygon") {
        const [charGroup, map] = await Promise.all([loadFbx(info.file), loadAtlas()]);
        const tgt = cloneSkinned(charGroup);
        tgt.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            const mesh = o as THREE.Mesh;
            mesh.material = new THREE.MeshLambertMaterial({ map });
            mesh.frustumCulled = false;
          }
        });
        src.visible = false;
        scene.add(src);
        retarget = makeRetarget(src, tgt);
        shown = tgt;
        head = tgt.getObjectByName("head");
      }
      shown.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).frustumCulled = false;
          if (office && !lite) (o as THREE.Mesh).castShadow = true;
        }
      });
      scene.add(shown);
      const chest = shown.getObjectByName(info.rig === "polygon" ? "spine_03" : "mixamorigSpine2");
      const hips = shown.getObjectByName(info.rig === "polygon" ? "Pelvis" : "mixamorigHips");
      // Seated: without the clip, fall back to standing rather than failing.
      const sitClip = sit ? await loadClip(CLIPS.sit).catch(() => null) : null;
      return { src, retarget, head, chest, hips, talk0, greet, listen, sitClip };
    }

    type Rig = Awaited<ReturnType<typeof build>>;
    let rig: Rig | null = null;
    let chairDispose: (() => void) | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    const acts: Partial<Record<"idle" | "talk0" | "talk1" | "greet" | "handshake", THREE.AnimationAction>> = {};
    /** Seated only: the chair, placed under the hips once the pose has been applied. */
    let chair: ReturnType<typeof buildChair> | null = null;
    let chairFrames = 0;
    const placeChair = () => {
      if (!chair || !rig?.hips || chairFrames++ < 2) return;
      const p = rig.hips.getWorldPosition(new THREE.Vector3());
      // The hip joint sits ~9 cm above the seat; the chair sits a little behind it.
      chair.group.scale.y = THREE.MathUtils.clamp((p.y - 9) / CHAIR_SEAT, 0.6, 1.4);
      chair.group.position.set(p.x, 0, p.z + 6);
      chair.group.visible = true;
      chair = null; // placed once; the scene still holds it
    };

    /* Render loop: starts at once in the office (the room shows while the avatar loads). */
    let last = performance.now();
    let t = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const nowMs = performance.now();
      const dt = Math.min((nowMs - last) / 1000, 0.1);
      last = nowMs;
      if (!visible || document.hidden) return;
      t += dt;
      if (office) {
        if (!seated && walkFrom >= 0) {
          const e = t - walkFrom;
          // The interviewer looks up and greets you as you cross the room.
          if (e > WALK_S * 0.45) greetOnce();
          if (e >= ENTRANCE_S) finishEntrance();
          else entrancePose(e, pose);
        }
        if (seated) {
          pose.pos.copy(SEAT.pos);
          pose.look.copy(SEAT.look);
          pose.fov = SEAT.fov;
        }
        applyPose();
      }
      if (rig && mixer) {
        mixer.update(dt);
        rig.retarget?.();
        placeChair();
        // Listening: slow breathing plus an attentive "mm-hmm" nod every few seconds.
        const listenWeight = acts.idle!.enabled ? acts.idle!.getEffectiveWeight() : 0;
        if (listenWeight > 0.01 && !reduceMotion) {
          if (rig.chest) nod(rig.chest, 0.015 * Math.sin(t * 1.6) * listenWeight);
          const beat = (t % 4.5) / 4.5;
          const mmHmm = beat > 0.82 ? Math.sin(((beat - 0.82) / 0.18) * Math.PI * 2) * 0.06 : 0;
          if (rig.head) nod(rig.head, (0.02 * Math.sin(t * 0.7) + Math.max(0, mmHmm)) * listenWeight);
        }
        if (rig.head && !reduceMotion) {
          speechActivity.pulse *= Math.pow(0.02, dt);
          const talking = want.current.speaking;
          nod(rig.head, 0.07 * speechActivity.pulse + (talking ? 0.02 * Math.sin(t * 7) : 0));
        }
      }
      if (office || rig) renderer.render(scene, camera);
    };
    if (office) frame();

    (async () => {
      let built: Rig;
      try {
        built = await build(avatar);
      } catch {
        try {
          built = await build(avatarById("beta"));
        } catch {
          if (disposed) return;
          setStatus("fallback");
          if (office) finishEntrance();
          return;
        }
      }
      if (disposed) return;
      rig = built;

      mixer = new THREE.AnimationMixer(rig.src);
      // Seated: "Sitting Idle" always drives the hips and legs; every other clip moves only the upper body.
      const seated = !!rig.sitClip;
      const upper = (c: THREE.AnimationClip) => (seated ? bodyPart(c, false) : c);
      if (rig.sitClip) {
        mixer.clipAction(bodyPart(rig.sitClip, true)).setEffectiveTimeScale(reduceMotion ? 0 : 1).play();
        acts.idle = mixer.clipAction(bodyPart(rig.sitClip, false));
        const c = buildChair({ lite, shadows: office && !lite });
        c.group.visible = false;
        scene.add(c.group);
        chair = c;
        chairDispose = c.dispose;
        if (room) room.interviewerChair.visible = false;
      } else acts.idle = mixer.clipAction(rig.listen);
      acts.talk0 = mixer.clipAction(upper(rig.talk0));
      acts.greet = mixer.clipAction(upper(rig.greet));
      const m = mixer;
      let current: THREE.AnimationAction | null = null;
      let oneShot = false;
      let talkIdx = 0;

      const base = () =>
        want.current.speaking && !reduceMotion ? (talkIdx && acts.talk1 ? acts.talk1 : acts.talk0)! : acts.idle!;
      const fadeTo = (a: THREE.AnimationAction, d = 0.4) => {
        if (a === current) return;
        // The standing listening pose is a single held frame; the seated one is the looping "Sitting Idle".
        a.reset().setEffectiveTimeScale(a === acts.idle && (!seated || reduceMotion) ? 0 : 1).setEffectiveWeight(1).fadeIn(d).play();
        current?.fadeOut(d);
        current = a;
        el.dataset.anim = a.getClip().name;
      };
      const playCue = (kind: "greet" | "handshake") => {
        const a = acts[kind];
        if (!a || reduceMotion) return;
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
        oneShot = true;
        a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(0.3).play();
        if (current !== a) current?.fadeOut(0.3);
        current = a;
        el.dataset.anim = a.getClip().name;
      };
      playCueRef = playCue;
      m.addEventListener("finished", (e) => {
        if (e.action === current && oneShot) {
          oneShot = false;
          fadeTo(base());
        }
      });
      m.addEventListener("loop", (e) => {
        // Alternate the two talking clips so long answers don't look repetitive.
        if (e.action === current && want.current.speaking && acts.talk1) {
          talkIdx ^= 1;
          fadeTo(base(), 0.5);
        }
      });

      ctl.current = {
        setSpeaking: () => {
          if (!oneShot) fadeTo(base());
        },
        cue: playCue,
      };
      fadeTo(base(), 0);
      if (want.current.cue) playCue(want.current.cue.kind);
      setStatus("ready");

      if (office) {
        // The walk-in starts once the interviewer is there to greet you.
        if (seated) greetOnce();
        else {
          clearTimeout(loadTimer);
          walkFrom = t;
          setPhase("walking");
        }
      } else frame();

      // Extra clips load in the background.
      void Promise.allSettled([loadClip(CLIPS.talk[1]), loadClip(CLIPS.handshake)]).then(([t1, h]) => {
        if (disposed) return;
        if (t1.status === "fulfilled") acts.talk1 = m.clipAction(upper(t1.value));
        if (h.status === "fulfilled") acts.handshake = m.clipAction(upper(h.value));
        // A handshake requested while loading still plays.
        if (want.current.cue?.kind === "handshake" && !oneShot && acts.handshake) playCue("handshake");
      });
    })();

    return () => {
      disposed = true;
      ctl.current = null;
      skipRef.current = () => {};
      cancelAnimationFrame(raf);
      clearTimeout(loadTimer);
      ro.disconnect();
      io.disconnect();
      mixer?.stopAllAction();
      scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material;
        // Avatar materials are per mount; geometry and the atlas are shared through the cache.
        if (mat && !Array.isArray(mat) && mat.type === "MeshLambertMaterial" && (o as THREE.SkinnedMesh).isSkinnedMesh) mat.dispose();
      });
      chairDispose?.();
      room?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Rebuild only when the character, the pose or the scene type changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar.id, office, sit]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {status === "loading" &&
        (office ? (
          <div className="absolute inset-0 grid place-items-center bg-bg/90 backdrop-blur-sm" role="status">
            <div className="flex flex-col items-center gap-3 text-center">
              <span className="grid size-11 place-items-center rounded-xl bg-brand text-on-brand shadow-[var(--card-shadow)]" aria-hidden="true">
                <span className="size-5 animate-spin rounded-full border-2 border-on-brand/30 border-t-on-brand" />
              </span>
              <p className="font-display text-sm font-semibold text-fg">Preparing the interview room…</p>
              <p className="text-xs text-muted-foreground">{avatar.name} will be with you in a moment.</p>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <span className="size-8 animate-spin rounded-full border-2 border-brand/30 border-t-brand" aria-hidden="true" />
            <span className="sr-only">Loading interviewer</span>
          </div>
        ))}
      {status === "fallback" && (
        <div className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <span
            className={`grid size-24 place-items-center rounded-full bg-brand text-3xl font-bold text-on-brand ${
              speaking ? "ring-8 ring-brand/30 motion-safe:animate-pulse" : ""
            }`}
          >
            {avatar.name[0]}
          </span>
        </div>
      )}
      {office && phase !== "seated" && status !== "fallback" && (
        <button
          type="button"
          onClick={() => skipRef.current()}
          className="absolute top-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-black/60 px-4 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-black/70"
        >
          Skip
          <kbd className="rounded border border-white/30 px-1.5 font-mono text-[10px] leading-4">Esc</kbd>
        </button>
      )}
    </div>
  );
}
