const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const env = require('./config/env');
const DatabaseAdapter = require('./database/db');
const { initializeSchema } = require('./database/schema');
const GameRepository = require('./database/repository');
const createAuthRoutes = require('./routes/authRoutes');
const createRoomRoutes = require('./routes/roomRoutes');
const RoomManager = require('./services/RoomManager');
const registerSocketHandlers = require('./sockets/socketHandler');

/**
 * Factory to create an isolated Pixel Wilderness server instance
 * (used both by production startup and automated integration tests).
 */
function createGameServer(options = {}) {
  const dbPath = options.dbPath || env.DB_PATH;
  const db = new DatabaseAdapter(dbPath);
  initializeSchema(db);
  const repo = new GameRepository(db);

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: false },
    pingInterval: 10000,
    pingTimeout: 20000
  });

  const roomManager = new RoomManager(repo, io);
  registerSocketHandlers(io, roomManager, repo);

  // Serve local Phaser 3 bundle cleanly so game works reliably offline/locally
  const phaserDistDir = path.resolve(__dirname, '../node_modules/phaser/dist');
  app.use('/vendor/phaser', express.static(phaserDistDir));

  // REST APIs
  app.use('/api/auth', createAuthRoutes(repo));
  app.use('/api', createRoomRoutes(roomManager, repo));
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      game: 'Pixel Wilderness',
      activeRooms: roomManager.rooms.size,
      uptimeSec: Math.round(process.uptime())
    });
  });

  // Frontend static files: serve built 3D Voxel client at / and preserve classic 2D client at /2d
  const clientDistDir = path.resolve(__dirname, '../client/dist');
  const publicDir = path.resolve(__dirname, '../public');
  const has3DBuild = fs.existsSync(path.join(clientDistDir, 'index.html'));

  app.use('/2d', express.static(publicDir));
  app.get('/2d/*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  if (has3DBuild) {
    app.use(express.static(clientDistDir));
  }
  app.use(express.static(publicDir));

  app.get('*', (_req, res) => {
    if (has3DBuild) {
      return res.sendFile(path.join(clientDistDir, 'index.html'));
    }
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  function close() {
    return new Promise((resolve) => {
      roomManager.shutdownAll();
      io.close(() => {
        httpServer.close(() => {
          db.close();
          resolve();
        });
      });
    });
  }

  return { app, httpServer, io, db, repo, roomManager, close };
}

if (require.main === module) {
  const instance = createGameServer();
  instance.httpServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[Pixel Wilderness] Port ${env.PORT} is already in use!`);
      console.error(`-> Server is probably already running at http://localhost:${env.PORT}`);
      console.error(`-> Or run on another port: $env:PORT=3001; npm start\n`);
      process.exit(1);
    }
    throw err;
  });
  instance.httpServer.listen(env.PORT, env.HOST, () => {
    console.log(`==============================================`);
    console.log(`  PIXEL WILDERNESS Server Running!`);
    console.log(`  Open: http://localhost:${env.PORT}`);
    console.log(`  Database: ${env.DB_PATH}`);
    console.log(`==============================================`);
  });

  const gracefulShutdown = async () => {
    console.log('\nSaving worlds and shutting down Pixel Wilderness...');
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

module.exports = { createGameServer };
