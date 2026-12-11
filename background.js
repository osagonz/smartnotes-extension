// background.js - Service Worker local (sin autenticación ni backend en la nube)
import {
  initDatabase,
  obtenerConfiguracion,
  guardarConfiguracion,
  listarNotas,
  guardarNota,
  eliminarNota,
  exportarBaseDb,
  importarYReemplazarBaseDb
} from "./db.js";

// Inicializar la base SQLite al instalar o iniciar el Service Worker
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await initDatabase();
  } catch (err) {
    console.error("Error inicializando SQLite en onInstalled:", err);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await initDatabase();
  } catch (err) {
    console.error("Error inicializando SQLite en onStartup:", err);
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  (async () => {
    try {
      switch (request.action) {
        case "get_estado_inicial": {
          const [config, notas] = await Promise.all([
            obtenerConfiguracion(),
            listarNotas()
          ]);
          sendResponse({ success: true, config, notas });
          break;
        }

        case "guardar_configuracion": {
          const config = await guardarConfiguracion(request.payload || {});
          sendResponse({ success: true, config });
          break;
        }

        case "guardar_nota": {
          await guardarNota(request.payload || {});
          const notas = await listarNotas();
          sendResponse({ success: true, notas });
          break;
        }

        case "eliminar_nota": {
          await eliminarNota(request.payload?.id);
          const notas = await listarNotas();
          sendResponse({ success: true, notas });
          break;
        }

        case "exportar_db": {
          const bytes = await exportarBaseDb();
          // Convertimos a Array normal para serializar limpiamente por chrome.runtime.sendMessage
          sendResponse({ success: true, bytes: Array.from(bytes) });
          break;
        }

        case "importar_db": {
          const rawBytes = request.payload?.bytes;
          if (!Array.isArray(rawBytes) || rawBytes.length === 0) {
            throw new Error("No se recibieron datos binarios del archivo .db.");
          }
          await importarYReemplazarBaseDb(new Uint8Array(rawBytes));
          const [config, notas] = await Promise.all([
            obtenerConfiguracion(),
            listarNotas()
          ]);
          sendResponse({ success: true, config, notas });
          break;
        }

        default:
          sendResponse({ success: false, error: `Acción no reconocida: ${request.action}` });
      }
    } catch (error) {
      sendResponse({ success: false, error: error.message || "Error inesperado en background." });
    }
  })();

  return true; // Respuesta asíncrona
});