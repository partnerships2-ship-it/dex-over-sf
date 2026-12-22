// Sky, haze, rolling fog bank and water. Every material in the game shares these uniforms.
import * as THREE from 'three';

const az = THREE.MathUtils.degToRad(222), el = THREE.MathUtils.degToRad(33);
export const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

function noiseTexture() {              // tiling fractal noise, two octave sets
  const n = 256, d = new Uint8Array(n * n * 4);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lattice = p => { const a = new Float32Array(p * p).map(rnd); return (x, y) => {
    const fx = x * p, fy = y * p, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a1, b1) => a[((b1 % p) + p) % p * p + ((a1 % p) + p) % p];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; }; };
  const chan = [0, 1].map(() => [4, 8, 16, 32, 64].map(lattice));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 2; c++) {
    let v = 0, a = .5, t = 0; for (const f of chan[c]) { v += a * f(x / n, y / n); t += a; a *= .55; }
    d[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, (v / t - .5) * 340 + 128)); d[(y * n + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export const shared = { uNoise: { value: noiseTexture() }, uTime: { value: 0 }, uSun: { value: SUN }, uFogBank: { value: 1 }, uStorm: { value: 0 } };

export const ATMOS = /* glsl */`
uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun; uniform float uFogBank, uStorm;
vec3 hazeColor(vec3 d){
  float s = max(dot(normalize(vec3(d.x,0.02,d.z)), normalize(vec3(uSun.x,0.,uSun.z))), 0.);
  return mix(mix(vec3(.50,.62,.76), vec3(.95,.86,.74), pow(s,3.)*.75), vec3(.155,.18,.205), uStorm);
}
vec3 skyColor(vec3 d){
  float y = max(d.y, 0.);
  vec3 c = mix(hazeColor(d), vec3(.13,.29,.58), 1.-exp(-y*3.4));
  c = mix(c, vec3(.07,.18,.42), smoothstep(.35,1.,y));
  float m = max(dot(d,uSun),0.);
  c += vec3(1.,.82,.58)*(pow(m,9.)*.16 + pow(m,90.)*.35);
  return mix(c, vec3(.105,.125,.15)*(1.25-.6*y), uStorm);
}
float bankMask(vec2 p){
  float a = 1.-smoothstep(.55,1.,length((p-vec2(-7400.,-700.))/vec2(3900.,2300.)));
  float b = 1.-smoothstep(.25,1.,length((p-vec2(-3700.,-1350.))/vec2(1500.,820.)));
  float c = (1.-smoothstep(.2,1.,length((p-vec2(-2100.,-1700.))/vec2(1700.,620.))))*.55;
  return clamp(max(max(a,b),c),0.,1.);
}
float bankDensity(vec3 p){
  float m = bankMask(p.xz); if(m<.01) return 0.;
  vec2 w = vec2(uTime*.0022,uTime*.0005);
  float n = texture2D(uNoise,p.xz/2900.-w).r*.55 + texture2D(uNoise,p.xz/900.-w*2.+p.y*.0006).g*.30 + texture2D(uNoise,p.xz/290.-w*4.+p.y*.002).r*.15;
  float top = 8.+118.*smoothstep(.2,.85,n)*m;
  return m*smoothstep(.30,.58,n*(.55+.45*m)+.10)*(1.-smoothstep(top*.55,top,p.y))*1.5;
}
vec3 applyAtmos(vec3 col, vec3 w){
  vec3 v = w-cameraPosition; float D = length(v); vec3 d = v/max(D,1e-3);
  float H=900., cy=max(cameraPosition.y,0.), dy=d.y;
  float e0=exp(-cy/H), od = (1.+uStorm*1.6)*(abs(dy)<1e-3 ? e0*D : e0*(1.-exp(-dy*D/H))*H/dy);
  float a = 1.-exp(-pow(max(od,0.)/17500.,1.15)); 
  col = mix(col, hazeColor(d)*.94, a);
  if(uFogBank>0.){                      // march through the low fog slab only
    float top=126., t0=0., t1=min(D,9000.);
    if(abs(dy)>1e-4){ float ta=(top-cameraPosition.y)/dy, tb=(-3.-cameraPosition.y)/dy; t0=max(t0,min(ta,tb)); t1=min(t1,max(ta,tb)); }
    else if(cameraPosition.y>top) t1=-1.;
    if(t1>t0){
      float L=t1-t0, st=L/12., j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), T=1.;
      vec3 lit=vec3(0.);
      for(int i=0;i<12;i++){
        vec3 p=cameraPosition+d*(t0+(float(i)+j)*st);
        float k=bankDensity(p); if(k>.003){
          float s=1.-exp(-k*min(st,420.)/70.); 
          vec3 fc=mix(vec3(.47,.54,.64),vec3(1.,.95,.89),smoothstep(5.,80.,p.y));
          lit+=T*s*fc; T*=1.-s; }
      }
      col=col*T+lit;
    }
  }
  return col;
}`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vAtW;\n#endif`;
C.fog_vertex = `#ifdef USE_FOG\n vAtW = cameraPosition + mvPosition.xyz * mat3( viewMatrix );\n#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vAtW;\n${ATMOS}\n#endif`;
C.fog_fragment = '';
C.opaque_fragment += `\n#ifdef USE_FOG\n gl_FragColor.rgb = applyAtmos( gl_FragColor.rgb, vAtW );\n#endif\n`;

// Give a built-in material the shared atmosphere, plus optional extra edits.
export function atmos(mat, key = 'plain', edit) {
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, shared); edit?.(sh); };
  mat.customProgramCacheKey = () => key; return mat;
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: shared, vertexShader: `
    varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vD; ${ATMOS}
    void main(){ vec3 d=normalize(vD), c=skyColor(d);
      if(d.y>.015){ vec2 p=d.xz/(d.y+.16)*.34+vec2(uTime*.0006,0.);
        float n=texture2D(uNoise,p*.55).r*.6+texture2D(uNoise,p*1.7+.3).g*.28+texture2D(uNoise,p*4.6).r*.12;
        float k=smoothstep(.54,.86,n)*smoothstep(.015,.2,d.y);
        float lit=.75+.25*texture2D(uNoise,p*1.7+uSun.xz*.03).g;
        k=mix(k*.62,smoothstep(.3,.75,n)*.85,uStorm); c=mix(c,mix(mix(vec3(.66,.72,.82),vec3(1.05,1.,.94),lit),mix(vec3(.05,.06,.075),vec3(.22,.24,.27),lit*n),uStorm),k); }
      float m=dot(d,uSun); c+=vec3(1.,.9,.72)*14.*smoothstep(.99985,.99994,m)*(1.-uStorm);
      c=applyAtmos(c,cameraPosition+d*(d.y<0.?min(9000.,cameraPosition.y/-d.y):9000.))*step(-.2,d.y)+c*step(d.y,-.2);
      if(d.y>0.) c=mix(c,skyColor(d),0.);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}

export function makeEnvironment(renderer) {   // reflections for glass, visor and metal
  const sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...shared, uFogBank: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vD; ${ATMOS} void main(){ vec3 d=normalize(vD); vec3 g=vec3(.17,.17,.16)*(1.+.5*texture2D(uNoise,d.xz*2.).r);
      gl_FragColor=vec4(d.y>0.?skyColor(d):mix(hazeColor(d)*.7,g,smoothstep(0.,-.18,d.y)),1.); }` })));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(sc, 0, .1, 100).texture; p.dispose(); return t;
}

export function makeWater(tex) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const m = new THREE.ShaderMaterial({ uniforms: { ...shared, uN: { value: tex } }, vertexShader: `
    varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; uniform sampler2D uN; ${ATMOS}
    void main(){
      vec3 v=vW-cameraPosition; float D=length(v); v/=D; vec2 p=vW.xz; float t=uTime;
      vec3 n=texture2D(uN,p/34.+vec2(t*.021,t*.013)).xyz+texture2D(uN,p/107.-vec2(t*.009,-t*.006)).xyz+texture2D(uN,p/520.+vec2(t*.0025,0.)).xyz+texture2D(uN,p/1900.-vec2(0.,t*.0008)).xyz;
      n=n*.5-1.; float flat_=mix(.55,.14,smoothstep(100.,5000.,D));
      vec3 N=normalize(vec3(n.x*flat_,1.,n.y*flat_));
      float F=.025+.975*pow(1.-max(dot(N,-v),0.),5.); F=min(F,.82);
      vec3 R=reflect(v,N); R.y=abs(R.y)+.02; R=normalize(R);
      float big=texture2D(uNoise,p/5200.+t*.0004).r;
      vec3 deep=mix(vec3(.012,.060,.072),vec3(.030,.105,.108),big);
      deep+=vec3(.02,.05,.045)*max(n.x+n.y,0.)*.5;
      vec3 c=mix(deep,skyColor(R)*.86,F);
      vec3 h=normalize(uSun-v); float sp=pow(max(dot(normalize(vec3(n.x*.42,1.,n.y*.42)),h),0.),420.);
      c+=vec3(1.,.84,.6)*(1.-uStorm)*sp*5.*smoothstep(12000.,500.,D);
      float cap=smoothstep(.72,.86,texture2D(uN,p/61.+t*.012).x*.6+texture2D(uNoise,p/900.).r*.42); c=mix(c,vec3(.75,.8,.82),cap*.35*smoothstep(2600.,200.,D));
      c=applyAtmos(c,vW); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const g = new THREE.PlaneGeometry(90000, 90000, 1, 1).rotateX(-Math.PI / 2);
  const w = new THREE.Mesh(g, m); w.frustumCulled = false; return w;
}
