import { config } from './config.js';
import { createErpService } from './erp.js';
import { createMcpApp } from './mcp.js';

const erp = createErpService();
if (!erp.enabled) throw new Error('El MCP requiere DATABASE_URL o la configuración Supabase del backend.');
const app = createMcpApp(erp, { token: process.env.MCP_SHARED_TOKEN ?? '', timeZone: config.PLANT_TZ });
const listener = app.listen(config.PORT, () => console.log(`plasyect-mcp listening on ${config.PORT}`));
process.on('SIGTERM', () => listener.close(() => process.exit(0)));
process.on('SIGINT', () => listener.close(() => process.exit(0)));
