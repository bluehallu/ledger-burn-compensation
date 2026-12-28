import './style.css'
import {createIcons, BookOpen, CodeXml, ArrowUpRight, Usb, Monitor, Scan, Grid2x2, Upload, LockKeyhole, ImagePlus, X, ScanLine, Download} from 'lucide'
import {appName, Panel} from './transport/panel.ts'
import {Speculos} from './transport/speculos.ts'
import {WebHID} from './transport/webhid.ts'
import {pack} from './calibration/measure.ts'
import {drawMask, setupCalibration} from './calibration/editor.ts'

createIcons({icons: {BookOpen, CodeXml, ArrowUpRight, Usb, Monitor, Scan, Grid2x2, Upload, LockKeyhole, ImagePlus, X, ScanLine, Download}})

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => el<HTMLButtonElement>(id)
const dialog = el<HTMLDialogElement>('dialog')
const state = el('state')
const hint = el('hint')
let selected: Uint8Array | undefined
let speculos = true

el('supported-app').textContent = appName

function modal(title: string, body: string, action: string, callback?: () => void) {
  el('heading').textContent = title
  el('body').innerHTML = body
  button('accept').textContent = action
  button('accept').onclick = () => {
    dialog.close()
    callback?.()
  }
  dialog.showModal()
}

button('close').onclick = () => dialog.close()
button('guide').onclick = () => modal('Quick guide', `
  <p><b>1. Check orientation.</b> Open PanelTest. From Help, press Left to check UP and DOWN. Press Left again for the white field.</p>
  <p><b>2. Measure brightness.</b> Import a sharp photo of the white field. Mark its corners clockwise from the top left. Speculos cannot measure physical wear. Never photograph PIN entry.</p>
  <p><b>3. Review the mask.</b> White pixels will light. Save one mask in this browser or export it. Choose Select mask or Open mask, then Update mask.</p>
  <p><b>4. Approve locally.</b> Press both buttons to save. On Speculos, use ↓. The browser disconnects when the transfer finishes.</p>
  <p><b>5. Compare screens.</b> From Help, press Right to cycle through the mask, its inverse, white, orientation and Help. The inverse lights the excluded pixels. Use the full white field to judge uniformity. Without a mask, the first two screens are skipped.</p>
  <p>OLED wear is permanent. Stay present. Press both buttons to exit. Use only disposable hardware without assets. <a target="_blank" rel="noopener" href="https://github.com/bluehallu/ledger-burn-compensation#readme">Setup instructions</a></p>`, 'Got it')

function showStatus(label: string, detail: string, tone = '') {
  state.textContent = label
  hint.textContent = detail
  state.dataset.tone = hint.dataset.tone = tone
}

function resetStatus() {
  showStatus(selected ? 'Ready' : 'No mask', speculos
    ? 'Run Start Panel Lab.cmd to launch Speculos.'
    : `Open ${appName} on a disposable Nano S Plus without assets.`)
}

function chooseDestination(useSpeculos: boolean) {
  speculos = useSpeculos
  button('spec').setAttribute('aria-pressed', String(speculos))
  button('usb').setAttribute('aria-pressed', String(!speculos))
  resetStatus()
}
button('spec').onclick = () => chooseDestination(true)
button('usb').onclick = () => chooseDestination(false)

function count(mask: Uint8Array) {
  return mask.reduce((sum, pixel) => sum + pixel, 0).toLocaleString('en-US') + ' / 8,192 pixels'
}

setupCalibration(mask => {
  selected = mask
  el('placeholder').hidden = !!mask
  el('preview').hidden = !mask
  button('run').disabled = !mask
  resetStatus()
  if (mask) {
    drawMask(el<HTMLCanvasElement>('selectedMask'), mask)
    el('selectedCount').textContent = count(mask)
    el('uploadTitle').scrollIntoView({block: 'center'})
    button('run').focus({preventScroll: true})
  }
})
resetStatus()

function lockSelection(locked: boolean) {
  el('calibration').inert = el('editor').inert = locked
  button('spec').disabled = button('usb').disabled = locked
  button('run').disabled = locked || !selected
}

async function upload(mask: Uint8Array) {
  lockSelection(true)
  showStatus('Uploading', speculos ? 'Sending mask to Speculos…' : 'Choose a disposable Nano S Plus.')
  try {
    const panel = new Panel(speculos ? new Speculos() : await WebHID.open())
    const result = await panel.upload(pack(mask), () => {
      showStatus('Awaiting approval', speculos
        ? 'Press ↓ in Speculos within 20 seconds to save. Cancel with ← or →.'
        : 'Press both buttons within 20 seconds to save, or either button to cancel.', 'pending')
    })
    if (result === 'saved') {
      showStatus('Mask updated', speculos
        ? 'Press → in Speculos to view the mask. Re-upload after restarting the emulator.'
        : 'Press Right on the device to view the mask. You can close this page.', 'success')
    } else {
      showStatus('Cancelled', 'Approval was declined or expired. The previous mask is unchanged.')
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Check the device and try again.'
    showStatus('Upload failed', speculos && /fetch|timeout|abort/i.test(message)
      ? 'Check Speculos and allow local network access. Verify the mask before retrying.'
      : message, 'error')
  } finally {
    lockSelection(false)
  }
}

button('run').onclick = () => {
  if (!selected) return
  const mask = selected.slice()
  modal('Review mask', `
    <canvas id="reviewMask" width="128" height="64" aria-label="Mask to upload"></canvas>
    <p><b>${count(mask)}</b> · ${speculos ? 'Speculos' : 'USB device'}</p>
    <p>${speculos ? 'This updates the running emulator.' : 'Only use a disposable Nano S Plus without assets. Never use a wallet holding funds.'} Approve on the device to replace its mask. Saving returns to Help.</p>
    <p>White pixels light on the mask screen. Physical wear is irreversible. A misaligned mask can leave a second ghost image.</p>`,
    speculos ? 'Send mask' : 'Choose device', () => void upload(mask))
  drawMask(el<HTMLCanvasElement>('reviewMask'), mask)
}
