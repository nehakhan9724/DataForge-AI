'use client';
// White silk folding into ocean blue, rendered with a small WebGL shader (same approach as KVALITO Time,
// recoloured for Visual Data). `mix` pushes the whole surface to ocean for the loader's reveal.
// Falls back to CSS gradients without WebGL; holds still for reduced motion.
import { useEffect, useRef } from 'react';

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uMix; uniform vec2 uPtr;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = uv; p.x *= uRes.x / uRes.y;
  float t = uTime * 0.06;
  vec2 q = p * 1.9;
  vec2 d = uv - uPtr; q += 0.05 * exp(-dot(d, d) * 7.0) * vec2(d.y, -d.x) * 6.0;   // the cursor stirs the cloth
  q += 0.10 * vec2(sin(q.y * 2.1 + t * 1.7), cos(q.x * 1.6 - t * 1.3));
  float w1 = sin(3.2 * (q.x * 0.78 + q.y * 1.05) + 0.9 * sin(2.0 * q.x - 1.4 * q.y + t * 2.0) + t);
  float w2 = sin(5.4 * (q.x - 0.42 * q.y) - t * 1.6 + 0.6 * w1);
  float f = 0.62 * w1 + 0.38 * w2;
  float g = clamp(uv.x * 0.92 + (1.0 - uv.y) * 0.22 - 0.18 + 0.07 * f, 0.0, 1.0);
  g = mix(g, 1.0, uMix);
  vec3 white = vec3(0.992, 0.995, 1.0);
  vec3 sky   = vec3(0.86, 0.915, 0.985);
  vec3 sea   = vec3(0.40, 0.60, 0.86);
  vec3 ocean = vec3(0.035, 0.30, 0.66);
  vec3 deep  = vec3(0.012, 0.085, 0.235);
  vec3 base = mix(white, sky, smoothstep(0.08, 0.42, g));
  base = mix(base, sea, smoothstep(0.34, 0.6, g) * 0.6);
  base = mix(base, ocean, smoothstep(0.45, 0.82, g));
  base = mix(base, deep, smoothstep(0.78, 1.0, g) * 0.85);
  float amp = mix(0.06, 0.75, smoothstep(0.05, 0.85, g));
  float shade = 0.5 + 0.5 * f;
  vec3 col = base * (1.0 - amp * 0.55 + amp * shade);
  float sheen = pow(max(0.0, w1 * 0.5 + 0.5), 14.0);
  col += vec3(0.82, 0.92, 1.0) * sheen * mix(0.08, 0.3, g);
  col += (hash(gl_FragCoord.xy + floor(uTime * 24.0)) - 0.5) * 0.016;
  gl_FragColor = vec4(col, 1.0);
}`;

export default function Silk({ mix = 0, speed = 1, className = '' }) {
  const ref = useRef(null);
  const mixRef = useRef(mix);
  mixRef.current = mix;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
    if (!gl) { canvas.classList.add('silk-fallback'); return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.classList.add('silk-fallback'); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uMix = gl.getUniformLocation(prog, 'uMix');
    const uPtr = gl.getUniformLocation(prog, 'uPtr');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Pointer follows with a critically damped ease, so the cloth never snaps.
    const ptr = { x: 0.7, y: 0.5, tx: 0.7, ty: 0.5 };
    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      ptr.tx = (e.clientX - r.left) / r.width;
      ptr.ty = 1 - (e.clientY - r.top) / r.height;
    };
    addEventListener('pointermove', onMove, { passive: true });

    let raf = 0;
    let last = performance.now();
    const start = last - 40000;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = 1 - Math.exp(-dt / 0.25);
      ptr.x += (ptr.tx - ptr.x) * k;
      ptr.y += (ptr.ty - ptr.y) * k;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, still ? 40 : ((now - start) / 1000) * speed);
      gl.uniform1f(uMix, mixRef.current);
      gl.uniform2f(uPtr, ptr.x, ptr.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still || mixRef.current) raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    resize();
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [speed]);

  return <canvas ref={ref} className={`silk ${className}`} aria-hidden="true" />;
}
