# Panel Lab website

This static Vite site prepares a compensation mask for [PanelTest](../app/README.md) 0.5.0 (protocol 3). Photo analysis happens locally. The website checks the target app, sends the packed 1024-byte bitmap and reads the approval result. The device controls all screens.

## Development

Use Node 24. From `web/` run the following commands.

```sh
npm ci --ignore-scripts
npm run dev
```

Open http://localhost:5173. For uploads, leave the [project emulator](../README.md) running. Photo analysis and unit tests work independently.

- `npm test` checks calibration, mask storage, HID framing and the upload protocol.
- `npm run build` checks TypeScript and builds `dist/`, the only directory deployed to Pages.
- `npm run test:e2e` runs Chrome against headless Speculos. CI uses Chromium.

For a local end-to-end test, stop graphical Speculos so port 5178 is free. From the repository root run `docker compose run --rm app build`, then `docker compose run --rm --service-ports app headless`. In another terminal, run `npm run build` and `npm run test:e2e` from `web/`. Playwright uses a running dev server or starts a preview of the production build. Only the separate test process operates virtual buttons through the headless API.

## Photo calibration

Use only a sharp, straight-on photo of an illuminated blank white field with independently verified orientation. Never photograph PIN entry. Avoid clipping, reflections and banding. Aim for at least five camera pixels per OLED pixel with visible gaps. Speculos cannot measure real wear.

Import the photograph and mark the outer edges of the active rectangle clockwise from top left. Drag to fine-tune with the magnifier. Measure, inspect pixels and adjust the threshold. The heatmap uses relative brightness. White mask pixels would illuminate. A uniform field selects nothing. Export a local 64-row ASCII mask or select it for upload. Keep private files in the ignored root calibration directory.

**Save in browser** stores just the 128 × 64 mask in local storage. Other pages on the same origin can read or modify it. **Open mask** selects a copy for review. **Forget** removes the stored copy. Neither operation sends a command. Always inspect the final preview. Storage is separate for the local site and GitHub Pages.

The browser maps the four corners using a homography and samples nine points near each pixel centre in the strongest channel. It checks exposure, inter-pixel gaps, variation, banding and glare. The threshold spans the 5th to 95th brightness percentiles, with a minimum 6% separation from the low reference. These experimental checks can miss camera shading and misalignment. Check repeat photos before considering exposure.

## Updating a mask

Choose Speculos or a disposable, asset-free USB test device. Inspect the preview and destination before sending. On the device, press both buttons to save or either button to cancel. In graphical Speculos, use Down to save and Left or Right to cancel. The prompt expires after about 20 seconds. Saving returns the app to Help. Press Right to show compensation.

The saved browser copy and the device mask are independent. Closing the website does not clear the device display or erase its mask. Restarting Speculos loses its emulated mask. You can upload a saved browser copy again.

**Selective wear is irreversible.** White areas in the inverse are pixels excluded by the mask. They can include healthy pixels. Recheck the entire panel on a white field before drawing conclusions. There is no calibrated exposure time. Stay present during any separately approved work on disposable test hardware.
