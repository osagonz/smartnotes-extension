// src/controllers/notes.controller.js - Sincronización Incremental y CRUD
const db = require('../config/db');

// --- SINCRONIZACIÓN BIDIRECCIONAL (RN-02) ---
const syncNotes = async (req, res) => {
    const userId = req.user.userId; // Extraído del token por authMiddleware
    const { last_synced_at, changes } = req.body;

    const client = await db.pool.connect();

    try {
        await client.query('BEGIN'); // Transacción atómica

        // 1. Procesar cambios entrantes del cliente (Upsert con Last-Write-Wins)
        if (Array.isArray(changes) && changes.length > 0) {
            for (const note of changes) {
                const { disparador, contenido, is_deleted, updated_at } = note;

                const upsertQuery = `
                    INSERT INTO notes (user_id, disparador, contenido, is_deleted, updated_at)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (user_id, disparador)
                    DO UPDATE SET
                        contenido = EXCLUDED.contenido,
                        is_deleted = EXCLUDED.is_deleted,
                        updated_at = EXCLUDED.updated_at
                    WHERE EXCLUDED.updated_at > notes.updated_at;
                `;

                await client.query(upsertQuery, [
                    userId,
                    disparador,
                    contenido,
                    is_deleted || false,
                    updated_at || new Date()
                ]);
            }
        }

        // 2. Obtener la marca de tiempo actual del servidor para el cliente
        const serverTimestampResult = await client.query('SELECT CURRENT_TIMESTAMP as current_time');
        const currentServerTime = serverTimestampResult.rows[0].current_time;

        // 3. Consultar notas del servidor modificadas después de 'last_synced_at'
        let serverChangesQuery = `
            SELECT id, disparador, contenido, is_deleted, updated_at
            FROM notes
            WHERE user_id = $1
        `;
        const queryParams = [userId];

        if (last_synced_at) {
            serverChangesQuery += ` AND updated_at > $2`;
            queryParams.push(last_synced_at);
        }

        const serverChangesResult = await client.query(serverChangesQuery, queryParams);

        await client.query('COMMIT');

        return res.status(200).json({
            timestamp: currentServerTime,
            server_changes: serverChangesResult.rows
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error en Sincronización:', error);
        return res.status(500).json({ error: 'Error interno al sincronizar notas.' });
    } finally {
        client.release();
    }
};

module.exports = {
    syncNotes
};