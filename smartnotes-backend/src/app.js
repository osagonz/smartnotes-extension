// src/app.js - Configuración del Servidor Express
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const notesRoutes = require('./routes/notes.routes');

const app = express();

// Middlewares globales
app.use(cors());
app.use(express.json());

// Endpoints de la API
app.use('/api/auth', authRoutes);
app.use('/api/notes', notesRoutes);

// Ruta de comprobación de estado (Healthcheck)
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'SmartNotes Backend API' });
});

module.exports = app;