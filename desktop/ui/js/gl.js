// Draws pictures and frames of videos with the graphics card. The photo editor, the film preview and the finished film
// all go through here, so what the person sees is what is saved.
import { lutOf } from './looks.js'

const HEAD = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 lin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
vec3 gam(vec3 c){ c = max(c, 0.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
float noise(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }
`
const VERTEX = `#version 300 es
in vec2 at; out vec2 uv; uniform float up;
void main(){ uv = at*.5+.5; gl_Position = vec4(at.x, at.y*up, 0, 1); }`

const BLUR = `uniform sampler2D src; uniform vec2 step_;
void main(){ vec4 s = texture(src, uv)*.1964; s += (texture(src, uv+step_*1.411)+texture(src, uv-step_*1.411))*.2969; s += (texture(src, uv+step_*3.294)+texture(src, uv-step_*3.294))*.0944; s += (texture(src, uv+step_*5.176)+texture(src, uv-step_*5.176))*.0105; o = s; }`

const GRADE = `uniform sampler2D src, soft, curve, mask; uniform sampler3D look;
uniform vec2 px; uniform vec3 wb, shade, lights; uniform float useMask, useCurve, lookOn, whole;
uniform float exposure, contrast, highlights, shadows, whites, blacks, vibrance, saturation, clarity, texture_, dehaze, sharpen, denoise, fade;
uniform vec3 mixer[8]; uniform float useMixer;
vec3 hsl(vec3 c){ float a=max(c.r,max(c.g,c.b)), b=min(c.r,min(c.g,c.b)), d=a-b, l=(a+b)*.5, h=0.;
 if(d>1e-5){ h = a==c.r ? mod((c.g-c.b)/d, 6.) : a==c.g ? (c.b-c.r)/d+2. : (c.r-c.g)/d+4.; }
 return vec3(h/6., d/max(1e-5, 1.-abs(2.*l-1.)), l); }
vec3 rgb(vec3 c){ vec3 p = abs(fract(c.x+vec3(0.,2./3.,1./3.))*6.-3.)-1.; return c.z+(clamp(p,0.,1.)-.5)*(1.-abs(2.*c.z-1.))*c.y; }
void main(){
 vec4 t = texture(src, uv); vec3 c = t.rgb, was = c;
 if(denoise > 0.){ vec3 s = c; float n = 1.; float k = mix(900., 60., denoise);
  for(int i=0;i<24;i++){ float a = float(i)*2.39996, r = sqrt(float(i)+.6)*.75; vec3 q = texture(src, uv+vec2(cos(a),sin(a))*r*px).rgb; vec3 d = q-c; float w = exp(-dot(d,d)*k); s += q*w; n += w; } c = s/n; }
 if(sharpen > 0. || texture_ != 0.){
  vec3 n1 = (texture(src,uv+vec2(px.x,0)).rgb+texture(src,uv-vec2(px.x,0)).rgb+texture(src,uv+vec2(0,px.y)).rgb+texture(src,uv-vec2(0,px.y)).rgb)*.25;
  vec2 w = px*3.; vec3 n2 = (texture(src,uv+w).rgb+texture(src,uv-w).rgb+texture(src,uv+vec2(w.x,-w.y)).rgb+texture(src,uv+vec2(-w.x,w.y)).rgb)*.25;
  float fine = luma(t.rgb-n1), wide = luma(t.rgb-n2);
  c += clamp(fine*sharpen*2.4, -.16, .16) + clamp(wide*texture_*.9, -.2, .2); }
 vec3 low = texture(soft, uv).rgb;
 if(dehaze != 0.){ float d = min(low.r, min(low.g, low.b)); float k = clamp(dehaze*d*.85, -.6, .75); c = (c-vec3(.93)*k)/(1.-k); low = (low-vec3(.93)*k)/(1.-k); }
 vec3 l = lin(max(c, 0.))*wb*exp2(exposure); c = gam(l); low = gam(lin(max(low, 0.))*wb*exp2(exposure));
 if(exposure > 0.) c = mix(c, 1.-exp(-c*1.6)*(1.-c*.2), smoothstep(.72, 1.4, c)*min(1., exposure));
 float m = luma(low), y;
 c += shadows*(1.-smoothstep(0., .62, m))*c*(1.15-clamp(c,0.,1.))*(shadows > 0. ? 1.5 : .85);
 c += highlights*smoothstep(.38, 1., m)*(highlights > 0. ? (1.-clamp(c,0.,1.))*.9 : clamp(c,0.,1.)*.36);
 c = (c-(-blacks*.13))/((1.-whites*.17)-(-blacks*.13));
 if(clarity != 0.){ y = luma(c); c += (y-m)*clarity*.75*(1.-pow(abs(2.*clamp(m,0.,1.)-1.), 3.)); }
 if(contrast != 0.){ vec3 x = clamp(c,0.,1.); vec3 s = contrast > 0. ? x*x*(3.-2.*x) : vec3(.5)+(x-.5)*.45; c = mix(c, mix(s, contrast > 0. ? smoothstep(.12,.88,x) : s, max(contrast,0.)*.45), abs(contrast)); }
 c = clamp(c, 0., 1.);
 if(useCurve > .5){ c = vec3(texture(curve, vec2(c.r*.99609+.00195,.5)).r, texture(curve, vec2(c.g*.99609+.00195,.5)).g, texture(curve, vec2(c.b*.99609+.00195,.5)).b); }
 if(useMixer > .5){ vec3 q = hsl(c); vec3 k = vec3(0.); float n = 0.; float at[8] = float[8](0.,.0833,.1667,.3333,.5,.6111,.75,.8611);
  for(int i=0;i<8;i++){ float d = abs(q.x-at[i]); d = min(d, 1.-d); float w = max(0., 1.-d/.11); w *= w; k += mixer[i]*w; n += w; } if(n > 0.) k /= max(n, .35);
  float g = smoothstep(.02,.18,q.y); q.x = fract(q.x+k.x*.085*g); q.y = clamp(q.y*(1.+k.y), 0., 1.); q.z = clamp(q.z+k.z*.28*g*(1.-abs(2.*q.z-1.)*.5), 0., 1.); c = rgb(q); }
 y = luma(c);
 float s = max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
 float skin = smoothstep(.0,.12,c.r-c.g)*smoothstep(.0,.08,c.g-c.b)*.5;
 c = mix(vec3(y), c, max(0., 1.+saturation+vibrance*(1.-s)*(1.-skin*step(0.,vibrance))));
 c += shade*(1.-smoothstep(0.,.65,y))*.5 + lights*smoothstep(.35,1.,y)*.5;
 c = mix(c, c*.80+.13, fade);
 c = clamp(c, 0., 1.);
 if(lookOn > 0.) c = mix(c, texture(look, c*(32./33.)+.5/33.).rgb, lookOn);
 if(useMask > .5) c = mix(was, c, texture(mask, uv).r);
 o = vec4(c, t.a);
}`

const PLACE = `uniform sampler2D src, soft, cut; uniform mat3 map; uniform vec2 size; uniform float useCut, vignette, grain, seed, ground, blurAmount, blurKind, alpha, key; uniform vec4 groundColor; uniform vec3 blurAt; uniform vec3 keyColor; uniform vec2 srcSize; uniform float blurTurn; uniform vec4 box;
vec4 taps(vec2 p, float r){ vec4 s = vec4(0.); float n = 0.; float turn = noise(gl_FragCoord.xy)*6.283; for(int i=0;i<40;i++){ float a = float(i)*2.39996+turn, q = sqrt((float(i)+.5)/40.)*r; vec4 t = textureLod(src, p+vec2(cos(a),sin(a))*q/srcSize, max(0., log2(r*.28))); float w = 1.+luma(t.rgb)*luma(t.rgb)*2.; s += t*w; n += w; } return s/n; }
void main(){
 vec3 q = map*vec3(uv, 1.); vec2 p = q.xy/q.z;
 if(p.x < box.x || p.y < box.y || p.x > box.z || p.y > box.w){ o = vec4(0.); return; }
 vec4 c = texture(src, p);
 float big = max(srcSize.x, srcSize.y);
 if(blurAmount > 0.){ vec2 d = (uv-blurAt.xy)*vec2(size.x/size.y, 1.); float f = blurKind < .5 ? length(d) : abs(dot(d, vec2(-sin(blurTurn), cos(blurTurn)))); float k = smoothstep(blurAt.z, blurAt.z*1.9+.02, f); if(k > .01) c = taps(p, k*blurAmount*big*.018); }
 if(useCut > .5){ float a = texture(cut, p).r; vec4 g = ground < .5 ? vec4(0.) : ground < 1.5 ? groundColor : taps(p, big*.02*max(.2, groundColor.a)); if(ground > 1.5) g.a = 1.; o = vec4(mix(g.rgb*g.a, c.rgb*c.a, a), mix(g.a, c.a, a)); if(o.a > 0.) o.rgb /= o.a; c = o; }
 if(key > 0.){ vec2 a = vec2(dot(c.rgb,vec3(-.169,-.331,.5)), dot(c.rgb,vec3(.5,-.419,-.081))), b = vec2(dot(keyColor,vec3(-.169,-.331,.5)), dot(keyColor,vec3(.5,-.419,-.081))); float d = distance(a,b); c.a *= smoothstep(key*.42, key*.42+.09, d); float sp = max(0., 1.-smoothstep(key*.42, key*.42+.25, d)); c.rgb = mix(c.rgb, vec3(luma(c.rgb)), sp*.7); }
 if(vignette != 0.){ vec2 d = (uv-.5)*vec2(min(1.,size.x/size.y*1.15), min(1.,size.y/size.x*1.15)); float v = smoothstep(.25, .85, length(d)*1.25); c.rgb = vignette < 0. ? c.rgb*(1.+vignette*v*.95) : mix(c.rgb, vec3(1.), vignette*v*.9); }
 if(grain > 0.){ float cell = max(1., max(size.x,size.y)/1500.); float n = noise(floor(gl_FragCoord.xy/cell)+seed)-.5; c.rgb += n*grain*.32*(1.-abs(2.*luma(c.rgb)-1.)*.6); }
 c.a *= alpha; o = vec4(clamp(c.rgb,0.,1.)*c.a, c.a);
}`

/** Two finished pictures become one while a film goes from one clip to the next. */
const CHANGE = `uniform sampler2D src, next; uniform float at, kind; uniform vec2 size;
vec4 A(vec2 p){ return p.x<0.||p.y<0.||p.x>1.||p.y>1. ? vec4(0,0,0,1) : texture(src,p); } vec4 B(vec2 p){ return p.x<0.||p.y<0.||p.x>1.||p.y>1. ? vec4(0,0,0,1) : texture(next,p); }
vec4 C(vec2 p, float t){ return t<.5 ? A(p) : B(p); }
void main(){ float t = at, e = t*t*(3.-2.*t); vec2 p = uv; int k = int(kind+.5);
 if(k==0) o = mix(A(p),B(p),t);
 else if(k==1) o = t<.5 ? A(p)*(1.-t*2.)+vec4(0,0,0,t*2.) : B(p)*(t*2.-1.)+vec4(0,0,0,2.-t*2.);
 else if(k==2) o = t<.5 ? mix(A(p),vec4(1),t*2.) : mix(vec4(1),B(p),t*2.-1.);
 else if(k==3) o = p.x < 1.-e ? A(p+vec2(e,0)) : B(p-vec2(1.-e,0));
 else if(k==4) o = p.x > e ? A(p-vec2(e,0)) : B(p+vec2(1.-e,0));
 else if(k==5) o = p.y > e ? A(p-vec2(0,e)) : B(p+vec2(0,1.-e));
 else if(k==6) o = mix(B(p),A(p),smoothstep(e*1.1-.1, e*1.1, p.x));
 else if(k==7){ float r = length((p-.5)*vec2(size.x/size.y,1.)), m = length(vec2(size.x/size.y,1.))*.5; o = mix(B(p),A(p),smoothstep(e*m*1.06-.03*m, e*m*1.06, r)); }
 else if(k==8){ o = mix(A((p-.5)/(1.+e*1.6)+.5), B((p-.5)*(1.45-.45*e)+.5), smoothstep(.25,.75,t)); }
 else if(k==9){ float r = sin(t*3.14159)*.035; vec4 s = vec4(0); for(int i=0;i<24;i++){ float a=float(i)*2.39996, q=sqrt((float(i)+.5)/24.)*r; vec2 d=vec2(cos(a)*size.y/size.x,sin(a))*q; s += mix(A(p+d),B(p+d),t); } o = s/24.; }
 else if(k==10){ float n = mix(400., 14., sin(t*3.14159)); vec2 g = vec2(n*size.x/size.y, n); p = (floor(p*g)+.5)/g; o = mix(A(p),B(p),step(.5,t)); }
 else if(k==11){ float a = atan(p.x-.5, p.y-.5)/6.28318+.5; o = mix(B(p),A(p),smoothstep(e*1.02-.02,e*1.02,a)); }
 else if(k==12) o = p.y < 1.-e ? A(p+vec2(0,e)) : B(p-vec2(0,1.-e));
 else if(k==13){ float d = abs(p.x-.5); o = d < e*.5 ? B(p) : p.x < .5 ? A(p+vec2(e*.5,0)) : A(p-vec2(e*.5,0)); }
 else if(k==14) o = mix(B(p),A(p),smoothstep(e*1.2-.2, e*1.2, (p.x+p.y)*.5));
 else if(k==15){ vec2 r = vec2(size.x/size.y,1.), c = (p-.5)*r; float f = t<.5 ? t*2. : (1.-t)*2., a = f*1.5708*(t<.5 ? 1. : -1.); c = mat2(cos(a),-sin(a),sin(a),cos(a))*c*(1.+f*1.5); o = C(c/r+.5, t); }
 else if(k==16) o = fract(p.y*8.) < e ? B(p) : A(p);
 else if(k==17){ float l = 1.-abs(t-.5)*2.; vec4 s = vec4(0); for(int i=0;i<12;i++) s += C(.5+(p-.5)*(1.-float(i)*.022*l), t); o = mix(s/12., vec4(1), l*l*.85); }
 else if(k==18){ float g = sin(t*3.14159), r = fract(sin(floor(p.y*28.)*91.7+floor(t*14.)*13.1)*43758.5); vec2 q = p+vec2((r-.5)*.16*g*step(.55,r+g*.3),0); float d = .014*g; o = vec4(C(q+vec2(d,0),t).r, C(q,t).g, C(q-vec2(d,0),t).b, 1.); }
 else { vec2 d = p-.5; float r = length(d*vec2(size.x/size.y,1.)), w = sin(r*42.-t*18.)*.022*sin(t*3.14159); vec2 q = p+d/max(length(d),.001)*w; o = mix(A(q),B(q),smoothstep(.3,.7,t)); }
}`
const PLAIN = `uniform sampler2D src; uniform float alpha; void main(){ o = texture(src, uv)*alpha; }`

export const FLAT = { exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temp: 0, tint: 0, vibrance: 0, saturation: 0, clarity: 0, texture: 0, dehaze: 0, sharpen: 0, denoise: 0, fade: 0 }
export const isFlat = a => !a || Object.keys(FLAT).every(k => !a[k])

const same = p => p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 1 && p[1][1] === 1
export const flatCurve = c => !c || ['all', 'r', 'g', 'b'].every(k => !c[k] || same(c[k]))
/** A smooth line through points that never swings past them (Fritsch and Carlson). */
export function curveAt(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]), n = p.length
  const d = [], m = []
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]))
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue } const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i] } }
  return x => {
    if (x <= p[0][0]) return p[0][1]
    if (x >= p[n - 1][0]) return p[n - 1][1]
    let i = 0
    while (x > p[i + 1][0]) i++
    const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, t2 = t * t, t3 = t2 * t
    return Math.min(1, Math.max(0, (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * w * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * w * m[i + 1]))
  }
}
const wheel = (hue, amount) => { const f = n => { const k = (n + hue / 30) % 12; return .5 - .5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }; const c = [f(0), f(8), f(4)], y = c[0] * .2126 + c[1] * .7152 + c[2] * .0722; return c.map(v => (v - y) * amount) }

export class Painter {
  constructor(canvas = document.createElement('canvas')) {
    this.canvas = canvas
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('WebGL 2')
    this.most = Math.min(16384, gl.getParameter(gl.MAX_TEXTURE_SIZE))
    this.setup()
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true })
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.lost = false; this.onrestored?.() })
  }
  setup() {
    const gl = this.gl
    this.programs = {}
    this.looks = new Map()
    this.targets = {}
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.white = this.texture()
    this.fill(this.white, new Uint8Array([255, 255, 255, 255]), 1, 1)
  }
  program(name, code) {
    const gl = this.gl
    if (this.programs[name]) return this.programs[name]
    const p = gl.createProgram()
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + code]]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, text); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + gl.getShaderInfoLog(s))
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'at')
    gl.linkProgram(p)
    const at = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i); at[u.name.replace('[0]', '')] = [gl.getUniformLocation(p, u.name), u.type] }
    return this.programs[name] = { p, at }
  }
  /** Runs a program over the whole target. Textures and numbers are given by name. */
  run(name, code, target, w, h, values) {
    const gl = this.gl, { p, at } = this.program(name, code)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame || null)
    gl.viewport(0, 0, w, h)
    gl.useProgram(p)
    let unit = 0
    // Pictures are kept with their first row at the bottom, and only what goes to the screen is turned over.
    for (const [k, v] of Object.entries({ up: target ? 1 : -1, ...values })) {
      const [place, type] = at[k] || []
      if (!place) continue
      if (type === gl.SAMPLER_2D || type === gl.SAMPLER_3D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(place, unit++) }
      else if (type === gl.FLOAT) gl.uniform1f(place, v)
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(place, v)
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(place, v)
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(place, v)
      else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(place, false, v)
    }
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  texture(small) {
    const gl = this.gl, t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    return t
  }
  /** Puts a picture, video, canvas or plain bytes into a texture. */
  fill(texture, source, w, h, small) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, texture)
    if (source instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source)
    if (small) gl.generateMipmap(gl.TEXTURE_2D)
  }
  /** A place to draw into that keeps its size until another one is asked for. */
  target(name, w, h) {
    const gl = this.gl, old = this.targets[name]
    if (old?.w === w && old.h === h) return old
    if (old) { gl.deleteTexture(old.texture); gl.deleteFramebuffer(old.frame) }
    const texture = this.texture(true), frame = gl.createFramebuffer()
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    return this.targets[name] = { texture, frame, w, h }
  }
  mips(target) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, target.texture); gl.generateMipmap(gl.TEXTURE_2D) }
  look(id) {
    const cube = lutOf(id)
    if (!cube) return null
    if (this.looks.has(id)) return this.looks.get(id)
    const gl = this.gl, t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_3D, t)
    for (const k of ['S', 'T', 'R']) gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_WRAP_' + k], gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 33, 33, 33, 0, gl.RGBA, gl.UNSIGNED_BYTE, cube)
    this.looks.set(id, t)
    return t
  }
  forgetLook(id) { this.looks.delete(id) }
  curves(c) {
    const text = JSON.stringify(c)
    if (this.curveText !== text) {
      const line = k => c[k] ? curveAt(c[k]) : x => x, all = line('all'), d = new Uint8Array(1024)
      ;['r', 'g', 'b'].forEach((k, n) => { const f = line(k); for (let i = 0; i < 256; i++) d[i * 4 + n] = Math.round(f(all(i / 255)) * 255) })
      this.curveTexture ||= this.texture()
      this.fill(this.curveTexture, d, 256, 1)
      this.curveText = text
    }
    return this.curveTexture
  }
  /** Colours and light. Gives back a target of the same size, or the source when there is nothing to do. */
  grade(source, w, h, { adj, curve, mixer, split, look, scale = 1 }, name = 'graded', mask) {
    const lookTexture = look?.id && look.amount > 0 && this.look(look.id)
    const flat = isFlat(adj) && flatCurve(curve) && !mixer?.some(m => m.some(Boolean)) && !(split?.shade || split?.light) && !lookTexture
    if (flat) return null
    const a = { ...FLAT, ...adj }, p = k => a[k] / 100
    let soft = this.white
    if (a.highlights || a.shadows || a.clarity || a.dehaze) {
      // A small and very soft copy tells what is a bright or dark area.
      const f = Math.min(1, 320 / Math.max(w, h)), sw = Math.max(1, Math.round(w * f)), sh = Math.max(1, Math.round(h * f))
      const one = this.target('softA', sw, sh), two = this.target('softB', sw, sh)
      this.run('blur', BLUR, one, sw, sh, { src: source, step_: [1.6 / sw, 0] })
      this.run('blur', BLUR, two, sw, sh, { src: one.texture, step_: [0, 1.6 / sh] })
      soft = two.texture
    }
    const out = this.target(name, w, h), t = p('temp'), g = p('tint')
    this.run('grade', GRADE, out, w, h, {
      src: source, soft, curve: flatCurve(curve) ? this.white : this.curves(curve), useCurve: flatCurve(curve) ? 0 : 1, mask: mask || this.white, useMask: mask ? 1 : 0,
      look: lookTexture || this.look('none'), lookOn: lookTexture ? look.amount / 100 : 0, px: [scale / w, scale / h],
      wb: [2 ** (t * .55 + g * .16), 2 ** (-g * .34), 2 ** (-t * .62 + g * .16)],
      exposure: p('exposure') * 2.5, contrast: p('contrast') * .9, highlights: p('highlights'), shadows: p('shadows'), whites: p('whites'), blacks: p('blacks'), vibrance: p('vibrance'), saturation: p('saturation'), clarity: p('clarity'), texture_: p('texture') * 1.6, dehaze: p('dehaze'), sharpen: p('sharpen') * 1.6, denoise: p('denoise'), fade: p('fade'),
      shade: wheel(split?.shadeHue || 0, (split?.shade || 0) / 100), lights: wheel(split?.lightHue || 0, (split?.light || 0) / 100),
      useMixer: mixer?.some(m => m.some(Boolean)) ? 1 : 0, mixer: (mixer || Array(8).fill([0, 0, 0])).flat().map(v => v / 100),
    })
    return out
  }
  /** Brings a picture into its place, through a map from the output to the source. Without a target it goes to the screen. */
  place(texture, srcSize, map, w, h, { cut, ground = 0, groundColor = [0, 0, 0, 1], vignette = 0, grain = 0, seed = 0, blur, alpha = 1, key, keyColor = [0, 1, 0], box = [0, 0, 1, 1] } = {}, target = null, blend = null) {
    const gl = this.gl
    if (blend) { gl.enable(gl.BLEND); gl.blendFuncSeparate(...{ normal: [gl.ONE, gl.ONE_MINUS_SRC_ALPHA], screen: [gl.ONE, gl.ONE_MINUS_SRC_COLOR], add: [gl.ONE, gl.ONE], multiply: [gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA] }[blend] || [gl.ONE, gl.ONE_MINUS_SRC_ALPHA], gl.ONE, gl.ONE_MINUS_SRC_ALPHA) }
    this.run('place', PLACE, target, w, h, { src: texture, cut: cut || this.white, useCut: cut ? 1 : 0, map, size: [w, h], srcSize, ground, groundColor, vignette: vignette / 100, grain: grain / 100, seed, blurAmount: (blur?.amount || 0) / 100, blurKind: blur?.kind === 'line' ? 1 : 0, blurAt: blur ? [blur.x, blur.y, blur.size] : [.5, .5, .3], blurTurn: (blur?.turn || 0) * Math.PI / 180, alpha, key: key || 0, keyColor, box })
    gl.disable(gl.BLEND)
  }
  change(from, to, at, kind, w, h, target) { this.run('change', CHANGE, target, w, h, { src: from, next: to, at, kind, size: [w, h] }) }
  plain(texture, w, h, target = null, alpha = 1) { this.run('plain', PLAIN, target, w, h, { src: texture, alpha }) }
  clear(target, w, h, c = [0, 0, 0, 0]) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame || null); gl.viewport(0, 0, w, h); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT) }
  size(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h } }
  /** The pixels of a target, the upper row first. */
  read(target, w, h, into) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame || null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, into); return into }
  drop(...textures) { textures.forEach(t => t && this.gl.deleteTexture(t)) }
  end() { this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

// ---- Maps, as columns of three as the graphics card wants them ----
export const mat = (a, b, c, d, e, f, g, h, i) => [a, d, g, b, e, h, c, f, i]
export function times(...all) {
  return all.reduce((A, B) => { const r = []; for (let c = 0; c < 3; c++) for (let n = 0; n < 3; n++) r.push(A[n] * B[c * 3] + A[n + 3] * B[c * 3 + 1] + A[n + 6] * B[c * 3 + 2]); return r })
}
export const through = (m, x, y) => { const w = m[2] * x + m[5] * y + m[8]; return [(m[0] * x + m[3] * y + m[6]) / w, (m[1] * x + m[4] * y + m[7]) / w] }
export function inverse(m) {
  const [a, d, g, b, e, h, c, f, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C
  return [A / D, B / D, C / D, (c * h - b * i) / D, (a * i - c * g) / D, (b * g - a * h) / D, (b * f - c * e) / D, (c * d - a * f) / D, (a * e - b * d) / D]
}
