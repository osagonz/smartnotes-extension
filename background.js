// background.js - El cerebro de la extensión (Service Worker)

// Simulación temporal de notas almacenadas localmente
const notasFalsasDePrueba = [
    { id: "1", disparador: "gracias", contenido: "Muchas gracias por contactarnos, hemos recibido su reporte en el CRM." },
    { id: "2", disparador: "garantia", contenido: "El periodo de cobertura de su equipo técnico es de un año completo." },
    { id: "3", disparador: "reunion", contenido: "Hola, me gustaría agendar una breve sesión de soporte de 15 minutos." },
    { id: "4", disparador: "soporte", contenido: "Por favor, compártanos las capturas de pantalla del error para revisarlo." }
];

// Base de datos de prueba (Simulación del servidor remoto)
const BASE_DE_DATOS_MOCK = {
    "usuario@empresa.com": {
        password: "123",
        dispositivosActivos: 1 // Permite iniciar sesión (Límite: 2)
    },
    "bloqueado@empresa.com": {
        password: "123",
        dispositivosActivos: 2 // Supera el límite de la regla de negocio RN-01
    }
};

// Escuchamos los mensajes entrantes de otros componentes de la extensión
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

    // Validamos que la acción requerida sea buscar notas
    if (message.action === "search_notes") {
        const queryUsuario = message.query.toLowerCase();
        console.log(`🔍 Buscando notas locales que coincidan con: "${queryUsuario}"`);

        // Filtramos el arreglo buscando coincidencias en la palabra clave del disparador
        const notasFiltradas = notasFalsasDePrueba.filter(nota =>
            nota.disparador.toLowerCase().includes(queryUsuario)
        );

        // Devolvemos la respuesta al Content Script
        sendResponse({ results: notasFiltradas });
    }

    return true; // Obligatorio en Manifest V3 para indicar que la respuesta será asíncrona
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
// --- ESCUCHADOR NUEVO: Simulador de Login ---
    if (request.action === "login_request") {
        const { email, password } = request.payload;

        // Simulamos la latencia de red de 600ms
        setTimeout(() => {
            const usuarioEncontrado = BASE_DE_DATOS_MOCK[email];

            // 1. Validar si el usuario existe y la contraseña coincide
            if (!usuarioEncontrado || usuarioEncontrado.password !== password) {
                sendResponse({
                    success: false,
                    message: "Credenciales inválidas. Verifica tu correo y contraseña."
                });
                return;
            }

            // 2. Validar Regla de Negocio RN-01 (Máximo 2 dispositivos)
            if (usuarioEncontrado.dispositivosActivos >= 2) {
                sendResponse({
                    success: false,
                    message: "Límite de dispositivos alcanzado (Máximo 2 sesiones permitidas)."
                });
                return;
            }

            // 3. Generar token de sesión ficticio
            const mockToken = `mock_jwt_token_${Date.now()}`;

            // 4. Guardar en almacenamiento local persistente
            chrome.storage.local.set({
                sessionToken: mockToken,
                userEmail: email
            }, () => {
                sendResponse({
                    success: true,
                    token: mockToken
                });
            });

        }, 600);

        return true; // Obligatorio para respuestas asíncronas en Service Workers
    }
});