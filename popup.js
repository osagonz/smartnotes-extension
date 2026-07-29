// popup.js - Controlador del Formulario de Inicio de Sesión

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('login-form');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const submitBtn = document.getElementById('submit-btn');
    const statusMessage = document.getElementById('status-message');

    // 1. Estado Inicial: Comprobar si ya existe un token almacenado
    chrome.storage.local.get(['sessionToken', 'userEmail'], (data) => {
        if (data.sessionToken && data.userEmail) {
            renderizarEstadoAutenticado(data.userEmail);
        }
    });

    // 2. Envío del Formulario
    form.addEventListener('submit', (event) => {
        event.preventDefault();

        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();

        if (!email || !password) return;

        // Bloqueo temporal para evitar dobles envíos
        submitBtn.disabled = true;
        statusMessage.className = 'status-message';
        statusMessage.innerText = 'Validando credenciales...';

        // Petición al Service Worker
        chrome.runtime.sendMessage(
            {
                action: 'login_request',
                payload: { email, password }
            },
            (response) => {
                submitBtn.disabled = false;

                if (chrome.runtime.lastError) {
                    mostrarMensaje('Error de conexión con el Service Worker.', true);
                    return;
                }

                if (response && response.success) {
                    mostrarMensaje('¡Inicio de sesión exitoso!', false);
                    renderizarEstadoAutenticado(email);
                } else {
                    const errorTxt = response?.message || 'Error de autenticación o límite de 2 dispositivos alcanzado.';
                    mostrarMensaje(errorTxt, true);
                }
            }
        );
    });

    function mostrarMensaje(texto, esError) {
        statusMessage.className = `status-message ${esError ? 'error' : 'success'}`;
        statusMessage.innerText = texto;
    }

    // Cambia la vista del popup si el usuario ya tiene sesión activa
    function renderizarEstadoAutenticado(email) {
        const body = document.body;
        body.innerHTML = `
            <div class="header">
                <h2>SmartNotes</h2>
                <p style="color: #188038; font-weight: bold; margin-top: 6px;">✓ Sesión Activa</p>
            </div>
            <div style="font-size: 13px; text-align: center; margin-bottom: 20px; word-break: break-all;">
                Conectado como:<br><strong>${email}</strong>
            </div>
            <button id="logout-btn" class="btn-submit" style="border-color: #d93025; color: #d93025;">Cerrar Sesión</button>
        `;

        document.getElementById('logout-btn').addEventListener('click', () => {
            // Eliminar token local y refrescar la vista
            chrome.storage.local.remove(['sessionToken', 'userEmail'], () => {
                window.location.reload();
            });
        });
    }
});