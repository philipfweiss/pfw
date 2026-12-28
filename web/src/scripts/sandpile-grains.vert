#version 300 es
precision highp float;
layout(location=0) in vec4 grain;
uniform vec2 resolution;
uniform vec2 rotation;
uniform vec2 slope;
uniform vec2 camera;
uniform float radius;
uniform bool distant;
uniform highp sampler2D field;
uniform highp sampler2D nextField;
uniform float blend;
out float tone;

void main() {
  vec4 ball = grain;
  float presence = 1.;
  if (distant) {
    int site = gl_VertexID / 4;
    int k = gl_VertexID % 4;
    ivec2 uv = ivec2(site % 255, site / 255);
    int h = int(texelFetch(field, uv, 0).r * 255. + .5);
    int h2 = int(texelFetch(nextField, uv, 0).r * 255. + .5);
    presence = mix(float(k < h), float(k < h2), blend);
    if (presence < .01 || site == 32512) {
      gl_Position = vec4(2.,2.,2.,1.);
      gl_PointSize = 1.;
      return;
    }
    h = max(h,h2);
    vec2 offset = vec2(0.);
    if (h == 2) offset.x = k == 0 ? -.21 : .21;
    if (h >= 3) {
      if (k < 2) offset = vec2(k == 0 ? -.21 : .21, -.12);
      if (k == 2) offset.y = .24;
    }
    float z = k == 3 ? .55 + min(4.5, .32*log2(float(h)/4.)) : .21;
    ball = vec4(vec2(uv) - 127. + offset, z, min(1., float(h-1)*.19));
  }
  vec2 forward = vec2(-rotation.y, rotation.x);
  vec3 eye = vec3(forward * slope.x, slope.y);
  vec2 pos = vec2(dot(rotation, ball.xy), ball.z*slope.x - dot(ball.xy,forward)*slope.y - camera.y);
  gl_Position = vec4(2.*pos*vec2(1.,resolution.x/resolution.y)/camera.x, -.01*dot(ball.xyz,eye), 1.);
  gl_PointSize = max(1., 2.*radius*resolution.x/camera.x*presence);
  tone = ball.w;
}
