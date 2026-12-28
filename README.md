# Panel Lab

[Panel Lab](https://bluehallu.github.io/ledger-burn-compensation/) measures uneven brightness in a photo of a Ledger Nano S Plus display. The website prepares a compensation mask and uploads it to the app. The two buttons on the Nano control the display.

| Project | Responsibility |
| --- | --- |
| [app/](app/README.md) | PanelTest, a Rust app for browsing patterns and saving an approved mask |
| [web/](web/README.md) | Local photo analysis, mask preview, export and upload |

**Start with Speculos.** This experimental app has never been tested on hardware. Never install or run it on a wallet holding assets. Selective wear is permanent. It can dim brighter pixels and leave a second ghost image. It cannot restore brightness.

## Try it on Windows

1. Start Docker Desktop with Linux containers. Install VcXsrv if needed. The shortcut starts it on display 0 if installed in the default location.
2. Double-click **Start Panel Lab.cmd**. It opens the website, builds PanelTest and starts a separate Speculos window on **Help**. The first run downloads Ledger's development image.
3. Focus Speculos. Before uploading a mask, press **←** for the UP/DOWN orientation check or **→** for a white field. Press the opposite key to return to Help.
4. In the browser, [measure a white-field photograph](web/README.md#photo-calibration) and choose **Select mask**, or use **Open mask** to retrieve a saved copy. Choose **Speculos** and **Update mask**. Review the selected pixels and click **Send mask**. Allow local network access if prompted.
5. At the save prompt in Speculos, press **↓** to approve or **←** or **→** to cancel. After approval, the app returns to Help. Press **→** to show the mask. You can close the website.

## Device controls

| Nano S Plus | Speculos | While browsing | At the save prompt |
| --- | --- | --- | --- |
| Left | ← | Previous screen | Cancel |
| Right | → | Next screen | Cancel |
| Both briefly | ↓ | Clear the display and exit | Save the replacement mask |

From Help, moving right cycles through **compensation → inverse → white → UP/DOWN → Help**. Before the first approved upload, the app skips compensation and inverse. Only the save prompt expires, after about 20 seconds. Closing the website does not stop the display. Press both buttons to exit.

The inverse lights exactly the pixels excluded by the mask. It can reveal differences within that group. A uniform-looking inverse alone cannot validate the mask. Compare repeat white-field photos under the same conditions to check overall progress.

The app does not change [PIN lock or screen saver settings](https://support.ledger.com/article/Ledger-Nano-X-Nano-S-Plus-Navigation-Menu-Map). The OS may interrupt the display. There is no verified exposure time or guarantee of uninterrupted operation. Use brief, attended checks on approved disposable hardware only. Unplug immediately if it stalls. Never share a PIN or recovery phrase or photograph PIN entry.

## Development

Run these commands from the repository root.

| Command | Result |
| --- | --- |
| `docker compose up` | Build PanelTest and open graphical Speculos. Requires a running X server. |
| `docker compose run --rm app test` | Build the app and run the headless device tests. |
| `npm --prefix web ci --ignore-scripts` | Install the website dependencies with Node 24. |
| `npm --prefix web run dev` | Serve the local website on port 5173. |

The [app guide](app/README.md) covers Ledger Dev Tools, storage and the upload protocol. The [website guide](web/README.md) covers calibration, browser tests and deployment. Speculos 0.27.8 cannot retain Rust app storage across emulator restarts. Use **Save in browser** to keep a copy you can upload again.

Compose publishes the emulator API on `127.0.0.1:5178`. The graphical launcher permits only the APDU route from the project's GitHub Pages origin and local development origins. Other projects on that Pages origin share browser permissions. Stop the emulator when finished. WebHID requires a disposable, asset-free Nano S Plus already running PanelTest. The site cannot install the app or approve a save prompt.
