import { type SurfTables, solveSurf, surfColumns, surfFrom, surfLoop, surfRows, surfWaves, surfWidth } from "./surf";

/*
 * The waves behind the desktop and Home: a bright beach seen from above. A soft ground (water, sand,
 * wet sand) is drawn small and scaled up, then 50,000 to 375,000 dots of foam, water and sand go on
 * top, by screen size. surf.ts works out how the water moves; this draws it. Plain WebGL 1. Every
 * position is measured in screen heights from the top.
 */

/** The moment the waves start from, and the one the still picture was taken at. */
export const waveStart = 94.8;

/** The scene is composed for one wide and one tall screen; any other screen crops or extends it
 * around the shore, so the still and the first frame line up at every size. */
const composedFor = { tall: 390 / 844, wide: 1.6 };
const shoreAt = 0.45;
/** How far down the shoreline crosses there. */
const shoreDown = { tall: 0.62, wide: 0.72 };

export type WavesSize = { width: number; height: number; pixelRatio: number; tall: boolean; /** Share of the full detail, 0 to 1: fewer dots and a smaller ground. 0 draws the ground alone. */ detail: number };
export type Waves = { resize: (size: WavesSize) => void; draw: (time: number, night: boolean) => void; dispose: () => void };

const float = (value: number) => value.toFixed(4);

/** How long stirred water keeps its light at night, in seconds. The front and the bright start are over soon; the rest sinks evenly until it's dark: after a
 * big wave much later than after a small one, so it gets dark between the sets. */
const lasting = { front: 0.42, start: 0.9, small: 5, big: 16 };

// uShore is where the shoreline crosses the screen; uView is the left edge and the width of what shows.
const field = `
precision highp float;
uniform float uTime,uNight; uniform vec2 uShore;
uniform highp sampler2D uWater,uFlow,uCarried;                            // see SurfTables
// The fronts, for the riders, and at night the light in the water, from glow(). No program reads more than four: some phones don't let dots read a fifth.
uniform highp sampler2D uOwn,uLight;
const float FROM=${float(surfFrom)},WIDTH=${float(surfWidth)},COLUMNS=${float(surfColumns)},ROWS=${float(surfRows)},LOOP=${float(surfLoop)},WAVES=${float(surfWaves)};
const vec2 SEA=vec2(-.62,-.785);          // towards open water
// Night. Algae light up where the water is sheared, so the light follows the energy a wave loses. An approximation, not a measurement. One cell
// flashes for a moment, but it's a tenth of a millimetre across: from up here thousands of them are one steady light. It belongs to the water.
// Words lie on the wallpaper at the sides and at the top of a wide screen, and at the top of a tall one: there the light stays deep blue.
uniform vec2 uView;
float calm(vec2 p){ float x=p.x-uView.x,wide=step(1.,uView.y);
  return max(smoothstep(.26,.09,p.y),wide*max(smoothstep(.62,.20,x),smoothstep(.50,.16,uView.y-x))); }
vec3 nightSea(float z,float light){ vec3 c=mix(vec3(.046,.112,.168),vec3(.024,.060,.112),smoothstep(.02,.80,z));
  c=mix(c,vec3(.150,.255,.350),clamp(light,0.,1.)*.60); return mix(c,vec3(.014,.036,.076),clamp(-light,0.,1.)*.55); }
vec3 nightSand(vec3 day){ return mix(vec3(.046,.074,.124),vec3(.104,.150,.216),smoothstep(.70,.93,dot(day,vec3(.30,.59,.11)))); }
// As in film of real glowing surf: a front of pale cyan, by far the brightest thing, then blue that sinks.
vec3 flame(float e,float quiet){ vec3 c=mix(vec3(.014,.080,.255),vec3(.055,.300,.815),min(e*1.60,1.)); c=mix(c,vec3(.150,.520,.910),smoothstep(.75,1.35,e)); return mix(c*(1.-.22*quiet),vec3(.500,.890,.980),smoothstep(1.25,1.90,e)*(1.-.55*quiet)); }
// Foam at night: its own water's light, and a dim grey once that has gone out, so the wave keeps its shape.
vec3 foamed(float lit,float quiet){ return mix(vec3(.170,.222,.285)*(1.-.22*quiet),flame(lit,quiet),smoothstep(.04,.34,lit)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ float n=hash(p); return vec2(n,hash(p+n+17.1)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .55*noise(p)+.28*noise(p*2.1+7.3)+.17*noise(p*4.3+3.1); }
float laced(vec2 p,float turn){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=hash2(i+g);
    o=.5+.40*sin(turn+6.283*o); vec2 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; }
  return sqrt(b)-sqrt(a); }
float lace(vec2 p){ return laced(p,uTime*.22); }
const vec2 ALONG=vec2(.785,-.62);          // along the beach
// The wind turns slowly from one side of the beach to the other and back, over a minute or two.
float wind(){ return .62*sin(uTime*.047+.9)+.38*sin(uTime*.029+2.1); }
float blown(){ return -.62/.047*cos(uTime*.047+.9)-.38/.029*cos(uTime*.029+2.1); }   // how far it has carried things along
// Gusts: darker, rougher patches that cross the water with the wind, some minutes stronger than others.
float gust(vec2 p){ vec2 q=p+SEA*uTime*.055-ALONG*blown()*.040; vec2 g=vec2(dot(q,ALONG)*1.5,dot(q,SEA)*2.6);
  return smoothstep(.46,.78,.72*noise(g)+.28*noise(g*2.7+4.))*(.45+.55*noise(vec2(uTime*.040,7.))); }
float shore(vec2 p){ return dot(p,vec2(.785,-.62)); }
float offshore(vec2 p){ vec2 q=p-uShore; float s=dot(q,vec2(.785,-.62));
  return dot(q,SEA)+.055*sin(s*2.1+.4)+.09*(fbm(p*1.6)-.5); }
float sq(float x){ return x*x; }
// A crest is not straight: it bends a little further out.
float bend(float s,float x){ return .045*(noise(vec2(s*1.5+3.,x*1.2))-.5)*smoothstep(.05,.55,x); }
// How many seconds later a wave gets to this part of the beach. It comes in at the wind's angle and turns to face the sand.
// No two waves come from quite the same side. crest() goes with a wave on its way in, so what is drawn from it stays on that wave.
float crest(float x){ return (uTime+max(x,0.)*13.)/8.; }
float later(float s,float x){ float own=noise(vec2(crest(x),9.))-.5;
  return (wind()+1.3*own)*(s-.35)*(1.1+2.0*max(x,0.))+1.3*(noise(vec2(s*1.3,4.))-.5)+1.5*(noise(vec2(s*2.1,crest(x)*.8+20.))-.5); }
float across(float x){ return (x-FROM)/WIDTH; }
vec4 look(sampler2D table,float s,float x){ return texture2D(table,vec2(across(x),(uTime-later(s,x))/LOOP)); }
// The chip blends table points in 256 steps, which shows as jitter in the dots, so for them it's done here.
vec4 blend(sampler2D table,float at,float time){ float row=time/LOOP*ROWS-.5,i=floor(row);
  return mix(texture2D(table,vec2(at,(i+.5)/ROWS)),texture2D(table,vec2(at,(i+1.5)/ROWS)),row-i); }
vec4 place(sampler2D table,float at,float time){ vec4 v=blend(table,at,time); v.x+=v.w; return v; }
vec4 closely(sampler2D table,float s,float x){ float column=across(x)*COLUMNS-.5,i=floor(column),time=uTime-later(s,x);
  return mix(blend(table,(i+.5)/COLUMNS,time),blend(table,(i+1.5)/COLUMNS,time),column-i); }
float slant(){ return .55*wind(); }
// Some stretches of water hold many cells, others few; they drift with the water.
float cells(vec2 home){ return .64+.90*smoothstep(.28,.72,noise(home*vec2(2.6,3.5)+11.)); }
// x: the light in this water. y: how freshly a wave has struck it.
vec2 glowing(float rest,float late){ vec2 t=texture2D(uLight,vec2(across(rest),(uTime-late)/LOOP)).ra; return t*t; }
// Eddies roll up in the foam a wave leaves behind and wind it as they go, a row of them, turning either way.
// size: how far across one is. force: how fast it winds.
vec2 eddy(vec2 q,float way,float size,float force){ vec2 g=q/size+size*37.; g.x+=.5*mod(floor(g.y),2.); vec2 i=floor(g),o=hash2(i+size*90.),v=(g-i-.5-.16*(o-.5))*size;
  float l=length(v)/(size*.42); if(l>1.) return vec2(0.);
  float a=way*(o.x<.5?-1.:1.)*force*(.35+.65*o.y)*blend(uCarried,across((i.y+.5-size*37.)*size),uTime-later(q.x,(i.y+.5-size*37.)*size)).z*sq(1.-l*l),c=cos(a),n=sin(a);
  return vec2(c*v.x-n*v.y,n*v.x+c*v.y)-v; }
// x: how far out. home: which water this is, by where it rests when the sea is still, and how far along the beach.
struct Sea{ float x; vec2 home; float foam; float depth; float wet; float height; float slope; float speed; float water; float light; float white; float glow; float fresh; };
Sea field(vec2 p,float fine){
  float s=shore(p),d=offshore(p),x=d-bend(s,d); vec4 a=fine>.5?closely(uWater,s,x):look(uWater,s,x),b=look(uFlow,s,x);
  vec2 home=vec2(s-slant()*b.w-.0060*blown(),x+a.x); home+=eddy(home,-1.,.115,.45); home+=eddy(home,-1.,.27,.62);
  float water=smoothstep(.002,.011,a.z),light=clamp(2.3*b.x-.40*clamp(b.y,-1.2,2.4),-1.,1.);
  // Fresh foam covers; as it dies, holes open in it until only threads are left. With hardly any foam it's all hole, so that isn't worked out.
  float foam=a.y*sqrt(a.y)*mix(1.,.25+1.35*noise(vec2(s*2.3,crest(x)*1.3)),smoothstep(.05,.30,x))*(.60+.65*noise(vec2(home.x*3.1,home.y*2.+uTime*.05))),white=0.;
  if(foam*1.45>.04){ vec2 q=home+.030*vec2(fbm(home*7.),fbm(home*7.+9.)); float hole=.16+min(lace(q*10.),1.)*.95+.34*(noise(home*27.)-.35);
    if(fine>.5) hole=mix(hole,.16+min(lace(q*23.+4.),1.)*.95+.2*(noise(home*60.)-.35),.5);
    white=smoothstep(hole,hole+.42,foam*1.45); }
  // Water running back draws the foam and the sand into streaks.
  float back=smoothstep(.30,1.1,b.z)*(1.-smoothstep(.10,.34,a.z));
  if(back>0.){ float streak=smoothstep(.40,.95,.6*noise(vec2(home.x*52.+3.*noise(home*9.),x*8.))+.5*noise(vec2(home.x*120.,x*16.))); white=max(white*(1.-.5*back),streak*back*.30); }
  vec2 glow=uNight>.5?glowing(x+a.x,later(s,x)):vec2(0.);
  return Sea(x,home,a.y,a.z,a.w,b.x,b.y,b.z,water,light,white*water,glow.x,glow.y);
}
// The light one fleck of foam gives, own being its fixed share. Behind the front the light tears into soft patches, drawn out along the
// beach: the holes open as it sinks, and the last patches go out one after the other. The pattern belongs to the water, so every spot fades once.
float torn(float glow,float fresh,vec2 home,float quiet,float own){
  float n=.58*noise(home*vec2(12.,30.)+3.)+.42*noise(home*vec2(27.,63.)+8.),left=min(glow+fresh,1.),hole=mix(.60,.14,smoothstep(.01,.78,left));
  float trail=.95*pow(glow*cells(home),.48)*(.45+.55*smoothstep(hole,hole+.36,n))*smoothstep(hole-.16,hole+.14,n),front=.96*smoothstep(.08,.88,fresh)*(.60+.40*cells(home));
  return (trail+front)*(1.-.45*quiet*(1.-.5*glow))*(.80+.40*own); }
vec3 seaColour(float z,float light){
  vec3 c=mix(vec3(.835,.940,.912),vec3(.660,.880,.872),smoothstep(0.,.20,z));
  c=mix(c,vec3(.545,.818,.848),smoothstep(.16,.52,z));
  c=mix(c,vec3(.480,.748,.835),smoothstep(.48,1.0,z));
  c=mix(c,vec3(.800,.942,.930),clamp(light,0.,1.)*.46);
  return mix(c,vec3(.375,.665,.770),clamp(-light,0.,1.)*.42); }
`;

const flatVertex = `attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;

const groundFragment = field + `varying vec2 v; void main(){
  vec2 p=vec2(uView.x+(v.x*.5+.5)*uView.y,.5-v.y*.5); Sea f=field(p,0.); float s=shore(p),inland=-f.x;
  vec3 sand=mix(vec3(.952,.918,.848),vec3(.925,.876,.788),fbm(p*2.2));
  vec2 w=p+.10*vec2(fbm(p*2.6+2.),fbm(p*2.6+8.));                                  // ripples the wind left
  sand+=.011*sin(dot(w,vec2(.30,.95))*92.)*smoothstep(.34,.68,noise(p*3.1+5.))*smoothstep(.26,.36,inland);
  // The berm: sand the waves have piled up at the top of their reach, lit on one side.
  float berm=inland-.245-.030*sin(s*5.+1.)-.03*noise(vec2(s*3.,1.)); sand+=.020*exp(-sq(berm/.022))-.026*exp(-sq((berm+.045)/.030));
  vec3 soaked=vec3(.815,.752,.655); sand=mix(sand,soaked,f.wet*.72);
  sand=mix(sand,vec3(.800,.850,.840),.42*smoothstep(.80,1.,f.wet));                // the film left behind mirrors the sky
  vec3 sea;
  if(uNight<.5){
    float rough=gust(p)*smoothstep(.20,.60,f.depth);
    sea=seaColour(f.depth,f.light)*(1.-vec3(.075,.045,.030)*rough);
    sea=mix(sea,vec3(.600,.925,.860),.40*smoothstep(.05,.24,f.height)*(1.-f.white));     // sun through the thin top of a wave
    sea=mix(sea,vec3(.790,.930,.940),.34*smoothstep(.02,.15,f.height)*smoothstep(.5,.8,f.x)*(1.-f.white));   // a swell shows from far out
    sea=mix(sea,mix(soaked,sea,.36),(1.-smoothstep(.0,.13,f.depth))*.66);            // a thin sheet lets the sand show
    float carries=smoothstep(.45,1.2,abs(f.speed))*(1.-smoothstep(.12,.40,f.depth));
    sea=mix(sea,vec3(.845,.805,.715),.40*carries*smoothstep(.35,.75,noise(vec2(f.home.x*26.,f.x*7.))));  // sand stirred up and carried
    float shallow=smoothstep(.03,.10,f.depth)*(1.-smoothstep(.40,.90,f.depth));
    vec2 net=p*vec2(21.,27.)+1.5*vec2(fbm(p*9.+uTime*.06),fbm(p*9.+3.-uTime*.05))+f.slope*.22*SEA;
    sea+=vec3(.036,.038,.030)*shallow*(1.-smoothstep(0.,.34,lace(net)))*(.35+.95*noise(p*6.+uTime*.07));               // light the waves focus on the sea floor
    sea=mix(sea,vec3(.945,.978,.974),.80*f.white);
  } else {
    float quiet=calm(p),lit=torn(f.glow,f.fresh,f.home,quiet,.5)*(.12+.45*f.white);   // the grains on top carry the picture
    sea=mix(nightSand(soaked),nightSea(f.depth,f.light),.35+.65*smoothstep(.0,.13,f.depth));
    sea=mix(sea,vec3(.060,.118,.182),.40*f.white*(1.-.6*quiet));                   // foam that has gone out
    float seen=lit*(.45+.55*smoothstep(.0,.10,f.depth)); sea=mix(sea,flame(seen,quiet),smoothstep(.01,.42,seen));
    // The smooth water just ahead of a front mirrors it, in short broken streaks.
    if(f.x>.02){ float ahead=0.; for(int n=1;n<4;n++){ float x=f.x+.030*float(n); ahead=max(ahead,glowing(x+look(uWater,s,x).x,later(s,x)).y*(1.15-.27*float(n))); }
      vec2 w=vec2(dot(p-uShore,ALONG),dot(p-uShore,SEA)); float streak=smoothstep(.55,.74,.60*noise(vec2(w.x*15.+uTime*.05,w.y*120.+uTime*.25))+.40*noise(vec2(w.x*37.+4.,w.y*150.-uTime*.18)));
      sea=mix(sea,vec3(.170,.520,.760),.62*streak*smoothstep(.10,.75,ahead)*(1.-smoothstep(.0,.30,f.white+f.fresh*2.))*smoothstep(.04,.12,f.depth)*(1.-.5*quiet)); }
    sand=nightSand(sand); sand=mix(sand,vec3(.050,.150,.330),.34*smoothstep(.80,1.,f.wet)+.50*min(lit*1.4,1.)*smoothstep(.55,1.,f.wet));   // the wet edge mirrors the blue
  }
  gl_FragColor=vec4(mix(sand,sea,f.water),1.); }`;

const copyFragment = `precision mediump float; varying vec2 v; uniform sampler2D uImage; void main(){ gl_FragColor=texture2D(uImage,v*.5+.5); }`;

// Every dot is one thing for good, a grain of sand or a fleck of water, and only ever fades: nothing
// switches or jumps between two frames.
const dotVertex = field + `attribute vec2 a; attribute vec3 r; uniform float uDpr,uStep; varying vec4 c; varying float glint;
// Dots start past the edges, because waves carry them in. One that is still out there has only its place worked out.
bool away(vec2 p){ return p.y<-.06||p.y>1.06||p.x<uView.x-.06||p.x>uView.x+uView.y+.06; }
void main(){
  gl_Position=vec4(9.,9.,0.,1.); gl_PointSize=1.; c=vec4(0.);
  float s=shore(a),d=offshore(a),rest=d-bend(s,d); glint=0.;
  float grain=step(r.y,smoothstep(.16,-.04,rest)*(.35+.55*step(rest,0.))),own=fract(r.y*37.7),size=0.; vec2 p=a; vec4 col=vec4(0.);
  if(grain>.5||rest<0.){
    if(away(a)) return;
    Sea f=field(a,1.); float dry=1.-f.water;
    vec3 tone=r.x<.55?vec3(.800,.720,.600):r.x<.85?vec3(.770,.660,.530):vec3(.985,.965,.920);
    col=vec4(tone,dry*step(r.z,.50)*(.26+.30*r.x)); size=uStep*(.26+.36*own);
    col=mix(col,vec4(.96,.98,.975,.75*dry),smoothstep(.12,.40,f.foam*(.5+own))*dry);         // the line of foam a wave leaves
    // Broken shell along the highest tide.
    float line=-rest-.285-.030*sin(s*5.+1.)-.05*noise(vec2(s*3.,1.));
    if(r.x>.80&&own>.45){ col=mix(col,vec4(mix(vec3(.965,.900,.870),vec3(.660,.560,.480),step(.8,own)),.8),exp(-sq(line/.014))); size*=1.+1.2*exp(-sq(line/.014)); }
    // Mica: a few grains catch the sun, more of them where a wave has just left.
    if(r.z>.900&&uNight<.5){
      float turn=.5+.5*sin(uTime*(.45+.55*r.x)+6.283*own),lit=pow(turn,5.)*smoothstep(0.,.02,(r.z-.935)+.045*f.wet)*dry;
      glint=2.; col=vec4(mix(vec3(1.,.995,.96),vec3(1.,.86,.52),step(.62,r.x)),lit); size=uStep*(2.4+3.6*own*own)*(.55+.45*turn);
    }
    if(uNight>.5) col=vec4(mix(vec3(.040,.062,.104),vec3(.220,.280,.360),r.x),col.a*(1.-.8*f.wet));
    if(uNight>.5){ float quiet=calm(p); col=mix(col,vec4(foamed(torn(f.glow,f.fresh,f.home,quiet,own),quiet),.75*dry),smoothstep(.12,.40,f.foam*(.5+own))*dry); }
  } else {
    // A fleck is carried by its water: in and out with the waves, up the sand and back, and round by the eddies.
    vec4 go=vec4(0.); for(int n=0;n<2;n++)go=place(uCarried,across(rest),uTime-later(s,rest+go.x));
    vec2 at=vec2(s-.0060*blown(),rest),turn=eddy(at,1.,.27,.62); turn+=eddy(at+turn,1.,.115,.45);
    p=a+SEA*(go.x+turn.y)+ALONG*(slant()*go.y+turn.x);
    float s1=shore(p),d1=offshore(p); p+=SEA*(rest+go.x+turn.y-(d1-bend(s1,d1)));
    if(away(p)) return;
    Sea f=field(p,1.); float puff=uNight>.5?0.:gust(p)*smoothstep(.20,.60,f.depth);
    vec2 w=p-uShore; float veer=.38*wind(); w=mat2(cos(veer),sin(veer),-sin(veer),cos(veer))*w;      // ripples lie across the wind
    float ripple=noise(vec2(dot(w,ALONG)*9.+uTime*.10,dot(w,SEA)*34.+uTime*.40)); 
    float bright=smoothstep(.42,.72,ripple+.22*f.light+.10*puff);
    if(uNight<.5){ vec3 sea=seaColour(f.depth,f.light)*(1.-vec3(.075,.045,.030)*puff); col=vec4(mix(sea*.955,mix(sea,vec3(1.),.30),bright),.55*smoothstep(.12,.34,f.depth)*(1.-smoothstep(.0,.25,f.foam))); }
    size=uStep*(.36+.40*ripple+.20*own);
    float white=smoothstep(.10+.45*r.z,.34+.45*r.z,f.white);
    col=mix(col,vec4(mix(vec3(.905,.955,.952),vec3(.985,.994,.990),f.white),.30+.55*f.white),white);
    size=mix(size,uStep*(.70+.95*f.white*(.55+.6*r.x)),white); col.a*=f.water;
    // Each sparkle is a small facet: it flashes when the swell and the ripples lean it into the sun.
    if(r.z>.905&&uNight<.5){
      float lean=-.55*clamp(f.slope,-1.6,1.6)+.50*sin(uTime*(.50+.40*r.x)+6.283*own)+(.50+.55*puff)*(ripple-.5)+.10*puff;
      float want=.50+1.05*(r.z-.905)/.095,flash=exp(-sq((lean-want)/.27));
      glint=1.; col=vec4(1.,.998,.965,flash*(1.-.8*white)*f.water*smoothstep(.02,.10,f.depth)); size=uStep*(2.2+3.8*r.x*r.x)*(.60+.40*flash);
    }
    if(uNight>.5){
      float quiet=calm(p),glow=f.glow; vec3 deep=nightSea(f.depth,f.light);
      col=vec4(mix(deep*.90,deep+vec3(.018,.034,.046),bright),.55*smoothstep(.12,.34,f.depth)*(1.-smoothstep(.0,.25,f.foam)));
      // The day's own foam: the same flecks, as big and as dense, lit by their water.
      col=mix(col,vec4(foamed(torn(glow,f.fresh,f.home,quiet,r.x),quiet),.30+.55*f.white),white);
      col.a*=f.water;
    }
  }
  c=col; gl_PointSize=size*uDpr; gl_Position=vec4((p.x-uView.x)/uView.y*2.-1.,1.-p.y*2.,0.,1.);
  if(uNight>.5&&c.a<.012) gl_Position=vec4(9.,9.,0.,1.);                           // nothing to see: leave it out
}`;

// The foam of a breaking front rides on it: thrown up at the front, tumbling over, then left behind.
// a: place along the beach, and which wave. r: the fleck's own numbers.
const riderVertex = field + `attribute vec2 a; attribute vec3 r; uniform float uDpr,uStep; varying vec4 c; varying float glint;
void main(){
  float q=fract(uTime/3.4+r.y),s=a.x,x=0.; glint=0.;                    // one pace for all, so neighbours move together
  vec4 f=vec4(0.); for(int n=0;n<3;n++){ f=place(uOwn,(a.y+.5)/WAVES,uTime-later(s,x)); x=f.x; }
  float clump=noise(vec2(s*22.,a.y*5.+uTime*.12)),patchy=noise(vec2(s*2.3,crest(x)*1.3));
  // Out in the water it falls behind the front; on the sand it is a thin line along the edge.
  float behind=.012*q+.075*f.y*q*q*mix(1.,.30,f.z)+(1.-f.z)*(.010*(r.x-.5)+.016*(clump-.5)-.004)+.003*f.z;
  float thrown=step(.86,r.x)*smoothstep(.45,.80,f.y)*(1.-f.z); behind=mix(behind,-(.020+.045*r.z)*sin(3.1416*min(q*1.25,1.))*patchy,thrown);
  float full=f.y*(.55+.55*clump)*mix(.25+1.30*patchy,1.,f.z),alpha=smoothstep(r.z*.80,r.z*.80+.20,full)*smoothstep(0.,.14,q)*(1.-q)*1.35;
  x+=behind; x+=bend(s,x); vec2 line=uShore+ALONG*(s-dot(uShore,ALONG)),p=line+SEA*x;
  for(int n=0;n<3;n++) p+=SEA*(x-offshore(p));
  c=vec4(mix(vec3(.915,.962,.960),vec3(.988,.996,.993),1.-q),min(alpha,1.)*.72);
  if(uNight>.5){ float quiet=calm(p),rest=x+look(uWater,s,x).x,own=r.x; vec2 lit=glowing(clamp(rest,FROM,FROM+WIDTH),later(s,x)); lit.x=max(lit.x,.42*f.y); lit.y=max(lit.y,.70*f.y*(1.-q)*(1.-f.z)); c.rgb=foamed(torn(lit.x,lit.y,vec2(s-.0060*blown(),rest),quiet,own),quiet); c.a*=.72; }
  gl_PointSize=uStep*(1.0+1.3*(1.-q)*(.5+.6*r.z))*uDpr*smoothstep(0.,.2,alpha+.05);
  gl_Position=vec4((p.x-uView.x)/uView.y*2.-1.,1.-p.y*2.,0.,1.);
}`;

// On water a sparkle is a short stroke along the crest; on sand, a point.
const dotFragment = `precision mediump float; varying vec4 c; varying float glint; void main(){ vec2 q=(gl_PointCoord-.5)*2.; float a;
  if(glint<.5) a=1.-smoothstep(.30,1.,length(q));
  else { if(glint<1.5) q=vec2(dot(q,vec2(.785,-.62)),dot(q,vec2(.62,.785))*1.8); float d=length(q);
    a=(1.-smoothstep(.04,.46,d))+.34*max(1.-d,0.)*max(1.-d,0.); }
  a=min(a,1.)*c.a; if(a<.01)discard; gl_FragColor=vec4(c.rgb*a,a); }`;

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

/** Every 16-bit float as a number. */
const widen = () => Float32Array.from({ length: 65536 }, (_, x) => (x & 0x8000 ? -1 : 1) * ((x >> 10) & 31 ? 2 ** (((x >> 10) & 31) - 15) * (1 + (x & 1023) / 1024) : 0));

/** The light in each stretch of water at night, by resting place, as the root of 0 to 1. It rises within a few tenths of a second where
 * the wave loses its energy, then stays with that water and only fades. The foam travels on with the front. */
async function glow({ carried, flow, water }: SurfTables, rest: () => Promise<void>) {
  const wide = widen();
  const dt = surfLoop / surfRows;
  const ramp = (from: number, to: number, value: number) => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
  const rise = 1 - Math.exp(-dt / 0.1);
  const [fade, recover, calms] = [lasting.start, 9, lasting.front].map((seconds) => Math.exp(-dt / seconds));
  const [start, peak, age, tired, before, struck] = Array.from({ length: 6 }, () => new Float64Array(surfColumns));
  const light = new Float32Array(surfColumns * surfRows);
  const fresh = new Float32Array(surfColumns * surfRows);
  // It starts 40 seconds early, so the end of the loop runs on into its beginning.
  for (let row = -Math.ceil(40 / dt); row < surfRows; row += 1) {
    if (row % 16 === 0) await rest();
    const line = ((row + surfRows) % surfRows) * surfColumns;
    for (let c = 0; c < surfColumns; c += 1) {
      const at = (line + c) * 4;
      const place = Math.min(surfColumns - 1.001, Math.max(0, c + ((wide[carried[at]] + wide[carried[at + 3]]) / surfWidth) * surfColumns));
      const near = (line + Math.floor(place)) * 4;
      const part = place % 1;
      const read = (table: Uint16Array, what: number) => wide[table[near + what]] * (1 - part) + wide[table[near + 4 + what]] * part;
      const foam = read(water, 1);
      const height = read(flow, 0);
      // The front: a jump in the water loses energy with its steepness and, far more, with its height. A swell that hasn't broken stays dark.
      const front = ramp(0.22, 2.4, Math.max(read(flow, 1), 0) * height) * Math.min(1, Math.max(0, height / 0.24)) ** 2;
      // Fresh foam is churning; old foam just lies there. A thin sheet rubs on the sand on its way up.
      const churn = foam > before[c] ? Math.min(1, 1.35 * foam) * (0.38 + 0.62 * ramp(0.04, 0.24, height)) : 0;
      const rub = 0.6 * foam * ramp(0.3, 1, -read(flow, 2)) * (1 - ramp(0.03, 0.14, read(water, 2)));
      // Water that shone a moment ago has a little less light left.
      const hit = Math.max(front, churn, rub) * (1 - 0.28 * tired[c]);
      start[c] = hit > start[c] ? start[c] + (hit - start[c]) * rise : start[c] * fade;
      struck[c] = hit > struck[c] ? struck[c] + (hit - struck[c]) * rise : struck[c] * calms;
      age[c] += dt;
      const now = peak[c] * Math.max(0, 1 - age[c] / (lasting.small + (lasting.big - lasting.small) * peak[c])) ** 1.5;
      if (hit > now) [peak[c], age[c]] = [now + (hit - now) * rise, 0];
      const long = hit > now ? peak[c] : now;
      tired[c] = Math.max(tired[c] * recover, long);
      before[c] = foam;
      light[line + c] = 0.25 * start[c] + 0.75 * long;
      fresh[line + c] = struck[c];
    }
  }
  // Smoothed over a fifth of a second and a hair's breadth of water, so nothing starts with a corner.
  const all = light.length;
  const table = new Uint8Array(all * 2);
  for (const [part, values] of [light, fresh].entries()) {
    for (let i = 0; i < all; i += 1) {
      if (i % (surfColumns * 32) === 0) await rest();
      const c = i % surfColumns;
      let sum = 0;
      for (let side = -1; side <= 1; side += 1) {
        const at = i + (c + side < 0 || c + side >= surfColumns ? 0 : side) + all;
        sum += (2 - Math.abs(side)) * (values[(at - 2 * surfColumns) % all] + values[(at + 2 * surfColumns) % all] + 4 * (values[(at - surfColumns) % all] + values[(at + surfColumns) % all]) + 6 * values[at % all]);
      }
      table[i * 2 + part] = 255 * Math.sqrt(sum / 64);
    }
  }
  return table;
}

/** How long solving the beach may hold the page before it lets go, in milliseconds. */
const slice = 8;
let solved: ReturnType<typeof solve> | null = null;

async function solve() {
  let since = performance.now();
  const rest = async () => {
    if (performance.now() - since < slice) return;
    await new Promise((done) => setTimeout(done, 0));
    since = performance.now();
  };
  const surf = await solveSurf(rest);
  return { ...surf, light: await glow(surf, rest) };
}

/** Prepares the waves on a canvas; null when the browser can't draw them, or only without a graphics chip. */
export async function createWaves(canvas: HTMLCanvasElement): Promise<Waves | null> {
  if (typeof WebGLRenderingContext === "undefined") return null;
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true, powerPreference: "low-power" });
  if (!gl) return null;
  // The tables hold 16-bit numbers, read between two points, by the dots too.
  const short = gl.getExtension("OES_texture_half_float");
  if (!short || !gl.getExtension("OES_texture_half_float_linear") || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 4) return null;
  const ground = build(gl, flatVertex, groundFragment);
  const copy = build(gl, flatVertex, copyFragment);
  const dots = build(gl, dotVertex, dotFragment);
  const riders = build(gl, riderVertex, dotFragment);
  const programs = [ground, copy, dots, riders];

  // Asking for a result blocks the page until the driver has compiled, so ask only once it's done.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (parallel) {
    while (!gl.isContextLost() && !programs.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((done) => setTimeout(done, 30));
    }
  }
  if (!programs.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))) return null;

  const surf = await (solved ??= solve());
  const tables = ([["uWater", surf.water, surfColumns], ["uFlow", surf.flow, surfColumns], ["uCarried", surf.carried, surfColumns], ["uOwn", surf.fronts, surfWaves]] as const).map(([name, numbers, width], unit) => {
    const table = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1 + unit);
    gl.bindTexture(gl.TEXTURE_2D, table);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, surfRows, 0, gl.RGBA, short.HALF_FLOAT_OES, numbers);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    for (const { program } of [ground, dots, riders]) {
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, name), unit + 1);
    }
    return table;
  });
  const light = gl.createTexture();
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, light);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, surfColumns, surfRows, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, surf.light);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  for (const { program } of [ground, dots, riders]) {
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, "uLight"), 5);
  }
  tables.push(light);
  gl.activeTexture(gl.TEXTURE0);

  const cover = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cover);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const cloud = gl.createBuffer();
  const crowd = gl.createBuffer();
  const image = gl.createTexture();
  const target = gl.createFramebuffer();
  let count = 0;
  let riding = 0;
  let step = 4;
  let ratio = 1;
  let shore: [number, number] = [0, 0];
  let view: [left: number, width: number] = [0, 1];
  let small: [width: number, height: number] = [1, 1];

  return {
    resize({ detail, height, pixelRatio, tall, width }) {
      ratio = pixelRatio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      shore = [shoreAt * (tall ? composedFor.tall : composedFor.wide), tall ? shoreDown.tall : shoreDown.wide];
      view = [shore[0] - shoreAt * (width / height), width / height];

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
      const margin = height * 0.16;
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

      // Crest foam: as many flecks as cover a band along the beach, for every wave.
      const along = [[view[0], 0], [view[0] + view[1], 0], [view[0], 1], [view[0] + view[1], 1]].map(([x, y]) => x * 0.785 - y * 0.62);
      const from = Math.min(...along) - 0.1;
      const length = Math.max(...along) + 0.1 - from;
      const each = detail > 0 ? Math.round((length * 0.07 * height * height) / (step * step)) : 0;
      const flecks = new Float32Array(each * surfWaves * 5);
      for (let fleck = 0; fleck < each * surfWaves; fleck += 1) flecks.set([from + random() * length, fleck % surfWaves, random(), random(), random()], fleck * 5);
      riding = each * surfWaves;
      gl.bindBuffer(gl.ARRAY_BUFFER, crowd);
      gl.bufferData(gl.ARRAY_BUFFER, flecks, gl.STATIC_DRAW);
    },

    draw(time, night) {
      const start = (next: Program) => {
        gl.useProgram(next.program);
        next.set("uTime", time);
        next.set("uNight", night ? 1 : 0);
        next.set("uShore", ...shore);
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
      gl.enableVertexAttribArray(1);
      for (const [kind, buffer, amount] of [[dots, cloud, count], [riders, crowd, riding]] as const) {
        start(kind);
        kind.set("uDpr", ratio);
        kind.set("uStep", step);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
        gl.drawArrays(gl.POINTS, 0, amount);
      }
    },

    dispose() {
      for (const { program } of programs) gl.deleteProgram(program);
      gl.deleteBuffer(cover);
      gl.deleteBuffer(cloud);
      gl.deleteBuffer(crowd);
      gl.deleteTexture(image);
      for (const table of tables) gl.deleteTexture(table);
      gl.deleteFramebuffer(target);
    },
  };
}
