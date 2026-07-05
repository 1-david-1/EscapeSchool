// network.js
// Handles Multiplayer Logic using PeerJS for School Escape 3D

class NetworkManager {
  constructor(game, isHost, roomCode = '') {
    this.game = game;
    this.isHost = isHost;
    this.roomCode = isHost ? this._generateRoomCode() : roomCode;
    this.peer = null;
    this.connections = {}; // id -> DataConnection
    this.players = {}; // id -> { name, role }
    
    // UI elements
    this.lobbyStatus = document.getElementById('lobbyStatus');
    this.playerList = document.getElementById('playerList');
    this.playerCountEl = document.getElementById('playerCount');
    this.hostRoomCodeEl = document.getElementById('hostRoomCode');
    
    this._initPeer();
  }

  _generateRoomCode() {
    return Math.random().toString(36).substr(2, 5).toUpperCase();
  }

  _initPeer() {
    const peerId = this.isHost ? 'school-escape-host-' + this.roomCode : 'se-client-' + Math.random().toString(36).substr(2, 6);
    this.myId = peerId;
    
    this.peer = new Peer(peerId, { debug: 1 });
    
    this.peer.on('open', (id) => {
      this._updateLobbyUI();
      if (!this.isHost) {
        this.lobbyStatus.textContent = "Verbinde mit Host...";
        this._connectToHost('school-escape-host-' + this.roomCode);
      } else {
        this.lobbyStatus.textContent = "Warte auf Spieler...";
        this.lobbyStatus.style.color = "#40a9ff";
      }
    });

    this.peer.on('connection', (conn) => {
      if (!this.isHost) return; // Only host accepts incoming connections
      this._setupConnection(conn);
    });

    this.peer.on('error', (err) => {
      console.error("[PeerJS Error]", err);
      this.lobbyStatus.textContent = "Fehler: " + err.type;
      this.lobbyStatus.style.color = "#ff5e7e";
    });
  }

  _connectToHost(hostId) {
    const conn = this.peer.connect(hostId, { reliable: true });
    this._setupConnection(conn);
  }

  _setupConnection(conn) {
    conn.on('open', () => {
      this.connections[conn.peer] = conn;
      
      if (this.isHost) {
        this.players[conn.peer] = { name: 'Spieler ' + (Object.keys(this.players).length + 2) };
        this.broadcast({ type: 'lobby_update', players: this.players, hostId: this.myId });
      } else {
        this.lobbyStatus.textContent = "Verbunden! Warte auf Host...";
        this.lobbyStatus.style.color = "#00e676";
      }
      this._updateLobbyUI();
    });

    conn.on('data', (data) => {
      this._handleNetworkData(conn.peer, data);
    });

    conn.on('close', () => {
      delete this.connections[conn.peer];
      delete this.players[conn.peer];
      if (this.game.state === 'playing') this.game._removeNetworkPlayer(conn.peer);
      if (this.isHost) this.broadcast({ type: 'lobby_update', players: this.players });
      this._updateLobbyUI();
    });
  }

  _handleNetworkData(senderId, data) {
    switch (data.type) {
      case 'lobby_update':
        if (!this.isHost) {
          this.players = data.players;
          this.hostId = data.hostId;
          this._updateLobbyUI();
        }
        break;
        
      case 'game_start':
        this.game.isMultiplayer = true;
        this.game.myRole = data.roles[this.myId];
        this.game.multiplayerRoles = data.roles;
        this.game.audio.init();
        this.game.audio.resume();
        this.game.level = 1;
        this.game._startGame();
        break;
        
      case 'player_move':
        if (this.game.state === 'playing') {
          const targetPeer = data.originalSender || senderId;
          this.game._updateNetworkPlayer(targetPeer, data.x, data.y, data.z, data.rot, data.isSprinting);
          
          // Relaying logic (Host relays to other clients)
          if (this.isHost) {
            Object.values(this.connections).forEach(conn => {
              if (conn.peer !== targetPeer && conn.open) {
                conn.send({ ...data, originalSender: targetPeer });
              }
            });
          }
        }
        break;
        
      case 'catch_player':
        if (this.game.state === 'playing') {
          if (data.targetId === this.myId) {
            this.game._gameOver("Ein Mitspieler (Lehrer) hat dich erwischt!", true);
          }
          // Relay
          if (this.isHost) {
            Object.values(this.connections).forEach(conn => {
              if (conn.peer !== senderId && conn.open) conn.send(data);
            });
          }
        }
        break;
        
      case 'object_interact':
        // Sync object states (like opening a locker)
        if (this.game.state === 'playing') {
          this.game._syncObjectInteraction(data.objId, data.action);
          if (this.isHost) {
            Object.values(this.connections).forEach(conn => {
              if (conn.peer !== senderId && conn.open) conn.send(data);
            });
          }
        }
        break;
    }
  }

  broadcast(data) {
    Object.values(this.connections).forEach(conn => {
      if (conn.open) conn.send(data);
    });
  }

  startGame() {
    if (!this.isHost) return;
    
    const allIds = [this.myId, ...Object.keys(this.connections)];
    
    // Randomly assign one teacher ("Among Us" Style)
    const teacherId = allIds[Math.floor(Math.random() * allIds.length)];
    
    const roles = {};
    allIds.forEach(id => {
      roles[id] = (id === teacherId) ? 'teacher' : 'student';
    });
    
    this.broadcast({ type: 'game_start', roles });
    
    // Start locally
    this.game.isMultiplayer = true;
    this.game.myRole = roles[this.myId];
    this.game.multiplayerRoles = roles;
    this.game.audio.init();
    this.game.audio.resume();
    this.game.level = 1;
    this.game._startGame();
  }

  sendMove(x, y, z, rot, isSprinting) {
    if (!this.peer) return;
    const data = { type: 'player_move', x, y, z, rot, isSprinting };
    this.broadcast(data);
  }
  
  sendCatch(targetId) {
    this.broadcast({ type: 'catch_player', targetId });
  }

  sendObjectInteract(objId, action) {
    this.broadcast({ type: 'object_interact', objId, action });
  }

  _updateLobbyUI() {
    if (this.isHost) {
      this.hostRoomCodeEl.textContent = this.roomCode;
      document.getElementById('roomInfo').style.display = 'block';
      document.getElementById('startMultiplayerBtn').style.display = 'block';
    } else {
      document.getElementById('roomInfo').style.display = 'block';
      this.hostRoomCodeEl.textContent = "Verbunden";
      document.getElementById('startMultiplayerBtn').style.display = 'none';
    }
    
    const count = Object.keys(this.players).length + 1;
    this.playerCountEl.textContent = count;
    
    this.playerList.innerHTML = '';
    
    const liSelf = document.createElement('li');
    liSelf.style.padding = "5px 0";
    liSelf.style.borderBottom = "1px solid rgba(255,255,255,0.1)";
    liSelf.textContent = (this.isHost ? "👑 " : "") + "Du";
    this.playerList.appendChild(liSelf);
    
    Object.keys(this.players).forEach(id => {
      const p = this.players[id];
      const li = document.createElement('li');
      li.style.padding = "5px 0";
      li.style.borderBottom = "1px solid rgba(255,255,255,0.1)";
      li.textContent = p.name;
      this.playerList.appendChild(li);
    });
  }

  disconnect() {
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.connections = {};
    this.players = {};
  }
}
