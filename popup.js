// popup.js - Controlador local de configuración, notas y archivo SQLite (.db)

let notaEnEdicionId = null;

document.addEventListener("DOMContentLoaded", async () => {
  const nombreAgenteEl = document.getElementById("nombre-agente");
  const teclaInvocadoraEl = document.getElementById("tecla-invocadora");
  const temaVisualEl = document.getElementById("tema-visual");
  const atajoSmartOltEl = document.getElementById("atajo-smart-olt");

  const notaPalabraEl = document.getElementById("nota-palabra");
  const notaTagEl = document.getElementById("nota-tag");
  const notaContenidoEl = document.getElementById("nota-contenido");
  const notesListEl = document.getElementById("notes-list");

  const fileInputDb = document.getElementById("file-input-db");

  function aplicarTema(tema) {
    document.body.classList.toggle("theme-oscuro", tema === "oscuro");
  }

  function mostrarEstado(msg, esError = false) {
    const el = document.getElementById("status-bar");
    el.textContent = msg;
    el.className = esError ? "err" : "ok";
  }

  function renderNotas(notas) {
    notesListEl.innerHTML = "";
    if (!notas.length) {
      notesListEl.innerHTML = `<div style="font-size:12px; opacity:0.7;">Sin notas guardadas en SQLite.</div>`;
      return;
    }

    notas.forEach((n) => {
      const row = document.createElement("div");
      row.className = "note-item";
      row.innerHTML = `
        <div>
          <strong>${n.palabra_disparadora}</strong>
          ${n.tag ? `<span class="note-tag">${n.tag}</span>` : ""}
        </div>
        <div style="display:flex; gap:4px;">
          <button type="button" data-edit="${n.id}">Editar</button>
          <button type="button" class="btn-danger" data-del="${n.id}">X</button>
        </div>
      `;

      row.querySelector(`[data-edit="${n.id}"]`).addEventListener("click", () => {
        notaEnEdicionId = n.id;
        notaPalabraEl.value = n.palabra_disparadora;
        notaTagEl.value = n.tag || "";
        notaContenidoEl.value = n.contenido;
        mostrarEstado(`Editando nota "${n.palabra_disparadora}"`);
      });

      row.querySelector(`[data-del="${n.id}"]`).addEventListener("click", async () => {
        const res = await enviarMensaje("eliminar_nota", { id: n.id });
        if (res.success) {
          renderNotas(res.notas);
          mostrarEstado("Nota eliminada.");
        } else {
          mostrarEstado(res.error, true);
        }
      });

      notesListEl.appendChild(row);
    });
  }

  function enviarMensaje(action, payload = {}) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action, payload }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { success: false, error: "Sin respuesta del background." });
      });
    });
  }

  // Carga inicial desde SQLite local
  const estado = await enviarMensaje("get_estado_inicial");
  if (estado.success) {
    nombreAgenteEl.value = estado.config.nombre_agente || "";
    teclaInvocadoraEl.value = estado.config.tecla_invocadora || "/";
    temaVisualEl.value = estado.config.tema || "claro";
    atajoSmartOltEl.value = estado.config.atajo_smart_olt || "Alt+Shift+S";
    aplicarTema(estado.config.tema);
    renderNotas(estado.notas || []);
  } else {
    mostrarEstado(estado.error, true);
  }

  temaVisualEl.addEventListener("change", () => {
    aplicarTema(temaVisualEl.value);
  });

  // Guardar configuración
  document.getElementById("btn-guardar-config").addEventListener("click", async () => {
    const res = await enviarMensaje("guardar_configuracion", {
      nombre_agente: nombreAgenteEl.value,
      tecla_invocadora: teclaInvocadoraEl.value,
      tema: temaVisualEl.value,
      atajo_smart_olt: atajoSmartOltEl.value
    });
    if (res.success) {
      aplicarTema(res.config.tema);
      mostrarEstado("Configuración guardada en SQLite.");
    } else {
      mostrarEstado(res.error, true);
    }
  });

  // Guardar nota
  document.getElementById("btn-guardar-nota").addEventListener("click", async () => {
    const palabra = notaPalabraEl.value.trim();
    const contenido = notaContenidoEl.value;
    const tag = notaTagEl.value.trim();

    if (!palabra || !contenido.trim()) {
      mostrarEstado("Completa palabra disparadora y contenido.", true);
      return;
    }

    const esSaludoDinamico = palabra.toLowerCase() === "saludo";
    const res = await enviarMensaje("guardar_nota", {
      id: notaEnEdicionId,
      palabra_disparadora: palabra,
      contenido,
      tag,
      es_saludo_dinamico: esSaludoDinamico
    });

    if (res.success) {
      notaEnEdicionId = null;
      notaPalabraEl.value = "";
      notaTagEl.value = "";
      notaContenidoEl.value = "";
      renderNotas(res.notas);
      mostrarEstado("Nota guardada en SQLite.");
    } else {
      mostrarEstado(res.error, true);
    }
  });

  document.getElementById("btn-limpiar-nota").addEventListener("click", () => {
    notaEnEdicionId = null;
    notaPalabraEl.value = "";
    notaTagEl.value = "";
    notaContenidoEl.value = "";
    mostrarEstado("");
  });

  // Exportar .db
  document.getElementById("btn-exportar-db").addEventListener("click", async () => {
    const res = await enviarMensaje("exportar_db");
    if (!res.success || !Array.isArray(res.bytes)) {
      mostrarEstado(res.error || "No se pudo exportar la base .db", true);
      return;
    }
    const blob = new Blob([new Uint8Array(res.bytes)], { type: "application/x-sqlite3" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "smartnotes.db";
    a.click();
    URL.revokeObjectURL(url);
    mostrarEstado("Archivo smartnotes.db descargado.");
  });

  // Importar .db (reemplaza la base actual)
  document.getElementById("btn-importar-db").addEventListener("click", () => {
    fileInputDb.click();
  });

  fileInputDb.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const buffer = await file.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buffer));
    const res = await enviarMensaje("importar_db", { bytes });

    if (res.success) {
      nombreAgenteEl.value = res.config.nombre_agente || "";
      teclaInvocadoraEl.value = res.config.tecla_invocadora || "/";
      temaVisualEl.value = res.config.tema || "claro";
      atajoSmartOltEl.value = res.config.atajo_smart_olt || "Alt+Shift+S";
      aplicarTema(res.config.tema);
      renderNotas(res.notas || []);
      mostrarEstado("Base .db importada y reemplazada con éxito.");
    } else {
      mostrarEstado(res.error || "Archivo .db inválido.", true);
    }
  });
});