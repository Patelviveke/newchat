const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Enable CORS for all origins - Express
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// Socket.IO with proper CORS
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
    credentials: false
  },
  allowEIO3: true,
  pingTimeout: 60000,
  pingInterval: 25000
});

// Store waiting users and active pairs
const waitingUsers = new Map();
const activePairs = new Map();

// Health check - Important for debugging
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    waiting: waitingUsers.size,
    activePairs: activePairs.size / 2,
    timestamp: new Date().toISOString()
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'Random Chat Server is Running!',
    endpoints: {
      health: '/health',
      socketIO: 'Connect via Socket.IO client'
    }
  });
});

// Socket.IO Connection Handler
io.on('connection', (socket) => {
  console.log('✅ User connected:', socket.id);
  console.log('📍 Connected from origin:', socket.handshake.headers.origin);

  // Send immediate confirmation
  socket.emit('server-connected', {
    message: 'Successfully connected to server!',
    socketId: socket.id,
    timestamp: new Date().toISOString()
  });

  // User wants to find a partner
  socket.on('find-partner', (userInfo) => {
    console.log('🔍 Finding partner for:', socket.id);
    
    // Remove if already waiting
    if (waitingUsers.has(socket.id)) {
      waitingUsers.delete(socket.id);
    }

    // Check if someone is already waiting
    if (waitingUsers.size > 0) {
      // Get first waiting user
      const partnerSocketId = waitingUsers.keys().next().value;
      const partnerInfo = waitingUsers.get(partnerSocketId);
      
      // Remove from waiting
      waitingUsers.delete(partnerSocketId);
      
      // Create pair
      activePairs.set(socket.id, partnerSocketId);
      activePairs.set(partnerSocketId, socket.id);
      
      // Notify both users
      const currentUserInfo = userInfo || { nickname: 'Anonymous', id: socket.id };
      
      io.to(socket.id).emit('partner-found', {
        partnerId: partnerSocketId,
        partnerInfo: partnerInfo
      });
      
      io.to(partnerSocketId).emit('partner-found', {
        partnerId: socket.id,
        partnerInfo: currentUserInfo
      });
      
      console.log(`✅ PAIR CREATED: ${socket.id} ↔️ ${partnerSocketId}`);
    } else {
      // Add to waiting list
      waitingUsers.set(socket.id, userInfo || { nickname: 'Anonymous', id: socket.id });
      
      socket.emit('waiting', {
        message: 'Looking for a partner...',
        queuePosition: waitingUsers.size
      });
      
      console.log(`⏳ WAITING: ${socket.id} (Queue: ${waitingUsers.size})`);
    }
  });

  // Handle chat messages
  socket.on('send-message', (message) => {
    const partnerId = activePairs.get(socket.id);
    if (partnerId) {
      io.to(partnerId).emit('receive-message', {
        message: message,
        senderId: socket.id,
        timestamp: new Date().toISOString()
      });
      console.log(`💬 Message: ${socket.id} → ${partnerId}`);
    }
  });

  // Typing indicator
  socket.on('typing', (isTyping) => {
    const partnerId = activePairs.get(socket.id);
    if (partnerId) {
      io.to(partnerId).emit('partner-typing', isTyping);
    }
  });

  // Skip current partner
  socket.on('skip-chat', () => {
    console.log('⏭️ SKIP:', socket.id);
    disconnectFromPartner(socket);
    socket.emit('ready-for-new-chat');
  });

  // Disconnect handler
  socket.on('disconnect', (reason) => {
    console.log(`❌ DISCONNECTED: ${socket.id} (${reason})`);
    disconnectFromPartner(socket);
    waitingUsers.delete(socket.id);
  });
});

// Helper function to disconnect pairs
function disconnectFromPartner(socket) {
  const partnerId = activePairs.get(socket.id);
  
  if (partnerId) {
    // Remove pair
    activePairs.delete(socket.id);
    activePairs.delete(partnerId);
    
    // Notify partner
    io.to(partnerId).emit('partner-disconnected', {
      message: 'Your partner has left the chat.',
      timestamp: new Date().toISOString()
    });
    
    // Clear chats for both
    io.to(partnerId).emit('chat-cleared');
    socket.emit('chat-cleared');
    
    console.log(`❌ PAIR BROKEN: ${socket.id} ↮ ${partnerId}`);
  }
}

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('='.repeat(50));
  console.log('🚀 RANDOM CHAT SERVER IS RUNNING');
  console.log('='.repeat(50));
  console.log(`📡 Server URL: http://localhost:${PORT}`);
  console.log(`💚 Health Check: http://localhost:${PORT}/health`);
  console.log(`🔌 Socket.IO: Ready for connections`);
  console.log('='.repeat(50));
});