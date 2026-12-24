// Interviewer avatars and the Mixamo animation clips they share.
// POLYGON Office characters (Synty) are licensed assets kept out of git; when they
// are missing the app falls back to the Mixamo "Beta" character, then to a 2D badge.

export type AvatarId = "business-f" | "business-m" | "boss-f" | "boss-m" | "dev-f" | "dev-m" | "beta";

export interface AvatarInfo {
  id: AvatarId;
  name: string;
  title: string;
  voice: "female" | "male";
  /** FBX file served from /public. */
  file: string;
  /** "polygon" characters are retargeted from the Mixamo rig at runtime. */
  rig: "polygon" | "mixamo";
}

const P = "/avatars/polygon/";

export const AVATARS: AvatarInfo[] = [
  { id: "business-f", name: "Maya", title: "Hiring Manager", voice: "female", file: `${P}SK_Chr_Business_Female_01.fbx`, rig: "polygon" },
  { id: "business-m", name: "Daniel", title: "Recruiter", voice: "male", file: `${P}SK_Chr_Business_Male_01.fbx`, rig: "polygon" },
  { id: "boss-f", name: "Diana", title: "Head of Engineering", voice: "female", file: `${P}SK_Chr_Boss_Female_01.fbx`, rig: "polygon" },
  { id: "boss-m", name: "Marcus", title: "CTO", voice: "male", file: `${P}SK_Chr_Boss_Male_01.fbx`, rig: "polygon" },
  { id: "dev-f", name: "Priya", title: "Senior Engineer", voice: "female", file: `${P}SK_Chr_Developer_Female_01.fbx`, rig: "polygon" },
  { id: "dev-m", name: "Leo", title: "Tech Lead", voice: "male", file: `${P}SK_Chr_Developer_Male_01.fbx`, rig: "polygon" },
  { id: "beta", name: "Beta", title: "Interview Bot", voice: "male", file: "/mixamo/Talking.fbx", rig: "mixamo" },
];

export const POLYGON_TEXTURE = `${P}PolygonOffice_Texture_01_A.png`;

/** Mixamo clips (FBX "with skin" downloads; only the animation is used).
 *  The listening pose is the greeting's first frame ("Sad Idle" looked dejected, so it is not used). */
export const CLIPS = {
  talk: ["/mixamo/Talking.fbx", "/mixamo/Talking (1).fbx"],
  greet: "/mixamo/Standing Greeting.fbx",
  handshake: "/mixamo/Shaking Hands 2.fbx",
  /** Seated pose: drives the hips and legs; the other clips then move only the upper body. */
  sit: "/mixamo/Sitting Idle.fbx",
} as const;

/** The Mixamo skeleton that drives every avatar (Beta, from the Talking clip). */
export const MIXAMO_SOURCE = CLIPS.talk[0];

export const avatarById = (id: string) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];

/** Mixamo bone (without the "mixamorig" prefix) → POLYGON bone. */
export const POLYGON_BONES: Record<string, string> = {
  Hips: "Pelvis",
  Spine: "spine_01",
  Spine1: "spine_02",
  Spine2: "spine_03",
  Neck: "neck_01",
  Head: "head",
  LeftShoulder: "clavicle_l",
  LeftArm: "UpperArm_L",
  LeftForeArm: "lowerarm_l",
  LeftHand: "Hand_L",
  RightShoulder: "clavicle_r",
  RightArm: "UpperArm_R",
  RightForeArm: "lowerarm_r",
  RightHand: "Hand_R",
  LeftUpLeg: "Thigh_L",
  LeftLeg: "calf_l",
  LeftFoot: "Foot_L",
  LeftToeBase: "ball_l",
  RightUpLeg: "Thigh_R",
  RightLeg: "calf_r",
  RightFoot: "Foot_R",
  RightToeBase: "ball_r",
  ...fingers("Left", "l"),
  ...fingers("Right", "r"),
};

function fingers(side: string, s: string) {
  const out: Record<string, string> = {};
  for (let n = 1; n <= 3; n++) {
    out[`${side}HandThumb${n}`] = `thumb_0${n}_${s}`;
    out[`${side}HandIndex${n}`] = `indexFinger_0${n}_${s}`;
    // POLYGON characters have one chain for the other three fingers.
    out[`${side}HandMiddle${n}`] = `finger_0${n}_${s}`;
  }
  return out;
}
