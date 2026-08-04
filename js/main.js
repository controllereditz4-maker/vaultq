const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 850,
        minWidth: 1200,
        minHeight: 700,
        title: "VaultIQ",
        backgroundColor: "#0f172a",
        autoHideMenuBar: true,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            sandbox: false
        }
    });

    mainWindow.loadFile("index.html");

    // Uncomment while developing
    // mainWindow.webContents.openDevTools();
}

/* ==========================
      FILE VAULT: DIALOGS
      (must run in the main process — renderer can't show
       native OS dialogs directly)
========================== */

ipcMain.handle("filevault:open-file-dialog", async () => {

    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ["openFile"]
    });

    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }

    return result.filePaths[0];

});

ipcMain.handle("filevault:save-file-dialog", async (_event, suggestedName) => {

    const result = await dialog.showSaveDialog(mainWindow, {
        defaultPath: suggestedName
    });

    if (result.canceled || !result.filePath) {
        return null;
    }

    return result.filePath;

});

app.whenReady().then(() => {
    createWindow();

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
        app.quit();
    }
});
