<img src="extension/icons/replay-cut-128.png" width="76" height="76" align="right" alt="Faceless icon">

# Faceless YouTube

**Keep listening to the host. Keep watching the footage.** Faceless is a Chrome extension for Windows and Mac. When a video cuts to a solo presenter talking to the camera, Faceless covers the shot with footage you've already seen from that same video. YouTube keeps playing the original audio and captions.

For example, when an analyst cuts away from a play to explain it, you can watch the play again while listening to the explanation. Faceless also works outside sports. It looks for a person facing the camera, without trying to identify them or understand the commentary.

**Watching at night?** Right-click the icon and choose **Toggle dimming** to start at half brightness on first use. Toggle it with **Ctrl+Shift+X** on Windows or **Cmd+Shift+X** on Mac. Choose **Switch player / page** to dim the entire YouTube watch page. Use the **Night** slider to reduce blue independently. [See all dimming controls](#night-dimming).

**[Download Faceless for Chrome](https://github.com/jeffersonmoss/Faceless-YouTube/releases/latest/download/Faceless-for-Chrome.zip)** · [Installation](#install-on-windows-or-mac) · [Channel settings](#channel-settings) · [Storage](#what-gets-saved) · [Troubleshooting](#warnings-and-errors)

**Left-click the pinned icon to hide presenters for one video.** Click again to turn it off. By default, the next video starts with Faceless off. To make it automatic for a favorite channel, right-click the icon during one of its videos and choose **This channel → Always run**.

**No video files accumulate on your drive.** Faceless keeps a small, temporary replay buffer in RAM. It never saves or uploads your footage. Closing the tab or changing videos clears the buffer.

## Install on Windows or Mac

Use desktop Google Chrome 121 or newer. Both platforms use the same ZIP. It includes the detection models and needs no separate installer, account, API key or build tools.

1. [Download **Faceless-for-Chrome.zip**](https://github.com/jeffersonmoss/Faceless-YouTube/releases/latest/download/Faceless-for-Chrome.zip). If you visit [Releases](https://github.com/jeffersonmoss/Faceless-YouTube/releases), choose that file under **Assets**.
2. Extract it to a folder you'll keep.
   - **Windows** — Right-click the ZIP, choose **Extract All**, and pick a folder such as `Documents\Faceless`.
   - **Mac** — Double-click the ZIP in Finder. Move the extracted folder somewhere permanent, such as `Documents/Faceless`.
3. Type `chrome://extensions` in Chrome's address bar. Turn on **Developer mode** in the upper right.
4. Click **Load unpacked**. Select the extracted folder containing `manifest.json`. If you downloaded GitHub's full source instead, select the `extension` folder inside it.
5. Click the puzzle-piece **Extensions** button on Chrome's toolbar and pin **Faceless**. Look for the yellow smiley with the red slash.
6. Refresh any YouTube tabs that were already open. Start a regular YouTube video. Left-click the icon for presenter replacement or right-click for dimming. Leave the folder in place so Chrome can load it again.

Chrome also documents [how to load an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

## Night dimming

When your TV or monitor is too bright at its lowest setting, you can shade the video or the whole YouTube watch page. This works even when presenter replacement is off. The first time you install Faceless, the player starts at normal brightness.

The sun marks brightness and the crescent moon marks Night. The brightness slider has a white track and a gray thumb. The controls and shortcut hint dim with the picture down to 30% brightness. Even at full black, the controls remain readable when revealed.

**Move the sliders** by dragging the sun, crescent moon, either percentage or the panel background. The panel starts in the upper-right corner and can sit outside the video even in Player mode. Faceless remembers where you put it across videos and window sizes. Fullscreen starts in the upper-right corner. Leaving fullscreen restores your previous position. Pass the pointer over the panel’s saved location to reveal it. If you forget where it is, press **Alt+Shift+D** on Windows or **Option+Shift+D** on Mac.

**Night** sits just below brightness. Its track changes from blue at 100% to orange at 0% as you slide left. On Windows press **Alt+Shift+D**, then **Tab** to reach Night. On Mac use **Option+Shift+D**, then **Tab**. Use the left and right arrows to adjust.

- **Slide left** for less blue. At 0%, blue is off.
- **Slide right** for more blue. At 100% (the default), colors are unchanged.
- Brightness adjusts all three channels. At half brightness with Night halfway, red and green retain about half their original intensity and blue retains about a quarter.

Night follows the player or page selection, including fullscreen and replays. The brightness toggle leaves Night alone. To restore normal colors, move Night all the way right or press **End** while Night has focus.

**Right-click the pinned Faceless icon** on a video to find these controls.

| Menu item | What it does |
| --- | --- |
| **Toggle dimming** | Starts at 50% brightness on first use. Toggle off to return to full brightness, then on to restore the last dimmed level, including black. A brief centered hint shows the keyboard controls. |
| **Dimming level** | Select one of nine presets from 10% to 90% dimmer. The slider displays brightness remaining, so **90% dimmer** leaves **10% brightness**. |
| **Switch player / page** | Switch between shading just the player and shading the entire watch page, including comments and recommendations. |

| Action | Windows | Mac |
| --- | --- | --- |
| Toggle dimming | **Ctrl+Shift+X** | **Cmd+Shift+X** |
| Brighten or dim by 10 percentage points | **Ctrl+Shift+↑ / ↓** | **Option+Shift+↑ / ↓** |
| Switch player / page | **Alt+Shift+X** | **Option+Shift+X** |
| Focus the slider | **Alt+Shift+D** | **Option+Shift+D** |

Ctrl+↑ and Ctrl+↓ also work if Chrome receives them. On the Mac used for testing, macOS reserved those keys for Mission Control and application windows. Use Option+Shift+↑ / ↓ there.

Using the dim shortcut at full brightness starts at 90%. The steps stop at 0% (black) and 100% (off). With the slider focused, arrow keys adjust by 1 percentage point. **Home** goes black and **End** restores full brightness. The controls fade after about 2 seconds. If you're typing in search or comments, click outside the field before using shortcuts.

**Player** includes the video, captions, controls, red border and replays. Both modes cover YouTube fullscreen. Chrome’s toolbar, other sites and the desktop stay unchanged. Audio and playback continue at full black. Brightness, Night and the player/page choice are saved across watch tabs in the same Chrome profile.

## Using Faceless

The presenter shortcut does the same thing as a left-click. Press **Alt+Shift+R** on Windows or **Option+Shift+R** on Mac. You can assign another shortcut at `chrome://extensions/shortcuts`.

A **red border inside the video** means Faceless has covered the original picture, including a brief check of a possible presenter. When the border disappears, you're watching the original footage again. A short black screen without a border can appear while the detector starts.

### Channel settings

Open a video from the channel, wait for its name to appear, then **right-click the Faceless icon**. On Mac, Control-click also opens the menu.

| What you want | Menu choice |
| --- | --- |
| Turn it on automatically for this channel | **This channel → Always run** |
| Keep it off automatically for this channel | **This channel → Skip this channel** |
| Remove a saved channel rule | **This channel → Use the default** |
| Choose videos manually except on channels you selected | **Other channels → Off by default** |
| Turn it on everywhere except skipped channels | **Other channels → On by default** |

For example, leave **Off by default** selected and set **Always run** on two channels. Faceless starts automatically on those two. Everywhere else, you decide with a left-click.

A left-click overrides either channel rule for the current video only. Changing videos or refreshing the page restores the saved rule. Channel choices stay in the current Chrome profile. Repeat them on each computer. Heat Check is skipped even with **On by default**. Choose **Always run** to override that exception.

### What plays during a presenter shot

Right-click the icon and open **During presenter shots**.

- **Replay earlier footage** starts with the footage collected since the last presenter shot, in the order you saw it. When that runs out, Faceless goes back through older sections and then loops. Photos, graphics and statistics are eligible too. The replay may differ from what the host is describing.
- **Show black only (less processing)** covers the presenter with black and skips replay recording. This can help on older laptops.

If the video opens on the host or you've just skipped ahead, there may be nothing to replay yet. You'll hear the original audio over a black picture. A video that's almost entirely one person talking can stay black for a long time. Left-click to see the original immediately.

## What gets saved

The extension analyzes frames on your device. It doesn't upload video, record audio, use your webcam or create a collection of clips on disk.

- **Limited memory.** Each active tab holds at most **36 MiB or 3,600 compressed frames**, whichever limit comes first. Older footage drops out as the buffer fills. Chrome, the detector and decoded pictures use additional memory.
- **Automatic cleanup.** Closing or refreshing the page, changing videos, seeking while monitoring, turning Faceless off, switching to black-only mode or reaching the end discards replay history. At 90% of the video's running time or later, pausing or hiding the tab also clears it.
- **Unfinished videos.** Pausing earlier or switching tabs can keep the buffer in that open tab for up to 24 hours. If Chrome suspends the tab, Faceless checks expiry when it resumes. Reopening a closed tab starts with an empty buffer.
- **Saved preferences.** Chrome's local extension storage keeps your presenter defaults, picture mode, channel choices, current and last dimmed brightness, Night level, panel position, and player or page preference. Faceless saves no watch history or video files.

Faceless runs on `www.youtube.com` and uses Chrome's context menus and local storage. Its **video processing** is limited to regular `/watch` pages. YouTube's own buffering, cache and history are separate.

## Warnings and errors

**If the entire picture is black**, press **Ctrl+Shift+X** on Windows or **Cmd+Shift+X** on Mac to turn dimming off, or right-click the icon and select **Dimming level → 10% dimmer**. The toolbar badges below describe presenter filtering independently of dimming.

**Start with the toolbar icon.** Hover over it for details. Chrome's [Errors panel can also list warnings](https://developer.chrome.com/docs/extensions/get-started/tutorial/debug). An **Errors** button on the extension card alone doesn't mean playback has failed.

| Icon badge | Meaning and action |
| --- | --- |
| Blank | Usually off. Left-click on a watch page. If it stays blank after an update, refresh the YouTube tab and click again. |
| **…** | Starting, checking a frame or waiting for visible playback. Bring the tab forward and let the video play. |
| **ON** | Watching for a presenter. The original video is visible. |
| **R** | Replaying earlier footage. The original audio continues. |
| **BLK** | The presenter is covered with black. Check picture mode and whether any earlier footage is available. |
| **?** | The channel name hasn't loaded. Wait for it to appear, then repeat the channel command. |
| **!** | Detection stopped. The original picture returns. Hover for the reason and left-click to retry. |

### Older entries after an update

Version 2.3.1 coordinates right-click menu setup during reloads and repairs duplicate menu IDs. The three routine vision startup messages below now go to debug output. Other warnings and errors remain visible. Chrome may still show entries from earlier versions. After updating, refresh YouTube and check whether a message recurs. If duplicate menu IDs recur, report the item ID and Chrome version.

### Messages you can usually ignore when playback works

| Message in Chrome | What it means |
| --- | --- |
| `OpenGL error checking is disabled` | The vision library has [extra graphics diagnostics](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/gpu/gl_context.cc) turned off. This line alone doesn't indicate a graphics failure. |
| `Feedback manager requires a model with a single signature` or `Disabling support for feedback tensors` | The library skips [optional feedback between frames](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/calculators/tensor/inference_feedback_manager.cc). Faceless analyzes individual frames and doesn't require it. |
| `Created TensorFlow Lite XNNPACK delegate for CPU` | An informational message that the optimized CPU processing backend started. |
| `vision_wasm_module_internal.js` or a highlighted `console.warn` line | Chrome is showing where the library printed the message. Read the message above the highlighted line to find the cause. |
| `service worker (Inactive)` | Chrome can put the toolbar's [background worker](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) to sleep between events. This is normal. |

### Messages that affect playback

| Message or symptom | What to do |
| --- | --- |
| `Local detector did not initialize` or `Worker startup failed` | The detector failed to start or exceeded its 18-second startup limit. Refresh the YouTube tab and retry. If it recurs, re-extract the full release, including the `vision` folder, and reload the extension. |
| `Detector stopped responding` | A check took more than 4.5 seconds. Click to retry. If it keeps happening, close other busy tabs and try black-only mode to reduce processing. |
| `Video codecs unavailable`, `No supported video codec`, `Decoder stalled` or `Switching to black` | Replay failed. Detection can still cover presenters with black. Update Chrome and refresh the tab, or choose black-only mode. |
| `Faces only` in the tooltip | The optional person counter didn't load. Face detection continues, but group shots may be less reliable. |
| A target-origin or disconnected-extension message after reloading or navigating | The page may still have a connection to an old detector. Refresh the YouTube tab. If the warning persists with **!**, reload Faceless and refresh the page again. |
| Chrome can't find the manifest | Extract the ZIP first. Select the folder directly containing `manifest.json` and keep the other files alongside it. |

A brief glimpse of the host can appear before detection. The extension estimates head angle and gaze. It can miss a presenter or cover a close-up of someone else. Multiple detected people usually keep the original picture visible. Presenter detection pauses during detected ads, in hidden tabs and in picture-in-picture. Shorts, embeds, casting and protected streams aren't supported.

If a problem continues, [open an issue](https://github.com/jeffersonmoss/Faceless-YouTube/issues) with your operating system, Chrome and Faceless versions, badge and exact message. Remove private information from logs or screenshots.

## Updating or removing Faceless

Unpacked extensions need manual updates. Extract the latest release into the same extension folder, open `chrome://extensions` and click the circular **Reload** arrow on the existing card. Refresh open YouTube tabs. If you previously installed **Replay Cut for YouTube**, reload that entry in place to keep its ID and settings.

To uninstall, choose **Remove** on the Faceless card. You can then delete the extracted folder.

## Source and license

The [extension folder](extension/) is ready to load directly from a checkout. No compilation or dependency download is needed. For an optional check, run these commands from the repository root with Node.js 22 and Python 3.10 or newer.

```sh
node --test tests/rules.mjs tests/controls.mjs
python3 "package extension.py"
python3 "package extension.py" --check
```

The packaging script creates `Faceless for Chrome.zip` if absent, checks the icon sizes and pinned dependency hashes, and compares every archived file with the source. [The refresh script](refresh%20vision.py) documents the upstream downloads, checksums and local changes. It runs only when a maintainer invokes it.

Faceless is released under [Apache 2.0](LICENSE). It includes [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.4.0), [Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [EfficientDet Lite0](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector). Both model files are unmodified. The bundled JavaScript has its usage uploader and timer removed. See the [upstream license](extension/vision/LICENSE), [third-party notices](extension/vision/NOTICE) and [MediaPipe licensing clarification](https://github.com/google-ai-edge/mediapipe/issues/6355#issuecomment-5997480830).
