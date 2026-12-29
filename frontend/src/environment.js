const DEFAULT_BACKEND_URL = "http://localhost:8000";

const rawBackendUrl = process.env.REACT_APP_BACKEND_URL;
const server =
    typeof rawBackendUrl === "string" && rawBackendUrl.trim().length > 0
        ? rawBackendUrl.trim().replace(/\/+$/, "")
        : DEFAULT_BACKEND_URL;

export const getIceServers = () => {
    const iceServers = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" }
    ];

    const turnUrl = process.env.REACT_APP_TURN_URL;
    if (typeof turnUrl === "string" && turnUrl.trim().length > 0) {
        const turnEntry = { urls: turnUrl.trim() };
        if (process.env.REACT_APP_TURN_USERNAME) {
            turnEntry.username = process.env.REACT_APP_TURN_USERNAME.trim();
        }
        if (process.env.REACT_APP_TURN_CREDENTIAL) {
            turnEntry.credential = process.env.REACT_APP_TURN_CREDENTIAL.trim();
        }
        iceServers.push(turnEntry);
    }

    return { iceServers };
};

export default server;
