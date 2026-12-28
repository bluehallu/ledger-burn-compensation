export type Point={x:number,y:number}
export const size=8192
function percentile(values:ArrayLike<number>,p:number){
  const a=Array.from(values).sort((x,y)=>x-y), k=(a.length-1)*p, i=Math.floor(k)
  return a[i]+(a[Math.ceil(k)]-a[i])*(k-i)
}
function range(a:number[]){return Math.max(...a)-Math.min(...a)}

// Homography from unit square to clockwise TL, TR, BR, BL image corners.
export function project(corners:Point[],width:number,height:number){
  if(corners.length!==4) throw Error('Mark all four corners.')
  const [a,b,c,d]=corners
  const axes=[[1,0],[0,1],[-1,0],[0,-1]]
  const lengths=corners.map(({x,y},i)=>{
    const next=corners[(i+1)%4], dx=next.x-x,dy=next.y-y
    const along=dx*axes[i][0]+dy*axes[i][1]
    if(!Number.isFinite(x+y)||x<0||y<0||x>width||y>height||
       along<(i%2?320:640)||along<.94*Math.hypot(dx,dy))
      throw Error('Check corner order and focus. The panel must span at least 640 × 320 pixels.')
    return along
  })
  const aspect=(lengths[0]+lengths[2])/(lengths[1]+lengths[3])
  if(aspect<1.6||aspect>2.5) throw Error('Check the active rectangle. It should be about twice as wide as tall.')
  const x=b.x-c.x,y=b.y-c.y,z=d.x-c.x,w=d.y-c.y
  const u=a.x-b.x+c.x-d.x,v=a.y-b.y+c.y-d.y
  const g=(u*w-z*v)/(x*w-z*y),h=(x*v-u*y)/(x*w-z*y)
  return (col:number,row:number)=>{
    const s=col/128,t=row/64,k=1+g*s+h*t
    const coord=(q:'x'|'y')=>(a[q]*(1-s-t)+b[q]*(1+g)*s+d[q]*(1+h)*t)/k
    return {x:coord('x'),y:coord('y')}
  }
}

export function measure(image:Pick<ImageData,'data'|'width'|'height'>,corners:Point[]){
  const {data,width,height}=image
  const map=project(corners,width,height)
  function index(x:number,y:number){
    const p=map(x,y)
    return 4*(Math.min(width-1,Math.floor(p.x))+width*Math.min(height-1,Math.floor(p.y)))
  }
  const sums=[0,0,0]
  const samples=new Uint32Array(size*9)
  let n=0
  for(let i=0;i<size;i++) for(const dy of [.35,.5,.65]) for(const dx of [.35,.5,.65]){
    const k=index(i%128+dx,(i>>7)+dy)
    if(data[k+3]!==255) throw Error('Use an opaque photograph.')
    samples[n++]=k
    for(let c=0;c<3;c++){
      if(data[k+c]>=250) throw Error('Highlights clipped. Lower camera exposure.')
      sums[c]+=data[k+c]
    }
  }
  const channel=sums.indexOf(Math.max(...sums))
  const field=new Float64Array(size),noise=[],horizontal=[],vertical=[]
  const rows:number[][]=Array.from({length:64},()=>[])
  const cols:number[][]=Array.from({length:128},()=>[])
  const tiles=Array(64).fill(0)
  for(let i=0;i<size;i++){
    const x=i%128,y=i>>7
    let square=0
    for(let j=0;j<9;j++){
      const v=data[samples[i*9+j]+channel]
      field[i]+=v/9
      square+=v*v/9
    }
    noise.push(Math.sqrt(Math.max(0,square-field[i]**2)))
    if(x<127) horizontal.push(data[index(x+1,y+.5)+channel])
    if(y<63) vertical.push(data[index(x+.5,y+1)+channel])
    rows[y].push(field[i]);cols[x].push(field[i])
    tiles[(y>>3)*8+(x>>4)]+=field[i]/128
  }
  const mid=percentile(field,.5)
  if(mid<60||Math.min(...field)<.5*mid||Math.max(...field)>1.25*mid)
    throw Error('Check exposure, glare or missing pixels.')
  if(Math.max(percentile(horizontal,.95),percentile(vertical,.95))>.8*mid||percentile(noise,.95)>.05*mid)
    throw Error('Pixel gaps unresolved. Check alignment and focus.')
  for(const group of [rows,cols]) if(range(group.map(r=>percentile(r,.5)))>.08*mid)
    throw Error('Camera banding or a lighting gradient was detected.')
  if(range(tiles)>.1*mid) throw Error('Uneven lighting or glare. Retake the photograph.')
  return field
}

export function select(field:Float64Array,threshold:number){
  const low=percentile(field,.05),high=percentile(field,.95)
  const cutoff=Math.max(low*1.06,low+(high-low)*threshold/100)
  return Uint8Array.from(field,v=>Number(high>=low*1.06&&v>=cutoff))
}
export function pack(mask:Uint8Array){
  if(mask.length!==size||mask.some(v=>v>1)) throw Error('Invalid pixel data.')
  const bytes=new Uint8Array(1024)
  mask.forEach((v,i)=>bytes[i>>3]|=v<<(i%8))
  return bytes
}
export function serialize(mask:Uint8Array){
  return Array.from({length:64},(_,y)=>mask.slice(y*128,y*128+128).join('')).join('\n')+'\n'
}

export function parseMask(text:string){
  if(text.length !== 64*129 || !/^(?:[01]{128}\n){64}$/.test(text))
    throw Error('Expected a 128 × 64 binary mask.')
  const mask=Uint8Array.from(text.replaceAll('\n',''), Number)
  if(!mask.some(Boolean)) throw Error('The saved mask has no lit pixels.')
  return mask
}
