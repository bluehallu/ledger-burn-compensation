import {test, expect, type APIRequestContext, type Page} from '@playwright/test'

const emulator = 'http://127.0.0.1:5178'

// These calls come from the test process. The website has no button controls.
async function press(request: APIRequestContext, button: 'both' | 'left') {
  const response = await request.post(emulator+'/button/'+button, {
    headers: {Origin: 'http://127.0.0.1:5173'},
    data: {action: 'press-and-release'},
  })
  expect(response.ok()).toBe(true)
}

async function loadPhoto(page: Page) {
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=1280;canvas.height=640
    const c=canvas.getContext('2d')!
    c.fillRect(0,0,1280,640)
    for(let y=0;y<64;y++)for(let x=0;x<128;x++){
      c.fillStyle=(x+3*y)%5===0?'#b4b4b4':'#969696'
      c.fillRect(x*10+1,y*10+1,8,8)
    }
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('#file').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
}

async function measurePhoto(page: Page) {
  await loadPhoto(page)
  const canvas=page.locator('#photo')
  await canvas.scrollIntoViewIfNeeded()
  const r=(await canvas.boundingBox())!
  for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]]){
    const left=r.x+x*r.width, top=r.y+y*r.height
    await page.mouse.move(left+(x?-12:12),top+(y?-12:12))
    await page.mouse.down()
    await page.mouse.move(left+(x?2:-2),top+(y?2:-2))
    await page.mouse.up()
  }
  await page.locator('#measure').click()
  await expect(page.locator('#count')).toContainText('1,639')
}

test('update a mask from a photo and a saved copy using device approval',async({page,request})=>{
  test.setTimeout(60000)
  const errors:string[]=[]
  const routes:string[]=[]
  const commands:string[]=[]
  page.on('request',r=>{
    const url=new URL(r.url())
    if(url.origin!==emulator)return
    routes.push(url.pathname)
    if(url.pathname==='/apdu' && r.method()==='POST') commands.push(r.postDataJSON().data)
  })
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('./')
  const run=page.locator('#run')
  const state=page.locator('#state')
  const previewOf=(id:string)=>page.locator(id).evaluate(c=>(c as HTMLCanvasElement).toDataURL())
  await expect(run).toBeDisabled()
  await expect(page.locator('#duration,#hours,#stop,#screen')).toHaveCount(0)

  await measurePhoto(page)
  const preview=await previewOf('#mask')
  await page.locator('#saveMask').click()
  await expect(page.locator('#savedCount')).toContainText('1,639')
  await page.locator('#use').click()
  expect(await previewOf('#selectedMask')).toBe(preview)
  await run.click()
  expect(await previewOf('#reviewMask')).toBe(preview)
  await page.locator('#close').click()
  expect(commands).toHaveLength(0)

  await page.reload()
  await expect(run).toBeDisabled()
  await expect(page.locator('#editor')).toBeHidden()
  await page.locator('#openMask').click()
  expect(await previewOf('#selectedMask')).toBe(preview)
  await page.locator('#usb').click()
  await run.click()
  await expect(page.locator('dialog')).toContainText('disposable')
  await page.locator('#close').click()
  await page.locator('#spec').click()
  await run.click()
  expect(await previewOf('#reviewMask')).toBe(preview)
  expect(commands).toHaveLength(0)
  await page.locator('#accept').click()
  await expect(state).toHaveText('Awaiting approval')
  await press(request,'both')
  await expect(state).toHaveText('Mask updated')

  // Reconstruct the expected checker pattern independently of the site.
  const mask=Buffer.alloc(1024)
  for(let y=0;y<64;y++)for(let x=0;x<128;x++){
    if((x+3*y)%5===0)mask[y*16+(x>>3)]|=1<<(x%8)
  }
  const chunks=commands.filter(c=>c.startsWith('e104'))
  expect(chunks).toHaveLength(8)
  for(let i=0;i<8;i++){
    expect(chunks[i]).toBe('e1040'+i+'0080'+mask.subarray(i*128,(i+1)*128).toString('hex'))
  }

  await page.locator('#openMask').click()
  await run.click()
  await page.locator('#accept').click()
  await expect(state).toHaveText('Awaiting approval')
  await press(request,'left')
  await expect(state).toHaveText('Cancelled')
  await page.locator('#forgetMask').click()
  await page.reload()
  await expect(page.locator('#saved')).toBeHidden()
  await expect(run).toBeDisabled()
  expect(errors).toEqual([])
  expect(new Set(routes)).toEqual(new Set(['/apdu']))
  expect(commands.every(c=>/^e1(01|04|07)/.test(c))).toBe(true)
})

test('loading a new photo clears the upload selection but preserves the saved mask',async({page})=>{
  await page.goto('./')
  await measurePhoto(page)
  await page.locator('#saveMask').click()
  await page.reload()
  const open=page.locator('#openMask')
  const run=page.locator('#run')
  const selected=()=>page.locator('#selectedMask').evaluate(c=>(c as HTMLCanvasElement).toDataURL())
  await open.click()
  await expect(run).toBeEnabled()
  const preview=await selected()

  // Hold the decoder open so the assertions exercise the pending state even on a fast machine.
  await page.evaluate(()=>{
    const gate=new Promise<void>(resolve=>window.addEventListener('resume-decode',()=>resolve(),{once:true}))
    window.createImageBitmap=new Proxy(window.createImageBitmap,{
      async apply(target,receiver,args){
        document.body.dataset.decoding='true'
        await gate
        return Reflect.apply(target,receiver,args)
      },
    })
  })
  await loadPhoto(page)
  await expect(page.locator('body')).toHaveAttribute('data-decoding','true')
  await expect(run).toBeDisabled()
  await expect(open).toBeDisabled()
  await expect(page.locator('#saved')).toBeVisible()
  await page.evaluate(()=>window.dispatchEvent(new Event('resume-decode')))
  await expect(page.locator('#editor')).toBeVisible()
  await expect(open).toBeEnabled()
  await expect(run).toBeDisabled()
  await open.click()
  await expect(run).toBeEnabled()
  expect(await selected()).toBe(preview)
})

test('unreadable saved masks can be forgotten without selecting a pattern',async({page})=>{
  await page.goto('./')
  await page.evaluate(()=>localStorage.setItem('panel-lab:mask:128x64:v1','bad'))
  await page.reload()
  await expect(page.locator('#openMask')).toBeHidden()
  await expect(page.locator('#storageNotice')).toContainText('Invalid')
  await page.locator('#forgetMask').click()
  await expect(page.locator('#saved')).toBeHidden()
})
