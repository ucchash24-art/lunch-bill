import * as THREE from 'three';

/** Procedural surfaces for the surfer. Patterns are drawn from the neutral-pose position, so they stay crisp at any distance and move with the body. */
const NOISE = `
float h31(vec3 p){ p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
/* fades detail that is finer than a pixel, so it never shimmers */
float keep(vec3 p, float freq){ vec3 w=fwidth(p)*freq; return clamp(1.6-1.8*max(w.x,max(w.y,w.z)),0.,1.); }
vec3 dent(vec3 N, vec3 P, float h){ vec3 a=dFdx(P),b=dFdy(P),r=cross(b,N),t=cross(N,a); float d=dot(a,r), hx=dFdx(h), hy=dFdy(h), la=.55*length(a), lb=.55*length(b); if(abs(hx)>la*2.||abs(hy)>lb*2.) hx=hy=0.; return normalize(abs(d)*N-sign(d)*(clamp(hx,-la,la)*r+clamp(hy,-lb,lb)*t)+1e-9*N); }`;
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
function patch(key: string, m: THREE.MeshPhysicalMaterial, uniforms: Record<string, THREE.IUniform>, head: string, colour: string, rough: string, normal: string, coat: string, light: string) {
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;${NOISE}\n${head}`).replace('#include <color_fragment>', `#include <color_fragment>\n${colour}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${coat}`).replace('#include <opaque_fragment>', `${light}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key; // patched shaders look alike to three, so name each one
  return m;
}
/** Matte neoprene: panels, glued seams, creases where the body bends, darker and shinier where it is wet */
export function suitMaterial(suit: THREE.Color, trim: THREE.Color) {
  return patch('suit', new THREE.MeshPhysicalMaterial({ roughness: 0.78, clearcoat: 0.5, clearcoatRoughness: 0.34 }), { uSuit: { value: suit }, uTrim: { value: trim } }, `uniform vec3 uSuit, uTrim;
float edge(float d){ float w = fwidth(d)+.0004; return smoothstep(-w,w,d); }
float seam(float d){ float w = fwidth(d)*.7+.0014; return 1.-smoothstep(w*.6,w*1.5,abs(d)); }`, `
  vec3 p = vRest; float az = abs(p.z), arm = dot(vec2(1.255-p.y, az-.175),vec2(.7071)), leg = .83-p.y;
  bool isArm = az>.2 && arm>.0 && p.y>.8; float line = 0., fold = 0.; vec3 c = uSuit;
  float n1 = vn(p*vec3(9.,9.,9.)), n2 = vn(p*vec3(31.,31.,31.)+7.);
  if(isArm){ float up = dot(vec2(p.y-1.255, az-.175),vec2(.7071)); c = mix(c, uTrim, edge(up-.006)*edge(.015-abs(p.x))*edge(.49-arm)); c = mix(c, uTrim, edge(arm-.553)); line += seam(arm-.3)*.6+seam(arm-.551)+seam(p.x+.03)*edge(-up);
    float g = arm*150.+n1*7.+up*30.; fold = (1.-abs(2.*fract(g/6.283)-1.))*(.25+exp(-pow((arm-.3)/.055,2.))*1.3+exp(-pow((arm-.02)/.07,2.))*.9+smoothstep(.42,.55,arm)*.7); }
  else if(p.y<.80){ float mid = az-(.085+leg*.175); c = mix(c, uTrim, edge(mid-.012)*edge(.013-abs(p.x+.002-leg*.03))*edge(.80-leg)); float pad = edge(.074-abs(leg-.45))*edge(p.x-.012); c = mix(c, uSuit*1.5+.012, pad); c = mix(c, uTrim, edge(leg-.845)); line += seam(abs(leg-.45)-.074)*edge(p.x-.012)+seam(leg-.843)+seam(p.x+.028)*edge(leg-.08);
    float back = smoothstep(.03,-.02,p.x), g = leg*135.+n1*8.+p.x*34.; fold = (1.-abs(2.*fract(g/6.283)-1.))*(.22+exp(-pow((leg-.45)/.06,2.))*(.35+1.3*back)*(1.-.6*pad)+exp(-pow((leg-.04)/.07,2.))*1.1+smoothstep(.72,.85,leg)*.8); }
  else { float yoke = p.y-(1.185+az*.42+p.x*.25); c = mix(c, uTrim, edge(yoke)*edge(1.352-p.y)); c = mix(c, uTrim, edge(.009-abs(az-.118-.10*pow(abs(p.y-1.02)*2.6,2.)))*edge(1.17-p.y)*edge(p.y-.84)); line += seam(yoke)+seam(p.y-1.352)+seam(p.y-.985-.12*p.x)*.8+step(p.x,0.)*seam(p.z)*edge(p.y-.98)*1.2+seam(p.y-1.436)*.8;
    float g = p.y*125.+n1*9.+az*26.; fold = (1.-abs(2.*fract(g/6.283)-1.))*(.16+exp(-pow((p.y-.99)/.075,2.))*.95+smoothstep(.1,.17,az)*smoothstep(1.05,1.2,p.y)*.7); }
  float wet = clamp(smoothstep(.95,.25,p.y)*.75+smoothstep(.45,.75,n1*.7+n2*.3)*.75,0.,1.);
  c *= mix(1.12,.62,wet)*(.9+.2*n2); c *= 1.-.24*(1.-smoothstep(0.,.8,fold))*(1.-n1*.4);
  diffuseColor.rgb = mix(c, c*.2, clamp(line,0.,1.));`,
  'roughnessFactor = mix(.7,.44,wet);', `float k1 = keep(vRest,60.), k2 = keep(vRest,900.);
  normal = dent(normal, -vViewPosition, (smoothstep(0.,1.3,fold)*.0062-clamp(line,0.,1.)*.0012)*k1+vn(vRest*900.)*.00016*k2);`,
  'material.clearcoat *= wet*wet;', 'float rim = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.); outgoingLight += rim*mix(vec3(.05,.07,.09),vec3(.06,.10,.14),wet);');
}
/** Light that enters skin leaks out warm just past the edge of shadow */
const LEAK = `
#if NUM_DIR_LIGHTS > 0
  float sl = dot(normal, directionalLights[0].direction); outgoingLight += directionalLights[0].color*diffuseColor.rgb*vec3(.075,.022,.011)*smoothstep(-.4,.05,sl)*smoothstep(.55,.05,sl);
#endif`;
export function skinMaterial(face: boolean, hair: THREE.Color) {
  return patch(face ? 'face' : 'skin', new THREE.MeshPhysicalMaterial({ color: '#876249', roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.25 }), { uHair: { value: hair } }, 'uniform vec3 uHair;', `
  vec3 p = vRest; float n1 = vn(p*38.), n2 = vn(p*130.), pore = vn(p*1500.); vec3 c = diffuseColor.rgb*(.86+.2*n1+.1*n2); float lip = 0.;
  ${face ? `float ax = abs(p.x), front = smoothstep(-.03,-.06,p.z);
  float flush = exp(-dot(vec2(ax-.043,p.y+.018),vec2(ax-.043,p.y+.018))*2600.)*.8+exp(-dot(p.xy-vec2(0.,-.02),p.xy-vec2(0.,-.02))*9000.)*.9+smoothstep(.074,.084,ax)*.8; c = mix(c, c*vec3(1.16,.72,.62), flush*front*.75+smoothstep(.074,.084,ax)*.35);
  vec2 q = vec2(ax/.0225, (p.y+.0565)/(p.y>-.0565?.0098*(1.-.55*pow(ax/.0225,2.)):.0115)); lip = smoothstep(1.05,.75,length(q))*smoothstep(-.07,-.076,p.z); c = mix(c, vec3(.36,.13,.105), lip*.72);
  c *= 1.-.82*smoothstep(.0016,.0004,abs(p.y+.0565+ax*ax*3.))*smoothstep(.0215,.018,ax)*smoothstep(-.07,-.076,p.z);
  vec2 e = vec2((ax-.0313)/.0128,(p.y-.0032)/.0052); float el = length(e); c *= 1.-front*.9*smoothstep(1.42,1.05,el)*smoothstep(-.35,.25,e.y)-front*.35*smoothstep(1.5,1.,el); c *= 1.-front*.16*smoothstep(2.6,1.,length(e*vec2(.8,1.)));
  float bt = clamp((ax-.0125)/.036,0.,1.), by = .0212+.0072*sin(bt*2.2)-.0035*bt, bw = .0043*(1.-.62*bt); float str = .55+.45*vn(vec3(ax*900.-p.y*700.,p.y*260.,1.)); c = mix(c, uHair*.45, front*smoothstep(bw,bw*.35,abs(p.y-by))*smoothstep(.0105,.0145,ax)*smoothstep(.0505,.043,ax)*str);
  float hl = length((p-vec3(0.,-.042,-.088))/vec3(.088,.103,.078))-1.; c = mix(c, uHair*.5, smoothstep(-.09,.02,hl+(vn(vec3(p.x*1100.,p.y*70.,p.z*70.))-.5)*.13+(vn(vec3(p.x*160.,2.,3.))-.5)*.08)*smoothstep(-.005,.03,p.y+max(0.,p.z)*.4));
  c *= 1.-.85*front*smoothstep(1.2,.6,length(vec2((ax-.0062)/.0034,(p.y+.0298)/.0021)));
  c *= 1.-.1*smoothstep(.45,.8,vn(p*240.))*front*smoothstep(-.045,.0,p.y);` : ''}
  float wet = smoothstep(.42,.7,n1*.65+n2*.35); diffuseColor.rgb = c*mix(1.,.86,wet);`,
  'roughnessFactor = mix(.62,.42,wet)-.14*lip;', 'normal = dent(normal, -vViewPosition, pore*.00011*keep(vRest,1500.)+n2*.0004*keep(vRest,130.));', 'material.clearcoat *= wet*.8+.35*lip;', LEAK);
}
/** Wet hair: streaks follow the comb direction, highlights break up along the strands */
export function hairMaterial(colour: THREE.Color, tail: boolean) {
  const m = patch(tail ? 'tail' : 'hair', new THREE.MeshPhysicalMaterial({ roughness: 0.5, side: THREE.DoubleSide, clearcoat: 0.5, clearcoatRoughness: 0.35, specularIntensity: 0.6 }), { uHair: { value: colour } }, 'uniform vec3 uHair; varying vec2 vStrand;', `
  float across = ${tail ? 'vStrand.x*9.' : 'atan(vRest.x,vRest.y-.026)*(10.+smoothstep(.02,.12,vRest.z)*-3.)'}, along = ${tail ? 'vStrand.y*2.' : 'vRest.z*16.'};
  float s1 = vn(vec3(across*4.,along,1.)), s2 = vn(vec3(across*13.,along*1.4,5.)), st = s1*.55+s2*.45; vec3 c = uHair*mix(.45,1.4,st*st); c = mix(c, c*vec3(1.35,1.2,.95)+.012, ${tail ? 'smoothstep(.2,1.,vStrand.y)' : 'smoothstep(.55,.85,s1)*.5'}); diffuseColor.rgb = c;`,
  'roughnessFactor = mix(.72,.4,st);', `float ks = clamp(1.4-fwidth(across)*7.,0.,1.); normal = dent(normal, -vViewPosition, (s1*.0016+s2*.0003)*ks);`, 'material.clearcoat *= smoothstep(.35,.75,st);', LEAK.replace('vec3(.075,.022,.011)', 'vec3(.12,.07,.035)'));
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.vertexShader = s.vertexShader.replace('varying vec3 vRest;', 'varying vec3 vRest; varying vec2 vStrand;').replace('vRest = position;', tail ? 'vRest = position; vStrand = uv;' : 'vRest = position; vStrand = vec2(0.);'); }; return m;
}
