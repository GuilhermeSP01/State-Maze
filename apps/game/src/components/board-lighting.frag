#version 300 es
precision highp float;
precision highp int;

uniform highp usampler2D tiles;
uniform vec2 resolution;
uniform bool penumbra;
uniform bool bloom;
uniform bool hasCorners;
out vec4 pixel;

bool isCorner(uint tile) {
  return tile >= 8u;
}

vec2 cornerNormal(uint tile) {
  uint corner = (tile - 8u) / 3u;
  return vec2(corner % 2u == 0u ? -1.0 : 1.0, corner < 2u ? -1.0 : 1.0);
}

uint floorCode(uint tile) {
  return isCorner(tile) ? (tile - 8u) % 3u : tile;
}

// Cross grid boundaries in order and test the part of the ray in each cell.
float visibility(vec2 source, vec2 point) {
  ivec2 cell = ivec2(floor(source));
  ivec2 target = ivec2(floor(point));
  vec2 ray = point - source;
  ivec2 stepDir = ivec2(sign(ray));
  vec2 stride = 1.0 / max(abs(ray), vec2(0.000001));
  vec2 next = mix(fract(source), 1.0 - fract(source), greaterThan(ray, vec2(0))) * stride;
  float entry = 0.0;
  for (int i = 0; i < 9; ++i) {
    uint obstacle = texelFetch(tiles, cell, 0).r;
    if (obstacle == 2u || obstacle == 4u) return 0.0;
    float exitTime = min(1.0, min(next.x, next.y));
    if (isCorner(obstacle)) {
      vec2 local = source - vec2(cell) - 0.5;
      vec2 normal = cornerNormal(obstacle);
      float first = dot(local + ray * entry, normal);
      float last = dot(local + ray * exitTime, normal);
      if (max(first, last) > 0.00001) return 0.0;
    }
    if (all(equal(cell, target))) return 1.0;
    entry = exitTime;
    if (next.x < next.y) {
      cell.x += stepDir.x;
      next.x += stride.x;
    } else {
      cell.y += stepDir.y;
      next.y += stride.y;
    }
  }
  return 0.0;
}

// Project wall silhouettes onto a line across the emitting tile. Each wall
// projects at least one tile wide, so it can only trim an end of the source
// interval or cover it entirely. Overlapping walls therefore cast one shadow.
float visibleSpan(vec2 point, vec2 center, bool transposeAxes) {
  vec2 p = transposeAxes ? point.yx : point;
  vec2 c = transposeAxes ? center.yx : center;
  float depth = abs(c.x - p.x);
  if (depth < 0.0001) return visibility(center, point);
  float direction = sign(c.x - p.x);
  const float radius = 0.44;
  float low = c.y - radius;
  float high = c.y + radius;
  ivec2 first = ivec2(floor(min(p, c - vec2(0.0, radius))));
  ivec2 last = ivec2(floor(max(p, c + vec2(0.0, radius))));
  for (int x = first.x; x <= last.x; ++x) {
    float middle = (float(x) + 0.5 - p.x) * direction;
    float nearDepth = max(0.00001, middle - 0.5);
    float farDepth = min(depth, middle + 0.5);
    if (farDepth < nearDepth) continue;
    for (int y = first.y; y <= last.y; ++y) {
      ivec2 wall = transposeAxes ? ivec2(y,x) : ivec2(x,y);
      uint obstacle = texelFetch(tiles, wall, 0).r;
      if (obstacle != 2u && obstacle != 4u) continue;
      float bottom = float(y) - p.y;
      float top = bottom + 1.0;
      float start = p.y + depth * bottom / (bottom < 0.0 ? nearDepth : farDepth);
      float end = p.y + depth * top / (top > 0.0 ? nearDepth : farDepth);
      if (start <= low) low = max(low, end);
      else high = min(high, start);
      if (low >= high) return 0.0;
    }
  }
  return (high - low) / (2.0 * radius);
}

float softVisibility(vec2 point, vec2 center) {
  vec2 d = abs(point - center);
  float blend = smoothstep(-0.18, 0.18, (d.y - d.x) / max(d.x + d.y, 0.001));
  if (blend == 0.0) return visibleSpan(point, center, false);
  if (blend == 1.0) return visibleSpan(point, center, true);
  return mix(visibleSpan(point, center, false), visibleSpan(point, center, true), blend);
}

// Sampling the emitter preserves shadows from diagonal walls.
float cornerVisibility(vec2 point, vec2 center, float radius) {
  vec2 delta = abs(point - center);
  vec2 offset = (delta.x > delta.y ? vec2(0.0, radius) : vec2(radius, 0.0));
  return (visibility(center, point) * 2.0 +
          visibility(center - offset, point) +
          visibility(center + offset, point)) * 0.25;
}

void main() {
  ivec2 size = textureSize(tiles, 0);
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 point = vec2(uv.x, 1.0 - uv.y) * vec2(size);
  ivec2 cell = ivec2(floor(point));
  uint tile = texelFetch(tiles, cell, 0).r;
  bool corner = isCorner(tile);
  float floorCoverage = (tile == 2u || tile == 4u) ? 0.0 : 1.0;
  if (corner) {
    float distanceToEdge = dot(fract(point) - 0.5, cornerNormal(tile));
    // Blend the two materials only across the diagonal's pixel footprint.
    float halfPixel = 0.5 * dot(vec2(size) / resolution, vec2(1.0));
    floorCoverage = 1.0 - smoothstep(-halfPixel, halfPixel, distanceToEdge);
  }
  bool lit = floorCode(tile) == 1u;
  bool neutral = tile == 5u || (corner && floorCode(tile) == 2u);
  float light = 0.0;
  float halo = 0.0;
  for (int y = max(0, cell.y-4); y <= min(size.y-1, cell.y+4); ++y) {
    for (int x = max(0, cell.x-4); x <= min(size.x-1, cell.x+4); ++x) {
      uint source = texelFetch(tiles, ivec2(x,y), 0).r;
      if (floorCode(source) != 1u) continue;
      bool sourceCorner = isCorner(source);
      vec2 center = vec2(x,y) + 0.5;
      if (sourceCorner) center -= cornerNormal(source) * 0.21;
      vec2 delta = point - center;
      float distanceToLight = length(delta);
      if (distanceToLight >= 4.0) continue;
      if (bloom) {
        // Integrate a smooth blur kernel over the square. Adjacent tiles
        // share an edge and their integrals join into one continuous halo.
        float emitterHalfWidth = sourceCorner ? 0.35 : 0.5;
        vec2 coverage = smoothstep(vec2(-0.75), vec2(0.75), delta + emitterHalfWidth)
                      - smoothstep(vec2(-0.75), vec2(0.75), delta - emitterHalfWidth);
        halo += coverage.x * coverage.y;
      }
      if (floorCoverage == 0.0 || lit) continue;
      float visible = !penumbra ? visibility(center, point) :
                      hasCorners ? cornerVisibility(point, center, sourceCorner ? 0.18 : 0.36) :
                      softVisibility(point, center);
      light += visible * exp(-0.58 * pow(distanceToLight, 1.3)) *
               (1.0 - smoothstep(3.5, 4.0, distanceToLight));
    }
  }
  vec3 floorColor = lit ? vec3(232,190,82) :
               neutral ? vec3(106,121,126) : vec3(68,76,86);
  vec2 edgePixels = (1.0 - fract(point)) * resolution / vec2(size);
  if (min(edgePixels.x, edgePixels.y) < 1.0) floorColor *= 0.92;
  floorColor += (1.0 - exp(-light)) * vec3(155,112,52);
  vec3 color = mix(vec3(50,52,54), floorColor, floorCoverage);
  color += halo * vec3(23,27,19);
  pixel = vec4(color / 255.0, 1);
}
