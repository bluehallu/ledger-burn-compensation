import {measure,select,serialize,parseMask, type Point} from './measure.ts'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const canvas=(id:string)=>el<HTMLCanvasElement>(id)
const storageKey='panel-lab:mask:128x64:v1'
const saveHint='Saving keeps one mask in this browser, without the photograph. Other pages on this origin can read it.'

export function drawMask(target:HTMLCanvasElement, mask:Uint8Array){
  const context=target.getContext('2d')!
  const pixels=context.createImageData(128,64)
  mask.forEach((bit,i)=>{
    const value=bit*255
    pixels.data.set([value,value,value,255],4*i)
  })
  context.putImageData(pixels,0,0)
}

function savedMaskControls(onSelect:(mask:Uint8Array)=>void){
  const notice=el('storageNotice')
  const open=el<HTMLButtonElement>('openMask')
  const save=el<HTMLButtonElement>('saveMask')
  let saved:Uint8Array|undefined
  function restore(){
    saved=undefined
    notice.textContent=''
    el('saved').hidden=true
    save.textContent='Save in browser'
    try{
      const value=localStorage.getItem(storageKey)
      if(value===null)return
      el('saved').hidden=false
      save.textContent='Replace saved mask'
      saved=parseMask(value)
      drawMask(canvas('savedPreview'),saved)
      el('savedCount').textContent=saved.reduce((a,b)=>a+b,0).toLocaleString('en-US')+' pixels'
    }catch{
      notice.textContent=el('saved').hidden?'Browser storage unavailable. You can still export a mask.':'Invalid saved mask. Forget it or save a new one.'
      el('savedCount').textContent='Unreadable'
    }finally{
      open.hidden=el('savedPreview').hidden=!saved
    }
  }
  open.onclick=()=>{if(saved)onSelect(saved.slice())}
  el('forgetMask').onclick=()=>{
    try{
      localStorage.removeItem(storageKey)
      restore()
      el('saveHint').textContent=saveHint
    }catch{notice.textContent='Unable to remove the mask. Check browser storage permissions.'}
  }
  window.addEventListener('storage',e=>{if(!e.key||e.key===storageKey)restore()})
  restore()
  return (mask:Uint8Array)=>{
    try{
      localStorage.setItem(storageKey,serialize(mask))
      restore()
      el('saveHint').textContent='Saved in this browser. Open it from Photo calibration on your next visit.'
    }catch{el('saveHint').textContent='Could not save in this browser. Use Export mask instead.'}
  }
}

export function setupCalibration(onSelect:(mask?:Uint8Array)=>void){
  const saveMask=savedMaskControls(onSelect)
  const file=el<HTMLInputElement>('file'), drop=el('drop'), photo=canvas('photo'), zoom=canvas('zoom')
  const ctx=photo.getContext('2d')!, z=zoom.getContext('2d')!, source=document.createElement('canvas')
  const raw=source.getContext('2d',{willReadFrequently:true})!
  const threshold=el<HTMLInputElement>('threshold')
  let points:Point[]=[], dragging=-1, field:Float64Array, mask:Uint8Array, serial=0
  const names=['top-left','top-right','bottom-right','bottom-left']
  function invalidate(){
    el('quality').textContent=''
    el('results').hidden=true
    onSelect()
  }
  function redraw(){
    ctx.drawImage(source,0,0)
    const scale=photo.width/(photo.clientWidth||photo.width)
    ctx.strokeStyle='#bdaaff';ctx.lineWidth=2*scale;ctx.beginPath()
    for(const p of points)ctx.lineTo(p.x,p.y)
    if(points.length===4)ctx.closePath()
    ctx.stroke()
    for(const p of points){
      ctx.beginPath();ctx.arc(p.x,p.y,6*scale,0,Math.PI*2)
      ctx.fillStyle='#6245e8';ctx.fill();ctx.strokeStyle='white';ctx.stroke()
    }
    el('markHint').textContent=points.length===4?'Review all four corners':'Mark the '+names[points.length]+' corner'
    el<HTMLButtonElement>('measure').disabled=points.length!==4
  }
  function reset(){
    invalidate();points=[];dragging=-1;zoom.hidden=true;el('position').textContent='';redraw()
  }
  function remove(){
    serial++;file.value='';el('editor').hidden=true
    source.width=photo.width=1;source.height=photo.height=1
    reset()
  }
  async function load(f:File){
    const id=++serial
    // A slow decode must never leave a previous mask ready to send.
    onSelect()
    const open=el<HTMLButtonElement>('openMask')
    el('editor').inert=open.disabled=true
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>30000000)
        throw Error('Choose a JPG, PNG or WebP photograph under 30 MB.')
      const bmp=await createImageBitmap(f,{imageOrientation:'from-image'})
      if(id!==serial){bmp.close();return}
      if(bmp.width*bmp.height>26000000 || bmp.width<640 || bmp.height<320){
        bmp.close();throw Error('Use a photo of at least 640 × 320 and at most 26 megapixels.')
      }
      source.width=photo.width=bmp.width;source.height=photo.height=bmp.height
      raw.drawImage(bmp,0,0);bmp.close()
      el('notice').hidden=true;el('editor').hidden=false;reset()
      el('editor').scrollIntoView({block:'start'})
    }catch(e){
      if(id!==serial)return
      el('notice').hidden=false;el('notice').textContent=e instanceof Error?e.message:'Cannot open photograph.'
    }finally{
      if(id===serial)el('editor').inert=open.disabled=false
    }
  }
  drop.onclick=()=>file.click()
  file.onchange=()=>{if(file.files?.length) void load(file.files[0]);file.value=''}
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
  drop.ondragleave=()=>drop.classList.remove('over')
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer?.files[0];if(f)void load(f)}
  el('remove').onclick=remove;el('reset').onclick=reset
  function locate(e:PointerEvent){
    const r=photo.getBoundingClientRect()
    return {x:Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*photo.width),
            y:Math.round(Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*photo.height)}
  }
  function magnify(p:Point){
    zoom.hidden=false; zoom.style.right=p.x>photo.width/2?'auto':'12px'
    zoom.style.left=p.x>photo.width/2?'12px':'auto'
    z.imageSmoothingEnabled=false;z.fillStyle='#242434';z.fillRect(0,0,150,150)
    z.drawImage(source,p.x-25,p.y-25,50,50,0,0,150,150)
    z.fillStyle='#bc95ff';z.fillRect(74,0,1,150);z.fillRect(0,74,150,1)
    el('position').textContent='X '+p.x+'  ·  Y '+p.y
  }
  photo.onpointerdown=e=>{
    if(!e.isPrimary)return
    const p=locate(e)
    dragging=points.findIndex(q=>Math.hypot(p.x-q.x,p.y-q.y)<16*photo.width/photo.clientWidth)
    if(dragging<0&&points.length<4)dragging=points.length
    if(dragging<0)return
    invalidate();photo.setPointerCapture(e.pointerId);points[dragging]=p;magnify(p);redraw()
  }
  photo.onpointermove=e=>{
    if(!e.isPrimary)return
    const p=locate(e);magnify(p)
    if(dragging>=0){points[dragging]=p;redraw()}
  }
  photo.onpointerup=photo.onpointercancel=()=>{dragging=-1;zoom.hidden=true}
  photo.onpointerleave=()=>{if(dragging<0)zoom.hidden=true}
  const stops=[[37,33,72],[118,86,235],[248,164,166],[255,241,171]]
  function render(){
    const low=Math.min(...field),span=Math.max(1,Math.max(...field)-low)
    const v=Number(threshold.value)
    el('level').textContent=v+'%';threshold.style.setProperty('--pct',2*(v-50)+'%')
    mask=select(field,v)
    const count=mask.reduce((s,n)=>s+n,0)
    el('count').textContent=count.toLocaleString('en-US')+' / 8,192 selected'
    el<HTMLButtonElement>('use').disabled=el<HTMLButtonElement>('saveMask').disabled=!count
    el('saveHint').textContent=saveHint
    el('quality').textContent=count?'':'No eligible pixels. The field may be uniform.'
    drawMask(canvas('mask'),mask)
    const c=canvas('heat').getContext('2d')!,pixels=c.createImageData(128,64)
    field.forEach((value,i)=>{
      const t=(value-low)/span*3, j=Math.min(2,Math.floor(t))
      const color=stops[j].map((a,k)=>a+(stops[j+1][k]-a)*(t-j))
      pixels.data.set([...color,255],4*i)
    })
    c.putImageData(pixels,0,0)
    for(const target of [canvas('heat'),canvas('mask')]){
      target.onpointermove=e=>{
        const r=target.getBoundingClientRect()
        const x=Math.min(127,Math.floor((e.clientX-r.left)/r.width*128)),y=Math.min(63,Math.floor((e.clientY-r.top)/r.height*64))
        el('pixel').textContent=x+', '+y+'  ·  '+Math.round(field[y*128+x])+'/255'
      }
    }
  }
  el('measure').onclick=()=>{
    invalidate()
    try{
      field=measure(raw.getImageData(0,0,source.width,source.height),points)
      el('results').hidden=false;render()
      el('results').scrollIntoView({block:'nearest'})
    }catch(e){el('quality').textContent=(e as Error).message}
  }
  threshold.oninput=()=>{onSelect();render()}
  el('export').onclick=()=>{
    const a=document.createElement('a')
    a.download='mask.txt';a.href=URL.createObjectURL(new Blob([serialize(mask)],{type:'text/plain'}))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  el('use').onclick=()=>onSelect(mask.slice())
  el('saveMask').onclick=()=>saveMask(mask)
}
