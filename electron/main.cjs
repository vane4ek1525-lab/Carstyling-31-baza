const { app, BrowserWindow, dialog } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

let server;
let mainWindow;

// A stable origin is required for Chromium localStorage to survive app restarts.
const LOCAL_SERVER_PORT = 43131;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

function startLocalServer() {
  const root = path.join(__dirname, "..", "dist");
  if (!fs.existsSync(path.join(root, "index.html"))) {
    throw new Error("Не найдена папка dist. Сначала соберите приложение.");
  }

  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      } catch {
        res.writeHead(400).end("Bad request");
        return;
      }

      const relative = pathname.replace(/^\/+/, "");
      let filePath = path.resolve(root, relative || "index.html");
      if (!filePath.startsWith(path.resolve(root) + path.sep) && filePath !== path.resolve(root, "index.html")) {
        res.writeHead(403).end("Forbidden");
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(root, "index.html");
      }

      const contentType = mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": filePath.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.once("error", reject);
    server.listen(LOCAL_SERVER_PORT, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${LOCAL_SERVER_PORT}/`);
    });
  });
}

async function createWindow() {
  const url = await startLocalServer();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 650,
    autoHideMenuBar: true,
    backgroundColor: "#101114",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadURL(url);
  mainWindow.on("closed", () => { mainWindow = null; });
}

app.whenReady().then(createWindow).catch((error) => {
  dialog.showErrorBox("CARSTYLING 31 — ошибка запуска", error.message);
  app.quit();
});

app.on("window-all-closed", () => {
  if (server) server.close();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("before-quit", () => {
  if (server) server.close();
});
