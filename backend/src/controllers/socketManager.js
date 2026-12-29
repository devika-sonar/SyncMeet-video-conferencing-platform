import { Server } from "socket.io";

const ROOM_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const DISALLOWED_ROOM_IDS = new Set([
    "__proto__",
    "constructor",
    "prototype",
    "tostring",
    "valueof",
    "hasownproperty"
]);
const ALLOWED_REACTIONS = new Set(["👍", "👏", "❤️", "😂", "🎉", "😮", "🔥"]);
const MAX_CHAT_HISTORY = 200;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_USERNAME_LENGTH = 50;

export const isValidRoomId = (roomId) => {
    if (typeof roomId !== "string") return false;
    const trimmed = roomId.trim();
    if (!ROOM_ID_REGEX.test(trimmed)) return false;
    if (DISALLOWED_ROOM_IDS.has(trimmed.toLowerCase())) return false;
    return true;
};

const sanitizeText = (value, maxLength, fallback = "") => {
    if (typeof value !== "string") return fallback;
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    return trimmed.slice(0, maxLength);
};

const serializeParticipants = (room) => {
    return Array.from(room.participants.values());
};

export const createRoomManager = () => {
    const rooms = new Map();
    const socketToRoom = new Map();
    const timeOnline = new Map();

    const getOrCreateRoom = (roomId) => {
        let room = rooms.get(roomId);
        if (!room) {
            room = {
                id: roomId,
                participants: new Map(),
                hostId: null,
                locked: false,
                messages: [],
                createdAt: Date.now()
            };
            rooms.set(roomId, room);
        }
        return room;
    };

    const removeSocketFromRoom = (socketId) => {
        const roomId = socketToRoom.get(socketId);
        timeOnline.delete(socketId);

        if (!roomId) {
            return null;
        }

        socketToRoom.delete(socketId);
        const room = rooms.get(roomId);
        if (!room) {
            return null;
        }

        const removedParticipant = room.participants.get(socketId) || null;
        room.participants.delete(socketId);

        if (room.participants.size === 0) {
            // Clear chat history and room metadata as soon as the meeting ends.
            rooms.delete(roomId);
            return {
                roomId,
                roomEmpty: true,
                removedParticipant,
                nextHostId: null,
                participants: []
            };
        }

        let hostChanged = false;
        if (room.hostId === socketId) {
            const firstRemaining = room.participants.keys().next().value || null;
            room.hostId = firstRemaining;
            hostChanged = true;
        }

        return {
            roomId,
            roomEmpty: false,
            removedParticipant,
            hostChanged,
            nextHostId: room.hostId,
            participants: serializeParticipants(room)
        };
    };

    return {
        rooms,
        socketToRoom,
        timeOnline,
        getOrCreateRoom,
        removeSocketFromRoom
    };
};

export const connectToSocket = (server, allowedOrigins = []) => {
    const corsOrigin = allowedOrigins.length > 0 ? allowedOrigins : ["http://localhost:3000"];

    const io = new Server(server, {
        cors: {
            origin: (origin, callback) => {
                if (!origin || corsOrigin.includes("*") || corsOrigin.includes(origin)) {
                    return callback(null, true);
                }
                return callback(new Error("Origin not allowed by CORS"));
            },
            methods: ["GET", "POST"],
            credentials: true
        }
    });

    const store = createRoomManager();

    const leaveCurrentRoom = (socket) => {
        const result = store.removeSocketFromRoom(socket.id);
        if (!result) return;

        socket.leave(result.roomId);

        if (!result.roomEmpty) {
            io.to(result.roomId).emit(
                "user-left",
                socket.id,
                result.nextHostId,
                result.participants
            );
            if (result.hostChanged) {
                io.to(result.roomId).emit("host-changed", result.nextHostId);
            }
        }
    };

    io.on("connection", (socket) => {
        socket.on("join-call", (rawRoomId, meta = {}) => {
            if (!isValidRoomId(rawRoomId)) {
                socket.emit("join-error", {
                    code: "INVALID_ROOM",
                    message: "Invalid room code. Use 1–64 letters, numbers, hyphens, or underscores."
                });
                return;
            }

            const roomId = rawRoomId.trim();

            // Leave any prior room cleanly before joining a new one.
            if (store.socketToRoom.has(socket.id)) {
                leaveCurrentRoom(socket);
            }

            const existingRoom = store.rooms.get(roomId);
            if (existingRoom && existingRoom.locked) {
                socket.emit("join-error", {
                    code: "ROOM_LOCKED",
                    message: "This meeting room is currently locked by the host."
                });
                return;
            }

            const room = store.getOrCreateRoom(roomId);
            const cleanUsername = sanitizeText(meta?.username, MAX_USERNAME_LENGTH, "Guest");
            const participant = {
                socketId: socket.id,
                username: cleanUsername,
                videoOn: Boolean(meta?.videoOn),
                audioOn: Boolean(meta?.audioOn),
                handRaised: false,
                joinedAt: Date.now()
            };

            if (!room.hostId) {
                room.hostId = socket.id;
            }

            room.participants.set(socket.id, participant);
            store.socketToRoom.set(socket.id, roomId);
            store.timeOnline.set(socket.id, Date.now());
            socket.join(roomId);

            const participants = serializeParticipants(room);
            const clientIds = participants.map((p) => p.socketId);

            socket.emit("room-joined", {
                roomId,
                hostId: room.hostId,
                locked: room.locked,
                participants,
                messages: room.messages
            });

            io.to(roomId).emit("user-joined", socket.id, clientIds, participants, room.hostId);
        });

        socket.on("signal", (toId, message) => {
            if (typeof toId !== "string" || typeof message !== "string") return;
            const senderRoomId = store.socketToRoom.get(socket.id);
            const targetRoomId = store.socketToRoom.get(toId);
            if (!senderRoomId || senderRoomId !== targetRoomId) return;
            io.to(toId).emit("signal", socket.id, message);
        });

        socket.on("chat-message", (data, sender) => {
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;

            const room = store.rooms.get(roomId);
            if (!room) return;

            const cleanData = sanitizeText(data, MAX_MESSAGE_LENGTH, "");
            if (!cleanData) return;

            const participant = room.participants.get(socket.id);
            const cleanSender = participant?.username || sanitizeText(sender, MAX_USERNAME_LENGTH, "Guest");
            const timestamp = new Date().toISOString();

            const entry = {
                sender: cleanSender,
                data: cleanData,
                socketId: socket.id,
                timestamp
            };

            room.messages.push(entry);
            if (room.messages.length > MAX_CHAT_HISTORY) {
                room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY);
            }

            io.to(roomId).emit("chat-message", cleanData, cleanSender, socket.id, timestamp);
        });

        socket.on("media-state", (state = {}) => {
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            const participant = room?.participants.get(socket.id);
            if (!participant) return;

            if (typeof state.videoOn === "boolean") participant.videoOn = state.videoOn;
            if (typeof state.audioOn === "boolean") participant.audioOn = state.audioOn;
            if (typeof state.screenSharing === "boolean") participant.screenSharing = state.screenSharing;

            io.to(roomId).emit("participant-updated", participant);
        });

        socket.on("raise-hand", (raised) => {
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            const participant = room?.participants.get(socket.id);
            if (!participant) return;

            participant.handRaised = Boolean(raised);
            io.to(roomId).emit("participant-updated", participant);
            io.to(roomId).emit("hand-raised", {
                socketId: socket.id,
                username: participant.username,
                raised: participant.handRaised
            });
        });

        socket.on("reaction", (emoji) => {
            if (typeof emoji !== "string" || !ALLOWED_REACTIONS.has(emoji)) return;
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            const participant = room?.participants.get(socket.id);
            if (!participant) return;

            io.to(roomId).emit("reaction", {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                socketId: socket.id,
                username: participant.username,
                emoji
            });
        });

        socket.on("host-toggle-lock", () => {
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            if (!room || room.hostId !== socket.id) return;

            room.locked = !room.locked;
            io.to(roomId).emit("room-lock-changed", room.locked);
        });

        socket.on("host-mute-participant", (targetId) => {
            if (typeof targetId !== "string") return;
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            if (!room || room.hostId !== socket.id) return;
            if (!room.participants.has(targetId) || targetId === socket.id) return;

            io.to(targetId).emit("force-mute", { by: room.participants.get(socket.id)?.username || "Host" });
        });

        socket.on("host-remove-participant", (targetId) => {
            if (typeof targetId !== "string") return;
            const roomId = store.socketToRoom.get(socket.id);
            if (!roomId) return;
            const room = store.rooms.get(roomId);
            if (!room || room.hostId !== socket.id) return;
            if (!room.participants.has(targetId) || targetId === socket.id) return;

            const targetSocket = io.sockets.sockets.get(targetId);
            io.to(targetId).emit("removed-by-host", { by: room.participants.get(socket.id)?.username || "Host" });
            if (targetSocket) {
                leaveCurrentRoom(targetSocket);
            } else {
                store.removeSocketFromRoom(targetId);
            }
        });

        socket.on("leave-call", () => {
            leaveCurrentRoom(socket);
        });

        socket.on("disconnect", () => {
            leaveCurrentRoom(socket);
        });
    });

    return io;
};
