"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIPS, MIXAMO_SOURCE, POLYGON_BONES, POLYGON_TEXTURE, avatarById, type AvatarInfo } from "@/lib/avatars";
import { speechActivity } from "@/lib/speech";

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

/* ---------- Component ---------- */
interface Controls {
  setSpeaking(on: boolean): void;
  cue(kind: "greet" | "handshake"): void;
}

export default function Interviewer3D({
  avatarId,
  speaking,
  cue,
  className = "",
}: {
  avatarId: string;
  speaking: boolean;
  cue: Cue;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<Controls | null>(null);
  const want = useRef({ speaking, cue });
  const [status, setStatus] = useState<Status>("loading");
  const avatar = avatarById(avatarId);

  useEffect(() => {
    want.current.speaking = speaking;
    ctl.current?.setSpeaking(speaking);
  }, [speaking]);

  useEffect(() => {
    want.current.cue = cue;
    if (cue) ctl.current?.cue(cue.kind);
  }, [cue]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let raf = 0;
    let visible = true;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      queueMicrotask(() => !disposed && setStatus("fallback"));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = "block size-full";
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 1, 2000);
    // Waist-up framing with room above the head for waves and gestures.
    camera.position.set(0, 142, 305);
    camera.lookAt(0, 124, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8888aa, 2.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(80, 220, 260);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa5b4fc, 1.2);
    rim.position.set(-160, 180, -120);
    scene.add(rim);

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

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).frustumCulled = false;
      });
      scene.add(shown);
      const chest = shown.getObjectByName(info.rig === "polygon" ? "spine_03" : "mixamorigSpine2");
      return { src, retarget, head, chest, talk0, greet, listen };
    }

    (async () => {
      let rig: Awaited<ReturnType<typeof build>>;
      try {
        rig = await build(avatar);
      } catch {
        try {
          rig = await build(avatarById("beta"));
        } catch {
          if (!disposed) setStatus("fallback");
          return;
        }
      }
      if (disposed) return;

      const mixer = new THREE.AnimationMixer(rig.src);
      const acts: Partial<Record<"idle" | "talk0" | "talk1" | "greet" | "handshake", THREE.AnimationAction>> = {
        idle: mixer.clipAction(rig.listen),
        talk0: mixer.clipAction(rig.talk0),
        greet: mixer.clipAction(rig.greet),
      };
      let current: THREE.AnimationAction | null = null;
      let oneShot = false;
      let talkIdx = 0;

      const base = () =>
        want.current.speaking && !reduceMotion ? (talkIdx && acts.talk1 ? acts.talk1 : acts.talk0)! : acts.idle!;
      const fadeTo = (a: THREE.AnimationAction, d = 0.4) => {
        if (a === current) return;
        // The listening pose is a single held frame.
        a.reset().setEffectiveTimeScale(a === acts.idle ? 0 : 1).setEffectiveWeight(1).fadeIn(d).play();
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
      mixer.addEventListener("finished", (e) => {
        if (e.action === current && oneShot) {
          oneShot = false;
          fadeTo(base());
        }
      });
      mixer.addEventListener("loop", (e) => {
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

      // Extra clips load in the background.
      void Promise.allSettled([loadClip(CLIPS.talk[1]), loadClip(CLIPS.handshake)]).then(([t1, h]) => {
        if (disposed) return;
        if (t1.status === "fulfilled") acts.talk1 = mixer.clipAction(t1.value);
        if (h.status === "fulfilled") acts.handshake = mixer.clipAction(h.value);
        // A handshake requested while loading still plays.
        if (want.current.cue?.kind === "handshake" && !oneShot && acts.handshake) playCue("handshake");
      });

      const clock = new THREE.Clock();
      let t = 0;
      const frame = () => {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(clock.getDelta(), 0.1);
        if (!visible || document.hidden) return;
        t += dt;
        mixer.update(dt);
        rig.retarget?.();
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
        renderer.render(scene, camera);
      };
      frame();
    })();

    return () => {
      disposed = true;
      ctl.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m && !Array.isArray(m) && m.type === "MeshLambertMaterial") m.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Rebuild only when the character changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar.id]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <span className="size-8 animate-spin rounded-full border-2 border-brand/30 border-t-brand" aria-hidden="true" />
          <span className="sr-only">Loading interviewer</span>
        </div>
      )}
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
    </div>
  );
}
