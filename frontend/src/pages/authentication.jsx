import * as React from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../contexts/AuthContext';
import { extractErrorMessage } from '../utils/roomUtils';

export default function Authentication() {
    const navigate = useNavigate();
    const { handleRegister, handleLogin } = React.useContext(AuthContext);

    const [formState, setFormState] = React.useState(0); // 0 = sign in, 1 = sign up
    const [name, setName] = React.useState('');
    const [username, setUsername] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [error, setError] = React.useState('');
    const [message, setMessage] = React.useState('');
    const [open, setOpen] = React.useState(false);
    const [submitting, setSubmitting] = React.useState(false);

    const switchMode = (mode) => {
        setFormState(mode);
        setError('');
    };

    const handleSnackbarClose = (event, reason) => {
        if (reason === 'clickaway') return;
        setOpen(false);
    };

    const handleAuth = async (event) => {
        event.preventDefault();
        setError('');

        const trimmedUsername = username.trim();
        const trimmedName = name.trim();

        if (formState === 1 && !trimmedName) {
            setError('Please enter your full name.');
            return;
        }
        if (!trimmedUsername) {
            setError('Please enter a username.');
            return;
        }
        if (!password) {
            setError('Please enter your password.');
            return;
        }
        if (formState === 1 && password.length < 6) {
            setError('Password must be at least 6 characters long.');
            return;
        }

        setSubmitting(true);
        try {
            if (formState === 0) {
                await handleLogin(trimmedUsername, password);
            } else {
                const result = await handleRegister(trimmedName, trimmedUsername, password);
                setName('');
                setPassword('');
                setMessage(result || 'Account created. Please sign in.');
                setOpen(true);
                setFormState(0);
            }
        } catch (err) {
            setError(extractErrorMessage(err, 'Authentication failed. Please try again.'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <Grid container component="main" sx={{ minHeight: '100vh' }}>
                <Grid
                    size={{ xs: false, sm: 5, md: 7 }}
                    sx={{
                        display: { xs: 'none', sm: 'flex' },
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: 6,
                        backgroundColor: '#f4f6f9',
                        borderRight: '1px solid #e0e0e0'
                    }}
                >
                    <Box sx={{ maxWidth: 420, textAlign: 'center' }}>
                        <Box
                            component="img"
                            src="/home-call.jpg"
                            alt="People smiling on a SyncMeet video call"
                            sx={{ width: '100%', height: 'auto', mixBlendMode: 'multiply', mb: 2 }}
                        />
                        <Typography variant="h5" fontWeight={600} sx={{ color: '#202124', mb: 0.75 }}>
                            SyncMeet
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Sign in to start instant rooms, save meeting history, and rejoin calls in one click.
                        </Typography>
                    </Box>
                </Grid>

                <Grid
                    size={{ xs: 12, sm: 7, md: 5 }}
                    component={Paper}
                    elevation={4}
                    square
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: { xs: 3, sm: 6 }
                    }}
                >
                    <Box
                        sx={{
                            width: '100%',
                            maxWidth: 400,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center'
                        }}
                    >
                        <Avatar sx={{ m: 1, bgcolor: 'secondary.main' }}>
                            <LockOutlinedIcon />
                        </Avatar>

                        <Box sx={{ display: 'flex', gap: 1, mt: 1, mb: 2 }}>
                            <Button
                                variant={formState === 0 ? 'contained' : 'text'}
                                onClick={() => switchMode(0)}
                            >
                                Sign In
                            </Button>
                            <Button
                                variant={formState === 1 ? 'contained' : 'text'}
                                onClick={() => switchMode(1)}
                            >
                                Sign Up
                            </Button>
                        </Box>

                        <Box component="form" onSubmit={handleAuth} noValidate sx={{ width: '100%' }}>
                            {formState === 1 && (
                                <TextField
                                    margin="normal"
                                    required
                                    fullWidth
                                    id="full-name"
                                    label="Full Name"
                                    name="name"
                                    value={name}
                                    autoComplete="name"
                                    onChange={(e) => setName(e.target.value)}
                                />
                            )}

                            <TextField
                                margin="normal"
                                required
                                fullWidth
                                id="username"
                                label="Username"
                                name="username"
                                value={username}
                                autoComplete="username"
                                autoFocus={formState === 0}
                                onChange={(e) => setUsername(e.target.value)}
                            />
                            <TextField
                                margin="normal"
                                required
                                fullWidth
                                name="password"
                                label="Password"
                                value={password}
                                type="password"
                                autoComplete={formState === 0 ? 'current-password' : 'new-password'}
                                onChange={(e) => setPassword(e.target.value)}
                                id="password"
                            />

                            {error && (
                                <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                                    {error}
                                </Typography>
                            )}

                            <Button
                                type="submit"
                                fullWidth
                                variant="contained"
                                disabled={submitting}
                                sx={{ mt: 3, mb: 1.5, py: 1.15 }}
                            >
                                {submitting
                                    ? 'Please wait...'
                                    : formState === 0
                                        ? 'Login'
                                        : 'Register'}
                            </Button>

                            <Button
                                fullWidth
                                variant="text"
                                color="inherit"
                                onClick={() => navigate('/')}
                                sx={{ color: 'text.secondary' }}
                            >
                                Back to Home
                            </Button>
                        </Box>
                    </Box>
                </Grid>
            </Grid>

            <Snackbar
                open={open}
                autoHideDuration={4000}
                onClose={handleSnackbarClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            >
                <Alert onClose={handleSnackbarClose} severity="success" variant="filled">
                    {message}
                </Alert>
            </Snackbar>
        </>
    );
}
