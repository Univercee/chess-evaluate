import { eyeFlare, furEffect, rageFlash, type FxParticle } from './spiritFx';
import { BODY_RADIUS, TRAIL_LIFE, eyeProfile, type Eye, type SpiritState } from './spiritModel';

/**
 * Draws the spirit (spiritModel.ts) into a box: the smoky fur ball with a WebGL fragment shader
 * (noise: radial streaks flowing outwards, wisps on top, a faint red glow from the eyes), and over it
 * on a 2D canvas the strong emotions' particles (spiritFx.ts) and the eyes, each with its trail as one
 * strip, added up ('lighter') so they glow. The shader also
 * draws bursts in the fur: terror's frost, shock's magnet wave, rage's needles turning to flames and
 * despair spreading over the floor.
 * Without WebGL, or with a software one (no GPU: the shader would take the main thread), the body is
 * a soft 2D blob instead.
 */

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision highp float;
uniform vec2 uRes; uniform float uTime, uTilt, uFur, uFire, uR, uFx, uFxK, uSpread;
uniform vec2 uPos, uScale, uEyeL, uEyeR;
float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
// Perlin's gradient noise, about -0.7..0.7: smoother than the value noise above, for soft blots
vec3 grad(vec3 i){ return normalize(vec3(hash(i),hash(i+19.1),hash(i+47.3))*2.-1.+1e-4); }
float perlin(vec3 x){
  vec3 i=floor(x), f=fract(x), u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(dot(grad(i),f),dot(grad(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(grad(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(grad(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(grad(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(grad(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(grad(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(grad(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes*2.-1.;
  vec2 d=uv-uPos; float c=cos(uTilt), s=sin(uTilt);
  d=vec2(c*d.x+s*d.y, -s*d.x+c*d.y)/uScale;
  // despair spreading over the floor (uSpread how far): his lower half flattens and widens, a dome
  float spread=uSpread;
  d.x/=1.+.42*spread*smoothstep(.35,-.7,d.y/uR);
  if(d.y<0.) d.y*=1.+.9*spread;
  float r=length(d); vec2 dir=d/max(r,1e-4);
  float t=uTime;
  float big=fbm(vec3(dir*1.8, t*.12));
  // rage's fur of flames (uFx 3, uFxK its strength): the needles stream up fast, longer, burning
  float fire=uFx>2.5&&uFx<3.5?uFxK:0.;
  // the fur flows: fast up in flames, slowly outwards along the floor as he spreads
  float strands=fbm(vec3(dir*13., r*2.2-t*(.55+2.8*fire+.9*spread*smoothstep(.2,-.6,dir.y))));
  float top=smoothstep(.1,1.,dir.y);
  // terror's frost (uFx 1, uFxK its strength); shock's magnet wave (uFx 2, uFxK how far it has run)
  float frost=uFx>.5&&uFx<1.5?uFxK:0.;
  float band=0.;
  if(uFx>1.5&&uFx<2.5) band=exp(-pow((d.x/uR-mix(-1.3,1.3,uFxK))/.28,2.))*smoothstep(0.,.1,uFxK)*(1.-smoothstep(.9,1.,uFxK));
  float spikes=pow(abs(sin(atan(dir.y,dir.x)*22.)),5.);
  float edge=uR*(1.+(big-.5)*.3*uFur) + (strands-.45)*.2*uFur + top*big*.1*uFur
    + band*spikes*.2 + frost*pow(strands,3.)*.25 + fire*(strands*.2+top*.12);
  float fuzz=(.06+.05*uFur)*(1.-.5*frost)*(1.-.4*band);
  float a=1.-smoothstep(edge-fuzz, edge+fuzz*.5, r);
  float fine=fbm(vec3(dir*30., r*5.-t*.8));
  float outer=smoothstep(edge-.22, edge, r);
  a*=mix(1., smoothstep(.3,.62,fine), outer);
  vec3 col=mix(vec3(.030,.030,.038), vec3(.20,.195,.22), outer*fine);
  col+=vec3(.06)*max(0., dot(dir, normalize(vec2(-.5,.8))))*min(r/uR,1.);
  float front=uR*(1.-.6*frost);
  float ice=frost*smoothstep(front-.25, front+.05, r);
  col=mix(col, vec3(.42,.6,.78)*(.45+.55*fine)+.1, ice*.7);
  col+=vec3(.7,.85,1.)*ice*pow(max(0., dot(dir, normalize(vec2(-.5,.8)))),3.)*.35*min(r/uR,1.);
  col+=vec3(.55,.22,.95)*band*(.18+.6*outer+.35*pow(abs(sin(d.y*60.)),8.));
  vec3 fc=mix(vec3(.95,.2,.03), vec3(1.,.78,.3), fine);
  fc=mix(fc, vec3(1.,.97,.85), smoothstep(.72,1.,fine)*.7);
  col=mix(col, fc*(.75+.45*fine), fire*smoothstep(edge-.32, edge-.06, r));
  col+=vec3(.6,.25,.05)*fire*.25*(1.-outer)*min(r/uR,1.);
  // revulsion's green blots (uFx 4, uFxK how far they have spread): soft patches of Perlin noise that
  // swell, crawl and change shape over him, dyeing his fur rather than lying on it: out in the fur each
  // strand takes the color where it grows from (the noise read at its root), the patches' edges fray
  // along the strands, and the dye is lit as a ball (a sphere's normal) and keeps the strands' texture
  if(uFx>3.5){
    float rr=min(r/uR,1.);
    vec2 q=mix(d/uR, dir*.82, outer);
    vec3 pq=vec3(q*1.9+vec2(t*.07,t*.13),t*.35);
    float n=perlin(pq)+.5*perlin(pq*2.1+5.3)+(strands-.47)*(.25+.35*outer);
    float th=mix(.32,.06,uFxK);
    float blot=smoothstep(th-.12,th+.18,n)*(1.-smoothstep(1.25,1.6,r/uR))*smoothstep(0.,.6,uFxK);
    vec3 nrm=vec3(d/uR*.95, sqrt(max(0.,1.-rr*rr*.9)));
    float lit=max(0.,dot(normalize(nrm),normalize(vec3(-.45,.7,.55))));
    float sheen=pow(lit,12.)*(1.-outer);
    vec3 bc=mix(vec3(.16,.30,.04),vec3(.42,.62,.14),smoothstep(th,th+.45,n));
    bc*=(.35+.85*lit)*(.55+.65*mix(fine,strands,.5));
    bc+=vec3(.55,.75,.3)*sheen*.35+vec3(.25,.4,.1)*outer*fine*.3;
    col=mix(col,bc,blot*.85);
  }
  float g=exp(-length(uv-uEyeL)*11.)+exp(-length(uv-uEyeR)*11.);
  col+=vec3(.5,.05,.02)*g*uFire*.12;
  gl_FragColor=vec4(col*a, a);
}`;

const UNIFORMS = ['uRes', 'uTime', 'uTilt', 'uFur', 'uFire', 'uR', 'uFx', 'uFxK', 'uSpread', 'uPos', 'uScale', 'uEyeL', 'uEyeR'] as const;

interface BodyGl {
  draw(state: SpiritState, still: boolean): void;
  destroy(): void;
}

function createBodyGl(canvas: HTMLCanvasElement, size: number, onLost: () => void): BodyGl | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  return {
    draw(state, still) {
      const { body, eyes, params } = state;
      gl.viewport(0, 0, size, size);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.uRes, size, size);
      gl.uniform1f(u.uTime, still ? 3 : state.time % 1000);
      gl.uniform1f(u.uTilt, body.tilt);
      gl.uniform1f(u.uFur, params.fur.x);
      gl.uniform1f(u.uFire, params.fire.x);
      gl.uniform1f(u.uR, BODY_RADIUS);
      const [fx, fxK] = furEffect(state.fx.kind, state.fx.t);
      gl.uniform1f(u.uFx, fx);
      gl.uniform1f(u.uFxK, fxK);
      gl.uniform1f(u.uSpread, state.spread);
      gl.uniform2f(u.uPos, body.x, body.y);
      gl.uniform2f(u.uScale, body.sx, body.sy);
      gl.uniform2f(u.uEyeL, ...eyes[0].center);
      gl.uniform2f(u.uEyeR, ...eyes[1].center);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

interface StripPoint {
  x: number;
  y: number;
  w: number;
  r: number;
  g: number;
  b: number;
  a: number;
  glow: number;
}

export interface SpiritRenderer {
  draw(state: SpiritState, still: boolean): void;
  destroy(): void;
}

/** Two canvases filling `box` (CSS size `cssSize`), drawn by `draw` */
export function createSpiritRenderer(box: HTMLElement, cssSize: number): SpiritRenderer {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = Math.round(cssSize * dpr);
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.setAttribute('aria-hidden', 'true');
    c.className = 'absolute inset-0 size-full';
    box.append(c);
    return c;
  };
  const glCanvas = make();
  const canvas = make();
  const ctx = canvas.getContext('2d')!;
  let body: BodyGl | null = createBodyGl(glCanvas, size, () => {
    body = null;
  });
  if (!body) glCanvas.remove();

  const k = size / 2;
  const px = (x: number, y: number): [number, number] => [(x + 1) * k, (1 - y) * k];

  function blob(state: SpiritState) {
    const { body: b } = state;
    ctx.save();
    const [cx, cy] = px(b.x, b.y);
    ctx.translate(cx, cy);
    ctx.rotate(-b.tilt);
    ctx.scale(b.sx, b.sy);
    const r = BODY_RADIUS * k;
    const g = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.12);
    g.addColorStop(0, 'rgba(14,14,18,1)');
    g.addColorStop(0.7, 'rgba(30,30,36,0.9)');
    g.addColorStop(1, 'rgba(48,48,56,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
    ctx.fill();
    // the fur's bursts as a flat tint over the blob
    const [fx, fxK] = furEffect(state.fx.kind, state.fx.t);
    if (fx) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle =
        fx === 1 ? `rgba(150,200,240,${0.45 * fxK})`
        : fx === 2 ? `rgba(150,70,240,${0.35 * Math.sin(Math.PI * fxK)})`
        : fx === 4 ? `rgba(110,170,40,${0.4 * fxK})`
        : `rgba(255,120,30,${0.5 * fxK})`;
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  // a soft round sprite per color, drawn once: particles are drawImage calls, no gradient per frame
  const sprite = (r: number, g: number, b: number, core: boolean) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (core) gr.addColorStop(0, 'rgba(255,250,225,1)');
    gr.addColorStop(core ? 0.25 : 0, `rgba(${r},${g},${b},1)`);
    gr.addColorStop(0.6, `rgba(${r},${g},${b},0.35)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return c;
  };
  const FLAME = [sprite(255, 210, 110, true), sprite(255, 120, 30, false), sprite(210, 40, 15, false)];
  const EMBER = sprite(255, 150, 40, true);
  const GOLD = sprite(255, 200, 70, true);
  const VIOLET = sprite(175, 95, 255, true);
  const ICE = sprite(170, 215, 255, false);

  /** A sprite at x, y, r across (stretch: taller by this much, growing upwards) */
  function dot(img: HTMLCanvasElement, x: number, y: number, r: number, alpha: number, stretch = 1) {
    const [cx, cy] = px(x, y);
    const s = r * k;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(img, cx - s, cy - s * (2 * stretch - 1), s * 2, s * 2 * stretch);
  }

  /** Rage's white flash in him as his fur catches fire */
  function flash(state: SpiritState) {
    const f = rageFlash(state.fx.kind, state.fx.t);
    if (f < 0.01) return;
    ctx.globalCompositeOperation = 'lighter';
    dot(FLAME[0], state.body.x, state.body.y, 0.3 + 0.4 * f, f);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The bursts' particles, added up so they glow */
  function particles(list: readonly FxParticle[]) {
    if (!list.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of list) {
      const a = p.age / p.life;
      switch (p.kind) {
        case 'rage':
          if (p.variant) {
            // a tongue of fire: tall, thinning and reddening as it rises
            dot(FLAME[a < 0.4 ? 1 : 2], p.x, p.y, p.size * (1 - 0.5 * a), Math.pow(1 - a, 1.1) * Math.min(1, p.age / 0.05), 1.9);
          } else {
            // an ember: a grain stretched along its flight, with a bright middle
            const [cx, cy] = px(p.x, p.y);
            const l = p.size * k * 2.4;
            const w = p.size * k * 0.75;
            ctx.globalAlpha = Math.min(1, p.age / 0.08) * (1 - a * a);
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(Math.atan2(-p.vy, p.vx));
            ctx.drawImage(EMBER, -l, -w, l * 2, w * 2);
            ctx.restore();
          }
          break;
        case 'elation':
          dot(GOLD, p.x, p.y, p.size, 1 - a);
          break;
        case 'shock':
          dot(VIOLET, p.x, p.y, p.size, 1 - a);
          break;
        case 'terror': {
          // an ice shard pointing along its flight, over a cold glow
          dot(ICE, p.x, p.y, p.size * 1.6, 0.45 * (1 - a));
          const [cx, cy] = px(p.x, p.y);
          const m = Math.hypot(p.vx, p.vy) || 1;
          const ux = p.vx / m;
          const uy = -p.vy / m;
          const l = p.size * k * 1.2;
          const w = p.size * k * 0.4;
          ctx.globalAlpha = 0.9 * (1 - a);
          ctx.beginPath();
          ctx.moveTo(cx + ux * l, cy + uy * l);
          ctx.lineTo(cx - uy * w, cy + ux * w);
          ctx.lineTo(cx - ux * l, cy - uy * l);
          ctx.lineTo(cx + uy * w, cy - ux * w);
          ctx.closePath();
          ctx.fillStyle = 'rgb(200,230,255)';
          ctx.fill();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // One strip for an eye and its trail: a centerline from the inner corner through the slit and on
  // through the trail's particles, its width and color changing continuously along it.
  function strip(e: Eye, trail: SpiritState['trails'][number], state: SpiritState) {
    const fire = state.params.fire.x;
    const C: StripPoint[] = [];
    const F1 = eyeProfile(1);
    const N = 14;
    for (let j = 0; j <= N; j++) {
      const s = j / N;
      const f = eyeProfile(s);
      const [x, y] = e.pt(s, 0.15 * e.h * f);
      C.push({ x, y, w: 0.85 * e.h * f, r: 255, g: 60, b: 20, a: 1, glow: s * s });
    }
    let last = C[C.length - 1];
    for (const p of trail) {
      if (Math.hypot(p.x - last.x, p.y - last.y) < 0.004) continue;
      const a = p.age / TRAIL_LIFE;
      const prof = a < 0.15 ? 1 + 0.35 * Math.sin(((a / 0.15) * Math.PI) / 2) : 1.35 * Math.pow(1 - (a - 0.15) / 0.85, 1.4);
      const flicker = 1 + 0.3 * Math.min(1, a / 0.3) * Math.sin(state.time * 19 - a * 11); // none at the joint
      const t = Math.min(1, a / 0.7);
      const fade = Math.pow(1 - a, 1.3);
      last = { x: p.x, y: p.y, w: 0.85 * p.w * F1 * prof * flicker, r: 255 - 85 * t, g: 60 - 48 * t, b: 20 - 14 * t, a: fade, glow: fade };
      C.push(last);
    }
    const n = C.length;
    const normals: [number, number][] = [];
    for (let j = 0; j < n; j++) {
      const a = C[Math.max(0, j - 1)];
      const b = C[Math.min(n - 1, j + 1)];
      const tx = b.x - a.x;
      const ty = b.y - a.y;
      const m = Math.hypot(tx, ty) || 1;
      normals.push([-ty / m, tx / m]);
    }
    const edge = (j: number, side: number, scale: number) =>
      px(C[j].x + normals[j][0] * C[j].w * scale * side, C[j].y + normals[j][1] * C[j].w * scale * side);
    // segments side by side: 'lighter' adds their antialiased edges back up, so there are no seams
    const segments = (scale: number, alpha: number, key: 'a' | 'glow') => {
      for (let j = 0; j < n - 1; j++) {
        const A = C[j];
        const B = C[j + 1];
        ctx.beginPath();
        ctx.moveTo(...edge(j, 1, scale));
        ctx.lineTo(...edge(j + 1, 1, scale));
        ctx.lineTo(...edge(j + 1, -1, scale));
        ctx.lineTo(...edge(j, -1, scale));
        ctx.closePath();
        ctx.fillStyle = `rgba(${(A.r + B.r) >> 1},${(A.g + B.g) >> 1},${(A.b + B.b) >> 1},${((A[key] + B[key]) / 2) * alpha})`;
        ctx.fill();
      }
    };
    segments(2.2, 0.08 * Math.min(fire, 1.5), 'glow');
    segments(1, 0.95, 'a');
    // the hot center: the same outline, a radial gradient fading out before the trail
    ctx.beginPath();
    ctx.moveTo(...edge(0, 1, 1));
    for (let j = 1; j < n; j++) ctx.lineTo(...edge(j, 1, 1));
    for (let j = n - 1; j >= 0; j--) ctx.lineTo(...edge(j, -1, 1));
    ctx.closePath();
    const [hx, hy] = px(...e.pt(0.4, 0));
    const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.18 * state.params.size.x * k);
    hg.addColorStop(0, 'rgba(255,250,220,1)');
    hg.addColorStop(0.3, 'rgba(255,190,80,0.85)');
    hg.addColorStop(0.65, 'rgba(255,90,30,0.3)');
    hg.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = hg;
    ctx.fill();
  }

  return {
    draw(state, still) {
      if (body) body.draw(state, still);
      else glCanvas.remove();
      ctx.clearRect(0, 0, size, size);
      if (!body) blob(state);
      flash(state);
      particles(state.fx.particles);
      ctx.globalCompositeOperation = 'lighter';
      const fire = state.params.fire.x;
      const flare = eyeFlare(state.fx.kind, state.fx.t);
      state.eyes.forEach((e, i) => {
        const [cx, cy] = px(...e.center);
        const gr = 0.22 * k * (1 + 0.4 * flare);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, gr);
        g.addColorStop(0, `rgba(255,40,20,${0.16 * Math.min(fire, 1.6) * (1 + 1.5 * flare)})`);
        g.addColorStop(1, 'rgba(255,20,10,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - gr, cy - gr, gr * 2, gr * 2);
        strip(e, state.trails[i], state);
      });
      ctx.globalCompositeOperation = 'source-over';
    },
    destroy() {
      body?.destroy();
      glCanvas.remove();
      canvas.remove();
    },
  };
}
