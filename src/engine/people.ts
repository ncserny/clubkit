import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './util';

/**
 * People: one figure, drawn many times with InstancedMesh. Mostly black
 * clothes, as anyone who has stood in that queue will tell you. Each figure
 * has a skin tone, hair, a build, bare or covered arms and its own way of
 * moving. The limbs are posed in the vertex shader, so a crowd of hundreds
 * dances for the cost of drawing it once: shoulders and elbows swing, heads
 * nod and the upper body sways on the beat.
 */

/** 0 hips, 1/2 upper arms (left/right), 3 head and neck, 4 torso, 5/6 forearms and hands, 7 thighs, 8 shins and shoes. */
function part(g: THREE.BufferGeometry, colour: THREE.Color, m: THREE.Matrix4 | undefined, id: number) {
  const geo = (g.index ? g.toNonIndexed() : g).clone();
  if (m) geo.applyMatrix4(m);
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < c.length; i += 3) {
    c[i] = colour.r;
    c[i + 1] = colour.g;
    c[i + 2] = colour.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  geo.deleteAttribute('uv');
  return geo;
}

const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

const SHOULDER_Y = 1.42;
const ELBOW_Y = 1.14;
const SHOULDER_X = 0.19;
/** The middle of the head, where the ears are. */
const EAR_Y = 1.69;
const EAR_Z = 0.012;

/**
 * The figure stands with its arms hanging; the shader raises and bends them.
 * Vertex colours are markers as well as tints: white takes the clothes colour,
 * grey is the same cloth darker (trousers), red > 1 is skin, green > 1 is
 * hair (green > 2.5 is the long hair only some wear), blue > 1 is an upper arm that is sleeve or skin depending on the person.
 * Red > 2 is kit that keeps a grey of its own whatever the person wears; the grey is in green.
 */
function figure(detail: number, headphones = false) {
  const cloth = new THREE.Color(1, 1, 1);
  const trousers = new THREE.Color(0.62, 0.62, 0.62);
  const skin = new THREE.Color(2, 0, 0);
  const sleeve = new THREE.Color(0, 0, 2);
  const shoe = new THREE.Color(0.2, 0.2, 0.2);
  const round = Math.max(5, detail);
  const cap = Math.max(2, Math.round(detail / 3));
  const parts: THREE.BufferGeometry[] = [];
  // A limb is turned on a lathe rather than made as a capsule, so that it can be thicker at one
  // end than the other, as a thigh or a forearm is. `rings` are [radius, height] from the bottom up.
  const limb = (rings: [number, number][], x: number, z = 0) => {
    const [r0, y0] = rings[0];
    const [r1, y1] = rings[rings.length - 1];
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < cap; k++) {
      const a = ((k / cap) * Math.PI) / 2;
      pts.push(new THREE.Vector2(Math.max(1e-4, r0 * Math.sin(a)), y0 - r0 * Math.cos(a)));
    }
    for (const [r, y] of rings) pts.push(new THREE.Vector2(r, y));
    for (let k = cap - 1; k >= 0; k--) {
      const a = ((k / cap) * Math.PI) / 2;
      pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.sin(a)), y1 + r1 * Math.cos(a)));
    }
    return new THREE.LatheGeometry(pts, round).translate(x, 0, z);
  };
  // thighs (7) and shins with their shoes (8) are marked apart from the hips, so that knees can bend
  const thigh = 7;
  const shin = 8;
  for (const s of [-1, 1]) {
    // a thigh is thickest at the hip; a shin has a calf and thins to the ankle
    parts.push(part(limb([[0.058, 0.5], [0.07, 0.68], [0.078, 0.83]], s * 0.095), trousers, undefined, thigh));
    parts.push(part(limb([[0.04, 0.1], [0.058, 0.33], [0.055, 0.45]], s * 0.095, 0.004), trousers, undefined, shin));
    const sh = new THREE.CapsuleGeometry(0.05, 0.17, cap, round).rotateX(Math.PI / 2);
    sh.scale(0.95, 0.66, 1);
    parts.push(part(sh, shoe, T(s * 0.098, 0.036, 0.058, 0, s * -0.14), shin));
  }
  // the hips are as wide as the thighs they carry, a little wider than the waist, and take the tops of the thighs in
  const hips = new THREE.SphereGeometry(0.145, round + 2, Math.max(4, round - 2));
  hips.scale(1.23, 0.66, 0.64);
  parts.push(part(hips, trousers, T(0, 0.9, 0), 0));
  // the trunk: a waist, ribs, a chest, and shoulders that slope up into the neck
  const torso = new THREE.LatheGeometry(
    [
      [0, -0.02],
      [0.128, -0.02],
      [0.124, 0.1],
      [0.13, 0.2],
      [0.15, 0.32],
      [0.165, 0.42],
      [0.168, 0.47],
      [0.152, 0.52],
      [0.105, 0.556],
      [0.056, 0.586],
      [0, 0.59],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    round + 4,
  );
  torso.scale(1.12, 1, 0.66);
  parts.push(part(torso, cloth, T(0, 0.92, 0), 4));
  parts.push(part(new THREE.CylinderGeometry(0.046, 0.052, 0.11, round), skin, T(0, 1.535, 0), 3));
  // the head narrows to a jaw and a chin instead of being an egg
  const head = new THREE.SphereGeometry(0.1, round + 4, round);
  head.scale(0.88, 1.13, 1);
  const hp = head.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const y = hp.getY(i);
    if (y >= 0) continue;
    const t = Math.min(1, -y / 0.113);
    hp.setX(i, hp.getX(i) * (1 - 0.26 * t * t));
    hp.setZ(i, hp.getZ(i) * (1 - 0.1 * t) + 0.012 * t);
  }
  head.computeVertexNormals();
  parts.push(part(head, skin, T(0, 1.69, 0.012), 3));
  if (detail >= 7) {
    // a nose and ears: a few triangles each, and what makes a head read as a face from across a room
    const nose = new THREE.SphereGeometry(0.013, 5, 4);
    nose.scale(0.85, 1.25, 0.9);
    parts.push(part(nose, skin, T(0, 1.674, 0.104), 3));
    for (const s of [-1, 1]) {
      const ear = new THREE.SphereGeometry(0.023, 5, 4);
      ear.scale(0.4, 1, 0.7);
      parts.push(part(ear, skin, T(s * 0.088, 1.688, 0.008), 3));
    }
  }
  // hair sits back on the head: off the forehead, down to the nape
  const hair = new THREE.SphereGeometry(0.108, round + 4, Math.max(4, round - 2), 0, Math.PI * 2, 0, Math.PI * 0.6);
  hair.scale(0.93, 1.1, 1.04);
  parts.push(part(hair, new THREE.Color(0, 2, 0), T(0, 1.704, -0.004, -0.42), 3));
  // long hair, down the back to the shoulders: everyone carries it, and the shader draws it only on those who wear it (green > 2.5)
  const long = new THREE.CapsuleGeometry(0.098, 0.17, cap, round);
  long.scale(1, 1, 0.52);
  parts.push(part(long, new THREE.Color(0, 3, 0), T(0, 1.585, -0.058, 0.1), 3));
  for (const s of [-1, 1]) {
    const up = s < 0 ? 1 : 2;
    const fore = s < 0 ? 5 : 6;
    // the shoulder belongs to the arm: bare with a bare arm, cloth with a sleeve
    parts.push(part(new THREE.SphereGeometry(0.05, round, Math.max(4, round - 2)), sleeve, T(s * SHOULDER_X, SHOULDER_Y, 0), up));
    parts.push(part(limb([[0.037, ELBOW_Y + 0.02], [0.046, SHOULDER_Y - 0.03]], s * SHOULDER_X), sleeve, undefined, up));
    parts.push(part(limb([[0.026, ELBOW_Y - 0.24], [0.036, ELBOW_Y - 0.04]], s * SHOULDER_X), skin, undefined, fore));
    const hand = new THREE.SphereGeometry(0.042, round, Math.max(4, round - 2));
    hand.scale(0.78, 1.3, 0.5);
    parts.push(part(hand, skin, T(s * SHOULDER_X, ELBOW_Y - 0.31, 0), fore));
  }
  if (headphones) {
    // part of the head, so they nod with it: a band over the hair, a pad on each ear and a paler shell outside it
    const kit = (grey: number) => new THREE.Color(3, grey, grey);
    const band = new THREE.TorusGeometry(0.105, 0.008, 6, round + 6, Math.PI);
    band.scale(1, 1.39, 2.4);
    parts.push(part(band, kit(0.04), T(0, EAR_Y, EAR_Z), 3));
    for (const s of [-1, 1]) {
      const pad = new THREE.CylinderGeometry(0.043, 0.043, 0.022, round + 4).rotateZ((-s * Math.PI) / 2);
      pad.scale(1, 1.15, 1);
      parts.push(part(pad, kit(0.015), T(s * 0.098, EAR_Y - 0.004, EAR_Z), 3));
      const shell = new THREE.CylinderGeometry(0.029, 0.04, 0.02, round + 4).rotateZ((-s * Math.PI) / 2);
      shell.scale(1, 1.15, 1);
      parts.push(part(shell, kit(0.34), T(s * 0.118, EAR_Y - 0.004, EAR_Z), 3));
    }
  }
  // the parts keep their own smooth normals; recomputing on the merged, unindexed mesh would facet them
  return mergeGeometries(parts, false)!;
}

const SKIN = ['#f1c9a5', '#e0ac8a', '#c68863', '#a86b48', '#7a4a32', '#5a3826', '#f5d6bd'].map((c) => new THREE.Color(c));
const HAIR = ['#0d0b0a', '#1a1410', '#2b1d14', '#3d2b1c', '#0a0a0a', '#6b5a44', '#b9a27d', '#1c1c1c'].map((c) => new THREE.Color(c));
const CLOTH = ['#0b0b0c', '#111112', '#0d0d0f', '#151515', '#1b1b1d', '#0a0a0a', '#222326', '#2b2b2b', '#3a3634', '#1a1d22', '#4a4644'].map((c) => new THREE.Color(c));

/** How round the figures are; set once from the detail level before any crowd is made. */
let figureDetail = 8;
export function setFigureDetail(detail: number) {
  figureDetail = detail;
}

/** The beat, shared by every crowd. Set once a frame. */
const beatUniform = { value: 0 };
export function setCrowdBeat(beat: number) {
  beatUniform.value = beat;
}

/** How far apart in time dancers hit the kick, in beats, and how long the drop into it takes. */
const KICK_SPREAD = 0.08;
const KICK_ATTACK = 0.12;
/** The legs of the figure: where the hip, knee and ankle are, and how far each leg is from the middle. */
const HIP_Y = 0.9;
const KNEE_Y = 0.47;
const ANKLE_Y = 0.09;
const LEG_X = 0.095;
const THIGH = HIP_Y - KNEE_Y;
const SHIN = KNEE_Y;
const f = (n: number) => n.toFixed(4);

/**
 * The pose, in the vertex shader. `pos` is where a vertex is on the figure at rest, which is what
 * every decision goes by; the position and its normal are turned together, in one pass.
 *
 * A dancer is put together the way a body moves on a dance floor:
 *   legs    the knees bend on the kick and the hips drop over feet that stay where they are; the
 *           weight goes from one foot to the other every beat, and the free foot comes off the floor
 *   hips    go to the side of the standing leg
 *   spine   curls forward on the kick, twists against the hips and tilts back over the middle,
 *           more the higher up, so the shoulders move most
 *   arms    held low they swing against the legs with the elbows bent; held high one of them
 *           punches the air on the kick
 *   head    nods a moment after the body, and looks about
 * Everyone hears the same kick, a few milliseconds early or late, and no two move alike: how the
 * elbows are held and which arm leads come from the dancer's own number, how hard they go rises
 * and falls over sixteen beats, and every eight beats, at a moment of their own, each takes up
 * something else: steps or sways, deep or light, twisting or not, bowed or upright, arms up or down.
 * People who stand, talk or sit only nod along.
 */
const POSE = /* glsl */ `
attribute float aPart;
attribute vec3 aMove; // phase, how much they move, how high the arms are held
attribute vec3 skinTone;
attribute vec3 hairTone;
attribute float aBare; // 1 bare upper arms, plus 2 for long hair: a figure has no attribute to spare
uniform float uBeat;
#ifdef CROWD_DRESSED
attribute vec3 legTone;
attribute vec2 aWear; // skirt, seated
varying vec3 vLegs;
varying vec3 vTop;
varying float vIsLeg;
varying float vIsShoe;
varying float vHem;
#endif
varying vec3 vSkin;
varying vec3 vHair;
varying vec3 vCloth;
varying float vIsSkin;
varying float vIsHair;
varying float vIsSleeve;
varying float vIsKit;
varying float vKit;
// turn a point and its normal together about an axis through a pivot, working the angle out once
void bhTurnX(inout vec3 v, inout vec3 n, vec3 o, float a) { float c = cos(a); float s = sin(a); v -= o; v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z) + o; n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z); }
void bhTurnY(inout vec3 v, inout vec3 n, float a) { float c = cos(a); float s = sin(a); v = vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x); }
void bhTurnZ(inout vec3 v, inout vec3 n, vec3 o, float a) { float c = cos(a); float s = sin(a); v -= o; v = vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z) + o; n = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z); }
// four numbers of a dancer's own for one phrase of eight beats
vec4 bhPhrase(float n) {
  vec4 q = vec4(n * 0.731 + aMove.x * 1.37, n * 1.913 + aMove.x * 2.71, n * 2.377 + aMove.x * 0.53, n * 3.119 + aMove.x * 4.19);
  return fract(sin(q) * 43758.5453);
}
// The posed position, worked out with the normal and used a little later in the same shader.
vec3 bhPosed;
void bhPose(vec3 pos, inout vec3 n) {
  vec3 v = pos;
  bool thigh = aPart > 6.5 && aPart < 7.5;
  bool shin = aPart > 7.5;
#ifdef CROWD_DRESSED
  // someone sitting has their thighs swung forward at the hip and their shins hung from the knee
  if (aWear.y > 0.5) {
    vec3 seat = vec3(0.0, ${f(HIP_Y)}, 0.0);
    if (thigh) bhTurnX(v, n, seat, -1.5708);
    else if (shin) v += vec3(0.0, 0.43, 0.43);
  }
#endif
  float amp = aMove.y;
  // only dancers bounce, step and twist
  float dancing = smoothstep(0.45, 0.6, amp);
  // two numbers of the dancer's own, for everything that should differ from the next one
  float h1 = fract(aMove.x * 7.13);
  float h2 = fract(aMove.x * 3.71);
  // how hard they go: their own level, rising and falling over sixteen beats
  float go = amp * dancing * (0.78 + 0.22 * sin(uBeat * 0.3927 + aMove.x * 3.0));
  // Everyone moves to the same kick, each a few milliseconds early or late, not on a wave of their own.
  float beat = uBeat + (aMove.x / 6.2831853 - 0.5) * ${KICK_SPREAD.toFixed(3)};
  float k = fract(beat);
  // the kick: a quick drop in the first part of the beat, eased back up by the next one
  float x = k / ${KICK_ATTACK.toFixed(3)};
  float kick = x * exp(1.0 - x);
  // What they do changes every eight beats, each dancer at a moment of their own, and eases from
  // one phrase into the next over its last beat: stepping on every beat or swaying over two, deep
  // in the knees or light, feet lifted high or barely, twisting much or little, bent forward or
  // upright, and now and then one arm or both in the air for a phrase.
  float bar = (uBeat + floor(h1 * 8.0)) / 8.0;
  vec4 ph = mix(bhPhrase(floor(bar)), bhPhrase(floor(bar) + 1.0), smoothstep(0.875, 1.0, fract(bar)));
  float slow = smoothstep(0.55, 0.75, ph.x) * dancing;
  float deep = 0.65 + 0.75 * ph.z;
  float lifts = 0.35 + 1.3 * fract(ph.x * 7.0);
  float turns = 0.3 + 1.4 * ph.w;
  float bowed = 0.12 * smoothstep(0.6, 0.9, fract(ph.y * 5.0));
  float reach = smoothstep(0.78, 0.92, ph.y) * dancing;
  // the weight is on one foot for a beat, and gets there in the first third of it; swaying, it stays for two
  float foot = mod(floor(beat), 2.0) * 2.0 - 1.0;
  float k2 = fract(beat * 0.5);
  float foot2 = mod(floor(beat * 0.5), 2.0) * 2.0 - 1.0;
  float shift = mix(foot * (2.0 * smoothstep(0.0, 0.35, k) - 1.0), foot2 * (2.0 * smoothstep(0.0, 0.22, k2) - 1.0) * 1.5, slow);
  // the standing knee: a little bent all the time, more on the kick. The shin leans back as far as
  // the thigh leans forward, so the foot stays under the hip, and the hips come down by what both give.
  float kneeW = (0.07 + 0.2 * kick * deep) * go;
  float shinW = kneeW * ${f(THIGH / SHIN)};
  float drop = ${f(THIGH)} * (1.0 - cos(kneeW)) + ${f(SHIN)} * (1.0 - cos(shinW));
  float sway = shift * 0.035 * go;

  if (thigh || shin) {
    float side = pos.x < 0.0 ? -1.0 : 1.0;
    // the free leg bends further between the kicks, which takes its foot off the floor, and is down again on the next
    float lift = step(0.0, -side * foot) * sin(3.14159265 * smoothstep(0.4, 1.0, k));
    // swaying, the free foot taps beside the other on the beat between, and steps out on the next
    float lift2 = step(0.0, -side * foot2) * (sin(3.14159265 * smoothstep(0.7, 1.0, k2)) + 0.45 * sin(3.14159265 * smoothstep(0.25, 0.5, k2)));
    float knee = kneeW + mix(lift, lift2, slow) * mix(0.07, 0.27, step(0.35, h1)) * lifts * go;
    float back = knee * ${f(THIGH / SHIN)};
    if (thigh) {
      vec3 hip = vec3(side * ${f(LEG_X)}, ${f(HIP_Y)}, 0.0);
      bhTurnX(v, n, hip, -knee);
    } else {
      // the shoe stays flat: turned back at the ankle by what the shin turns at the knee
      vec3 ankle = vec3(side * ${f(LEG_X)}, ${f(ANKLE_Y)}, 0.0);
      vec3 joint = vec3(side * ${f(LEG_X)}, ${f(KNEE_Y)}, 0.0);
      bhTurnX(v, n, ankle, -back * (1.0 - smoothstep(0.07, 0.15, pos.y)));
      bhTurnX(v, n, joint, back);
      v += vec3(0.0, ${f(THIGH)} * (1.0 - cos(knee)), ${f(THIGH)} * sin(knee));
    }
    v.y -= drop;
    v.x += sway * smoothstep(0.0, ${f(HIP_Y)}, pos.y);
    bhPosed = v;
    return;
  }

  bool upper = aPart > 0.5 && aPart < 2.5;
  bool fore = aPart > 4.5 && aPart < 6.5;
  bool head = aPart > 2.5 && aPart < 3.5;
  if (upper || fore) {
    float side = (aPart < 1.5 || (fore && aPart < 5.5)) ? -1.0 : 1.0;
    // someone standing: the arms hang, and give a little on the kick
    float pump = kick * (0.6 + 0.4 * step(0.0, side * foot));
    float raise = aMove.z + (pump * 0.34 - 0.08) * amp;
    float bend = 0.4 + (0.75 + 0.45 * pump) * min(1.0, amp + 0.15);
    float open = 0.05 + 0.05 * amp;
    if (dancing > 0.0) {
      // arms held low swing against the legs; arms held high punch the air, one of them harder
      float lead = 0.5 + 0.5 * side * (h2 > 0.5 ? 1.0 : -1.0);
      // for a phrase now and then the leading arm goes up, or both
      float hold = mix(aMove.z, 2.2 + 0.5 * h1, reach * max(lead, step(0.5, ph.w)));
      float low = 1.0 - smoothstep(0.5, 1.0, hold);
      float swing = -side * clamp(shift, -1.0, 1.0);
      float raiseD = hold * mix(1.0, 0.6, low) + go * (low * (swing * 0.32 + kick * 0.06) + (1.0 - low) * kick * (0.1 + 0.22 * lead));
      float bendD = mix(0.5 + 0.55 * (1.0 - kick) * lead + 0.3 * h1, 1.1 + 0.45 * h1 + 0.3 * swing + 0.2 * kick, low);
      raise = mix(raise, raiseD, dancing);
      bend = mix(bend, bendD, dancing);
      open += dancing * low * (0.06 + 0.2 * h2);
    }
    vec3 elbow = vec3(side * ${SHOULDER_X.toFixed(2)}, ${ELBOW_Y.toFixed(2)}, 0.0);
    vec3 shoulder = vec3(side * ${SHOULDER_X.toFixed(2)}, ${SHOULDER_Y.toFixed(2)}, 0.0);
    if (fore) bhTurnX(v, n, elbow, -bend);
    bhTurnX(v, n, shoulder, -raise);
    bhTurnZ(v, n, shoulder, side * open);
  } else if (head) {
    // a sharp nod on the kick; a dancer's head follows the body a moment late, and looks about
    float x2 = max(0.0, k - 0.07) / ${KICK_ATTACK.toFixed(3)};
    float nod = mix(kick * 0.26, x2 * exp(1.0 - x2) * 0.2, dancing);
    vec3 neck = vec3(0.0, 1.5, 0.0);
    bhTurnX(v, n, neck, 0.04 + nod * amp);
    bhTurnY(v, n, sin(uBeat * 0.196 + aMove.x * 2.0) * 0.3 * dancing);
  }
  // the spine: nothing at the hips, everything at the shoulders
  float up = aPart < 0.5 ? 0.0 : (aPart > 3.5 && aPart < 4.5 ? smoothstep(0.95, 1.45, pos.y) : 1.0);
  vec3 waist = vec3(0.0, 0.98, 0.0);
  float twist = shift * 0.24 * go * (0.4 + 0.6 * h2) * turns;
  bhTurnY(v, n, twist * (aPart < 0.5 ? -0.3 : up * (head ? 0.35 : 1.0)));
  bhTurnX(v, n, waist, (0.05 + bowed + 0.09 * kick) * go * up);
  bhTurnZ(v, n, waist, shift * 0.04 * go * up);
  // the hips, and all that stands on them: over the standing leg, and down as the knees give
  v.x += sway;
  v.y -= drop;
  bhPosed = v;
}
`;

/**
 * What a crowd wears, for a venue where it is not all black. Each colour comes with how often
 * it is worn. Tops and legs are chosen apart; a skirt or dress takes the colour of the top and
 * leaves the legs bare below the hem.
 */
export interface Dress {
  tops: [colour: string, weight: number][];
  legs: [colour: string, weight: number][];
  /** How many, 0 to 1, have bare upper arms, wear a skirt or dress, have a shaved head. */
  bareArms: number;
  skirts: number;
  shaved: number;
}

/** How far below the top of a seat the feet of someone sitting on it are, for a figure of height 1. */
const SEAT = 0.83;

function material(dressed = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  // a dressed crowd has more to its shader: trousers of their own colour, hems, and a seat
  if (dressed) m.defines = { CROWD_DRESSED: '' };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBeat = beatUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE}`)
      .replace(
        '#include <color_vertex>',
        '#include <color_vertex>\nvSkin = skinTone;\nvHair = hairTone;\nvIsSkin = step(1.5, color.r);\nvIsHair = step(1.5, color.g);\nvIsSleeve = step(1.5, color.b) * (1.0 - vIsSkin);\nvIsKit = step(2.5, color.r);\nvKit = color.g;\nvCloth = vec3(1.0);\n#ifdef USE_INSTANCING_COLOR\nvCloth = instanceColor.rgb;\n#endif\nvCloth = mix(vCloth, skinTone, mod(aBare, 2.0));' +
          (dressed
            ? '\nvLegs = legTone;\nvTop = vec3(1.0);\n#ifdef USE_INSTANCING_COLOR\nvTop = instanceColor.rgb;\n#endif\nfloat bhLower = (aPart < 0.5 || aPart > 6.5) ? 1.0 : 0.0;\nvIsLeg = bhLower * step(0.4, color.r) * (1.0 - step(0.9, color.r));\nvIsShoe = bhLower * (1.0 - step(0.4, color.r));\nvHem = aWear.x > 0.5 ? position.y : 10.0;'
            : ''),
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nbhPose(position, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (color.g > 2.5 && aBare < 1.5) ? vec3(0.0, 1.6, 0.0) : bhPosed;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSkin;\nvarying vec3 vHair;\nvarying vec3 vCloth;\nvarying float vIsSkin;\nvarying float vIsHair;\nvarying float vIsSleeve;\nvarying float vIsKit;\nvarying float vKit;' +
          (dressed ? '\nvarying vec3 vLegs;\nvarying vec3 vTop;\nvarying float vIsLeg;\nvarying float vIsShoe;\nvarying float vHem;' : ''),
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vSkin, vIsSkin);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vHair, vIsHair);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vCloth, vIsSleeve);' +
          (dressed
            ? '\nvec3 bhLeg = vHem < 9.0 ? (vHem > 0.6 ? vTop : vSkin) : vLegs;\ndiffuseColor.rgb = mix(diffuseColor.rgb, bhLeg, step(0.5, vIsLeg));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), step(0.5, vIsShoe));'
            : '') +
          '\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(vKit), step(0.5, vIsKit));',
      );
  };
  // the two kinds of crowd must not be handed each other's compiled shader
  if (dressed) m.customProgramCacheKey = () => 'crowd-dressed';
  return m;
}

export type Behaviour = 'stand' | 'dance' | 'talk' | 'bouncer' | 'dj' | 'sit';

export interface Person {
  x: number;
  y: number;
  z: number;
  facing: number;
  behaviour: Behaviour;
}

/** A crowd of figures in one InstancedMesh, moving to the beat. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private people: (Person & { phase: number; scale: number; amp: number; wide: number; deep: number })[];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(people: Person[], opts: { armsUp?: boolean; seed?: number; detail?: number; dress?: Dress; headphones?: boolean } = {}) {
    const rand = rng(opts.seed ?? 1);
    // looks added later draw from numbers of their own, so that nobody's clothes changed when they came
    const look = rng((opts.seed ?? 1) + 7919);
    const dress = opts.dress;
    // headphones are for a DJ and nobody else: an entry with anyone else in it does not get them
    const headphones = !!opts.headphones && people.length > 0 && people.every((p) => p.behaviour === 'dj');
    const geometry = figure(opts.detail ?? figureDetail, headphones);
    const move = new Float32Array(people.length * 3);
    const bare = new Float32Array(people.length);
    const skin = new Float32Array(people.length * 3);
    const hair = new Float32Array(people.length * 3);
    this.people = people.map((p, i) => {
      const s = SKIN[Math.floor(rand() * SKIN.length)];
      skin.set([s.r * 0.8, s.g * 0.8, s.b * 0.8], i * 3);
      // shaved heads are common at this door: those get the skin colour, a bit darker
      const shaved = p.behaviour === 'bouncer' || rand() < (dress ? dress.shaved : 0.18);
      const h = shaved ? s.clone().multiplyScalar(0.62) : HAIR[Math.floor(rand() * HAIR.length)];
      hair.set([h.r, h.g, h.b], i * 3);
      const phase = rand() * Math.PI * 2;
      const amp = 0.6 + rand() * 0.8;
      // how much the limbs move, and where the arms are held: down, working the air, or up
      const lively = p.behaviour === 'dance' ? amp : p.behaviour === 'bouncer' ? 0 : p.behaviour === 'talk' ? 0.22 : p.behaviour === 'sit' ? 0.14 : 0.08;
      const hold = opts.armsUp
        ? 2.3 + rand() * 0.6
        : p.behaviour === 'dance'
          ? rand() < 0.14
            ? 0.8 + rand() * 0.5
            : 0.12 + rand() * 0.3
          : p.behaviour === 'bouncer'
            ? 0.05
            : p.behaviour === 'sit'
              ? 0.35 + rand() * 0.35
              : 0.1 + rand() * 0.25;
      move.set([phase, lively, hold], i * 3);
      // vests and bare arms inside; coats on in the queue
      bare[i] = dress ? (p.behaviour !== 'bouncer' && rand() < dress.bareArms ? 1 : 0) : p.behaviour === 'dance' && rand() < 0.45 ? 1 : 0;
      // about one in three who has hair wears it long
      if (!shaved && p.behaviour !== 'bouncer' && look() < 0.34) bare[i] += 2;
      // people are not all one build: slighter or broader for their height, and not the same from the side
      const wide = 0.93 + look() * 0.17;
      const deep = wide * (0.94 + look() * 0.14);
      return { ...p, phase, scale: p.behaviour === 'bouncer' ? 1.12 : 0.9 + rand() * 0.18, amp, wide, deep };
    });
    geometry.setAttribute('skinTone', new THREE.InstancedBufferAttribute(skin, 3));
    geometry.setAttribute('hairTone', new THREE.InstancedBufferAttribute(hair, 3));
    geometry.setAttribute('aMove', new THREE.InstancedBufferAttribute(move, 3));
    geometry.setAttribute('aBare', new THREE.InstancedBufferAttribute(bare, 1));
    this.mesh = new THREE.InstancedMesh(geometry, material(!!dress), people.length);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    if (dress) {
      const pick = (list: [string, number][]) => {
        let k = rand() * list.reduce((sum, [, w]) => sum + w, 0);
        for (const [colour, w] of list) if ((k -= w) <= 0) return colour;
        return list[list.length - 1][0];
      };
      const legs = new Float32Array(people.length * 3);
      const wear = new Float32Array(people.length * 2);
      this.people.forEach((p, i) => {
        const staff = p.behaviour === 'bouncer';
        this.mesh.setColorAt(i, c.set(staff ? '#0c0c0d' : pick(dress.tops)));
        c.set(staff ? '#0a0a0b' : pick(dress.legs));
        legs.set([c.r, c.g, c.b], i * 3);
        wear.set([!staff && rand() < dress.skirts ? 1 : 0, p.behaviour === 'sit' ? 1 : 0], i * 2);
      });
      geometry.setAttribute('legTone', new THREE.InstancedBufferAttribute(legs, 3));
      geometry.setAttribute('aWear', new THREE.InstancedBufferAttribute(wear, 2));
    } else {
      this.people.forEach((p, i) => {
        c.copy(CLOTH[Math.floor(rand() * CLOTH.length)]);
        if (p.behaviour !== 'bouncer' && rand() < 0.08) c.set(['#5b1218', '#d8d6d0', '#2d3b2a', '#6e6a62'][Math.floor(rand() * 4)]);
        this.mesh.setColorAt(i, c);
      });
    }
    this.update(0, 0);
  }

  update(t: number, beat: number) {
    this.people.forEach((p, i) => {
      let y = p.y;
      let rx = 0;
      let rz = 0;
      let ry = p.facing;
      const b = beat + p.phase * 0.08;
      switch (p.behaviour) {
        case 'dance': {
          // the dance itself is in the shader; here they only turn a little, slowly
          ry += Math.sin(t * 0.13 + p.phase) * 0.18;
          break;
        }
        case 'dj':
          rx = 0.12 + Math.abs(Math.sin(b * Math.PI)) * 0.1;
          break;
        case 'talk':
          ry += Math.sin(t * 0.7 + p.phase) * 0.2;
          rz = Math.sin(t * 1.3 + p.phase) * 0.02;
          break;
        case 'bouncer':
          ry += Math.sin(t * 0.2 + p.phase) * 0.15;
          break;
        case 'sit':
          // `y` is the top of the seat
          y -= SEAT * p.scale;
          ry += Math.sin(t * 0.4 + p.phase) * 0.12;
          rz = Math.sin(t * 0.9 + p.phase) * 0.02;
          break;
        default:
          rz = Math.sin(t * 0.8 + p.phase) * 0.025;
          ry += Math.sin(t * 0.25 + p.phase) * 0.12;
      }
      this.e.set(rx, ry, rz);
      this.q.setFromEuler(this.e);
      this.v.set(p.x, y, p.z);
      this.s.set(p.scale * p.wide, p.scale, p.scale * p.deep);
      if (p.behaviour === 'bouncer') this.s.set(p.scale * 1.15, p.scale, p.scale * 1.1);
      this.m.compose(this.v, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Scatter people in a rectangle, keeping them apart, and out of wherever `allowed` says no. */
export function scatter(n: number, x0: number, x1: number, z0: number, z1: number, y: number, behaviour: Behaviour, seed: number, face?: (x: number, z: number) => number, gap = 0.55, allowed?: (x: number, z: number) => boolean) {
  const rand = rng(seed);
  const out: Person[] = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 40) {
    const x = x0 + rand() * (x1 - x0);
    const z = z0 + rand() * (z1 - z0);
    if (allowed && !allowed(x, z)) continue;
    if (out.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < gap * gap)) continue;
    out.push({ x, y, z, behaviour, facing: face ? face(x, z) + (rand() - 0.5) * 0.9 : rand() * Math.PI * 2 });
  }
  return out;
}
