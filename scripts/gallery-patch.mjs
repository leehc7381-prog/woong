// 받은 사진 도서관 파일(gallery.html)에 우리 앱에서 더한 것을 넣어요: 눈 오는 메인 홀, 눈 언덕, 액자 50개와 번호판, 옆의 고래의 방(액자 50개, scripts/gallery-whale.js), 벽 책장의 사진첩, 휴대폰 줄무늬 고침.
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
  "normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}${SNOW[k]?`\\n{float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y;vec4 s1=texture2D(uN,vW.xz*.021+.13),s2=texture2D(uN,vW.xz*.23);float sn=smoothstep(.5,.82,up+(s2.r-.5)*.25)*smoothstep(.12,.42,s1.r*.6+s2.r*.4+${F(SNOW[k]-1)});${k=='floor'?'sn*=1.-.78*inP;sn=max(sn,.3*jt*step(.3,s2.r));sn=max(sn,smoothstep(44.,51.,vW.z)*(1.-.45*inP));':''}diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.78,.9)*(.9+.2*s2.b),sn*.94);roughnessFactor=mix(roughnessFactor,.85,sn);metalnessFactor*=1.-sn;}`:''}`)}");
at("쌓이는 재질", " const F=x=>{const s=String(", ` ${MARK}\n const SNOW={floor:1,stone:1.1,marble:1.1,leather:1.05,paper:1,wood:1,brass:1.05,iron:1.15};\n const F=x=>{const s=String(`);

// 2. 내리는 눈: 보는 사람 둘레의 상자 안에서만 돌려써서 알갱이가 적어도 어디서나 내려요.
at("내리는 눈", " /* 떠다니는 빛 알갱이 */", ` /* 내리는 눈 */
 {const n=M?2600:4200,p=[],s=[];for(let i=0;i<n;i++){p.push(rr(0,36),rr(0,20),rr(0,36));s.push(R())}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('s',new T.Float32BufferAttribute(s,1));
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,uniforms:{uT:U,k:{value:1}},vertexShader:'attribute float s;uniform float uT,k;varying float a;void main(){vec3 B=vec3(36.,20.,36.),p=position;p.y-=uT*(.75+.75*s);p.x+=sin(uT*(.35+.4*s)+s*40.)*.7+uT*.22;p.z+=cos(uT*(.3+.3*s)+s*23.)*.6;vec3 c=cameraPosition+vec3(0.,2.,0.);p=mod(p-c+B*.5,B)+c-B*.5;vec4 v=modelViewMatrix*vec4(p,1.);float d=-v.z;a=smoothstep(1.5,4.,d)*(1.-smoothstep(12.,18.,length(p.xz-c.xz)))*(.55+.4*s);float z=k*clamp((.06+.065*s)/max(d,.1),0.,.03);gl_PointSize=max(z,5.);a*=min(1.,z/5.*1.15);gl_Position=projectionMatrix*v;}',fragmentShader:'varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.9,.95,1.,max(0.,exp(-d*d*3.2)*1.08-.045)*a);}'});
 const o=new T.Points(g,m);o.frustumCulled=false;o.onBeforeRender=()=>{const h=ren.getRenderTarget()?.height||SH;m.uniforms.k.value=h/Math.tan(cam.fov*Math.PI/360)/2;m.uniformsNeedUpdate=true};S.add(o)}
 /* 떠다니는 빛 알갱이 */`);

// 3. 겨울밤 빛: 달빛은 조금 더 차갑고 밝게, 먼 곳은 눈안개로 뿌옇게. 등불은 그대로 따뜻하게 둬요.
at("겨울 하늘빛", "hemi.color.set('#7f95c4');hemi.groundColor.set('#2c2420');hemi.intensity=.62;", "hemi.color.set('#8fa9d8');hemi.groundColor.set('#39404f');hemi.intensity=.72;");
at("눈안개", "S.fog.color.set('#141b29');S.fog.density=.0105;", "S.fog.color.set('#1c2740');S.fog.density=.0125;");

// 4. 두툼하게 얹힌 눈: 액자 위와 가로등(갓, 굽은 팔, 기둥 끝)은 색만으로는 티가 안 나서 진짜 덩어리를 올려요.
at("눈 덩어리", " const goldM=mat(", ` const snowM=mat('#e4edfb',{k:'plain',emissive:'#8ea6d0',emissiveIntensity:.3}),drift=(q,w,d,h)=>{const nx=36,na=10,P=[],I=[];for(let i=0;i<=nx;i++){const u=i/nx*2-1,e=Math.pow(Math.max(0,1-Math.pow(Math.abs(u),7)),.5),n=.78+.2*Math.sin(u*5+q*2.1)+.13*Math.sin(u*13+q*4.7)+.07*Math.sin(u*29+q),dr=(.05+.1*Math.max(0,Math.sin(u*9+q*3)*Math.sin(u*4+q)))*e;for(let j=0;j<=na;j++){const a=j/na*Math.PI;P.push(u*w/2,j==0||j==na?-dr:Math.sin(a)*h*n*e+.012,Math.cos(a)*d*(.5+.04*Math.sin(u*17+q))*(.8+.2*e))}}for(let i=0;i<nx;i++)for(let j=0;j<na;j++){const a=i*(na+1)+j,b=a+na+1;I.push(a,a+1,b,b,a+1,b+1)}const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(P,3));G.setIndex(I);G.computeVertexNormals();return G};
 const goldM=mat(`);
at("가로등 눈", "add(h,cap,im);add(h,cup,im);", "add(h,cap,im);add(h,cup,im);no(add(h,capS,snowM,0,.012,0));no(add(g,armS,snowM));no(add(g,topS,snowM,0,3.2,0));no(add(g,ringS,snowM,0,.1,0));");
at("가로등 눈 모양", " L.forEach(([x,z],i)=>{const g=new T.Group(),y=H(x,z),side", ` const capS=la([[.001,.39],[.035,.375],[.085,.325],[.15,.27],[.215,.205],[.25,.145],[.245,.1],[.2,.09]],18),armS=tub([[.1,2.79,0],[.2,2.925,0],[.4,3.04,0],[.58,2.985,0],[.665,2.87,0]],.036),topS=la([[.001,.1],[.05,.085],[.085,.04],[.08,-.01],[.03,-.03]],14),ringS=la([[.4,-.03],[.34,.05],[.25,.12],[.16,.17],[.12,.17]],18);
 L.forEach(([x,z],i)=>{const g=new T.Group(),y=H(x,z),side`);

// ===== 눈 언덕 =====
// 입구 뒤로 홀을 12만큼 늘리고, 뒷벽 앞에 언덕을 쌓아요. 꼭대기에서는 안개를 걷어서 전시관이 끝까지 보여요.
at("언덕 모양", "const H=(x,z)=>MH*(1-sm(14,25,Math.hypot(x,z-MZ))),", "const H=(x,z)=>MH*(1-sm(14,25,Math.hypot(x,z-MZ)))+9*(1-sm(2.5,16.5,Math.hypot(x*.75,Math.min(0,z-61)))),");
at("언덕 바닥", "const W=68,L=124,Z0=60,G=new T.PlaneGeometry(W,L,68,124)", "const W=68,L=136,Z0=72,G=new T.PlaneGeometry(W,L,102,204)");
at("늘린 벽 1", "ms=mk(120),", "ms=mk(132),");
at("늘린 벽 2", "new T.PlaneGeometry(120,HT),ms,s*33,HT/2,0)", "new T.PlaneGeometry(132,HT),ms,s*33,HT/2,6)");
at("뒷벽", "mb,0,HT/2,60)", "mb,0,HT/2,72)");
at("늘린 기둥", "for(let z=60;z>=-60;z-=12)", "for(let z=72;z>=-60;z-=12)");
at("늘린 선반 1", "bx(s*32.3,y,0,1.8,.5,120)", "bx(s*32.3,y,6,1.8,.5,132)");
at("늘린 선반 2", "bx(s*32.6,y-.08,0,1.0,.16,120)", "bx(s*32.6,y-.08,6,1.0,.16,132)");
at("늘린 책", "for(let z=-59;z<59;)", "for(let z=-59;z<71;)");
at("언덕 가로등", "L.push([-5.2,-26],[5.2,-26],[-10.5,-32],[10.5,-32]);", "L.push([-5.2,-26],[5.2,-26],[-10.5,-32],[10.5,-32],[4.6,60.5]);");
at("언덕 등불", "uL.value[i].set(w.x,w.y,w.z,5.2)", "uL.value[i>13?i+3:i].set(w.x,w.y,w.z,5.2)");
at("걷는 끝", "Math.min(48,pos.z)", "Math.min(66,pos.z)");
at("보는 끝", "Math.min(58.5,want.z)", "Math.min(70.5,want.z)");
at("언덕 안개", "  if(first){me.visible=false;", "  {const u=sm(8,12.5,P.y)*sm(48,60,P.z);S.fog.density=.0125-.0075*u;hillF=46*u}\n  if(first){me.visible=false;");
at("언덕 초점 1", " const draw=()=>{", " let hillF=0;const draw=()=>{");
at("언덕 초점 2", "[cur]||14)-comp", "[cur]||14)+hillF-comp");

// ===== 휴대폰 줄무늬 =====
// 빗살무늬의 원인 둘: 그늘(AO)을 반 해상도에서 빗금 모양 잡음으로 계산한 것, 책 옆면의 촘촘한 종이 줄이 화면 점보다 가늘어서 생긴 물결무늬.
at("종이 줄", "+.37);float hh=t1.r*.55+t1.b*.45;`)+`diffuseColor", "+.37);${k=='paper'||k=='wood'?`t1=mix(vec4(.5,.25,.5,1.),t1,1.-smoothstep(.1,.35,length(vec2(dFdx(uv.y),dFdy(uv.y)))*${F(d.sc[1]*8)}));`:''}float hh=t1.r*.55+t1.b*.45;`)+`diffuseColor");
at("종이 줄 굵기", "paper:{sc:[.045,19],", "paper:{sc:[.045,5],");
at("그늘 잡음", "float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;", "vec2 gc=mod(floor(gl_FragCoord.xy),2.);float a=(gc.x+gc.y*2.)*.655;");   // 2×2 로 되풀이해서 아래 네 점 평균이면 딱 지워져요
at("그늘 평균", "vec2 q=px*1.6;float oc=(texture2D(o2,v+q*vec2(1.,.4)).r+texture2D(o2,v+q*vec2(-.4,1.)).r+texture2D(o2,v+q*vec2(-1.,-.4)).r+texture2D(o2,v+q*vec2(.4,-1.)).r)*.25;", "vec2 q=px*.5;float oc=(texture2D(o2,v+q*vec2(1.,1.)).r+texture2D(o2,v+q*vec2(-1.,1.)).r+texture2D(o2,v+q*vec2(-1.,-1.)).r+texture2D(o2,v+q*vec2(1.,-1.)).r)*.25;");
at("휴대폰은 그늘 끄기", "fo:{value:9},on:{value:1}}", "fo:{value:9},on:{value:M?0:1}}");
// 계단처럼 거친 가장자리: 그늘을 끈 만큼 해상도를 올리고, 밝기 차가 큰 가장자리만 부드럽게 이어요 (사진 안쪽은 건드리지 않아요)
at("해상도 1", "ren.setPixelRatio(Math.min(devicePixelRatio,M?1.4:1.8));ren.shadowMap", "ren.setPixelRatio(Math.min(devicePixelRatio,M?2.1:1.8));ren.shadowMap");
at("해상도 2", "slow=0,pr=Math.min(devicePixelRatio,M?1.4:1.8)", "slow=0,pr=Math.min(devicePixelRatio,M?2.1:1.8)");
at("해상도 낮추기", "slow=Math.max(0,slow+(dt>.03?1:-1));", "slow=clock<5?0:Math.max(0,slow+(dt>.03?1:-1));");   // 처음 켜질 때 잠깐 느린 것은 세지 않아요
at("해상도 바닥", "if(slow>50&&pr<=1&&pr>.75&&!comp.uniforms.on.value){pr=.75;ren.setPixelRatio(pr);fit();slow=0}", "");
at("가장자리", "void main(){vec4 o=texture2D(t,v);vec3 c=o.rgb,g=texture2D(b,v).rgb;", `vec3 tm(vec2 p){vec3 q=max(texture2D(t,p).rgb,0.);return q/(1.+q);}float lu(vec3 q){return dot(q,vec3(.3,.55,.15));} vec3 aa(vec2 p,vec3 c0){vec2 e=px*.5;vec3 m=c0/(1.+c0);float a=lu(tm(p+e*vec2(-1.,1.))),b2=lu(tm(p+e)),c2=lu(tm(p-e)),d=lu(tm(p+e*vec2(1.,-1.))),l=lu(m),lo=min(l,min(min(a,b2),min(c2,d))),hi=max(l,max(max(a,b2),max(c2,d)));if(hi-lo<max(.02,hi*.1))return c0; vec2 r=vec2((c2+d)-(a+b2),(a+c2)-(b2+d));r=clamp(r/(min(abs(r.x),abs(r.y))+max((a+b2+c2+d)*.03,.004)),-6.,6.)*e;vec3 A=.5*(tm(p-r*.1667)+tm(p+r*.1667)),B=A*.5+.25*(tm(p-r*.5)+tm(p+r*.5));float h=lu(B);A=h<lo||h>hi?A:B;return A/max(1.-A,.02);} void main(){vec4 o=texture2D(t,v);vec3 c=o.a>.98?aa(v,max(o.rgb,0.)):o.rgb,g=texture2D(b,v).rgb;`);

// ===== 액자 50개 =====
// 앞의 8개는 길가 자리 그대로라 이미 넣은 사진의 자리가 바뀌지 않아요. 9번째부터 양쪽 책장 앞에 한 줄씩 서요.
at("액자 자리", "const PH=[];for(let i=0;i<8;i++){const s=i%2?1:-1,z=25-i*6.6,x=px(z)+s*9.2,a=Math.atan2(-s*.78,.62),", `const jg=L=>{const P=[],N=[],I=[];for(const[a,b,c,x,y,z]of L){const g=box(a,b,c,Math.min(.03,Math.min(a,b,c)*.3)),p=g.attributes.position,n=g.attributes.normal,o=P.length/3;for(let i=0;i<p.count;i++){P.push(p.getX(i)+x,p.getY(i)+y,p.getZ(i)+z);N.push(n.getX(i),n.getY(i),n.getZ(i))}for(const i of g.index.array)I.push(i+o);g.dispose()}const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(P,3));G.setAttribute('normal',new T.Float32BufferAttribute(N,3));G.setIndex(I);return G};
 const PH=[];for(let i=0;i<50;i++){const s=i%2?1:-1,far=i>7,wall=i>29,n2=(i-8)>>1,z=wall?[30,18,-6,-18,-30,-42,-54,42,54,66][(i-30)>>1]:far?(n2<9?33-n2*10:[51,61][n2-9]):25-i*6.6,x=wall?s*30.9:far?s*27:px(z)+s*9.2,a=wall?-s*Math.PI/2:far?Math.atan2(-s*.86,.5):Math.atan2(-s*.78,.62),`);
at("액자 테두리", "br=[0,1,2,3].map(()=>add(f,box(1,1,1),goldM)),bi=[0,1,2,3].map(()=>no(add(f,box(1,1,1),ironM))),tp=no(", "br=add(f,box(1,1,1),goldM),bi=no(add(f,box(1,1,1),ironM)),tp=far?null:no(");   // 네 조각을 한 덩어리로 그려서 액자가 늘어도 느려지지 않게
at("액자 위 눈", "const re=(o,a,b,c,x,y,z)", "const sc=no(add(f,drift(i,1,.42,.3),snowM));add(g,box(1.5,.78,.1),goldM,0,.78,.31);const re=(o,a,b,c,x,y,z)");
// 번호판: 액자 아래 받침돌에 1~20번. 전시 책의 쪽 번호와 같아요. 스무 개를 그림 한 장, 한 덩어리로 그려요
at("번호판", " /* 큰 책 더미: 올라서서", ` /* [x, y, z, 방향, 앞으로 나온 만큼, 번호] */
 const plates=L=>{const nc=10,nl=Math.ceil(L.length/nc),W=160,HH=100,[c,k]=cv(nc*W,nl*HH),paint=()=>{k.fillStyle='#2b1f17';k.fillRect(0,0,c.width,c.height);k.textAlign='center';k.textBaseline='middle';L.forEach((l,i)=>{const x=i%nc*W,y=(i/nc|0)*HH;k.strokeStyle='#d9b06a';k.lineWidth=4;k.strokeRect(x+9,y+9,W-18,HH-18);k.fillStyle='#ffe9bd';k.font='700 72px "Gowun Batang",serif';k.fillText(l[5],x+W/2,y+HH/2+5)})};paint();const t=tex(c),P=[],U=[],I=[];
 L.forEach(([x,y,z,a,d],i)=>{const cs=Math.cos(a),sn=Math.sin(a),u=i%nc/nc,v=1-(i/nc|0)/nl;for(const[p,q]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const lx=p*.7;P.push(x+lx*cs+d*sn,y+q*.34,z-lx*sn+d*cs);U.push(u+(p+1)/2/nc,v-(1-q)/2/nl)}I.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3)});
 const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(P,3));G.setAttribute('uv',new T.Float32BufferAttribute(U,2));G.setIndex(I);const o=new T.Mesh(G,new T.MeshBasicMaterial({map:t,color:'#e6dccb'}));o.frustumCulled=false;S.add(o);document.fonts?.load('700 72px "Gowun Batang"','0123456789').then(()=>{paint();t.needsUpdate=true}).catch(()=>{})};
 plates(PH.map((p,i)=>i>29?[p.x,7.05,p.z,p.a,.2,i+1]:[p.x,H(p.x,p.z)+.78,p.z,p.a,.365,i+1]));
 /* 큰 책 더미: 올라서서`);
at("액자 등", "tb=[-1,1].map(()=>no(add(f,cyl(.014", "tb=far?[]:[-1,1].map(()=>no(add(f,cyl(.014");
at("액자 맞추기", "re(br[0],w+.92,.24,.26,0,Y,.03);re(br[1],w+.92,.24,.26,0,-Y,.03);re(br[2],.24,h+.46,.26,-X,0,.03);re(br[3],.24,h+.46,.26,X,0,.03);re(bi[0],w+.5,.05,.12,0,Y-.14,.05);re(bi[1],w+.5,.05,.12,0,-Y+.14,.05);re(bi[2],.05,h+.5,.12,-X+.14,0,.05);re(bi[3],.05,h+.5,.12,X-.14,0,.05);tp.scale.y=Math.max(.5,w*.45);tp.position.set(0,h/2+.62,.52);",
  "br.geometry.dispose();br.geometry=jg([[w+.92,.24,.26,0,Y,.03],[w+.92,.24,.26,0,-Y,.03],[.24,h+.46,.26,-X,0,.03],[.24,h+.46,.26,X,0,.03]]);bi.geometry.dispose();bi.geometry=jg([[w+.5,.05,.12,0,Y-.14,.05],[w+.5,.05,.12,0,-Y+.14,.05],[.05,h+.5,.12,-X+.14,0,.05],[.05,h+.5,.12,X-.14,0,.05]]);sc.scale.x=w+.96;if(wall)f.position.y=c;sc.position.set(0,Y+.115,.03);if(tp){tp.scale.y=Math.max(.5,w*.45);tp.position.set(0,h/2+.62,.52)}");
at("작은 책 더미", "PH.forEach((p,i)=>{const n=[Math.sin(p.a),Math.cos(p.a)],s=i%2?1:-1,x=p.x", "PH.forEach((p,i)=>{if(i>7)return;const n=[Math.sin(p.a),Math.cos(p.a)],s=i%2?1:-1,x=p.x");
at("큰 책 더미", "[[-23,34,[1.3,1.2,1]],[24,20,[1.2,1.3]],[-24,-2,[1.4,1,1.1]],[24,-14,[1.3,1.2,1,.9]],[-22,-24,[1.2,1.2]]]", "[[-27.5,42,[1.3,1.2,1]],[-28,8,[1.1,.9]],[28,-12,[1.2,1]]]");
at("둘러볼 곳", "떠다니는 책에도 올라설 수 있어요'}]];", "떠다니는 책에도 올라설 수 있어요'},{n:'왼쪽 책장 앞',t:'책장 앞에도 사진이 한 줄로 서 있어요'},{n:'오른쪽 책장 앞',t:'책장 앞에도 사진이 한 줄로 서 있어요'},{n:'사진첩',o:7,t:'벽 위 발판이에요. 빛나는 책을 누르면 사진첩이 펼쳐져요'},{n:'눈 언덕',o:1,t:'언덕 위에서 전시관이 한눈에 보여요'}]];");
at("둘러볼 차례", "`<button id=\"s${i}\"><span>", "`<button id=\"s${i}\" style=\"order:${s.o??i*2}\"><span>");
at("보는 자리", "const p=PH[i-4],s=(i-4)%2?1:-1,", "if(i==11)return{e:V(-1.5,14.6,70.2),y:0,p:-.17,me:[-.4,58.6,0]};if(i==10){const b=albAt||albNear()||ALB[1],s=b.s;return{e:V(b.x-s*8.4,b.y+1.6,b.z+1.2),y:-s*1.44,p:-.1,me:[s*29,b.z+3.1,-s*1.75,10.25]}}\n  const p=PH[i>7?i:i-4],s=i%2?1:-1,");
at("초점", "[14,26,20,0,9,9,9,14][cur]", "[14,26,20,0,9,9,9,14,9,9,8,16][cur]");

at("빛 알갱이 섞기", "transparent:true,depthWrite:false,uniforms:{uT:U},vertexShader:'uniform float uT;varying float a;void main(){vec3 p=position;p.x+=sin(uT*.3", "transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,uniforms:{uT:U},vertexShader:'uniform float uT;varying float a;void main(){vec3 p=position;p.x+=sin(uT*.3");   // 작은 점은 가장자리 다듬기에서 빼요 (다듬으면 x자로 보여요)
at("사진 보는 거리", "(p.h+(tall?2.6:1.7))/2", "(p.h+(tall?3.2:2.9))/2");   // 아래 번호판까지 보이게
at("사진 보는 높이", "e:V(p.x+n[0]*d,p.y+.1,p.z+n[1]*d)", "e:V(p.x+n[0]*d,p.y-.45,p.z+n[1]*d)");
at("빛 알갱이", "gl_PointSize=min(12.,46./-v.z);", "float z=min(12.,46./-v.z);gl_PointSize=max(z,5.);a*=min(1.,z/5.*1.2);");

// 9번째 액자부터는 가볍게: 받침대는 바닥과 함께 합치고, 뒤판은 테두리와 한 덩어리로. 31번째부터는 벽에 걸려요(받침 없음)
at("액자 받침", "add(g,box(5.6,.35,1.5),stone2,0,.17,0);const bs=add(g,box(1,1.0,.7),stoneM,0,.85,-.05),f=new T.Group();bs.userData.dyn=f.userData.dyn=1;", "if(!wall)add(g,box(5.6,.35,1.5),stone2,0,.17,0);const bs=wall?null:add(g,box(far?3.4:1,1.0,.7),stoneM,0,.85,-.05),f=new T.Group();f.userData.dyn=1;if(!far)bs.userData.dyn=1;");
at("액자 뒤판", "gd=add(f,box(1,1,.12),shelfM,0,0,-.09),", "gd=far?null:add(f,box(1,1,.12),shelfM,0,0,-.09),");
at("액자 안쪽 테", "bi=no(add(f,box(1,1,1),ironM)),", "bi=far?null:no(add(f,box(1,1,1),ironM)),");
at("번호판 자리", "add(g,box(1.5,.78,.1),goldM,0,.78,.31);", "wall?add(g,box(1.5,.78,.1),goldM,0,7.05,.145):add(g,box(1.5,.78,.1),goldM,0,.78,.31);");
at("액자 빛", "q.position.set(0,3.5,-.5);q.scale.setScalar(12);g.add(q);const o=", "q.position.set(0,3.5,-.5);q.scale.setScalar(12);if(!far)g.add(q);const o=");
at("액자 부딪힘", "solid(x,z,a,2.8,.75,y+.35);solid(x,z,a,2.8,.3,y+5.8);const so=solids[solids.length-1];", "if(!wall){solid(x,z,a,2.8,.75,y+.35);solid(x,z,a,2.8,.3,y+5.8)}const so=wall?{}:solids[solids.length-1];");
at("액자 맞춤 1", "const fitTo=ar=>{let w", "const fitTo=ar=>{if(o.ar===ar)return;o.ar=ar;let w");
at("액자 맞춤 2", "const c=1.7+h/2;f.position.y=c;", "const c=wall?7.95+h/2:1.7+h/2;f.position.y=c;");
at("액자 맞춤 3", "gd.scale.set(w+.8,h+.8,1);", "if(gd)gd.scale.set(w+.8,h+.8,1);");
at("액자 맞춤 4", "[.24,h+.46,.26,X,0,.03]]);bi.geometry.dispose();bi.geometry=jg(", "[.24,h+.46,.26,X,0,.03],...(far?[[w+.8,h+.8,.1,0,0,-.09]]:[])]);if(bi)bi.geometry.dispose();if(bi)bi.geometry=jg(");
at("액자 맞춤 5", "re(bs,Math.max(1.5,w*.86),1,.7,0,.85,-.05);", "if(!far)re(bs,Math.max(1.5,w*.86),1,.7,0,.85,-.05);");

// ===== 벽 책장의 사진첩 =====
// 액자에 가리지 않게 양쪽 벽 높은 곳(10.25)에 나무 발판을 달고, 그 앞 책장에 빛나는 책(ALB)을 한 권씩 꽂아요. 떠 있는 책 계단으로 걸어 올라가요. 가까이 가면 버튼이 나오고, 누르면 둘레의 책들이 새처럼 날아 나와 맴돌고,
// 사진첩이 빙 돌며 앞으로 와서 펼쳐진 다음 창이 열려요. 움직이는 동안 화면을 한 번 더 누르면 바로 열려요. 닫으면 거꾸로 돌아가 꽂혀요. 전시 책에 넣은 사진(PAGES)을 그대로 써요.
at("사진첩 모양", "</style></head><body>", `#alb{border:0;padding:0;margin:auto;max-width:none;max-height:none;background:none;color:#4a3a26;overflow:visible;-webkit-user-select:none;user-select:none;touch-action:none}
#alb::backdrop{background:#0b111dd9}
body.rot #alb{position:fixed;left:50%;top:50%;margin:0;transform:translate(-50%,-50%) rotate(90deg)}
@media (prefers-reduced-motion:no-preference){#alb[open] #alw{animation:albin .5s cubic-bezier(.2,.8,.3,1) both}#alb[open]::backdrop{animation:albbg .5s both}@keyframes albin{from{opacity:0;transform:scale(.55)}}@keyframes albbg{from{opacity:0}}}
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
at("발판", " /* 대표사진: 거대한 책 더미", ` /* 벽 발판과 책 계단, 발판 앞의 진짜 책장 */
 for(const s of[-1,1]){const Y=10.25,Z=6,wd=mat('#6b4a30',{k:'wood'});for(let i=0;i<6;i++)add(S,box(.86,.2,9.4),wd,s*(27.08+i*.88),Y-.1,Z);add(S,box(.3,.42,9.6),shelfM,s*26.6,Y-.25,Z);solid(s*29.3,Z,0,2.75,4.75,Y,Y-.5);
  for(const z of[-3.9,3.9]){add(S,box(5.6,.3,.34),shelfM,s*29.4,Y-.36,Z+z);const b=add(S,box(6.2,.28,.3),shelfM,s*29.3,Y-2.5,Z+z);b.rotation.z=s*-.75}
  const ps=[-4.6,-2.3,0,1.05,3.05,4.6].map(z=>[26.7,Z+z]).concat([[29.2,Z-4.6],[29.2,Z+4.6]]);for(const[x,z]of ps){add(S,cyl(.06,.075,1.1,10),shelfM,s*x,Y+.55,z);no(add(S,new T.SphereGeometry(.1,12,8),brassM,s*x,Y+1.16,z));no(add(S,new T.SphereGeometry(.13,12,8),snowM,s*x,Y+1.22,z)).scale.y=.5}
  for(const[a,b]of[[-4.6,1.05],[3.05,4.6]])for(const y of[.55,1])no(add(S,box(.07,.07,b-a),brassM,s*26.7,Y+y,Z+(a+b)/2));for(const z of[-4.6,4.6])for(const y of[.55,1])no(add(S,box(4.6,.07,.07),brassM,s*29,Y+y,Z+z));
  for(const y of[12.42,14.54])add(S,box(1.25,.14,10.4),shelfM,s*32.4,y,Z);for(const z of[-5.1,5.1])add(S,box(1.25,4.4,.16),shelfM,s*32.4,Y+2.15,Z+z);
  for(let j=0;j<2;j++)for(let z=-4.95;z<4.85;){const w=rr(.13,.3),h=rr(1.3,1.85);z+=w;if(!j&&z>-.42&&z<.55)continue;if(z>4.95)break;no(add(S,raw(.66,h,w*.95),leather(pick(COL)),s*(32.4+rr(-.05,.05)),Y+(j?2.25:0)+h/2,Z+z-w/2))}
  for(let i=0;i<11;i++){const x=s*(17.2+i*.92),y=.92*(i+1);add(S,box(1.25,.2,2.1),leather(COL[(i*3+(s>0?1:0))%12]),x,y-.1,Z+2.05,0,s*(i%2?.08:-.06));no(add(S,box(1.15,.1,1.95),cream,x,y-.24,Z+2.05))}
  const q=new T.Sprite(new T.SpriteMaterial({map:warmT,transparent:true,opacity:.3,depthWrite:false,blending:T.AdditiveBlending,fog:false}));q.position.set(s*30.6,Y+3.1,Z);q.scale.setScalar(7);S.add(q);uL.value[s<0?18:19].set(s*28.6,Y+3,Z+.6,15)}
 /* 대표사진: 거대한 책 더미`);
at("발판 빛", " const NL=18,", " const NL=20,");
at("발판 위 걷기", "pos.x=Math.max(-28,Math.min(28,pos.x));", "{const xl=pos.y>9.9&&Math.abs(pos.z-6)<4.8?30.9:28;pos.x=Math.max(-xl,Math.min(xl,pos.x))}");
at("책 계단 걷기", "const floor=(x,y,z)=>{let h=H(x,z);", "const floor=(x,y,z)=>{let h=H(x,z);{const u=Math.min(10.25,Math.abs(x)-16.28);if(u>.1&&Math.abs(x)<26.8&&Math.abs(z-8.05)<1.1&&y>u-1.3)h=Math.max(h,u)}");   // 계단은 비탈로 셈해서 걷기만 해도 올라가요
at("내리막", "vel.y<=0&&pos.y-g<.3)pos.y=g", "vel.y<=0&&pos.y-g<.6)pos.y=g");
at("발판 앞 떠다니는 책", "y=rr(8.6,15),g=new", "y=rr(8.6,15)+(i==3?9:0),g=new");
at("책장의 빛나는 책", " BOOKS.forEach(b=>b.q.userData.dyn=1);", ` const pageM=mat('#e2d0a8',{k:'paper',emissive:'#ffd9a0',emissiveIntensity:.32}),hinge=(g,s,d,h,w,cm,pm=cream)=>{const H2=[];for(const e of[-1,1]){const q=new T.Group();q.position.x=-s*d/2;g.add(q);no(add(q,box(d,h,w*.12,.02),cm,s*d/2,0,e*w*.44));no(add(q,box(d*.94,h*.95,w*.38),pm,s*d*.47,0,e*w*.2));H2.push([q,-s*e])}no(add(g,box(w*.1,h,w),cm,-s*d/2,0,0));return a=>H2.forEach(([q,k])=>q.rotation.y=k*a)};
 const ALB=[[-31.95,6],[31.95,6]].map(([x,z])=>{const g=new T.Group(),s=Math.sign(x),y=11.17;g.position.set(x,y,z);g.userData.dyn=1;S.add(g);const open=hinge(g,s,.9,1.78,.5,leather('#8c3228'),pageM);for(const e of[-.62,-.3,.3,.62])no(add(g,box(.03,.05,.52),brassM,-s*.475,e,0));no(add(g,box(.02,.34,.3),brassM,-s*.48,0,0));
  const gl=new T.Sprite(new T.SpriteMaterial({map:warmT,transparent:true,opacity:.4,depthWrite:false,blending:T.AdditiveBlending,fog:false}));gl.position.set(-s*1.1,0,0);gl.scale.setScalar(3.4);g.add(gl);const h=new T.Mesh(new T.BoxGeometry(2.6,3.4,2.6),new T.MeshBasicMaterial({visible:false}));g.add(h);
  /* 같이 날아 나오는 책 열네 권 */
  const fx=new T.Group();fx.visible=false;fx.userData.dyn=1;S.add(fx);const fr=Array.from({length:14},(_,i)=>{const q=new T.Group(),row=y+[0,2.12][(i>>1)%2],dz=(i%2?1:-1)*(.75+(i>>1)*.55);fx.add(q);return{q,op:hinge(q,s,.62,1.25,.24,leather(COL[i%12])),y:row,z:z+dz,d:.35+i*.085,a:i*2.4,r:1.9+(i%5)*.34,x:(i%3-1)*.55}});
  const pn=M?34:54,pg=new T.InstancedMesh(new T.PlaneGeometry(.3,.4),new T.MeshBasicMaterial({color:'#ffe9c4',side:T.DoubleSide,transparent:true,opacity:.95,fog:false}),pn);pg.frustumCulled=false;fx.add(pg);
  const dn=M?90:150,dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(new Float32Array(dn*3),3));const du=new T.Points(dg,new T.PointsMaterial({map:warmT,color:'#ffd9a0',size:.42,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}));du.frustumCulled=false;fx.add(du);return{g,gl,h,open,fx,fr,pg,du,x,y,z,s,T:0,to:0}});
 BOOKS.forEach(b=>b.q.userData.dyn=1);`);
at("사진첩 열기", " $('open').onclick=openB;", ` $('open').onclick=openB;
 const alb=$('alb'),als=$('als');let sp=0,flip=0,albAt=null,albT=0;
 const albPages=()=>{const L=[null,...PAGES[rm]];return L},per=()=>SW>SH?2:1,spMax=()=>Math.ceil(albPages().length/per())-1;
 const page=i=>{const L=albPages(),d=document.createElement('div');d.className='pg';if(i==0){d.classList.add('cv');const b=document.createElement('b'),p=document.createElement('p');b.textContent='지한이 사진첩';p.textContent=L.length>1?\`사진 \${L.length-1}장이 들어 있어요\`:'아직 사진이 없어요. 전시 책에 사진을 넣으면 여기서 한 장씩 넘겨 볼 수 있어요';d.append(b,p)}
  else if(L[i]){const s=L[i].cv,k=1000/Math.max(s.width,s.height),[c,g]=cv(s.width*k|0,s.height*k|0);g.imageSmoothingQuality='high';g.drawImage(s,0,0,c.width,c.height);if(L[i].src){const im=new Image();im.onload=()=>g.drawImage(im,0,0,c.width,c.height);im.src=L[i].src}const q=v=>parseFloat(als.style.getPropertyValue(v))||300,z=Math.min((q('--pw')-40)/s.width,(q('--ph')-56)/s.height);c.style.cssText=\`width:\${s.width*z+12|0}px;height:\${s.height*z+12|0}px;margin-bottom:10px\`;c.setAttribute('role','img');c.setAttribute('aria-label',\`\${i}번째 사진\`);const n=document.createElement('small');n.textContent=i;d.append(c,n)}return d};
 const spread=q=>{const n=per(),b=document.createElement('div');b.className=n==2?'two':'one';b.style.display='flex';for(let j=0;j<n;j++)b.append(page(q*n+j));return b};
 const albDraw=()=>{const n=per(),ph=Math.min(SH-(SH<480?92:150),n==2?(SW-60)/2*1.05:(SW-44)*1.3),pw=Math.min((SW-60)/n,ph*(n==2?1.15:.8));als.style.setProperty('--pw',Math.floor(pw)+'px');als.style.setProperty('--ph',Math.floor(ph)+'px');sp=Math.max(0,Math.min(spMax(),sp));als.replaceChildren(spread(sp));albNum()};
 const albNum=()=>{const n=per(),t=albPages().length-1,a=Math.max(1,sp*n),b=Math.min(t,sp*n+n-1);$('aln').textContent=t?(b>a?\`\${a}–\${b}\`:Math.min(a,t))+' / '+t:'';$('alp').disabled=sp<=0;$('alx').disabled=sp>=spMax()};
 /* 넘기는 종이: 앞면은 지금 쪽, 뒷면은 다음 쪽 */
 const turn=d=>{const q=sp+d;if(flip||q<0||q>spMax())return;note(d>0?79:76,.05,0,.7);const n=per(),old=sp;sp=q;if(still||!als.animate){albDraw();return}flip=1;const lo=Math.min(old,q),hi=lo+1,f=document.createElement('div');f.id='alf';const w=als.style.getPropertyValue('--pw');f.style.cssText=\`width:\${w};height:var(--ph);left:calc(9px + \${n==2?w:'0px'});transform-origin:0 50%\`;
  const A=page(lo*n+n-1),B=n==2?page(hi*n):document.createElement('div');B.classList.add('pg','bk');f.append(A,B);const base=document.createElement('div');base.style.display='flex';base.className=n==2?'two':'one';if(n==2)base.append(page(lo*2),page(hi*2+1));else base.append(page(hi));als.replaceChildren(base,f);albNum();
  const an=f.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(-180deg)'}],{duration:620,easing:'cubic-bezier(.45,.05,.35,1)',direction:d>0?'normal':'reverse',fill:'both'}),end=()=>{if(!flip)return;flip=0;if(alb.open)albDraw()};an.onfinish=an.oncancel=end;setTimeout(end,900)};
 const albShow=()=>{clearTimeout(albT);if(!albAt||alb.open)return;sp=0;flip=0;alb.showModal?alb.showModal():alb.setAttribute('open','');albDraw()};
 const openAlb=b=>{if(albAt||dlg.open||alb.open)return;albAt=b;b.to=1;$('albb').hidden=true;stick.x=stick.y=0;setFly(false);for(const q in keys)keys[q]=0;if(cur!=10||hop||Math.abs(ty)+Math.abs(tp)>.1||zf!=1)go(10);[57,62,64,66,69,71,74,76,78,81,83,86].forEach((m,i)=>setTimeout(()=>note(m,.05+i*.003,b.s*(.6-i*.1),1.8),250+i*150));[62,69,74,78].forEach(m=>setTimeout(()=>note(m,.07,0,3),2250));clearTimeout(albT);albT=setTimeout(albShow,still?0:3000)};
 alb.addEventListener('close',()=>{if(albAt)albAt.to=0;albAt=null;flip=0;als.replaceChildren()});addEventListener('resize',()=>{if(alb.open){flip=0;albDraw()}});
 $('alp').onclick=()=>turn(-1);$('alx').onclick=()=>turn(1);$('alc').onclick=()=>alb.close();$('albb').onclick=()=>{const b=albNear();if(b)openAlb(b)};
 alb.addEventListener('keydown',e=>{e.stopPropagation();if(e.code=='ArrowRight')turn(1);if(e.code=='ArrowLeft')turn(-1)});
 {let x0=null;als.addEventListener('pointerdown',e=>{x0=sx(e);try{als.setPointerCapture(e.pointerId)}catch{}});als.addEventListener('pointerup',e=>{if(x0==null)return;const d=sx(e)-x0,r=als.getBoundingClientRect(),m=rot?r.top+r.height/2:r.left+r.width/2;x0=null;turn(Math.abs(d)>24?(d<0?1:-1):sx(e)>m?1:-1)});als.addEventListener('pointercancel',()=>{x0=null})}
 const albNear=()=>ALB.find(b=>Math.hypot(pos.x-b.x,pos.z-b.z)<7.5&&Math.abs(pos.y-10.25)<4),sg=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*x*(x*(x*6-15)+10)},albTick=(t,dt)=>{const n=albAt?null:albNear();if($('albb').hidden!=!n)$('albb').hidden=!n;
  for(const b of ALB){const s=b.s;b.T=still?b.to*3:Math.max(0,Math.min(3,b.T+(b.to?dt:-dt*1.7)));const T0=b.T,g=b.g,w1=sg(.25,1.05,T0),w2=sg(1.15,2.3,T0),op=sg(1.9,2.9,T0),sk=T0>0&&T0<.6?Math.sin(T0*70)*.05*(1-w1):0,tx=b.x-s*5,ty0=b.y+1.22,tz=b.z+.72;
   /* 사진첩: 들썩이다가 빠져나와, 한 바퀴 반 돌며 크게 앞으로 와서 펼쳐진다 */
   const x1=b.x-s*w1*1.9;g.position.set(x1+(tx-x1)*w2,b.y+w1*.35+(ty0-b.y-.35)*w2+Math.sin(w2*Math.PI)*1.1+(w2>0?Math.sin(t*1.7)*.04:0),b.z+sk+(tz-b.z)*w2);g.rotation.set(sk*1.5,s*(w2*(Math.PI*3-.13)+w1*.35*(1-w2)),Math.sin(w2*Math.PI)*.35);g.scale.setScalar(1-w2*.08);b.open(op*1.38);
   b.gl.material.opacity=(b==n?.55:.36)+(still?0:Math.sin(t*2.2+b.z)*.12)+Math.sin(Math.min(1,T0/3)*Math.PI)*.45-op*.2;b.gl.scale.setScalar((b==n?4.2:3.6)+w2*3.2);
   if(b.fx.visible!=T0>.01)b.fx.visible=T0>.01;if(!b.fx.visible)continue;const cx=b.x-s*3.6,cy=b.y+1.2,cz=b.z+.5;
   b.fr.forEach((f,i)=>{const w=sg(f.d,f.d+1.25,T0),e=Math.min(1,w*3),a=f.a+t*(.75+i%3*.12)*(i%2?1:.85),R1=f.r*(1.25-.25*w),ox=cx+f.x+Math.sin(a*2+i)*.35,oy=cy+Math.sin(a)*R1*.78,oz=cz+Math.cos(a)*R1*1.45,sx0=b.x+s*.45;f.q.visible=w>.002;f.q.position.set(sx0-s*e*1.1+(ox-sx0+s*1.1)*w,f.y+(oy-f.y)*w+Math.sin(w*Math.PI)*.7,f.z+(oz-f.z)*w);
    f.q.rotation.set(Math.sin(a)*.5*w,s*w*(Math.PI+Math.sin(a*.7)*.8),-Math.cos(a)*.45*w);f.op(w*(1.05+.42*Math.sin(t*9+i*1.9)));f.q.scale.setScalar(.92)});
   {const w=sg(1.3,2.1,T0),n0=b.pg.count;for(let i=0;i<n0;i++){const f=(t*.33+i*.618)%1,a=i*1.13+f*5+t*.3,R1=.5+f*4.2;D.position.set(tx+s*(.35+f*1.6),ty0+Math.sin(a)*R1*.7+f*.5,tz+Math.cos(a)*R1*1.2);D.rotation.set(t*1.3+i,a,t*.9+i*2);D.scale.setScalar(Math.max(.001,w*Math.sin(f*Math.PI)));D.updateMatrix();b.pg.setMatrixAt(i,D.matrix)}b.pg.instanceMatrix.needsUpdate=true}
   {const w=sg(.1,1.1,T0),q=b.du.geometry.attributes.position;for(let i=0;i<q.count;i++){const f=(t*.4+i*.618)%1,a=i*1.13+f*7,R1=(.3+f*2.6)*w;q.setXYZ(i,g.position.x-s*.3+s*(1-f)*(1-w2)*1.2,g.position.y+Math.sin(a)*R1,g.position.z+Math.cos(a)*R1*1.3)}q.needsUpdate=true;b.du.material.opacity=w*.75}}};`);
at("사진첩 누르기", "if(h.length&&h[0].distance<34)openB()};", "if(h.length&&h[0].distance<34){openB();return}if(albAt){albShow();return}const q=ray.intersectObjects(ALB.map(b=>b.h),false)[0];if(q&&q.distance<30&&ALB.length)openAlb(ALB.find(b=>b.h==q.object))};");
at("사진첩 빛", "  {const b=BOOKS[rm],nr=Math.hypot(", "  albTick(t,dt);\n  {const b=BOOKS[rm],nr=Math.hypot(");

// ===== 대표사진 걸개와 붉은 말 =====
const span = (what, from, to, put) => { const i = s.indexOf(from), j = s.indexOf(to, i); if (i < 0 || j < 0 || s.indexOf(from, i + 1) > 0) { console.error(`고칠 자리를 못 찾았어요: ${what}`); process.exit(1); } s = s.slice(0, i) + put + s.slice(j); };
// 대표사진은 성벽에 길게 늘어뜨린 걸개(태피스트리)에 걸어요. 천은 주름지지만 사진 자리의 주름은 아주 얕아서 얼굴이 일그러지지 않아요.
span("걸개", " const f=new T.Group();hall.add(f);const W=4.5,", " const q=new T.Sprite(addB(.3));q.position.set(0,HB+9,HZ-4);", ` const W=BW,Hh=W*1203/1050,cy=BY+Hh/2,TOP=BY+Hh+1.7,CW=W+4.4,BZ=HZ-1.7;
 /* 뒤의 성벽: 돌벽, 금빛 몰딩, 양쪽 기둥 */
 {const ap=(w,h,k)=>{const q=new T.Shape();q.moveTo(-w,0);q.lineTo(-w,h);q.bezierCurveTo(-w,h+w*k*.75,-w*.42,h+w*k,0,h+w*k);q.bezierCurveTo(w*.42,h+w*k,w,h+w*k*.75,w,h);q.lineTo(w,0);q.lineTo(-w,0);return q},w=CW/2+2.6,h0=TOP-1.2-MH,K=.42,ex=(a,b,c,m,z)=>add(S,new T.ExtrudeGeometry(ap(a,b,c),{depth:z[1],bevelEnabled:false,curveSegments:28}),m,0,MH,BZ+z[0]);
  ex(w,h0,K,trim,[-2,1]);ex(w-1.1,h0,K,mat('#94897a',{k:'stone'}),[-1.1,.4]);
  const e=[];for(let i=0;i<=48;i++){const u=i/48,a=1-u,W1=w-.55,p=u<.5?[[-W1,h0],[-W1,h0+W1*K*.75],[-W1*.42,h0+W1*K],[0,h0+W1*K]]:[[0,h0+W1*K],[W1*.42,h0+W1*K],[W1,h0+W1*K*.75],[W1,h0]],t=u<.5?u*2:u*2-1,b=[(1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3];e.push(new T.Vector3(b.reduce((q,k,j)=>q+k*p[j][0],0),MH+b.reduce((q,k,j)=>q+k*p[j][1],0),BZ-.85))}add(S,new T.TubeGeometry(new T.CatmullRomCurve3(e),90,.16,8),gold);
  for(const x of[-1,1]){add(S,flute(.95,1.05,h0),trim,x*w,MH+h0/2,BZ-.7);add(S,box(2.7,1,2.4,.12),trim,x*w,MH+h0,BZ-.7);for(const y of[MH+7,MH+h0-1])add(S,new T.TorusGeometry(1.06,.13,8,36),gold,x*w,y,BZ-.7,Math.PI/2);const c=no(add(S,drift(3+x,2.7,2.3,.42),snowM,x*w,MH+h0+.5,BZ-.7));c.receiveShadow=false}
  solid(0,BZ-1.2,0,w+1,.9,TOP+8)}
 /* 천: 위는 봉에 걸려 반듯하고 아래로 갈수록 주름이 깊다. 아래 끝은 제비 꼬리 */
 const fold=(x,y)=>{const u=Math.min(1,Math.max(0,(TOP-y)/(TOP-BY+6))),e=sm(W/2-.6,CW/2,Math.abs(x)),l=sm(BY+1,BY-5,y);return .13*Math.sin(x*.62+.6)*u+(e*.2+l*.34)*Math.sin(x*2.3+Math.sin(y*.13)*1.2)*(.25+.75*u)},tail=x=>BY-3.2-3.8*Math.pow(Math.abs(x)/(CW/2),1.15);
 {const nx=110,ny=70,P=[],UV=[],I=[];for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){const x=(i/nx-.5)*CW,v=j/ny,y=TOP+(tail(x)-TOP)*v;P.push(x,y,BZ+fold(x,y));UV.push(i/nx,(y-(BY-7))/(TOP-BY+7))}for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;I.push(a,b,a+1,b,b+1,a+1)}const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(P,3));G.setAttribute('uv',new T.Float32BufferAttribute(UV,2));G.setIndex(I);G.computeVertexNormals();
  const cw=1024,HB2=TOP-BY+7,ch=Math.round(cw*HB2/CW),[c,g]=cv(cw,ch),X=x=>(x/CW+.5)*cw,Y=y=>(1-(y-(BY-7))/HB2)*ch,k=cw/CW;const gd=g.createLinearGradient(0,0,0,ch);gd.addColorStop(0,'#1c2f5e');gd.addColorStop(.7,'#182a58');gd.addColorStop(1,'#13214a');g.fillStyle=gd;g.fillRect(0,0,cw,ch);
  /* 바탕의 옅은 다마스크 무늬 */g.strokeStyle='rgba(150,172,226,.13)';g.lineWidth=k*.05;for(let r=0;r*1.6<HB2+2;r++)for(let q=-9;q<=9;q++){const x=X(q*2.4+(r%2?1.2:0)),y=r*1.6*k;g.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3;g.moveTo(x,y);g.quadraticCurveTo(x+Math.cos(a-.5)*k*.5,y+Math.sin(a-.5)*k*.5,x+Math.cos(a)*k*.68,y+Math.sin(a)*k*.68);g.quadraticCurveTo(x+Math.cos(a+.5)*k*.5,y+Math.sin(a+.5)*k*.5,x,y)}g.stroke()}
  /* 금실 테두리와 사진 둘레 */const gl='#d8b06a',pth=o=>{g.beginPath();g.moveTo(X(-CW/2+o),0);for(let i=0;i<=40;i++){const x=(i/40-.5)*(CW-2*o);g.lineTo(X(x),Y(tail(x)+o))}g.lineTo(X(CW/2-o),0);g.stroke()};g.strokeStyle=gl;g.lineJoin='round';g.lineWidth=k*.3;pth(.42);g.lineWidth=k*.07;pth(.82);
  const rc=(o,l)=>{g.lineWidth=k*l;g.strokeRect(X(-W/2-o),Y(BY+Hh+o),(W+2*o)*k,(Hh+2*o)*k)};rc(.2,.36);rc(.6,.07);
  /* 아래 자락 가운데의 별 */g.fillStyle=gl;const st=(x,y,r,n)=>{g.beginPath();for(let i=0;i<n*2;i++){const a=i*Math.PI/n-Math.PI/2,q=i%2?r*.42:r;g.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}g.fill()};for(const[x,y,r]of[[0,-1.75,.75],[-W*.27,-2.3,.5],[W*.27,-2.3,.5],[-W*.44,-3.6,.6],[W*.44,-3.6,.6]])st(X(x),Y(BY+y),r*k,8);
  const m=add(S,G,mat('#fff',{k:'cloth',side:T.DoubleSide,map:tex(c),emissive:'#fff',emissiveMap:tex(c),emissiveIntensity:.14,roughness:.8}));m.userData.dyn=1;
  /* 술 */const n=M?70:110,im=new T.InstancedMesh(new T.CylinderGeometry(.075,.11,.95,6),gold,n);for(let i=0;i<n;i++){const x=((i+.5)/n-.5)*(CW-.1),y=tail(x);D.position.set(x,y-.42,BZ+fold(x,y));D.rotation.set(0,0,Math.sin(i*7)*.05);D.scale.set(1,.9+.2*Math.abs(Math.sin(i*3.7)),1);D.updateMatrix();im.setMatrixAt(i,D.matrix)}im.frustumCulled=false;S.add(im)}
 /* 봉, 고리, 양쪽 끈과 큰 술 */
 {const L=CW+2.2,b=add(S,cyl(.27,.27,L,20),gold,0,TOP+.1,BZ+.05);b.rotation.z=Math.PI/2;for(const x of[-1,1]){add(S,new T.SphereGeometry(.55,24,16),gold,x*L/2,TOP+.1,BZ+.05);add(S,new T.ConeGeometry(.3,.9,16),gold,x*(L/2+.75),TOP+.1,BZ+.05,0,0,-x*Math.PI/2);const h=9,X0=x*(CW/2+.55);add(S,cyl(.07,.07,h,8),gold,X0,TOP-h/2,BZ+.25);add(S,new T.SphereGeometry(.32,16,12),gold,X0,TOP-h,BZ+.25);add(S,cyl(.24,.42,1.7,18),gold,X0,TOP-h-1.05,BZ+.25)}for(let i=0;i<13;i++)add(S,new T.TorusGeometry(.36,.09,8,20),gold,(i/12-.5)*(CW-.6),TOP+.1,BZ+.05,0,Math.PI/2);no(add(S,drift(5,L,.5,.24),snowM,0,TOP+.33,BZ+.05))}
 /* 사진: 천의 주름을 아주 얕게 따라간다. 휴대폰에서 줄무늬로 보이지 않게 그늘은 넣지 않는다 */
 {const G=new T.PlaneGeometry(W,Hh,72,48),p=G.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i)+cy;p.setZ(i,fold(x,y)+.09);}
  const hero=S.userData.hero=real(new T.MeshBasicMaterial({color:'#fff',fog:false,map:tex(((c,g)=>{g.fillStyle='#7d7363';g.fillRect(0,0,700,802);g.strokeStyle='#d9b87c';g.lineWidth=3;g.strokeRect(34,34,632,734);g.lineWidth=7;g.lineJoin='round';g.strokeRect(255,290,190,140);g.beginPath();g.arc(305,335,14,0,7);g.moveTo(266,418);g.lineTo(330,366);g.lineTo(365,396);g.lineTo(394,374);g.lineTo(434,412);g.stroke();return c})(...cv(700,802)))})),o=no(add(S,G,hero,0,cy,BZ));o.receiveShadow=false;o.userData.dyn=1}
`);
at("걸개 크기", "const HZ=-46,HK=2.5,HB=MH+5.9;", "const HZ=-46,HB=MH+5.9,BW=23,BY=17.5;");
at("걸개 빛무리", "q.position.set(0,HB+9,HZ-4);q.scale.set(52,52,1);", "q.position.set(0,BY+14,HZ-7);q.scale.set(86,80,1);");
at("걸개 빛", "uL.value[14].set(0,24,-34,190);", "uL.value[14].set(0,30,-30,330);");
at("걸개 책장", "D.position.set(Math.sin(g)*r*1.1,MH+h,HZ-1+(Math.cos(g)>0&&Math.abs(Math.sin(g)*r)<9?-3.4:Math.cos(g)*r*.45));", "{const x=Math.sin(g)*r*1.75;D.position.set(x,MH+h*1.25,HZ-1+(Math.abs(x)<17.5?(Math.cos(g)>0?-8:Math.cos(g)*8-4):Math.cos(g)*r*.45))}");
at("걸개 보는 자리", "if(i==1)return{e:V(0,HB+(tall?6:4.5),HZ+(tall?7.4/hf:21)),y:0,p:tall?.09:.17,", "if(i==1){const d=Math.max((BW/2+1)/hf,(BW*.573+3.6)/Math.tan(fov0*Math.PI/360));return{e:V(0,BY+BW*.573+.6,HZ-1.7+d),y:0,p:-.05,");
at("걸개 보는 자리 2", "me:[-6.4,HZ+2.7,-.4,HB]};", "me:[-6.4,HZ+2.7,-.4,HB]}}");
at("걸개 입구", "36+Math.cos(.3)*dist),y:0,p:-.08,me:[0,36,0]};", "36+Math.cos(.3)*dist),y:0,p:-.025,me:[0,36,0]};");
at("걸개 초점", "[14,26,20,0,9,9,9,14,9,9,8,16][cur]", "[14,36,24,0,9,9,9,14,9,9,8,16][cur]");
// 지한이가 태어난 해는 붉은 말의 해(병오년)예요. 말에는 눈이 쌓이지 않게 재질을 따로 둬서 붉은빛이 그대로 보여요.
at("붉은 말 재질", "KD={plain:{r:.8},", "KD={horse:{sc:[.35,.35],al:.5,ve:.4,bu:.012,r:.36,rv:.4,tri:1,rim:1},plain:{r:.8},");
at("붉은 말 색", "st=new T.Color('#e2dacb'),rd=new T.Color('#b4553f'),q=new T.Color();", "st=new T.Color('#a3190f'),rd=new T.Color('#2e0706'),q=new T.Color();");
at("붉은 말 그늘", "q.copy(st).lerp(rd,Math.min(.55,k*.8));", "{const X=pf[i*3];q.copy(st).lerp(rd,Math.min(.9,k*1.3+.75*sm(.75,.1,y)+.6*sm(-.95,-1.3,X)));if(y<.02)q.set('#c9964a')}");
at("붉은 말 빛", "hm=mat('#ffffff',{vertexColors:true,k:'marble'}),x=0,z=-32.5,a=.16,", "hm=mat('#ffffff',{vertexColors:true,k:'horse',emissive:'#5a0d06',emissiveIntensity:.22}),x=0,z=-34,a=.16,");
at("붉은 말 받침", "add(g,box(9.4,.8,5.2),stone2,0,.4,0);add(g,box(7.4,1.25,3.4),stoneM,0,1.42,0);add(g,box(7.7,.18,3.7),goldM,0,1.98,0);h.position.y=2.07;hm.color.set('#a9a198');g.userData.dyn=0;h.scale.setScalar(2.3);", "add(g,box(15.4,.7,6.6),stone2,0,.35,0);add(g,box(13.2,.95,4.9),stoneM,0,1.17,0);add(g,box(13.5,.18,5.2),goldM,0,1.7,0);h.position.y=1.79;g.userData.dyn=0;h.scale.setScalar(4.3);");
at("붉은 말 기운", "for(const q of[-2.2,2.2]){", "for(const q of[-4.2,4.2]){");
at("붉은 말 기운 2", "s.position.set(q,1.5,2.2);s.scale.set(5,2.6,1);", "s.position.set(q,1.6,3.2);s.scale.set(9,4.4,1);");
at("붉은 말 부딪힘", "solid(x,z,a,4.7,2.6,MH+.8);solid(x,z,a,3.8,1.85,MH+2.07);solid(x,z,a,2.05,.7,MH+5.8)", "solid(x,z,a,7.7,3.3,MH+.7);solid(x,z,a,6.75,2.6,MH+1.79);solid(x,z,a,3.8,1.3,MH+8.8)");
at("붉은 말 이름", "{n:'말 석상',t:'석상 앞 책을 펼치면 사진을 넣을 수 있어요'}", "{n:'붉은 말',t:'지한이가 태어난 해, 붉은 말이에요. 앞의 책을 펼치면 사진을 넣을 수 있어요'}");
at("붉은 말 보는 자리", "{const d=tall?5.7/hf:19;return{e:V(-3.2,MH+(tall?4.4:6.2),-32.5+d),y:-.16,p:tall?.02:-.055,", "{const d=tall?9/hf:25;return{e:V(-4,MH+(tall?11.5:7),-34+d),y:-.16,p:tall?-.1:.0,");

// ===== 카메라의 HEIC 사진: JPEG 로 바꿔서 꽂아요 (heic.js) =====
at("HEIC 바꾸기", "push(await load(f))", "push(await load(window.unHeic?await unHeic(f):f))");
at("HEIC 불러오기", '<script src="https://cdn.jsdelivr.net/npm/three@', '<script src="heic.js?v=1"></script><script src="https://cdn.jsdelivr.net/npm/three@');
// ===== 방 두 개: 메인 홀 옆 고래의 방 =====
// 방마다 장면(SC)·부딪히는 것(SO)·액자(SLOT)·사진(PAGES)·메뉴(STOPS)를 따로 두고, 들어가 있는 방(rm)의 것만 그리고 불러와요.
at("방 번호", " const M=Math.min(innerWidth,innerHeight)<600, ren=", " let rm=0;const M=Math.min(innerWidth,innerHeight)<600, ren=");
at("방 장면", " const S=new T.Scene(),cam=", " const S0=new T.Scene();let S=S0;const SC=[S0],SO=[],uR={value:0},cam=");
at("방 번호 2", " const rm=0,busy=false;", " const busy=false;");
at("바닥 높이", "const H=(x,z)=>MH*(", "const HW=(x,z)=>{const r=Math.hypot(x,z);return 6.4*sm(31.6,37.5,r)*(z>0?sm(3.6,8.8,Math.abs(x)):1)+11*sm(51.5,66,r)*(.8+.25*Math.sin(Math.atan2(x,z)*7))},H=(x,z)=>rm?HW(x,z):MH*(");
at("재질 더", "floor:{sc:[.3,.3],al:.36", "sand:{sc:[.35,.35],al:.2,bu:.02,r:.95},coral:{sc:[3,3],al:.25,bu:.01,r:.7,rim:1},whale:{sc:[.3,.3],al:.16,ve:.06,bu:.006,r:.5,rv:.2,rim:1},floor:{sc:[.3,.3],al:.36");
at("재질 색 더", " /* 앱에서 더한 것 (scripts/gallery-patch.mjs) */", ` /* 앱에서 더한 것 (scripts/gallery-patch.mjs) */
 /* 고래의 방 재질. EX 는 색, EN 은 요철. 모래 물결 자국, 바위의 이끼와 분홍 바닷말, 산호 폴립, 고래 살갗의 점과 긁힌 자국.
    fwidth 로 멀어지면 무늬를 지워서 휴대폰에서 빗살무늬가 생기지 않게 한다 */
 const uK={value:nT},uB={value:nT},uG={value:nT},uBk={value:0},EX={
  sand:'float rw=texture2D(uN,vW.xz*.021).r*15.+texture2D(uN,vW.xz*.09+.4).r*2.6,rp=dot(vW.xz,vec2(.6,.8))*5.6+rw,rf=(1.-smoothstep(.35,1.1,fwidth(rp)))*smoothstep(.25,.6,texture2D(uN,vW.xz*.013+.2).r+.12);vec4 s3=texture2D(uN,vW.xz*1.7);diffuseColor.rgb*=1.+.13*sin(rp+.7)*rf;diffuseColor.rgb*=.86+.3*s3.b;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.8,.68),step(.9,s3.b)*.35);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.68,.74,.68),smoothstep(.56,.8,t2.r)*.45);',
  stone:'if(uR>.5){float up=normalize(vQ).y;vec4 s3=texture2D(uN,vO.xz*.9+vO.y*.7),s4=texture2D(uN,vO.xy*.23+vO.z*.19+.5);diffuseColor.rgb*=.55+.95*smoothstep(.2,.75,hh);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.27,.1)*(.5+s3.r),smoothstep(.1,.7,up+(s3.r-.5)*1.3)*.75);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.17,.24)*(.6+s3.b*.8),smoothstep(.64,.8,s4.r)*.55);}',
  coral:'vec2 cu=uv*6.5,cf=fract(cu)-.5;float cw=1.-smoothstep(.25,.7,max(fwidth(cu.x),fwidth(cu.y))),cd=length(cf+(texture2D(uN,floor(cu)*.137).rb-.5)*.18);diffuseColor.rgb*=1.-.3*(1.-smoothstep(.1,.24,cd))*cw;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.93,.82),.2*smoothstep(.16,.26,cd)*(1.-smoothstep(.26,.38,cd))*cw);diffuseColor.rgb*=.72+.56*t2.r;',
  whale:'float bk=smoothstep(-.05,.45,vQ.y);vec4 s3=texture2D(uN,vO.xz*vec2(.9,.055)+.2),s4=texture2D(uN,vO.xz*.09+.6);vec2 wu=vO.xz*.85,wi=floor(wu);vec4 wh=texture2D(uN,(wi+.5)*.1931);float wr=.05+.2*wh.b*wh.b,wd=length(fract(wu)-.5+(wh.rg-.5)*.5);diffuseColor.rgb*=.78+.5*s4.r;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.66,.72),bk*(1.-smoothstep(wr*.6,wr,wd))*step(.45,wh.b)*.6);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.6,.66),bk*smoothstep(.72,.95,s3.g)*.22);roughnessFactorW=.34+.3*s4.r;'},
 EN={sand:'{vec2 rg=vec2(.6,.8)*cos(rp)*.3*rf;normal=normalize(normal-(viewMatrix*vec4(rg.x,0.,rg.y,0.)).xyz);}'};`);
at("재질 색 더 2", "`#include <roughnessmap_fragment>\\nroughnessFactor=clamp(", "`${k=='whale'?'float roughnessFactorW;':''}${EX[k]||''}\\n#include <roughnessmap_fragment>\\n${k=='whale'?'roughnessFactor=roughnessFactorW;':''}roughnessFactor=clamp(");
at("재질 요철 더", "normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}", "normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}${EN[k]||''}");
// 커스틱스: 물결을 지난 햇빛 그림(uK, gallery-whale.js 가 매번 새로 그림)을 햇빛에 곱해요. 그래서 그늘에는 안 비쳐요.
at("물결 빛 1", "Object.assign(s.uniforms,{uN,uL,uC});", "Object.assign(s.uniforms,{uN,uL,uC,uR,uK,uB,uG,uBk,uT:U});");
at("물결 빛 2", "let f='varying vec3 vO,vQ,vW;uniform sampler2D uN;", "let f='varying vec3 vO,vQ,vW;uniform sampler2D uN,uK,uB,uG;uniform float uR,uT,uBk;vec3 caus(vec3 w){vec2 p=(w.xz-w.y*vec2(.143,.229))/17.;float a=texture2D(uK,p).r,b='+(M?'a':'texture2D(uK,p+vec2(.0035,.0022)).r')+';return min(vec3(a,(a+b)*.5,b),vec3(4.));}';f+='");
at("물결 빛 3", "s.fragmentShader=f.replace('#include <opaque_fragment>',`{", "s.fragmentShader=f.replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );','getDirectionalLightInfo( directionalLight, directLight );if(uR>.5)directLight.color*=.16+.95*caus(vW);')).replace('#include <opaque_fragment>',`{");
// 구워 둔 빛: 하늘빛이 덜 드는 구석과 물건 밑은 어둡고, 아래를 보는 면은 바닥에서 되튄 빛깔을 받아요.
at("구운 빛", "s.fragmentShader=f.replace('#include <lights_fragment_begin>'", "s.fragmentShader=f.replace('#include <aomap_fragment>','if(uR>.5&&uBk>.5){vec3 nB=inverseTransformDirection(normal,viewMatrix);vec4 b4=texture2D(uB,(vW.xz+nB.xz*.45)/152.+.5);float hb=max(vW.y-b4.g/max(b4.b,.01),0.),ob=mix(clamp(b4.r/max(b4.b,.01),0.,1.),1.,smoothstep(0.,4.5,hb));ob=pow(ob,1.5);reflectedLight.indirectDiffuse*=.25+.85*ob;reflectedLight.indirectSpecular*=.3+.7*ob;reflectedLight.directDiffuse*=.72+.28*ob;vec3 bc=texture2D(uG,vec2(vW.x,-vW.z)/152.+.5,3.).rgb;reflectedLight.indirectDiffuse+=bc*material.diffuseColor*(.5-.5*nB.y)*exp(-hb*.05)*.9;}').replace('#include <lights_fragment_begin>'");
// 물은 붉은빛부터 삼켜요. 멀수록 푸르게.
// 물풀과 산호는 뒤에서 온 햇빛이 비쳐 보여요.
at("물빛", "#include <opaque_fragment>`)};", "${k=='cloth'||k=='coral'?'if(uR>.5)outgoingLight+=diffuseColor.rgb*diffuseColor.rgb*vec3(1.5,1.6,1.)*(.25+.75*caus(vW))*(.25+max(-dot(inverseTransformDirection(normal,viewMatrix),vec3(.138,.965,.221)),0.))*1.1;':''}if(uR>.5)outgoingLight*=exp(-length(vViewPosition)*vec3(.0125,.002,.0025));\n#include <opaque_fragment>`)};");
at("바다에는 눈 없음", "sn*.94);roughness", "sn*.94*(1.-uR));roughness");
at("바다에는 눈 없음 2", "metalnessFactor*=1.-sn;", "metalnessFactor*=1.-sn*(1.-uR);");
at("바다에는 눈 없음 3", ".85,sn);", ".85,sn*(1.-uR));");
at("문", " /* 대표사진: 거대한 책 더미", ` /* 옆방으로 가는 문. 물결이 일렁이는 아치 */
 const pearlT=(()=>{const[c,g]=cv(128,128),G=g.createRadialGradient(64,64,2,64,64,63);[[0,'#ffffffff'],[.2,'#ffffff99'],[.5,'#ffffff30'],[1,'#ffffff00']].forEach(q=>G.addColorStop(...q));g.fillStyle=G;g.fillRect(0,0,128,128);return tex(c)})();
 const portal=(x,y,z,a,label,c1,c2)=>{const g=new T.Group();g.position.set(x,y,z);g.rotation.y=a;S.add(g);const ar=(w,h,K)=>{const s=new K();s.moveTo(-w,0);s.lineTo(-w,h);s.absarc(0,h,w,Math.PI,0,true);s.lineTo(w,0);s.lineTo(-w,0);return s},o=ar(2.85,3,T.Shape);o.holes.push(ar(2.25,3,T.Path));add(g,new T.ExtrudeGeometry(o,{depth:.7,bevelEnabled:true,bevelSize:.06,bevelThickness:.06,bevelSegments:2,curveSegments:28}),mat('#a9b4b2',{k:'marble'}),0,0,-.35);
  for(const s of[-1,1]){add(g,box(1,.5,1.2),stoneM,s*2.55,.22,0);const b=add(g,new T.SphereGeometry(.34,18,12),goldM,s*2.55,3.2,.42);b.scale.z=.6}add(g,new T.TorusGeometry(2.55,.07,8,40,Math.PI),goldM,0,3,.42);
  const m=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{uT:U,uN,a:{value:new T.Vector3(...c1)},b:{value:new T.Vector3(...c2)}},vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 p;uniform float uT;uniform sampler2D uN;uniform vec3 a,b;void main(){vec2 q=p-vec2(0.,2.6);float r=length(q),n=texture2D(uN,p*.05+vec2(uT*.012,uT*.02)).r,w=min(texture2D(uN,p*.09+uT*.015).g,texture2D(uN,p*.11-uT*.012+.3).g),k=.5+.5*sin(r*4.-uT*1.6+n*5.);gl_FragColor=vec4(mix(b,a,clamp(n*.75+k*.22+(1.-r*.2)*.25,0.,1.))*1.15+w*w*vec3(1.6),1.);}'});const wt=new T.Mesh(new T.ShapeGeometry(ar(2.27,3,T.Shape),28),m);wt.position.z=.02;g.add(wt);
  const[c,k]=cv(512,112),paint=()=>{k.fillStyle='#2b1f17';k.fillRect(0,0,512,112);k.strokeStyle='#d9b06a';k.lineWidth=5;k.strokeRect(9,9,494,94);k.fillStyle='#ffe9bd';k.textAlign='center';k.textBaseline='middle';k.font='700 60px "Gowun Batang",serif';k.fillText(label,256,60)};paint();const t=tex(c),sg=new T.Mesh(new T.PlaneGeometry(3.1,.68),new T.MeshBasicMaterial({map:t,color:'#eee4d2'}));sg.position.set(0,6.02,.5);g.add(sg);add(g,box(3.25,.8,.12),goldM,0,6.02,.42);document.fonts?.load('700 60px "Gowun Batang"',label).then(()=>{paint();t.needsUpdate=true}).catch(()=>{});
  const q=new T.Sprite(new T.SpriteMaterial({map:pearlT,color:new T.Color(...c1),transparent:true,opacity:.3,depthWrite:false,blending:T.AdditiveBlending,fog:false}));q.position.set(0,3,.9);q.scale.setScalar(10);g.add(q)};
 portal(30.4,0,42,-Math.PI/2,'고래의 방',[.25,.95,1],[.02,.2,.36]);
 /* 대표사진: 거대한 책 더미`);
at("책 만들기 1", " const BOOKS=[],bookHit=[];", " const BOOKS=[],bookHit=[];let openBook,stand1;");
at("책 만들기 2", " const openBook=(g,x,y,z,cover)=>{", " openBook=(g,x,y,z,cover)=>{");
at("책 만들기 3", ",stand1=(g,pts,m,z)=>{", ";stand1=(g,pts,m,z)=>{");
at("액자 묶음", "SLOT=[[]];let solids=[];", "SLOT=[[],[]];let solids=SO[0]=[];");
at("사진 묶음", "const PAGES=[[]],NAME=['메인 홀'],", "const PAGES=[[],[]],NAME=['메인 홀','고래의 방'],TITLE=document.querySelector('h1').textContent,");
at("메뉴", "전시관이 한눈에 보여요'}]];", "전시관이 한눈에 보여요'},{n:'고래의 방',o:1,room:1}],\n[{n:'입구',t:'고래의 방이에요. 메인 홀 쪽 문으로 걸어가면 돌아갈 수 있어요'},{n:'고래 아래',t:'머리 위로 어미 고래와 아기 고래가 지나가요'},{n:'전시 책',book:1},{n:'첫 사진',t:'입구 왼쪽부터 시계 방향으로 돌아요'},{n:'언덕 위 사진',t:'23번부터는 산호 언덕 위에 있어요'},{n:'산호 언덕',t:'고래의 방이 한눈에 보여요'},{n:'고래 등에 타기',ride:1},{n:'메인 홀로',room:0}]];");
at("메뉴 누르기", "s.book?$('open').onclick():go(i))", "s.book?$('open').onclick():s.ride?rideW():s.room!=null?goRoom(s.room):go(i))");
at("바깥에서 부르기", "let stops=STOPS[0],cur=0,go=()=>{};", "let stops=STOPS[0],cur=0,go=()=>{},goRoom=()=>{},rideW=()=>{};");
at("고래의 방", " function view(i){", readFileSync(new URL("./gallery-whale.js", import.meta.url), "utf8").replace(" const goRoom=r=>", " goRoom=r=>").replace(" const rideW=()=>", " rideW=()=>") + " function view(i){");
at("방마다 보는 자리", "tall=cam.aspect<.8;\n  if(i==0)", "tall=cam.aspect<.8;if(rm&&i<100)return viewSea(i);\n  if(i==0&&!rm)");
at("사진 보는 자리", "const p=PH[i>7?i:i-4],s=i%2?1:-1,", "const p=i>99?(rm?PW:PH)[i-100]:PH[i>7?i:i-4],s=i%2?1:-1,");
at("사진 앞 글", "$('cap').textContent=stops[i].t;from=", "$('cap').textContent=stops[i]?.t||`${i-99}번 사진`;from=");
at("사진 앞 메뉴", "s=$('s'+i);n.scrollLeft=", "s=$('s'+i);if(s)n.scrollLeft=");
at("방마다 초점", "[14,36,24,0,9,9,9,14,9,9,8,16][cur]||14)", "(cur>99?9:rm?24:[14,36,24,0,9,9,9,14,9,9,8,16][cur])||14)");
at("계단은 메인 홀만", "if(u>.1&&Math.abs(x)<26.8", "if(!rm&&u>.1&&Math.abs(x)<26.8");
at("고래의 방 걷는 끝", "{const xl=pos.y>9.9", "if(rm){const r=Math.hypot(pos.x,pos.z);if(r>47.4){pos.x*=47.4/r;pos.z*=47.4/r}}else{const xl=pos.y>9.9");
at("고래의 방 보는 끝", "want.x=Math.max(-30.5,Math.min(30.5,want.x));", "if(rm){const r=Math.hypot(want.x,want.z);if(r>48.6){want.x*=48.6/r;want.z*=48.6/r}}else want.x=Math.max(-30.5,Math.min(30.5,want.x));");
at("가까운 액자", "Math.min(...PH.map(p=>", "Math.min(...(rm?PW:PH).map(p=>");
at("언덕 안개는 메인 홀만", "  {const u=sm(8,12.5,P.y)", "  door();if(!rm){const u=sm(8,12.5,P.y)");
at("방마다 움직임", "if(!still)leaves(t);if(!still){floaty", "if(rm){hillF=0;sea(still?0:t,dt)}if(!still&&!rm)leaves(t);if(!still&&!rm){floaty");
at("사진첩은 메인 홀만", "const n=albAt?null:albNear();if($('albb').hidden!=!n)$('albb').hidden=!n;", "const n=albAt||rm?null:albNear();if($('albb').hidden!=!n)$('albb').hidden=!n;if(rm)return;");
at("사진 누르면 다가가기", "if(albAt){albShow();return}const q=ray.intersectObjects(ALB.map(b=>b.h),false)[0];if(q&&q.distance<30&&ALB.length)openAlb(ALB.find(b=>b.h==q.object))};", "if(albAt){albShow();return}const q=rm?null:ray.intersectObjects(ALB.map(b=>b.h),false)[0],f=ray.intersectObjects(SLOT[rm].map(o=>o.m),false)[0];if(q&&q.distance<30&&!(f&&f.distance<q.distance)){openAlb(ALB.find(b=>b.h==q.object));return}if(f&&f.distance<60){const i=SLOT[rm].findIndex(o=>o.m==f.object);if(cur!=100+i)go(100+i)}};");
at("가림막 글", "#fade{", "#fade{display:grid;place-items:center;color:#eaf6fb;font-size:17px;");
at("가림막 세기", "transition:opacity .16s}", "transition:opacity .2s}");

// ===== 사진이 많아도 가볍게 =====
// 걸어 둔 사진은 작게(휴대폰 704, 그 밖 1024) 들고 있고, 앞에 선 사진 세 장만 원래 크기(1280)로 바꿔 끼워요.
at("사진 받기 1", "const load=f=>new Promise((ok,no)=>{const own=typeof f=='string',", "const LO=M?704:1024,small=(c,n)=>{const k=n/Math.max(c.width,c.height);if(k>=1)return c;const[d,g]=cv(Math.max(1,Math.round(c.width*k)),Math.max(1,Math.round(c.height*k)));g.imageSmoothingQuality='high';g.drawImage(c,0,0,d.width,d.height);c.width=c.height=1;return d};\n const load=(f,full)=>new Promise((ok,no)=>{const own=typeof f=='string',");
at("사진 받기 2", "im.onload=()=>{const w=im.naturalWidth,h=im.naturalHeight,k=Math.min(1,1280/Math.max(w,h)),[c,g]=", "im.onload=async()=>{try{const w=im.naturalWidth,h=im.naturalHeight,k=Math.min(1,1280/Math.max(w,h));let[c,g]=");
at("사진 받기 3", "own||URL.revokeObjectURL(u);ok({id:", "own||URL.revokeObjectURL(u);const ar=c.width/c.height,blob=own?null:await new Promise(k=>c.toBlob(k,'image/jpeg',.86));if(!full)c=small(c,LO);ok({src:own?f:URL.createObjectURL(blob),blob,id:");
at("사진 받기 4", "ar:c.width/c.height,cv:c,mat:real(new T.MeshBasicMaterial({map:tex(c)}))})};", "ar,cv:c,mat:real(new T.MeshBasicMaterial({map:tex(c)}))})}catch{no()}};");
at("사진 버리기", "const drop=p=>{p.mat.map.dispose();p.mat.dispose()};", "const drop=p=>{p.hi=0;p.lo?.dispose();p.mat.map.dispose();p.mat.dispose();if(/^blob:/.test(p.src))URL.revokeObjectURL(p.src)};\n const his=[],loOf=p=>{if(p.lo){p.mat.map.dispose();p.mat.map=p.lo;p.lo=null}p.hi=0},hiOff=()=>{his.splice(0).forEach(loOf)};let hiAt=0;\n const hiTick=t=>{if(t<hiAt)return;hiAt=t+.4;let i=cur>99?cur-100:-1;if(i<0){const L=rm?PW:PH,v=free?pos:P;let b=free?11:14;L.forEach((p,j)=>{const d=Math.hypot(v.x-p.x,v.z-p.z)+(free?Math.max(0,p.y-v.y-4):0);if(d<b){b=d;i=j}})}const p=PAGES[rm][i];if(!p||p.hi||!p.src||moving)return;p.hi=1;const im=new Image();im.onload=()=>{if(!p.hi||!PAGES[rm].includes(p))return;const k=Math.min(1,1280/Math.max(im.naturalWidth,im.naturalHeight)),[c,g]=cv(im.naturalWidth*k|0,im.naturalHeight*k|0);if(c.width<=p.cv.width)return;g.drawImage(im,0,0,c.width,c.height);p.lo=p.mat.map;p.mat.map=tex(c);his.push(p);if(his.length>3)loOf(his.shift())};if(/^https?:/.test(p.src))im.crossOrigin='anonymous';im.src=p.src};");
at("대표 사진 1", "const p=await load(src),[c,g]=cv(1050,1203)", "const p=await load(src,1),[c,g]=cv(1050,1203)");
at("대표 사진 2", "const hero=S.userData.hero,old=hero.map;", "const hero=S0.userData.hero,old=hero.map;");
at("큰 사진 바꾸기", "  door();if(!rm){", "  door();hiTick(t);if(!rm){");
at("방마다 걸기", "if(Array.isArray(d.photos)){const l=[];for(const q of d.photos.slice(0,SLOT[0].length))try{const p=await load(q.src);if(q.id!=null)p.id=String(q.id);l.push(p)}catch{failed.push(String(q.id))}const old=PAGES[0].splice(0,PAGES[0].length,...l);undo=null;hangAll(0);old.forEach(drop);base=l.map(p=>p.id);if(dlg.open)list()}",
  "const r=d.room||0;if(Array.isArray(d.photos)&&r==rm){const l=[];for(const q of d.photos.slice(0,SLOT[r].length)){if(r!=rm)break;try{const p=await load(q.src);if(q.id!=null)p.id=String(q.id);ren.initTexture(p.mat.map);l.push(p)}catch{failed.push(String(q.id))}}if(r!=rm)l.forEach(drop);else{hiOff();const old=PAGES[r].splice(0,PAGES[r].length,...l);undo=null;hangAll(r);old.forEach(drop);base=l.map(p=>p.id);if(dlg.open)list();say('hung',{room:r})}}");
at("방마다 알리기 1", "const now=[...PAGES[0]],order=now.map", "const room=rm,now=[...PAGES[room]],order=now.map");
at("방마다 알리기 2", "blob:await new Promise(k=>p.cv.toBlob(k,'image/jpeg',.86))})", "blob:p.blob||await fetch(p.src).then(r=>r.blob())})");
at("방마다 알리기 3", "say('change',{order,added,removed})", "say('change',{room,order,added,removed})");
// ===== 오른쪽 위 아이콘: 자동안내 · 가로세로 바꾸기 · 설정 =====
// 화면 아래에 늘어놓던 바로 가기를 없애고, 모바일 게임처럼 아이콘만 둬요. 돌아가기는 왼쪽 위 화살표예요. 이름은 aria-label 에 남겨요.
const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  back: ic('<path d="M15 4.5 7.5 12l7.5 7.5"/>'),
  guide: ic('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.500 11-6.500 11z"/><path d="M10.300 7.300v5.400l4.400-2.700z" fill="currentColor"/>'),
  rot: ic('<rect x="3" y="3" width="8.500" height="14" rx="1.800"/><path d="M14.500 12.500H19a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H9.500a2 2 0 0 1-2-1.500"/><path d="M15 3.500a5 5 0 0 1 5 5m-2.200-1.800L20 8.800l2-2.200"/>'),
  set: ic('<circle cx="12" cy="12" r="3.200"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100"/><circle cx="12" cy="12" r="6.600"/>'),
  move: ic('<path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/><circle cx="12" cy="12" r="1.600" fill="currentColor"/>'),
  fly: ic('<path d="M3 19c1-8 7-14 18-15-1 3-2.500 4.500-5 5.500 1 .3 2 .2 3 0-1.500 2.500-3.500 3.500-6 3.500.8.500 1.600.6 2.500.5C13 16 9 16.500 6.500 15.500 5 16.500 4 17.500 3 19z"/>'),
  walk: ic('<circle cx="13" cy="4.500" r="1.900"/><path d="m13 8.500-1 6 3.500 3V21M12 14.500 9 21M12.800 9 8.500 11.500V14M13 9.500l2.500 2.700 2.800.8"/>'),
  hall: ic('<path d="M4 21V11a8 8 0 0 1 16 0v10zM9 21v-6a3 3 0 0 1 6 0v6"/>'),
  whale: ic('<path d="M3 13c0-3 3-5 7-5 5 0 6 4 11 1-.500 6-4 9-9 9-5.500 0-9-2-9-5z"/><path d="M21 9c.5-1.500.3-3-.5-4M21 9c-1-.200-2.200-1-2.700-2.300M8 5.500C8 4 7 3.500 6 3.500M8 5.500C8 4 9 3.500 10 3.500"/><circle cx="7" cy="12.300" r=".7" fill="currentColor"/>'),
  horse: ic('<path d="M7 21c0-4 1-6 3-8-1.500.8-3.500 1.200-4.500.500L4 12l5-6 .5-3L12 5c5 1 7.500 6 7 16z"/><circle cx="10.500" cy="8.500" r=".7" fill="currentColor"/>'),
  album: ic('<path d="M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zm0 0v14"/>'),
  hill: ic('<path d="M2 20c4 0 6-9 10-9s6 9 10 9z"/><path d="M12 2.500v5M9.800 3.700l4.400 2.600M14.200 3.700 9.800 6.300"/>'),
  ride: ic('<circle cx="10" cy="3.800" r="1.800"/><path d="M10 6v4M7.500 8h5"/><path d="M3 16c0-2.500 3-4.500 7-4.500 5 0 6 3 11 0-.500 5.500-4 8.500-9 8.500-5.500 0-9-1.500-9-4z"/><circle cx="7" cy="15.300" r=".7" fill="currentColor"/>'),
  snd: ic('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'),
  book: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 8.500v7M8.500 12h7"/>'),
};
at("위 아이콘", '<button id="out" hidden>돌아가기</button><button id="rot" hidden></button><button id="snd" aria-pressed="true">소리 끄기</button></div>',
  `<button id="gdb" aria-haspopup="dialog" aria-label="자동안내">${I.guide}</button><button id="rot" hidden>${I.rot}</button><button id="setb" aria-haspopup="dialog" aria-label="설정">${I.set}</button></div><button id="out" hidden aria-label="돌아가기">${I.back}</button>`);
at("이동 아이콘", "<i>이동</i>", `<i>${I.move}</i>`);
at("날기 아이콘", '<button id="fly">날기</button>', `<button id="fly" aria-label="날기">${I.fly}</button>`);
at("안내 창", '<nav id="nav" aria-label="둘러볼 곳"></nav></footer>', `<p id="tm" role="status" hidden></p></footer>
<dialog id="gd" class="gw" aria-labelledby="gdt"><section><div class="sh"><h2 id="gdt">자동안내</h2><button class="gx" aria-label="닫기">${ic('<path d="m6 6 12 12M18 6 6 18"/>')}</button></div><button id="tour">${I.walk}<span><b>자동으로 둘러보기</b><small>천천히 걸으며 사진을 차례로 감상해요</small></span></button><nav id="nav" aria-label="바로 가기"></nav></section></dialog>
<dialog id="set" class="gw" aria-labelledby="sett"><section><div class="sh"><h2 id="sett">설정</h2><button class="gx" aria-label="닫기">${ic('<path d="m6 6 12 12M18 6 6 18"/>')}</button></div><div class="sr">${I.snd}<button id="snd" aria-pressed="true">소리 끄기</button></div><div class="sr">${I.book}<button id="setp">사진 넣기 · 순서 바꾸기</button></div></section></dialog>`);
at("아이콘 모양", "</style></head><body>", `svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;display:block;flex:none}
#top{gap:10px}#top>*,.low #top>*,.xnar #top>*,#out{width:50px;height:50px;min-height:0;padding:0;border-radius:50%;border:2px solid #f3dfae;background:radial-gradient(circle at 50% 30%,#3c5877e6,#182740e6);color:#fff3d2;display:grid;place-items:center;box-shadow:0 3px 10px #0a1220aa;cursor:pointer}
#top>*:active,#out:active,#fly:active{transform:scale(.93)}
#out{position:absolute;left:16px;top:16px;z-index:1}.low #out{left:20px;top:10px}.emb header{padding-left:80px;padding-top:27px}.low.emb header{padding:22px 24px 0 84px}
.joy i svg{width:34px;height:34px}#fly{display:grid;place-items:center}#fly svg{width:44px;height:44px}
#ctl{bottom:26px;transition:opacity .4s}.low #ctl{bottom:18px}.low #open,.low #albb{bottom:16px}
.tour #ctl{opacity:0}.tour #open,.tour #albb{display:none}
#tm{margin:0;padding:8px 16px;border-radius:20px;background:#182740d9;color:#fff3d2;font-size:15px;text-align:center;word-break:keep-all;transition:opacity .8s}
.gw{border:0;padding:0;max-width:none;width:min(520px,calc(var(--sw,100vw) - 24px));max-height:calc(var(--sh,100vh) - 20px);border-radius:16px;background:#fbf5e7;color:#22334a;box-shadow:0 18px 60px #0c1626aa;overflow:auto;-webkit-user-select:none;user-select:none}
.gw::backdrop{background:#16243899}body.rot .gw{position:fixed;left:50%;top:50%;margin:0;transform:translate(-50%,-50%) rotate(90deg)}
.gw section{padding:16px 18px 20px;display:grid;gap:12px}.gw .sh{display:flex;justify-content:space-between;align-items:center}.gw h2{font:700 21px/1.25 "Gowun Batang",serif;margin:0}
.gw button{border:1px solid #22334a55;border-radius:12px;background:#fffdf6;color:#22334a;font:inherit;font-size:16px;min-height:50px;padding:0 14px;cursor:pointer}
.gw .gx{width:46px;min-height:46px;padding:0;border-radius:50%;display:grid;place-items:center}
.gw #tour{display:flex;gap:14px;align-items:center;text-align:left;background:#2f4a63;color:#fff3d2;padding:10px 16px}#tour svg{width:36px;height:36px}#tour b,#tour small{display:block;line-height:1.35}#tour b{font-size:17px}#tour small{font-size:14px}
.gw nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0;padding:0;max-width:none;overflow:visible}.low .gw nav{grid-template-columns:repeat(6,minmax(0,1fr))}.low #gd{width:min(660px,calc(var(--sw,100vw) - 24px))}
.gw nav button{display:grid;gap:5px;justify-items:center;padding:12px 4px;font-size:15px;line-height:1.2;word-break:keep-all}.gw nav button span{padding:0;background:none;color:inherit}.gw nav svg{width:32px;height:32px}.gw nav button[aria-current=true]{border:2px solid #2f4a63;background:#e6edf2}
.gw .sr{display:grid;grid-template-columns:30px minmax(0,1fr);gap:12px;align-items:center}
</style></head><body>`);
// 목록은 두 방에서 같아요. 방이 더 생기면 여기에 한 줄을 더해요: [이름, 방 번호, 그 방에서 설 자리(STOPS 차례), 그림]
at("안내 목록", s.slice(s.indexOf("const mark=()=>"), s.indexOf("mark()};nav();") + 14), `const GUIDE=[['메인 홀',0,0,'${I.hall}'],['눈 언덕',0,11,'${I.hill}'],['붉은 말',0,2,'${I.horse}'],['사진첩',0,10,'${I.album}'],['고래의 방',1,0,'${I.whale}'],['고래 위',1,'w','${I.ride}']];let here=0,tour=()=>{},tourOff=()=>{};
const mark=()=>GUIDE.forEach((g,i)=>$('g'+i).setAttribute('aria-current',g[1]==here&&g[2]==cur));
$('nav').innerHTML=GUIDE.map((g,i)=>\`<button id="g\${i}">\${g[3]}<span>\${g[0]}</span></button>\`).join('');GUIDE.forEach((g,i)=>$('g'+i).onclick=()=>{$('gd').close();g[1]==here?g[2]=='w'?rideW():go(g[2]):goRoom(g[1],g[2])});mark();
for(const[b,d]of[['gdb','gd'],['setb','set']]){const w=$(d);$(b).onclick=()=>{tourOff();w.showModal();w.scrollTop=0};w.querySelector('.gx').onclick=()=>w.close();w.addEventListener('click',e=>{if(e.target==w)w.close()})}
$('tour').onclick=()=>{$('gd').close();tour()};$('setp').onclick=()=>{$('set').close();$('open').onclick?.()};`);
at("방향 이름", "$('rot').textContent=wantP?'가로로':'세로로'", "$('rot').setAttribute('aria-label',wantP?'가로로 보기':'세로로 보기')");
at("안내 목록 끌기 빼기", "{const n=$('nav'),s=$('s'+i);if(s)n.scrollLeft=s.offsetLeft-n.offsetLeft-(n.clientWidth-s.offsetWidth)/2}", "");
at("방 옮겨 설 자리", "goRoom=r=>{if(moving||", "goRoom=(r,at0)=>{tourOff();if(moving||");
at("방 옮겨 설 자리 2", "stops=STOPS[r];cur=0;nav();", "stops=STOPS[r];cur=0;here=r;mark();");
at("방 옮겨 설 자리 3", "if(r){const v=view(0);from=null;jump(0,v,0,1);hop=null;pos.set(v.me[0],H(v.me[0],v.me[1]),v.me[1]);", "if(r||at0!=null){const v=view(at0||0);from=null;jump(at0||0,v,0,1);hop=null;pos.set(v.me[0],v.me[3]??H(v.me[0],v.me[1]),v.me[1]);");
at("고래 위로", "moving=1;$('open').hidden=$('albb').hidden=true;", "moving=1;rideGo=at0=='w';if(rideGo)at0=0;$('open').hidden=$('albb').hidden=true;");
at("고래 위로 2", " let moving=0;const veil", " let moving=0,rideGo=false;const veil");
at("고래 위로 3", " rideW=()=>veil('',()=>{const w=WH[0]", " rideW=()=>{if(!moving)veil('',onWhale)};const onWhale=()=>{const w=WH[0]");
at("고래 위로 4", "조이스틱을 움직이면 내려올 수 있어요'});", "조이스틱을 움직이면 내려올 수 있어요'};");
at("고래 위로 5", "sea(still?0:t,dt)}", "sea(still?0:t,dt);if(rideGo&&!moving&&WH[0].p){rideGo=false;onWhale()}}");
at("창이 열리면 글쇠 쉬기", "addEventListener('keydown',e=>{if(dlg.open)return;", "addEventListener('keydown',e=>{if(dlg.open||e.target.closest?.('dialog'))return;tourOff();");
at("건드리면 멈추기", " pad($('joy'),stick);", " addEventListener('pointerdown',e=>{if(!e.target.closest?.('dialog'))tourOff()},true);\n pad($('joy'),stick);");
at("둘러보며 문 지나가기", "const door=()=>{if(!free||", "const door=()=>{if(tr||!free||");
// ===== 자동으로 둘러보기 =====
// 책 순서대로 사진 앞까지 천천히 걸어가서, 잠시 바라보고, 다음 사진으로 가요. 길은 바닥을 칸으로 나눠 찾아서 액자나 책 더미를 돌아가요.
at("둘러보기", " cam.rotation.order='YXZ';", ` let tr=null,tmT=0,wl=null;const tourN=[0,0];
 const CELL=.75,GZ=168,Z0=-56,grid=()=>{const x0=rm?-49.5:-31.5,n=rm?133:85,b=new Uint8Array(n*GZ);for(let j=0;j<GZ;j++)for(let i=0;i<n;i++){const x=x0+i*CELL,z=Z0+j*CELL;if(rm?Math.hypot(x,z)>46.5||(z>44&&Math.abs(x)<3):Math.abs(x)>27.6||z<-52||z>65||(x>25&&Math.abs(z-42)<3))b[j*n+i]=1}
  for(const o of solids){const h=H(o.x,o.z);if(o.bot>h+2||o.top<h+.5)continue;const r=Math.hypot(o.hw,o.hd)+.8,c=v=>Math.round(v/CELL);for(let j=Math.max(0,c(o.z-r-Z0));j<=Math.min(GZ-1,c(o.z+r-Z0));j++)for(let i=Math.max(0,c(o.x-r-x0));i<=Math.min(n-1,c(o.x+r-x0));i++){const[a,q]=local(o,x0+i*CELL,Z0+j*CELL);if(Math.abs(a)<o.hw+.75&&Math.abs(q)<o.hd+.75)b[j*n+i]=1}}
  return{b,n,x0}};
 /* 가까운 빈 칸끼리 가장 짧은 길. 없으면 null */
 const route=(G,ax,az,bx,bz)=>{const{b,n,x0}=G,at=(x,z)=>{const i=Math.round((x-x0)/CELL),j=Math.round((z-Z0)/CELL);let m=1e9,r=-1;for(let q=-5;q<=5;q++)for(let p=-5;p<=5;p++){const u=i+p,v=j+q;if(u<0||v<0||u>=n||v>=GZ||b[v*n+u])continue;const d=p*p+q*q;if(d<m){m=d;r=v*n+u}}return r},s=at(ax,az),e=at(bx,bz);if(s<0||e<0)return null;
  const D=new Int32Array(n*GZ).fill(1e9),F=new Int32Array(n*GZ).fill(-1),Q=[[e]];D[e]=0;for(let d=0;d<Q.length&&d<9000;d++){const L=Q[d];if(!L)continue;for(const c of L){if(D[c]!=d)continue;if(c==s){d=1e9;break}const i=c%n,j=c/n|0;for(let q=-1;q<2;q++)for(let p=-1;p<2;p++){const u=i+p,v=j+q;if(!p&&!q||u<0||v<0||u>=n||v>=GZ)continue;const k=v*n+u,w=d+(p&&q?14:10);if(b[k]||(p&&q&&(b[j*n+u]||b[v*n+i]))||w>=D[k])continue;D[k]=w;F[k]=c;(Q[w]=Q[w]||[]).push(k)}}}
  if(D[s]>=1e9)return null;const L=[];for(let c=s;c>=0;c=F[c])L.push([x0+c%n*CELL,Z0+(c/n|0)*CELL]);
  const free1=(p,q)=>{const m=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.3);for(let i=1;i<m;i++){const x=p[0]+(q[0]-p[0])*i/m,z=p[1]+(q[1]-p[1])*i/m;if(b[Math.round((z-Z0)/CELL)*n+Math.round((x-x0)/CELL)])return false}return true},O=[];let i=0;while(i<L.length-1){let j=L.length-1;while(j>i+1&&!free1(L[i],L[j]))j--;O.push(L[j]);i=j}O.len=O.reduce((a,p,i)=>a+Math.hypot(p[0]-(i?O[i-1][0]:L[0][0]),p[1]-(i?O[i-1][1]:L[0][1])),0);return O};
 const tourMsg=t=>{const m=$('tm');m.textContent=t;m.hidden=false;m.style.opacity=1;clearTimeout(tmT);tmT=setTimeout(()=>{m.style.opacity=0;tmT=setTimeout(()=>m.hidden=true,900)},4500)};
 /* 도는 차례: 메인 홀은 등불 길의 여덟 장을 먼저 보고, 나머지는 가까운 사진부터. 번호가 좌우로 번갈아 있어서 번호대로면 매번 홀을 가로지른다 */
 const order=()=>{const n=PAGES[rm].length||SLOT[rm].length,a=[...Array(n).keys()];if(rm||n<9)return a;const O=a.splice(0,8);while(a.length){const p=PH[O[O.length-1]];let b=0,m=1e9;a.forEach((i,j)=>{const q=PH[i],d=Math.hypot(q.x-p.x,q.z-p.z)-Math.abs(q.z)*.12;if(d<m){m=d;b=j}});O.push(a.splice(b,1)[0])}return O},look1=()=>{const v=view(100+tr.o[tr.i]);tr.m='look';tr.t=0;jump(100+tr.o[tr.i],v,look.y+yaw,still?1:0);tourN[rm]=tr.i};
 const leg=()=>{const v=view(100+tr.o[tr.i]),p=still?null:route(tr.G,pos.x,pos.z,v.me[0],v.me[1]);if(!p)return look1();toFree();zm=.62;tr.m='walk';tr.p=p;tr.t=0;tr.ck=.6;tr.at=null;tr.v=Math.max(2.4,Math.min(4.2,p.len/7))};
 tourOff=done=>{if(!tr)return;tr=null;document.body.classList.remove('tour');zm=1;stick.x=stick.y=0;wl?.release?.().catch(()=>{});wl=null;tourMsg(done===1?'둘러보기를 마쳤어요':'둘러보기를 멈췄어요')};
 tour=()=>{if(moving||hop&&k<.2||albAt)return;const o=order(),i=Math.max(0,cur>99?o.indexOf(cur-100):tourN[rm]<o.length-1?tourN[rm]:0);setFly(false);tr={i,o,m:'wait',t:0,G:grid()};document.body.classList.add('tour');tourMsg('천천히 둘러볼게요. 화면을 건드리면 멈춰요');navigator.wakeLock?.request('screen').then(w=>{if(tr)wl=w;else w.release()}).catch(()=>{});
  if(cur<100&&!i&&Math.hypot(pos.x,pos.z-36)>12){go(0);tr.w=2.6}else tr.w=.3};
 /* 한 걸음: 걸을 때는 갈 방향을 조이스틱 값처럼 돌려준다 */
 const tourStep=dt=>{tr.t+=dt;if(tr.m=='wait'){if(tr.t>tr.w&&!hop)leg();return null}
  if(tr.m=='look'){const u=Math.max(0,tr.t-2.8);if(!still)zf=1+.09*Math.min(1,u/6);if(u>5.5){if(tr.end)return tourOff(1),null;if(tr.i>=tr.o.length-1){tourN[rm]=0;if(rm)return tourOff(1),null;tr.end=1;tr.t=0;go(1);return null}tr.i++;leg()}return null}
  let p=tr.p[0],d=Math.hypot(p[0]-pos.x,p[1]-pos.z);if(d<.7){tr.p.shift();if(!tr.p.length){look1();return null}p=tr.p[0];d=Math.hypot(p[0]-pos.x,p[1]-pos.z)}
  /* 좁은 틈에 걸리면 기다리지 않고 날아서 간다 */if(tr.t>tr.ck){if(tr.at&&Math.hypot(pos.x-tr.at[0],pos.z-tr.at[1])<.5){look1();return null}tr.ck=tr.t+1;tr.at=[pos.x,pos.z]}
  const x=(p[0]-pos.x)/d,z=(p[1]-pos.z)/d,a=Math.atan2(-x,-z);fy+=wrap(a-fy)*(1-Math.exp(-1.1*dt));fp+=(-.1-fp)*(1-Math.exp(-1.5*dt));const s=tr.v/9.5,q=Math.sin(fy),c=Math.cos(fy);return[(x*c-z*q)*s,(x*q+z*c)*s]};
 cam.rotation.order='YXZ';`);
at("둘러보며 걷기", ";const L0=Math.hypot(ix,iz);", ";if(tr){const a=tourStep(dt);if(a)[ix,iz]=a}const L0=Math.hypot(ix,iz);");
at("둘러보기는 천천히", "k=Math.min(1,k+dt/1.25);", "k=Math.min(1,k+dt/(tr?2.8:1.25));");
at("둘러보기 화면 풀기", "off.multiplyScalar(Math.exp(-7*dt))", "off.multiplyScalar(Math.exp(-(tr?1.8:7)*dt))");
// ===== 전체 화면: 카메라 구멍과 둥근 모서리 자리만큼 아이콘을 안쪽으로 (앱이 --it, --ir, --ib, --il 로 알려 줘요) =====
at("구멍 자리", "</style></head><body>", `body{--mt:var(--it,0px);--mr:var(--ir,0px);--mb:var(--ib,0px);--ml:var(--il,0px)}
body.rot{--mt:var(--ir,0px);--mr:var(--ib,0px);--mb:var(--il,0px);--ml:var(--it,0px)}
#top{margin:var(--mt) var(--mr) 0 0}#out{margin:var(--mt) 0 0 var(--ml)}header{margin:var(--mt) var(--mr) 0 var(--ml)}#ctl,footer{margin:0 var(--mr) var(--mb) var(--ml)}
</style></head><body>`);
// ===== 사진 정렬: 내 순서 · 넣은 순 · 시간순 =====
// 보는 순서만 바꿔요. 손으로 정한 순서(MAN)는 그대로 있고, 앱에 저장하는 것도 늘 손으로 정한 순서예요. 고른 정렬은 이 휴대폰만 기억해요.
const SEG = '<div class="srt" role="group" aria-label="사진 순서"><button data-s="">내 순서</button><button data-s="at">넣은 순</button><button data-s="t">시간순</button></div>';
at("정렬 설정", '<button id="setp">사진 넣기 · 순서 바꾸기</button></div>', `<button id="setp">사진 넣기 · 순서 바꾸기</button></div><div class="sr">${ic('<path d="M7 4v16M3.500 16.500 7 20l3.500-3.500M13 6h8M13 12h6M13 18h4"/>')}${SEG}</div>`);
at("정렬 책", '<ol id="bl"></ol>', `${SEG}<p id="srn" role="status" hidden></p><ol id="bl"></ol>`);
at("정렬 모양", "</style></head><body>", `.srt{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}#book .srt button,.gw .srt button{padding:0 4px;min-height:46px;font-size:15px;white-space:nowrap}#book .srt button[aria-pressed=true],.gw .srt button[aria-pressed=true]{background:#2f4a63;border-color:#2f4a63;color:#fff3d2}
</style></head><body>`);
at("정렬", " const hangAll=r=>", ` const MAN=[[],[]],DAY=t=>{const d=new Date(t),z=n=>String(n).padStart(2,'0');return z(d.getFullYear()%100)+'.'+z(d.getMonth()+1)+'.'+z(d.getDate())};let srt='';try{srt=localStorage.getItem('gallerySort')||''}catch{}if(srt!='at'&&srt!='t')srt='';
 /* 찍은 날을 모르는 사진은 맨 뒤에, 넣은 순서로 */
 const sortR=r=>{const L=MAN[r].map((p,i)=>({p,i}));if(srt)L.sort((a,b)=>(srt=='t'?(a.p.t||9e15)-(b.p.t||9e15):0)||(a.p.at||0)-(b.p.at||0)||a.i-b.i);PAGES[r].splice(0,PAGES[r].length,...L.map(o=>o.p))};
 const srtUI=()=>{document.querySelectorAll('.srt button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==srt));const n=PAGES[rm].filter(p=>!p.t).length,q=$('srn');q.hidden=!srt;q.textContent=srt=='t'&&n?(n==PAGES[rm].length?'찍은 날짜를 아는 사진이 없어서 넣은 순서로 보여요.':'찍은 날짜를 모르는 '+n+'장은 맨 뒤에 있어요.'):"손으로 순서를 바꾸려면 '내 순서'를 눌러 주세요."};
 document.querySelectorAll('.srt button').forEach(b=>b.onclick=()=>{srt=b.dataset.s;try{localStorage.setItem('gallerySort',srt)}catch{}undo=null;sortR(rm);hangAll(rm);list()});
 /* 찍은 때: 사진 속 촬영 정보 → 파일 이름의 날짜 → 파일 날짜. 방금 만들어진 파일 날짜는 믿지 않는다 */
 const shotAt=async f=>{const now=Date.now(),ok=t=>t>631152000000&&t<now+864e5?t:0,D8=(y,m,d,h=0,i=0,s=0)=>m>0&&m<13&&d>0&&d<32&&h<24&&i<60&&s<61?ok(new Date(y,m-1,d,h,i,s).getTime()):0;
  try{const a=new Uint8Array(await f.slice(0,12).arrayBuffer()),heif=a[4]==102&&a[5]==116&&a[6]==121&&a[7]==112,u=new Uint8Array(await(heif?f:f.slice(0,262144)).arrayBuffer()),v=new DataView(u.buffer);
   for(let i=u.indexOf(69);i>=0&&i<u.length-22;i=u.indexOf(69,i+1)){if(u[i+1]!=120||u[i+2]!=105||u[i+3]!=102||u[i+4]||u[i+5])continue;const o=i+6,le=u[o]==73;if(!(le&&u[o+1]==73)&&!(u[o]==77&&u[o+1]==77))continue;
    const get=(at,tag)=>{if(at+2>u.length)return null;const n=v.getUint16(at,le);for(let k=0;k<n;k++){const e=at+2+k*12;if(e+12>u.length)return null;if(v.getUint16(e,le)==tag)return v.getUint32(e+8,le)}return null},i0=o+v.getUint32(o+4,le),x=get(i0,0x8769),q=(x!=null&&get(o+x,0x9003))??get(i0,0x132);
    if(q){const m=/^(\\d{4}):(\\d\\d):(\\d\\d) (\\d\\d):(\\d\\d):(\\d\\d)/.exec(String.fromCharCode(...u.subarray(o+q,o+q+19)));const t=m&&D8(...m.slice(1).map(Number));if(t)return t}}}catch{}
  const m=/(?:^|\\D)((?:19|20)\\d\\d)[-_.]?(\\d\\d)[-_.]?(\\d\\d)(?:[-_. ]?(\\d\\d)[-_.]?(\\d\\d)[-_.]?(\\d\\d))?/.exec(f.name||''),t=m&&(D8(...m.slice(1).map(x=>+x||0))||D8(+m[1],+m[2],+m[3]));if(t)return t;
  return f.lastModified&&now-f.lastModified>6e5?ok(f.lastModified):0};
 const hangAll=r=>`);
at("정렬 목록", "$('un').hidden=!undo;\n", "$('un').hidden=!undo;srtUI();\n");
at("정렬 날짜", "n.textContent=`${i+1}쪽`;", "n.textContent=`${i+1}쪽`+(srt=='t'&&p.t?' · '+DAY(p.t):'');");
at("정렬 옮기기", "[P2[i],P2[i+d]]=[P2[i+d],P2[i]];", "[P2[i],P2[i+d]]=[P2[i+d],P2[i]];MAN[rm]=[...P2];");
at("정렬 빼기", "undo={r:rm,i,p};P2.splice(i,1);", "undo={r:rm,i:MAN[rm].indexOf(p),p};MAN[rm].splice(undo.i,1);P2.splice(i,1);");
at("정렬 줄", "row.append(bt('앞으로','앞 쪽으로 옮기기',mv(-1),!i),bt('뒤로','뒤 쪽으로 옮기기',mv(1),i==P2.length-1),bt(", "if(srt)row.style.gridTemplateColumns='1fr';row.append(...(srt?[]:[bt('앞으로','앞 쪽으로 옮기기',mv(-1),!i),bt('뒤로','뒤 쪽으로 옮기기',mv(1),i==P2.length-1)]),bt(");
at("정렬 되돌리기", "PAGES[rm].splice(undo.i,0,undo.p);undo=null;", "MAN[rm].splice(undo.i,0,undo.p);sortR(rm);undo=null;");
at("정렬 고르기", "try{PAGES[r].push(await load(window.unHeic?await unHeic(f):f));changed=1}catch{bad++}}undo=null;", "try{const t=await shotAt(f),p=await load(window.unHeic?await unHeic(f):f);p.t=t;p.at=Date.now();MAN[r].push(p);PAGES[r].push(p);changed=1}catch{bad++}}undo=null;sortR(r);");
at("정렬 받기", "if(q.id!=null)p.id=String(q.id);", "if(q.id!=null)p.id=String(q.id);p.at=+q.at||0;p.t=+q.t||0;");
at("정렬 걸기", "const old=PAGES[r].splice(0,PAGES[r].length,...l);undo=null;", "const old=PAGES[r].splice(0);MAN[r]=[...l];sortR(r);undo=null;");
at("정렬 방 옮기기", "const l=PAGES[old].splice(0);", "const l=PAGES[old].splice(0);MAN[old]=[];");
at("정렬 알리기", "const room=rm,now=[...PAGES[room]],", "const room=rm,now=[...MAN[room]],");
at("정렬 알리기 2", "added.push({id:p.id,blob:", "added.push({id:p.id,t:p.t||0,blob:");
at("정렬 처음", " SLOT.forEach(l=>l.forEach(o=>o.was=o.m.material));", " SLOT.forEach(l=>l.forEach(o=>o.was=o.m.material));setTimeout(()=>srtUI(),0);");
// ===== 짧은 동영상: 액자에 첫 장면을 걸고, 누르면 액자 안에서 틀어요 (clip.js) =====
at("동영상 불러오기", '<script src="heic.js?v=1"></script>', '<script src="heic.js?v=1"></script><script src="clip.js?v=1"></script>');
at("동영상 고르기", 'accept="image/*" multiple', 'accept="image/*,video/*" multiple');
at("동영상 이름 1", "<span>사진 고르기</span>", "<span>사진 · 동영상 고르기</span>");
at("동영상 이름 2", "사진 넣기 · 순서 바꾸기", "사진 · 동영상 넣기, 순서 바꾸기");
at("동영상 모양", "</style></head><body>", `.pv{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-37px 0 0 -32px;border:0;border-radius:50%;background:none;cursor:pointer;touch-action:auto}#als video{border:6px solid #fff;box-shadow:0 2px 10px #4a351a66;display:block;background:#000;margin-bottom:10px;object-fit:contain}
</style></head><body>`);
at("동영상 틀기", " const hangAll=r=>", ` /* 재생 표시 */
 const badge=(g,w,h)=>{const r=Math.min(w,h)*.11,x=w/2,y=h/2;g.save();g.fillStyle='rgba(20,30,48,.62)';g.strokeStyle='#fff';g.lineWidth=r*.12;g.beginPath();g.arc(x,y,r,0,7);g.fill();g.stroke();g.fillStyle='#fff';g.beginPath();g.moveTo(x-r*.32,y-r*.48);g.lineTo(x+r*.55,y);g.lineTo(x-r*.32,y+r*.48);g.closePath();g.fill();g.restore()},badgeOn=p=>{badge(p.cv.getContext('2d'),p.cv.width,p.cv.height);p.mat.map.needsUpdate=true};
 let vp=null,clipping=0;const asks=new Map(),duck=v=>{if(AC&&master)master.gain.setTargetAtTime(v?(on?.07:0):(on?.55:0),AC.currentTime,.25)};
 const clipOf=(p,r)=>p.v.blob?Promise.resolve(p.v.blob):!host?Promise.reject(0):new Promise((ok,no)=>{const q=asks.get(p.id)||[];q.push([ok,no]);asks.set(p.id,q);if(q.length==1)say('video',{id:p.id,room:r});setTimeout(()=>no(0),150000)}).then(b=>p.v.blob=b);
 addEventListener('message',e=>{if(!host||e.source!==host||e.origin!==location.origin||e.data?.type!=='gallery:video')return;const q=asks.get(e.data.id)||[];asks.delete(e.data.id);q.forEach(([ok,no])=>e.data.blob?ok(e.data.blob):no(0))});
 const stopV=()=>{if(!vp)return;const q=vp;vp=null;q.el.pause();q.el.removeAttribute('src');q.el.load();if(q.url)URL.revokeObjectURL(q.url);if(q.tx){if(q.p.mat.map==q.tx)q.p.mat.map=q.was;q.tx.dispose()}duck(0)};
 const playV=async(i,quiet)=>{const p=PAGES[rm][i];if(!p?.v)return;stopV();const q=vp={p,i,el:document.createElement('video'),t:performance.now()},el=q.el;el.playsInline=true;el.muted=!on;
  const slowT=setTimeout(()=>{if(vp==q&&!quiet)tourMsg('동영상을 불러오는 중이에요')},500);
  try{const b=await clipOf(p,rm);if(vp!=q)return;el.src=q.url=URL.createObjectURL(b);try{await el.play()}catch{el.muted=true;await el.play()}if(vp!=q)return;
   const[c,g]=cv(el.videoWidth,el.videoHeight);q.c=c;q.g=g;g.drawImage(el,0,0,c.width,c.height);q.was=p.mat.map;q.tx=p.mat.map=tex(c,{generateMipmaps:false,minFilter:T.LinearFilter});if(!el.muted)duck(1);el.onended=()=>{if(vp==q)stopV()}}
  catch{if(vp==q){stopV();if(!quiet)tourMsg('동영상을 틀지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')}}finally{clearTimeout(slowT)}};
 /* 액자 앞을 떠나면 멈춘다. 멀리서 눌렀을 때는 날아가는 동안 기다려 준다 */
 const tickV=()=>{const q=vp;if(!q)return;if(PAGES[rm][q.i]!=q.p||(cur!=100+q.i&&performance.now()-q.t>2500)||dlg.open||alb.open)return stopV();if(q.tx&&q.el.readyState>1){q.g.drawImage(q.el,0,0,q.c.width,q.c.height);q.tx.needsUpdate=true}};
 const hangAll=r=>`);
at("동영상 넣기", "const t=await shotAt(f),p=await load(window.unHeic?await unHeic(f):f);p.t=t;", "let p,t;if(window.clipVideo&&isVideo(f)){clipping=1;try{const nm='동영상을 줄이는 중이에요. 화면을 켜 두세요',c=await clipVideo(f,x=>{const s=nm+' ('+Math.round(x*100)+'%)';if($('be').textContent!=s)$('be').textContent=s});p=await load(c.poster);p.v={blob:c.blob,d:c.d};badgeOn(p);cut+=c.cut?1:0;t=await videoShotAt(f)||await shotAt(new File([],f.name,{lastModified:f.lastModified}))}catch(e){vbad++;away=away||e.message=='away';continue}finally{clipping=0}}else{t=await shotAt(f);p=await load(window.unHeic?await unHeic(f):f)}p.t=t;");
at("동영상 넣기 2", "let bad=0;$('be').textContent=fs.length?'사진을 꽂는 중이에요':'';", "let bad=0,vbad=0,cut=0,away=0;$('be').textContent=fs.length?'꽂는 중이에요':'';$('pick').disabled=$('bx').disabled=true;");
at("동영상 넣기 3", "$('be').textContent=[bad?", "$('pick').disabled=$('bx').disabled=false;if(!dlg.open)dlg.dispatchEvent(new Event('close'));$('be').textContent=[cut?'동영상은 앞 15초까지만 넣었어요.':'',vbad?(away?'화면이 꺼지거나 다른 앱으로 가서 동영상을 줄이다 멈췄어요. 다시 골라 주세요.':`동영상 ${vbad}개는 이 휴대폰에서 줄이지 못해서 넣지 못했어요.`):'',bad?");
at("동영상 목록", "+(srt=='t'&&p.t?' · '+DAY(p.t):'');", "+(srt=='t'&&p.t?' · '+DAY(p.t):'')+(p.v?' · 동영상':'');");
at("동영상 받기", "p.at=+q.at||0;p.t=+q.t||0;", "p.at=+q.at||0;p.t=+q.t||0;if(q.v){p.v={d:+q.v.d||0};badgeOn(p)}");
at("동영상 알리기", "added.push({id:p.id,t:p.t||0,", "added.push({id:p.id,t:p.t||0,...(p.v?{video:p.v.blob,d:p.v.d}:{}),");
at("동영상 선명한 그림", "if(c.width<=p.cv.width)return;g.drawImage(im,0,0,c.width,c.height);p.lo=p.mat.map;", "if(c.width<=p.cv.width)return;if(vp?.p==p){p.hi=0;return}g.drawImage(im,0,0,c.width,c.height);if(p.v)badge(g,c.width,c.height);p.lo=p.mat.map;");
at("동영상 그림 내리기", "loOf=p=>{if(p.lo){", "loOf=p=>{if(vp?.p==p)stopV();if(p.lo){");
at("동영상 떼기", "const drop=p=>{p.hi=0;", "const drop=p=>{if(vp?.p==p)stopV();p.hi=0;");
at("동영상 누르기", "if(cur!=100+i)go(100+i)}};", "if(cur!=100+i)go(100+i);if(PAGES[rm][i]?.v)vp?.p==PAGES[rm][i]?stopV():playV(i)}};");
at("동영상 그리기", " ren.setAnimationLoop(ms=>{", " ren.setAnimationLoop(ms=>{if(clipping)return;tickV();");
at("동영상 방 옮기기", "goRoom=(r,at0)=>{tourOff();", "goRoom=(r,at0)=>{if(clipping)return;tourOff();stopV();");
at("동영상 줄이는 동안 닫지 않기", " $('bx').onclick=()=>dlg.close();", " dlg.addEventListener('cancel',e=>{if(clipping)e.preventDefault()});$('bx').onclick=()=>dlg.close();");
at("동영상 둘러보기", "if(u>5.5){", "if(u>0&&tr.pv!=tr.i&&!tr.end){tr.pv=tr.i;playV(tr.o[tr.i],1)}if(u>5.5&&!(vp&&u<45)){");
at("동영상 사진첩", "n.textContent=i;d.append(c,n)}return d};", `n.textContent=i;d.append(c,n);const P=L[i];if(P.v){const b=document.createElement('button');b.className='pv';b.setAttribute('aria-label',i+'번째 동영상 재생');for(const e of['pointerdown','pointerup'])b.addEventListener(e,q=>q.stopPropagation());b.onclick=async()=>{b.disabled=true;try{const u=URL.createObjectURL(await clipOf(P,rm)),v=document.createElement('video');v.playsInline=v.controls=true;v.style.cssText=c.style.cssText;v.src=u;for(const e of['pointerdown','pointerup'])v.addEventListener(e,q=>q.stopPropagation());v.onplay=()=>duck(1);v.onpause=()=>duck(0);if(!c.isConnected)return;c.replaceWith(v);b.remove();v.play().catch(()=>{})}catch{b.disabled=false}};d.append(b)}}return d};`);
at("동영상 사진첩 그림", "im.onload=()=>g.drawImage(im,0,0,c.width,c.height);im.src=L[i].src", "im.onload=()=>{g.drawImage(im,0,0,c.width,c.height);if(L[i].v)badge(g,c.width,c.height)};im.src=L[i].src");
writeFileSync(file, s); console.log("gallery.html 에 넣었어요.");
