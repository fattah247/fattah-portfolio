/*
 * The waves behind the desktop and Home: a bright beach seen from above. A soft ground (water, sand,
 * wet sand) is drawn small and scaled up, then 50,000 to 375,000 dots of foam, water and sand go on
 * top, by screen size. Plain WebGL 1. Every position is measured in screen heights from the top.
 */

/** The moment the waves start from, and the one the still picture was taken at. */
export const waveStart = 38;

/** The scene is composed for one wide and one tall screen; any other screen crops or extends it
 * around the shore, so the still and the first frame line up at every size. */
const composedFor = { tall: 390 / 844, wide: 1.6 };
const shoreAt = 0.58;

export type WavesSize = { width: number; height: number; pixelRatio: number; tall: boolean; /** Share of the full detail, 0 to 1: fewer dots and a smaller ground. 0 draws the ground alone. */ detail: number };
export type Waves = { resize: (size: WavesSize) => void; draw: (time: number) => void; dispose: () => void };

// uShore is where the shoreline crosses the screen; uView is the left edge and the width of what shows.
const field = `
precision highp float;
uniform float uTime,uShore;
const float PERIOD=11.;                    // seconds between waves reaching the sand
const vec2 SEA=vec2(-.62,-.785);          // towards open water
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ float n=hash(p); return vec2(n,hash(p+n+17.1)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .55*noise(p)+.28*noise(p*2.1+7.3)+.17*noise(p*4.3+3.1); }
float lace(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=hash2(i+g);
    o=.5+.40*sin(uTime*.22+6.283*o); vec2 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; }
  return sqrt(b)-sqrt(a); }
float shore(vec2 p){ return dot(p,vec2(.785,-.62)); }
float offshore(vec2 p){ vec2 q=p-vec2(uShore,.80); float s=dot(q,vec2(.785,-.62));
  return dot(q,SEA)+.10*sin(s*1.5+.4)+.09*(fbm(p*1.6)-.5); }
// The wave's own clock: it meets the beach at an angle, so one end arrives first.
float beat(float s){ return uTime/PERIOD-.10*s-.10*noise(vec2(s*1.3,4.)); }
// How far wave k climbs the sand, in lobes that differ from wave to wave.
float climb(float s,float k){ return (.075+.055*hash(vec2(k,3.)))*(.62+.76*noise(vec2(s*2.6,k*3.7))); }
// Up fast and slowing, then a longer slide back.
float surge(float u){ return u<.34?sin(1.5708*u/.34):.5+.5*cos(3.1416*(u-.34)/.66); }
struct Sea{ float foam; float water; float depth; float wet; float light; };
Sea field(vec2 p){
  float s=shore(p),d=offshore(p),t=beat(s),k=floor(t),u=fract(t);
  float top=climb(s,k),run=top*surge(u),edge=d+run+.03;
  float water=smoothstep(-.005,.005,edge);
  float carry=exp(-max(edge,0.)*2.6);     // the water near the beach carries its foam with it
  vec2 q=p+SEA*run*carry;
  q+=.08*vec2(fbm(q*5.),fbm(q*5.+9.))+.020*vec2(noise(q*21.),noise(q*21.+5.));
  float thin=.45+.75*noise(q*7.+2.);
  float web=max(1.-smoothstep(.0,.20*thin,lace(q*8.)),.85*(1.-smoothstep(.0,.26*thin,lace(q*19.+4.))));
  web*=smoothstep(.10,.48,noise(q*11.)+.16);
  float fresh=mix(.30,1.,smoothstep(0.,.07,u))*mix(1.,.30,smoothstep(.10,1.,u));
  float lip=1.-smoothstep(0.,.012+.026*noise(vec2(s*8.,k+uTime*.15)),edge);
  float f=water*lip*(.30+.55*fresh);
  f=max(f,water*web*fresh*.70*(1.-smoothstep(.01,.06+.09*smoothstep(0.,.5,u),edge)));
  float light=0.;
  for(int n=0;n<3;n++){                   // three waves on their way in
    float i=float(n),tt=(t+i)/3.,ph=fract(tt),id=floor(tt)*3.+i;
    float at=.86*pow(1.-ph,1.22)+(1.-ph)*(.11*(noise(vec2(s*1.4+id*9.,id))-.5)+.03*(noise(vec2(s*6.,id))-.5));
    float b=edge-at,grow=smoothstep(.50,.92,ph);
    float broken=smoothstep(.30,.72,noise(vec2(s*2.+id*5.,id))*.75+grow*.62);
    float crest=smoothstep(-.010,.006,b)*(1.-smoothstep(.004,.016+.020*grow,b));
    float tail=smoothstep(0.,.02,b)*(1.-smoothstep(.02,.05+.11*grow,b))*web;
    float hand=1.-smoothstep(.96,1.,ph);
    f=max(f,water*hand*grow*broken*max(crest*.92,tail*.62));
    light+=hand*smoothstep(.0,.35,ph)*(exp(-pow((b+.018)/.060,2.))-.50*exp(-pow((b+.120)/.080,2.)));
  }
  float after=smoothstep(.30,.40,u);
  float mark=d+top+.03;                   // the line this wave reached
  f=max(f,(1.-water)*after*(1.-u)*(1.-smoothstep(.0,.006,abs(mark)))*step(.42,noise(vec2(s*38.,k))));
  float wet=smoothstep(-.02,.012,mark)*after*mix(1.,.55,u);
  wet=max(wet,smoothstep(-.03,.012,d+climb(s,k-1.)+.03)*.55*(1.-.6*u));
  return Sea(clamp(f,0.,1.),water,edge,(1.-water)*wet,light);
}
vec3 seaColour(float z,float light){
  vec3 c=mix(vec3(.862,.948,.930),vec3(.700,.890,.890),smoothstep(0.,.17,z));
  c=mix(c,vec3(.585,.832,.868),smoothstep(.12,.52,z));
  c=mix(c,vec3(.545,.785,.862),smoothstep(.45,1.2,z));
  return c+light*vec3(.034,.036,.030); }
`;

const flatVertex = `attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;

const groundFragment = field + `uniform vec2 uView; varying vec2 v; void main(){
  vec2 p=vec2(uView.x+(v.x*.5+.5)*uView.y,.5-v.y*.5); Sea f=field(p);
  vec3 sand=mix(vec3(.968,.945,.893),vec3(.950,.916,.848),fbm(p*2.2));
  sand=mix(sand,vec3(.868,.830,.752),f.wet*.65);
  vec3 sea=seaColour(f.depth,f.light);
  float shallow=(1.-smoothstep(.02,.42,f.depth));
  sea+=vec3(.013)*shallow*(1.-smoothstep(0.,.30,lace(p*vec2(17.,21.)+1.1*vec2(fbm(p*9.+uTime*.05),fbm(p*9.+3.)))));  // light on the sea floor
  sea*=1.-.055*field(p-vec2(.005,.009)).foam;
  gl_FragColor=vec4(mix(sand,sea,f.water),1.); }`;

const copyFragment = `precision mediump float; varying vec2 v; uniform sampler2D uImage; void main(){ gl_FragColor=texture2D(uImage,v*.5+.5); }`;

const dotVertex = field + `attribute vec2 a; attribute vec3 r; uniform vec2 uView; uniform float uDpr,uStep; varying vec4 c; varying float glint;
void main(){
  float s=shore(a),d=offshore(a),t=beat(s),u=fract(t),run=climb(s,floor(t))*surge(u);
  float near=smoothstep(-.14,.03,d)*exp(-max(d,0.)*2.6);
  float turn=uTime*(.55+.35*r.x)+6.283*r.y;                    // small circles under a passing swell
  vec2 p=a-SEA*run*near*.8+.0035*vec2(cos(turn),sin(turn))*smoothstep(0.,.1,d);
  Sea f=field(p); float size=0.; vec4 col=vec4(0.); glint=0.;
  if(f.water<.5&&f.foam<.05){ p=a; f=field(p); if(f.water>.5) f.foam=0.; }
  if(f.foam>.08+.42*r.z){
    size=uStep*(.70+.95*f.foam*(.55+.6*r.x)); col=vec4(mix(vec3(.880,.935,.935),vec3(.965,.980,.975),f.foam),.30+.52*f.foam);
  } else if(f.water>.5){
    float ripple=noise(vec2(s*8.+uTime*.10,dot(p,SEA)*30.+uTime*.34)); vec3 sea=seaColour(f.depth,f.light);
    col=vec4(r.x+(ripple-.5)<.5?sea*.982:mix(sea,vec3(1.),.10),.60); size=uStep*(.36+.40*ripple+.20*r.y);
    float sun=pow(.5+.5*sin(uTime*(.7+.8*r.x)+6.283*r.y),7.)*smoothstep(.42,.70,ripple)*step(r.z,.045);
    if(sun>.04){ glint=1.; col=vec4(vec3(1.,.995,.950),sun*.85); size=uStep*(1.8+3.6*r.x*r.x)*(.5+.5*sun); }
  } else {
    vec3 grain=r.x<.60?vec3(.850,.790,.690):r.x<.90?vec3(.840,.740,.620):vec3(.960,.940,.890);
    float some=step(r.z,.42); col=vec4(grain,some*(.30+.26*r.x)); size=uStep*(.26+.34*r.y)*some;
    float sun=pow(.5+.5*sin(uTime*(.5+.7*r.x)+6.283*r.y),9.)*step(r.z,.010+.06*f.wet);
    if(sun>.04){ glint=1.; col=vec4(1.,.995,.95,sun*.95); size=uStep*(1.1+1.5*r.x)*(.5+.5*sun); }
  }
  c=col; gl_PointSize=size*uDpr; gl_Position=vec4((p.x-uView.x)/uView.y*2.-1.,1.-p.y*2.,0.,1.);
}`;

const dotFragment = `precision mediump float; varying vec4 c; varying float glint; void main(){ float d=length(gl_PointCoord-.5)*2.;
  float a=glint>.5?(1.-smoothstep(.12,.34,d))+.38*pow(max(1.-d,0.),2.):1.-smoothstep(.30,1.,d); a=min(a,1.)*c.a; if(a<.01)discard; gl_FragColor=vec4(c.rgb*a,a); }`;

type Program = { program: WebGLProgram; set: (name: string, ...values: number[]) => void };

function build(gl: WebGLRenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.bindAttribLocation(program, 1, "r");
  gl.linkProgram(program);
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    set(name, ...values) {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      const place = places.get(name)!;
      if (values.length === 2) gl.uniform2f(place, values[0], values[1]);
      else gl.uniform1f(place, values[0]);
    },
  };
}

/** Repeatable random numbers, so the dots stand in the same places on every visit. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Prepares the waves on a canvas; null when the browser can't draw them, or only without a graphics chip. */
export async function createWaves(canvas: HTMLCanvasElement): Promise<Waves | null> {
  if (typeof WebGLRenderingContext === "undefined") return null;
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true, powerPreference: "low-power" });
  if (!gl) return null;
  const ground = build(gl, flatVertex, groundFragment);
  const copy = build(gl, flatVertex, copyFragment);
  const dots = build(gl, dotVertex, dotFragment);
  const programs = [ground, copy, dots];

  // Asking for a result blocks the page until the driver has compiled, so ask only once it's done.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (parallel) {
    while (!gl.isContextLost() && !programs.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((done) => setTimeout(done, 30));
    }
  }
  if (!programs.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))) return null;

  const cover = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cover);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const cloud = gl.createBuffer();
  const image = gl.createTexture();
  const target = gl.createFramebuffer();
  let count = 0;
  let step = 4;
  let ratio = 1;
  let shore = 0;
  let view: [left: number, width: number] = [0, 1];
  let small: [width: number, height: number] = [1, 1];

  return {
    resize({ detail, height, pixelRatio, tall, width }) {
      ratio = pixelRatio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      shore = shoreAt * (tall ? composedFor.tall : composedFor.wide);
      view = [shore - shoreAt * (width / height), width / height];

      const share = Math.sqrt(detail || 1);
      small = [Math.ceil((width * share) / 2.5), Math.ceil((height * share) / 2.5)];
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, small[0], small[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);

      // The dots reach past the edges, because a wave carries them along.
      step = Math.max(2.7, Math.sqrt((width * height) / 210_000)) / share;
      const margin = height * 0.13;
      const random = seeded(7);
      const rows = detail > 0 ? Math.ceil((height + margin * 2) / (step * 0.87)) : 0;
      const places = new Float32Array(rows * Math.ceil((width + margin * 2) / step + 1) * 5);
      let at = 0;
      for (let row = 0; row < rows; row += 1) {
        const y = row * step * 0.87 - margin;
        for (let x = ((row % 2) * step) / 2 - margin; x < width + margin; x += step) {
          places[at++] = view[0] + (x + (random() - 0.5) * step * 0.9) / height;
          places[at++] = (y + (random() - 0.5) * step * 0.9) / height;
          places[at++] = random();
          places[at++] = random();
          places[at++] = random();
        }
      }
      count = at / 5;
      gl.bindBuffer(gl.ARRAY_BUFFER, cloud);
      gl.bufferData(gl.ARRAY_BUFFER, places, gl.STATIC_DRAW);
    },

    draw(time) {
      const start = (next: Program) => {
        gl.useProgram(next.program);
        next.set("uTime", time);
        next.set("uShore", shore);
        next.set("uView", ...view);
      };
      gl.disable(gl.BLEND);
      gl.enableVertexAttribArray(0);
      gl.disableVertexAttribArray(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, cover);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, ...small);
      start(ground);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(copy.program);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!count) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      start(dots);
      dots.set("uDpr", ratio);
      dots.set("uStep", step);
      gl.bindBuffer(gl.ARRAY_BUFFER, cloud);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
      gl.drawArrays(gl.POINTS, 0, count);
    },

    dispose() {
      for (const { program } of programs) gl.deleteProgram(program);
      gl.deleteBuffer(cover);
      gl.deleteBuffer(cloud);
      gl.deleteTexture(image);
      gl.deleteFramebuffer(target);
    },
  };
}
