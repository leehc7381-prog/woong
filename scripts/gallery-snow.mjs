// 사진 도서관(gallery.html)의 메인 홀을 눈 오는 겨울로 꾸며요. 지한이가 겨울생이라서요.
// gallery.html 은 다른 곳에서 만든 파일이라 새 버전이 오면 통째로 바꿔요. 그 뒤에 이것을 다시 돌리면 눈이 돌아와요:
//   node scripts/gallery-snow.mjs            (이미 눈이 있으면 그대로 둬요)
//   node scripts/gallery-snow.mjs --check    (눈이 들어 있는지만 확인, PR 시험이 써요)
// 새 버전에서 고칠 자리를 못 찾으면 아무것도 바꾸지 않고 어느 자리인지 알려 줘요.
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../gallery.html", import.meta.url), MARK = "/* 겨울 눈 (scripts/gallery-snow.mjs) */";
let s = readFileSync(file, "utf8");
if (s.includes(MARK)) { console.log("gallery.html 에 눈이 들어 있어요."); process.exit(0); }
if (process.argv.includes("--check")) { console.error("gallery.html 에 눈이 없어요. node scripts/gallery-snow.mjs 를 돌려 주세요."); process.exit(1); }
const at = (what, find, put) => { if (s.split(find).length !== 2) { console.error(`고칠 자리를 못 찾았어요: ${what}`); process.exit(1); } s = s.replace(find, () => put); };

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
writeFileSync(file, s); console.log("gallery.html 에 눈을 넣었어요.");
