import React from 'react';
import '../App.css';
import { Link, useNavigate } from 'react-router-dom';
import { generateRoomCode } from '../utils/roomUtils';

export default function LandingPage() {
    const navigate = useNavigate();
    const hasToken = Boolean(localStorage.getItem('token'));

    const handleGuestJoin = () => {
        navigate(`/${generateRoomCode()}`);
    };

    return (
        <div className="landingPageContainer">
            <nav>
                <div className="navHeader" onClick={() => navigate('/')}>
                    <h2>SyncMeet</h2>
                </div>
                <div className="navlist">
                    <button type="button" onClick={handleGuestJoin}>
                        Join as Guest
                    </button>
                    {hasToken ? (
                        <button type="button" className="navLoginBtn" onClick={() => navigate('/home')}>
                            Dashboard
                        </button>
                    ) : (
                        <>
                            <button type="button" onClick={() => navigate('/auth')}>
                                Register
                            </button>
                            <button type="button" className="navLoginBtn" onClick={() => navigate('/auth')}>
                                Login
                            </button>
                        </>
                    )}
                </div>
            </nav>

            <main className="landingMainContainer">
                <div className="landingHeroText">
                    <h1>
                        <span style={{ color: '#1976d2' }}>Connect</span> with your loved ones
                    </h1>
                    <p>Simple, reliable video calls and screen sharing right from your browser.</p>
                    <div className="landingCtaRow">
                        <Link to={hasToken ? '/home' : '/auth'} className="landingGetStarted">
                            Get Started
                        </Link>
                        <button type="button" className="landingGuestBtn" onClick={handleGuestJoin}>
                            Start Guest Call
                        </button>
                    </div>
                </div>

                <div className="landingIllustrationCol">
                    <img
                        src="/home-call.jpg"
                        alt="People smiling on a SyncMeet video call"
                        className="homeIllustrationImg"
                    />
                </div>
            </main>
        </div>
    );
}
