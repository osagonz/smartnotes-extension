// popup.js - Controlador de la Interfaz Visual (Auth & Sync Controls)

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('login-form');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const submitBtn = document.getElementById('submit-btn');
    const statusMessage = document.getElementById('status-message');

    // 1. Estado Inicial: Verificar si ya existe un token almacenado
    chrome.storage.local.get(['sessionToken', 'userEmail', 'local_notes', 'last_synced_at'], (data) => {
        if (data.sessionToken && data.userEmail) {
            renderizarEstadoAutenticado(data.userEmail, data.local_notes || [], data.last_synced_at);
        }
    });

    // 2. Envío del Formulario de Login
    if (form) {
        form.addEventListener('submit', (event) => {
            event.preventDefault();

            const email = emailInput.value.trim();
            const password = passwordInput.value.trim();

            if (!email || !password) return;

            // Bloqueo temporal UI para evitar múltiples clics
            submitBtn.disabled = true;
            mostrarMensaje('Validando credenciales en el servidor...', false);

            // Transmitir petición de login al Service Worker (background.js)
            chrome.runtime.sendMessage(
                {
                    action: 'login_request',
                    payload: {
                        email,
                        password,
                        device_info: `Chrome Extension (${navigator.platform})`
                    }
                },
                (response) => {
                    submitBtn.disabled = false;

                    if (chrome.runtime.lastError) {
                        mostrarMensaje('Error: No se pudo conectar con el Service Worker.', true);
                        return;
                    }

                    if (response && response.success) {
                        mostrarMensaje('¡Inicio de sesión exitoso!', false);
                        // Cargar datos del storage recién guardados por background.js
                        chrome.storage.local.get(['local_notes', 'last_synced_at'], (data) => {
                            renderizarEstadoAutenticado(email, data.local_notes || [], data.last_synced_at);
                        });
                    } else {
                        const errorTxt = response?.message || 'Credenciales inválidas o límite de dispositivos alcanzado.';
                        mostrarMensaje(errorTxt, true);
                    }
                }
            );
        });
    }

    function mostrarMensaje(texto, esError) {
        if (!statusMessage) return;
        statusMessage.className = `status-message ${esError ? 'error' : 'success'}`;
        statusMessage.innerText = texto;
    }

    // 3. Renderizar la Vista Principal para Usuario Autenticado
    function renderizarEstadoAutenticado(email, notas, lastSyncedAt) {
        const body = document.body;
        const totalNotas = notas.filter(n => !n.is_deleted).length;
        const fechaSync = lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Pendiente';

        body.innerHTML = `
            <div class="header">
                <h2>SmartNotes</h2>
                <p style="color: #188038; font-weight: bold; margin-top: 6px;">✓ Sesión Activa</p>
            </div>

            <div style="font-size: 13px; text-align: center; margin-bottom: 12px; word-break: break-all;">
                Conectado como:<br><strong>${email}</strong>
            </div>

            <div style="background-color: #f1f3f4; padding: 10px; border-radius: 6px; font-size: 12px; margin-bottom: 15px;">
                <div>📌 <strong>Notas locales:</strong> ${totalNotas}</div>
                <div>🕒 <strong>Última Sync:</strong> ${fechaSync}</div>
            </div>

            <div style="display: flex; gap: 8px; flex-direction: column;">
                <button id="sync-btn" class="btn-submit" style="background-color: #1a73e8; color: white;">🔄 Sincronizar Ahora</button>
                <button id="logout-btn" class="btn-submit" style="border-color: #d93025; color: #d93025; background: none;">Cerrar Sesión</button>
            </div>

            <p id="sync-status" style="font-size: 11px; text-align: center; margin-top: 8px; color: #5f6368;"></p>
        `;

        // Evento Botón Sincronizar Manualmente
        document.getElementById('sync-btn').addEventListener('click', () => {
            const syncStatus = document.getElementById('sync-status');
            syncStatus.innerText = 'Sincronizando...';

            chrome.runtime.sendMessage({ action: 'trigger_sync' }, (res) => {
                if (res && res.success) {
                    syncStatus.innerText = '¡Sincronización completada!';
                    setTimeout(() => window.location.reload(), 1000);
                } else {
                    syncStatus.innerText = `Error: ${res?.error || 'Falló la sincronización'}`;
                }
            });
        });

        // Evento Botón Cerrar Sesión
        document.getElementById('logout-btn').addEventListener('click', () => {
            chrome.storage.local.remove(['sessionToken', 'userEmail', 'last_synced_at', 'local_notes'], () => {
                window.location.reload();
            });
        });
    }
});