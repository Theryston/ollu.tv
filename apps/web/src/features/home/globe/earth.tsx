import type { CountryRoom } from "@ollu/contracts";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { useTheme } from "next-themes";
import { useCallback, useMemo, useRef } from "react";
import { Color, MathUtils, TextureLoader, type ShaderMaterial } from "three";
import { countryTints, earthTexture, preparePicking, type Highlight } from "./texture";
import { radius, type View } from "./view";

type EarthProps = {
  view: View;
  room: CountryRoom;
  available: readonly CountryRoom[];
  highlight: Highlight;
  visible: boolean;
  onReady: () => void;
  onSlow: () => void;
};

function Surface({ view, room, available, highlight, onReady, visible, onSlow }: EarthProps) {
  const shader = useRef<ShaderMaterial>(null);
  const rendered = useRef(false);
  const sample = useRef({ view, pending: false, seconds: 0, frames: 0 });
  useFrame(({ invalidate }, delta) => {
    const window = sample.current;
    const active = visible && !document.hidden;
    // Demand rendering can sleep for minutes. Request a follow-up frame only
    // after camera movement, and time only those consecutive rendered frames.
    if (!active || (!window.pending && delta > 0.25)) {
      window.seconds = window.frames = 0;
    } else if (window.pending) {
      window.seconds += Math.min(delta, 0.25);
      window.frames++;
      if (window.seconds >= 1.2) {
        if (window.frames / window.seconds < 30) onSlow();
        window.seconds = window.frames = 0;
      }
    }
    window.pending = active && view !== window.view;
    window.view = view;
    const phase = shader.current?.uniforms.sweep;
    if (phase) phase.value = highlight === "sweep" ? (performance.now() % 3_200) / 3_200 : -1;
    const intensity = shader.current?.uniforms.intensity;
    if (intensity) intensity.value = highlight === "pulse" ? .36 + .24 * Math.cos(performance.now() / 195)
      : highlight === "steady" ? .45 : 0;
    if (window.pending || (active && (highlight === "sweep" || highlight === "pulse"))) invalidate();
  });
  const map = useLoader(TextureLoader, earthTexture);
  const { width, height } = useThree((state) => state.size);
  const { resolvedTheme } = useTheme();
  const uniforms = useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    const color = (key: string) => new Color(styles.getPropertyValue(key).trim()).convertLinearToSRGB();
    return {
      geography: { value: map },
      surface: { value: color("--card") },
      accent: { value: color("--primary") },
      isDark: { value: resolvedTheme === "dark" },
      tints: { value: countryTints(room, available) },
      sweep: { value: -1 },
      intensity: { value: 0 },
    };
  }, [map, resolvedTheme, room, available]);

  return (
    <group
      scale={radius(view, width, height)}
      rotation={[MathUtils.degToRad(view.latitude), -MathUtils.degToRad(view.longitude), 0]}
    >
      <mesh
        rotation-y={-Math.PI / 2}
        onAfterRender={() => {
          if (rendered.current) return;
          rendered.current = true;
          preparePicking(map.image);
          onReady();
        }}
      >
        <sphereGeometry args={[1, 96, 64]} />
        <shaderMaterial
          ref={shader}
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
        />
      </mesh>
    </group>
  );
}

export default function Earth({ onFailure, simplified, ...props }: EarthProps & {
  onFailure: () => void;
  simplified: boolean;
}) {
  const monitor = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    // Acquire the real canvas's context before the renderer initializes. A browser
    // with WebGL disabled can switch maps without a thrown initialization error.
    const context = canvas.getContext("webgl2", {
      alpha: true, antialias: true, powerPreference: "high-performance",
    });
    if (!context) return onFailure();
    canvas.addEventListener("webglcontextlost", onFailure);
    return () => canvas.removeEventListener("webglcontextlost", onFailure);
  }, [onFailure]);

  return (
    <Canvas
      ref={monitor}
      resize={{ offsetSize: true }}
      orthographic
      camera={{ position: [0, 0, 1600], far: 3200 }}
      frameloop="demand"
      dpr={simplified ? 1 : [1.5, 2]}
      aria-hidden
    >
      <Surface {...props} />
    </Canvas>
  );
}

const vertexShader = `
  varying vec3 direction;
  varying vec2 coordinates;

  void main() {
    direction = normalMatrix * normal;
    coordinates = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = `
  uniform sampler2D geography;
  uniform vec3 surface;
  uniform vec3 accent;
  uniform bool isDark;
  uniform vec4 tints[64];
  uniform float sweep;
  uniform float intensity;
  varying vec3 direction;
  varying vec2 coordinates;

  // Keep the graticule fine at every zoom and fade it near the poles.
  float graticule(vec2 uv) {
    vec2 grid = uv * vec2(24., 12.);
    vec2 stepSize = fwidth(grid);
    vec2 lines = abs(fract(grid - .5) - .5) / stepSize;
    vec2 strength = (1. - smoothstep(.0, .92, lines)) * (1. - smoothstep(.09, .22, stepSize));
    return max(strength.x, strength.y);
  }

  void main() {
    // Smooth land and outlines, but always fetch the exact country ID at level zero.
    vec3 data = texture2D(geography, coordinates).rgb;
    ivec2 size = textureSize(geography, 0);
    ivec2 pixel = clamp(ivec2(coordinates * vec2(size)), ivec2(0), size - 1);
    int id = int(texelFetch(geography, pixel, 0).b * 255.0 + 0.5);
    float selected = tints[id / 4][id % 4];
    vec3 n = normalize(direction);
    float light = dot(n, normalize(vec3(-.56, .73, .5))) * .5 + .5;
    float rim = pow(1. - max(n.z, 0.), 3.);
    float grid = graticule(coordinates);
    float shore = data.g * smoothstep(.0, .45, n.z);

    vec3 pigment = accent * (isDark ? vec3(.78, 1., .98) : vec3(.94, 1.28, 1.14));
    vec3 ocean = isDark
      ? mix(surface * .48, surface + pigment * .081, pow(light, 2.5))
      : mix(mix(surface, pigment, .26), surface, light);
    float land = isDark ? .06 + .22 * light : .48 - .23 * light;
    vec3 color = mix(ocean, pigment, data.r * land + selected * .30);
    color = mix(color, accent, grid * (isDark ? .20 : .26));
    color = mix(color, accent, shore * (isDark ? .77 : .86));
    color = mix(color, accent, rim * (.25 + .63 * light));
    if (selected > .9) color = mix(color, accent, intensity);
    if (selected > .9 && sweep >= 0.) {
      float stripe = fract(n.x - .18 * n.y - sweep);
      color = mix(color, accent, .54 * smoothstep(.55, .99, stripe));
    }

    gl_FragColor = vec4(color, 1.);
  }
`;
