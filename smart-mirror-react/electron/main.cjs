// Electron main process — opens the smart mirror as a standalone, full-screen
// desktop window (like MagicMirror²), instead of a browser tab.
const { app, BrowserWindow, globalShortcut } = require("electron");
const path = require("node:path");

// Zoom Earth and the Windy overlay need real (hardware) WebGL — modern
// Chromium has no software fallback, so disabling the GPU kills the colored
// wind layer entirely. The old Pi crash was VA-API *video decode* under labwc,
// not GL, so keep the GPU on and only disable accelerated video decode.
// MIRROR_SOFTWARE_GL=1 remains as an escape hatch if the GPU process dies.
const forceSoftwareGl = process.env.MIRROR_SOFTWARE_GL === "1";
if (forceSoftwareGl) {
  app.disableHardwareAcceleration();
} else if (process.platform === "linux") {
  app.commandLine.appendSwitch("disable-accelerated-video-decode");
  app.commandLine.appendSwitch(
    "disable-features",
    "VaapiVideoDecoder,VaapiVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxGL"
  );
}

// A kiosk has nobody to click "play": let media start with sound unprompted,
// so a background clip with `videoSound` (and NRK unmuted) is actually heard.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

// No keyring. Chromium encrypts cookies (YouTube's, for the fireplace) with
// a key kept in the desktop's login keyring, and with the Pi logging in on
// its own that keyring is locked: an "Authentication required" box asks for
// the password over the mirror. "basic" keeps the key in Electron's own
// profile instead, so nothing ever asks. Nothing secret is kept here.
app.commandLine.appendSwitch("password-store", "basic");

// In dev we load the Vite dev server; when packaged we load the built files.
// Seasonal modules (the Halloween mirror) come and go by their schedule in
// src/config.ts, not by anything on this URL; "?show=<module>" is only for
// trying one out ahead of its dates.
const MIRROR_URL = process.env.MIRROR_URL || "http://localhost:3000";

function createWindow() {
  const win = new BrowserWindow({
    fullscreen: true,
    frame: false,
    backgroundColor: "#000000",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // Zoom Earth wind backdrop (typhoonbackdrop) — site sets X-Frame-Options
      // so a normal iframe is blocked; <webview> needs this flag.
      webviewTag: true
    }
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  } else {
    win.loadURL(MIRROR_URL);
  }

  // Let the user leave the kiosk window: Esc or Cmd/Ctrl+Q quits.
  win.webContents.on("before-input-event", (_event, input) => {
    if (input.type !== "keyDown") return;
    const quit = input.key === "Escape" || ((input.meta || input.control) && input.key.toLowerCase() === "q");
    if (quit) app.quit();
  });

  watchFireplace(win);
}

// What the fireplace's YouTube player is really playing, once a minute in
// the kiosk's log:
//   journalctl --user -u smart-mirror.service --since "10 min ago" | grep fireplace
// `quality` (config/modules/fireplace.ts) only says what YouTube starts with:
// a player that cannot keep up drops frames, and YouTube then lowers the
// quality by itself. This shows the screen as the page sees it, the stream
// playing now against the one asked for ("now / wanted"), and the frames
// dropped in the last minute. Silent when there is no YouTube player.
function watchFireplace(win) {
  let last = null;
  const probe = `(() => {
    const v = document.querySelector("video");
    if (!v) return null;
    const q = v.getVideoPlaybackQuality();
    let codec = "", res = "";
    try {
      const s = document.getElementById("movie_player").getStatsForNerds();
      codec = s.codecs || "";
      res = s.resolution || "";
    } catch {}
    return { w: v.videoWidth, h: v.videoHeight, res, codec,
             total: q.totalVideoFrames, dropped: q.droppedVideoFrames };
  })()`;
  setInterval(async () => {
    try {
      const frame = win.webContents.mainFrame.framesInSubtree.find((f) =>
        f.url.includes("youtube"),
      );
      if (!frame) {
        last = null;
        return;
      }
      const v = await frame.executeJavaScript(probe);
      if (!v) return;
      const screen = await win.webContents.executeJavaScript(
        "`${innerWidth}x${innerHeight} (pixel ratio ${devicePixelRatio})`",
      );
      const total = v.total - (last ? last.total : 0);
      const dropped = v.dropped - (last ? last.dropped : 0);
      last = v;
      const pct = total > 0 ? Math.round((100 * dropped) / total) : 0;
      console.log(
        `fireplace: screen ${screen} · playing ${v.w}x${v.h}` +
          (v.res ? ` [now / wanted: ${v.res}]` : "") +
          ` · ${v.codec.split(" ")[0] || "?"}` +
          ` · last minute: ${total} frames, ${dropped} dropped (${pct}%)`,
      );
    } catch {
      // The player was going or coming: next minute.
    }
  }, 60_000);
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => globalShortcut.unregisterAll());

app.on("window-all-closed", () => {
  app.quit();
});
