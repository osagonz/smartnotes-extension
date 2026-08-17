// src/controllers/auth.controller.js - Autenticación y Control RN-01
const db = require('../config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// --- REGISTRO DE USUARIOS ---
const register = async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'El email y la contraseña son obligatorios.' });
    }

    try {
        // Hash de la contraseña con costo de sal encriptada (10 rounds)
        const passwordHash = await bcrypt.hash(password, 10);

        const result = await db.query(
            'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
            [email.toLowerCase().trim(), passwordHash]
        );

        return res.status(201).json({
            message: 'Usuario registrado exitosamente.',
            user: result.rows[0]
        });
    } catch (error) {
        if (error.code === '23505') { // Violación de restricción UNIQUE en PostgreSQL
            return res.status(409).json({ error: 'El correo electrónico ya está registrado.' });
        }
        console.error('Error en Registro:', error);
        return res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

// --- LOGIN CON CONTROL DE SESIONES (RN-01) ---
const login = async (req, res) => {
    const { email, password, device_info } = req.body;

    if (!email || !password || !device_info) {
        return res.status(400).json({ error: 'Faltan parámetros requeridos (email, password, device_info).' });
    }

    try {
        // 1. Validar existencia del usuario
        const userResult = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase().trim()]);
        if (userResult.rows.length === 0) {
            return res.status(401).json({ error: 'Credenciales inválidas.' });
        }

        const user = userResult.rows[0];

        // 2. Verificar la contraseña
        const passwordValid = await bcrypt.compare(password, user.password_hash);
        if (!passwordValid) {
            return res.status(401).json({ error: 'Credenciales inválidas.' });
        }

        // 3. Generar Token JWT
        const token = jwt.sign(
            { userId: user.id, email: user.email },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        // 4. APLICACIÓN DE REGLA RN-01: Límite de 2 sesiones activas
        const activeSessions = await db.query(
            'SELECT id FROM sessions WHERE user_id = $1 ORDER BY created_at ASC',
            [user.id]
        );

        // Si ya cuenta con 2 o más sesiones, eliminamos la más antigua (FIFO)
        if (activeSessions.rows.length >= 2) {
            const oldestSessionId = activeSessions.rows[0].id;
            await db.query('DELETE FROM sessions WHERE id = $1', [oldestSessionId]);
        }

        // 5. Registrar la nueva sesión en la base de datos
        await db.query(
            'INSERT INTO sessions (user_id, device_info, token_hash) VALUES ($1, $2, $3)',
            [user.id, device_info, token]
        );

        return res.status(200).json({
            message: 'Autenticación exitosa.',
            token,
            user: { id: user.id, email: user.email }
        });

    } catch (error) {
        console.error('Error en Login:', error);
        return res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

module.exports = {
    register,
    login
};