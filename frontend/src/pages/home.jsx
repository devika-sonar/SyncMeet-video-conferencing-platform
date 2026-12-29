import React, { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Divider,
    Snackbar,
    TextField,
    Typography
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import LogoutIcon from '@mui/icons-material/Logout';
import RestoreIcon from '@mui/icons-material/Restore';
import VideoCallIcon from '@mui/icons-material/VideoCall';
import InputAdornment from '@mui/material/InputAdornment';
import withAuth from '../utils/withAuth';
import '../App.css';
import { AuthContext } from '../contexts/AuthContext';
import { extractErrorMessage, generateRoomCode, isValidRoomCode } from '../utils/roomUtils';

function HomeComponent() {
    const navigate = useNavigate();
    const [meetingCode, setMeetingCode] = useState('');
    const [error, setError] = useState('');
    const [toast, setToast] = useState({ open: false, text: '', severity: 'success' });
    const [joining, setJoining] = useState(false);

    const { userData, addToUserHistory, handleLogout } = useContext(AuthContext);

    const enterRoom = async (rawCode) => {
        const cleanCode = rawCode.trim();
        if (!isValidRoomCode(cleanCode)) {
            setError('Enter a valid meeting code (letters, numbers, hyphens, or underscores).');
            return;
        }

        setError('');
        setJoining(true);
        try {
            await addToUserHistory(cleanCode);
        } catch (err) {
            setToast({
                open: true,
                text: `Joining room (history not saved: ${extractErrorMessage(err, 'server error')})`,
                severity: 'warning'
            });
        } finally {
            setJoining(false);
        }
        navigate(`/${cleanCode}`);
    };

    const handleNewMeeting = () => {
        enterRoom(generateRoomCode());
    };

    const handleCopyInvite = async () => {
        const code = meetingCode.trim() || generateRoomCode();
        if (!meetingCode.trim()) setMeetingCode(code);
        const link = `${window.location.origin}/${code}`;
        try {
            await navigator.clipboard.writeText(link);
            setToast({ open: true, text: 'Invite link copied to clipboard.', severity: 'success' });
        } catch {
            setToast({ open: true, text: `Share this link: ${link}`, severity: 'info' });
        }
    };

    return (
        <div className="appPage">
            <header className="navBar">
                <div className="navBrand" onClick={() => navigate('/')}>
                    <h2>SyncMeet</h2>
                </div>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Button
                        color="inherit"
                        startIcon={<RestoreIcon />}
                        onClick={() => navigate('/history')}
                        sx={{ color: '#5f6368' }}
                    >
                        History
                    </Button>
                    <Button
                        variant="outlined"
                        color="inherit"
                        size="small"
                        startIcon={<LogoutIcon />}
                        onClick={handleLogout}
                        sx={{ borderColor: '#dadce0', color: '#3c4043' }}
                    >
                        Logout
                    </Button>
                </Box>
            </header>

            <main className="meetContainer">
                <section className="leftPanel">
                    <Box>
                        {userData?.name && (
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                Welcome back, {userData.name}
                            </Typography>
                        )}
                        <h2>Video calls and meetings for everyone</h2>
                        <Typography
                            variant="body1"
                            color="text.secondary"
                            sx={{ mt: 1.5, maxWidth: 460, lineHeight: 1.6 }}
                        >
                            Connect, collaborate, and share your screen from any browser — no downloads needed.
                        </Typography>
                    </Box>

                    <Box sx={{ mt: 1 }}>
                        <Box
                            component="form"
                            onSubmit={(e) => {
                                e.preventDefault();
                                enterRoom(meetingCode);
                            }}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                                flexWrap: 'wrap'
                            }}
                        >
                            <Button
                                variant="contained"
                                startIcon={<VideoCallIcon />}
                                disabled={joining}
                                onClick={handleNewMeeting}
                                sx={{ height: 46, px: 2.5, whiteSpace: 'nowrap' }}
                            >
                                New meeting
                            </Button>

                            <TextField
                                value={meetingCode}
                                onChange={(e) => {
                                    setMeetingCode(e.target.value);
                                    if (error) setError('');
                                }}
                                placeholder="Enter a code"
                                variant="outlined"
                                InputProps={{
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <KeyboardIcon sx={{ color: '#5f6368', fontSize: 20 }} />
                                        </InputAdornment>
                                    ),
                                    sx: { height: 46, bgcolor: '#ffffff' }
                                }}
                                sx={{ width: { xs: '100%', sm: 230 } }}
                            />

                            <Button
                                type="submit"
                                variant="text"
                                disabled={joining || !meetingCode.trim()}
                                sx={{ height: 46, px: 2, fontWeight: 600 }}
                            >
                                Join
                            </Button>
                        </Box>

                        {error && (
                            <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                                {error}
                            </Typography>
                        )}

                        <Divider sx={{ my: 2.5, maxWidth: 470 }} />

                        <Button
                            variant="text"
                            size="small"
                            startIcon={<ContentCopyIcon fontSize="small" />}
                            onClick={handleCopyInvite}
                            sx={{ color: '#5f6368', pl: 0 }}
                        >
                            Copy invite link for a later meeting
                        </Button>
                    </Box>
                </section>

                <section className="rightPanel">
                    <div className="homeIllustrationWrap">
                        <img
                            src="/home-call.jpg"
                            alt="Three people smiling on a SyncMeet video call"
                            className="homeIllustrationImg"
                        />
                        <Typography variant="h6" fontWeight={500} sx={{ mt: 2, mb: 0.75, color: '#202124' }}>
                            Get a link you can share
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 360, mx: 'auto', lineHeight: 1.55 }}>
                            Click <strong>New meeting</strong> to create a unique room link you can send to anyone. Chat clears automatically when the call ends.
                        </Typography>
                    </div>
                </section>
            </main>

            <Snackbar
                open={toast.open}
                autoHideDuration={3500}
                onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            >
                <Alert
                    onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                    severity={toast.severity}
                    variant="filled"
                >
                    {toast.text}
                </Alert>
            </Snackbar>
        </div>
    );
}

export default withAuth(HomeComponent);
