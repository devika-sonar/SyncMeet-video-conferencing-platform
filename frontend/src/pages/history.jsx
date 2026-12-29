import React, { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Alert,
    Box,
    Button,
    Card,
    CardActions,
    CardContent,
    CircularProgress,
    Grid,
    IconButton,
    Snackbar,
    Typography
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import HomeIcon from '@mui/icons-material/Home';
import VideoCallIcon from '@mui/icons-material/VideoCall';
import { AuthContext } from '../contexts/AuthContext';
import withAuth from '../utils/withAuth';
import { extractErrorMessage } from '../utils/roomUtils';
import '../App.css';

function History() {
    const { getHistoryOfUser } = useContext(AuthContext);
    const navigate = useNavigate();

    const [meetings, setMeetings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [toast, setToast] = useState('');

    useEffect(() => {
        let cancelled = false;
        const fetchHistory = async () => {
            setLoading(true);
            setError('');
            try {
                const history = await getHistoryOfUser();
                if (!cancelled) {
                    setMeetings(Array.isArray(history) ? history : []);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(extractErrorMessage(err, 'Unable to load meeting history.'));
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchHistory();
        return () => {
            cancelled = true;
        };
    }, [getHistoryOfUser]);

    const formatDate = (dateString) => {
        if (!dateString) return 'Unknown date';
        const date = new Date(dateString);
        if (Number.isNaN(date.getTime())) return 'Unknown date';
        const day = date.getDate().toString().padStart(2, '0');
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const year = date.getFullYear();
        const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return `${day}/${month}/${year} at ${time}`;
    };

    const handleCopyLink = async (code) => {
        const link = `${window.location.origin}/${code}`;
        try {
            await navigator.clipboard.writeText(link);
            setToast('Meeting link copied.');
        } catch {
            setToast(`Link: ${link}`);
        }
    };

    return (
        <div className="appPage">
            <header className="navBar">
                <div className="navBrand" onClick={() => navigate('/home')}>
                    <IconButton onClick={() => navigate('/home')} aria-label="Home">
                        <HomeIcon />
                    </IconButton>
                    <h2>SyncMeet</h2>
                </div>
                <Button variant="outlined" color="inherit" onClick={() => navigate('/home')}>
                    Back
                </Button>
            </header>

            <Box sx={{ maxWidth: 1080, width: '100%', mx: 'auto', px: 3, py: 4 }}>
                <Typography variant="h5" fontWeight={600} sx={{ mb: 0.5 }}>
                    Meeting History
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                    Rooms you previously started or joined.
                </Typography>

                {loading && (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                        <CircularProgress />
                    </Box>
                )}

                {!loading && error && (
                    <Alert
                        severity="error"
                        action={
                            <Button color="inherit" size="small" onClick={() => navigate('/auth')}>
                                Sign In
                            </Button>
                        }
                    >
                        {error}
                    </Alert>
                )}

                {!loading && !error && meetings.length === 0 && (
                    <Card variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
                        <Typography variant="h6" sx={{ mb: 1 }}>
                            No meetings yet
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            Start a meeting from the dashboard and it will show up here.
                        </Typography>
                        <Button variant="contained" startIcon={<VideoCallIcon />} onClick={() => navigate('/home')}>
                            Go to dashboard
                        </Button>
                    </Card>
                )}

                {!loading && !error && meetings.length > 0 && (
                    <Grid container spacing={2}>
                        {meetings.map((meeting, index) => (
                            <Grid key={meeting._id || `${meeting.meetingCode}-${index}`} size={{ xs: 12, sm: 6, md: 4 }}>
                                <Card variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                    <CardContent>
                                        <Typography sx={{ fontSize: 13 }} color="text.secondary" gutterBottom>
                                            Code
                                        </Typography>
                                        <Typography variant="h6" sx={{ wordBreak: 'break-all' }}>
                                            {meeting.meetingCode}
                                        </Typography>
                                        <Typography sx={{ mt: 1, fontSize: 13 }} color="text.secondary">
                                            {formatDate(meeting.date)}
                                        </Typography>
                                    </CardContent>
                                    <CardActions sx={{ px: 2, pb: 1.75 }}>
                                        <Button
                                            size="small"
                                            variant="contained"
                                            onClick={() => navigate(`/${meeting.meetingCode}`)}
                                        >
                                            Rejoin
                                        </Button>
                                        <Button
                                            size="small"
                                            color="inherit"
                                            startIcon={<ContentCopyIcon />}
                                            onClick={() => handleCopyLink(meeting.meetingCode)}
                                        >
                                            Copy
                                        </Button>
                                    </CardActions>
                                </Card>
                            </Grid>
                        ))}
                    </Grid>
                )}
            </Box>

            <Snackbar
                open={Boolean(toast)}
                autoHideDuration={3000}
                onClose={() => setToast('')}
                message={toast}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            />
        </div>
    );
}

export default withAuth(History);
