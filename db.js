// db.js - Gestión de base de datos SQLite (.db) local, exportación e importación
// Requiere lib/sql-wasm.js y lib/sql-wasm.wasm en el directorio de la extensión.

const SQLITE_HEADER = "SQLite format 3\0";
const STORAGE_DB_KEY = "sqlite_db_base64";
const STORAGE_NOTES_CACHE = "local_notes";
const STORAGE_CONFIG_CACHE = "config_cache";

const DEFAULT_CONFIG = {
  nombre_agente: "Oscar Aguilar",
  tecla_invocadora: "/",
  tema: "claro", // "claro" | "oscuro"
  atajo_smart_olt: "Alt+Shift+S",
  rangos_saludo: JSON.stringify({
    manana: { inicio: "06:00", fin: "11:59", texto: "Buenos días" },
    tarde: { inicio: "12:00", fin: "18:59", texto: "Buenas tardes" },
    noche: { inicio: "19:00", fin: "22:00", texto: "Buenas noches" }
  })
};

let sqlEngine = null;
let dbInstance = null;

/**
 * Inicializa el motor SQL.js y carga la base desde chrome.storage.local o crea una nueva.
 */
export async function initDatabase() {
  if (dbInstance) return dbInstance;

  if (!sqlEngine) {
    if (typeof initSqlJs !== "function") {
      throw new Error("No se encontró initSqlJs. Coloca sql-wasm.js y sql-wasm.wasm en /lib.");
    }
    sqlEngine = await initSqlJs({
      locateFile: (file) => chrome.runtime.getURL(`lib/${file}`)
    });
  }

  const stored = await chrome.storage.local.get([STORAGE_DB_KEY]);
  if (stored[STORAGE_DB_KEY]) {
    const bytes = base64ToUint8Array(stored[STORAGE_DB_KEY]);
    validarCabeceraSqlite(bytes);
    dbInstance = new sqlEngine.Database(bytes);
    crearTablasSiNoExisten(dbInstance);
  } else {
    dbInstance = new sqlEngine.Database();
    crearTablasSiNoExisten(dbInstance);
    sembrarConfiguracionInicial(dbInstance);
    await persistirBaseLocal();
  }

  await sincronizarCachesParaContentScript();
  return dbInstance;
}

/**
 * Crea las tablas requeridas en el esquema conceptual SQLite.
 */
function crearTablasSiNoExisten(db) {
  db.run(`
    CREATE TABLE IF NOT EXISTS configuracion (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nombre_agente TEXT NOT NULL,
      tecla_invocadora TEXT NOT NULL DEFAULT '/',
      tema TEXT NOT NULL DEFAULT 'claro',
      atajo_smart_olt TEXT NOT NULL DEFAULT 'Alt+Shift+S',
      rangos_saludo TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS notas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      palabra_disparadora TEXT NOT NULL,
      contenido TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '',
      es_saludo_dinamico INTEGER NOT NULL DEFAULT 0,
      orden INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
}

/**
 * Inserta la fila única de configuración por defecto si está vacía.
 */
function sembrarConfiguracionInicial(db) {
  const existe = db.exec("SELECT id FROM configuracion WHERE id = 1;");
  if (!existe.length || !existe[0].values.length) {
    db.run(
      `INSERT INTO configuracion (id, nombre_agente, tecla_invocadora, tema, atajo_smart_olt, rangos_saludo)
       VALUES (1, ?, ?, ?, ?, ?);`,
      [
        DEFAULT_CONFIG.nombre_agente,
        DEFAULT_CONFIG.tecla_invocadora,
        DEFAULT_CONFIG.tema,
        DEFAULT_CONFIG.atajo_smart_olt,
        DEFAULT_CONFIG.rangos_saludo
      ]
    );
  }
}

/**
 * Valida que el Uint8Array corresponda a un archivo SQLite 3 válido.
 */
function validarCabeceraSqlite(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16) {
    throw new Error("El archivo .db está vacío o corrupto.");
  }
  const decoder = new TextDecoder("ascii");
  const header = decoder.decode(bytes.slice(0, 16));
  if (header !== SQLITE_HEADER) {
    throw new Error("El archivo seleccionado no es una base de datos SQLite válida.");
  }
}

/**
 * Serializa la BD SQLite en memoria y la guarda en chrome.storage.local.
 */
export async function persistirBaseLocal() {
  const db = await initDatabase();
  const binaryArray = db.export();
  const base64 = uint8ArrayToBase64(binaryArray);
  await chrome.storage.local.set({ [STORAGE_DB_KEY]: base64 });
  await sincronizarCachesParaContentScript();
}

/**
 * Mantiene cachés ligeras en chrome.storage.local para lectura rápida en content.js.
 */
async function sincronizarCachesParaContentScript() {
  const config = await obtenerConfiguracion();
  const notas = await listarNotas();
  await chrome.storage.local.set({
    [STORAGE_CONFIG_CACHE]: config,
    [STORAGE_NOTES_CACHE]: notas
  });
}

/**
 * Obtiene la configuración actual.
 */
export async function obtenerConfiguracion() {
  const db = await initDatabase();
  sembrarConfiguracionInicial(db);
  const res = db.exec("SELECT nombre_agente, tecla_invocadora, tema, atajo_smart_olt, rangos_saludo FROM configuracion WHERE id = 1;");
  if (!res.length || !res[0].values.length) return { ...DEFAULT_CONFIG };

  const [nombre_agente, tecla_invocadora, tema, atajo_smart_olt, rangos_saludo] = res[0].values[0];
  return { nombre_agente, tecla_invocadora, tema, atajo_smart_olt, rangos_saludo };
}

/**
 * Guarda cambios en la configuración local.
 */
export async function guardarConfiguracion(parcial) {
  const db = await initDatabase();
  const actual = await obtenerConfiguracion();
  const nueva = { ...actual, ...parcial };

  db.run(
    `UPDATE configuracion
     SET nombre_agente = ?, tecla_invocadora = ?, tema = ?, atajo_smart_olt = ?, rangos_saludo = ?
     WHERE id = 1;`,
    [
      nueva.nombre_agente.trim() || DEFAULT_CONFIG.nombre_agente,
      nueva.tecla_invocadora.trim() || DEFAULT_CONFIG.tecla_invocadora,
      nueva.tema === "oscuro" ? "oscuro" : "claro",
      nueva.atajo_smart_olt.trim() || DEFAULT_CONFIG.atajo_smart_olt,
      nueva.rangos_saludo || DEFAULT_CONFIG.rangos_saludo
    ]
  );

  await persistirBaseLocal();
  return nueva;
}

/**
 * Lista las notas activas ordenadas.
 */
export async function listarNotas() {
  const db = await initDatabase();
  const res = db.exec(
    `SELECT id, palabra_disparadora, contenido, tag, es_saludo_dinamico, orden, is_deleted, updated_at
     FROM notas
     WHERE is_deleted = 0
     ORDER BY orden ASC, id ASC;`
  );
  if (!res.length) return [];

  return res[0].values.map((row) => ({
    id: row[0],
    palabra_disparadora: row[1],
    disparador: row[1], // Compatibilidad con content.js existente
    contenido: row[2],
    tag: row[3],
    es_saludo_dinamico: Boolean(row[4]),
    orden: row[5],
    is_deleted: Boolean(row[6]),
    updated_at: row[7]
  }));
}

/**
 * Crea o actualiza una nota en SQLite.
 */
export async function guardarNota(nota) {
  const db = await initDatabase();
  const ahora = new Date().toISOString();
  const palabra = (nota.palabra_disparadora || "").trim();
  const contenido = nota.contenido || "";
  const tag = (nota.tag || "").trim();
  const esSaludo = nota.es_saludo_dinamico ? 1 : 0;
  const orden = Number.isFinite(Number(nota.orden)) ? Number(nota.orden) : 0;

  if (!palabra || !contenido) {
    throw new Error("La palabra disparadora y el contenido de la nota son obligatorios.");
  }

  if (nota.id) {
    db.run(
      `UPDATE notas
       SET palabra_disparadora = ?, contenido = ?, tag = ?, es_saludo_dinamico = ?, orden = ?, updated_at = ?
       WHERE id = ?;`,
      [palabra, contenido, tag, esSaludo, orden, ahora, nota.id]
    );
  } else {
    db.run(
      `INSERT INTO notas (palabra_disparadora, contenido, tag, es_saludo_dinamico, orden, is_deleted, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?);`,
      [palabra, contenido, tag, esSaludo, orden, ahora]
    );
  }

  await persistirBaseLocal();
}

/**
 * Elimina una nota (borrado lógico para mantener trazabilidad en SQLite).
 */
export async function eliminarNota(id) {
  const db = await initDatabase();
  const ahora = new Date().toISOString();
  db.run("UPDATE notas SET is_deleted = 1, updated_at = ? WHERE id = ?;", [ahora, id]);
  await persistirBaseLocal();
}

/**
 * Exporta la base de datos SQLite actual como Uint8Array para descargar como .db.
 */
export async function exportarBaseDb() {
  const db = await initDatabase();
  return db.export();
}

/**
 * Importa un archivo .db (Uint8Array) y REEMPLAZA por completo la base de datos actual.
 */
export async function importarYReemplazarBaseDb(uint8Array) {
  await initDatabase();
  validarCabeceraSqlite(uint8Array);

  const nuevaDb = new sqlEngine.Database(uint8Array);
  try {
    // Verifica que existan o se puedan crear las tablas esperadas
    crearTablasSiNoExisten(nuevaDb);
    sembrarConfiguracionInicial(nuevaDb);
    nuevaDb.exec("SELECT count(*) FROM notas;");
    nuevaDb.exec("SELECT count(*) FROM configuracion;");
  } catch (err) {
    nuevaDb.close();
    throw new Error(`Estructura de .db inválida: ${err.message}`);
  }

  if (dbInstance) {
    dbInstance.close();
  }
  dbInstance = nuevaDb;
  await persistirBaseLocal();
}

// --- Helpers de conversión binaria ---
function uint8ArrayToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}