import 'dotenv/config';
import app from './app.js';

const PORT = Number(process.env.PORT) || 5000;

const server = app.listen(PORT, () => {
  console.log(`Peer Portal backend running on http://localhost:${PORT}`);
});

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(`Failed to start server on port ${PORT}:`, error.message);
  process.exit(1);
});
