import * as THREE from 'three';

export type PropKind = 'red-book' | 'blue-book' | 'green-book' | 'plate' | 'bowl' | 'mug' | 'loose-page' | 'newspaper';
export interface PropModel {
  geometry: THREE.BufferGeometry;
  material: 'paper' | 'ceramic';
  color: number;
  accent: number;
  half: THREE.Vector3;
}

type Point = [number, number, number];

// One buffer per design keeps a shelf of copies instancable, including the printed covers.
class Model {
  private readonly vertices: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly inks = new Map<number, THREE.Color>();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  tri(p: Point, q: Point, r: Point, color: number) {
    this.a.set(q[0]-p[0], q[1]-p[1], q[2]-p[2]);
    this.b.set(r[0]-p[0], r[1]-p[1], r[2]-p[2]);
    const n = this.a.cross(this.b);
    if (n.lengthSq() < 1e-20) return;
    n.normalize();
    let ink = this.inks.get(color);
    if (!ink) { ink = new THREE.Color(color); this.inks.set(color, ink); }
    this.vertices.push(...p, ...q, ...r);
    for (let i = 0; i < 3; i++) {
      this.normals.push(n.x, n.y, n.z);
      this.colors.push(ink.r, ink.g, ink.b);
    }
  }

  quad(p: Point, q: Point, r: Point, s: Point, color: number) {
    this.tri(p, q, r, color);
    this.tri(p, r, s, color);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const l=x-w/2, r=x+w/2, b=y-h/2, t=y+h/2, f=z+d/2, k=z-d/2;
    this.quad([l,b,f],[r,b,f],[r,t,f],[l,t,f],color);
    this.quad([r,b,k],[l,b,k],[l,t,k],[r,t,k],color);
    this.quad([l,t,f],[r,t,f],[r,t,k],[l,t,k],color);
    this.quad([l,b,k],[r,b,k],[r,b,f],[l,b,f],color);
    this.quad([l,b,k],[l,b,f],[l,t,f],[l,t,k],color);
    this.quad([r,b,f],[r,b,k],[r,t,k],[r,t,f],color);
  }

  finish(material: PropModel['material'], color: number, accent: number): PropModel {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.computeBoundingBox();
    const center = g.boundingBox!.getCenter(new THREE.Vector3());
    g.translate(-center.x,-center.y,-center.z);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const half = g.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(.5);
    return {geometry: g, material, color, accent, half};
  }
}

// Five-pixel high foil lettering, with adjacent pixels on a row printed as a single stroke.
const letters: Record<string,string[]> = {
  A:['010','101','111','101','101'], B:['110','101','110','101','110'],
  C:['011','100','100','100','011'], D:['110','101','101','101','110'],
  E:['111','100','110','100','111'], I:['111','010','010','010','111'],
  O:['010','101','101','101','010'], T:['111','010','010','010','010'],
  Y:['101','101','010','010','010']
};
function title(m: Model, word: string, y: number, z: number, color: number) {
  const px = .011;
  const left = .013 - (word.length * 4 - 1) * px / 2;
  for (let i=0;i<word.length;i++) {
    letters[word[i]].forEach((row,j)=>{
      for (const run of row.matchAll(/1+/g)) {
        const w=run[0].length*px;
        m.box(left+(i*4+run.index!)*px+w/2,y,z+j*px,w,.0016,px,color);
      }
    });
  }
}

function book(w:number,d:number,h:number,cloth:number,spine:number,foil:number,label:string,design:number) {
  const m=new Model(),paper=0xe0d2b1;
  const board=.009, top=h-board*.5;
  m.box(.002,h/2,0,w-.018,h-board*2,d-.024,paper);
  // Two inset leaves soften the otherwise perfectly uniform page block at the fore edge.
  for(const y of [h*.34,h*.70]){
    m.box(.005,y,0,w-.022,.0026,d-.020,0xc6b99b);
    m.box(w*.5-.008,y,0,.004,.0021,d-.028,0xc1b294);
  }
  m.box(0,board/2,0,w,board,d,cloth);
  m.box(0,top,0,w,board,d,cloth);
  m.box(-w*.5+.010,h*.5,0,.026,h,d+.002,spine);
  m.box(-w*.5+.03,h+.001,0,.003,.002,d-.010,spine);
  for (const z of [-d*.38,d*.34,d*.38]) {
    m.box(-w*.5+.009,h*.5,z,.027,h+.002,.008,foil);
  }
  const printY=h+.0013;
  m.box(.012,printY,-d*.31,w*.66,.0016,.005,foil);
  m.box(.012,printY,-d*.12,w*.66,.0016,.0032,foil);
  title(m,label,printY,-d*.275,foil);
  if(design===0){
    // Gabled workshop and an offset chimney on the building-code handbook.
    m.box(.014,printY,.068,.081,.0016,.068,foil);
    m.box(.079,printY,.081,.042,.0016,.042,foil);
    m.box(-.011,printY,.021,.020,.0016,.039,foil);
    for(const x of [-.011,.018,.044])m.box(x,printY+.0009,.07,.011,.0016,.021,cloth);
  }else if(design===1){
    // An old harbour chart with a lighthouse and a pair of broken wave lines.
    for(let j=0;j<3;j++)m.box(-.035+j*.027,printY,.085+j%2*.007,.025,.0016,.007,foil);
    m.box(.050,printY,.055,.028,.0016,.061,foil);
    m.box(.050,printY,.025,.041,.0016,.008,foil);
    m.box(.050,printY,.015,.023,.0016,.012,foil);
  }else{
    // Three overlapping tidal contours stamped into the green canvas.
    for(let j=0;j<3;j++)for(let k=0;k<5;k++)
      m.box(-.065+k*.036,printY,.036+j*.021+Math.abs(k-2)*.010,.036,.0016,.0055,foil);
  }
  m.box(.012,printY,d*.38,w*.29,.0016,.0045,foil);
  return m.finish('paper',cloth,paper);
}

// Ordered from underside to exterior wall, rim, then down the interior to the center.
// Each profile segment owns its glaze color, so the bands follow the shape around the lip.
type Ring = [radius:number, height:number, color:number];
function dish(m:Model, profile:Ring[], sides=20) {
  const rim = profile.map(([radius,height])=>Array.from({length:sides},(_,i):Point=>{
    const a=(i+.5)*Math.PI*2/sides;
    return [radius*Math.cos(a),height,radius*Math.sin(a)];
  }));
  for(let j=0;j<profile.length-1;j++){
    for(let i=0;i<sides;i++){
      const next=(i+1)%sides;
      m.quad(rim[j][i],rim[j+1][i],rim[j+1][next],rim[j][next],profile[j][2]);
    }
  }
}

function dinnerPlate(){
  const m=new Model(),teal=0x438489,blue=0x2a6172,cream=0xe8e0c8;
  dish(m,[
    [0,0,0xbfbba6],[.092,0,0xb4b49f],[.102,.004,0xc9c6af],[.106,.012,0xd4cfb8],
    [.145,.016,0xdbdbc4],[.200,.038,teal],[.215,.044,blue],[.216,.051,teal],
    [.208,.057,teal],[.198,.057,0xd2ddca],[.193,.055,blue],[.188,.054,cream],
    [.147,.028,cream],[.131,.024,0xd4d8c1],[.126,.023,cream],[0,.023,cream]
  ],24);
  return m.finish('ceramic',teal,cream);
}

function soupBowl(){
  const m=new Model(),teal=0x41858c,blue=0x396771,cream=0xe6e2cb;
  dish(m,[
    [0,0,0xc5c0a8],[.061,0,0xc2bfa8],[.069,.004,0xd5d2bb],[.069,.015,cream],
    [.089,.024,cream],[.114,.048,teal],[.119,.055,cream],[.135,.084,blue],
    [.138,.091,teal],[.148,.116,teal],[.151,.136,cream],[.155,.141,blue],
    [.154,.147,0x72a5a1],[.148,.150,cream],[.142,.145,cream],[.139,.128,cream],
    [.124,.089,cream],[.104,.054,cream],[.078,.031,0xdbd9c2],[.056,.024,cream],[0,.024,cream]
  ]);
  return m.finish('ceramic',teal,cream);
}

function dinerMug(){
  const m=new Model(),teal=0x5c9695,cream=0xebe1c7;
  dish(m,[
    [0,0,0xbab6a4],[.061,0,0xccc7b1],[.071,.006,0xd5ccb4],[.075,.014,cream],
    [.079,.114,teal],[.0795,.125,cream],[.080,.137,0x3d7379],[.080,.143,cream],
    [.082,.204,teal],[.085,.208,teal],[.085,.216,0x8eb4aa],[.079,.221,cream],
    [.074,.218,cream],[.072,.204,cream],[.068,.045,0xdbd5ba],[.061,.029,cream],[0,.029,cream]
  ],16);
  // A continuous loop with an open hole; the concealed edge overlaps the side wall.
  const outer=[[.065,.187],[.112,.188],[.139,.171],[.153,.147],[.153,.091],[.132,.064],[.103,.055],[.066,.056]];
  const inner=[[.076,.162],[.106,.164],[.120,.155],[.129,.141],[.129,.099],[.117,.083],[.098,.079],[.076,.083]];
  const p=(ring:number[][],i:number,z:number):Point=>[ring[i][0],ring[i][1],z];
  for(let i=0;i<outer.length;i++){
    const j=(i+1)%outer.length, f=.017, b=-f;
    m.quad(p(outer,i,f),p(inner,i,f),p(inner,j,f),p(outer,j,f),cream);
    m.quad(p(outer,j,b),p(inner,j,b),p(inner,i,b),p(outer,i,b),cream);
    m.quad(p(outer,i,f),p(outer,j,f),p(outer,j,b),p(outer,i,b),cream);
    m.quad(p(inner,j,f),p(inner,i,f),p(inner,i,b),p(inner,j,b),0xd8cfb6);
  }
  return m.finish('ceramic',cream,teal);
}

function printing(folded:boolean){
  const m=new Model(),cream=folded?0xd6ceb2:0xe5dbc0,ink=folded?0x384e52:0x72817b;
  const w=folded?.39:.285,d=folded?.48:.365;
  // A creased corner holds the printed area just above the road paint when the page settles.
  const surface=folded?.027:.017;
  m.box(0,surface-.004,0,w,.008,d,cream);
  m.box(-w/2+.006,surface*.5,0,.012,surface,d,folded?0xb4ad96:cream);
  if(folded){
    m.box(.002,.007,-.003,w-.006,.011,d-.004,0xd1c7ab);
    title(m,'BAY',surface+.001,-d*.40,ink);
    m.box(0,surface+.0007,-.119,w*.85,.0015,.004,ink);
    m.box(-.084,surface+.0008,-.040,.132,.0015,.109,0x85978e);
    for(let i=0;i<4;i++)m.box(-.13+i*.027,surface+.0016,-.040+i*.007,.020,.0015,.044,0xb6c3ac);
  }else{
    m.box(-w*.23,surface+.001,-d*.35,w*.29,.0016,.018,0x477a76);
    m.box(w*.13,surface+.001,-d*.34,w*.30,.0016,.006,ink);
    m.box(-w*.04,surface+.001,-d*.21,w*.74,.0016,.005,ink);
    m.box(w*.18,surface+.001,d*.28,w*.32,.0016,.018,0xbc735c);
  }
  for(let c=0;c<2;c++)for(let i=0;i<7;i++){
    if(folded&&c===0&&i<3)continue;
    const left=(c===0?-.41:.04)*w,z=(-.17+i*.072)*d;
    const length=w*(i%3===2?.24:.34);
    m.box(left+length/2,surface+.0008,z,length,.0015,folded?.005:.0038,ink);
  }
  return m.finish('paper',cream,ink);
}

export function makePropModels(): Record<PropKind,PropModel> {
  return {
    'red-book':book(.375,.475,.096,0xa45140,0x783f35,0xe1bd83,'CODE',0),
    'blue-book':book(.400,.495,.085,0x496979,0x354e5c,0xe0c788,'BAY',1),
    'green-book':book(.355,.455,.106,0x667554,0x4a5d46,0xd6ce9d,'TIDE',2),
    plate:dinnerPlate(),bowl:soupBowl(),mug:dinerMug(),
    'loose-page':printing(false),newspaper:printing(true)
  };
}
