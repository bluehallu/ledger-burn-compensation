export interface Link {
  exchange(request: Uint8Array): Promise<Uint8Array>
  close(): Promise<void>
}

const version = [0, 5, 0] as const
const apiLevel = 27
export const appName = `PanelTest ${version.join('.')}`

export class Panel {
  private readonly link: Link
  constructor(link: Link) { this.link = link }

  private async send(ins: number, arg = 0, data: Uint8Array = new Uint8Array()) {
    const result = await this.link.exchange(Uint8Array.of(0xe1, ins, arg, 0, data.length, ...data))
    if (result.length < 2) throw Error('Incomplete panel response.')
    const status = result.at(-2)! * 256 + result.at(-1)!
    if (status === 0x6985) throw Error('Finish the pending approval on the device first.')
    if (status !== 0x9000) throw Error(`Check that ${appName} is open and ready for a mask.`)
    return result.slice(0, -2)
  }

  private async identify() {
    const info = await this.send(1)
    const signature = String.fromCharCode(...info.subarray(0, 3))
    const [protocol, width, height, major, minor, patch, api] = info.subarray(3)
    if (info.length !== 10 || signature !== 'PNL' || protocol !== 3 ||
        width !== 128 || height !== 64 || api !== apiLevel ||
        major !== version[0] || minor !== version[1] || patch !== version[2]) {
      throw Error(`Expected ${appName} for API ${apiLevel}.`)
    }
  }

  async upload(packed: Uint8Array, onPending: () => void): Promise<'saved' | 'cancelled'> {
    try {
      if (packed.length !== 1024 || !packed.some(Boolean)) throw Error('Select a nonempty 128 × 64 mask.')
      await this.identify()
      for (let i = 0; i < 8; i++) {
        const reply = await this.send(4, i, packed.slice(i * 128, (i + 1) * 128))
        if (reply.length) throw Error('Unexpected upload response.')
      }

      // The app owns the 20-second approval window. Stop waiting if it becomes unresponsive.
      const deadline = Date.now() + 25000
      onPending()
      do {
        const status = await this.send(7)
        if (status.length !== 1) throw Error('Unexpected upload status.')
        switch (status[0]) {
          case 1: break
          case 2: return 'saved'
          case 3: return 'cancelled'
          default: throw Error('Upload interrupted. Check the mask on the device.')
        }
        await new Promise(resolve => setTimeout(resolve, 400))
      } while (Date.now() < deadline)
      throw Error('Could not verify approval. Check the mask on the device.')
    } finally {
      await this.link.close()
    }
  }
}
