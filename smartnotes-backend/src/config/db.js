// src/config/db.js - Conexión a Supabase e Inyección DDL

const { Pool } = require('pg');
require('dotenv').config();

// Omitir verificación de certificado autofirmado en entorno de desarrollo local
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

pool.on('error', (err) => {
    console.error('❌ Error imprevisto en el pool de PostgreSQL:', err);
});

// Script DDL con el modelo de datos diseñado
const ddlQuery = `
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_info VARCHAR(255) NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_active_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    disparador VARCHAR(50) NOT NULL,
    contenido TEXT NOT NULL,
    is_deleted BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_trigger_per_user UNIQUE (user_id, disparador)
);

CREATE INDEX IF NOT EXISTS idx_notes_user_updated ON notes(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`;

// Función para probar enlace y crear tablas en la nube
async function probarConexionYMigrar() {
    try {
        const client = await pool.connect();
        console.log('⚡ Conexión exitosa a PostgreSQL en Supabase.');

        console.log('🔄 Ejecutando migraciones de tablas (DDL)...');
        await client.query(ddlQuery);
        console.log('✅ Tablas (users, sessions, notes) e índices verificados/creados correctamente.');

        client.release();
    } catch (err) {
        console.error('❌ Error conectando a la base de datos en Supabase:', err.message);
    }
}

module.exports = {
    query: (text, params) => pool.query(text, params),
    probarConexionYMigrar,
    pool
};