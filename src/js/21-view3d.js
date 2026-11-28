/* ---------- The 3D layer, stage 1: sea, sky and camera ----------
   The sea and sky are drawn in 3D under the 2D canvas. Ships, land and towns are still the 2D drawings: they are
   painted onto a flat sheet that lies on the water, so they tilt with it. The rules know nothing of any of this. */
let gfxWant = false, gfx3 = false, g3 = null, g3Failed = false, tilt = 0, tiltGoal = 0, zoomTilt = true, realLast = 0, mainCx = null;
const TILT = .98, FOV3 = 30, WAVES3 = [110, 62, 36, 150, 80, 46, 128, 54, 30, 96, 70, 40].map((l, i) => { const a = i/12*TAU + (i % 3)*.11, k = TAU/l; return { a, dx: Math.cos(a), dy: Math.sin(a), k, om: Math.sqrt(9.81*2*k), l }; });
const sm3 = (a, b, v) => { const t = clamp((v - a)/(b - a), 0, 1); return t*t*(3 - 2*t); };
function init3(){ if (g3) return true; if (g3Failed || !window.THREE) return false; const T = THREE;
  try { const el = $('sea3d'), renderer = new T.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance' }); if (!renderer.getContext() || renderer.getContext().isContextLost()) throw new Error('no context');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV3, 1, 1, 1e6), max = renderer.capabilities.maxTextureSize, FLAT = Math.min(2048, max);
    const flatC = document.createElement('canvas'); flatC.width = flatC.height = FLAT; const flatX = flatC.getContext('2d'), flatTex = new T.CanvasTexture(flatC); flatTex.generateMipmaps = false; flatTex.minFilter = flatTex.magFilter = T.LinearFilter;
    /* smooth noise that tiles, in three channels: two serve as a slope for ripples, the third for broad patches of colour */
    const N = 256, nd = new Uint8Array(N*N*4), r = rng(4242), lat = (per) => { const v = new Float32Array(per*per); for (let i = 0; i < v.length; i++) v[i] = r(); return (x, y) => { const fx = x/N*per, fy = y/N*per, xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, w = fy - yi, a = u*u*(3 - 2*u), b = w*w*(3 - 2*w), g = (i, j) => v[((j % per + per) % per)*per + ((i % per + per) % per)];
      return g(xi, yi)*(1 - a)*(1 - b) + g(xi + 1, yi)*a*(1 - b) + g(xi, yi + 1)*(1 - a)*b + g(xi + 1, yi + 1)*a*b; }; };
    for (let c = 0; c < 3; c++){ const o = [lat(8), lat(16), lat(32), lat(64)]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) nd[(y*N + x)*4 + c] = clamp((o[0](x, y)*.5 + o[1](x, y)*.27 + o[2](x, y)*.15 + o[3](x, y)*.08)*255, 0, 255); }
    for (let i = 3; i < nd.length; i += 4) nd[i] = 255;
    const noise = new T.DataTexture(nd, N, N, T.RGBAFormat); noise.wrapS = noise.wrapT = T.RepeatWrapping; noise.magFilter = T.LinearFilter; noise.minFilter = T.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
    const LF = landField3(T, nd);
    const U = { uField: { value: LF.tex }, uNoiseH: { value: LF.nh }, uWorld: { value: LF.world }, uLat: { value: new T.Vector3(LAT1, DEG, 0) }, uSeason: { value: 0 }, uIce: { value: 0 }, uOrg: { value: new T.Vector2() }, uE: { value: 1 }, uT: { value: 0 }, uSun: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Vector3(1, 1, 1) }, uZen: { value: new T.Vector3() }, uHor: { value: new T.Vector3() }, uDeep: { value: new T.Vector3() }, uScat: { value: new T.Vector3() },
      uW: { value: WAVES3.map(w => new T.Vector4(w.dx, w.dy, w.k, w.om)) }, uAmp: { value: WAVES3.map(() => 0) }, uWd: { value: new T.Vector2(1, 0) }, uCap: { value: 0 }, uPix: { value: .001 }, uD: { value: 1000 }, uGrey: { value: 0 }, uDark: { value: 0 }, uFog: { value: 0 }, uHazeK: { value: 1 }, uFogCol: { value: new T.Vector3(.75, .78, .8) }, uBank: { value: 0 }, uStars: { value: 0 }, uHur: { value: new T.Vector4(0, 0, 1, 0) }, uFlash: { value: 0 }, uWallA: { value: 0 },
      uFlat: { value: flatTex }, uNoise: { value: noise }, uRect: { value: new T.Vector3(0, 0, 1) } };
    const SKY = 'uniform vec3 uSun,uSunCol,uZen,uHor,uFogCol; uniform float uGrey,uDark,uFog,uHazeK,uD; vec3 sky(vec3 d){ float t=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(t,.5)); float s=max(dot(d,uSun),0.); c+=uSunCol*(1.-uGrey)*(pow(s,700.)*10.+pow(s,22.)*.3+pow(s,4.)*.1); return c; } vec3 tone(vec3 c){ c=1.-exp(-c*1.35); return pow(c,vec3(1./2.2)); } vec3 air(vec3 col,float dist,vec3 v){ col=mix(col,vec3(.016,.039,.149),uDark); float hz=1.-exp(-pow(max(0.,dist-uD*1.25*uHazeK)/(uD*2.6*uHazeK),2.)); hz=max(hz,uFog*(.36+.64*smoothstep(.5,2.1,dist/uD))); return mix(col,mix(tone(sky(normalize(vec3(-v.x,.015,-v.z)))),uFogCol,uFog),hz); }';
    const sea = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI/2), new T.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'precision highp float; uniform float uT,uCap,uPix; uniform vec4 uHur; uniform vec4 uW[12]; uniform float uAmp[12]; uniform vec2 uWd; uniform vec3 uDeep,uScat,uRect,uLat; uniform float uIce; uniform sampler2D uFlat,uNoise,uField; uniform vec2 uWorld; varying vec3 vP;' + SKY + `
        void main(){ vec2 q=vP.xz; vec3 tv=cameraPosition-vP; float dist=length(tv); vec3 v=tv/dist; float px=dist*uPix/max(v.y,.12); vec2 g=vec2(0.); float h=0.;
          for(int i=0;i<12;i++){ float ph=dot(uW[i].xy,q)*uW[i].z-uW[i].w*uT; float a=uAmp[i]*clamp(6.2832/(uW[i].z*px*5.)-.2,0.,1.); h+=a*sin(ph); g+=uW[i].xy*a*uW[i].z*cos(ph); }
          vec3 n1=texture2D(uNoise,q*.0034+uWd*uT*.004).rgb, n2=texture2D(uNoise,q*.0105-uWd.yx*uT*.006+.37).rgb, n3=texture2D(uNoise,q*.031+uWd*uT*.016+.71).rgb;
          float rip=.35+.65*clamp(uCap*1.4+.35,0.,1.); g+=((n1.rg-.5)*.3+(n2.rg-.5)*.4+(n3.rg-.5)*.36)*rip;
          vec3 n=normalize(vec3(-g.x,1.,-g.y)); float fr=.02+.98*pow(1.-max(dot(n,v),0.),5.); vec3 r=reflect(-v,n); r.y=abs(r.y);
          float big=texture2D(uNoise,q*.00042+.2).b; vec3 body=mix(uDeep,uScat,clamp(h*.07+.26+(big-.5)*.22,0.,1.));
          vec2 fd=texture2D(uField,q/uWorld).rg; float sd=fd.g*1020., wet=step(0.,q.x)*step(q.x,uWorld.x)*step(0.,q.y)*step(q.y,uWorld.y)*step(fd.r,.003), dayl=.45+.55*clamp(uSun.y*2.5+.15,0.,1.);
          body=mix(body,mix(vec3(.04,.4,.4),vec3(.3,.52,.42),(1.-smoothstep(0.,46.,sd))),(1.-smoothstep(0.,300.,sd))*wet*.7);
          float hur=uHur.w*(1.-smoothstep(uHur.z*.6,uHur.z*1.2,length(q-uHur.xy))); body*=1.-.5*hur;
          float lit=1.-dot(g,normalize(uSun.xz+vec2(.001,.35)))*3.; body*=clamp(lit,.45,1.9)*(.45+.55*clamp(uSun.y*2.5+.15,0.,1.)+.25*uGrey);
          vec3 col=mix(body,sky(r),fr);
          float cap=smoothstep(.62,.9,h*.3+(n2.b-.5)*.9+(n3.b-.5)*.5+uCap*.75+hur*.3)*smoothstep(.08,.3,uCap+hur)*clamp(1.5/px,0.,1.); col=mix(col,vec3(.9,.93,.92)*(.4+.75*max(uSun.y,0.)),cap*.85);
          vec2 uv=(q-uRect.xy)/uRect.z; float e=0.; if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) e=smoothstep(0.,.025,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
          float surf=(1.-smoothstep(6.,40.,sd))*wet*(1.-e)*(.4+.6*sin(sd*.28-uT*1.5+n2.r*9.)); col=mix(col,vec3(.9,.93,.92)*dayl,clamp(surf,0.,1.)*.8);
          float lat=uLat.x-q.y/uLat.y, ice=uIce*smoothstep(44.,44.8,lat)*wet*smoothstep(.5,.6,n1.b*.5+n2.b*.5+.34*(1.-smoothstep(60.,520.,sd))-.12); col=mix(col,vec3(.84,.89,.93)*(.55+.5*max(uSun.y,0.)),ice*.92);
          col=tone(col);
          if(e>0.){ vec4 f=texture2D(uFlat,vec2(uv.x,1.-uv.y)); col=mix(col,f.rgb,f.a*e); }
          col=air(col,dist,v);
          gl_FragColor=vec4(col,1.); }` }));
    const dome = new T.Mesh(new T.SphereGeometry(1, 32, 16), new T.ShaderMaterial({ uniforms: U, side: T.BackSide, depthTest: false, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; uniform sampler2D uNoise; uniform float uT,uBank,uStars; uniform vec2 uWd; varying vec3 vD;' + SKY + ` void main(){ vec3 d=normalize(vD); d.y=max(d.y,0.); vec3 c=sky(d); vec2 p=d.xz/(d.y+.1)*.11+uWd*uT*.0015; float cl=smoothstep(.5-uGrey*.3,.74,texture2D(uNoise,p).r*.6+texture2D(uNoise,p*2.7+.3).g*.4)*smoothstep(0.,.2,d.y);
          c=mix(c,mix(uHor,vec3(1.),.45-uGrey*.25)+uSunCol*.2*max(dot(d,uSun),0.),cl*(.5+.4*uGrey));
          vec3 sd=floor(d*230.); float st=step(.9988,fract(sin(dot(sd,vec3(12.9898,78.233,37.719)))*43758.5453))*uStars*smoothstep(.03,.3,d.y)*(1.-cl); c+=vec3(st*.9);
          float bank=uBank*(1.-smoothstep(0.,.36,d.y))*smoothstep(-.3,.6,dot(normalize(d.xz+vec2(1e-4)),-uWd)); c=mix(c,mix(uHor,vec3(.2,.22,.25),.75),bank);
          gl_FragColor=vec4(mix(tone(c),uFogCol,uFog*.9),1.); }` }));
    /* a hurricane stands on the sea as a wall of cloud */
    const wall = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 56, 1, true), new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; uniform sampler2D uNoise; uniform float uT,uFlash,uWallA,uDark; varying vec2 vU; void main(){ float n=texture2D(uNoise,vec2(vU.x*3.+uT*.012,vU.y*.7-uT*.004)).r*.6+texture2D(uNoise,vec2(vU.x*9.-uT*.02,vU.y*2.)).g*.4; float a=(1.-smoothstep(.5,1.,vU.y))*smoothstep(0.,.05,vU.y)*(.7+.3*n); vec3 c=mix(vec3(.12,.14,.18),vec3(.4,.42,.46),n*smoothstep(.15,1.,vU.y))+uFlash*vec3(.45); c=mix(c,vec3(.016,.039,.149),uDark*.8); gl_FragColor=vec4(c,a*.95*uWallA); }' }));
    wall.frustumCulled = false; wall.renderOrder = 4; wall.visible = false; scene.add(wall);
    dome.renderOrder = -2; sea.renderOrder = -1; /* sky, then sea, then everything that stands on it */ dome.frustumCulled = sea.frustumCulled = false; scene.add(dome, sea);
    const land = land3Init(T, U, SKY); scene.add(land);
    scene.fog = new T.Fog(0x8fa6b4, 1000, 9000);
    g3 = { T, renderer, scene, camera, U, sea, dome, wall, win: 0, winN: 0, good: 0, ups: 0, land: LF, landMesh: land, flatC, flatX, flatTex, FLAT, rect: { x: 0, y: 0, s: 1 }, d: 1000, wdir: null, v: new T.Vector3(), fails: 0 };
    el.addEventListener('webglcontextlost', e => { e.preventDefault(); g3Failed = true; setGfx(false); say('The 3D view was lost, so the game has gone back to its 2D drawing.'); });
    ships3Init(); size3(); return true;
  } catch (e){ g3 = null; g3Failed = true; return false; } }
let g3res = 1, g3auto = location.hash !== '#test'; /* tests set the size themselves: the test browser has no graphics card */
function govern3(ms, res, good, ups){ /* one window of frames: slower than about 38 a second, draw smaller; three good windows running, try larger, twice at most */
  if (ms > 26) return [Math.max(.5, +(res - .15).toFixed(2)), 0, ups]; if (ms < 19 && res < 1){ if (good >= 2 && ups < 2) return [Math.min(1, +(res + .15).toFixed(2)), 0, ups + 1]; return [res, good + 1, ups]; } return [res, 0, ups]; }
function size3(){ if (!g3) return; g3.renderer.setPixelRatio(dpr*g3res); g3.renderer.setSize(vw, vh, false); g3.camera.aspect = vw/Math.max(1, vh); g3.camera.updateProjectionMatrix(); }
function setGfx(on, quiet){ gfxWant = !!on; if (gfxWant && deck && !init3()){ gfxWant = false; if (!quiet) say('This browser cannot show the 3D view, so the game keeps its 2D drawing.'); }
  gfx3 = gfxWant && deck && !!g3; $('sea3d').hidden = !gfx3; document.body.classList.toggle('gfx3', gfx3); if (!gfx3){ tilt = 0; } else { size3(); tiltGoal = zoomTilt ? TILT*sm3(1.05, 1.75, zoomMul) : tiltGoal; }
  const b = $('gfxBtn'); b.textContent = 'Graphics: ' + (gfx3 ? '3D' : '2D'); b.setAttribute('aria-pressed', String(gfx3)); if (!quiet) store('gfx', gfxWant ? '3d' : '2d'); tiltSync(); if (state === 'port' && curPort && !$('port').hidden) renderPort(); }
function setZoomTilt(on, quiet){ zoomTilt = !!on; const b = $('ztBtn'); b.textContent = 'Zoom tilts the view: ' + (zoomTilt ? 'on' : 'off'); b.setAttribute('aria-pressed', String(zoomTilt)); if (!quiet) store('ztilt', zoomTilt ? '1' : '0'); }
function tiltSync(){ const b = $('tiltBtn'); b.setAttribute('aria-pressed', String(tiltGoal > .05)); b.textContent = tiltGoal > .05 ? 'Tilted' : 'From above'; }
function toggleTilt(){ if (!gfx3){ say(deck ? 'The tilted view needs the 3D sea. Turn it on in the log book, under On deck.' : 'The tilted view is for wide screens.'); return; } tiltGoal = tiltGoal > .05 ? 0 : TILT; tiltSync(); }
/* the camera: straight down it shows exactly what the 2D view shows; tilted, it leans back toward the south and looks north */
function cam3(camX, camY){ const c = g3.camera, d = (vh/scale)/(2*Math.tan(FOV3*Math.PI/360)), st = Math.sin(tilt), ct = Math.cos(tilt), fz = camY - d*st*.05; g3.d = d; g3.fx = camX; g3.fz = fz;
  c.position.set(camX, d*ct, fz + d*st); c.up.set(0, st, -ct); c.lookAt(camX, 0, fz); c.near = d*.02; c.far = d*400; c.updateProjectionMatrix(); c.updateMatrixWorld(true); }
function s2w(sx, sy, cap){ /* a point on the screen, to the place on the sea beneath it */
  if (!gfx3 || !g3 || tilt < .002 && !g3.port) return [(sx - vw/2)/scale + camNow.x, (sy - vh/2)/scale + camNow.y];
  const c = g3.camera, v = g3.v.set(sx/vw*2 - 1, 1 - sy/vh*2, .5).unproject(c).sub(c.position).normalize(), far = (cap || 6)*g3.d; let t = v.y < -1e-4 ? -c.position.y/v.y : far; if (t > far) t = far;
  return [c.position.x + v.x*t, c.position.z + v.z*t]; }
function w2s(x, y){ if (!gfx3 || !g3 || tilt < .002 && !g3.port) return [(x - camNow.x)*scale + vw/2, (y - camNow.y)*scale + vh/2, true];
  const v = g3.v.set(x, 0, y).project(g3.camera); return [(v.x + 1)/2*vw, (1 - v.y)/2*vh, v.z < 1 && v.z > -1]; }
function begin3(camX, camY){ /* aim the camera, find the patch of sea in view, and turn the 2D drawing onto the flat sheet that covers it */
  const now = performance.now(), rdt = Math.min(.1, (now - realLast)/1000 || 0); realLast = now;
  if (g3auto && !document.hidden && rdt > 0){ g3.win += rdt*1000; if (++g3.winN >= 90){ const r = govern3(g3.win/g3.winN, g3res, g3.good, g3.ups); g3.win = g3.winN = 0; g3.good = r[1]; g3.ups = r[2]; if (r[0] !== g3res){ g3res = r[0]; size3(); } } } tilt += (tiltGoal - tilt)*Math.min(1, rdt*4.5); if (Math.abs(tiltGoal - tilt) < .001) tilt = tiltGoal;
  if (state === 'port' && curPort) camPort3(curPort); else { if (g3.port){ g3.port = false; g3.camera.clearViewOffset(); g3.camera.aspect = vw/Math.max(1, vh); } cam3(camX, camY); } let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p2 of [[0, 0], [vw, 0], [0, vh], [vw, vh], [vw/2, 0]]){ const w = s2w(p2[0], p2[1], 3.3); x0 = Math.min(x0, w[0]); x1 = Math.max(x1, w[0]); y0 = Math.min(y0, w[1]); y1 = Math.max(y1, w[1]); }
  const s = Math.min(Math.max(x1 - x0, y1 - y0)*1.03, Math.max(vw, vh)/scale*4), R = g3.rect; R.s = s; R.x = (x0 + x1)/2 - s/2; R.y = y1 + s*.015 - s; /* a square, its southern edge just below the foot of the screen */
  mainCx = cx; cx = g3.flatX; cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, g3.FLAT, g3.FLAT); return g3.FLAT/s; }
function end3(){ /* back to the screen; then the sea and sky are drawn beneath it */
  cx = mainCx; mainCx = null; scale = baseScale*zoomMul; const U = g3.U, T = g3.T; g3.flatTex.needsUpdate = true; U.uT.value = time; U.uRect.value.set(g3.rect.x, g3.rect.y, g3.rect.s); U.uD.value = g3.d; U.uPix.value = 2*Math.tan(FOV3*Math.PI/360)/Math.max(1, vh*dpr);
  const hr = (clock/DAY*24 + 8) % 24, sa = sunAt(), az = (hr - 13)/24*TAU, ce = Math.sqrt(Math.max(0, 1 - sa*sa)), day = sm3(-.02, .38, sa), up = sm3(-.14, .04, sa), nt = sm3(.04, -.22, sa), wet = weather.kind === 'rain' || weather.kind === 'storm' ? weather.k : 0, fog = weather.kind === 'fog' ? weather.k*.92 : weather.hur ? .25*weather.k : 0,
    wk = weather.kind === 'clear' ? 0 : weather.k*(weather.kind === 'fog' ? .8 : weather.kind === 'storm' ? 1 : .6), L = (a, b, t, o) => o.set(mix3(a[0], b[0], t), mix3(a[1], b[1], t), mix3(a[2], b[2], t)), G = (o, g, t) => o.set(mix3(o.x, g, t), mix3(o.y, g*1.03, t), mix3(o.z, g*1.06, t)), N = (o, a, t) => o.set(mix3(o.x, a[0], t), mix3(o.y, a[1], t), mix3(o.z, a[2], t));
  /* by day the sun; by night the moon stands opposite it, and the stars come out */
  if (nt > .5) U.uSun.value.set(Math.sin(az)*ce*.7, Math.max(.3, -sa*.85), -.45).normalize(); else U.uSun.value.set(-Math.sin(az)*ce, Math.max(sa, .05), .5*ce).normalize();
  L([1, .34, .1], [1, .93, .8], day, U.uSunCol.value).multiplyScalar(up*(1 - .85*wk)); if (nt > .5) U.uSunCol.value.set(.5, .56, .72).multiplyScalar(.26*(nt - .5)*2*(1 - .8*wk));
  N(G(L([.07, .1, .2], [.1, .3, .62], day, U.uZen.value), .32, wk), [.006, .01, .035], nt); N(G(L([.75, .3, .12], [.62, .76, .86], day, U.uHor.value), .5, wk), [.02, .035, .08], nt);
  N(G(L([.006, .03, .06], [.008, .075, .15], day, U.uDeep.value), .05, wk*.6), [.002, .008, .02], nt); N(G(L([.03, .11, .13], [.03, .34, .36], day, U.uScat.value), .14, wk*.6), [.008, .03, .05], nt); U.uGrey.value = wk;
  U.uDark.value = darkness()*.62 + (weather.kind === 'storm' ? (weather.hur ? .3 : .2)*weather.k : weather.kind === 'rain' ? .1*weather.k : 0); U.uFog.value = fog; U.uHazeK.value = 1 - .5*wet; U.uStars.value = nt*(1 - wk); U.uBank.value = weather.kind !== 'clear' ? 1 - weather.k : hurr && !hurr.stage ? .8 : 0; U.uFlash.value = flash;
  { const f = U.uFogCol.value; L([.6, .54, .5], [.76, .79, .8], day, f); N(f, [.09, .11, .16], nt); const hc = [0, 0, 0].map((_, i) => Math.pow(1 - Math.exp(-[U.uHor.value.x, U.uHor.value.y, U.uHor.value.z][i]*1.35), 1/2.2)), fg = g3.scene.fog, dkv = U.uDark.value;
    fg.color.setRGB(mix3(mix3(hc[0], f.x, fog), .016, dkv*.5), mix3(mix3(hc[1], f.y, fog), .039, dkv*.5), mix3(mix3(hc[2], f.z, fog), .149, dkv*.5)).convertSRGBToLinear(); fg.near = mix3(1.25*U.uHazeK.value, -.75, fog)*g3.d; fg.far = mix3(6.2*U.uHazeK.value, 2.6, fog)*g3.d; }
  if (hurr){ const dh = Math.hypot(hurr.x - g3.fx, hurr.y - g3.fz), R = 1250; U.uHur.value.set(hurr.x, hurr.y, R, 1); g3.wall.visible = dh > R*.92 && dh < g3.d*30; g3.wall.position.set(hurr.x, 520, hurr.y); g3.wall.scale.set(R, 1040, R); U.uWallA.value = sm3(.08, .5, Math.max(tilt, g3.port ? 1 : 0)); } else { U.uHur.value.w = 0; g3.wall.visible = false; }
  if (g3.wdir == null) g3.wdir = wind.dir; g3.wdir += angd(wind.dir, g3.wdir)*.02; const ws = clamp(wind.str*windMul()*(weather.hur ? 1 + weather.k : 1), .25, 3.2); U.uWd.value.set(Math.cos(g3.wdir), Math.sin(g3.wdir)); U.uCap.value = clamp((ws - .85)/1.6, 0, 1);
  WAVES3.forEach((w, i) => { const c = Math.max(0, Math.cos(w.a - g3.wdir)); U.uAmp.value[i] = .0115*w.l*c*c*c*(.45 + .55*ws); });
  const c = g3.camera, far = g3.d*300; g3.sea.position.set(c.position.x, 0, c.position.z); g3.sea.scale.set(far, 1, far); g3.dome.position.copy(c.position); g3.dome.scale.setScalar(g3.d*200);
  U.uOrg.value.set(Math.round(g3.fx/16)*16, Math.round(g3.fz/16)*16); U.uE.value = g3.d*13; U.uSeason.value = seasonNow; U.uIce.value = winter() ? 1 : 0;
  g3.sun.position.copy(U.uSun.value).multiplyScalar(1000); if (nt > .5) g3.sun.color.setRGB(.6, .68, .9); else g3.sun.color.setRGB(1, mix3(.62, .96, day), mix3(.36, .88, day)); g3.sun.intensity = nt > .5 ? .2*(nt - .5)*2*(1 - .7*wk) : up*(1 - .7*wk)*.62;
  g3.hemi.intensity = (.34 + .16*day + .14*wk)*(1 - .7*nt)*(1 - .35*(U.uDark.value - darkness()*.62)/.3); g3.hemi.color.setRGB(mix3(mix3(.75, .78, day), .4, nt), mix3(mix3(.62, .86, day), .5, nt), mix3(mix3(.6, .95, day), .8, nt));
  g3.pxk = vh/(2*Math.tan(FOV3*Math.PI/360)); S3.pts.n = S3.glow.n = 0; sync3(g3.rect.x, g3.rect.y, g3.rect.x + g3.rect.s, g3.rect.y + g3.rect.s); towns3(); fx3();
  for (const P of [S3.pts, S3.glow]){ const G = P.o.geometry; G.attributes.position.needsUpdate = G.attributes.aSize.needsUpdate = G.attributes.aCol.needsUpdate = true; G.setDrawRange(0, P.n); P.o.material.uniforms.uPS.value = vh*dpr*g3res/(2*Math.tan(FOV3*Math.PI/360)); }
  if (!chartOpen) g3.renderer.render(g3.scene, c); portTags3(); tags3(); if (state === 'port' && curPort && ashore3) plaques3(); }
const mix3 = (a, b, t) => a + (b - a)*t;
$('gfxBtn').addEventListener('click', e => { setGfx(!gfx3); e.currentTarget.blur(); }); $('ztBtn').addEventListener('click', e => { setZoomTilt(!zoomTilt); e.currentTarget.blur(); }); $('tiltBtn').addEventListener('click', e => { toggleTilt(); e.currentTarget.blur(); });
