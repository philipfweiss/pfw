#version 300 es
precision highp float;
precision highp int;

uniform vec2 resolution;
uniform vec2 rotation;
uniform vec2 slope;
uniform vec2 boards;
uniform vec2 camera; // visible width, vertical framing offset
uniform vec4 grains[48]; // xyz and material
uniform int count;
uniform vec2 tiles[50];
uniform vec3 colors[5];
uniform highp sampler2D field;
uniform highp sampler2D nextField;
uniform float blend;
uniform float mapMix;

uniform float radius;
uniform bool wide;
uniform bool distant;
out vec4 pixel;

float box(vec3 p, vec3 halfSize, float roundness) {
  vec3 d = abs(p) - halfSize + roundness;
  return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - roundness;
}
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float shiny(vec3 n, vec3 h, float gloss) {
  return pow(max(dot(n, h), 0.0), gloss);
}
vec3 siteColor(vec2 site) {
  ivec2 i = clamp(ivec2(site) + 127, ivec2(0), ivec2(254));
  int a = int(texelFetch(field, i, 0).r * 255. + .5);
  int b = int(texelFetch(nextField, i, 0).r * 255. + .5);
  return mix(colors[min(a, 4)], colors[min(b, 4)], blend);
}

void main() {
  vec2 screen = (gl_FragCoord.xy - resolution * .5) * camera.x / resolution.x;
  screen.y += camera.y;
  vec2 right = rotation, forward = vec2(-rotation.y, rotation.x);
  vec3 eye = vec3(forward * slope.x, slope.y);
  vec3 light = normalize(vec3(-right * .72 - forward * .52, 1.2));
  vec3 fill = normalize(vec3(right * .58 - forward, .35));
  // Intersect the orthographic camera ray with the plane z=0.
  vec3 plane = vec3(right * screen.x - forward * screen.y / slope.y, 0.);
  vec2 site = floor(plane.xy + .5);
  if (wide && mapMix == 1.) {
    pixel = vec4(siteColor(site), 1.);
    gl_FragDepth = .8;
    return;
  }

  if (wide && max(abs(plane.x), abs(plane.y)) >= 127.5) {
    float edge = max(abs(plane.x),abs(plane.y)) - 127.5;
    pixel = vec4(vec3(1. - .16*exp(-edge*.36)), 1.);
    gl_FragDepth = .99;
    return;
  }
  // A bevel narrower than a pixel flickers during a long camera move.
  // Integrate the tile joints over one pixel at this distance.
  if (distant) {
    vec3 dye = siteColor(site);
    vec2 q = abs(plane.xy - site);
    float edge = max(q.x,q.y);
    float width = max(.03, fwidth(edge));
    vec3 body = dye * (1. - min(.21,.01/width)*smoothstep(.47-width,.51,edge));
    body *= .975 + .025 * dot(site, vec2(-.004,-.004));
    pixel = vec4(mix(body, dye, mapMix),1.);
    gl_FragDepth = .5 - .005 * dot(plane,eye);
    return;
  }
  float offset = wide ? 0. : (abs(screen.x - boards.x) < abs(screen.x - boards.y) ? boards.x : boards.y);
  vec3 base = vec3(right * offset, 0.);
  vec3 p = plane, normal = vec3(0., 0., 1.);
  float top = 0., hit = -100.;
  vec3 pigment = vec3(0.);
  bool side = false;
  // Rounded ceramic tiles over a single beveled slab. Only the near
  // silhouette needs several distance steps. Flat faces hit immediately.
  for (int j = 0; j < 18; j++) {
    vec3 q = plane + top * eye - base;
    if (q.z < -.35) break;
    vec2 tile = floor(q.xy + .5);
    if (!wide) tile = clamp(tile, -2., 2.);
    vec3 local = q - vec3(tile, -.067);
    vec3 ext = vec3(.491, .491, .067);
    float bevel = .033;
    float d = box(local, ext, bevel);
    if (!wide) {
      vec3 foot = q + vec3(0., 0., .204);
      float edge = box(foot, vec3(2.528, 2.528, .135), .075);
      side = edge < d;
      if (side) {
        d = edge;
        local = foot;
        ext = vec3(2.528, 2.528, .135);
        bevel = .075;
      }
    }
    if (d < .00045) {
      hit = top;
      p = plane + eye * hit;
      normal = normalize(sign(local) * max(abs(local) - ext + bevel, 0.));
      float variation = hash(tile) - .5;
      vec2 uv = q.xy / (wide ? 4.5 : 3.5);
      float pool = exp(-dot(uv, uv) * 1.4);
      pigment = side ? vec3(.20,.288,.327) :
        vec3(.905,.922,.906) + vec3(.065,.059,.043)*pool + variation * .014;

      if (wide) {
        pigment = siteColor(tile) * (1. + variation * .019);
        if (count == 0 && texelFetch(field, ivec2(tile) + 127, 0).r > 0.) {
          vec2 shift = local.xy - vec2(.077,.038);
          pigment *= 1. - .29 * exp(-dot(shift, shift) * 7.);
        }
      } else if (!side) {
        int i = (offset == boards.x ? 0 : 25) + int(tile.x + 2.) + int(tile.y + 2.) * 5;
        vec2 heights = tiles[i];
        pigment = mix(colors[int(heights.x)], colors[int(heights.y)], blend);
      }
      pigment *= .97 + .045 * (local.z + .4) - .023 * (local.x + local.y);
      break;
    }
    top -= d;
  }

  float mat = 0.;
  int sphere = -1;
  float rr = radius * radius;
  // The nearest analytic sphere wins, even while two grains cross
  // in screen space. The same centers light and shade the board below.
  for (int i = 0; i < count; i++) {
    vec3 ray = grains[i].xyz - plane;
    float t = dot(ray, eye);
    vec3 perp = ray - t * eye;
    float disc = rr - dot(perp, perp);
    if (disc <= 0.) continue;
    float arrival = t + sqrt(disc);
    if (arrival > hit) {
      sphere = i;
      hit = arrival;
      mat = grains[i].w;
      p = plane + hit * eye;
      normal = (p - grains[i].xyz) / radius;
    }
  }
  if (hit < -99. && wide) {
    pixel = vec4(mix(vec3(.53,.609,.62), siteColor(site), mapMix), 1.);
    gl_FragDepth = .8;
    return;
  }
  if (hit < -99.) {
    vec2 ground = abs(plane.xy - base.xy - .35 * eye.xy / eye.z - .06 * right) - 2.43;
    float d = length(max(ground, 0.));
    float shadow = .18 * exp(-d*d * 9.) + .26 * exp(-d*d * 45.);
    pixel = vec4(mix(vec3(1.), vec3(.15,.23,.28), shadow), 1.);
    gl_FragDepth = .99;
    return;
  }
  float occlusion = 0., shade = 1.;
  for (int i = 0; i < count; i++) {
    if (i == sphere) continue;
    vec3 delta = grains[i].xyz - p;
    float d2 = max(dot(delta, delta), rr);
    if (d2 > 3.3) continue;
    float facing = max(dot(delta, normal), 0.) * inversesqrt(d2);
    occlusion += rr / d2 * facing;
    float t = dot(delta, light);
    if (t <= 0.) continue;
    float penumbra = .043 + .36 * t;
    float dist = sqrt(max(0., d2 - t * t));
    shade *= 1. - .85 * (1. - smoothstep(radius - penumbra, radius + penumbra, dist))
      * min(1., rr / (penumbra * penumbra));
  }
  float grain = hash(floor(p.xy * 370. + p.z * 53.)) - .5;
  float ao = exp(-.66 * occlusion);
  float key = max(dot(light, normal), 0.) * shade;
  float rim = pow(max(1. - dot(normal, eye), 0.), 3.);
  vec3 halfway = normalize(light + eye);
  vec3 rgb;
  if (sphere >= 0) {
    vec3 gold = mix(vec3(1., .652, .143), vec3(1.,.327,.082), max(mat,0.));
    float facing = max(0.,normal.z);
    float bounce = max(0.,-normal.z);
    float contact = wide || p.z > .0 ? smoothstep(0.,radius,p.z) : 1.;
    float spec = .63 * shiny(normal, halfway, 21.) + .72 * shiny(normal, halfway, 86.);
    float edge = .62 * shiny(normal,normalize(eye+fill),24.);
    rgb = (gold * (.46 + .61*key + .15*facing + .085*grain) +
      vec3(.24,.075,.009) * bounce + vec3(1.,.93,.70)*spec*shade +
      vec3(.75,.86,1.) * edge + vec3(.65,.54,.32)*rim) * (ao * .82 + .18);
    rgb *= .73 + .27 * contact;
  } else {
    float polish = .08 * shiny(normal,halfway,18.) * shade;
    rgb = (pigment * (.48 + .60*key + grain*.028) + polish +
      vec3(.16,.20,.23)*shiny(normal,normalize(eye+fill),30.) +
      vec3(.14,.18,.19)*rim) * ao;
    if (wide) {
      rgb = mix(rgb, siteColor(site), mapMix);
    }
  }
  pixel = vec4(rgb,1.);
  gl_FragDepth = .5 - .005 * dot(p,eye);
}
