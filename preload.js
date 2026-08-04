const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("vaultQ", {
    version: "1.0.0"
});