// index.js - Punto de arranque del servidor
require('dotenv').config();
const app = require('./src/app');
const { probarConexionYMigrar } = require('./src/config/db');

const PORT = process.env.PORT || 3000;

app.listen(PORT, async () => {
    console.log(`🚀 Servidor ejecutándose en el puerto ${PORT}`);
    await probarConexionYMigrar();
});