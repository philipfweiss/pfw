/// <reference types="vite/client" />
import surface from "./sandpile-stage.frag?raw";
import grainVertex from "./sandpile-grains.vert?raw";
import { palettes } from "./sandpile";
import { canvasScene } from "./sandpile-canvas";

export type Ball = { x: number; y: number; z: number; tone: number };
export interface Scene {
  angle: number;
  tilt: number;
  span: number;
  lift: number;
  balls: Ball[];
  boards: [number, number];
  tiles: Float32Array;
  field?: Uint8Array;
  nextField?: Uint8Array;
  blend?: number;
  distant?: boolean;
  mix: number;
  radius: number;
}

const triangle = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

// Once hundreds of grains are visible, shade only the pixels inside each
// projected sphere. The same camera and depth buffer keep the view continuous.
const grainFragment = `#version 300 es
precision highp float;
in float tone;
uniform float radius;
out vec4 pixel;
void main() {
  vec2 p = 2.*gl_PointCoord - 1.;
  float d = dot(p,p);
  if (d > 1.) discard;
  vec3 n = vec3(p,sqrt(1.-d));
  vec3 base = mix(vec3(1.,.67,.136),vec3(1.,.336,.09),tone);
  float diffuse = max(0.,dot(n,vec3(-.49,-.72,.49)));
  float spec = pow(max(0.,dot(n,vec3(-.28,-.42,.86))),18.);
  pixel = vec4(base*(.42+.68*diffuse) + .94*spec + .14*d*d*d,1.);
  gl_FragDepth = gl_FragCoord.z - .005*radius*n.z;
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getAttachedShaders(p)?.map(s => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(p)!);
  }
  const locations = new Map<string, WebGLUniformLocation | null>();
  function uniform(name: string) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
    return locations.get(name)!;
  }
  return (s: Scene) => {
    gl.useProgram(p);
    gl.uniform2f(uniform("resolution"), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(uniform("camera"), s.span, s.lift);
    gl.uniform2f(uniform("rotation"), Math.cos(s.angle), -Math.sin(s.angle));
    gl.uniform2f(uniform("slope"), Math.cos(s.tilt), Math.sin(s.tilt));
    return uniform;
  };
}

function studio(gl: WebGL2RenderingContext, large: boolean) {
  const stage = program(gl, triangle, surface);
  const sprites = large ? program(gl, grainVertex, grainFragment) : null;
  const centers = new Float32Array((large ? 8192 : 48) * 4);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, centers.byteLength, gl.DYNAMIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  const colors = palettes.Ceramic.flatMap(hex => hex.slice(1).match(/../g)!.map(v => parseInt(v, 16) / 255));
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.enable(gl.DEPTH_TEST);
  // Blend neighboring snapshots in the shader. Each texture changes only
  // when the simulation advances, independent of the display refresh rate.
  const fields = [0, 1].map(i => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 255, 255, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    let previous: Uint8Array | undefined;
    return (field?: Uint8Array) => {
      if (!field || field === previous) return;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 255, 255, gl.RED, gl.UNSIGNED_BYTE, field);
      previous = field;
    };
  });

  return (s: Scene) => {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const u = stage(s);
    gl.uniform1i(u("wide"), Number(large));
    gl.uniform1i(u("distant"), Number(s.distant));
    gl.uniform1f(u("mapMix"), s.mix);
    gl.uniform1i(u("nextField"), 1);
    gl.uniform1f(u("blend"), s.blend ?? 0);
    gl.uniform2fv(u("boards"), s.boards);
    gl.uniform2fv(u("tiles"), s.tiles);
    gl.uniform3fv(u("colors"), colors);
    gl.uniform1f(u("radius"), s.radius);
    const batch = s.balls.length > 48 || s.distant;
    gl.uniform1i(u("count"), batch ? 0 : s.balls.length);
    if (s.balls.length) {
      let j = 0;
      for (const ball of s.balls) {
        centers[j++] = ball.x;
        centers[j++] = ball.y;
        centers[j++] = ball.z;
        centers[j++] = ball.tone;
      }
      if (!batch) gl.uniform4fv(u("grains"), centers, 0, j);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, centers, 0, j);
    }
    fields[0](s.field);
    fields[1](s.nextField ?? s.field);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (s.distant && sprites && s.mix < 1) {
      gl.disableVertexAttribArray(0);
      const f = sprites(s);
      gl.uniform1i(f("distant"), 1);
      gl.uniform1i(f("nextField"), 1);
      gl.uniform1f(f("blend"), s.blend ?? 0);
      gl.uniform1f(f("radius"), .19 * (1 - s.mix));
      gl.drawArrays(gl.POINTS, 0, 4 * 255 * 255);
      gl.uniform1i(f("distant"), 0);
      gl.enableVertexAttribArray(0);
    }
    if (batch && sprites) {
      const f = sprites(s);
      gl.uniform1f(f("radius"), s.radius);
      gl.drawArrays(gl.POINTS, 0, s.balls.length);
    }
  };
}

export function renderer(canvas: HTMLCanvasElement, large: boolean) {
  let draw: (scene: Scene) => void;
  let last: Scene;
  try {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return canvasScene(canvas);
    draw = studio(gl, large);
    canvas.addEventListener("webglcontextlost", e => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => {
      draw = studio(gl, large);
      draw(last);
    });
  } catch (error) {
    // An acquired WebGL canvas cannot be reused as a 2D canvas.
    console.warn("Using the 2D sandpile renderer.", error);
    const replacement = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(replacement);
    draw = canvasScene(replacement);
  }
  return (s: Scene) => { last = s; draw(s); };
}
