// content.js - Motor de Navegación, UI Popover y Caché Event-Driven en RAM

// --- ESTADO Y CACHÉ EN MEMORIA RAM (Opción B) ---
let notesCache = [];          // Copia local en RAM de todas las notas activas
let palabraClave = "";
let escuchandoDisparador = false;
let popoverElement = null;

let notasActuales = [];       // Guardas las notas filtradas para el Popover
let indiceSeleccionado = 0;   // Rastrea el elemento activo en la lista (foco visual)

// 1. Carga Inicial de la Caché al inyectar la pestaña
chrome.storage.local.get(['local_notes'], (result) => {
    if (result.local_notes && Array.isArray(result.local_notes)) {
        notesCache = result.local_notes.filter(note => !note.is_deleted);
    }
});

// 2. Listener Event-Driven: Actualización automática si background.js sincroniza
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.local_notes) {
        const nuevasNotas = changes.local_notes.newValue || [];
        notesCache = nuevasNotas.filter(note => !note.is_deleted);
    }
});

// --- MOTOR DE CONTROL POR TECLADO ---
document.addEventListener('keydown', (event) => {
    const tecla = event.key;
    const elementoActivo = document.activeElement;

    const esCampoEditable = elementoActivo && (
        elementoActivo.tagName === 'INPUT' ||
        elementoActivo.tagName === 'TEXTAREA' ||
        elementoActivo.isContentEditable
    );

    if (!esCampoEditable) return;

    // --- BLOQUE A: CONTROL CON EL POPOVER ABIERTO ---
    if (escuchandoDisparador && popoverElement && popoverElement.style.display === 'block') {

        // 1. Navegar hacia abajo
        if (tecla === 'ArrowDown') {
            event.preventDefault();
            actualizarFocoTeclado((indiceSeleccionado + 1) % notasActuales.length);
            return;
        }

        // 2. Navegar hacia arriba
        if (tecla === 'ArrowUp') {
            event.preventDefault();
            actualizarFocoTeclado((indiceSeleccionado - 1 + notasActuales.length) % notasActuales.length);
            return;
        }

        // 3. Confirmar selección e Inyectar Nota
        if (tecla === 'Enter') {
            event.preventDefault();
            inyectarNotaEnCampo(notasActuales[indiceSeleccionado], elementoActivo);
            return;
        }
    }

    // --- BLOQUE B: DETECCIÓN ESTÁNDAR DEL DISPARADOR ---
    if (tecla === '/') {
        escuchandoDisparador = true;
        palabraClave = "";
        return;
    }

    if (escuchandoDisparador) {
        if (tecla === ' ' || tecla === 'Escape') {
            cerrarPopover();
            return;
        }

        if (tecla === 'Backspace') {
            palabraClave = palabraClave.slice(0, -1);
            if (palabraClave === "") {
                cerrarPopover();
            } else {
                filtrarYMostrarNotas(palabraClave, elementoActivo);
            }
            return;
        }

        if (tecla.length === 1 && /^[a-zA-Z0-9]+$/.test(tecla)) {
            palabraClave += tecla;
            filtrarYMostrarNotas(palabraClave, elementoActivo);
        }
    }
});

// --- BÚSQUEDA SÍNCRONA EN RAM (0 ms Latencia) ---
function filtrarYMostrarNotas(query, elementoActivo) {
    const busqueda = query.toLowerCase();

    // Filtrado directo sobre la Caché en memoria RAM
    const resultados = notesCache.filter(nota =>
        nota.disparador.toLowerCase().includes(busqueda) ||
        (nota.contenido && nota.contenido.toLowerCase().includes(busqueda))
    );

    if (resultados.length > 0) {
        notasActuales = resultados;
        indiceSeleccionado = 0; // Reiniciar selección al primer elemento encontrado
        renderizarPopover(resultados, elementoActivo);
    } else {
        cerrarPopover();
    }
}

// --- RENDERS DE LA INTERFAZ POP-OVER ---
function renderizarPopover(notas, elementoActivo) {
    if (!popoverElement) {
        popoverElement = document.createElement('div');
        popoverElement.className = 'smartnotes-popover';
        document.body.appendChild(popoverElement);
    }

    popoverElement.innerHTML = '';
    const lista = document.createElement('ul');
    lista.className = 'smartnotes-list';

    notas.forEach((nota, index) => {
        const item = document.createElement('li');
        item.className = 'smartnotes-item';

        if (index === indiceSeleccionado) item.classList.add('active');

        item.innerHTML = `
            <span class="smartnotes-trigger">/${nota.disparador}</span>
            <span class="smartnotes-preview">${nota.contenido}</span>
        `;

        item.addEventListener('click', () => {
            inyectarNotaEnCampo(nota, elementoActivo);
        });

        lista.appendChild(item);
    });

    popoverElement.appendChild(lista);

    const rect = elementoActivo.getBoundingClientRect();
    popoverElement.style.top = `${rect.bottom + window.scrollY + 5}px`;
    popoverElement.style.left = `${rect.left + window.scrollX}px`;
    popoverElement.style.display = 'block';
}

function actualizarFocoTeclado(nuevoIndice) {
    indiceSeleccionado = nuevoIndice;
    const items = popoverElement.querySelectorAll('.smartnotes-item');

    items.forEach((item, index) => {
        if (index === indiceSeleccionado) {
            item.classList.add('active');
            item.scrollIntoView({ block: 'nearest' });
        } else {
            item.classList.remove('active');
        }
    });
}

function inyectarNotaEnCampo(nota, elementoActivo) {
    if (!nota) return;

    const textoAInyectar = nota.contenido;

    if (elementoActivo.tagName === 'INPUT' || elementoActivo.tagName === 'TEXTAREA') {
        const valorActual = elementoActivo.value;
        const posicionCursor = elementoActivo.selectionStart;

        const inicioDisparador = posicionCursor - (palabraClave.length + 1);

        const nuevoTexto = valorActual.slice(0, inicioDisparador) + textoAInyectar + valorActual.slice(posicionCursor);

        elementoActivo.value = nuevoTexto;

        const nuevaPosicionCursor = inicioDisparador + textoAInyectar.length;
        elementoActivo.setSelectionRange(nuevaPosicionCursor, nuevaPosicionCursor);

    } else if (elementoActivo.isContentEditable) {
        elementoActivo.focus();
        document.execCommand('insertText', false, textoAInyectar);
    }

    elementoActivo.dispatchEvent(new Event('input', { bubbles: true }));

    cerrarPopover();
}

function cerrarPopover() {
    escuchandoDisparador = false;
    palabraClave = "";
    notasActuales = [];
    indiceSeleccionado = 0;
    if (popoverElement) {
        popoverElement.style.display = 'none';
    }
}