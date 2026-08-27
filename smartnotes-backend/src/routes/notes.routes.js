// src/routes/notes.routes.js - Endpoints de Notas
const express = require('express');
const router = express.Router();
const notesController = require('../controllers/notes.controller');
const verifyToken = require('../middlewares/auth.middleware');

// Proteger todas las rutas del recurso /notes con el middleware de autenticación
router.use(verifyToken);

// POST /api/notes/sync - Sincronización Incremental Bidireccional
router.post('/sync', notesController.syncNotes);

module.exports = router;