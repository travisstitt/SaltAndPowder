/* ---------- The 3D layer, stage 3: land ----------
   The coast is the game's own: nothing here moves it. Height is raised behind it from how far inland a place lies, with
   broad hills from noise, and laid flat again round every town. The painted land of the 2D game is draped over the
   hills near the ship; far off, the land is coloured by its latitude, height and the season. */
function landField3(T, nd){ /* how far each place lies from the coast, landward and seaward, from the game's land mask */
  const n = MW*MH, pass = inside => { const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = (landM[i] ? 1 : 0) === inside ? 1e6 : 0;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++){ const i = y*MW + x; let v = d[i]; if (!v) continue; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0){ v = Math.min(v, d[i - MW] + 1); if (x > 0) v = Math.min(v, d[i - MW - 1] + 1.414); if (x < MW - 1) v = Math.min(v, d[i - MW + 1] + 1.414); } d[i] = v; }
    for (let y = MH - 1; y >= 0; y--) for (let x = MW - 1; x >= 0; x--){ const i = y*MW + x; let v = d[i]; if (!v) continue; if (x < MW - 1) v = Math.min(v, d[i + 1] + 1); if (y < MH - 1){ v = Math.min(v, d[i + MW] + 1); if (x < MW - 1) v = Math.min(v, d[i + MW + 1] + 1.414); if (x > 0) v = Math.min(v, d[i + MW - 1] + 1.414); } d[i] = v; }
    return d; };
  const HW = MW >> 1, HH = MH >> 1, half = d => { const o = new Float32Array(HW*HH); for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++){ const i = y*2*MW + x*2; o[y*HW + x] = (d[i] + d[i + 1] + d[i + MW] + d[i + MW + 1])*.25*RES; } return o; };
  const inl = half(pass(1)), sea = half(pass(0)), cell = RES*2;
  for (const q of ports){ const r0 = 60 + q.spec.sz*32, r1 = r0 + 150, x0 = Math.max(0, Math.floor((q.x - r1)/cell)), x1 = Math.min(HW - 1, Math.ceil((q.x + r1)/cell)), y0 = Math.max(0, Math.floor((q.y - r1)/cell)), y1 = Math.min(HH - 1, Math.ceil((q.y + r1)/cell));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++){ const d = Math.hypot((x + .5)*cell - q.x, (y + .5)*cell - q.y); if (d < r1) inl[y*HW + x] *= sm3(r0, r1, d); } } /* level ground under every town */
  const px = new Uint8Array(HW*HH*4); for (let i = 0; i < HW*HH; i++){ px[i*4] = clamp(Math.round(inl[i]/2040*255), 0, 255); px[i*4 + 1] = clamp(Math.round(sea[i]/1020*255), 0, 255); px[i*4 + 3] = 255; }
  const tex = new T.DataTexture(px, HW, HH, T.RGBAFormat); tex.magFilter = tex.minFilter = T.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const nh = new T.DataTexture(nd, 256, 256, T.RGBAFormat); nh.wrapS = nh.wrapT = T.RepeatWrapping; nh.magFilter = nh.minFilter = T.LinearFilter; nh.generateMipmaps = false; nh.needsUpdate = true;
  return { tex, nh, px, nd, HW, HH, cell, world: new T.Vector2(HW*cell, HH*cell) }; }
const LANDGL = `uniform sampler2D uField,uNoiseH; uniform vec2 uWorld;
  vec2 fieldAt(vec2 p){ return texture2D(uField,p/uWorld).rg; }
  float hgt(vec2 p){ float d=fieldAt(p).r*2040.; if(d<=0.) return 0.; float n1=texture2D(uNoiseH,p*.0006).g, n2=texture2D(uNoiseH,p*.0023+.31).r, n3=texture2D(uNoiseH,p*.009+.77).b;
    return smoothstep(34.,300.,d)*(26.+190.*n1*n1+60.*n2)+smoothstep(20.,120.,d)*(4.+20.*n3); }`;
function hgt3(x, y){ /* the same height, worked out in the script, for whatever must stand on the land */ const F = g3.land, bil = (a, w, h, u, v, c, wrap) => { u -= .5; v -= .5; const xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi, g = (i, j) => { if (wrap){ i = (i % w + w) % w; j = (j % h + h) % h; } else { i = clamp(i, 0, w - 1); j = clamp(j, 0, h - 1); } return a[(j*w + i)*4 + c]/255; };
    return g(xi, yi)*(1 - fx)*(1 - fy) + g(xi + 1, yi)*fx*(1 - fy) + g(xi, yi + 1)*(1 - fx)*fy + g(xi + 1, yi + 1)*fx*fy; };
  const d = bil(F.px, F.HW, F.HH, x/F.cell, y/F.cell, 0)*2040; if (d <= 0) return 0; const N = (f, o, c) => bil(F.nd, 256, 256, (x*f + o)*256, (y*f + o)*256, c, true), n1 = N(.0006, 0, 1), n2 = N(.0023, .31, 0), n3 = N(.009, .77, 2);
  return sm3(34, 300, d)*(26 + 190*n1*n1 + 60*n2) + sm3(20, 120, d)*(4 + 20*n3); }
function land3Init(T, U, SKY){ const N = 200, geo = new T.PlaneGeometry(2, 2, N, N); geo.rotateX(-Math.PI/2);
  const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: U,
    vertexShader: LANDGL + ' uniform vec2 uOrg; uniform float uE; varying vec3 vP; void main(){ vec2 t=position.xz; vec2 q=uOrg+uE*(.07*t+.93*t*t*t); float h=hgt(q); vP=vec3(q.x,h,q.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
    fragmentShader: 'precision highp float; uniform vec3 uRect,uLat; uniform float uD,uSeason; uniform sampler2D uFlat; varying vec3 vP;' + SKY + LANDGL + `
      void main(){ vec2 q=vP.xz; vec2 f=fieldAt(q); float d=f.r*2040.; vec2 uv=(q-uRect.xy)/uRect.z; float e=0.; vec4 fl=vec4(0.);
        if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){ e=smoothstep(0.,.03,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y))); fl=texture2D(uFlat,vec2(uv.x,1.-uv.y)); }
        if(f.r<.003||(e>.5&&fl.a<.5&&d<44.)) discard; /* the field says where land is; close to the shore the painted coast has the last word */
        float ep=14.; vec3 n=normalize(vec3(hgt(q-vec2(ep,0.))-hgt(q+vec2(ep,0.)),2.*ep,hgt(q-vec2(0.,ep))-hgt(q+vec2(0.,ep))));
        float lat=uLat.x-q.y/uLat.y; vec3 veg=mix(vec3(.31,.48,.27),vec3(.18,.31,.22),smoothstep(30.,42.,lat)); if(uSeason>.5&&uSeason<1.5) veg=mix(veg,vec3(.55,.36,.16),smoothstep(37.,43.,lat)*.5);
        vec3 pr=mix(vec3(.87,.81,.63),veg,smoothstep(28.,75.,d)); pr=mix(pr,vec3(.43,.45,.36),smoothstep(120.,260.,vP.y)); if(uSeason>1.5) pr=mix(pr,vec3(.9,.92,.94),smoothstep(39.,43.,lat)*.75);
        vec3 col=mix(pr,fl.rgb,e*fl.a); float steep=smoothstep(.8,.55,n.y); col=mix(col,vec3(.5,.47,.41),steep*.55);
        float lit=(.42+.75*max(dot(n,uSun),0.))/(.42+.75*max(uSun.y,.15)); col*=clamp(mix(1.,lit,.92),.42,1.45);
        float dist=length(cameraPosition-vP); vec3 v=(cameraPosition-vP)/dist; float hz=1.-exp(-pow(max(0.,dist-uD*1.25)/(uD*2.6),2.)); col=mix(col,tone(sky(normalize(vec3(-v.x,.015,-v.z)))),hz);
        gl_FragColor=vec4(col,1.); }` }));
  m.frustumCulled = false; m.renderOrder = -.5; return m; }
