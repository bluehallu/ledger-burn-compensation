import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decode,reports} from '../src/transport/webhid.ts'
import {Panel} from '../src/transport/panel.ts'


const identity = Uint8Array.of(...new TextEncoder().encode('PNL'), 3, 128, 64, 0, 5, 0, 27)
const mask = Uint8Array.from({length: 1024}, (_, i) => i % 256)
const ok = (...data: number[]) => Uint8Array.of(...data, 0x90, 0)

test('only the exact PanelTest identity allows a transfer', async () => {
  const invalid = [identity.slice(1), Uint8Array.of(...identity, 0)]
  for (const index of identity.keys()) {
    const mismatch = identity.slice()
    mismatch[index] ^= 1
    invalid.push(mismatch)
  }
  for (const reply of invalid) {
    let closed = false
    const panel = new Panel({
      async close() { closed = true },
      async exchange(request) {
        assert.deepEqual([...request], [0xe1, 1, 0, 0, 0])
        return ok(...reply)
      },
    })
    await assert.rejects(panel.upload(mask, assert.fail), /Expected PanelTest/)
    assert.equal(closed, true)
  }
})

test('invalid masks never reach the device', async () => {
  for (const invalid of [new Uint8Array(512).fill(1), new Uint8Array(1024)]) {
    const panel = new Panel({async close() {}, async exchange() { assert.fail() }})
    await assert.rejects(panel.upload(invalid, assert.fail), /nonempty/)
  }
})

test('the updater identifies, sends eight ordered chunks, waits for approval and disconnects', async () => {
  const events: string[] = []
  const replies = [ok(1), ok(2)]
  const panel = new Panel({
    async close() { events.push('close') },
    async exchange(request) {
      if (request[1] === 1) {
        events.push('identify')
        return ok(...identity)
      }
      if (request[1] === 7) {
        assert.deepEqual([...request], [0xe1, 7, 0, 0, 0])
        events.push('status')
        return replies.shift()!
      }
      const index = request[2]
      events.push(String(index))
      assert.deepEqual([...request.slice(0, 5)], [0xe1, 4, index, 0, 128])
      assert.deepEqual(request.slice(5), mask.slice(index * 128, (index + 1) * 128))
      return ok()
    },
  })
  assert.equal(await panel.upload(mask, () => events.push('prompt')), 'saved')
  assert.deepEqual(events, [
    'identify', '0', '1', '2', '3', '4', '5', '6', '7', 'prompt', 'status', 'status', 'close'
  ])
})

test('cancelled, interrupted and malformed responses cannot report a saved mask', async () => {
  for (const reply of [ok(3), ok(0), ok(4), ok(), ok(2, 1)]) {
    let closed = false
    const panel = new Panel({
      async close() { closed = true },
      async exchange(request) {
        if (request[1] === 1) return ok(...identity)
        if (request[1] === 4) return ok()
        return reply
      },
    })
    const result = panel.upload(mask, () => {})
    if (reply[0] === 3) assert.equal(await result, 'cancelled')
    else await assert.rejects(result, /upload status|interrupted/)
    assert.equal(closed, true)
  }
})

test('a pending update stops further chunks and closes the link', async () => {
  let requests = 0
  let closed = false
  const panel = new Panel({
    async close() { closed = true },
    async exchange() {
      if (++requests === 1) return ok(...identity)
      return Uint8Array.of(0x69, 0x85)
    },
  })
  await assert.rejects(panel.upload(mask, assert.fail), /pending approval/)
  assert.equal(requests, 2)
  assert.equal(closed, true)
})

test('HID boundaries preserve the 133 byte upload request',()=>{
  const request=Uint8Array.from({length:133},(_,i)=>i)
  const frames=reports(0x1234,request)
  assert.equal(frames.length,3)
  frames.forEach((f,i)=>{
    assert.equal(f.length,64)
    assert.deepEqual([...f.slice(0,5)],[18,52,5,0,i])
  })
  const data=frames.flatMap(f=>[...f.slice(5)])
  assert.deepEqual(data.slice(0,135),[0,133,...request])
  const reply=reports(17,Uint8Array.of(144,0))[0]
  const view=new DataView(reply.buffer)
  assert.equal(decode(view,22),undefined)
  assert.deepEqual(decode(view,17),Uint8Array.of(144,0))
  reply[6]=64
  assert.throws(()=>decode(view,17))
})
