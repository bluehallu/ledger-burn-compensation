import type {Link} from './panel.ts'

// Ledger HID framing. PanelTest's longest response is 12 bytes, always one report.
export function reports(channel:number, request:Uint8Array){
  const payload=Uint8Array.of(request.length>>8,request.length,...request)
  const frames=[]
  for(let offset=0;offset<payload.length;offset+=59){
    const frame=new Uint8Array(64)
    frame.set([channel>>8,channel,5,0,offset/59])
    frame.set(payload.subarray(offset,offset+59),5)
    frames.push(frame)
  }
  return frames
}

export function decode(view:DataView, channel:number){
  if(view.byteLength<2||view.getUint16(0)!==channel) return
  if(view.byteLength!==64||view.getUint8(2)!==5||view.getUint16(3)!==0)
    throw Error('Invalid USB report.')
  const n=view.getUint16(5)
  if(n<2||n>12) throw Error('Invalid response length.')
  return new Uint8Array(view.buffer,view.byteOffset+7,n).slice()
}

export class WebHID implements Link {
  private device:HIDDevice
  private constructor(device:HIDDevice){this.device=device}
  static async open(){
    if(!navigator.hid) throw Error('WebHID requires a supported desktop browser such as Chrome or Edge.')
    const [device]=await navigator.hid.requestDevice({filters:[{vendorId:0x2c97,usagePage:0xffa0}]})
    if(!device) throw Error('No test device selected.')
    if((device.productId>>8)!==0x50) throw Error('Only Nano S Plus is supported.')
    await device.open()
    return new WebHID(device)
  }
  async exchange(request:Uint8Array){
    const channel=crypto.getRandomValues(new Uint16Array(1))[0] || 1
    const device=this.device
    return new Promise<Uint8Array>((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer); device.removeEventListener('inputreport',receive)}
      const fail=(err:unknown)=>{cleanup();reject(err)}
      const receive=(event:HIDInputReportEvent)=>{
        try {
          const response=decode(event.data,channel)
          if(response){ cleanup();resolve(response) }
        } catch(err){fail(err)}
      }
      const timer=setTimeout(()=>fail(Error('USB response timed out. Check the test device.')),4000)
      device.addEventListener('inputreport',receive)
      void (async()=>{
        for(const frame of reports(channel,request)) await device.sendReport(0,frame)
      })().catch(fail)
    })
  }
  async close(){if(this.device.opened) await this.device.close()}
}
