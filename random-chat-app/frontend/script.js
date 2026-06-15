// Detect current origin automatically
const currentOrigin = window.location.origin;
console.log('📍 Current Origin:', currentOrigin);

// Connect to backend (port 3000)
const SOCKET_URL = 'http://localhost:3000';

const socket = io(SOCKET_URL, {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
  autoConnect: true,
  forceNew: true
});

// DOM Elements
const elements = {
  startScreen: document.getElementById('startScreen'),
  waitingScreen: document.getElementById('waitingScreen'),
  chatScreen: document.getElementById('chatScreen'),
  disconnectedScreen: document.getElementById('disconnectedScreen'),
  startChatBtn: document.getElementById('startChatBtn'),
  cancelSearchBtn: document.getElementById('cancelSearchBtn'),
  skipBtn: document.getElementById('skipBtn'),
  endChatBtn: document.getElementById('endChatBtn'),
  findNewBtn: document.getElementById('findNewBtn'),
  sendBtn: document.getElementById('sendBtn'),
  messageInput: document.getElementById('messageInput'),
  chatMessages: document.getElementById('chatMessages'),
  nicknameInput: document.getElementById('nicknameInput'),
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  partnerName: document.getElementById('partnerName'),
  typingIndicator: document.getElementById('typingIndicator')
};

// App State
let state = {
  partnerId: null,
  isConnected: false,
  isTyping: false,
  typingTimeout: null,
  userNickname: ''
};

// Utility Functions
const utils = {
  updateStatus(status, text) {
    elements.statusDot.className = 'status-dot';
    if (status === 'connected') elements.statusDot.classList.add('connected');
    else if (status === 'connecting') elements.statusDot.classList.add('connecting');
    elements.statusText.textContent = text;
  },

  switchScreen(screen) {
    const screens = ['startScreen', 'waitingScreen', 'chatScreen', 'disconnectedScreen'];
    screens.forEach(s => elements[s].classList.remove('active'));
    
    switch(screen) {
      case 'start':
        elements.startScreen.classList.add('active');
        utils.updateStatus('disconnected', 'Disconnected');
        break;
      case 'waiting':
        elements.waitingScreen.classList.add('active');
        utils.updateStatus('connecting', 'Looking for partner...');
        break;
      case 'chat':
        elements.chatScreen.classList.add('active');
        utils.updateStatus('connected', 'Connected');
        setTimeout(() => elements.messageInput?.focus(), 100);
        break;
      case 'disconnected':
        elements.disconnectedScreen.classList.add('active');
        utils.updateStatus('disconnected', 'Chat Ended');
        break;
    }
  },

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  },

  addMessage(content, type, sender = '') {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    
    const time = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
    
    if (type === 'sent') {
      messageDiv.innerHTML = `
        <div class="text">${utils.escapeHtml(content)}</div>
        <div class="time">${time}</div>
      `;
    } else if (type === 'received') {
      messageDiv.innerHTML = `
        <div class="sender">${utils.escapeHtml(sender)}</div>
        <div class="text">${utils.escapeHtml(content)}</div>
        <div class="time">${time}</div>
      `;
    } else {
      messageDiv.innerHTML = content;
    }
    
    elements.chatMessages.appendChild(messageDiv);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
  },

  clearChat() {
    elements.chatMessages.innerHTML = `
      <div class="system-message">
        <span>🔒</span> Chat is private - Messages are deleted after disconnection
      </div>
    `;
  },

  findPartner() {
    if (!state.isConnected) {
      alert('⚠️ Not connected to server. Please wait...');
      return false;
    }
    
    state.userNickname = elements.nicknameInput.value.trim() || 'Anonymous';
    console.log('🔍 Finding partner as:', state.userNickname);
    
    socket.emit('find-partner', {
      nickname: state.userNickname
    });
    
    utils.switchScreen('waiting');
    return true;
  },

  sendMessage() {
    const message = elements.messageInput.value.trim();
    if (message && state.partnerId && state.isConnected) {
      socket.emit('send-message', message);
      utils.addMessage(message, 'sent');
      elements.messageInput.value = '';
      elements.messageInput.focus();
    }
  },

  handleTyping() {
    if (!state.isTyping && state.isConnected) {
      state.isTyping = true;
      socket.emit('typing', true);
    }
    
    clearTimeout(state.typingTimeout);
    state.typingTimeout = setTimeout(() => {
      state.isTyping = false;
      socket.emit('typing', false);
    }, 1000);
  }
};

// Socket Event Handlers
socket.on('connect', () => {
  console.log('✅ CONNECTED to server!');
  console.log('🆔 Socket ID:', socket.id);
  state.isConnected = true;
  utils.updateStatus('connecting', 'Connected to Server');
  utils.switchScreen('start');
});

socket.on('server-connected', (data) => {
  console.log('📡 Server confirmation:', data);
});

socket.on('disconnect', (reason) => {
  console.log('❌ DISCONNECTED:', reason);
  state.isConnected = false;
  state.partnerId = null;
  utils.updateStatus('disconnected', 'Disconnected');
  utils.switchScreen('start');
});

socket.on('connect_error', (error) => {
  console.error('❌ CONNECTION ERROR:', error.message);
  state.isConnected = false;
  utils.updateStatus('disconnected', 'Connection Failed');
  
  if (error.message.includes('CORS')) {
    console.error('🔧 CORS Error detected! Check backend CORS settings.');
  }
});

socket.on('waiting', (data) => {
  console.log('⏳ Waiting:', data.message, 'Position:', data.queuePosition);
});

socket.on('partner-found', (data) => {
  console.log('✅ PARTNER FOUND!', data);
  state.partnerId = data.partnerId;
  elements.partnerName.textContent = data.partnerInfo.nickname || 'Stranger';
  utils.switchScreen('chat');
  utils.clearChat();
  
  // Welcome message
  utils.addMessage('You are now connected! Say hello 👋', 'system');
});

socket.on('receive-message', (data) => {
  console.log('💬 Message received:', data.message);
  const senderName = elements.partnerName.textContent;
  utils.addMessage(data.message, 'received', senderName);
});

socket.on('partner-typing', (isTyping) => {
  elements.typingIndicator.style.display = isTyping ? 'flex' : 'none';
});

socket.on('partner-disconnected', (data) => {
  console.log('👋 Partner left:', data.message);
  utils.addMessage(data.message, 'system');
  state.partnerId = null;
  
  setTimeout(() => {
    utils.switchScreen('disconnected');
    utils.clearChat();
  }, 1500);
});

socket.on('chat-cleared', () => {
  console.log('🗑️ Chat cleared');
  utils.clearChat();
});

socket.on('ready-for-new-chat', () => {
  console.log('🔄 Ready for new chat');
});

// Event Listeners
elements.startChatBtn.addEventListener('click', () => {
  console.log('🖱️ Start Chat clicked');
  utils.findPartner();
});

elements.cancelSearchBtn.addEventListener('click', () => {
  console.log('❌ Search cancelled');
  utils.switchScreen('start');
});

elements.skipBtn.addEventListener('click', () => {
  console.log('⏭️ Skip clicked');
  if (state.partnerId) {
    socket.emit('skip-chat');
    state.partnerId = null;
    utils.clearChat();
    setTimeout(() => utils.findPartner(), 500);
  }
});

elements.endChatBtn.addEventListener('click', () => {
  console.log('❌ End Chat clicked');
  if (state.partnerId) {
    socket.emit('skip-chat');
    state.partnerId = null;
    utils.switchScreen('disconnected');
    utils.clearChat();
  }
});

elements.findNewBtn.addEventListener('click', () => {
  console.log('🔄 Find New clicked');
  utils.findPartner();
});

elements.sendBtn.addEventListener('click', utils.sendMessage);

elements.messageInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    utils.sendMessage();
  }
});

elements.messageInput.addEventListener('input', utils.handleTyping);

// Initialize
console.log('🚀 Random Chat App Initialized');
console.log('📍 Running on:', currentOrigin);
utils.updateStatus('disconnected', 'Connecting...');