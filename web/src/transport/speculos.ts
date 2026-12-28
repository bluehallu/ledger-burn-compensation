import type {Link} from './panel.ts'

export class Speculos implements Link {
  async exchange(bytes: Uint8Array) {
    const data = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
    const response = await fetch('http://127.0.0.1:5178/apdu', {
      method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify({data, tick_timeout: 25}),
      signal: AbortSignal.timeout(4000)
    })
    if (!response.ok) throw Error('Speculos is unavailable. Restart the launcher.')
    const reply = await response.json()
    if (typeof reply.data !== 'string' || !/^(?:[0-9a-f]{2}){2,12}$/i.test(reply.data))
      throw Error('Unexpected emulator response.')
    return Uint8Array.from(reply.data.match(/../g), (s: string) => parseInt(s, 16))
  }
  async close() {}
}
