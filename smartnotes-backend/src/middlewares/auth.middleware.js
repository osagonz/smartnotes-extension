// src/middlewares/auth.middleware.js - Validación de JWT y Sesión Activa
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const verifyToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' });
    }

    try {
        // 1. Verificar validez matemática y expiración del JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // 2. Verificar que el token exista en la tabla 'sessions' (RN-01)
        const sessionCheck = await db.query(
            'SELECT id FROM sessions WHERE user_id = $1 AND token_hash = $2',
            [decoded.userId, token]
        );

        if (sessionCheck.rows.length === 0) {
            return res.status(401).json({ error: 'Sesión inválida o expirada por inicio en otro dispositivo.' });
        }

        // Inyectar datos del usuario autenticado en el request
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ error: 'Token inválido o expirado.' });
    }
};

module.exports = verifyToken;