import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import io from 'socket.io-client';
import {
    Alert,
    Badge,
    Box,
    Button,
    FormControl,
    IconButton,
    InputLabel,
    MenuItem,
    Select,
    Snackbar,
    Tab,
    Tabs,
    TextField,
    Tooltip,
    Typography
} from '@mui/material';
import CallEndIcon from '@mui/icons-material/CallEnd';
import ChatIcon from '@mui/icons-material/Chat';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DownloadIcon from '@mui/icons-material/Download';
import EmojiEmotionsIcon from '@mui/icons-material/EmojiEmotions';
import HomeIcon from '@mui/icons-material/Home';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import MicIcon from '@mui/icons-material/Mic';
import MicOffIcon from '@mui/icons-material/MicOff';
import PanToolIcon from '@mui/icons-material/PanTool';
import PeopleIcon from '@mui/icons-material/People';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import ScreenShareIcon from '@mui/icons-material/ScreenShare';
import SendIcon from '@mui/icons-material/Send';
import StopScreenShareIcon from '@mui/icons-material/StopScreenShare';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import server, { getIceServers } from '../environment';
import { AuthContext } from '../contexts/AuthContext';
import { formatDuration, getInitials, isValidRoomCode } from '../utils/roomUtils';
import styles from '../styles/videoComponent.module.css';

const REACTIONS = ['👍', '👏', '❤️', '😂', '🎉', '😮', '🔥'];

const createBlackVideoTrack = (width = 640, height = 480) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, width, height);
    }
    const stream = canvas.captureStream(1);
    const track = stream.getVideoTracks()[0];
    track.enabled = false;
    return track;
};

const createSilentAudioTrack = () => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const destination = ctx.createMediaStreamDestination();
    oscillator.connect(destination);
    oscillator.start();
    const track = destination.stream.getAudioTracks()[0];
    track.enabled = false;
    track._audioContext = ctx;
    return track;
};

const stopTrackSafely = (track) => {
    if (!track) return;
    try {
        track.onended = null;
        track.stop();
        if (track._audioContext && track._audioContext.state !== 'closed') {
            track._audioContext.close().catch(() => {});
        }
    } catch {
        // Ignore already-stopped track errors.
    }
};

function StreamVideo({ stream, muted = false, mirrored = false, className }) {
    const ref = useRef(null);

    useEffect(() => {
        if (ref.current && stream && ref.current.srcObject !== stream) {
            ref.current.srcObject = stream;
        }
    }, [stream]);

    return (
        <video
            ref={ref}
            autoPlay
            playsInline
            muted={muted}
            className={`${className} ${mirrored ? styles.videoElementMirrored : ''}`}
        />
    );
}

export default function VideoMeetComponent() {
    const { url: roomIdParam } = useParams();
    const navigate = useNavigate();
    const { userData } = useContext(AuthContext);

    const roomId = useMemo(() => (roomIdParam || '').trim(), [roomIdParam]);
    const validRoom = useMemo(() => isValidRoomCode(roomId), [roomId]);

    // Refs for mutable WebRTC / Socket state
    const socketRef = useRef(null);
    const socketIdRef = useRef('');
    const connectionsRef = useRef(new Map());
    const pendingCandidatesRef = useRef(new Map());
    const localStreamRef = useRef(null);
    const cameraTrackRef = useRef(null);
    const micTrackRef = useRef(null);
    const screenTrackRef = useRef(null);
    const fallbackVideoTrackRef = useRef(null);
    const fallbackAudioTrackRef = useRef(null);
    const chatOpenRef = useRef(false);
    const sideTabRef = useRef('chat');
    const chatEndRef = useRef(null);
    const audioAnalysersRef = useRef(new Map());
    const audioCtxRef = useRef(null);

    // Phase: 'lobby' | 'in-call' | 'left' | 'error'
    const [phase, setPhase] = useState(validRoom ? 'lobby' : 'error');
    const [statusMessage, setStatusMessage] = useState(
        validRoom ? '' : 'Invalid meeting code. Use 1–64 letters, numbers, hyphens, or underscores.'
    );

    // Lobby / Device states
    const [username, setUsername] = useState(userData?.name || userData?.username || '');
    const [usernameError, setUsernameError] = useState('');
    const [videoAvailable, setVideoAvailable] = useState(false);
    const [audioAvailable, setAudioAvailable] = useState(false);
    const [screenAvailable, setScreenAvailable] = useState(false);
    const [videoDevices, setVideoDevices] = useState([]);
    const [audioDevices, setAudioDevices] = useState([]);
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [selectedAudioId, setSelectedAudioId] = useState('');
    const [micLevel, setMicLevel] = useState(0);

    // Active Media states
    const [videoOn, setVideoOn] = useState(false);
    const [audioOn, setAudioOn] = useState(false);
    const [screenOn, setScreenOn] = useState(false);
    const [localPreviewStream, setLocalPreviewStream] = useState(null);

    // Room & Social states
    const [participants, setParticipants] = useState([]);
    const [remoteStreams, setRemoteStreams] = useState([]); // { socketId, stream }
    const [hostId, setHostId] = useState(null);
    const [roomLocked, setRoomLocked] = useState(false);
    const [handRaised, setHandRaised] = useState(false);
    const [pinnedId, setPinnedId] = useState(null);
    const [activeSpeakers, setActiveSpeakers] = useState({});
    const [elapsedSeconds, setElapsedSeconds] = useState(0);

    // Chat / Side panel
    const [sideOpen, setSideOpen] = useState(false);
    const [sideTab, setSideTab] = useState('chat');
    const [messages, setMessages] = useState([]);
    const [draftMessage, setDraftMessage] = useState('');
    const [unreadCount, setUnreadCount] = useState(0);

    // Reactions & Toasts
    const [showReactions, setShowReactions] = useState(false);
    const [floatingReactions, setFloatingReactions] = useState([]);
    const [toast, setToast] = useState({ open: false, text: '', severity: 'info' });

    const showToast = useCallback((text, severity = 'info') => {
        setToast({ open: true, text, severity });
    }, []);

    useEffect(() => {
        chatOpenRef.current = sideOpen;
        sideTabRef.current = sideTab;
    }, [sideOpen, sideTab]);

    useEffect(() => {
        if (userData?.name && !username) {
            setUsername(userData.name);
        }
    }, [userData, username]);

    useEffect(() => {
        if (sideOpen && sideTab === 'chat') {
            chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages, sideOpen, sideTab]);

    const getFallbackVideoTrack = useCallback(() => {
        if (!fallbackVideoTrackRef.current || fallbackVideoTrackRef.current.readyState === 'ended') {
            fallbackVideoTrackRef.current = createBlackVideoTrack();
        }
        return fallbackVideoTrackRef.current;
    }, []);

    const getFallbackAudioTrack = useCallback(() => {
        if (!fallbackAudioTrackRef.current || fallbackAudioTrackRef.current.readyState === 'ended') {
            fallbackAudioTrackRef.current = createSilentAudioTrack();
        }
        return fallbackAudioTrackRef.current;
    }, []);

    const rebuildLocalStream = useCallback(() => {
        const videoTrack = screenTrackRef.current || cameraTrackRef.current || getFallbackVideoTrack();
        const audioTrack = micTrackRef.current || getFallbackAudioTrack();
        const tracks = [];
        if (videoTrack) tracks.push(videoTrack);
        if (audioTrack) tracks.push(audioTrack);
        const stream = new MediaStream(tracks);
        localStreamRef.current = stream;
        setLocalPreviewStream(stream);
        return stream;
    }, [getFallbackAudioTrack, getFallbackVideoTrack]);

    const replaceTrackForAllPeers = useCallback((kind, newTrack) => {
        connectionsRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track && s.track.kind === kind);
            if (sender && newTrack) {
                sender.replaceTrack(newTrack).catch(() => {});
            } else if (!sender && newTrack && localStreamRef.current) {
                try {
                    pc.addTrack(newTrack, localStreamRef.current);
                } catch {
                    // Ignore duplicate track errors.
                }
            }
        });
    }, []);

    const refreshDevices = useCallback(async () => {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cams = devices.filter((d) => d.kind === 'videoinput');
            const mics = devices.filter((d) => d.kind === 'audioinput');
            setVideoDevices(cams);
            setAudioDevices(mics);
            setSelectedVideoId((prev) => prev || cams[0]?.deviceId || '');
            setSelectedAudioId((prev) => prev || mics[0]?.deviceId || '');
        } catch {
            // Device list unavailable.
        }
    }, []);

    const closePeerConnection = useCallback((peerId) => {
        const pc = connectionsRef.current.get(peerId);
        if (pc) {
            pc.onicecandidate = null;
            pc.ontrack = null;
            pc.onconnectionstatechange = null;
            try {
                pc.close();
            } catch {
                // Ignore already-closed peer connection.
            }
            connectionsRef.current.delete(peerId);
        }
        pendingCandidatesRef.current.delete(peerId);

        const analyserEntry = audioAnalysersRef.current.get(peerId);
        if (analyserEntry) {
            try {
                analyserEntry.source.disconnect();
            } catch {
                // Ignore disconnect errors.
            }
            audioAnalysersRef.current.delete(peerId);
        }
    }, []);

    const teardownAll = useCallback(() => {
        if (socketRef.current) {
            try {
                socketRef.current.emit('leave-call');
                socketRef.current.disconnect();
            } catch {
                // Ignore socket cleanup errors.
            }
            socketRef.current = null;
        }

        const peerIds = Array.from(connectionsRef.current.keys());
        peerIds.forEach((id) => closePeerConnection(id));

        stopTrackSafely(screenTrackRef.current);
        screenTrackRef.current = null;
        stopTrackSafely(cameraTrackRef.current);
        cameraTrackRef.current = null;
        stopTrackSafely(micTrackRef.current);
        micTrackRef.current = null;
        stopTrackSafely(fallbackVideoTrackRef.current);
        fallbackVideoTrackRef.current = null;
        stopTrackSafely(fallbackAudioTrackRef.current);
        fallbackAudioTrackRef.current = null;

        audioAnalysersRef.current.forEach((entry) => {
            try {
                entry.source.disconnect();
            } catch {
                // Ignore disconnect error.
            }
        });
        audioAnalysersRef.current.clear();

        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
            audioCtxRef.current.close().catch(() => {});
        }
        audioCtxRef.current = null;

        setRemoteStreams([]);
        setParticipants([]);
        setLocalPreviewStream(null);
        setScreenOn(false);
        setVideoOn(false);
        setAudioOn(false);
        setPinnedId(null);
    }, [closePeerConnection]);

    // Initial permission probe (runs ONCE on mount — fixes infinite re-render bug!)
    useEffect(() => {
        if (!validRoom) return undefined;

        let cancelled = false;
        setScreenAvailable(Boolean(navigator.mediaDevices?.getDisplayMedia));

        const initMedia = async () => {
            let hasVideo = false;
            let hasAudio = false;

            if (navigator.mediaDevices?.getUserMedia) {
                // Probe video and audio independently so one missing device doesn't disable the other.
                try {
                    const vStream = await navigator.mediaDevices.getUserMedia({ video: true });
                    if (cancelled) {
                        vStream.getTracks().forEach(stopTrackSafely);
                        return;
                    }
                    const track = vStream.getVideoTracks()[0];
                    if (track) {
                        cameraTrackRef.current = track;
                        hasVideo = true;
                        const settings = track.getSettings?.();
                        if (settings?.deviceId) setSelectedVideoId(settings.deviceId);
                    }
                } catch {
                    hasVideo = false;
                }

                try {
                    const aStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    if (cancelled) {
                        aStream.getTracks().forEach(stopTrackSafely);
                        return;
                    }
                    const track = aStream.getAudioTracks()[0];
                    if (track) {
                        micTrackRef.current = track;
                        hasAudio = true;
                        const settings = track.getSettings?.();
                        if (settings?.deviceId) setSelectedAudioId(settings.deviceId);
                    }
                } catch {
                    hasAudio = false;
                }
            }

            if (cancelled) return;

            setVideoAvailable(hasVideo);
            setAudioAvailable(hasAudio);
            setVideoOn(hasVideo);
            setAudioOn(hasAudio);
            rebuildLocalStream();
            await refreshDevices();
        };

        initMedia();

        return () => {
            cancelled = true;
            teardownAll();
        };
    }, [validRoom, rebuildLocalStream, refreshDevices, teardownAll]);

    // Call duration timer
    useEffect(() => {
        if (phase !== 'in-call') {
            setElapsedSeconds(0);
            return undefined;
        }
        const timer = setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [phase]);

    // Active speaker & lobby mic level monitoring (Web Audio API)
    const ensureAudioContext = useCallback(() => {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
            audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
        }
        return audioCtxRef.current;
    }, []);

    useEffect(() => {
        if (phase !== 'lobby' && phase !== 'in-call') return undefined;

        const interval = setInterval(() => {
            const ctx = audioCtxRef.current;
            const speakers = {};

            // Local mic level
            if (micTrackRef.current && micTrackRef.current.enabled && micTrackRef.current.readyState === 'live') {
                try {
                    const activeCtx = ensureAudioContext();
                    if (activeCtx) {
                        let entry = audioAnalysersRef.current.get('__local__');
                        if (!entry || entry.trackId !== micTrackRef.current.id) {
                            if (entry) {
                                try { entry.source.disconnect(); } catch {}
                            }
                            const stream = new MediaStream([micTrackRef.current]);
                            const source = activeCtx.createMediaStreamSource(stream);
                            const analyser = activeCtx.createAnalyser();
                            analyser.fftSize = 256;
                            source.connect(analyser);
                            entry = { source, analyser, data: new Uint8Array(analyser.frequencyBinCount), trackId: micTrackRef.current.id };
                            audioAnalysersRef.current.set('__local__', entry);
                        }
                        entry.analyser.getByteFrequencyData(entry.data);
                        const avg = entry.data.reduce((sum, v) => sum + v, 0) / entry.data.length;
                        const level = Math.min(100, Math.round((avg / 70) * 100));
                        setMicLevel(level);
                        if (level > 18) speakers.__local__ = true;
                    }
                } catch {
                    setMicLevel(0);
                }
            } else {
                setMicLevel(0);
            }

            // Remote speaking detection
            if (phase === 'in-call' && ctx && ctx.state === 'running') {
                audioAnalysersRef.current.forEach((entry, id) => {
                    if (id === '__local__') return;
                    entry.analyser.getByteFrequencyData(entry.data);
                    const avg = entry.data.reduce((sum, v) => sum + v, 0) / entry.data.length;
                    if (avg > 16) speakers[id] = true;
                });
            }

            setActiveSpeakers(speakers);
        }, 160);

        return () => clearInterval(interval);
    }, [phase, ensureAudioContext]);

    const attachRemoteAnalyser = useCallback((peerId, stream) => {
        if (!stream || stream.getAudioTracks().length === 0) return;
        try {
            const ctx = ensureAudioContext();
            if (!ctx) return;
            const prev = audioAnalysersRef.current.get(peerId);
            if (prev) {
                try { prev.source.disconnect(); } catch {}
            }
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            audioAnalysersRef.current.set(peerId, {
                source,
                analyser,
                data: new Uint8Array(analyser.frequencyBinCount)
            });
        } catch {
            // Ignore autoplay/AudioContext restrictions.
        }
    }, [ensureAudioContext]);

    // Toggle camera cleanly (no frozen frame for remote peers!)
    const toggleVideo = useCallback(async () => {
        if (videoOn) {
            setVideoOn(false);
            if (cameraTrackRef.current) {
                stopTrackSafely(cameraTrackRef.current);
                cameraTrackRef.current = null;
            }
            if (!screenTrackRef.current) {
                const blackTrack = getFallbackVideoTrack();
                replaceTrackForAllPeers('video', blackTrack);
            }
            rebuildLocalStream();
            socketRef.current?.emit('media-state', { videoOn: false });
            return;
        }

        try {
            const constraints = {
                video: selectedVideoId ? { deviceId: { exact: selectedVideoId } } : true
            };
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            const newTrack = stream.getVideoTracks()[0];
            if (!newTrack) throw new Error('No video track');
            stopTrackSafely(cameraTrackRef.current);
            cameraTrackRef.current = newTrack;
            setVideoAvailable(true);
            setVideoOn(true);
            if (!screenTrackRef.current) {
                replaceTrackForAllPeers('video', newTrack);
            }
            rebuildLocalStream();
            await refreshDevices();
            socketRef.current?.emit('media-state', { videoOn: true });
        } catch {
            showToast('Could not access camera. Check browser permissions.', 'error');
        }
    }, [videoOn, selectedVideoId, getFallbackVideoTrack, replaceTrackForAllPeers, rebuildLocalStream, refreshDevices, showToast]);

    // Toggle microphone cleanly
    const toggleAudio = useCallback(async () => {
        if (audioOn) {
            setAudioOn(false);
            if (micTrackRef.current) {
                micTrackRef.current.enabled = false;
            }
            socketRef.current?.emit('media-state', { audioOn: false });
            return;
        }

        if (micTrackRef.current && micTrackRef.current.readyState === 'live') {
            micTrackRef.current.enabled = true;
            setAudioOn(true);
            socketRef.current?.emit('media-state', { audioOn: true });
            return;
        }

        try {
            const constraints = {
                audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true
            };
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            const newTrack = stream.getAudioTracks()[0];
            if (!newTrack) throw new Error('No audio track');
            stopTrackSafely(micTrackRef.current);
            micTrackRef.current = newTrack;
            setAudioAvailable(true);
            setAudioOn(true);
            replaceTrackForAllPeers('audio', newTrack);
            rebuildLocalStream();
            await refreshDevices();
            socketRef.current?.emit('media-state', { audioOn: true });
        } catch {
            showToast('Could not access microphone. Check browser permissions.', 'error');
        }
    }, [audioOn, selectedAudioId, replaceTrackForAllPeers, rebuildLocalStream, refreshDevices, showToast]);

    // Switch camera/mic device live
    const handleVideoDeviceChange = async (deviceId) => {
        setSelectedVideoId(deviceId);
        if (!videoOn) return;
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } } });
            const newTrack = stream.getVideoTracks()[0];
            if (newTrack) {
                stopTrackSafely(cameraTrackRef.current);
                cameraTrackRef.current = newTrack;
                if (!screenTrackRef.current) {
                    replaceTrackForAllPeers('video', newTrack);
                }
                rebuildLocalStream();
            }
        } catch {
            showToast('Failed to switch camera device.', 'error');
        }
    };

    const handleAudioDeviceChange = async (deviceId) => {
        setSelectedAudioId(deviceId);
        if (!audioOn) return;
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
            const newTrack = stream.getAudioTracks()[0];
            if (newTrack) {
                stopTrackSafely(micTrackRef.current);
                micTrackRef.current = newTrack;
                replaceTrackForAllPeers('audio', newTrack);
                rebuildLocalStream();
            }
        } catch {
            showToast('Failed to switch microphone device.', 'error');
        }
    };

    // Stop screen sharing reliably (button OR browser native stop bar)
    const stopScreenShare = useCallback(() => {
        if (!screenTrackRef.current) {
            setScreenOn(false);
            return;
        }
        stopTrackSafely(screenTrackRef.current);
        screenTrackRef.current = null;
        setScreenOn(false);

        const restoreTrack = cameraTrackRef.current && cameraTrackRef.current.readyState === 'live'
            ? cameraTrackRef.current
            : getFallbackVideoTrack();
        replaceTrackForAllPeers('video', restoreTrack);
        rebuildLocalStream();
        socketRef.current?.emit('media-state', { screenSharing: false });
    }, [getFallbackVideoTrack, replaceTrackForAllPeers, rebuildLocalStream]);

    const toggleScreenShare = useCallback(async () => {
        if (screenOn) {
            stopScreenShare();
            return;
        }
        if (!navigator.mediaDevices?.getDisplayMedia) {
            showToast('Screen sharing is not supported in this browser.', 'warning');
            return;
        }
        try {
            const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            const displayTrack = displayStream.getVideoTracks()[0];
            if (!displayTrack) return;
            displayTrack.onended = () => {
                stopScreenShare();
            };
            screenTrackRef.current = displayTrack;
            setScreenOn(true);
            replaceTrackForAllPeers('video', displayTrack);
            rebuildLocalStream();
            socketRef.current?.emit('media-state', { screenSharing: true });
        } catch {
            // User cancelled screen picker.
        }
    }, [screenOn, stopScreenShare, replaceTrackForAllPeers, rebuildLocalStream, showToast]);

    // Create / reuse peer connection (NEVER recreates existing connections or self!)
    const getOrCreatePeerConnection = useCallback((peerId) => {
        if (!peerId || peerId === socketIdRef.current) return null;

        const existing = connectionsRef.current.get(peerId);
        if (existing) return existing;

        const pc = new RTCPeerConnection(getIceServers());

        const localStream = localStreamRef.current || rebuildLocalStream();
        localStream.getTracks().forEach((track) => {
            pc.addTrack(track, localStream);
        });

        pc.onicecandidate = (event) => {
            if (event.candidate && socketRef.current) {
                socketRef.current.emit('signal', peerId, JSON.stringify({ ice: event.candidate }));
            }
        };

        pc.ontrack = (event) => {
            const [remoteStream] = event.streams;
            if (!remoteStream) return;

            attachRemoteAnalyser(peerId, remoteStream);
            setRemoteStreams((prev) => {
                const exists = prev.some((item) => item.socketId === peerId);
                if (exists) {
                    return prev.map((item) => (item.socketId === peerId ? { ...item, stream: remoteStream } : item));
                }
                return [...prev, { socketId: peerId, stream: remoteStream }];
            });
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed') {
                pc.restartIce?.();
            }
        };

        connectionsRef.current.set(peerId, pc);
        return pc;
    }, [rebuildLocalStream, attachRemoteAnalyser]);

    const flushPendingCandidates = useCallback(async (peerId, pc) => {
        const queued = pendingCandidatesRef.current.get(peerId);
        if (!queued || queued.length === 0) return;
        pendingCandidatesRef.current.delete(peerId);
        for (const candidate of queued) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
                // Ignore stale ICE candidates.
            }
        }
    }, []);

    const handleSignalMessage = useCallback(async (fromId, rawMessage) => {
        if (!fromId || fromId === socketIdRef.current) return;
        let signal;
        try {
            signal = JSON.parse(rawMessage);
        } catch {
            return;
        }

        const pc = getOrCreatePeerConnection(fromId);
        if (!pc) return;

        try {
            if (signal.sdp) {
                await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
                await flushPendingCandidates(fromId, pc);

                if (signal.sdp.type === 'offer') {
                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);
                    socketRef.current?.emit('signal', fromId, JSON.stringify({ sdp: pc.localDescription }));
                }
            }

            if (signal.ice) {
                if (pc.remoteDescription && pc.remoteDescription.type) {
                    await pc.addIceCandidate(new RTCIceCandidate(signal.ice));
                } else {
                    const queued = pendingCandidatesRef.current.get(fromId) || [];
                    queued.push(signal.ice);
                    pendingCandidatesRef.current.set(fromId, queued);
                }
            }
        } catch (err) {
            console.error('WebRTC signaling error:', err);
        }
    }, [getOrCreatePeerConnection, flushPendingCandidates]);

    const connectToCall = useCallback(() => {
        const cleanName = username.trim();
        if (!cleanName) {
            setUsernameError('Please enter your display name before joining.');
            return;
        }
        setUsernameError('');
        ensureAudioContext();

        const socket = io(server, {
            transports: ['websocket', 'polling'],
            reconnectionAttempts: 5
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            socketIdRef.current = socket.id;
            socket.emit('join-call', roomId, {
                username: cleanName,
                videoOn,
                audioOn
            });
        });

        socket.on('connect_error', () => {
            showToast('Unable to connect to meeting server.', 'error');
        });

        socket.on('join-error', (payload) => {
            setStatusMessage(payload?.message || 'Could not join this meeting room.');
            setPhase('error');
            socket.disconnect();
        });

        socket.on('room-joined', (data) => {
            setHostId(data.hostId || null);
            setRoomLocked(Boolean(data.locked));
            setParticipants(Array.isArray(data.participants) ? data.participants : []);
            setMessages(Array.isArray(data.messages) ? data.messages : []);
            setUnreadCount(0);
            setPhase('in-call');
        });

        socket.on('signal', handleSignalMessage);

        socket.on('user-joined', async (joinedId, clientIds = [], updatedParticipants = [], nextHostId) => {
            if (Array.isArray(updatedParticipants)) {
                setParticipants(updatedParticipants);
            }
            if (nextHostId !== undefined) setHostId(nextHostId);

            // Create peer connections ONLY for new remote IDs (never recreate existing or self!)
            clientIds.forEach((clientId) => {
                if (clientId !== socketIdRef.current && !connectionsRef.current.has(clientId)) {
                    getOrCreatePeerConnection(clientId);
                }
            });

            // Only the newly joined participant sends offers to existing peers (avoids offer glare).
            if (joinedId === socketIdRef.current) {
                for (const peerId of clientIds) {
                    if (peerId === socketIdRef.current) continue;
                    const pc = getOrCreatePeerConnection(peerId);
                    if (!pc) continue;
                    try {
                        const offer = await pc.createOffer();
                        await pc.setLocalDescription(offer);
                        socket.emit('signal', peerId, JSON.stringify({ sdp: pc.localDescription }));
                    } catch (err) {
                        console.error('Offer error:', err);
                    }
                }
            } else {
                const joinedUser = updatedParticipants.find((p) => p.socketId === joinedId);
                if (joinedUser) {
                    showToast(`${joinedUser.username} joined the meeting`, 'info');
                }
            }
        });

        socket.on('user-left', (leftId, nextHostId, updatedParticipants) => {
            closePeerConnection(leftId);
            setRemoteStreams((prev) => prev.filter((item) => item.socketId !== leftId));
            setPinnedId((prev) => (prev === leftId ? null : prev));
            if (Array.isArray(updatedParticipants)) {
                setParticipants(updatedParticipants);
            }
            if (nextHostId !== undefined) {
                setHostId(nextHostId);
            }
        });

        socket.on('host-changed', (nextHostId) => {
            setHostId(nextHostId);
            if (nextHostId === socketIdRef.current) {
                showToast('You are now the host of this meeting.', 'info');
            }
        });

        socket.on('participant-updated', (updated) => {
            if (!updated?.socketId) return;
            setParticipants((prev) =>
                prev.map((p) => (p.socketId === updated.socketId ? { ...p, ...updated } : p))
            );
        });

        socket.on('hand-raised', ({ socketId: raiserId, username: raiserName, raised }) => {
            if (raiserId !== socketIdRef.current && raised) {
                showToast(`${raiserName} raised their hand ✋`, 'warning');
            }
        });

        socket.on('reaction', (payload) => {
            if (!payload?.emoji) return;
            const leftPct = 15 + Math.floor(Math.random() * 70);
            const reaction = { ...payload, leftPct };
            setFloatingReactions((prev) => [...prev.slice(-15), reaction]);
            setTimeout(() => {
                setFloatingReactions((prev) => prev.filter((r) => r.id !== reaction.id));
            }, 2700);
        });

        socket.on('room-lock-changed', (locked) => {
            setRoomLocked(Boolean(locked));
            showToast(locked ? 'Host locked this meeting room.' : 'Host unlocked this meeting room.', 'info');
        });

        socket.on('force-mute', ({ by }) => {
            if (micTrackRef.current) {
                micTrackRef.current.enabled = false;
            }
            setAudioOn(false);
            socket.emit('media-state', { audioOn: false });
            showToast(`You were muted by ${by || 'the host'}.`, 'warning');
        });

        socket.on('removed-by-host', ({ by }) => {
            teardownAll();
            setStatusMessage(`You were removed from the meeting by ${by || 'the host'}.`);
            setPhase('left');
        });

        socket.on('chat-message', (data, sender, senderSocketId, timestamp) => {
            setMessages((prev) => [
                ...prev,
                {
                    data,
                    sender,
                    socketId: senderSocketId,
                    timestamp: timestamp || new Date().toISOString()
                }
            ]);

            if (senderSocketId !== socketIdRef.current && !(chatOpenRef.current && sideTabRef.current === 'chat')) {
                setUnreadCount((prev) => prev + 1);
            }
        });
    }, [username, ensureAudioContext, roomId, videoOn, audioOn, handleSignalMessage, getOrCreatePeerConnection, closePeerConnection, teardownAll, showToast]);

    const handleLeaveCall = useCallback(() => {
        teardownAll();
        setStatusMessage('You left the meeting.');
        setPhase('left');
    }, [teardownAll]);

    const handleOpenChat = useCallback(() => {
        if (sideOpen && sideTab === 'chat') {
            setSideOpen(false);
            return;
        }
        setSideOpen(true);
        setSideTab('chat');
        setUnreadCount(0);
    }, [sideOpen, sideTab]);

    const handleOpenPeople = useCallback(() => {
        if (sideOpen && sideTab === 'people') {
            setSideOpen(false);
            return;
        }
        setSideOpen(true);
        setSideTab('people');
    }, [sideOpen, sideTab]);

    const handleToggleHand = useCallback(() => {
        const next = !handRaised;
        setHandRaised(next);
        socketRef.current?.emit('raise-hand', next);
    }, [handRaised]);

    const handleSendReaction = useCallback((emoji) => {
        socketRef.current?.emit('reaction', emoji);
        setShowReactions(false);
    }, []);

    const handleSendMessage = (event) => {
        event.preventDefault();
        const trimmed = draftMessage.trim();
        if (!trimmed || !socketRef.current) return;
        socketRef.current.emit('chat-message', trimmed, username.trim() || 'Guest');
        setDraftMessage('');
    };

    const handleDownloadTranscript = () => {
        if (messages.length === 0) {
            showToast('No chat messages to export yet.', 'info');
            return;
        }
        const lines = [
            `SyncMeet Chat Transcript — Room: ${roomId}`,
            `Exported: ${new Date().toLocaleString()}`,
            '----------------------------------------',
            ...messages.map((m) => {
                const time = m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : '';
                return `[${time}] ${m.sender}: ${m.data}`;
            })
        ];
        const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `syncmeet-${roomId}-transcript.txt`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const handleCopyInvite = async () => {
        const link = `${window.location.origin}/${roomId}`;
        try {
            await navigator.clipboard.writeText(link);
            showToast('Invite link copied!', 'success');
        } catch {
            showToast(`Share: ${link}`, 'info');
        }
    };

    const handleHostToggleLock = () => {
        socketRef.current?.emit('host-toggle-lock');
    };

    const handleHostMute = (targetId) => {
        socketRef.current?.emit('host-mute-participant', targetId);
    };

    const handleHostRemove = (targetId) => {
        socketRef.current?.emit('host-remove-participant', targetId);
    };

    // Keyboard shortcuts during an active call (M / V / H / C)
    useEffect(() => {
        if (phase !== 'in-call') return undefined;

        const onKeyDown = (event) => {
            const tag = event.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
            if (event.metaKey || event.ctrlKey || event.altKey) return;

            const key = event.key.toLowerCase();
            if (key === 'm') {
                toggleAudio();
            } else if (key === 'v') {
                toggleVideo();
            } else if (key === 'h') {
                handleToggleHand();
            } else if (key === 'c') {
                handleOpenChat();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [phase, toggleAudio, toggleVideo, handleToggleHand, handleOpenChat]);

    const isHost = Boolean(hostId && hostId === socketIdRef.current);

    const tiles = useMemo(() => {
        const participantMap = new Map(participants.map((p) => [p.socketId, p]));
        const localTile = {
            socketId: '__local__',
            peerSocketId: socketIdRef.current,
            name: `${username.trim() || 'You'} (You)`,
            initials: getInitials(username),
            stream: localPreviewStream,
            isLocal: true,
            isHost,
            videoOn: videoOn || screenOn,
            audioOn,
            screenSharing: screenOn,
            handRaised,
            speaking: Boolean(activeSpeakers.__local__)
        };

        const remoteTiles = remoteStreams.map((item) => {
            const meta = participantMap.get(item.socketId);
            const displayName = meta?.username || 'Participant';
            return {
                socketId: item.socketId,
                peerSocketId: item.socketId,
                name: displayName,
                initials: getInitials(displayName),
                stream: item.stream,
                isLocal: false,
                isHost: Boolean(hostId && hostId === item.socketId),
                videoOn: meta ? meta.videoOn !== false || meta.screenSharing : true,
                audioOn: meta ? meta.audioOn !== false : true,
                screenSharing: Boolean(meta?.screenSharing),
                handRaised: Boolean(meta?.handRaised),
                speaking: Boolean(activeSpeakers[item.socketId])
            };
        });

        return [localTile, ...remoteTiles];
    }, [participants, remoteStreams, localPreviewStream, username, isHost, videoOn, audioOn, screenOn, handRaised, hostId, activeSpeakers]);

    const pinnedTile = useMemo(() => tiles.find((t) => t.socketId === pinnedId) || null, [tiles, pinnedId]);
    const gridClass = tiles.length <= 1 ? styles.grid1 : tiles.length === 2 ? styles.grid2 : tiles.length <= 4 ? styles.grid34 : styles.gridMany;

    const renderTile = (tile) => (
        <div
            key={tile.socketId}
            className={`${styles.videoTile} ${tile.speaking ? styles.videoTileSpeaking : ''}`}
        >
            <StreamVideo
                stream={tile.stream}
                muted={tile.isLocal}
                mirrored={tile.isLocal && !tile.screenSharing}
                className={styles.videoElement}
            />

            {!tile.videoOn && (
                <div className={styles.tileAvatarOverlay}>
                    <div className={styles.tileAvatarCircle}>{tile.initials}</div>
                </div>
            )}

            <div className={styles.tileTopBadges}>
                <div>
                    {tile.handRaised && (
                        <span className={styles.handBadge}>
                            <PanToolIcon sx={{ fontSize: 13 }} /> Hand Raised
                        </span>
                    )}
                </div>
                <div className={styles.tileTopActions}>
                    <Tooltip title={pinnedId === tile.socketId ? 'Unpin' : 'Pin tile'}>
                        <IconButton
                            size="small"
                            onClick={() => setPinnedId((prev) => (prev === tile.socketId ? null : tile.socketId))}
                            sx={{ bgcolor: 'rgba(7,11,22,0.68)', color: '#fff' }}
                        >
                            {pinnedId === tile.socketId ? <PushPinIcon fontSize="small" /> : <PushPinOutlinedIcon fontSize="small" />}
                        </IconButton>
                    </Tooltip>
                </div>
            </div>

            <div className={styles.tileFooter}>
                <span className={styles.nameTag}>
                    {!tile.audioOn && <MicOffIcon sx={{ fontSize: 14, color: '#f87171' }} />}
                    {tile.name}
                    {tile.isHost && <span className={styles.hostTag}>• Host</span>}
                </span>
            </div>
        </div>
    );

    // Post-call / error screens
    if (phase === 'left' || phase === 'error') {
        return (
            <div className={styles.statusCenter}>
                <div className={styles.statusCard}>
                    <Typography variant="h5" fontWeight={600} sx={{ mb: 1 }}>
                        {phase === 'error' ? 'Unable to join room' : 'You left the meeting'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                        {statusMessage}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'center', flexWrap: 'wrap' }}>
                        {validRoom && (
                            <Button
                                variant="contained"
                                onClick={() => window.location.reload()}
                            >
                                Rejoin Meeting
                            </Button>
                        )}
                        <Button
                            variant="outlined"
                            color="inherit"
                            startIcon={<HomeIcon />}
                            onClick={() => navigate(localStorage.getItem('token') ? '/home' : '/')}
                        >
                            Back to Home
                        </Button>
                    </Box>
                </div>
            </div>
        );
    }

    // Green-Room Lobby
    if (phase === 'lobby') {
        return (
            <div className={styles.lobbyPage}>
                <header className={styles.lobbyHeader}>
                    <div className="navBrand" onClick={() => navigate(localStorage.getItem('token') ? '/home' : '/')}>
                        <h2>SyncMeet</h2>
                    </div>
                    <Button
                        size="small"
                        variant="outlined"
                        color="inherit"
                        startIcon={<ContentCopyIcon />}
                        onClick={handleCopyInvite}
                    >
                        Copy Invite Link
                    </Button>
                </header>

                <main className={styles.lobbyGrid}>
                    <div className={styles.previewStage}>
                        <StreamVideo
                            stream={localPreviewStream}
                            muted
                            mirrored
                            className={styles.previewVideo}
                        />

                        {!videoOn && (
                            <div className={styles.previewFallback}>
                                <div className={styles.avatarCircleLarge}>{getInitials(username)}</div>
                                <Typography variant="body2">Camera is off</Typography>
                            </div>
                        )}

                        <div className={styles.micMeterWrap}>
                            {audioOn ? <MicIcon sx={{ fontSize: 16, color: '#22c55e' }} /> : <MicOffIcon sx={{ fontSize: 16, color: '#f87171' }} />}
                            <div className={styles.micMeterBar}>
                                <div className={styles.micMeterFill} style={{ width: `${audioOn ? micLevel : 0}%` }} />
                            </div>
                        </div>

                        <div className={styles.previewOverlayControls}>
                            <Tooltip title={audioOn ? 'Mute mic' : 'Turn mic on'}>
                                <IconButton
                                    onClick={toggleAudio}
                                    className={audioOn ? styles.ctrlBtn : `${styles.ctrlBtn} ${styles.ctrlBtnDanger}`}
                                >
                                    {audioOn ? <MicIcon /> : <MicOffIcon />}
                                </IconButton>
                            </Tooltip>
                            <Tooltip title={videoOn ? 'Turn camera off' : 'Turn camera on'}>
                                <IconButton
                                    onClick={toggleVideo}
                                    className={videoOn ? styles.ctrlBtn : `${styles.ctrlBtn} ${styles.ctrlBtnDanger}`}
                                >
                                    {videoOn ? <VideocamIcon /> : <VideocamOffIcon />}
                                </IconButton>
                            </Tooltip>
                        </div>
                    </div>

                    <div className={styles.lobbyCard}>
                        <div>
                            <Typography variant="body2" color="text.secondary">
                                Ready to join?
                            </Typography>
                            <Typography variant="h6" fontWeight={600}>
                                Room: {roomId}
                            </Typography>
                        </div>

                        <TextField
                            fullWidth
                            label="Display name"
                            value={username}
                            onChange={(e) => {
                                setUsername(e.target.value);
                                if (usernameError) setUsernameError('');
                            }}
                            error={Boolean(usernameError)}
                            helperText={usernameError}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') connectToCall();
                            }}
                        />

                        {videoDevices.length > 0 && (
                            <FormControl fullWidth size="small">
                                <InputLabel id="camera-select-label">Camera</InputLabel>
                                <Select
                                    labelId="camera-select-label"
                                    value={selectedVideoId}
                                    label="Camera"
                                    onChange={(e) => handleVideoDeviceChange(e.target.value)}
                                >
                                    {videoDevices.map((dev, i) => (
                                        <MenuItem key={dev.deviceId || i} value={dev.deviceId}>
                                            {dev.label || `Camera ${i + 1}`}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        )}

                        {audioDevices.length > 0 && (
                            <FormControl fullWidth size="small">
                                <InputLabel id="mic-select-label">Microphone</InputLabel>
                                <Select
                                    labelId="mic-select-label"
                                    value={selectedAudioId}
                                    label="Microphone"
                                    onChange={(e) => handleAudioDeviceChange(e.target.value)}
                                >
                                    {audioDevices.map((dev, i) => (
                                        <MenuItem key={dev.deviceId || i} value={dev.deviceId}>
                                            {dev.label || `Microphone ${i + 1}`}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        )}

                        {!videoAvailable && !audioAvailable && (
                            <Alert severity="info">
                                No camera or microphone detected — you can still join to watch and chat.
                            </Alert>
                        )}

                        <Button
                            variant="contained"
                            size="large"
                            fullWidth
                            onClick={connectToCall}
                            sx={{ py: 1.35 }}
                        >
                            Join Meeting
                        </Button>
                    </div>
                </main>

                <Snackbar
                    open={toast.open}
                    autoHideDuration={3000}
                    onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                >
                    <Alert severity={toast.severity} variant="filled" onClose={() => setToast((prev) => ({ ...prev, open: false }))}>
                        {toast.text}
                    </Alert>
                </Snackbar>
            </div>
        );
    }

    // Active In-Call Stage
    return (
        <div className={styles.meetRoot}>
            <header className={styles.topBar}>
                <div className={styles.topBarLeft}>
                    <Typography variant="subtitle1" fontWeight={600} sx={{ color: '#e8eaed' }}>
                        SyncMeet
                    </Typography>
                    <span className={styles.roomPill}>
                        {roomLocked && <LockIcon sx={{ fontSize: 15, color: '#fbbf24' }} />}
                        {roomId}
                    </span>
                    <span className={styles.timerPill}>{formatDuration(elapsedSeconds)}</span>
                </div>

                <div className={styles.topBarRight}>
                    <Tooltip title="Copy invite link">
                        <Button
                            size="small"
                            variant="outlined"
                            sx={{ color: '#e8eaed', borderColor: '#5f6368' }}
                            startIcon={<ContentCopyIcon />}
                            onClick={handleCopyInvite}
                        >
                            Invite
                        </Button>
                    </Tooltip>
                    {isHost && (
                        <Tooltip title={roomLocked ? 'Unlock room' : 'Lock room'}>
                            <IconButton
                                size="small"
                                onClick={handleHostToggleLock}
                                sx={{ color: roomLocked ? '#fbbf24' : '#e2e8f0', border: '1px solid rgba(148,163,184,0.25)' }}
                            >
                                {roomLocked ? <LockIcon fontSize="small" /> : <LockOpenIcon fontSize="small" />}
                            </IconButton>
                        </Tooltip>
                    )}
                </div>
            </header>

            <div className={styles.stageBody}>
                <div className={styles.videoArea}>
                    {pinnedTile ? (
                        <div className={styles.spotlightLayout}>
                            <div className={styles.spotlightMain}>{renderTile(pinnedTile)}</div>
                            {tiles.length > 1 && (
                                <div className={styles.spotlightStrip}>
                                    {tiles.filter((t) => t.socketId !== pinnedTile.socketId).map(renderTile)}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className={`${styles.videoGrid} ${gridClass}`}>
                            {tiles.map(renderTile)}
                        </div>
                    )}

                    {/* Floating emoji reactions */}
                    <div className={styles.reactionsLayer}>
                        {floatingReactions.map((r) => (
                            <div key={r.id} className={styles.floatingReaction} style={{ left: `${r.leftPct}%` }}>
                                <span className={styles.floatingEmoji}>{r.emoji}</span>
                                <span className={styles.floatingSender}>{r.username}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {sideOpen && (
                    <aside className={styles.sidePanel}>
                        <div className={styles.sidePanelHeader}>
                            <Tabs
                                value={sideTab}
                                onChange={(e, val) => {
                                    setSideTab(val);
                                    if (val === 'chat') setUnreadCount(0);
                                }}
                                textColor="primary"
                                indicatorColor="primary"
                            >
                                <Tab label="Chat" value="chat" />
                                <Tab label={`People (${participants.length || tiles.length})`} value="people" />
                            </Tabs>
                            <IconButton size="small" color="inherit" onClick={() => setSideOpen(false)}>
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </div>

                        {sideTab === 'chat' ? (
                            <>
                                <Box sx={{ px: 1.5, pt: 1, display: 'flex', justifyContent: 'flex-end' }}>
                                    <Button
                                        size="small"
                                        startIcon={<DownloadIcon />}
                                        onClick={handleDownloadTranscript}
                                        disabled={messages.length === 0}
                                    >
                                        Export .txt
                                    </Button>
                                </Box>
                                <div className={styles.chatMessages}>
                                    {messages.length === 0 ? (
                                        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: 4 }}>
                                            No messages yet. Say hello!
                                        </Typography>
                                    ) : (
                                        messages.map((item, idx) => {
                                            const isSelf = item.socketId === socketIdRef.current;
                                            const timeLabel = item.timestamp
                                                ? new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                                : '';
                                            return (
                                                <div
                                                    key={`${item.timestamp || idx}-${idx}`}
                                                    className={`${styles.chatBubble} ${isSelf ? styles.chatBubbleSelf : ''}`}
                                                >
                                                    <div className={styles.chatBubbleMeta}>
                                                        <span className={styles.chatBubbleSender}>{isSelf ? 'You' : item.sender}</span>
                                                        <span>{timeLabel}</span>
                                                    </div>
                                                    <Typography variant="body2" sx={{ color: '#202124' }}>{item.data}</Typography>
                                                </div>
                                            );
                                        })
                                    )}
                                    <div ref={chatEndRef} />
                                </div>
                                <form className={styles.chatComposer} onSubmit={handleSendMessage}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        placeholder="Send a message..."
                                        value={draftMessage}
                                        onChange={(e) => setDraftMessage(e.target.value)}
                                        inputProps={{ maxLength: 1000 }}
                                    />
                                    <IconButton type="submit" color="primary" disabled={!draftMessage.trim()}>
                                        <SendIcon />
                                    </IconButton>
                                </form>
                            </>
                        ) : (
                            <div className={styles.participantsList}>
                                {participants.map((person) => {
                                    const isSelf = person.socketId === socketIdRef.current;
                                    const isPersonHost = person.socketId === hostId;
                                    return (
                                        <div key={person.socketId} className={styles.participantRow}>
                                            <div className={styles.participantMeta}>
                                                <div className={styles.participantAvatarSm}>
                                                    {getInitials(person.username)}
                                                </div>
                                                <div style={{ minWidth: 0 }}>
                                                    <Typography variant="body2" fontWeight={600} noWrap>
                                                        {person.username} {isSelf ? '(You)' : ''}
                                                    </Typography>
                                                    <Typography variant="caption" color="text.secondary">
                                                        {isPersonHost ? 'Host' : 'Participant'}
                                                        {person.handRaised ? ' • ✋ Hand raised' : ''}
                                                    </Typography>
                                                </div>
                                            </div>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}>
                                                {person.audioOn ? (
                                                    <MicIcon sx={{ fontSize: 16, color: '#22c55e' }} />
                                                ) : (
                                                    <MicOffIcon sx={{ fontSize: 16, color: '#f87171' }} />
                                                )}
                                                {isHost && !isSelf && (
                                                    <>
                                                        <Tooltip title="Mute participant">
                                                            <IconButton size="small" color="inherit" onClick={() => handleHostMute(person.socketId)}>
                                                                <VolumeOffIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                        <Tooltip title="Remove participant">
                                                            <IconButton size="small" color="error" onClick={() => handleHostRemove(person.socketId)}>
                                                                <PersonRemoveIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </>
                                                )}
                                            </Box>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </aside>
                )}
            </div>

            {showReactions && (
                <div className={styles.reactionPickerBar}>
                    {REACTIONS.map((emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            className={styles.reactionPickBtn}
                            onClick={() => handleSendReaction(emoji)}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}

            <footer className={styles.controlBar}>
                <Tooltip title={`${audioOn ? 'Mute' : 'Unmute'} (M)`}>
                    <IconButton
                        onClick={toggleAudio}
                        className={audioOn ? styles.ctrlBtn : `${styles.ctrlBtn} ${styles.ctrlBtnDanger}`}
                    >
                        {audioOn ? <MicIcon /> : <MicOffIcon />}
                    </IconButton>
                </Tooltip>

                <Tooltip title={`${videoOn ? 'Turn camera off' : 'Turn camera on'} (V)`}>
                    <IconButton
                        onClick={toggleVideo}
                        className={videoOn ? styles.ctrlBtn : `${styles.ctrlBtn} ${styles.ctrlBtnDanger}`}
                    >
                        {videoOn ? <VideocamIcon /> : <VideocamOffIcon />}
                    </IconButton>
                </Tooltip>

                {screenAvailable && (
                    <Tooltip title={screenOn ? 'Stop sharing' : 'Share screen'}>
                        <IconButton
                            onClick={toggleScreenShare}
                            className={screenOn ? `${styles.ctrlBtn} ${styles.ctrlBtnActive}` : styles.ctrlBtn}
                        >
                            {screenOn ? <StopScreenShareIcon /> : <ScreenShareIcon />}
                        </IconButton>
                    </Tooltip>
                )}

                <Tooltip title="Raise hand (H)">
                    <IconButton
                        onClick={handleToggleHand}
                        className={handRaised ? `${styles.ctrlBtn} ${styles.ctrlBtnWarn}` : styles.ctrlBtn}
                    >
                        <PanToolIcon />
                    </IconButton>
                </Tooltip>

                <Tooltip title="Reactions">
                    <IconButton
                        onClick={() => setShowReactions((prev) => !prev)}
                        className={showReactions ? `${styles.ctrlBtn} ${styles.ctrlBtnActive}` : styles.ctrlBtn}
                    >
                        <EmojiEmotionsIcon />
                    </IconButton>
                </Tooltip>

                <Tooltip title="Participants">
                    <Badge badgeContent={participants.length || tiles.length} color="primary">
                        <IconButton
                            onClick={handleOpenPeople}
                            className={sideOpen && sideTab === 'people' ? `${styles.ctrlBtn} ${styles.ctrlBtnActive}` : styles.ctrlBtn}
                        >
                            <PeopleIcon />
                        </IconButton>
                    </Badge>
                </Tooltip>

                <Tooltip title="Chat (C)">
                    <Badge badgeContent={unreadCount} max={99} color="secondary">
                        <IconButton
                            onClick={handleOpenChat}
                            className={sideOpen && sideTab === 'chat' ? `${styles.ctrlBtn} ${styles.ctrlBtnActive}` : styles.ctrlBtn}
                        >
                            <ChatIcon />
                        </IconButton>
                    </Badge>
                </Tooltip>

                <Tooltip title="Leave meeting">
                    <IconButton
                        onClick={handleLeaveCall}
                        className={`${styles.ctrlBtn} ${styles.ctrlBtnDanger}`}
                        sx={{ ml: 1, width: '58px !important', borderRadius: '999px !important' }}
                    >
                        <CallEndIcon />
                    </IconButton>
                </Tooltip>
            </footer>

            <Snackbar
                open={toast.open}
                autoHideDuration={3200}
                onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
            >
                <Alert
                    severity={toast.severity}
                    variant="filled"
                    onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                >
                    {toast.text}
                </Alert>
            </Snackbar>
        </div>
    );
}
