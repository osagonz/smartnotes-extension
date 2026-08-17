// src/app.js - Configuración del Servidor Express
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');

const app = express();

// Middlewares globales
app.use(cors());
app.use(express.json());

// Endpoints / Rutas de la API
app.use('/api/auth', authRoutes);

// Ruta de comprobación de estado (Healthcheck)
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'SmartNotes Backend API' });
});

module.exports = app;