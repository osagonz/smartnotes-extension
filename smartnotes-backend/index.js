// index.js - Punto de Entrada del Servidor Express
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const app = require('./src/app');

const { probarConexionYMigrar } = require('./src/config/db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares globales
app.use(cors());
app.use(express.json());

// Endpoint de verificación de salud (Healthcheck)
app.get('/health', (req, res) => {
    res.json({ status: 'OK', service: 'SmartNotes Backend API' });
});

// Inicialización del servidor y conexión a base de datos
app.listen(PORT, async () => {
    console.log(`🚀 Servidor ejecutándose en el puerto ${PORT}`);
    await probarConexionYMigrar();
});