// ========== SOCKET.IO CLIENT SETUP ==========
const socket = io('http://localhost:3000');
let currentRoomId = null;
let peerConnections = {}; // Store multiple peer connections: { socketId: RTCPeerConnection }

socket.on('connect', () => {
  console.log('Connected to signaling server');
});

socket.on('disconnect', () => {
  console.log('Disconnected from signaling server');
});
// ========== END SOCKET.IO SETUP ==========

// pour visibility toggle private/public

const toggleOptions = document.querySelectorAll(".visibility-toggle .option");
const publicSection = document.querySelector(".public");
const privateSection = document.querySelector(".private");

toggleOptions.forEach(opt => {
  opt.addEventListener("click", () => {
    // Remove active class from all and add to clicked
    toggleOptions.forEach(o => o.classList.remove("active"));
    opt.classList.add("active");

    // Show/hide sections based on selection
    if (opt.dataset.visibility === "public") {
      publicSection.style.display = "block";
      privateSection.style.display = "none";
    } else {
      publicSection.style.display = "none";
      privateSection.style.display = "flex"; // keep flex for centered input
    }

    // Optional: update filter variable
    currentVisibility = opt.dataset.visibility;
    applyFilters && applyFilters(); // call if you already have this function
  });
});

// Initialize default view
if (document.querySelector(".visibility-toggle .option.active").dataset.visibility === "public") {
  publicSection.style.display = "block";
  privateSection.style.display = "none";
} else {
  publicSection.style.display = "none";
  privateSection.style.display = "flex";
}


// handl the form 
document.addEventListener("DOMContentLoaded", () => {
  const addRoomBtn = document.querySelector(".add-room-btn");
  const modal = document.getElementById("createRoomModal");
  const cancelBtn = document.getElementById("cancelModal");

  console.log(addRoomBtn, modal, cancelBtn); // debug, doit afficher les éléments

  addRoomBtn.addEventListener("click", () => {
    modal.style.display = "flex";
  });

  cancelBtn.addEventListener("click", () => {
    modal.style.display = "none";
  });

  window.addEventListener("click", e => {
    if (e.target === modal) modal.style.display = "none";
  });
});


// Handle form submit
createRoomForm.addEventListener("submit", async e => {
  e.preventDefault();

  const roomName = document.getElementById("roomName").value.trim();
  const roomType = document.getElementById("roomType").value;
  const roomStatus = document.getElementById("roomStatus").value; // public/private

  const token = localStorage.getItem("token"); // récupère le token du login

  try {
    const res = await fetch("http://localhost:3000/rooms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({
        name: roomName,
        type: roomType,
        status: roomStatus
      })
    });

    const result = await res.json();

    if (res.ok) {
      alert("Room created successfully!");
      if (roomStatus === "private") {
        alert(`Share this room ID with a friend: ${result.roomId}`);
      }
      modal.style.display = "none";
      createRoomForm.reset();

      // Rafraîchir la liste des rooms
      loadRooms();
    } else {
      alert(result.message);
    }
  } catch (err) {
    console.error(err);
    alert("Server error while creating room");
  }
});




const homeView = document.getElementById("homeView");
const meetingView = document.getElementById("meetingView");

const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");

const micBtn = document.getElementById("micBtn");
const camBtn = document.getElementById("camBtn");
const leaveBtn = document.getElementById("leaveBtn");

let localStream;
let peerConnection;
let peerConnectionsMap = {}; // For multiple peers

let micEnabled = true;
let camEnabled = true;

const config = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
};

// ========== WEBRTC SIGNALING FUNCTIONS ==========
async function createPeerConnection(socketId = 'default') {
  const pc = new RTCPeerConnection(config);

  // Add local stream tracks
  if (localStream) {
    localStream.getTracks().forEach(track => {
      pc.addTrack(track, localStream);
    });
  }

  // Handle remote stream
  pc.ontrack = (event) => {
    console.log('Received remote stream from', socketId);
    remoteVideo.srcObject = event.streams[0];
  };

  // Handle ICE candidates
  pc.onicecandidate = (event) => {
    if (event.candidate && currentRoomId) {
      socket.emit('ice-candidate', {
        roomId: currentRoomId,
        candidate: event.candidate,
        to: socketId !== 'default' ? socketId : null
      });
    }
  };

  // Handle connection state
  pc.onconnectionstatechange = () => {
    console.log('Connection state:', pc.connectionState);
    if (pc.connectionState === 'failed') {
      console.error('Peer connection failed');
    }
  };

  return pc;
}

async function createOfferForRoom(roomId, targetSocketId = null) {
  try {
    const socketId = targetSocketId || 'default';
    let pc = peerConnectionsMap[socketId];

    if (!pc) {
      pc = await createPeerConnection(socketId);
      peerConnectionsMap[socketId] = pc;
    }

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    socket.emit('offer', {
      roomId: roomId,
      offer: offer,
      to: targetSocketId
    });

    console.log('Offer created and sent to room', roomId);
  } catch (error) {
    console.error('Error creating offer:', error);
  }
}

async function handleOffer(data) {
  try {
    const { offer, from } = data;
    let pc = peerConnectionsMap[from];

    if (!pc) {
      pc = await createPeerConnection(from);
      peerConnectionsMap[from] = pc;
    }

    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    socket.emit('answer', {
      roomId: currentRoomId,
      answer: answer,
      to: from
    });

    console.log('Answer created and sent to', from);
  } catch (error) {
    console.error('Error handling offer:', error);
  }
}

async function handleAnswer(data) {
  try {
    const { answer, from } = data;
    const pc = peerConnectionsMap[from] || peerConnectionsMap['default'];

    if (pc && pc.remoteDescription === null) {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      console.log('Answer received and set from', from);
    }
  } catch (error) {
    console.error('Error handling answer:', error);
  }
}

async function handleIceCandidate(data) {
  try {
    const { candidate, from } = data;
    const pc = peerConnectionsMap[from] || peerConnectionsMap['default'];

    if (pc && candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
      console.log('ICE candidate added from', from);
    }
  } catch (error) {
    console.error('Error handling ICE candidate:', error);
  }
}
// ========== END WEBRTC SIGNALING FUNCTIONS ==========

// Socket.io event listeners for WebRTC signaling
socket.on('offer', handleOffer);
socket.on('answer', handleAnswer);
socket.on('ice-candidate', handleIceCandidate);

socket.on('user-joined', (data) => {
  console.log('User joined:', data);
  // When a new user joins, create an offer for them
  if (currentRoomId && localStream) {
    setTimeout(() => {
      createOfferForRoom(currentRoomId, data.socketId);
    }, 1000);
  }
});

socket.on('existing-users', (data) => {
  console.log('Existing users in room:', data.users);
  // Create offers for all existing users
  if (currentRoomId && localStream) {
    data.users.forEach(socketId => {
      setTimeout(() => {
        createOfferForRoom(currentRoomId, socketId);
      }, 500);
    });
  }
});

socket.on('user-left', (data) => {
  console.log('User left:', data);
  // Clean up peer connection
  if (peerConnectionsMap[data.socketId]) {
    peerConnectionsMap[data.socketId].close();
    delete peerConnectionsMap[data.socketId];
  }
});

async function startCall(roomId, roomName) {
  try {
    homeView.classList.add("hidden");
    meetingView.classList.remove("hidden");

    currentRoomId = roomId;

    // Get user media
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });

    localVideo.srcObject = localStream;

    // Join Socket.io room
    const token = localStorage.getItem("token");
    let userId = null;
    
    if (token) {
      try {
        // Decode JWT to get user ID (simple decode, not verification)
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = payload.id;
      } catch (e) {
        console.error('Error decoding token:', e);
      }
    }

    socket.emit('join-room', {
      roomId: roomId,
      userId: userId || socket.id
    });

    // Wait a bit for other users to be notified, then create offer
    setTimeout(() => {
      createOfferForRoom(roomId);
    }, 1000);

    console.log("Call started for room:", roomId, roomName);
  } catch (error) {
    console.error('Error starting call:', error);
    alert('Error accessing camera/microphone. Please check permissions.');
  }
}

/* =====================
   MICROPHONE TOGGLE
===================== */
micBtn.addEventListener("click", () => {
  const audioTrack = localStream.getAudioTracks()[0];
  micEnabled = !micEnabled;
  audioTrack.enabled = micEnabled;

  micBtn.textContent = micEnabled ? "Mute" : "Unmute";
  micBtn.classList.toggle("active", !micEnabled);
});

/* =====================
   CAMERA TOGGLE
===================== */
camBtn.addEventListener("click", () => {
  const videoTrack = localStream.getVideoTracks()[0];
  camEnabled = !camEnabled;
  videoTrack.enabled = camEnabled;

  camBtn.textContent = camEnabled ? "Stop Video" : "Start Video";
  camBtn.classList.toggle("active", !camEnabled);
});

/* =====================
   LEAVE MEETING
===================== */
leaveBtn.addEventListener("click", () => {
  // Leave Socket.io room
  if (currentRoomId) {
    socket.emit('leave-room', currentRoomId);
  }

  // Stop all tracks
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }

  // Close all peer connections
  Object.values(peerConnectionsMap).forEach(pc => {
    pc.close();
  });
  peerConnectionsMap = {};

  // Clear video elements
  localVideo.srcObject = null;
  remoteVideo.srcObject = null;

  // Reset UI
  meetingView.classList.add("hidden");
  homeView.classList.remove("hidden");

  // Reset room ID
  currentRoomId = null;

  micEnabled = true;
  camEnabled = true;

  micBtn.textContent = "Mute";
  camBtn.textContent = "Stop Video";
  micBtn.classList.remove("active");
  camBtn.classList.remove("active");
});

/* =====================
   DRAG LOCAL VIDEO
===================== */
const localVid = document.getElementById('localVideo');

let isDragging = false;
let offsetX, offsetY;

localVid.addEventListener('mousedown', e => {
  isDragging = true;
  offsetX = e.clientX - localVid.getBoundingClientRect().left;
  offsetY = e.clientY - localVid.getBoundingClientRect().top;
  localVid.style.cursor = 'grabbing';
});

document.addEventListener('mouseup', () => {
  isDragging = false;
  localVid.style.cursor = 'grab';
});

document.addEventListener('mousemove', e => {
  if (!isDragging) return;

  let x = e.clientX - offsetX;
  let y = e.clientY - offsetY;

  // Prevent going out of video area
  const rect = localVid.getBoundingClientRect();
  const parentRect = localVid.parentElement.getBoundingClientRect();
  x = Math.max(0, Math.min(x, parentRect.width - rect.width));
  y = Math.max(0, Math.min(y, parentRect.height - rect.height));

  localVid.style.left = x + 'px';
  localVid.style.top = y + 'px';
});

const roomsList = document.getElementById("roomsList");

async function loadRooms() {
  const token = localStorage.getItem("token");

  try {
    const res = await fetch("http://localhost:3000/rooms", {
      headers: {
        "Authorization": "Bearer " + token
      }
    });

    const rooms = await res.json();

    roomsList.innerHTML = ""; // vide la liste

    rooms.forEach(room => {
      const div = document.createElement("div");
      div.classList.add("friend-card");
      const roomId = room._id || room.id; // Use MongoDB _id or roomId
      div.dataset.roomId = roomId;
      div.dataset.roomName = room.name.toLowerCase();
      div.dataset.roomType = room.type.toLowerCase(); 
      div.innerHTML = `
        <div class="top">
          <div class="avatar">${room.name[0].toUpperCase()}</div>
          <div class="info">
            <span class="name">${room.name}</span>
            <p class="subtitle">${room.type}</p>
          </div>
        </div>
        <div class="bottom">
          <span class="tag">${room.type}</span>
        </div>
      `;
      div.addEventListener("click", () => startCall(roomId, room.name));
      roomsList.appendChild(div);
    });

  } catch (err) {
    console.error(err);
    alert("Error loading rooms");
  }
}

// Charge les rooms au démarrage
loadRooms();

// Get DOM elements
const joinRoomBtn = document.getElementById("joinRoomBtn");
const searchInput = document.getElementById("searchInput");
const createRoomForm = document.getElementById("createRoomForm");

joinRoomBtn.addEventListener("click", async () => {
  const roomCode = document.getElementById("roomCodeInput").value.trim();
  if (!roomCode) return alert("Enter a room ID");

  const token = localStorage.getItem("token");

  try {
    const res = await fetch("http://localhost:3000/join-room", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ roomId: roomCode })
    });

    const result = await res.json();

    if (!res.ok) {
      return alert(result.message);
    }

    // ✅ stocke la room jointe
    localStorage.setItem("currentRoom", JSON.stringify(result.room));

    // ✅ démarre directement la room
    const roomIdToJoin = result.room._id || result.room.roomId || result.room.id;
    startCall(roomIdToJoin, result.room.name);

  } catch (err) {
    console.error(err);
    alert("Server error while joining room");
  }
});


const filterButtons = document.querySelectorAll(".filter-chip");

filterButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    // retire active de tous et ajoute au bouton cliqué
    filterButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const type = btn.dataset.type.toLowerCase();

    document.querySelectorAll(".friend-card").forEach(card => {
      if (type === "all" || card.dataset.roomType === type) {
        card.style.display = "flex";
      } else {
        card.style.display = "none";
      }
    });
  });
});
searchInput.addEventListener("input", () => {
  const query = searchInput.value.toLowerCase();
  const activeFilter = document.querySelector(".filter-chip.active").dataset.type.toLowerCase();

  document.querySelectorAll(".friend-card").forEach(card => {
  
  const matchSearch = card.dataset.roomName.includes(query) || 
                        card.dataset.roomType.includes(query) || 
                        card.dataset.roomId.includes(query);

    const matchFilter = (activeFilter === "all" || card.dataset.roomType === activeFilter);

    card.style.display = (matchSearch && matchFilter) ? "flex" : "none";
  });
});

