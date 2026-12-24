/* The United States at night, drawn live. City positions and sizes: GeoNames (CC BY 4.0). Shapes: Natural Earth
   and US Census, public domain. Illustration only: nothing here is live search data. */
(function () {
  "use strict";
  var hero = document.getElementById("hero"), cv = document.getElementById("sky");
  if (!hero || !cv) { return; }
  var $ = function (i) { return document.getElementById(i); };
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var h1 = $("h1-place"), sel = $("state"), q = $("q"), labels = $("labels"), back = $("back"), live = $("say");
  var BASE = "/hero/", R = Math.PI / 180;
  var gl, P = {}, B = {}, T = {}, D = null, W = 0, H = 0, dpr = 1, ready = false, running = false, visible = true, failed = false;
  var chosen = -1, wantState = -1, t = 0, last = 0, slow = 0, frames = 0;

  /* ---------- small vector helpers ---------- */
  function dir(la, lo) { var c = Math.cos(la * R); return [c * Math.sin(lo * R), Math.sin(la * R), c * Math.cos(lo * R)]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function ease(k) { return k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------- shaders ---------- */
  var HEAD = "precision highp float;";
  var RIP = "uniform vec4 rip[6];uniform float ripA[6];" +
    "float ripple(vec3 n){float s=0.;for(int i=0;i<6;i++){float a=acos(clamp(dot(n,rip[i].xyz),-1.,1.));float w=.010+rip[i].w*.10;float d=(a-rip[i].w)/w;s+=ripA[i]*(exp(-d*d)+.22*exp(-a*a/(rip[i].w*rip[i].w*.6+.0004)));}return s;}";
  var CLOUD = "uniform sampler2D noise;uniform float time;" +
    "float cloud(vec3 n){vec2 p=vec2(atan(n.x,n.z)*.62,n.y*1.25);p.x+=time*.00045;vec2 w=TEX(noise,p*1.7+.3).xy-.5;" +
    "float a=TEX(noise,p*vec2(1.1,1.9)+w*.10).x*.5+TEX(noise,p*vec2(3.3,4.6)-w*.16).y*.32+TEX(noise,p*9.+w*.3).x*.18;return smoothstep(.55,.80,a);}";
  var VQ = "attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}";
  var FG = HEAD + "varying vec2 v;uniform vec3 ro,cr,cu,cf,sun,moon;uniform vec4 pr;uniform sampler2D land,glow,world;uniform vec4 focus;" + RIP +
    CLOUD.replace(/TEX/g, "texture2D") +
    "float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}" +
    "vec3 stars(vec3 d){vec3 c=vec3(0.);vec2 g=vec2(atan(d.x,d.z),asin(d.y))*62.;vec2 i=floor(g),f=fract(g)-.5;float h=hash(i);if(h>.90){vec2 o=vec2(hash(i+3.),hash(i+7.))-.5;float s=length(f-o*.7);float m=pow(hash(i+11.),7.);c+=mix(vec3(1.,.86,.7),vec3(.75,.86,1.),hash(i+5.))*(.10+m*1.1)*exp(-s*s*(900.-m*620.))*(.85+.15*sin(time*1.7+h*900.));}" +
    "float mw=TEX2(noise,g*.004).x;return c;}" +
    "vec3 air(float s){vec3 d=vec3(.16,.42,1.)*smoothstep(-.05,.30,s);float k=exp(-pow((s+.015)/.085,2.));return d+vec3(1.,.36,.10)*k*1.05+vec3(.55,.12,.32)*exp(-pow((s+.12)/.09,2.))*.45+vec3(.020,.075,.105);}" +
    "void main(){vec3 rd=normalize(cf+cr*(v.x-pr.x)*pr.z/pr.w+cu*(v.y-pr.y)/pr.w);" +
    "float b=dot(ro,rd),c=dot(ro,ro)-1.,h=b*b-c;vec3 col;" +
    "vec3 pc=ro-rd*b;float alt=length(pc)-1.;vec3 pn=normalize(pc);" +
    "if(h<0.||b>0.){col=stars(rd);" +
      "float s=dot(pn,sun);float a=exp(-max(alt,0.)/.0105),a2=exp(-max(alt,0.)/.045);vec3 ac=air(s);" +
      "col*=1.-a;col+=ac*(a*.95+a2*.16);" +
      "float ag=exp(-pow((alt-.0185)/.0026,2.));col+=vec3(.16,.42,.20)*ag*.20*smoothstep(.12,-.2,s);" +
    "}else{float d=-b-sqrt(max(h,0.));vec3 n=normalize(ro+rd*d);float la=asin(clamp(n.y,-1.,1.))/" + R + ",lo=atan(n.x,n.z)/" + R + ";" +
      "vec2 uv=vec2((lo+180.)/130.,(74.-la)/60.);float in1=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);" +
      "float L=texture2D(land,uv).r,G=texture2D(glow,uv).r*in1;float w0=texture2D(world,vec2((lo+180.)/360.,(90.-la)/180.)).r;" +
      "L=mix(w0*.62,L,in1);float m=smoothstep(.16,.34,L);float rel=(L-.62)*m;" +
      "float s=dot(n,sun);float day=smoothstep(-.03,.42,s),tw=exp(-pow((s-.02)/.10,2.)),ngt=smoothstep(.06,-.10,s);" +
      "float fr=1.-clamp(-dot(n,rd),0.,1.);" +
      /* daylight ground: greener east, drier west, pale north */
      "float n1=TEX2(noise,uv*vec2(9.,5.)).x-.5;float dry=smoothstep(-93.,-103.,lo+n1*16.)*smoothstep(52.,46.,la);" +
      "vec3 gd=mix(vec3(.13,.21,.10),vec3(.40,.29,.17),dry);gd=mix(gd,vec3(.60,.64,.68),smoothstep(44.,54.,la+n1*12.)*.75);gd*=1.+rel*2.6+n1*.35;" +
      "vec3 wd=mix(vec3(.015,.085,.19),vec3(.03,.20,.32),smoothstep(.0,.16,L)*(1.-m));" +
      "vec3 hs=normalize(sun-rd);float sp=pow(max(dot(n,hs),0.),60.);wd+=vec3(1.,.62,.30)*sp*.55;" +
      "vec3 dayc=mix(wd,gd,m)*(day*.95+tw*.20*vec3(1.35,.75,.55));" +
      /* night ground: moonlight, cool land, darker water, moon on the sea */
      "vec3 hm=normalize(moon-rd);float mo=max(dot(n,moon),0.);float gl2=pow(max(dot(n,hm),0.),26.);" +
      "vec3 gn=vec3(.020,.032,.066)*(1.+rel*3.4+n1*.25)*(.55+mo*.95);vec3 wn=vec3(.0045,.0100,.0270)*(.7+mo*.6)+vec3(.10,.15,.24)*gl2*.30;" +
      "float shore=smoothstep(.02,.16,L)*(1.-smoothstep(.2,.5,L));gn+=vec3(.012,.024,.045)*shore;" +
      "vec3 nc=mix(wn,gn,m);" +
      "float gg=G*G;nc+=mix(vec3(1.,.40,.10),vec3(1.,.66,.30),G)*(gg*.30+G*gg*.42)*(.5+.5*m);" +
      "col=dayc+nc*ngt;" +
      /* clouds */
      "float cl=cloud(n);cl*=.92-.55*m*ngt;vec3 cc=vec3(.80,.84,.90)*day*.85+vec3(1.,.46,.22)*tw*.50+(vec3(.030,.043,.078)*(.4+mo*1.1)+vec3(1.,.52,.2)*gg*.34)*ngt;col=mix(col,cc,cl*.72);" +
      /* ripples swell through towns, not across empty sea */
      "float r=ripple(n)*(1.-focus.w*.78)*(.25+.75*max(m,G));col+=vec3(1.,.70,.36)*r*(.030+.10*m+G*.95)*(.35+.65*ngt);" +
      "vec3 ac=air(s);float rim=pow(fr,4.2);col=mix(col,ac*.85,clamp(rim*.95,0.,.92));col+=ac*pow(fr,1.8)*.055;" +
      "float dim=focus.w*smoothstep(.10,.55,acos(clamp(dot(n,focus.xyz),-1.,1.)));col*=1.-dim*.45;" +
    "}" +
    "col=1.-exp(-col*1.85);col=pow(col,vec3(.90));col+=(hash(gl_FragCoord.xy+fract(time))-.5)/190.;gl_FragColor=vec4(col,1.);}";
  FG = FG.replace(/TEX2/g, "texture2D").replace("float mw=texture2D(noise,g*.004).x;", "");

  var VP = HEAD + "attribute vec3 p;attribute vec4 k;uniform vec3 ro,cr,cu,cf,sun;uniform vec4 pr;uniform vec3 sz;uniform float pick,halo,up;varying vec4 c;varying float soft;" + RIP +
    CLOUD.replace(/TEX/g, "texture2D") +
    "void main(){vec3 d=p-ro;float z=dot(d,cf);float vis=dot(p,-normalize(d));" +
    "vec2 s=vec2(dot(d,cr)*pr.w/pr.z,dot(d,cu)*pr.w)/z+pr.xy;gl_Position=vec4(s,0.,1.);" +
    "float sd=dot(p,sun);float on=smoothstep(.035,-.015,sd+(k.z-.5)*.07);" +
    "float me=step(abs(k.y-pick),.5),sl=step(-.5,pick);float r=ripple(p)*mix(1.,.16+.34*me,sl);" +
    "float m=k.x;float tw=.90+.10*sin(time*(1.5+k.z*3.)+k.z*400.);" +
    "float e=(.32+2.7*m*m)*tw*(1.+sl*(me*.95-(1.-me)*.60));e+=r*(.55+m*1.1);" +
    "float q=(1.15+8.*pow(m,2.6))*sz.x*(1.+min(r,1.6)*.55+me*sl*.30);" +
    "e*=on*smoothstep(.0,.22,vis)*(1.-.62*cloud(p));" +
    "float px=q*mix(1.,7.5,halo);float mn=1.35*sz.y;float f=min(1.,px/mn);px=max(px,mn);" +
    "gl_PointSize=vis<0.||e<.004?0.:px*up;if(vis<0.||e<.004)gl_Position=vec4(9.);" +
    "vec3 warm=mix(vec3(1.,.52,.18),vec3(1.,.74,.42),k.w),cool=vec3(.93,.95,1.);vec3 cc=mix(warm,cool,step(.86,k.z)*.75);cc=mix(cc,vec3(1.,.93,.80),min(r*.6+m*.35,.85));" +
    "c=vec4(cc,e*f*f*mix(1.,.085,halo));soft=halo;}";
  var FP = HEAD + "varying vec4 c;varying float soft;void main(){vec2 d=gl_PointCoord*2.-1.;float r=dot(d,d);if(r>1.)discard;float a=mix(exp(-r*4.2)*1.25,pow(1.-sqrt(r),2.4),soft);gl_FragColor=vec4(c.rgb*c.a*a,1.);}";

  var VL = HEAD + "attribute vec4 p;uniform vec3 ro,cr,cu,cf;uniform vec4 pr;uniform vec2 off;varying float t,vi;void main(){vec3 q=p.xyz*1.0004,d=q-ro;float z=dot(d,cf);vi=dot(p.xyz,-normalize(d));gl_Position=vec4(vec2(dot(d,cr)*pr.w/pr.z,dot(d,cu)*pr.w)/z+pr.xy+off,0.,1.);t=p.w;}";
  var FL = HEAD + "varying float t,vi;uniform vec4 col;uniform float head;void main(){float a=step(t,head)*smoothstep(0.,.2,vi);float tip=exp(-pow((head-t)*26.,2.))*step(head,1.02);gl_FragColor=vec4(col.rgb*(1.+tip*3.)*a*col.a,1.);}";

  function prog(v, f) {
    function sh(ty, s) { var o = gl.createShader(ty); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(o) || "shader"); } return o; }
    var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { throw new Error("link"); }
    var u = {}, a = {}, i, n;
    for (i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { n = gl.getActiveUniform(p, i).name; u[n.replace("[0]", "")] = gl.getUniformLocation(p, n); }
    for (i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
    return { p: p, u: u, a: a };
  }
  function buf(arr) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return b; }
  function tex(img, mip, rep) {
    var x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
    if (img.data) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, img.w, img.w, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data); }
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img); }
    var w = rep ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); var an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) { gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); } }
    return x;
  }
  /* tileable smooth noise for clouds and ground, made on the spot */
  function noiseTex() {
    var n = 256, d = new Uint8Array(n * n * 4), s = 11, i, c;
    function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    var acc = [new Float32Array(n * n), new Float32Array(n * n)];
    for (c = 0; c < 2; c++) {
      var amp = .5;
      for (var g = 6; g <= 96; g *= 2) {
        var lat = new Float32Array(g * g); for (i = 0; i < g * g; i++) { lat[i] = rnd(); }
        for (var y = 0; y < n; y++) {
          var fy = y / n * g, y0 = fy | 0, ky = fy - y0; ky = ky * ky * (3 - 2 * ky);
          for (var x = 0; x < n; x++) {
            var fx = x / n * g, x0 = fx | 0, kx = fx - x0; kx = kx * kx * (3 - 2 * kx);
            var a = lat[(y0 % g) * g + x0 % g], b = lat[(y0 % g) * g + (x0 + 1) % g], e = lat[((y0 + 1) % g) * g + x0 % g], f = lat[((y0 + 1) % g) * g + (x0 + 1) % g];
            acc[c][y * n + x] += amp * ((a + (b - a) * kx) * (1 - ky) + (e + (f - e) * kx) * ky);
          }
        }
        amp *= .55;
      }
    }
    for (i = 0; i < n * n; i++) { d[i * 4] = clamp((acc[0][i] / 1.03 - .5) * 1.55 + .5, 0, 1) * 255; d[i * 4 + 1] = clamp((acc[1][i] / 1.03 - .5) * 1.55 + .5, 0, 1) * 255; d[i * 4 + 3] = 255; }
    return { data: d, w: n };
  }

  /* ---------- geometry from the data files ---------- */
  function decode(raw, S) {
    var dv = new DataView(raw), n = raw.byteLength / 6, pos = [], k = [], i, seed = 5;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function add(lo, la, m, st) { var v = dir(la, lo); pos.push(v[0], v[1], v[2]); k.push(m, st, rnd(), rnd()); }
    var pop = [], cum = 0;
    for (i = 0; i < n; i++) {
      var lo = dv.getUint16(i * 6, true) / 65535 * 360 - 180, la = dv.getUint16(i * 6 + 2, true) / 65535 * 180 - 90, m = dv.getUint8(i * 6 + 4) / 255, st = dv.getUint8(i * 6 + 5);
      if (st === 255) { st = -9; m *= .86; }
      add(lo, la, m, st);
      if (i < 700 && st >= 0) { cum += Math.pow(10, 2.5 + m * 4.9); pop.push([cum, lo, la, st]); }
      /* bigger places break into a scatter of neighborhoods, so they read as cities up close */
      if (m > .46) {
        var c = Math.round(Math.pow((m - .40) * 9, 2) * 2.1), sp = .02 + Math.pow(m, 4) * .30;
        for (var j = 0; j < c; j++) { var a = rnd() * 6.283, r = Math.pow(rnd(), .72) * sp; add(lo + Math.cos(a) * r / Math.cos(la * R), la + Math.sin(a) * r, .10 + rnd() * rnd() * .30, st); }
      }
    }
    var lines = [], idx = [];
    S.st.forEach(function (s) {
      var from = lines.length / 4;
      s.a.forEach(function (poly) {
        poly.forEach(function (ring) {
          var pts = [];
          ring.forEach(function (ai) {
            var arc = S.arcs[ai < 0 ? ~ai : ai], x = 0, y = 0, o = arc.map(function (p) { x += p[0]; y += p[1]; return [x * S.q.s[0] + S.q.t[0], y * S.q.s[1] + S.q.t[1]]; });
            if (ai < 0) { o.reverse(); }
            pts = pts.concat(pts.length ? o.slice(1) : o);
          });
          for (var i = 1; i < pts.length; i++) {
            var A = dir(pts[i - 1][1], pts[i - 1][0]), Bv = dir(pts[i][1], pts[i][0]);
            lines.push(A[0], A[1], A[2], (i - 1) / pts.length, Bv[0], Bv[1], Bv[2], i / pts.length);
          }
          (s.r = s.r || []).push(pts);
        });
      });
      idx.push([from, lines.length / 4 - from]);
    });
    return { pos: new Float32Array(pos), k: new Float32Array(k), n: k.length / 4, big: Math.min(1500, n), pop: pop, cum: cum, lines: new Float32Array(lines), idx: idx, st: S.st };
  }

  /* ---------- camera ---------- */
  function home() {
    var a = W / H;
    /* wide: the country sits right of the headline. tall: it sits under it. */
    if (a < .8) { return { la: 37.5, lo: -96.5, d: .355 * 2.35 * Math.max(.62, a * 1.15) / a, p: 33, x: 0, y: H < 720 ? -.40 : -.32 }; }
    if (a < 1.25) { return { la: 37, lo: -96, d: 1.15, p: 34, x: .06, y: -.34 }; }
    return { la: 37.6, lo: -97.5, d: .90, p: 43, x: clamp(.34 + (a - 1.6) * .10, .22, .38), y: -.20 };
  }
  function stateCam(s) {
    var a = W / H, hm = home(), dd = clamp(s.s * R * (a < .8 ? 4.6 : 3.3), .11, 1.0);
    return { la: s.y, lo: s.x, d: dd, p: clamp(44 - dd * 12, 30, 42), x: hm.x, y: a < .8 ? -.27 : -.12 };
  }
  var cam = null, from = null, to = null, fly = 1, flyT = 2.6, drag = { x: 0, y: 0, vx: 0, vy: 0, on: false }, par = { x: 0, y: 0, tx: 0, ty: 0 };
  var dusk = -84, duskTo = -133, focus = 0, headT = 2;
  function go(c, dur) { from = { la: cam.la, lo: cam.lo, d: cam.d, p: cam.p, x: cam.x, y: cam.y }; to = c; fly = 0; flyT = dur; drag.vx = drag.vy = 0; }

  var V = {};
  function view() {
    var la = clamp(cam.la + drag.y + par.y * .7, -70, 80), lo = cam.lo + drag.x + par.x * 1.4 + (chosen < 0 && !still ? Math.sin(t * .11) * 3.2 : Math.sin(t * .13) * cam.d * .5), p = cam.p * R;
    var up = dir(la, lo), no = dir(la + 90, lo), ea = cross(no, up);
    if (la + 90 > 90) { no = [-Math.sin(la * R) * Math.sin(lo * R), Math.cos(la * R), -Math.sin(la * R) * Math.cos(lo * R)]; ea = cross(no, up); }
    var ro = [0, 1, 2].map(function (i) { return up[i] + cam.d * (Math.cos(p) * up[i] - Math.sin(p) * no[i]); });
    var cf = norm([up[0] - ro[0], up[1] - ro[1], up[2] - ro[2]]), cr = norm(ea), cu = cross(cr, cf);
    V = { ro: ro, cf: cf, cr: cr, cu: cu, pr: [cam.x, cam.y, W / H, 2.35] };
    if (W < H) { V.pr[3] = 2.35 * Math.max(.62, W / H * 1.15); }
  }
  function project(p) {
    var d = [p[0] - V.ro[0], p[1] - V.ro[1], p[2] - V.ro[2]], z = dot(d, V.cf), vis = -dot(p, norm(d));
    return { x: (dot(d, V.cr) * V.pr[3] / V.pr[2] / z + V.pr[0] + 1) / 2 * W, y: (1 - (dot(d, V.cu) * V.pr[3] / z + V.pr[1])) / 2 * H, v: vis };
  }
  function pickAt(px, py) {
    var nx = px / W * 2 - 1, ny = 1 - py / H * 2, a = (nx - V.pr[0]) * V.pr[2] / V.pr[3], b = (ny - V.pr[1]) / V.pr[3];
    var rd = norm([0, 1, 2].map(function (i) { return V.cf[i] + V.cr[i] * a + V.cu[i] * b; })), B1 = dot(V.ro, rd), h = B1 * B1 - dot(V.ro, V.ro) + 1;
    if (h < 0) { return -1; }
    var d = -B1 - Math.sqrt(h), n = [0, 1, 2].map(function (i) { return V.ro[i] + rd[i] * d; }), la = Math.asin(n[1]) / R, lo = Math.atan2(n[0], n[2]) / R, hit = -1;
    D.st.forEach(function (s, i) {
      var c = false;
      s.r.forEach(function (r) { for (var j = 0, k = r.length - 1; j < r.length; k = j++) { if ((r[j][1] > la) !== (r[k][1] > la) && lo < (r[k][0] - r[j][0]) * (la - r[j][1]) / (r[k][1] - r[j][1]) + r[j][0]) { c = !c; } } });
      if (c) { hit = i; }
    });
    return hit;
  }

  /* ---------- ripples: one search, asked from many towns ---------- */
  var rips = [], ripD = new Float32Array(24), ripA = new Float32Array(6), queue = [];
  function town(st) {
    var i, r;
    if (st >= 0) { var tt = D.st[st].t; r = tt[Math.floor(Math.random() * tt.length)]; return dir(r[2], r[1]); }
    r = Math.random() * D.cum; for (i = 0; i < D.pop.length && D.pop[i][0] < r; i++) { /* find the town */ }
    var p = D.pop[Math.min(i, D.pop.length - 1)]; return dir(p[2], p[1]);
  }
  function burst(n) { for (var i = 0; i < n; i++) { queue.push(t + i * (chosen < 0 ? .30 : .5) + (i ? Math.random() * .2 : 0)); } }
  function stepRips() {
    while (queue.length && queue[0] <= t) { queue.shift(); if (rips.length > 5) { rips.shift(); } rips.push({ d: town(chosen), t: t }); }
    var life = chosen < 0 ? 2.9 : 2.6, reach = chosen < 0 ? .30 : clamp(D.st[chosen].s * R * .62, .012, .16);
    ripA.fill(0); ripD.fill(0); rips = rips.filter(function (r) { return t - r.t < life; });
    rips.forEach(function (r, i) { var k = (t - r.t) / life; ripD.set(r.d, i * 4); ripD[i * 4 + 3] = .002 + reach * (1 - Math.pow(1 - k, 2.2)); ripA[i] = Math.min(1, k * 14) * Math.pow(1 - k, 1.35) * 1.25; });
  }

  /* ---------- the typed search ---------- */
  var phrases = ["roof repair near me", "emergency dentist open now", "movers to texas", "best walk in tub", "coffee shop near me", "same day hvac repair"];
  var ph = 0, ch = 0, wait = .5, mine = false;
  function typing(dt) {
    if (mine || !q) { return; }
    wait -= dt; if (wait > 0) { return; }
    var s = phrases[ph];
    if (ch <= s.length) { q.placeholder = s.slice(0, ch) + (ch < s.length ? "|" : ""); ch++; wait = ch > s.length ? .25 : .045 + Math.random() * .07; if (ch > s.length) { burst(6); wait = 4.6; } }
    else { ph = (ph + 1) % phrases.length; ch = 0; wait = .05; }
  }

  /* ---------- frame ---------- */
  function cams(g, u) { g.uniform3fv(u.ro, V.ro); g.uniform3fv(u.cr, V.cr); g.uniform3fv(u.cu, V.cu); g.uniform3fv(u.cf, V.cf); g.uniform4fv(u.pr, V.pr); }
  function bindTex(u, name, unit, x) { if (u[name] === undefined) { return; } gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u[name], unit); }
  function draw() {
    var o, u, i;
    view();
    var sun = dir(-14, dusk - 80), moon = norm([0, 1, 2].map(function (i) { return dir(12, -62)[i]; }));
    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND);
    o = P.globe; u = o.u; gl.useProgram(o.p); cams(gl, u);
    gl.uniform3fv(u.sun, sun); gl.uniform3fv(u.moon, moon); gl.uniform1f(u.time, t % 5000); gl.uniform4fv(u.rip, ripD); gl.uniform1fv(u.ripA, ripA);
    var fs = chosen >= 0 ? dir(D.st[chosen].y, D.st[chosen].x) : [0, 1, 0]; gl.uniform4f(u.focus, fs[0], fs[1], fs[2], focus);
    bindTex(u, "land", 0, T.land); bindTex(u, "glow", 1, T.glow); bindTex(u, "world", 2, T.world); bindTex(u, "noise", 3, T.noise);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.enableVertexAttribArray(o.a.a); gl.vertexAttribPointer(o.a.a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(o.a.a);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    /* borders: a hairline for the country, a lit trace for the picked state */
    o = P.line; u = o.u; gl.useProgram(o.p); cams(gl, u); gl.bindBuffer(gl.ARRAY_BUFFER, B.lines); gl.enableVertexAttribArray(o.a.p); gl.vertexAttribPointer(o.a.p, 4, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.off, 0, 0); gl.uniform1f(u.head, 9); gl.uniform4f(u.col, .30, .42, .62, .055 + focus * .05); gl.drawArrays(gl.LINES, 0, D.lines.length / 4);
    if (chosen >= 0) {
      var ix = D.idx[chosen]; gl.uniform1f(u.head, headT);
      for (i = 0; i < 13; i++) { var a = i * 2.4, r = i ? .55 * Math.sqrt(i) : 0; gl.uniform2f(u.off, Math.cos(a) * r * 2 * dpr / cv.width, Math.sin(a) * r * 2 * dpr / cv.height); gl.uniform4f(u.col, 1, .72, .36, (i ? .17 / (1 + i * .22) : .55) * focus); gl.drawArrays(gl.LINES, ix[0], ix[1]); }
    }
    gl.disableVertexAttribArray(o.a.p);
    /* city lights: halos of the big places, then every town */
    o = P.pts; u = o.u; gl.useProgram(o.p); cams(gl, u); gl.uniform3fv(u.sun, sun); gl.uniform1f(u.time, t % 5000); gl.uniform4fv(u.rip, ripD); gl.uniform1fv(u.ripA, ripA); bindTex(u, "noise", 3, T.noise);
    var zoom = Math.min(1.75, Math.pow(1.17 / cam.d, .36)) * Math.pow(H / 850, .5) * (W < 700 ? .82 : 1); gl.uniform3f(u.sz, zoom, 1, 0); gl.uniform1f(u.up, dpr); gl.uniform1f(u.pick, chosen >= 0 && focus > .02 ? chosen : -5);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.pos); gl.enableVertexAttribArray(o.a.p); gl.vertexAttribPointer(o.a.p, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.k); gl.enableVertexAttribArray(o.a.k); gl.vertexAttribPointer(o.a.k, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(u.halo, 1); gl.drawArrays(gl.POINTS, 0, D.halo); gl.uniform1f(u.halo, 0); gl.drawArrays(gl.POINTS, 0, D.n);
    gl.disableVertexAttribArray(o.a.p); gl.disableVertexAttribArray(o.a.k);
    place();
  }
  var tags = [];
  function place() {
    if (chosen < 0) { return; }
    var put = [];
    D.st[chosen].t.forEach(function (c, i) {
      var e = tags[i]; if (!e) { return; } var s = project(dir(c[2], c[1])), flip = s.x > W - 130;
      var clash = put.some(function (o) { return Math.abs(o.y - s.y) < 24 && Math.abs(o.x - s.x) < 128; }); if (clash) { e.className = "tag"; return; } put.push(s); e.style.transform = "translate(" + s.x.toFixed(1) + "px," + s.y.toFixed(1) + "px)"; e.className = "tag" + (flip ? " flip" : "") + (fly > .75 && s.v > .1 ? " on" : "");
    });
  }

  function size() {
    var r = hero.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
    var cap = slow > 1 ? 1 : slow ? 1.25 : 1.75; dpr = Math.min(window.devicePixelRatio || 1, cap); if (slow > 2) { dpr = .7; }
    var w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  function advance(dt) {
    t += dt;
    if (fly < 1) {
      fly = Math.min(1, fly + dt / flyT); var k = ease(fly), arc = Math.sin(Math.PI * k) * Math.min(.55, Math.hypot(to.la - from.la, to.lo - from.lo) * .012);
      ["la", "lo", "p", "x", "y"].forEach(function (n) { cam[n] = mix(from[n], to[n], k); }); cam.d = Math.exp(mix(Math.log(from.d), Math.log(to.d), k)) + arc;
    }
    var spd = 1 - Math.exp(-dt * .42); dusk = mix(dusk, duskTo + Math.sin(t * .05) * 3, spd);
    focus = mix(focus, chosen >= 0 ? 1 : 0, 1 - Math.exp(-dt * 2.6)); if (chosen >= 0) { headT = Math.min(1.6, headT + dt * .55); }
    par.x = mix(par.x, par.tx, 1 - Math.exp(-dt * 2.5)); par.y = mix(par.y, par.ty, 1 - Math.exp(-dt * 2.5));
    if (!drag.on) { drag.x += drag.vx * dt; drag.y += drag.vy * dt; var f = Math.exp(-dt * 2.4); drag.vx *= f; drag.vy *= f; var bk = Math.exp(-dt * .32); drag.x *= bk; drag.y *= bk; }
    typing(dt); stepRips();
  }
  function loop(now) {
    if (!running) { return; }
    var dt = last ? (now - last) / 1000 : .016; last = now;
    if (frames++ > 8 && dt > .026 && dt < .5) { slow += dt > .045 ? .02 : .008; if ((slow > 1 && dpr > 1) || (slow > 2 && dpr > .75)) { size(); } }
    advance(Math.min(dt, .05)); draw(); requestAnimationFrame(loop);
  }
  function wake() { var on = ready && visible && !document.hidden && !still; if (on && !running) { running = true; last = 0; requestAnimationFrame(loop); } else if (!on) { running = false; } }

  /* ---------- choosing a state ---------- */
  function choose(i, quiet) {
    if (!ready) { wantState = i; if (sel && sel.options[i + 1]) { say(sel.options[i + 1].textContent, i); } if (still && i >= 0) { start(); } return; }
    chosen = i; var s = D.st[i]; if (sel) { sel.selectedIndex = i + 1; }
    labels.textContent = ""; tags = [];
    if (s) { s.t.forEach(function (c) { var e = document.createElement("span"); e.className = "tag"; var b = document.createElement("b"); b.textContent = c[0]; e.appendChild(b); labels.appendChild(e); tags.push(e); }); }
    say(s ? s.n : "", i); headT = 0; duskTo = s ? Math.min(-133, s.x - 24) : -133;
    go(s ? stateCam(s) : home(), still ? .001 : 2.6); queue = []; if (!quiet) { burst(5); }
    if (still) { dusk = duskTo; for (var k = 0; k < 40; k++) { advance(.05); } focus = 1; headT = 2; queue = []; rips = []; ripA.fill(0); draw(); cv.classList.add("on"); }
  }
  function fit() { var p = h1.parentNode; p.style.fontSize = ""; var w = h1.scrollWidth, m = p.parentNode.clientWidth; if (w > m) { p.style.fontSize = Math.floor(parseFloat(getComputedStyle(p).fontSize) * m / w * .97) + "px"; } }
  function say(name, i) {
    var n = name === "District of Columbia" ? "D.C." : name; if (n.slice(-1) === ".") { n = n.slice(0, -1); }
    h1.textContent = i < 0 || !name ? "all 50 states" : n; hero.classList.toggle("in-state", i >= 0); if (back) { back.hidden = i < 0; }
    fit();
    if (live) { live.textContent = i < 0 ? "Showing all 50 states" : "Showing " + name; }
    try { document.dispatchEvent(new CustomEvent("state-picked", { detail: i < 0 ? "" : name })); } catch (e) { /* older browsers */ }
  }
  if (sel) { sel.addEventListener("change", function () { choose(sel.selectedIndex - 1); }); }
  if (back) { back.addEventListener("click", function () { choose(-1); sel && sel.focus({ preventScroll: true }); }); }
  if (q) {
    q.addEventListener("focus", function () { mine = true; q.placeholder = "Type what you sell"; });
    q.addEventListener("blur", function () { if (!q.value) { mine = false; ch = 0; wait = .3; } });
    q.form.addEventListener("submit", function (e) { e.preventDefault(); if (ready) { mine = !!q.value; queue = []; burst(6); if (innerWidth < 760) { q.blur(); } } });
  }

  /* ---------- pointer ---------- */
  var p0 = null;
  cv.addEventListener("pointerdown", function (e) { if (!ready) { return; } p0 = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, tm: performance.now(), far: false, touch: e.pointerType === "touch" }; drag.on = true; drag.vx = drag.vy = 0; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } });
  cv.addEventListener("pointermove", function (e) {
    if (!p0) { return; } var dx = e.clientX - p0.lx, dy = e.clientY - p0.ly, k = 62 * cam.d / H; p0.lx = e.clientX; p0.ly = e.clientY;
    if (Math.hypot(e.clientX - p0.x, e.clientY - p0.y) > 7) { p0.far = true; cv.classList.add("grab"); }
    if (p0.far) { drag.x = clamp(drag.x - dx * k * .5, -70, 70); if (!p0.touch) { drag.y = clamp(drag.y + dy * k * .5, -22, 22); } drag.vx = -dx * k * 22; drag.vy = p0.touch ? 0 : dy * k * 22; drag.vx = clamp(drag.vx, -40, 40); drag.vy = clamp(drag.vy, -20, 20); }
  });
  function end(e) {
    if (!p0) { return; } var tap = !p0.far && performance.now() - p0.tm < 600 && e.type === "pointerup"; p0 = null; drag.on = false; cv.classList.remove("grab");
    if (tap) { var r = cv.getBoundingClientRect(), i = pickAt(e.clientX - r.left, e.clientY - r.top); if (i >= 0 && i !== chosen) { choose(i); } else if (i < 0 && chosen >= 0) { choose(-1); } }
  }
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  hero.addEventListener("pointermove", function (e) { if (e.pointerType === "touch") { return; } par.tx = (e.clientX / W - .5) * 2; par.ty = -(e.clientY / H - .5) * 2; }, { passive: true });

  /* ---------- load ---------- */
  function img(u) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = BASE + u; }); }
  function shrink(i) { var m = gl.getParameter(gl.MAX_TEXTURE_SIZE); if (i.width <= m) { return i; } var c = document.createElement("canvas"); c.width = m; c.height = m / 2; c.getContext("2d").drawImage(i, 0, 0, m, m / 2); return c; }
  function build(a) {
    P.globe = prog(VQ, FG); P.pts = prog(VP, FP); P.line = prog(VL, FL);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    T.land = tex(shrink(a[0]), true); T.glow = tex(a[1], true); T.world = tex(a[2], false); T.noise = tex(noiseTex(), true, true);
    if (!D) { D = decode(a[3], a[4]); D.halo = 0; for (var i = 0; i < D.n && i < 40000; i++) { if (D.k[i * 4] > .30) { D.halo = i + 1; } } D.halo = Math.min(D.halo, 9000); }
    B.quad = buf(new Float32Array([-1, -1, 3, -1, -1, 3])); B.pos = buf(D.pos); B.k = buf(D.k); B.lines = buf(D.lines);
  }
  var started = false, assets = null;
  function start() {
    if (started) { return; } started = true;
    try { gl = cv.getContext("webgl", { alpha: false, antialias: false, powerPreference: "high-performance" }); } catch (e) { gl = null; }
    if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision || !gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)) { failed = true; return; }
    Promise.all([img("land.webp"), img("glow.webp"), img("world.webp"), fetch(BASE + "lights.bin").then(function (r) { if (!r.ok) { throw 0; } return r.arrayBuffer(); }), fetch(BASE + "states.json").then(function (r) { if (!r.ok) { throw 0; } return r.json(); })]).then(function (a) {
      assets = a; size(); build(a);
      cam = home(); var h = home(); cam.d = h.d * 1.10; cam.lo = h.lo + 9; cam.p = h.p - 5; go(h, 5.2); fly = .12; advance(0);
      ready = true; draw(); cv.classList.add("on"); hero.classList.add("live");
      fit(); if (wantState >= 0) { choose(wantState); } wake();
    }).catch(function () { failed = true; });
  }
  cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); running = false; ready = false; cv.classList.remove("on"); });
  cv.addEventListener("webglcontextrestored", function () { try { build(assets); ready = true; cv.classList.add("on"); wake(); } catch (e) { failed = true; } });
  var rz; addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (!ready) { return; } var w = W, h = H; size(); if (Math.abs(W - w) < 2 && Math.abs(H - h) < 90 && W < 760) { return; } go(chosen >= 0 ? stateCam(D.st[chosen]) : home(), still ? .001 : .6); if (still) { advance(.05); draw(); } }, 120); });
  document.addEventListener("visibilitychange", wake);
  if ("IntersectionObserver" in window) { new IntersectionObserver(function (e) { visible = e[0].isIntersecting; wake(); }, { threshold: .02 }).observe(hero); }
  if (still) { return; }
  if (document.readyState === "complete") { requestAnimationFrame(start); } else { addEventListener("load", function () { requestAnimationFrame(start); }); setTimeout(start, 1800); }
})();
