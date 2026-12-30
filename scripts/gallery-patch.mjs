// 받은 사진 도서관 파일(gallery.html)에 우리 앱에서 더한 것을 넣어요: 눈 오는 메인 홀, 액자 20개, 벽 책장의 사진첩, 휴대폰 줄무늬 고침.
// gallery.html 은 다른 곳에서 만든 파일이라 새 버전이 오면 통째로 바꿔요. 그 뒤에 이것을 돌리면 더한 것이 돌아와요:
//   node scripts/gallery-patch.mjs            (이미 들어 있으면 그대로 둬요)
//   node scripts/gallery-patch.mjs --check    (들어 있는지만 확인)
// 새 버전에서 고칠 자리를 못 찾으면 아무것도 바꾸지 않고 어느 자리인지 알려 줘요.
// 이 스크립트를 고쳤을 때는 받은 원본에 다시 돌려야 해요. 원본: git show 8249280:gallery.html > gallery.html
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../gallery.html", import.meta.url), MARK = "/* 앱에서 더한 것 (scripts/gallery-patch.mjs) */";
let s = readFileSync(file, "utf8");
if (s.includes(MARK)) { console.log("gallery.html 에 이미 들어 있어요."); process.exit(0); }
if (process.argv.includes("--check")) { console.error("gallery.html 이 받은 원본 그대로예요. node scripts/gallery-patch.mjs 를 돌려 주세요."); process.exit(1); }
const at = (what, find, put) => { const n = s.split(find).length - 1; if (n !== 1) { console.error(`고칠 자리를 못 찾았어요: ${what} (${n}곳)`); process.exit(1); } s = s.replace(find, () => put); };

// ===== 눈 =====
// 1. 쌓인 눈: 위를 보는 면에 얼룩덜룩하게. 바닥은 길만 옅게 덮여서 길이 보여요. 아이 캐릭터(천·살)와 사진에는 안 쌓여요.
at("쌓인 눈", "normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}`)}",
  "normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}${SNOW[k]?`\\n{float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y;vec4 s1=texture2D(uN,vW.xz*.021+.13),s2=texture2D(uN,vW.xz*.23);float sn=smoothstep(.5,.82,up+(s2.r-.5)*.25)*smoothstep(.12,.42,s1.r*.6+s2.r*.4+${F(SNOW[k]-1)});${k=='floor'?'sn*=1.-.78*inP;sn=max(sn,.3*jt*step(.3,s2.r));':''}diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.78,.9)*(.9+.2*s2.b),sn*.94);roughnessFactor=mix(roughnessFactor,.85,sn);metalnessFactor*=1.-sn;}`:''}`)}");
at("쌓이는 재질", " const F=x=>{const s=String(", ` ${MARK}\n const SNOW={floor:1,stone:1.1,marble:1.1,leather:1.05,paper:1,wood:1,brass:1.05,iron:1.15};\n const F=x=>{const s=String(`);

// 2. 내리는 눈: 보는 사람 둘레의 상자 안에서만 돌려써서 알갱이가 적어도 어디서나 내려요.
at("내리는 눈", " /* 떠다니는 빛 알갱이 */", ` /* 내리는 눈 */
 {const n=M?2600:4200,p=[],s=[];for(let i=0;i<n;i++){p.push(rr(0,36),rr(0,20),rr(0,36));s.push(R())}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('s',new T.Float32BufferAttribute(s,1));
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uT:U,k:{value:1}},vertexShader:'attribute float s;uniform float uT,k;varying float a;void main(){vec3 B=vec3(36.,20.,36.),p=position;p.y-=uT*(.75+.75*s);p.x+=sin(uT*(.35+.4*s)+s*40.)*.7+uT*.22;p.z+=cos(uT*(.3+.3*s)+s*23.)*.6;vec3 c=cameraPosition+vec3(0.,2.,0.);p=mod(p-c+B*.5,B)+c-B*.5;vec4 v=modelViewMatrix*vec4(p,1.);float d=-v.z;a=smoothstep(1.5,4.,d)*(1.-smoothstep(12.,18.,length(p.xz-c.xz)))*(.55+.4*s);gl_PointSize=k*clamp((.055+.06*s)/max(d,.1),0.,.03);gl_Position=projectionMatrix*v;}',fragmentShader:'varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.9,.95,1.,(1.-smoothstep(.25,1.,d))*a);}'});
 const o=new T.Points(g,m);o.frustumCulled=false;o.onBeforeRender=()=>{const h=ren.getRenderTarget()?.height||SH;m.uniforms.k.value=h/Math.tan(cam.fov*Math.PI/360)/2;m.uniformsNeedUpdate=true};S.add(o)}
 /* 떠다니는 빛 알갱이 */`);

// 3. 겨울밤 빛: 달빛은 조금 더 차갑고 밝게, 먼 곳은 눈안개로 뿌옇게. 등불은 그대로 따뜻하게 둬요.
at("겨울 하늘빛", "hemi.color.set('#7f95c4');hemi.groundColor.set('#2c2420');hemi.intensity=.62;", "hemi.color.set('#8fa9d8');hemi.groundColor.set('#39404f');hemi.intensity=.72;");
at("눈안개", "S.fog.color.set('#141b29');S.fog.density=.0105;", "S.fog.color.set('#1c2740');S.fog.density=.0125;");

// ===== 휴대폰 줄무늬 =====
// 빗살무늬의 원인 둘: 그늘(AO)을 반 해상도에서 빗금 모양 잡음으로 계산한 것, 책 옆면의 촘촘한 종이 줄이 화면 점보다 가늘어서 생긴 물결무늬.
at("종이 줄", "+.37);float hh=t1.r*.55+t1.b*.45;`)+`diffuseColor", "+.37);${k=='paper'||k=='wood'?`t1=mix(vec4(.5,.25,.5,1.),t1,1.-smoothstep(.1,.35,length(vec2(dFdx(uv.y),dFdy(uv.y)))*${F(d.sc[1]*8)}));`:''}float hh=t1.r*.55+t1.b*.45;`)+`diffuseColor");
at("종이 줄 굵기", "paper:{sc:[.045,19],", "paper:{sc:[.045,5],");
at("그늘 잡음", "float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;", "vec2 gc=mod(floor(gl_FragCoord.xy),2.);float a=(gc.x+gc.y*2.)*.655;");   // 2×2 로 되풀이해서 아래 네 점 평균이면 딱 지워져요
at("그늘 평균", "vec2 q=px*1.6;float oc=(texture2D(o2,v+q*vec2(1.,.4)).r+texture2D(o2,v+q*vec2(-.4,1.)).r+texture2D(o2,v+q*vec2(-1.,-.4)).r+texture2D(o2,v+q*vec2(.4,-1.)).r)*.25;", "vec2 q=px*.5;float oc=(texture2D(o2,v+q*vec2(1.,1.)).r+texture2D(o2,v+q*vec2(-1.,1.)).r+texture2D(o2,v+q*vec2(-1.,-1.)).r+texture2D(o2,v+q*vec2(1.,-1.)).r)*.25;");
at("휴대폰은 그늘 끄기", "fo:{value:9},on:{value:1}}", "fo:{value:9},on:{value:M?0:1}}");
// 계단처럼 거친 가장자리: 그늘을 끈 만큼 해상도를 올리고, 밝기 차가 큰 가장자리만 부드럽게 이어요 (사진 안쪽은 건드리지 않아요)
at("해상도 1", "ren.setPixelRatio(Math.min(devicePixelRatio,M?1.4:1.8));ren.shadowMap", "ren.setPixelRatio(Math.min(devicePixelRatio,M?1.75:1.8));ren.shadowMap");
at("해상도 2", "slow=0,pr=Math.min(devicePixelRatio,M?1.4:1.8)", "slow=0,pr=Math.min(devicePixelRatio,M?1.75:1.8)");
at("해상도 낮추기", "slow=Math.max(0,slow+(dt>.03?1:-1));", "slow=clock<5?0:Math.max(0,slow+(dt>.03?1:-1));");   // 처음 켜질 때 잠깐 느린 것은 세지 않아요
at("해상도 바닥", "if(slow>50&&pr<=1&&pr>.75&&!comp.uniforms.on.value){pr=.75;ren.setPixelRatio(pr);fit();slow=0}", "");
at("가장자리", "void main(){vec4 o=texture2D(t,v);vec3 c=o.rgb,g=texture2D(b,v).rgb;", `vec3 tm(vec2 p){vec3 q=max(texture2D(t,p).rgb,0.);return q/(1.+q);}float lu(vec3 q){return dot(q,vec3(.3,.55,.15));} vec3 aa(vec2 p,vec3 c0){vec2 e=px*.5;vec3 m=c0/(1.+c0);float a=lu(tm(p+e*vec2(-1.,1.))),b2=lu(tm(p+e)),c2=lu(tm(p-e)),d=lu(tm(p+e*vec2(1.,-1.))),l=lu(m),lo=min(l,min(min(a,b2),min(c2,d))),hi=max(l,max(max(a,b2),max(c2,d)));if(hi-lo<max(.02,hi*.1))return c0; vec2 r=vec2((c2+d)-(a+b2),(a+c2)-(b2+d));r=clamp(r/(min(abs(r.x),abs(r.y))+max((a+b2+c2+d)*.03,.004)),-6.,6.)*e;vec3 A=.5*(tm(p-r*.1667)+tm(p+r*.1667)),B=A*.5+.25*(tm(p-r*.5)+tm(p+r*.5));float h=lu(B);A=h<lo||h>hi?A:B;return A/max(1.-A,.02);} void main(){vec4 o=texture2D(t,v);vec3 c=o.a>.98?aa(v,max(o.rgb,0.)):o.rgb,g=texture2D(b,v).rgb;`);

// ===== 액자 20개 =====
// 앞의 8개는 길가 자리 그대로라 이미 넣은 사진의 자리가 바뀌지 않아요. 9번째부터 양쪽 책장 앞에 한 줄씩 서요.
at("액자 자리", "const PH=[];for(let i=0;i<8;i++){const s=i%2?1:-1,z=25-i*6.6,x=px(z)+s*9.2,a=Math.atan2(-s*.78,.62),", `const jg=L=>{const P=[],N=[],I=[];for(const[a,b,c,x,y,z]of L){const g=box(a,b,c,Math.min(.03,Math.min(a,b,c)*.3)),p=g.attributes.position,n=g.attributes.normal,o=P.length/3;for(let i=0;i<p.count;i++){P.push(p.getX(i)+x,p.getY(i)+y,p.getZ(i)+z);N.push(n.getX(i),n.getY(i),n.getZ(i))}for(const i of g.index.array)I.push(i+o);g.dispose()}const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(P,3));G.setAttribute('normal',new T.Float32BufferAttribute(N,3));G.setIndex(I);return G};
 const PH=[];for(let i=0;i<20;i++){const s=i%2?1:-1,far=i>7,z=far?33-((i-8)>>1)*10:25-i*6.6,x=far?s*27:px(z)+s*9.2,a=far?Math.atan2(-s*.86,.5):Math.atan2(-s*.78,.62),`);
at("액자 테두리", "br=[0,1,2,3].map(()=>add(f,box(1,1,1),goldM)),bi=[0,1,2,3].map(()=>no(add(f,box(1,1,1),ironM))),tp=no(", "br=add(f,box(1,1,1),goldM),bi=no(add(f,box(1,1,1),ironM)),tp=far?null:no(");   // 네 조각을 한 덩어리로 그려서 액자가 늘어도 느려지지 않게
at("액자 등", "tb=[-1,1].map(()=>no(add(f,cyl(.014", "tb=far?[]:[-1,1].map(()=>no(add(f,cyl(.014");
at("액자 맞추기", "re(br[0],w+.92,.24,.26,0,Y,.03);re(br[1],w+.92,.24,.26,0,-Y,.03);re(br[2],.24,h+.46,.26,-X,0,.03);re(br[3],.24,h+.46,.26,X,0,.03);re(bi[0],w+.5,.05,.12,0,Y-.14,.05);re(bi[1],w+.5,.05,.12,0,-Y+.14,.05);re(bi[2],.05,h+.5,.12,-X+.14,0,.05);re(bi[3],.05,h+.5,.12,X-.14,0,.05);tp.scale.y=Math.max(.5,w*.45);tp.position.set(0,h/2+.62,.52);",
  "br.geometry.dispose();br.geometry=jg([[w+.92,.24,.26,0,Y,.03],[w+.92,.24,.26,0,-Y,.03],[.24,h+.46,.26,-X,0,.03],[.24,h+.46,.26,X,0,.03]]);bi.geometry.dispose();bi.geometry=jg([[w+.5,.05,.12,0,Y-.14,.05],[w+.5,.05,.12,0,-Y+.14,.05],[.05,h+.5,.12,-X+.14,0,.05],[.05,h+.5,.12,X-.14,0,.05]]);if(tp){tp.scale.y=Math.max(.5,w*.45);tp.position.set(0,h/2+.62,.52)}");
at("작은 책 더미", "PH.forEach((p,i)=>{const n=[Math.sin(p.a),Math.cos(p.a)],s=i%2?1:-1,x=p.x", "PH.forEach((p,i)=>{if(i>7)return;const n=[Math.sin(p.a),Math.cos(p.a)],s=i%2?1:-1,x=p.x");
at("큰 책 더미", "[[-23,34,[1.3,1.2,1]],[24,20,[1.2,1.3]],[-24,-2,[1.4,1,1.1]],[24,-14,[1.3,1.2,1,.9]],[-22,-24,[1.2,1.2]]]", "[[-27.5,43,[1.3,1.2,1]],[27.5,43,[1.2,1.3]],[-28,8,[1.1,.9]],[28,-12,[1.2,1]],[-24,-26,[1.2,1.2]]]");
at("둘러볼 곳", "떠다니는 책에도 올라설 수 있어요'}]];", "떠다니는 책에도 올라설 수 있어요'},{n:'왼쪽 책장 앞',t:'책장 앞에도 사진이 한 줄로 서 있어요'},{n:'오른쪽 책장 앞',t:'책장 앞에도 사진이 한 줄로 서 있어요'},{n:'사진첩',o:7,t:'빛나는 책을 누르면 사진첩이 펼쳐져요'}]];");
at("둘러볼 차례", "`<button id=\"s${i}\"><span>", "`<button id=\"s${i}\" style=\"order:${s.o??i*2}\"><span>");
at("보는 자리", "const p=PH[i-4],s=(i-4)%2?1:-1,", "if(i==10){const b=ALB[1];return{e:V(b.x-8.4,3.3,b.z+1.2),y:-1.44,p:-.04,me:[27.6,b.z+1.7,-1.75]}}\n  const p=PH[i>7?i:i-4],s=i%2?1:-1,");
at("초점", "[14,26,20,0,9,9,9,14][cur]", "[14,26,20,0,9,9,9,14,9,9,8][cur]");

// ===== 벽 책장의 사진첩 =====
// 책장에 꽂힌 빛나는 책(ALB) 네 권. 가까이 가면 버튼이 나오고, 누르면 책이 빠져나오며 사진첩 창이 열려요. 전시 책에 넣은 사진(PAGES)을 그대로 써요.
at("사진첩 모양", "</style></head><body>", `#alb{border:0;padding:0;margin:auto;max-width:none;max-height:none;background:none;color:#4a3a26;overflow:visible;-webkit-user-select:none;user-select:none;touch-action:none}
#alb::backdrop{background:#0b111dd9}
body.rot #alb{position:fixed;left:50%;top:50%;margin:0;transform:translate(-50%,-50%) rotate(90deg)}
#alw{display:grid;gap:10px;justify-items:center}
#als{position:relative;display:flex;perspective:1800px;border-radius:8px;background:#6d2f27;padding:9px;box-shadow:0 18px 60px #000a}
#als .pg{position:relative;width:var(--pw);height:var(--ph);background:linear-gradient(90deg,#efe3c8,#faf3e2 18%,#faf3e2 82%,#efe3c8);display:grid;place-items:center;overflow:hidden}
#als .pg+.pg{box-shadow:inset 14px 0 18px -14px #4a351a88}
#als .two>.pg:first-child,#als .bk{box-shadow:inset -14px 0 18px -14px #4a351a88}
#als canvas{border:6px solid #fff;box-shadow:0 2px 10px #4a351a66;display:block}
#als small{position:absolute;bottom:4px;left:0;right:0;text-align:center;font-size:12px;color:#8a7552}
#als .pg b{font:700 26px/1.3 "Gowun Batang",serif;text-align:center;padding:0 14px}#als .pg p{margin:0;padding:0 18px;text-align:center;font-size:15px;word-break:keep-all}
#als .cv{align-content:center;gap:10px}
#alf{position:absolute;top:9px;transform-style:preserve-3d;pointer-events:none}
#alf>.pg{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden}#alf>.bk{transform:rotateY(180deg)}
#ala{display:flex;gap:8px;align-items:center}
#ala button,#albb{border:0;border-radius:8px;background:#f8f3e8;color:#22334a;font:inherit;font-size:15px;min-height:44px;padding:0 16px;cursor:pointer;white-space:nowrap}
#ala button:disabled{opacity:.4}#ala span{min-width:66px;text-align:center;color:#f8f3e8;font-size:15px}
#albb{pointer-events:auto;background:#6d2f27;color:#fdf3dc;font-size:16px;min-height:46px;padding:0 22px;box-shadow:0 2px 12px #22334a55}.low #albb{position:absolute;right:0;bottom:56px}
</style></head><body>`);
at("사진첩 버튼", '<footer><button id="open" hidden>책 펼치기</button>', '<footer><button id="open" hidden>책 펼치기</button><button id="albb" hidden>사진첩 꺼내기</button>');
at("사진첩 창", '<dialog id="book"', '<dialog id="alb" aria-label="지한이 사진첩"><div id="alw"><div id="als"></div><div id="ala"><button id="alp">이전</button><span id="aln" role="status"></span><button id="alx">다음</button><button id="alc">닫기</button></div></div></dialog>\n<dialog id="book"');
at("책장의 빛나는 책", " BOOKS.forEach(b=>b.q.userData.dyn=1);", ` const ALB=[[-31.95,18],[31.95,18],[-31.95,-5],[31.95,-5]].map(([x,z])=>{const g=new T.Group(),s=Math.sign(x),cm=leather('#8c3228'),y=2.95;g.position.set(x,y,z);g.userData.dyn=1;S.add(g);add(g,box(.9,1.78,.5,.05),cm);for(const e of[-.62,-.3,.3,.62])no(add(g,box(.92,.05,.52),brassM,0,e,0));no(add(g,box(.02,.34,.3),brassM,-s*.455,0,0));
  const gl=new T.Sprite(new T.SpriteMaterial({map:warmT,transparent:true,opacity:.4,depthWrite:false,blending:T.AdditiveBlending,fog:false}));gl.position.set(-s*1.1,0,0);gl.scale.setScalar(3.4);g.add(gl);const h=new T.Mesh(new T.BoxGeometry(2.6,3.4,2.6),new T.MeshBasicMaterial({visible:false}));g.add(h);h.userData.alb=1;return{g,gl,h,x,y,z,s,k:0,to:0}});
 BOOKS.forEach(b=>b.q.userData.dyn=1);`);
at("사진첩 열기", " $('open').onclick=openB;", ` $('open').onclick=openB;
 const alb=$('alb'),als=$('als');let sp=0,flip=0,albAt=null,albT=0;
 const albPages=()=>{const L=[null,...PAGES[rm]];return L},per=()=>SW>SH?2:1,spMax=()=>Math.ceil(albPages().length/per())-1;
 const page=i=>{const L=albPages(),d=document.createElement('div');d.className='pg';if(i==0){d.classList.add('cv');const b=document.createElement('b'),p=document.createElement('p');b.textContent='지한이 사진첩';p.textContent=L.length>1?\`사진 \${L.length-1}장이 들어 있어요\`:'아직 사진이 없어요. 전시 책에 사진을 넣으면 여기서 한 장씩 넘겨 볼 수 있어요';d.append(b,p)}
  else if(L[i]){const s=L[i].cv,k=Math.min(1,900/Math.max(s.width,s.height)),[c,g]=cv(s.width*k|0,s.height*k|0);g.imageSmoothingQuality='high';g.drawImage(s,0,0,c.width,c.height);const q=v=>parseFloat(als.style.getPropertyValue(v))||300,z=Math.min((q('--pw')-40)/s.width,(q('--ph')-56)/s.height);c.style.cssText=\`width:\${s.width*z+12|0}px;height:\${s.height*z+12|0}px;margin-bottom:10px\`;c.setAttribute('role','img');c.setAttribute('aria-label',\`\${i}번째 사진\`);const n=document.createElement('small');n.textContent=i;d.append(c,n)}return d};
 const spread=q=>{const n=per(),b=document.createElement('div');b.className=n==2?'two':'one';b.style.display='flex';for(let j=0;j<n;j++)b.append(page(q*n+j));return b};
 const albDraw=()=>{const n=per(),ph=Math.min(SH-(SH<480?92:150),n==2?(SW-60)/2*1.05:(SW-44)*1.3),pw=Math.min((SW-60)/n,ph*(n==2?1.15:.8));als.style.setProperty('--pw',Math.floor(pw)+'px');als.style.setProperty('--ph',Math.floor(ph)+'px');sp=Math.max(0,Math.min(spMax(),sp));als.replaceChildren(spread(sp));albNum()};
 const albNum=()=>{const n=per(),t=albPages().length-1,a=Math.max(1,sp*n),b=Math.min(t,sp*n+n-1);$('aln').textContent=t?(b>a?\`\${a}–\${b}\`:Math.min(a,t))+' / '+t:'';$('alp').disabled=sp<=0;$('alx').disabled=sp>=spMax()};
 /* 넘기는 종이: 앞면은 지금 쪽, 뒷면은 다음 쪽 */
 const turn=d=>{const q=sp+d;if(flip||q<0||q>spMax())return;note(d>0?79:76,.05,0,.7);const n=per(),old=sp;sp=q;if(still||!als.animate){albDraw();return}flip=1;const lo=Math.min(old,q),hi=lo+1,f=document.createElement('div');f.id='alf';const w=als.style.getPropertyValue('--pw');f.style.cssText=\`width:\${w};height:var(--ph);left:calc(9px + \${n==2?w:'0px'});transform-origin:0 50%\`;
  const A=page(lo*n+n-1),B=n==2?page(hi*n):document.createElement('div');B.classList.add('pg','bk');f.append(A,B);const base=document.createElement('div');base.style.display='flex';base.className=n==2?'two':'one';if(n==2)base.append(page(lo*2),page(hi*2+1));else base.append(page(hi));als.replaceChildren(base,f);albNum();
  const an=f.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(-180deg)'}],{duration:620,easing:'cubic-bezier(.45,.05,.35,1)',direction:d>0?'normal':'reverse',fill:'both'}),end=()=>{if(!flip)return;flip=0;if(alb.open)albDraw()};an.onfinish=an.oncancel=end;setTimeout(end,900)};
 const openAlb=b=>{if(albAt||dlg.open||alb.open)return;albAt=b;b.to=1;stick.x=stick.y=0;setFly(false);for(const q in keys)keys[q]=0;[62,69,74,78,81].forEach((m,i)=>setTimeout(()=>note(m,.08,b.s*.4,2),i*110));clearTimeout(albT);albT=setTimeout(()=>{sp=0;flip=0;alb.showModal?alb.showModal():alb.setAttribute('open','');albDraw()},still?0:750)};
 alb.addEventListener('close',()=>{if(albAt)albAt.to=0;albAt=null;flip=0;als.replaceChildren()});addEventListener('resize',()=>{if(alb.open){flip=0;albDraw()}});
 $('alp').onclick=()=>turn(-1);$('alx').onclick=()=>turn(1);$('alc').onclick=()=>alb.close();$('albb').onclick=()=>{const b=albNear();if(b)openAlb(b)};
 alb.addEventListener('keydown',e=>{e.stopPropagation();if(e.code=='ArrowRight')turn(1);if(e.code=='ArrowLeft')turn(-1)});
 {let x0=null;als.addEventListener('pointerdown',e=>{x0=sx(e);try{als.setPointerCapture(e.pointerId)}catch{}});als.addEventListener('pointerup',e=>{if(x0==null)return;const d=sx(e)-x0,r=als.getBoundingClientRect(),m=rot?r.top+r.height/2:r.left+r.width/2;x0=null;turn(Math.abs(d)>24?(d<0?1:-1):sx(e)>m?1:-1)});als.addEventListener('pointercancel',()=>{x0=null})}
 const albNear=()=>ALB.find(b=>Math.hypot(pos.x-b.x,pos.z-b.z)<7.5&&pos.y<7),albTick=(t,dt)=>{const n=albNear();if($('albb').hidden!=!n)$('albb').hidden=!n;for(const b of ALB){b.k=ease(b.k,b.to,still?99:4.5,dt);b.g.position.x=b.x-b.s*b.k*1.5;b.g.rotation.y=b.s*b.k*.5;b.g.position.y=b.y+b.k*.25;b.gl.material.opacity=(b==n?.62:.36)+(still?0:Math.sin(t*2.2+b.z)*.12)+b.k*.35;b.gl.scale.setScalar(b==n?4.2:3.4)}};`);
at("사진첩 누르기", "if(h.length&&h[0].distance<34)openB()};", "if(h.length&&h[0].distance<34){openB();return}const q=ray.intersectObjects(ALB.map(b=>b.h),false)[0];if(q&&q.distance<30&&ALB.length)openAlb(ALB.find(b=>b.h==q.object))};");
at("사진첩 빛", "  {const b=BOOKS[rm],nr=Math.hypot(", "  albTick(t,dt);\n  {const b=BOOKS[rm],nr=Math.hypot(");
writeFileSync(file, s); console.log("gallery.html 에 넣었어요.");
