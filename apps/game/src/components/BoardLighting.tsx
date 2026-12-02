import { useLayoutEffect, useRef, useState } from 'react';
import type { WallCorner } from '@state-maze/stages';
import { isDoorOpen, type GameState } from '@state-maze/game-core';
import fragmentSource from './board-lighting.frag?raw';

export type LightingOptions = { penumbra: boolean; bloom: boolean };

// Codes 8–19 describe the wall corner first and the floor material second.
const cornerBase: Record<WallCorner, number> = { nw: 8, ne: 11, sw: 14, se: 17 };

const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0, 1);
}`;

function prepareRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const parallelCompile = gl.getExtension('KHR_parallel_shader_compile');
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return {
    ready: () => !parallelCompile || gl.getProgramParameter(program, parallelCompile.COMPLETION_STATUS_KHR),
    finish() {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }
      return createDrawingContext(gl, canvas, program);
    },
    cancel: () => gl.deleteProgram(program),
  };
}

function createDrawingContext(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, program: WebGLProgram) {
  gl.useProgram(program);
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const resolution = gl.getUniformLocation(program, 'resolution');
  const penumbra = gl.getUniformLocation(program, 'penumbra');
  const bloom = gl.getUniformLocation(program, 'bloom');
  const hasCorners = gl.getUniformLocation(program, 'hasCorners');

  return {
    draw(map: GameState['map'], doorGroups: GameState['doorGroups'], options: LightingOptions) {
      const rows = map.length;
      const cols = map[0].length;
      if (Math.max(rows, cols) > maxSize) {
        canvas.hidden = true;
        return;
      }
      canvas.hidden = false;
      const scale = Math.min(48, 1024 / Math.max(rows, cols));
      const width = Math.max(1, Math.round(cols * scale));
      const height = Math.max(1, Math.round(rows * scale));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      const tileCodes = Uint8Array.from(map.flat(), tile => {
        if (typeof tile === 'number') return tile;
        if (tile.kind === 'corner') return cornerBase[tile.corner] + (tile.floor === 'neutral' ? 2 : tile.floor);
        if (tile.kind === 'brake' || tile.kind === 'switch') return tile.floor === 0 || tile.floor === 1 ? tile.floor : 5;
        if (tile.kind === 'neutral') return 5;
        return tile.kind === 'door' && !isDoorOpen(doorGroups, tile.group) ? 4 : 3;
      });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, cols, rows, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, tileCodes);
      gl.uniform2f(resolution, width, height);
      gl.uniform1i(penumbra, Number(options.penumbra));
      gl.uniform1i(bloom, Number(options.bloom));
      gl.uniform1i(hasCorners, Number(tileCodes.some(code => code >= 8)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.rendered = 'true';
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

export default function BoardLighting({ map, doorGroups, options }: { map: GameState['map']; doorGroups: GameState['doorGroups']; options: LightingOptions }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createDrawingContext>>(null);
  const latest = useRef({ map, doorGroups, options });
  const [generation, setGeneration] = useState(0);
  useLayoutEffect(() => {
    const element = canvas.current!;
    let frame = 0;
    let pending: ReturnType<typeof prepareRenderer> = null;

    function finishWhenReady() {
      if (!pending) return;
      if (!pending.ready()) {
        frame = requestAnimationFrame(finishWhenReady);
        return;
      }
      renderer.current = pending.finish();
      pending = null;
      const current = latest.current;
      renderer.current?.draw(current.map, current.doorGroups, current.options);
    }

    // Let the CSS board paint before starting WebGL setup.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        pending = prepareRenderer(element);
        finishWhenReady();
      });
    });
    const lost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      pending = null;
      element.hidden = true;
      renderer.current = null;
    };
    const restored = () => setGeneration(value => value + 1);
    element.addEventListener('webglcontextlost', lost);
    element.addEventListener('webglcontextrestored', restored);
    return () => {
      cancelAnimationFrame(frame);
      pending?.cancel();
      element.removeEventListener('webglcontextlost', lost);
      element.removeEventListener('webglcontextrestored', restored);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [generation]);
  useLayoutEffect(() => {
    latest.current = { map, doorGroups, options };
    renderer.current?.draw(map, doorGroups, options);
  }, [map, doorGroups, options]);

  return <canvas className="board-lighting" aria-hidden="true" ref={canvas} />;
}
