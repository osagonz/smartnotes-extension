// background.js - Service Worker de Producción (Sync & Auth Real)

const API_BASE_URL = 'http://localhost:3000/api';

// --- 1. ESCUCHADOR DE MENSAJES DE LA EXTENSIÓN ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

    // A. Login Real contra el Backend Express
    if (request.action === 'login_request') {
        const { email, password, device_info } = request.payload;

        fetch(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, device_info: device_info || 'Chrome Extension' })
        })
        .then(res => res.json().then(data => ({ status: res.status, body: data })))
        .then(({ status, body }) => {
            if (status === 200 && body.token) {
                // Guardar token JWT y email en el storage local
                chrome.storage.local.set({
                    sessionToken: body.token,
                    userEmail: email
                }, () => {
                    // Iniciar primera sincronización tras login exitoso
                    ejecutarSincronizacionNotas();
                    sendResponse({ success: true, token: body.token });
                });
            } else {
                sendResponse({ success: false, message: body.error || 'Error al iniciar sesión' });
            }
        })
        .catch(err => {
            console.error('Error de red en Login:', err);
            sendResponse({ success: false, message: 'No se pudo conectar con el servidor.' });
        });

        return true; // Mantiene el canal abierto para respuesta asíncrona
    }

    // B. Petición manual de sincronización
    if (request.action === 'trigger_sync') {
        ejecutarSincronizacionNotas()
            .then(res => sendResponse(res))
            .catch(err => sendResponse({ success: false, error: err.message }));
        return true;
    }
});

// --- 2. MOTOR DE SINCRONIZACIÓN BIDIRECCIONAL (RN-02) ---
async function ejecutarSincronizacionNotas() {
    try {
        const data = await chrome.storage.local.get(['sessionToken', 'last_synced_at', 'local_notes']);
        const token = data.sessionToken;

        if (!token) {
            console.warn('⚠️ Sincronización cancelada: No hay sesión activa.');
            return { success: false, reason: 'unauthenticated' };
        }

        const localNotes = data.local_notes || [];
        const lastSyncedAt = data.last_synced_at || null;

        // Petición al endpoint de sincronización
        const response = await fetch(`${API_BASE_URL}/notes/sync`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                last_synced_at: lastSyncedAt,
                changes: localNotes
            })
        });

        if (response.status === 401 || response.status === 403) {
            // Sesión invalidadas por RN-01 (purga FIFO) o token expirado
            await chrome.storage.local.remove(['sessionToken']);
            console.warn('🔒 Sesión expirada o cerrada en otro dispositivo.');
            return { success: false, reason: 'session_expired' };
        }

        if (!response.ok) {
            throw new Error(`Error HTTP: ${response.status}`);
        }

        const result = await response.json();
        const serverChanges = result.server_changes || [];
        const newTimestamp = result.timestamp;

        // Fusionar los cambios del servidor con los locales (Merge Last-Write-Wins)
        const notasConsolidadas = fusionarNotas(localNotes, serverChanges);

        // Guardar el estado consolidado y la nueva marca de tiempo
        await chrome.storage.local.set({
            local_notes: notasConsolidadas,
            last_synced_at: newTimestamp
        });

        console.log(`✅ Sincronización exitosa. Notas actualizadas: ${notasConsolidadas.length}`);
        return { success: true, count: notasConsolidadas.length };

    } catch (error) {
        console.error('❌ Error durante la sincronización:', error);
        return { success: false, error: error.message };
    }
}

// Lógica de Fusión (Merge Protocol) aplicando Last-Write-Wins
function fusionarNotas(locales, remotas) {
    const mapaNotas = new Map();

    // 1. Cargar locales en el mapa
    locales.forEach(nota => mapaNotas.set(nota.disparador, nota));

    // 2. Evaluar remotas contra locales
    remotas.forEach(remota => {
        if (!mapaNotas.has(remota.disparador)) {
            mapaNotas.set(remota.disparador, remota);
        } else {
            const local = mapaNotas.get(remota.disparador);
            const fechaLocal = new Date(local.updated_at || 0).getTime();
            const fechaRemota = new Date(remota.updated_at || 0).getTime();

            // Gana la versión con fecha más reciente
            if (fechaRemota >= fechaLocal) {
                mapaNotas.set(remota.disparador, remota);
            }
        }
    });

    return Array.from(mapaNotas.values());
}

// --- 3. TEMPORIZADOR EN SEGUNDO PLANO (CHROME ALARMS) ---
chrome.alarms.create('sync_alarm', { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'sync_alarm') {
        console.log('⏰ Ejecutando sincronización periódica programada...');
        ejecutarSincronizacionNotas();
    }
});