import {test} from 'node:test'
import assert from 'node:assert/strict'
import {measure,pack,select,serialize,parseMask,project} from '../src/calibration/measure.ts'

const corners=[{x:0,y:0},{x:1280,y:0},{x:1280,y:640},{x:0,y:640}]
function photo(value:(x:number,y:number)=>number){
  const data=new Uint8ClampedArray(1280*640*4)
  for(let y=0;y<640;y++)for(let x=0;x<1280;x++){
    const v=x%10===0||x%10===9||y%10===0||y%10===9?0:value(Math.floor(x/10),Math.floor(y/10))
    const k=(y*1280+x)*4
    data[k]=data[k+1]=data[k+2]=v;data[k+3]=255
  }
  return {data,width:1280,height:640}
}
test('select and export bright pixels in row order, leftmost bit first',()=>{
  const field=measure(photo((x,y)=>(x+y*3)%5===0?180:150),corners)
  const mask=select(field,80)
  const bytes=pack(mask)
  assert.equal(bytes[0],33)
  const lines=serialize(mask).trim().split('\n')
  assert.equal(lines.length,64)
  for(let i=0;i<8192;i++){
    const expected=Number(((i%128)+3*(i>>7))%5===0)
    assert.equal((bytes[i>>3]>>(i%8))&1,expected)
    assert.equal(Number(lines[i>>7][i%128]),expected)
  }
  assert.throws(()=>pack(new Uint8Array(512)))
})
test('saved masks preserve orientation and reject missing, empty or invalid pixels',()=>{
  const mask=new Uint8Array(8192)
  mask[0]=mask[127]=mask[8190]=1
  const text=serialize(mask)
  assert.deepEqual(parseMask(text),mask)
  for(const bad of [text.slice(1),text+'\n',text.replace('1','2'),text.replaceAll('1','0')])
    assert.throws(()=>parseMask(bad))
})
test('uniform fields stay off and raising the threshold reduces selection',()=>{
  assert.equal(select(measure(photo(()=>170),corners),80).some(Boolean),false)
  const f=Float64Array.from({length:8192},(_,i)=>140+i%40)
  const count=(v:number)=>select(f,v).reduce((s,n)=>s+n,0)
  assert.ok(count(60)>count(90))
})
test('perspective correction and photo quality gates',()=>{
  const skew=[corners[0],corners[1],{x:1280/1.05,y:640/1.05},{x:0,y:640/1.05}]
  const p=project(skew,1280,640)(64,32)
  assert.ok(Math.abs(p.x-640/1.025)<.001 && Math.abs(p.y-320/1.025)<.001)
  assert.throws(()=>measure(photo(()=>255),corners),/clipped/)
  assert.throws(()=>measure(photo((x,y)=>y%2?160:140),corners),/banding/)
  assert.throws(()=>measure(photo((x,y)=>x===3&&y===5?225:150),corners),/glare/)
  assert.throws(()=>measure(photo(()=>150),[{x:4,y:0},...corners.slice(1)]),/alignment/)
})
