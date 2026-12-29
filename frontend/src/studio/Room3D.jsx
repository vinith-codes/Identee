// studio/Room3D.jsx
//
// The 3D "Design Room": a warm studio with the chosen tee floating in the
// centre. Each print area is a decal (DecalGeometry) pressed onto the tee at
// its true physical size; its picture comes from the area's Konva render.
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, forwardRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls, PerformanceMonitor, Sparkles, useGLTF } from "@react-three/drei";
import { GatedReflectorMaterial } from "./GatedReflectorMaterial";
import * as THREE from "three";
import { decalNear, hitAlong } from "./decalNear";
import { teeInView } from "./teeInView";
import { areaCentreRaw, fitDistance, sideAtPoint, unwidenX, widenDepth, widenX } from "./teeModel";
import { dipFrontNeck } from "./neckDip";
import { LABEL_VIEW, labelCloser, labelSpot, pressLabel } from "./neckLabel";
import { neckLabelCanvas } from "./neckLabelArt";

const TEE_SCALE = 2.2; // model metres → room units
const TEE_Y = 0.18;
const ORBIT_TARGET = [0, 0.1, 0]; // constant so re-renders never reset the camera target
// (14 Dec 2026) a phone or small tablet (a finger, not a mouse), and the sharpest the room ever draws (as before: the
// screen's own, up to 2×)
const PHONE = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches) && Math.min(window.screen?.width || 9999, window.screen?.height || 9999) < 820;
// (14 Dec 2026, phones) lighter rooms on a phone: smaller shadow maps (also fewer sparkles, three tees a rack, a plain
// polished floor in Review instead of the live mirror) — a computer keeps the full rooms
const SHADOW_MAP = PHONE ? [512, 512] : [1024, 1024];
const MAX_DPR = typeof window !== "undefined" ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
const VIEWS = {
  front: [0, 0.3, 4.3],
  back: [0, 0.3, -4.3],
  left: [4.0, 0.3, 0.3],
  right: [-4.0, 0.3, 0.3],
  shorts: [0, -0.3, 2.8], // the co-ord set's shorts (below the tee), seen from the front
};
// where a view looks (default: the middle of the tee)
const VIEW_LOOK = { shorts: [0, -0.45, 0] };
// Front on a narrow screen (a phone): how much of the width the whole tee may take. The view steps back when the
// tee is wider than that — it cut the sleeve tips off on a 375 px phone, more so since the tee is drawn as wide as
// its size (19 Nov 2026). A computer's wide view never needs it, so it stays where it was. (The Back view can't:
// the dark room's back wall is right behind it.)
const FIT_ACROSS = 0.96;
const RAY = {
  front: { origin: (p) => new THREE.Vector3(p.x, p.y, 2), dir: new THREE.Vector3(0, 0, -1) },
  shorts: { origin: (p) => new THREE.Vector3(p.x, p.y, 2), dir: new THREE.Vector3(0, 0, -1) }, // the shorts' front
  back: { origin: (p) => new THREE.Vector3(p.x, p.y, -2), dir: new THREE.Vector3(0, 0, 1) },
  left: { origin: (p) => new THREE.Vector3(2, p.y, p.z), dir: new THREE.Vector3(-1, 0, 0) },
  right: { origin: (p) => new THREE.Vector3(-2, p.y, p.z), dir: new THREE.Vector3(1, 0, 0) },
};

/* ---------- the sets ----------
   "studio": the bright room you design in.
   "boutique": the Review step's dressing room — dark walls, a lit arch, a
   clothes rack on each side and the designed tee floating in the middle.
   Both stay mounted; only one is visible. (Mockup pictures are always taken
   in the studio, see snapshot.) */
const SETS = {
  studio: { background: "#EDE3D0", fog: [6, 12] },
  studioDark: { background: "#16120E", fog: [7, 15] },
  boutique: { background: "#0D0B09", fog: [9, 20] },
};
// the tee in the Review step: which way it faces for each side picture
const FACE = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2, shorts: 0 };
// sides printed straight on from the front or back (not a sloping sleeve)
const FLAT_SIDES = ["front", "back", "shorts"];

function Backdrop({ room, dark }) {
  const scene = useThree((st) => st.scene);
  useLayoutEffect(() => {
    paintBackdrop(scene, room, dark);
  }, [scene, room, dark]);
  return null;
}
// dark: the studio's evening look (the customer's light / dark switch); the dressing room is always dark
function paintBackdrop(scene, room, dark) {
  const set = room === "studio" && dark ? SETS.studioDark : SETS[room];
  if (room === "studio") skinStudio(scene, !!dark);
  scene.environmentIntensity = room === "boutique" ? 1 : 0; // the dressing room's reflections
  scene.background = new THREE.Color(set.background);
  scene.fog = new THREE.Fog(set.background, ...set.fog);
}

// A soft round patch of light (white in the middle, fading to nothing), used
// for the glow on the studio wall and the pool of light on its floor.
function useGlowTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

// Something was just added to the tee, or its colour changed: the tee gives a
// small pop and the gold ring under it lights up for a moment. t = seconds since.
const PULSE = { t: 9 };

// A tall softbox, like the lights in a photo studio.
function Softbox({ position, turn }) {
  return (
    <group position={position} rotation-y={turn}>
      <mesh>
        <planeGeometry args={[1.05, 2.9]} />
        <meshBasicMaterial color="#FFFAF0" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position-z={-0.03}>
        <boxGeometry args={[1.13, 2.98, 0.05]} />
        <meshStandardMaterial color="#2B241C" roughness={0.7} />
      </mesh>
      <mesh position-y={-1.72}>
        <cylinderGeometry args={[0.025, 0.025, 0.7, 10]} />
        <meshStandardMaterial {...{ color: "#C39A45", metalness: 1, roughness: 0.25 }} />
      </mesh>
    </group>
  );
}

// The studio's two looks. Light is the default; dark is an evening studio: charcoal walls, the same
// softboxes and gold ring, and lights from behind so a dark tee keeps its outline.
// Set by hand on the lights and materials (not through React), because the saved preview pictures are
// always taken in the light studio: snapshot() switches to light for a moment and back (skinStudio).
const SKIN = {
  light: { wall: "#EADFC9", floor: "#E4D7BE", stand: "#F4EDE0", hemi: 1.1, key: 70, fill: [0.7, 1.2, 1.6], wallGlow: 0.85, pool: 0.7, rim: 0 },
  dark: { wall: "#1E1915", floor: "#1B1612", stand: "#9A8D76", hemi: 0.3, key: 120, fill: [0.22, 0.45, 0.5], wallGlow: 0.16, pool: 0.34, rim: 1 },
};
// Puts the studio in its light or dark look: finds its lights and surfaces by name.
function skinStudio(scene, dark) {
  const s = dark ? SKIN.dark : SKIN.light;
  const get = (name) => scene.getObjectByName(`skin-${name}`);
  get("wall")?.material.color.set(s.wall);
  get("floor")?.material.color.set(s.floor);
  get("stand")?.material.color.set(s.stand);
  const set = (name, value) => {
    const o = get(name);
    if (o) o.intensity = value;
  };
  set("hemi", s.hemi);
  set("key", s.key);
  s.fill.forEach((v, n) => set(`fill${n}`, v));
  const fade = (name, value) => {
    const o = get(name);
    if (o) o.material.opacity = value;
  };
  fade("wallGlow", s.wallGlow);
  fade("pool", s.pool);
  const rims = get("rims");
  if (rims) rims.visible = s.rim > 0;
}

function Studio({ visible, colour }) {
  const glow = useGlowTexture();
  const ring = useRef();
  // how dark the tee is (0 white … 1 black): a dark tee needs more light from behind in the dark studio
  const teeDark = useMemo(() => {
    const c = new THREE.Color(colour);
    return 1 - Math.min(1, Math.sqrt(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
  }, [colour]);
  useFrame((_, dt) => {
    PULSE.t += Math.min(dt, 0.05);
    if (ring.current) ring.current.emissiveIntensity = 2.2 * Math.max(0, 1 - PULSE.t / 0.7);
  });
  return (
    <group name="set-studio" visible={visible}>
      {/* dressing that is left out of the saved preview pictures (see snapshot) */}
      <group name="studio-extra">
        {/* light on the wall behind the tee, and a pool of light on the floor */}
        <mesh name="skin-wallGlow" position={[0, 1.15, -4.6]}>
          <planeGeometry args={[9, 6.5]} />
          <meshBasicMaterial map={glow} color="#FFF9EC" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh name="skin-pool" rotation-x={-Math.PI / 2} position-y={-0.792}>
          <circleGeometry args={[3.4, 48]} />
          <meshBasicMaterial map={glow} color="#FFF6E0" transparent opacity={0.7} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh rotation-x={Math.PI / 2} position-y={-0.788}>
          <torusGeometry args={[1.55, 0.006, 8, 120]} />
          <meshStandardMaterial color="#C9A24B" metalness={0.9} roughness={0.3} />
        </mesh>
        <Softbox position={[-3.05, 1.15, -4.1]} turn={0.5} />
        <Softbox position={[3.05, 1.15, -4.1]} turn={-0.5} />
        <Sparkles count={PHONE ? 16 : 36} scale={[6, 3.2, 3.5]} position={[0, 0.9, -0.6]} size={2.2} speed={0.22} opacity={0.5} color="#C9A24B" />
      </group>
      <hemisphereLight name="skin-hemi" args={["#FFF7E8", "#C9B48E", 1.1]} />
      <spotLight name="skin-key" position={[2.2, 4.2, 3.4]} angle={Math.PI / 7} penumbra={0.55} decay={1.6} distance={14} intensity={70} color="#FFF1D6" castShadow shadow-mapSize={SHADOW_MAP} shadow-bias={-0.0004} />
      <directionalLight name="skin-fill0" position={[-3, 2, 2.5]} intensity={0.7} color="#E9F0FF" />
      <directionalLight name="skin-fill1" position={[0, 2.5, -3]} intensity={1.2} color="#FFE3A8" />
      {/* soft fill for the back of the tee */}
      <directionalLight name="skin-fill2" position={[1.5, 1.8, -3.5]} intensity={1.6} color="#FFF4E2" />
      {/* dark studio only: lights from behind and from the front corners that trace the tee's edges (stronger for a dark tee) */}
      <group name="skin-rims" visible={false}>
        <Spot position={[0, 3.2, -3.4]} at={STUDIO_TEE} angle={0.45} penumbra={0.8} decay={1.4} distance={12} intensity={40 + 110 * teeDark} color="#FFD9A0" />
        <Spot position={[-2.8, 2.0, -2.6]} at={STUDIO_TEE} angle={0.4} penumbra={0.9} decay={1.4} distance={10} intensity={16 + 80 * teeDark} color="#FFE2B8" />
        <Spot position={[2.8, 2.0, -2.6]} at={STUDIO_TEE} angle={0.4} penumbra={0.9} decay={1.4} distance={10} intensity={16 + 80 * teeDark} color="#FFE2B8" />
        <Spot position={[-2.6, 1.6, 3.4]} at={STUDIO_TEE} angle={0.42} penumbra={0.9} decay={1.5} distance={10} intensity={8 + 46 * teeDark} color="#FFF1DC" />
      </group>
      <mesh name="skin-wall" position={[0, 2.2, -1.2]}>
        <cylinderGeometry args={[6, 6, 6, 64, 1, true, Math.PI * 0.75, Math.PI * 1.5]} />
        <meshStandardMaterial color="#EADFC9" roughness={1} side={THREE.BackSide} />
      </mesh>
      <mesh name="skin-floor" rotation-x={-Math.PI / 2} position-y={-0.8} receiveShadow>
        <circleGeometry args={[9, 64]} />
        <meshStandardMaterial color="#E4D7BE" roughness={0.95} />
      </mesh>
      <mesh name="skin-stand" position-y={-0.74} receiveShadow castShadow>
        <cylinderGeometry args={[0.75, 0.8, 0.12, 64]} />
        <meshStandardMaterial color="#F4EDE0" roughness={0.6} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position-y={-0.68}>
        <torusGeometry args={[0.775, 0.012, 12, 96]} />
        <meshStandardMaterial ref={ring} color="#C9A24B" metalness={0.9} roughness={0.25} emissive="#FFD98A" emissiveIntensity={0} />
      </mesh>
    </group>
  );
}

const RACK_TEES = ["#15130F", "#EFE7D6", "#5A1F2B", "#4A5A3A", "#1F2A44", "#C9B48E", "#B9A8D6", "#8C3B2A"];
const BRASS = { color: "#C39A45", metalness: 1, roughness: 0.22 };
const FLOOR_Y = -0.8;
const WALL_Z = -4.4;

// A clothes rail with tees hanging on it (the same tee shape, plain colours).
// The tees sway a little, as if someone just walked past.
function Rack({ geo, position, turn, colours }) {
  const RAIL = 1.42;
  const hung = useRef([]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    hung.current.forEach((g, i) => {
      if (g) g.rotation.z = Math.sin(t * 0.7 + i * 1.3) * 0.018;
    });
  });
  return (
    <group position={position} rotation-y={turn}>
      <mesh position-y={RAIL} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.022, 0.022, 2.3, 16]} />
        <meshStandardMaterial {...BRASS} />
      </mesh>
      {[-1.05, 1.05].map((x) => (
        <group key={x} position-x={x}>
          <mesh position-y={(RAIL + FLOOR_Y) / 2}>
            <cylinderGeometry args={[0.02, 0.02, RAIL - FLOOR_Y, 12]} />
            <meshStandardMaterial {...BRASS} />
          </mesh>
          <mesh position-y={FLOOR_Y + 0.02} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.02, 0.02, 0.7, 12]} />
            <meshStandardMaterial {...BRASS} />
          </mesh>
          <mesh position-y={RAIL + 0.03}>
            <sphereGeometry args={[0.04, 16, 12]} />
            <meshStandardMaterial {...BRASS} />
          </mesh>
        </group>
      ))}
      {colours.map((c, i) => {
        const x = -0.82 + (i * 1.64) / Math.max(1, colours.length - 1);
        return (
          <group key={c} position={[x, RAIL, 0]} rotation-y={Math.PI / 2 + (i % 2 ? 0.14 : -0.1)} ref={(g) => (hung.current[i] = g)}>
            {/* hanger: hook and shoulders */}
            <mesh position-y={-0.08}>
              <cylinderGeometry args={[0.008, 0.008, 0.16, 8]} />
              <meshStandardMaterial {...BRASS} />
            </mesh>
            <mesh position-y={-0.17} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.012, 0.012, 0.62, 8]} />
              <meshStandardMaterial color="#2A211A" roughness={0.6} />
            </mesh>
            <mesh geometry={geo} scale={1.95} position-y={-0.98}>
              <meshStandardMaterial color={c} roughness={0.95} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// A wall shelf with stacks of folded tees and a light strip under it.
function Shelf({ position, colours }) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[1.9, 0.05, 0.42]} />
        <meshStandardMaterial color="#4A382B" roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.04, 0.16]}>
        <boxGeometry args={[1.8, 0.015, 0.03]} />
        <meshBasicMaterial color="#FFE2B0" toneMapped={false} />
      </mesh>
      {colours.map((stack, i) => (
        <group key={i} position={[-0.62 + i * 0.62, 0.03, 0]}>
          {stack.map((c, k) => (
            <mesh key={k} position-y={0.035 + k * 0.062}>
              <boxGeometry args={[0.44 - k * 0.006, 0.055, 0.32]} />
              <meshStandardMaterial color={c} roughness={1} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

// A hanging globe lamp.
function Pendant({ position }) {
  return (
    <group position={position}>
      <mesh position-y={1.5}>
        <cylinderGeometry args={[0.006, 0.006, 3, 6]} />
        <meshBasicMaterial color="#0E0C0A" />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.13, 24, 16]} />
        <meshBasicMaterial color="#FFE7BE" toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.24, 24, 16]} />
        <meshBasicMaterial color="#FFCF8A" transparent opacity={0.13} depthWrite={false} />
      </mesh>
      <pointLight intensity={2.5} distance={4} decay={1.8} color="#FFD9A8" />
    </group>
  );
}

// The shop's name over the arch, drawn once onto a small picture.
function useSign(text) {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 160;
    const x = c.getContext("2d");
    x.fillStyle = "#F3D9A4";
    x.font = '800 92px "Bricolage Grotesque", "Helvetica Neue", Arial, sans-serif';
    x.textBaseline = "middle";
    const gap = 34;
    const widths = [...text].map((ch) => x.measureText(ch).width);
    let at = (c.width - (widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1))) / 2;
    [...text].forEach((ch, i) => {
      x.fillText(ch, at, 84);
      at += widths[i] + gap;
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, [text]);
}

function warmUp(group, gl, scene, camera) {
  if (!group || group.visible) return;
  // with the studio's lights off, exactly as Review will draw it
  const studio = scene.getObjectByName("set-studio");
  group.visible = true;
  if (studio) studio.visible = false;
  try {
    // (14 Dec 2026, phones) prepared in the background where the browser can (compileAsync): the blocking compile
    // froze a phone for about half a second, a second after the room opened
    if (gl.compileAsync) gl.compileAsync(scene, camera).catch(() => {});
    else gl.compile(scene, camera);
  } catch {
    // only a head start; the room still works without it
  }
  group.visible = false;
  if (studio) studio.visible = true;
}

// (14 Dec 2026, phones) The room's first picture: every material of the studio and the tee is prepared in the
// background first (compileAsync), then drawing starts. Preparing them inside the first frame froze a phone for a
// second or more while the colour & size card was already on screen. Never waits more than 3 s.
function PrepareFirst({ onReady }) {
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  const camera = useThree((st) => st.camera);
  const invalidate = useThree((st) => st.invalidate);
  useLayoutEffect(() => {
    let done = false;
    const ready = () => {
      if (done) return;
      done = true;
      onReady();
      invalidate();
    };
    const id = setTimeout(ready, 3000);
    try {
      if (gl.compileAsync) gl.compileAsync(scene, camera).then(ready, ready);
      else ready();
    } catch {
      ready();
    }
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the tee has arrived
  return null;
}

// A spotlight that points at a given place (three needs the target to be an object in the scene).
const STUDIO_TEE = [0, 0.3, 0];
function Spot({ position, at, ...light }) {
  const ref = useRef();
  const target = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    target.position.set(...at);
    if (ref.current) ref.current.target = target;
  }, [target, at]);
  return (
    <>
      <spotLight ref={ref} position={position} {...light} />
      <primitive object={target} />
    </>
  );
}
const TEE_AT = [0, 0.45, 0];
const RACK_L = [-2.8, 0.5, -1.9];
const RACK_R = [2.8, 0.5, -1.9];

function Boutique({ visible, model, colour }) {
  const { geo } = useTeeGeometry(model);
  // how dark the customer's tee is (0 = white, 1 = black): a dark tee gets more light on its edges,
  // otherwise it would melt into the dark room
  const dark = useMemo(() => {
    const c = new THREE.Color(colour);
    return 1 - Math.min(1, Math.sqrt(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
  }, [colour]);
  // Get the room's materials ready while the customer is still designing, so
  // stepping into Review does not stutter on its first frames.
  const room = useRef();
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  const camera = useThree((st) => st.camera);
  useEffect(() => {
    const id = setTimeout(() => warmUp(room.current, gl, scene, camera), 1200);
    return () => clearTimeout(id);
  }, [gl, scene, camera]);
  const sign = useSign("IDENTEE");
  // wooden slats across the back wall (left clear around the arch)
  const slats = useMemo(() => {
    const out = [];
    for (let x = -7; x <= 7; x += 0.21) if (Math.abs(x) > 1.42) out.push(x);
    return out;
  }, []);
  const slatRef = useRef();
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    slats.forEach((x, i) => slatRef.current?.setMatrixAt(i, m.makeTranslation(x, 2, WALL_Z + 0.05)));
    if (slatRef.current) slatRef.current.instanceMatrix.needsUpdate = true;
  }, [slats]);

  return (
    <group ref={room} name="set-boutique" visible={visible}>
      {/* Soft reflections for the brass and the glossy floor (made in the scene, nothing is downloaded).
          Always loaded — the studio simply turns them down to nothing (see paintBackdrop). Loading them
          only on entering Review made the first visit stutter, because every material had to be rebuilt. */}
      {
        <Environment resolution={128} frames={1}>
          <color attach="background" args={["#0C0A08"]} />
          <Lightformer form="rect" intensity={1.8} color="#FFE6BF" position={[0, 5, 2]} rotation-x={Math.PI / 2} scale={[8, 3, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#FFD49A" position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#FFD49A" position={[6, 2, 1]} rotation-y={-Math.PI / 2} scale={[5, 3, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#FFF1D8" position={[0, 1.5, -6]} scale={[3, 4, 1]} />
        </Environment>
      }
      {/* A dark room with pools of light: one on the designed tee, one on each rack. */}
      <hemisphereLight args={["#FFE9C8", "#120E0B", 0.1]} />
      {/* the key light on the designed tee */}
      <spotLight position={[1.2, 4.8, 4.2]} angle={Math.PI / 8.5} penumbra={0.75} decay={1.5} distance={16} intensity={120} color="#FFF0D8" castShadow shadow-mapSize={SHADOW_MAP} shadow-bias={-0.0004} />
      <directionalLight position={[-3.5, 2.2, 3]} intensity={0.18} color="#FFE7C7" />
      {/* lights from behind that trace the tee's edges (stronger for a dark tee) */}
      <Spot position={[0, 3.3, -3.6]} at={TEE_AT} angle={0.42} penumbra={0.8} decay={1.4} distance={12} intensity={45 + 90 * dark} color="#FFD9A0" />
      <Spot position={[-2.7, 2.1, -2.9]} at={TEE_AT} angle={0.36} penumbra={0.9} decay={1.4} distance={10} intensity={14 + 70 * dark} color="#FFE2B8" />
      <Spot position={[2.7, 2.1, -2.9]} at={TEE_AT} angle={0.36} penumbra={0.9} decay={1.4} distance={10} intensity={14 + 70 * dark} color="#FFE2B8" />
      {/* a pool of light on each rack */}
      <Spot position={[-2.5, 3.7, 0.4]} at={RACK_L} angle={0.5} penumbra={0.85} decay={1.5} distance={10} intensity={75} color="#FFE4BC" />
      <Spot position={[2.5, 3.7, 0.4]} at={RACK_R} angle={0.5} penumbra={0.85} decay={1.5} distance={10} intensity={75} color="#FFE4BC" />

      {/* polished floor that mirrors the room */}
      <mesh rotation-x={-Math.PI / 2} position-y={FLOOR_Y} receiveShadow>
        <planeGeometry args={[30, 30]} />
        {/* (14 Dec 2026) the mirror is drawn only while this room is shown — it used to redraw the whole scene every
            frame while the customer was still designing (GatedReflectorMaterial.jsx) */}
        {/* (on a phone: a plain polished floor — the live mirror drew the whole room a second time every frame) */}
        {PHONE ? (
          <meshStandardMaterial color="#1E1712" roughness={0.42} metalness={0.35} />
        ) : (
          <GatedReflectorMaterial active={visible} color="#1E1712" roughness={0.6} metalness={0.25} mirror={0.55} mixStrength={2.4} mixBlur={1.4} blur={[240, 80]} resolution={384} depthScale={0.6} minDepthThreshold={0.4} maxDepthThreshold={1.3} />
        )}
      </mesh>
      {/* the tee's spot: a low round plinth with a ring of light */}
      <mesh position-y={FLOOR_Y + 0.035} receiveShadow castShadow>
        <cylinderGeometry args={[1.1, 1.16, 0.07, 72]} />
        <meshStandardMaterial color="#A3957C" roughness={0.9} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position-y={FLOOR_Y + 0.012}>
        <torusGeometry args={[1.2, 0.018, 10, 120]} />
        <meshBasicMaterial color="#FFDFA6" toneMapped={false} />
      </mesh>
      <pointLight position={[0, FLOOR_Y + 0.25, 0]} intensity={3} distance={3} decay={2} color="#FFDFA6" />

      {/* walls: dark plaster with wooden slats */}
      <mesh position={[0, 2.4, WALL_Z]}>
        <planeGeometry args={[30, 8]} />
        <meshStandardMaterial color="#0F0C0A" roughness={1} />
      </mesh>
      <instancedMesh ref={slatRef} args={[null, null, slats.length]}>
        <boxGeometry args={[0.1, 6, 0.06]} />
        <meshStandardMaterial color="#2A1F18" roughness={0.75} />
      </instancedMesh>
      <mesh position={[-6.6, 2.4, 0]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[14, 8]} />
        <meshStandardMaterial color="#100D0B" roughness={1} />
      </mesh>
      <mesh position={[6.6, 2.4, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[14, 8]} />
        <meshStandardMaterial color="#100D0B" roughness={1} />
      </mesh>

      {/* the lit arch behind the tee, framed in brass, with the shop's name over it */}
      <group position={[0, 0, WALL_Z + 0.04]}>
        <mesh position={[0, 0.35, -0.01]}>
          <planeGeometry args={[2.5, 2.3]} />
          <meshStandardMaterial {...BRASS} />
        </mesh>
        <mesh position={[0, 1.5, -0.01]}>
          <circleGeometry args={[1.25, 64, 0, Math.PI]} />
          <meshStandardMaterial {...BRASS} />
        </mesh>
        <mesh position-y={0.35}>
          <planeGeometry args={[2.32, 2.3]} />
          <meshBasicMaterial color="#4E3D27" toneMapped={false} />
        </mesh>
        <mesh position-y={1.5}>
          <circleGeometry args={[1.16, 64, 0, Math.PI]} />
          <meshBasicMaterial color="#4E3D27" toneMapped={false} />
        </mesh>
        {/* light strips beside the arch */}
        {[-1.36, 1.36].map((x) => (
          <mesh key={x} position={[x, 0.75, 0.05]}>
            <boxGeometry args={[0.025, 3.1, 0.02]} />
            <meshBasicMaterial color="#FFDFA6" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 3.08, WALL_Z + 0.12]}>
        <planeGeometry args={[2.2, 0.34]} />
        <meshBasicMaterial map={sign} transparent toneMapped={false} />
      </mesh>

      {/* a clothes rack on each side, with a lamp over each */}
      <Rack geo={geo} position={[-2.8, 0, -1.9]} turn={0.5} colours={RACK_TEES.slice(0, PHONE ? 3 : 6)} />
      <Rack geo={geo} position={[2.8, 0, -1.9]} turn={-0.5} colours={PHONE ? RACK_TEES.slice(4, 7) : [...RACK_TEES.slice(3), ...RACK_TEES.slice(0, 1)]} />
      <Pendant position={[-2.75, 2.25, -1.55]} />
      <Pendant position={[2.75, 2.25, -1.55]} />

      {/* shelves of folded tees on the back wall */}
      <Shelf position={[-3.2, 2.35, WALL_Z + 0.3]} colours={[["#EFE7D6", "#C9B48E", "#EFE7D6"], ["#1F2A44", "#15130F"], ["#5A1F2B", "#8C3B2A", "#5A1F2B"]]} />
      <Shelf position={[3.2, 2.35, WALL_Z + 0.3]} colours={[["#4A5A3A", "#EFE7D6"], ["#B9A8D6", "#EFE7D6", "#B9A8D6"], ["#15130F", "#1F2A44"]]} />

      {/* a round seat with a folded tee, and a tall mirror */}
      <group position={[-2.1, 0, 1.1]}>
        <mesh position-y={FLOOR_Y + 0.24} castShadow receiveShadow>
          <cylinderGeometry args={[0.42, 0.4, 0.48, 48]} />
          <meshStandardMaterial color="#7A5A40" roughness={0.9} />
        </mesh>
        <mesh position={[0.02, FLOOR_Y + 0.51, 0]} rotation-y={0.4}>
          <boxGeometry args={[0.42, 0.06, 0.3]} />
          <meshStandardMaterial color="#EFE7D6" roughness={1} />
        </mesh>
      </group>
      <group position={[4.3, 0, -3.4]} rotation-y={-0.75}>
        <mesh position-y={0.55}>
          <boxGeometry args={[0.92, 2.74, 0.05]} />
          <meshStandardMaterial {...BRASS} />
        </mesh>
        <mesh position={[0, 0.55, 0.03]}>
          <planeGeometry args={[0.8, 2.62]} />
          <meshStandardMaterial color="#DDE2E4" metalness={1} roughness={0.06} />
        </mesh>
      </group>

      {/* dust in the light */}
      <Sparkles count={PHONE ? 14 : 36} scale={[3.2, 3, 2.4]} position={[0, 0.9, 0.2]} size={1.6} speed={0.25} opacity={0.35} color="#FFE7BE" />
    </group>
  );
}

/* ---------- the unfold ----------
   In the Review step the tee arrives folded like one from a shop shelf
   (both sides tucked behind, then folded in half), rises, opens in the air,
   and only then the customer's prints appear on it.

   The tee is a fixed shape, not cloth, so the folds are done while drawing:
   every point beyond a fold line is swung round that line. The same swing is
   applied to the tee, to its shadow and to every print, so they stay together. */
const FOLD = {
  left: { value: 0 }, // angle of each fold: 0 = open, PI = folded flat
  right: { value: 0 },
  bottom: { value: 0 },
  dims: { value: new THREE.Vector4(0.15, 0, 0.03, 0.12) }, // side fold line (x), bottom fold line (y), layer gap, how flat a folded tee is pressed
  printAt: 1e9, // seconds since the prints started to appear (huge = fully shown)
};
const FOLD_GLSL = /* glsl */ `
uniform float uFoldL;
uniform float uFoldR;
uniform float uFoldB;
uniform vec4 uFoldDims;
const float FOLD_SOFT = 0.09; // the crease is a soft curve, not a hard edge
vec3 foldPos(vec3 p) {
  float k = max(max(uFoldL, uFoldR), uFoldB) / 3.14159;
  p.z *= mix(1.0, uFoldDims.w, smoothstep(0.0, 0.7, k));
  float xs = uFoldDims.x;
  if (p.x > xs) {
    float d = p.x - xs; float f = clamp(d / FOLD_SOFT, 0.0, 1.0); float a = uFoldL * f;
    float z = p.z;
    p.x = xs + d * cos(a) + z * sin(a);
    p.z = -d * sin(a) + z * cos(a) - uFoldDims.z * f * (1.0 - cos(uFoldL)) * 0.5;
  } else if (p.x < -xs) {
    float d = -xs - p.x; float f = clamp(d / FOLD_SOFT, 0.0, 1.0); float a = uFoldR * f;
    float z = p.z;
    p.x = -xs - (d * cos(a) + z * sin(a));
    p.z = -d * sin(a) + z * cos(a) - uFoldDims.z * f * (1.0 - cos(uFoldR));
  }
  if (p.y < uFoldDims.y) {
    float d = p.y - uFoldDims.y; float f = clamp(-d / FOLD_SOFT, 0.0, 1.0); float b = uFoldB * f;
    float z = p.z;
    p.y = uFoldDims.y + d * cos(b) - z * sin(b);
    p.z = d * sin(b) + z * cos(b) - uFoldDims.z * f * (1.0 - cos(uFoldB)) * 1.5;
  }
  return p;
}
vec3 foldDir(vec3 n, vec3 p) {
  float xs = uFoldDims.x;
  if (p.x > xs) { float a = uFoldL * clamp((p.x - xs) / FOLD_SOFT, 0.0, 1.0); n = vec3(n.x * cos(a) + n.z * sin(a), n.y, -n.x * sin(a) + n.z * cos(a)); }
  else if (p.x < -xs) { float a = uFoldR * clamp((-xs - p.x) / FOLD_SOFT, 0.0, 1.0); n = vec3(n.x * cos(a) - n.z * sin(a), n.y, n.x * sin(a) + n.z * cos(a)); }
  if (p.y < uFoldDims.y) { float b = uFoldB * clamp((uFoldDims.y - p.y) / FOLD_SOFT, 0.0, 1.0); n = vec3(n.x, n.y * cos(b) - n.z * sin(b), n.y * sin(b) + n.z * cos(b)); }
  return n;
}
`;
// Makes a material draw the fold (used on the tee, its shadow and the prints).
function foldable(shader) {
  shader.uniforms.uFoldL = FOLD.left;
  shader.uniforms.uFoldR = FOLD.right;
  shader.uniforms.uFoldB = FOLD.bottom;
  shader.uniforms.uFoldDims = FOLD.dims;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${FOLD_GLSL}`)
    .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = foldDir(objectNormal, position);")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = foldPos(transformed);");
}
const foldKey = () => "identee-fold";
// where the folded tee rests before it lifts: just above the plinth, moved forward so the packet sits over its middle
const FLAT_Y = -0.66;
const FLAT_Z = 0.42;
// The reveal moves like something with weight: each part starts gently,
// swings, and settles (a spring), instead of stopping dead. z < 1 lets it go
// a touch past its resting place and come back.
const spring = (t, w, z = 1) => {
  if (t <= 0) return 0;
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
};
// The reveal, in seconds: the folded tee lies on the plinth, lifts and
// stands up, the bottom half drops open, both sides open together like arms,
// then the prints appear. Each part begins as the one before it settles.
const UNFOLD = { lift: 0.35, bottom: 1.25, sides: 1.8, print: 2.55, end: 4.3 };
function setFold(t) {
  FOLD.bottom.value = Math.PI * (1 - spring(t - UNFOLD.bottom, 5.2, 0.85));
  FOLD.left.value = Math.PI * (1 - spring(t - UNFOLD.sides, 5.4, 0.82));
  FOLD.right.value = FOLD.left.value;
  FOLD.printAt = t - UNFOLD.print;
}
function openFold() {
  FOLD.left.value = 0;
  FOLD.right.value = 0;
  FOLD.bottom.value = 0;
  FOLD.printAt = 1e9;
}
// how visible a print is while they appear one after another
const printShown = (order) => {
  const k = Math.min(1, Math.max(0, (FOLD.printAt - order * 0.25) / 0.9));
  return k * k * (3 - 2 * k);
};

/* ---------- the tee ---------- */
// Quantized glTF positions are small integers: copy to floats before moving them.
function floatGeometry(src) {
  const geo = new THREE.BufferGeometry();
  // color: baked shading some models carry (the collar crop top's collar shadow), multiplied with the garment colour
  for (const name of ["position", "normal", "tangent", "uv", "color"]) {
    const at = src.getAttribute(name);
    if (!at) continue;
    const arr = new Float32Array(at.count * at.itemSize);
    const get = [at.getX, at.getY, at.getZ, at.getW];
    for (let i = 0; i < at.count; i++) for (let k = 0; k < at.itemSize; k++) arr[i * at.itemSize + k] = get[k].call(at, i);
    geo.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
  }
  if (src.index) geo.setIndex(Array.from(src.index.array));
  return geo;
}

// The tee drawn to the size chart's shape (teeModel.js widenFor, 19 Nov 2026): the body k times wider and deeper, the
// sleeves moved out with it at their own size. Before the centring, in the model's own space (x across = raw x, y up
// = raw z, z = −raw y), so the measured heights stay the anchors' own. The prints are pressed onto this shape at their
// true size, so they are not stretched with it.
function widenGeometry(geo, k, half) {
  const pos = geo.getAttribute("position");
  // the body's depth middle (the sleeves left out)
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) > half) continue;
    const z = pos.getZ(i);
    if (z < lo) lo = z;
    if (z > hi) hi = z;
  }
  const mid = (lo + hi) / 2;
  const nor = geo.getAttribute("normal");
  const tan = geo.getAttribute("tangent");
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const kx = Math.abs(x) <= half ? k : 1; // how much this bit is stretched across
    const kz = widenDepth(x, k, half);
    pos.setXYZ(i, widenX(x, k, half), pos.getY(i), mid + (pos.getZ(i) - mid) * kz);
    // a stretched surface turns its normals the other way (divided by the stretch), its tangents with it
    // (14 Dec 2026: set straight from the vector — no new list per corner, about 70,000 per size tap)
    if (nor) {
      v.set(nor.getX(i) / kx, nor.getY(i), nor.getZ(i) / kz).normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
    if (tan) {
      v.set(tan.getX(i) * kx, tan.getY(i), tan.getZ(i) * kz).normalize();
      tan.setXYZ(i, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
}

// (14 Dec 2026, phone smoothness) The model copied to floats, placed and given its collar dip — the same for every
// size, so it is made once per model and each size tap only widens a copy of it (the copy and dip took about half of
// a size tap's freeze). Never drawn itself, so it holds nothing on the graphics card.
const teeBases = new WeakMap(); // gltf.scene → Map(neckDip → { geo, src })
function teeBase(gltf, dip) {
  let byDip = teeBases.get(gltf.scene);
  if (!byDip) teeBases.set(gltf.scene, (byDip = new Map()));
  if (!byDip.has(dip)) {
    gltf.scene.updateMatrixWorld(true);
    let src = null;
    gltf.scene.traverse((o) => {
      if (o.isMesh && !src) src = o;
    });
    const geo = floatGeometry(src.geometry).applyMatrix4(src.matrixWorld);
    // the front collar lower than the back one, so front and back read apart (13 Nov 2026, feedback 1). Before the
    // centring: the heights are still the anchors' own. The tee's size and middle stay the same, so the Review,
    // cart and order pictures keep their framing.
    if (dip) dipFrontNeck(geo, dip);
    byDip.set(dip, { geo, src });
  }
  return byDip.get(dip);
}

function useTeeGeometry(model, widen = 1) {
  const gltf = useGLTF(model.url);
  const hang = model.hangHalfHeight;
  const dip = model.neckDip;
  const half = model.bodyHalf;
  const k = half && widen > 0 ? widen : 1;
  const built = useMemo(() => {
    const base = teeBase(gltf, dip);
    const src = base.src;
    const geo = base.geo.clone(); // this size's own copy (freed below when the size changes)
    if (k !== 1) widenGeometry(geo, k, half);
    geo.computeBoundingBox();
    const c = new THREE.Vector3();
    geo.boundingBox.getCenter(c);
    // a crop hangs from its shoulders at the same height as a full-length tee (else, centred, it floats up)
    if (hang) c.y = geo.boundingBox.max.y - hang;
    const offset = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
    geo.applyMatrix4(offset);
    // measured points are raw z-up: (x, y, z) → (x, z, −y), then the same centring
    const toModel = offset.clone().multiply(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)),
    );
    const probe = new THREE.Mesh(geo); // identity transform: raycasts in model space
    probe.userData.toModel = toModel;
    probe.userData.widen = { k, half };
    const map = src.material.map;
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    return { geo, probe, map, normalMap: src.material.normalMap, centre: c };
  }, [gltf, hang, dip, k, half]);
  // (14 Dec 2026) Each size with another chart width builds a new tee shape here, and the old one was never freed:
  // flicking through XS…5XL on a phone kept one tee's buffers on the graphics card per tap. Free the old shape when a
  // new one replaces it (only our own copy: the model's pictures are shared, so they are left alone).
  useEffect(() => () => built.geo.dispose(), [built]);
  return built;
}

const SLEEVE_DEPTH = 0.09; // metres: enough for the sleeve's curve, not enough to reach the body behind it

// The sleeve's general direction over the whole print area. (One triangle's
// own direction can sit on a fold and tilt the whole print.)
function sleeveNormal(probe, r, p, geometry, firstHit) {
  const sum = new THREE.Vector3();
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const q = new THREE.Vector3(p.x, p.y + (j / 2) * geometry.h * 0.35, p.z + (i / 2) * geometry.w * 0.35);
      const hit = hitAlong(probe, r.origin(q), r.dir); // (14 Dec 2026: the same hit, only the triangles in line tested)
      // only the sleeve's outer face (a ray past the sleeve's edge would hit the body)
      if (hit && Math.abs(hit.distance - firstHit.distance) < 0.06) sum.add(hit.face.normal);
    }
  }
  return sum.lengthSq() > 0 ? sum.normalize() : firstHit.face.normal.clone().normalize();
}

// Keep only the decal's triangles that face the way the print is pressed on.
function keepFacing(geo, n, min) {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const P = [];
  const N = [];
  const U = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    let facing = 0;
    for (let k = 0; k < 3; k++) facing += v.fromBufferAttribute(nor, i + k).dot(n);
    if (facing / 3 < min) continue;
    for (let k = 0; k < 3; k++) {
      P.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
      N.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k));
      U.push(uv.getX(i + k), uv.getY(i + k));
    }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
}

// Where a print area's middle lands on the tee (model space), or null.
function landOn(probe, spot) {
  const p = new THREE.Vector3(...areaCentreRaw(spot)).applyMatrix4(probe.userData.toModel);
  const r = RAY[spot.side];
  // (14 Dec 2026, phone smoothness) only the tee's triangles across the ray's line are tested — the same hit; stepping
  // into the room tested ~20 print areas against all ~60,000 triangles (about 200 ms on a laptop, ~1 s on a phone)
  const hit = hitAlong(probe, r.origin(p), r.dir);
  return hit ? { p, r, hit } : null;
}

// The shape of a print area pressed onto the tee: { geo, point, normal } or null.
function pressOn(probe, geometry) {
  {
    if (!geometry) return null;
    const landed = landOn(probe, geometry);
    if (!landed) return null;
    const { p, r, hit } = landed;
    // Front and back prints are pressed on flat, so project them straight
    // on. (The fabric's own direction at the area's middle can face sideways
    // on a fold, which twisted tall or off-centre areas.) Sleeves slope, so
    // they keep the fabric's direction.
    const flat = FLAT_SIDES.includes(geometry.side);
    const n = flat ? r.dir.clone().negate() : sleeveNormal(probe, r, p, geometry, hit);
    const up = new THREE.Vector3(0, 1, 0);
    const xAxis = up.clone().cross(n).normalize();
    const yAxis = n.clone().cross(xAxis);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, n));
    // (14 Dec 2026) decalNear: the same shape as DecalGeometry, only the tee's triangles near the print looked at
    const geo = decalNear(probe, hit.point.clone(), new THREE.Euler().setFromQuaternion(q), new THREE.Vector3(geometry.w, geometry.h, flat ? 0.18 : SLEEVE_DEPTH));
    // a sleeve print must stay on the sleeve's outer face: drop the bits that
    // landed on folds turned away from it, the hem's inside or the body behind
    if (!flat) keepFacing(geo, n, 0.3);
    // The tee is made of two layers of fabric, an outer and an inner one. A print belongs on the outer
    // layer only: its inner-layer copy faces the other way, so a tap on the FRONT of the tee went through
    // and landed on a BACK print's inner layer (and opened the back area).
    else keepFacing(geo, n, -0.3);
    return { geo, point: hit.point.clone(), normal: n };
  }
}

// The glow that shows a print area on the tee while the pointer is over it
// (or over its card in the list): a soft gold patch with a bright edge.
function AreaGlow({ probe, spot }) {
  const built = useMemo(() => pressOn(probe, spot), [probe, spot]);
  const mat = useRef();
  const tex = useMemo(() => {
    const long = Math.max(spot.w, spot.h);
    const c = document.createElement("canvas");
    c.width = Math.max(64, Math.round((512 * spot.w) / long));
    c.height = Math.max(64, Math.round((512 * spot.h) / long));
    const g = c.getContext("2d");
    const line = 6;
    g.fillStyle = "rgba(255,220,140,.3)";
    g.fillRect(0, 0, c.width, c.height);
    g.lineWidth = line;
    g.strokeStyle = "rgba(90,62,10,.7)"; // dark edge, so it also shows on a cream or white tee
    g.strokeRect(line / 2, line / 2, c.width - line, c.height - line);
    g.strokeStyle = "rgba(255,236,180,1)";
    g.strokeRect(line * 1.5, line * 1.5, c.width - line * 3, c.height - line * 3);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [spot]);
  useEffect(() => () => built?.geo.dispose(), [built]);
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame((st) => {
    if (mat.current) mat.current.opacity = Math.min(1, mat.current.opacity + 0.14) * (0.86 + 0.14 * Math.sin(st.clock.elapsedTime * 4));
  });
  if (!built) return null;
  return (
    <mesh geometry={built.geo} renderOrder={3} name="area-glow">
      <meshBasicMaterial ref={mat} map={tex} transparent opacity={0} depthWrite={false} polygonOffset polygonOffsetFactor={-6} toneMapped={false} />
    </mesh>
  );
}

function Decal({ probe, spot, canvas, version, areaKey, onPick, interactive, order, tapMode = false }) {
  const texRef = useRef(null);
  const matRef = useRef(null);
  const age = useRef(0); // seconds this print has been on the tee: it fades in when first placed
  useFrame((_, dt) => {
    age.current += Math.min(dt, 0.05);
    if (matRef.current) matRef.current.opacity = printShown(order) * Math.min(1, age.current / 0.4);
  });
  // (by its numbers, not the object: a print in a free place that was dragged gives the page new places for every print,
  // and pressing each one onto the tee again took a second or more — only the one that moved is pressed again)
  const spotSig = spot ? JSON.stringify(spot) : "";
  const geometry = useMemo(() => (spotSig ? JSON.parse(spotSig) : null), [spotSig]);
  // (14 Dec 2026) pressed only when there is something to show: every empty print area (about 20) used to be pressed
  // onto the tee — a decal over the whole tee, up to 25 ray tests for a sleeve — and again on every size tap, a long
  // freeze on phones for prints nobody sees
  const showing = !!canvas;
  const built = useMemo(() => (showing ? pressOn(probe, geometry) : null), [geometry, probe, showing]);

  useEffect(() => () => built?.geo.dispose(), [built]);
  useEffect(() => {
    if (texRef.current && canvas) {
      texRef.current.image = canvas;
      texRef.current.needsUpdate = true;
    }
  }, [canvas, version]);

  if (!built || !canvas) return null;
  return (
    <mesh
      geometry={built.geo}
      renderOrder={2}
      userData={{ areaKey, point: built.point, normal: built.normal, w: geometry.w, h: geometry.h }}
      onClick={(e) => {
        // ("Anywhere": the tap goes on to the tee itself, which says where it landed)
        if (!interactive || e.delta > 6 || tapMode) return;
        // only from the side it is printed on: a tap on the front must not reach a print on the back
        const look = e.ray.direction.clone().transformDirection(new THREE.Matrix4().copy(e.object.matrixWorld).invert());
        if (look.dot(built.normal) > -0.1) return;
        e.stopPropagation();
        onPick?.(areaKey);
      }}
    >
      <meshStandardMaterial ref={matRef} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} roughness={0.8} onBeforeCompile={foldable} customProgramCacheKey={foldKey}>
        <canvasTexture ref={texRef} attach="map" args={[canvas]} colorSpace={THREE.SRGBColorSpace} anisotropy={8} />
      </meshStandardMaterial>
    </mesh>
  );
}

// The IDENTEE woven neck label sewn inside the back neck (13–14 Nov 2026, neckLabel.js). Part of the blank tee, never a
// print area: it can't be tapped (taps go through to the tee as before), it never fades with the prints, and the
// print files never see it. It shows through the neck opening from the front, and close up in the "label" view.
const noHit = () => {};
// (14 Dec 2026, phone smoothness) The label's woven picture for a size, drawn once per size and kept: weaving it pixel by
// pixel was most of a size tap's freeze (about 35 ms on a laptop, several times that on a phone). A new size's picture
// is drawn just after the tap has been shown, not inside it. (A failed one — its font didn't load — is not kept.)
const labelArts = new Map();
function labelArt(size) {
  if (!labelArts.has(size)) {
    const art = new Promise((ok) => setTimeout(ok, 0))
      .then(() => neckLabelCanvas({ size }))
      .catch((err) => {
        labelArts.delete(size);
        throw err;
      });
    labelArts.set(size, art);
  }
  return labelArts.get(size);
}
function NeckLabel({ probe, model, label }) {
  const built = useMemo(() => pressLabel(probe, labelSpot(model, label.lengthCm)), [probe, model, label.lengthCm]);
  const [tex, setTex] = useState(null);
  useEffect(() => {
    let alive = true;
    // the same woven tag on every colour (14 Nov 2026): only the size on its tab changes
    labelArt(label.size)
      .then((canvas) => {
        if (!alive) return;
        const t = new THREE.CanvasTexture(canvas);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        setTex(t);
      })
      .catch(() => {}); // (its font didn't load: no label rather than one in the wrong letters)
    return () => {
      alive = false;
    };
  }, [label.size]);
  // the old picture is let go only once the label shows the new one (letting go before could upload it again)
  useEffect(() => () => tex?.dispose(), [tex]);
  useEffect(() => () => built?.geo.dispose(), [built]);
  if (!built || !tex) return null;
  return (
    <mesh geometry={built.geo} renderOrder={2} name="neck-label" userData={{ point: built.point }} raycast={noHit}>
      <meshStandardMaterial map={tex} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} roughness={0.85} metalness={0} onBeforeCompile={foldable} customProgramCacheKey={foldKey} />
    </mesh>
  );
}

// Print areas that can be picked by pointing at a garment piece: where each one's middle lands on it.
// Where each print area's middle landed on a tee, by the area's numbers: a hotspot whose place did not change is not
// measured again when another print is dragged (free placement phase 3). Kept per tee model; never more than 300.
const landedOn = new WeakMap();
function landOnce(probe, spot) {
  let seen = landedOn.get(probe);
  if (!seen || seen.size > 300) landedOn.set(probe, (seen = new Map()));
  const k = JSON.stringify(spot);
  if (!seen.has(k)) seen.set(k, landOn(probe, spot));
  return seen.get(k);
}

// (14 Dec 2026, phone smoothness) Returns a getter: the places are only needed when the tee is pointed at or tapped, so
// they are worked out in a quiet moment after the tee is drawn (or at the first tap, if that comes sooner) — no longer
// inside the tap that stepped into the room or changed the size (about 40–200 ms on a laptop, several times on a phone).
const NO_HOTSPOTS = [];
const placesMade = new WeakMap(); // probe → WeakMap(hotspots → places)
function placesOf(hotspots, probe) {
  let byList = placesMade.get(probe);
  if (!byList) placesMade.set(probe, (byList = new WeakMap()));
  if (!byList.has(hotspots)) {
    byList.set(
      hotspots,
      hotspots
        .map(({ key, spot, main }) => {
          const landed = landOnce(probe, spot);
          // rank: the smaller area wins where areas overlap, but a side's main area is favoured
          // and a tall thin strip gives way (it runs through the middle of the bigger areas)
          const rank = spot.w * spot.h * (main ? 0.5 : 1) * (spot.h / spot.w > 3 ? 3 : 1);
          return landed ? { key, side: spot.side, at: landed.hit.point, w: spot.w, h: spot.h, rank } : null;
        })
        .filter(Boolean),
    );
  }
  return byList.get(hotspots);
}
function useTargets(hotspots, probe) {
  const list = hotspots || NO_HOTSPOTS;
  useEffect(() => {
    if (!list.length) return undefined;
    const later = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 1500 }) : (fn) => setTimeout(fn, 200);
    const stop = window.cancelIdleCallback || clearTimeout;
    const id = later(() => placesOf(list, probe));
    return () => stop(id);
  }, [list, probe]);
  return useCallback(() => placesOf(list, probe), [list, probe]);
}

// The print area under the pointer on a piece: of those that contain the point, the one with the lowest rank
// (so Left Chest wins inside Centre Front, and Centre Front wins in the middle of the chest).
function areaUnder(e, piece, targets, activeKey) {
  if (!piece || !e.face) return null;
  const p = piece.worldToLocal(e.point.clone());
  const n = e.face.normal;
  // Front or back: the side being looked at. (Not the fabric's own direction at that spot — on this
  // model it is unreliable in places, and a tap on the front was read as the back.) Seen edge-on,
  // it is the half of the tee the point is in.
  const look = e.ray.direction.clone().transformDirection(new THREE.Matrix4().copy(piece.matrixWorld).invert());
  const onFront = look.z < -0.15 ? true : look.z > 0.15 ? false : p.z > 0;
  let best = null;
  for (const t of targets) {
    const sleeve = t.side === "left" || t.side === "right";
    const inside = sleeve
      ? Math.abs(n.x) > 0.45 && Math.abs(p.x - t.at.x) < 0.1 && Math.abs(p.z - t.at.z) <= t.w / 2 && Math.abs(p.y - t.at.y) <= t.h / 2
      : (t.side !== "back") === onFront && Math.abs(p.x - t.at.x) <= t.w / 2 && Math.abs(p.y - t.at.y) <= t.h / 2;
    if (inside && (!best || t.rank < best.rank)) best = t;
  }
  return best && best.key !== activeKey ? best.key : null;
}

// The co-ord set's shorts, hanging under the tee (inside the tee's group, so they turn, sway and are
// photographed with it). Their own mesh, prints, glow and pointer handling; hidden during the reveal.
function Bottoms({ part, teeCentre, colour, areas, hotspots, glowKey, glowSpot, activeKey, interactive, onPickArea, hover, unfold, tapMode = false, onTapPoint }) {
  const { geo, probe, centre } = useTeeGeometry(part);
  const mesh = useRef();
  const mat = useRef();
  const target = useMemo(() => new THREE.Color(colour), [colour]);
  const targets = useTargets(hotspots, probe);
  useFrame((_, dt) => {
    if (mat.current) mat.current.color.lerp(target, Math.min(1, dt * 6));
    if (mesh.current) mesh.current.visible = !unfold.current.on;
  });
  // the two models' own placement against each other, then the offset
  const [ox, oy, oz] = part.offset || [0, 0, 0];
  const at = [centre.x - teeCentre.x + ox, centre.y - teeCentre.y + oy, centre.z - teeCentre.z + oz];
  const areaAt = (e) => areaUnder(e, mesh.current, targets(), activeKey);
  return (
    <mesh
      ref={mesh}
      name="bottoms"
      geometry={geo}
      position={at}
      castShadow
      onPointerMove={(e) => {
        if (!interactive || e.buttons) return;
        e.stopPropagation();
        hover(areaAt(e));
      }}
      onPointerOut={() => hover(null)}
      onClick={(e) => {
        if (!interactive || e.delta > 6) return;
        e.stopPropagation();
        // ("Anywhere" is for the tee: the shorts have no free places — the page says where to tap instead)
        if (tapMode) return onTapPoint?.({ raw: null, side: "shorts" });
        const key = areaAt(e);
        if (key) onPickArea?.(key);
      }}
    >
      <meshStandardMaterial ref={mat} color={colour} roughness={0.92} metalness={0} side={THREE.DoubleSide} />
      {areas.map((a, i) => (
        <Decal key={`${a.key}-${a.spotKey}`} order={i} areaKey={a.key} probe={probe} spot={a.spot} canvas={a.canvas} version={a.version} onPick={onPickArea} interactive={interactive} tapMode={tapMode} />
      ))}
      {interactive && glowSpot && <AreaGlow key={glowKey} probe={probe} spot={glowSpot} />}
    </mesh>
  );
}

const onBottoms = (spot) => spot?.side === "shorts";

function Tee({ model, colour, areas, onPickArea, interactive, still, spotsRef, turntable, spin, face, spinSpeed, unfoldKey, onLit, onDrawn, hotspots, glowKey, activeKey, onHoverArea, popKey, showcase, twirlKey, handKey, neckLabel, tapMode = false, onTapPoint, widen = 1 }) {
  const { geo, probe, map, normalMap, centre } = useTeeGeometry(model, widen);
  // a full turn that eases out: on stepping into the room and when the tee's colour is changed there
  const twirl = useRef({ key: twirlKey, t: 9, from: 0 });
  const group = useRef();
  const mesh = useRef();
  const mat = useRef();
  const target = useMemo(() => new THREE.Color(colour), [colour]);
  const speed = useRef(0); // turntable speed, eased
  // Review (turntable): dragging left / right turns the tee itself, all the way round. After a drag it stays where the
  // customer left it (the auto-turn pauses) until a button is used again (Turn, Front / Back / Left / Right).
  const { gl, invalidate } = useThree();
  const turnDrag = useRef({ on: false, x: 0, dx: 0, moved: 0, held: false });
  useEffect(() => {
    turnDrag.current.held = false;
  }, [spin, face, handKey]); // (handKey: a Front / Back / Left / Right / 360° tap — also the same side again)
  useEffect(() => {
    if (!turntable) return undefined;
    const el = gl.domElement;
    const d = turnDrag.current;
    const down = (e) => {
      if (e.button > 0) return;
      d.on = true;
      d.x = e.clientX;
      d.moved = 0;
    };
    const move = (e) => {
      if (!d.on) return;
      const dx = e.clientX - d.x;
      d.x = e.clientX;
      d.dx += dx;
      d.moved += Math.abs(dx);
      if (d.moved > 4) d.held = true; // (a tap is not a drag)
      invalidate();
    };
    const up = () => {
      d.on = false;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [turntable, gl, invalidate]);
  // "Anywhere": the furthest the pointer got from where it went down. A mouse 'click' comes after any press however
  // far the mouse moved (R3F's e.delta is only end minus start), so a drag that turned the tee and ended near where it
  // started put a print there. A second finger (a pinch) is never a tap.
  const travel = useRef({ on: false, x: 0, y: 0, most: 0 });
  useEffect(() => {
    if (!tapMode) return undefined;
    const el = gl.domElement;
    const t = travel.current;
    const down = (e) => {
      if (e.isPrimary === false) return void (t.most = Infinity);
      Object.assign(t, { on: true, x: e.clientX, y: e.clientY, most: 0 });
    };
    const move = (e) => {
      if (t.on && e.isPrimary !== false) t.most = Math.max(t.most, Math.hypot(e.clientX - t.x, e.clientY - t.y));
    };
    const up = () => {
      t.on = false;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [tapMode, gl]);
  const wasTap = () => travel.current.most <= 6;
  // a co-ord set's shorts are a second piece: their areas, hotspots and glow go to it
  const teeAreas = model.bottom ? areas.filter((a) => !onBottoms(a.spot)) : areas;
  const teeHotspots = useMemo(() => (model.bottom ? (hotspots || []).filter((h) => !onBottoms(h.spot)) : hotspots), [hotspots, model.bottom]);
  const bottomHotspots = useMemo(() => (hotspots || []).filter((h) => onBottoms(h.spot)), [hotspots]);
  const targets = useTargets(teeHotspots, probe);
  const areaAt = (e) => areaUnder(e, mesh.current, targets(), activeKey);
  const baseScale = TEE_SCALE * (model.outfit?.scale || 1);
  const hovered = useRef(null);
  const hover = (key) => {
    if (hovered.current === key) return;
    hovered.current = key;
    onHoverArea?.(key);
  };
  const glowSpot = glowKey && glowKey !== activeKey ? hotspots?.find((h) => h.key === glowKey)?.spot : null;
  // a small pop when something lands on the tee or its colour changes
  const popped = useRef(popKey);
  const firstColour = useRef(colour);
  useEffect(() => {
    if (firstColour.current === colour) return;
    firstColour.current = colour;
    PULSE.t = 0;
  }, [colour]);
  // the reveal: starts when unfoldKey changes (0 = no reveal); a tap on the tee skips it
  // s = seconds of the reveal played so far (it counts its own time, so a slow frame pauses it instead of skipping ahead)
  const unfold = useRef({ key: 0, s: 0, on: false });
  // frames drawn since the dressing room appeared: the first few are slow the first time (the room is being
  // built), so the reveal and the "lights on" wait for them
  const roomFrames = useRef(0);
  const drawnFrames = useRef(0); // (24 Nov 2026) frames drawn with the tee in it, in any room — for onDrawn
  const shadow = useMemo(() => {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.onBeforeCompile = foldable;
    m.customProgramCacheKey = foldKey;
    return m;
  }, []);
  useLayoutEffect(() => {
    // fold lines from the tee's own size: sides at 30% of the half width, bottom at half the height
    const b = geo.boundingBox;
    if (b) FOLD.dims.value.set(Math.max(Math.abs(b.min.x), Math.abs(b.max.x)) * 0.3, (b.min.y + b.max.y) / 2, 0.03, 0.12);
  }, [geo]);
  useEffect(() => openFold, []);

  useFrame((state, dt) => {
    if (mat.current) mat.current.color.lerp(target, Math.min(1, dt * 6));
    const g = group.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    const k = still ? 0 : 1;
    if (popped.current !== popKey) {
      popped.current = popKey;
      PULSE.t = 0;
    }
    // the pop: a quick swell that settles (only for something added; a colour change just lights the ring)
    const x = PULSE.t / 0.5;
    g.scale.setScalar(baseScale * (1 + (x < 1 && !turntable ? 0.035 * Math.sin(Math.PI * x) * (1 - x) : 0)));
    const u = unfold.current;
    if (u.key !== unfoldKey) {
      u.key = unfoldKey;
      u.on = !!unfoldKey && turntable;
      u.s = 0;
    }
    roomFrames.current = turntable ? roomFrames.current + 1 : 0;
    const settled = roomFrames.current > 4;
    if (roomFrames.current === 5) onLit?.();
    // the tee itself has been drawn a few frames (its model is in): MockupCamera only takes pictures after this
    drawnFrames.current += 1;
    if (drawnFrames.current === 5) onDrawn?.();
    if (u.on && settled) u.s += Math.min(dt, 0.05);
    if (u.on && (!turntable || u.s > UNFOLD.end)) u.on = false;
    if (u.on) {
      // folded, lying flat on the plinth like a tee on a shop table; it lifts straight up and stands, then opens
      const s = u.s;
      const up = spring(s - UNFOLD.lift, 4.2);
      setFold(s);
      g.position.y = THREE.MathUtils.lerp(FLAT_Y, TEE_Y + 0.22, up) + Math.sin(t / 1.4) * 0.025 * spring(s - 2.6, 2);
      g.position.z = FLAT_Z * (1 - up);
      g.rotation.x = (-Math.PI / 2) * (1 - up);
      g.rotation.y = 0;
      speed.current = 0;
      return;
    }
    openFold();
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, 0.06);
    g.position.z = THREE.MathUtils.lerp(g.position.z, 0, 0.1);
    g.position.y = THREE.MathUtils.lerp(g.position.y, TEE_Y + (turntable ? 0.22 : 0) + Math.sin(t / 1.4) * 0.025 * k, 0.08);
    // the shortest way round to an angle
    const towards = (to, f) => {
      const d = Math.atan2(Math.sin(to - g.rotation.y), Math.cos(to - g.rotation.y));
      g.rotation.y += d * f;
    };
    if (turntable && turnDrag.current.held) {
      // turned by hand: follows the finger / mouse (a full width of the screen ≈ one and a half turns)
      const d = turnDrag.current;
      if (d.dx) {
        g.rotation.y += d.dx * 0.012;
        d.dx = 0;
      }
      speed.current = 0;
    } else if (turntable && spin && face == null) {
      // Review: the tee itself turns (the room stays still); spinSpeed 2 = one turn in 30 s
      speed.current += ((spinSpeed * Math.PI) / 30 - speed.current) * 0.05;
      g.rotation.y += speed.current * Math.min(dt, 0.05);
    } else {
      speed.current = 0;
      const tw = twirl.current;
      if (tw.key !== twirlKey) {
        tw.key = twirlKey;
        if (!still && !turntable) {
          tw.t = 0;
          tw.from = Math.atan2(Math.sin(g.rotation.y), Math.cos(g.rotation.y)); // where it is now, as an angle near zero
        }
      }
      const TWIRL = 1.25;
      if (!turntable && showcase) {
        // first screen: the tee turns slowly on its stand, like in a shop window
        g.rotation.y += 0.45 * Math.min(dt, 0.05);
      } else if (!turntable && tw.t < TWIRL) {
        tw.t += Math.min(dt, 0.05);
        const x = Math.min(1, tw.t / TWIRL);
        const ease = 1 - Math.pow(1 - x, 4);
        g.rotation.y = tw.from + (Math.PI * 2 - tw.from) * ease; // ends facing the front
        if (x >= 1) g.rotation.y = 0;
      } else {
        // design room: the tee sways a little and leans towards the pointer, so it feels alive
        towards(turntable ? FACE[face] ?? 0 : (Math.sin(t / 3.2) * 0.06 + state.pointer.x * 0.1) * k, turntable ? 0.07 : 0.1);
      }
    }
  });

  // expose each area's surface point (world) for the camera — on the tee or, for a co-ord set, the shorts
  useLayoutEffect(() => {
    spotsRef.current = (key) => {
      let m = null;
      group.current?.traverse((o) => {
        if (!m && o.userData?.areaKey === key && o.userData.point) m = o;
      });
      if (!m) return null;
      m.updateMatrixWorld(true);
      const point = m.userData.point.clone().applyMatrix4(m.matrixWorld);
      const normal = m.userData.normal.clone().transformDirection(m.matrixWorld);
      const scale = m.getWorldScale(new THREE.Vector3()).x;
      return { point, normal, w: m.userData.w * scale, h: m.userData.h * scale }; // size on screen units
    };
  });

  return (
    <group ref={group} name="tee" scale={baseScale} position-y={TEE_Y} userData={{ baseScale, hasLabel: !!neckLabel, shape: geo }}>
      <group position-y={model.outfit?.lift || 0}>
      <mesh
        ref={mesh}
        geometry={geo}
        castShadow
        customDepthMaterial={shadow}
        onPointerDown={() => {
          unfold.current.on = false; // a tap skips the reveal
        }}
        onPointerMove={(e) => {
          // pointing at the tee lights up the print area under the pointer (not while turning the view)
          if (!interactive || e.buttons) return;
          hover(areaAt(e));
        }}
        onPointerOut={() => hover(null)}
        onClick={(e) => {
          if (!interactive || e.delta > 6) return;
          e.stopPropagation(); // the tap ends on the tee: nothing behind this spot reacts to it
          if (tapMode) {
            // "Anywhere" (free placement phase 3): where the tap landed, in the model's own measured (raw, z-up) metres,
            // and which side it is on; the page turns it into cm for the tee size (teeModel.js pointToCm)
            if (!wasTap()) return; // (a drag that turned the tee)
            const p = mesh.current.worldToLocal(e.point.clone());
            const r = p.applyMatrix4(new THREE.Matrix4().copy(probe.userData.toModel).invert());
            const n = e.face?.normal || new THREE.Vector3(0, 0, 1);
            const look = e.ray.direction.clone().transformDirection(new THREE.Matrix4().copy(mesh.current.matrixWorld).invert());
            const front = look.z < -0.15 ? true : look.z > 0.15 ? false : mesh.current.worldToLocal(e.point.clone()).z > 0;
            // raw: on the tee as drawn (its widths are the chart's: pointToCm reads cm from it); which side it is on is
            // found on the model as measured (bodyHalf, …), so the across is taken back to it first
            const raw = [r.x, r.y, r.z];
            const { k, half } = probe.userData.widen || { k: 1 };
            const asModelled = k === 1 ? raw : [unwidenX(r.x, k, half), r.y, r.z];
            onTapPoint?.({ raw, side: sideAtPoint(model, asModelled, [n.x, -n.z, n.y], front) });
            return;
          }
          const key = areaAt(e);
          if (key) onPickArea?.(key);
        }}
      >
        <meshStandardMaterial ref={mat} color={colour} map={map} normalMap={normalMap} normalScale={[0.8, 0.8]} vertexColors={!!geo.getAttribute("color")} roughness={0.92} metalness={0} side={THREE.DoubleSide} onBeforeCompile={foldable} customProgramCacheKey={foldKey} />
        {teeAreas.map((a, i) => (
          <Decal key={`${a.key}-${a.spotKey}`} order={i} areaKey={a.key} probe={probe} spot={a.spot} canvas={a.canvas} version={a.version} onPick={onPickArea} interactive={interactive} tapMode={tapMode} />
        ))}
        {interactive && glowSpot && !onBottoms(glowSpot) && <AreaGlow key={glowKey} probe={probe} spot={glowSpot} />}
        {neckLabel && <NeckLabel probe={probe} model={model} label={neckLabel} />}
      </mesh>
      {model.bottom && (
        <Bottoms
          part={model.bottom}
          teeCentre={centre}
          colour={colour}
          areas={areas.filter((a) => onBottoms(a.spot))}
          hotspots={bottomHotspots}
          glowKey={glowKey}
          glowSpot={onBottoms(glowSpot) ? glowSpot : null}
          activeKey={activeKey}
          interactive={interactive}
          onPickArea={onPickArea}
          hover={hover}
          unfold={unfold}
          tapMode={tapMode}
          onTapPoint={tapMode ? (p) => wasTap() && onTapPoint?.(p) : undefined}
        />
      )}
      </group>
    </group>
  );
}

/* ---------- camera ---------- */
function CameraRig({ request, getSpot, apiRef, wakeKey, room, dark, setNearest, freeRef }) {
  const { camera, controls, gl, scene, size, invalidate, get } = useThree();
  const anim = useRef(null);
  // the room shown right now, for snapshot() to put back afterwards. (The page may hold on to an older copy of the
  // helper below while it waits for the tee; with the room it had then, a picture taken after stepping into
  // Review put the bright studio's colours back in the dark dressing room — 17 Nov 2026.)
  const shown = useRef({ room, dark });
  useLayoutEffect(() => {
    shown.current = { room, dark };
  });

  const pending = useRef(null); // area request waiting for its decal to exist
  // the neck label close-up: the dressing room's lean (which follows the pointer) waits, so the view stays put
  const holdLean = useRef(false);
  // Where the neck label is in the room, with the tee facing the front — it turns to the front for the label view,
  // so the camera goes where the label will be, not where it is in the middle of a turn. With the tee's scale.
  const labelAt = () => {
    const m = scene.getObjectByName("neck-label");
    const tee = scene.getObjectByName("tee");
    if (!m?.userData.point || !tee) return null;
    const was = [tee.rotation.x, tee.rotation.y];
    tee.rotation.x = 0;
    tee.rotation.y = 0;
    tee.updateMatrixWorld(true);
    const point = m.userData.point.clone().applyMatrix4(m.matrixWorld);
    const scale = m.getWorldScale(new THREE.Vector3()).x;
    [tee.rotation.x, tee.rotation.y] = was;
    tee.updateMatrixWorld(true);
    return { point, scale };
  };
  const labelCamera = (l, closer = 1) => l.point.clone().add(new THREE.Vector3(0, LABEL_VIEW.up, LABEL_VIEW.out).multiplyScalar(l.scale * closer));
  const refit = useRef(null); // a Front / Back view asked for before the tee was there
  // Phones: a half-height panel covers the lower part of the view (freeRef: the pixels left above it). The whole tee is
  // shown smaller in what is left (teeInView.js), gliding there and back.
  const whole = useRef(null);
  const glide = useRef({ scale: 1, y: 0 });
  const fitUnderPanel = (dt) => {
    const free = freeRef?.current ?? null;
    const g = glide.current;
    if (free == null && g.scale === 1 && g.y === 0) return;
    let goal = null;
    const tee = free != null && whole.current ? scene.getObjectByName("tee") : null;
    const box = tee?.userData.shape?.boundingBox || (tee?.userData.shape && (tee.userData.shape.computeBoundingBox(), tee.userData.shape.boundingBox));
    if (box) {
      const s = tee.userData.baseScale || TEE_SCALE;
      const px = size.height / (2 * whole.current.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); // pixels per metre
      const at = (y) => size.height / 2 - (tee.position.y + y * s - whole.current.y) * px;
      goal = teeInView({ width: size.width, height: size.height, free, top: at(box.max.y), bottom: at(box.min.y) });
    }
    const to = goal || { scale: 1, y: 0 };
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 9);
    g.scale += (to.scale - g.scale) * k;
    g.y += (to.y - g.y) * k;
    if (Math.abs(to.scale - g.scale) < 0.002 && Math.abs(to.y - g.y) < 0.5) Object.assign(g, { scale: to.scale, y: to.y });
    if (g.scale === 1 && g.y === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, size.width / 2 - size.width / (2 * g.scale), g.y, size.width / g.scale, size.height / g.scale);
  };
  const start = (request) => {
    refit.current = null;
    let to;
    let look = new THREE.Vector3(0, 0.1, 0);
    holdLean.current = !!request.label;
    // the room's nearest view; only the label close-up on a small 3D view goes nearer (set again just below)
    setNearest(1);
    if (request.label) {
      // the label close-up, like the sample the owner picked: from the front, a little above, looking down into the neck
      const l = labelAt();
      if (!l) {
        // its picture is still being drawn — try again then
        if (!pending.current || pending.current.request !== request) pending.current = { request, frames: 120 };
        return;
      }
      pending.current = null;
      look = l.point;
      // a phone's small view comes nearer, so the label is about as big on screen as on a computer
      to = labelCamera(l, labelCloser(size.height));
      setNearest(Math.min(1, to.distanceTo(look) * 0.98));
    } else if (request.view) {
      to = new THREE.Vector3(...VIEWS[request.view]);
      if (VIEW_LOOK[request.view]) look = new THREE.Vector3(...VIEW_LOOK[request.view]);
      // a phone: back far enough for the whole tee, sleeves and all (FIT_ACROSS)
      const tee = scene.getObjectByName("tee");
      const shape = tee?.userData.shape?.getAttribute("position");
      if (request.view === "front" || request.view === "back") {
        if (shape) {
          const across = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (size.width / Math.max(1, size.height)) * FIT_ACROSS;
          const sign = request.view === "front" ? 1 : -1;
          // (never behind the Back view's own spot: the dark room's wall, slats and lit arch are just behind it)
          const most = request.view === "back" ? Math.abs(VIEWS.back[2]) : 9;
          const need = Math.min(most, fitDistance(shape, tee.userData.baseScale || TEE_SCALE, across, sign));
          if (need > Math.abs(to.z)) to.z = sign * need;
        } else refit.current = request; // the tee is still loading (the page's first Front): fit it once it is there
      }
    } else if (request.area) {
      const s = getSpot(request.area);
      if (!s) {
        // the area's outline decal appears a moment later — try again then
        if (!pending.current || pending.current.request !== request) pending.current = { request, frames: 90 };
        return;
      }
      pending.current = null;
      // Frame the area by its real size: as close as possible while the whole
      // area stays inside the free part of the screen (the editor covers the
      // right ~420 px on a computer, the lower part on a phone). Small areas
      // (chest, sleeves) get a close-up; tall ones (Full Front) show whole.
      const narrow = request.narrow;
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const aspect = size.width / Math.max(1, size.height);
      // overlayPx: how much of the view's right side a floating panel covers (0 = panels sit beside the view)
      const freeW = narrow ? 1 : Math.max(0.35, 1 - (request.overlayPx ?? 424) / Math.max(1, size.width));
      const freeH = narrow ? 0.28 : 1; // phone: the strip between the top bars and the editor sheet
      const fitH = s.h / (2 * tan * freeH * (narrow ? 0.92 : (request.fill ?? 0.52))); // fill: how much of the view's height the area may take
      const fitW = s.w / (2 * tan * aspect * freeW * 0.74);
      // not closer than 1.45: a small area (sleeve, chest) keeps some tee around it for context
      const dist = THREE.MathUtils.clamp(Math.max(fitH, fitW), 1.45, 9);
      const viewH = 2 * dist * tan;
      // slide the view so the area sits in the middle of the free space
      // view direction: straight on for front/back; for sleeves the fabric's
      // direction, kept level (the surface can tilt on a fold)
      const facing =
        request.side === "front" || request.side === "shorts"
          ? new THREE.Vector3(0, 0, 1)
          : request.side === "back"
            ? new THREE.Vector3(0, 0, -1)
            : new THREE.Vector3(s.normal.x, 0, s.normal.z).normalize();
      const right = new THREE.Vector3().crossVectors(facing.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
      const pan = narrow ? 0 : ((1 - freeW) / 2) * viewH * aspect;
      const drop = narrow ? viewH * 0.225 : viewH * (request.lift ?? 0.025); // phone: the strip's middle is ~27% from the top
      look = s.point.clone().add(right.multiplyScalar(pan));
      look.y -= drop;
      to = look.clone().add(facing.multiplyScalar(dist));
    } else if (request.position) {
      to = new THREE.Vector3(...request.position);
      if (request.look) look = new THREE.Vector3(...request.look);
    }
    if (request.from) camera.position.set(...request.from);
    anim.current = { from: camera.position.clone(), to, tf: controls.target.clone(), tt: look, at: 0, ms: request.ms || 900 };
    // a view of the whole tee (not a close-up): how far off it stands and where it looks, for the fit under a panel below
    whole.current = request.view && request.view !== "shorts" ? { dist: to.distanceTo(look), y: look.y } : request.position && !request.look ? { dist: to.distanceTo(look), y: look.y } : null;
  };
  useEffect(() => {
    if (request && controls) start(request);
  }, [request, controls]); // eslint-disable-line react-hooks/exhaustive-deps
  // the view changed size (a side panel opened or closed): frame the same area again
  useEffect(() => {
    if (request?.area && request.keep && controls) start({ ...request, ms: 350 });
  }, [size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps

  // While an area is being edited the room is only drawn when something
  // changes (frameloop "demand"), so the computer is free for the dragging.
  // Any change keeps it drawing for a moment so moves and fades can finish.
  const awake = useRef(0);
  useEffect(() => {
    awake.current = 110; // frames (about 2 s) — counted in frames so a hidden tab doesn't use them up
    invalidate();
  }, [wakeKey, request, size.width, size.height, invalidate]);

  // while the customer is turning the view themselves, the pointer lean waits
  const dragging = useRef(false);
  useEffect(() => {
    if (!controls) return undefined;
    const on = () => (dragging.current = true);
    const off = () => (dragging.current = false);
    controls.addEventListener("start", on);
    controls.addEventListener("end", off);
    return () => {
      controls.removeEventListener("start", on);
      controls.removeEventListener("end", off);
    };
  }, [controls]);

  useFrame((frame, dt) => {
    fitUnderPanel(dt);
    if (awake.current > 0) awake.current -= 1;
    if (awake.current > 0 || anim.current || pending.current || refit.current) invalidate();
    const p = pending.current;
    if (p) {
      if ((p.frames -= 1) <= 0) pending.current = null;
      else start(p.request);
    }
    // the tee has come: the Front / Back view asked for while it loaded steps back now if a phone needs it
    if (refit.current && !anim.current && scene.getObjectByName("tee")?.userData.shape) start({ ...refit.current, from: undefined, ms: 500 });
    const a = anim.current;
    // dressing room: the view leans slightly towards the pointer, which gives the room depth
    if (!a && controls && room === "boutique" && !dragging.current && !holdLean.current) {
      controls.setAzimuthalAngle(THREE.MathUtils.lerp(controls.getAzimuthalAngle(), -frame.pointer.x * 0.2, 0.03));
      controls.setPolarAngle(THREE.MathUtils.lerp(controls.getPolarAngle(), Math.PI * 0.48 - frame.pointer.y * 0.05, 0.03));
    }
    if (!a || !controls) return;
    a.at += Math.min(dt, 0.05) * 1000; // a slow frame pauses the move instead of skipping part of it
    const t = Math.min(1, a.at / a.ms);
    const k = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(a.from, a.to, k);
    controls.target.lerpVectors(a.tf, a.tt, k);
    if (t >= 1) anim.current = null;
  });

  // Review mockups: render each side from a fixed camera into a JPEG.
  // Handed to the page at commit time, with no clean-up, so it is there as
  // soon as the 3D view exists (the Review pictures need it straight away).
  const api = {
    // The tee is in the room and shown (17 Nov 2026). The 3D view starts before the tee's model has arrived
    // (it loads behind a Suspense; only the Oversized model is fetched ahead of time), so pictures taken
    // straight after a reload on Review showed the stand with no tee. Pictures wait for this.
    ready() {
      const tee = scene.getObjectByName("tee");
      if (!tee) return false;
      for (let o = tee; o; o = o.parent) if (!o.visible) return false;
      // its neck label comes a moment later (its picture is drawn first): wait for that too, or the label picture is empty
      if (tee.userData.hasLabel && !scene.getObjectByName("neck-label")) return false;
      return true;
    },
    // an area's picture was repainted in place (dragging): show it again
    touch(areaKey) {
      scene.traverse((o) => {
        if (o.userData?.areaKey === areaKey && o.material?.map) o.material.map.needsUpdate = true;
      });
      awake.current = Math.max(awake.current, 4); // a few frames, so no step of the drag is missed
      invalidate();
    },
    snapshot(view) {
      const offset = camera.view?.enabled ? { ...camera.view } : null; // (the tee made small above a phone's panel: not in a picture)
      if (offset) camera.clearViewOffset();
      const keepP = camera.position.clone();
      const keepT = controls ? controls.target.clone() : new THREE.Vector3();
      // mockup pictures are always taken in the bright studio with the tee
      // facing forward, whatever the room and turntable are doing right now
      const studio = scene.getObjectByName("set-studio");
      const boutique = scene.getObjectByName("set-boutique");
      const tee = scene.getObjectByName("tee");
      const was = { studio: studio?.visible, boutique: boutique?.visible, turn: tee?.rotation.y, tilt: tee?.rotation.x, y: tee?.position.y, z: tee?.position.z, fold: [FOLD.left.value, FOLD.right.value, FOLD.bottom.value] };
      const prints = [];
      const hidden = [];
      scene.traverse((o) => {
        if (o.userData?.areaKey && o.material) prints.push([o.material, o.material.opacity]);
        if ((o.name === "studio-extra" || o.name === "area-glow") && o.visible) hidden.push(o);
      });
      hidden.forEach((o) => (o.visible = false));
      // (14 Dec 2026) a co-ord set's shorts are hidden during the Review reveal, and the Review pictures are taken in
      // the middle of it: they used to come out with no shorts (and no leg prints), and were saved as the design's
      // mockups. The shorts are shown for the shot and hidden again after it.
      const shorts = [];
      scene.traverse((o) => {
        if (o.name === "bottoms" && !o.visible) shorts.push(o);
      });
      shorts.forEach((o) => (o.visible = true));
      const scaleWas = tee?.scale.x;
      if (tee) tee.scale.setScalar(tee.userData.baseScale || TEE_SCALE);
      prints.forEach(([m]) => (m.opacity = 1));
      FOLD.left.value = 0;
      FOLD.right.value = 0;
      FOLD.bottom.value = 0;
      if (studio) studio.visible = true;
      if (boutique) boutique.visible = false;
      if (tee) {
        tee.rotation.y = 0;
        tee.rotation.x = 0;
        tee.position.y = TEE_Y;
        tee.position.z = 0;
      }
      paintBackdrop(scene, "studio", false);
      // "label": the neck label close up (13 Nov 2026), a little closer than the room's label view; none when the
      // tee has no label
      const label = view === "label" ? labelAt() : null;
      if (label) {
        camera.position.copy(labelCamera(label, LABEL_VIEW.picture));
        camera.lookAt(label.point);
      } else {
        camera.position.set(...(VIEWS[view] || VIEWS.front));
        camera.lookAt(0, 0.1, 0);
      }
      const shoot = view !== "label" || !!label;
      // The pictures are cut 4:5 from the middle of this drawing (mockupCrop.js). When the view is narrower than that
      // — a phone right after a reload into Review, before the view has taken Review's wide shape — the cut ran past
      // the edges and the picture got black corners. Then draw it on a wider canvas of the same height (same tee
      // size and framing) and put the view back straight away, before the screen shows anything (17 Nov 2026).
      const drawn = gl.getSize(new THREE.Vector2());
      // (14 Dec 2026) a phone may draw the screen lighter (dpr below): the picture is still taken at the sharpness it
      // always had, and the screen goes back to its own straight after
      const ratioWas = gl.getPixelRatio();
      const shotRatio = Math.max(ratioWas, MAX_DPR);
      if (shoot && shotRatio !== ratioWas) gl.setPixelRatio(shotRatio);
      const narrow = shoot && drawn.y > 0 && drawn.x < drawn.y * 0.8;
      const cam = get().camera; // (the same camera, taken from the view's state so it can be changed for a moment)
      const aspectWas = cam.aspect;
      if (narrow) {
        gl.setSize(Math.ceil(drawn.y * 0.8), drawn.y, false);
        cam.aspect = Math.ceil(drawn.y * 0.8) / drawn.y;
        cam.updateProjectionMatrix();
      }
      if (shoot) gl.render(scene, camera);
      const url = shoot ? gl.domElement.toDataURL("image/jpeg", 0.85) : null;
      if (narrow) {
        gl.setSize(drawn.x, drawn.y, false);
        cam.aspect = aspectWas;
        cam.updateProjectionMatrix();
      }
      if (gl.getPixelRatio() !== ratioWas) gl.setPixelRatio(ratioWas); // (the screen's own sharpness back, 14 Dec 2026)
      if (studio) studio.visible = was.studio;
      if (boutique) boutique.visible = was.boutique;
      if (tee) {
        tee.rotation.y = was.turn;
        tee.rotation.x = was.tilt;
        tee.position.y = was.y;
        tee.position.z = was.z;
      }
      prints.forEach(([m, o]) => (m.opacity = o));
      hidden.forEach((o) => (o.visible = true));
      shorts.forEach((o) => (o.visible = false));
      if (tee && scaleWas) tee.scale.setScalar(scaleWas);
      [FOLD.left.value, FOLD.right.value, FOLD.bottom.value] = was.fold;
      paintBackdrop(scene, shown.current.room, shown.current.dark);
      camera.position.copy(keepP);
      if (controls) {
        controls.target.copy(keepT);
        camera.lookAt(keepT);
      }
      // Draw the real view again straight away. The picture above was drawn on
      // the visible canvas; without this, the bright studio shot could show
      // for a moment in the middle of the Review reveal.
      if (offset) camera.setViewOffset(offset.fullWidth, offset.fullHeight, offset.offsetX, offset.offsetY, offset.width, offset.height);
      gl.render(scene, camera);
      return url;
    },
  };
  useLayoutEffect(() => {
    if (apiRef) apiRef.current = api;
  });
  return null;
}

// neckLabel: { brand, size, line, lengthCm } (neckLabel.js labelWords + the size's length) = the IDENTEE label inside
// the back neck; null = none (the admin's Studio and Collection maker don't show it)
// tapMode + onTapPoint ("Anywhere", free placement phase 3): while on, a tap (not a drag to turn) on the tee says where
// it landed — onTapPoint({ raw: [x, y, z] model metres, side }) — instead of picking a print area
// widen: how much wider the tee is drawn for the size picked, so its shape is the size chart's (teeModel.js widenFor)
const Room3D = forwardRef(function Room3D({ model, colour, areas, onPickArea, camRequest, freeRef = null, interactive = true, still = false, room = "studio", spin = false, face = null, spinSpeed = 1.6, unfoldKey = 0, onLit, onDrawn, hotspots, glowKey = null, activeKey = null, onHoverArea, popKey = 0, showcase = false, twirlKey = 0, dark = false, neckLabel = null, tapMode = false, onTapPoint, widen = 1 }, ref) {
  const boutique = room === "boutique";
  const spotsRef = useRef(() => null);
  // the camera's nearest distance: 1, or nearer only while the neck label is shown close up on a small view
  const [nearest, setNearest] = useState(1);
  // (14 Dec 2026, phones) drawing sharpness: up to 2× as before on a computer; a phone starts at 1.5× and then follows
  // how it keeps up while the tee moves — sharper when frames come easily, lighter when they come slowly (the
  // PerformanceMonitor below, only while the room is animating). Mockup pictures are still taken at 2× (snapshot).
  const [dpr, setDpr] = useState(() => (PHONE ? Math.min(1.5, MAX_DPR) : MAX_DPR));
  const [prepared, setPrepared] = useState(false); // (14 Dec 2026) drawing starts once the materials are ready (PrepareFirst)
  return (
    <Canvas
      shadows
      frameloop={!prepared ? "never" : still ? "demand" : "always"}
      dpr={dpr}
      camera={{ fov: 32, position: [0, 1.5, 8], near: 0.05, far: 50 }}
      gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      style={{ position: "absolute", inset: 0, touchAction: "none" }}
    >
      {PHONE && !still && (
        <PerformanceMonitor flipflops={4} onIncline={() => setDpr((d) => Math.min(MAX_DPR, d + 0.25))} onDecline={() => setDpr((d) => Math.max(1, d - 0.25))} onFallback={() => setDpr(1)} />
      )}
      <Backdrop room={room} dark={dark} />
      <Studio visible={!boutique} colour={colour} />
      <Suspense fallback={null}>
        <Boutique visible={boutique} model={model} colour={colour} />
        <Tee model={model} colour={colour} areas={areas} onPickArea={onPickArea} interactive={interactive} still={still} spotsRef={spotsRef} turntable={boutique} handKey={camRequest?.n} spin={spin} face={face} spinSpeed={spinSpeed} unfoldKey={unfoldKey} onLit={onLit} onDrawn={onDrawn} hotspots={hotspots} glowKey={glowKey} activeKey={activeKey} onHoverArea={onHoverArea} popKey={popKey} showcase={showcase} twirlKey={twirlKey} neckLabel={neckLabel} tapMode={tapMode} onTapPoint={onTapPoint} widen={widen} />
        {!prepared && <PrepareFirst onReady={() => setPrepared(true)} />}
      </Suspense>
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        minDistance={nearest}
        maxDistance={9}
        minPolarAngle={Math.PI * 0.28}
        maxPolarAngle={Math.PI * 0.62}
        target={ORBIT_TARGET}
        // in the dressing room the camera stays in front (the racks are at the sides); the tee turns instead
        minAzimuthAngle={boutique ? -0.5 : -Infinity}
        maxAzimuthAngle={boutique ? 0.5 : Infinity}
        // (in the dressing room a drag turns the tee instead — see Tee's turnDrag)
        enableRotate={!boutique}
      />
      <CameraRig freeRef={freeRef} request={camRequest} getSpot={(k) => spotsRef.current(k)} apiRef={ref} room={room} dark={dark} setNearest={setNearest} wakeKey={`${dark}|${colour}|${widen}|${still}|${interactive}|${glowKey}|${popKey}|${twirlKey}|${areas.map((a) => `${a.key}:${a.version}`).join(",")}`} />
    </Canvas>
  );
});

export default Room3D;

useGLTF.preload("/models/oversized-tee.glb");
