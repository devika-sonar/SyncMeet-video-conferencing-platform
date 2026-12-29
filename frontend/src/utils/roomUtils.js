const ROOM_CODE_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const DISALLOWED_ROOM_IDS = new Set([
    "__proto__",
    "constructor",
    "prototype",
    "tostring",
    "valueof",
    "hasownproperty"
]);

export const generateRoomCode = () => {
    let raw = "";
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        raw = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    } else {
        raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    }
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
};

export const isValidRoomCode = (code) => {
    if (typeof code !== "string") return false;
    const trimmed = code.trim();
    if (!ROOM_CODE_REGEX.test(trimmed)) return false;
    if (DISALLOWED_ROOM_IDS.has(trimmed.toLowerCase())) return false;
    return true;
};

export const extractErrorMessage = (err, fallback = "Something went wrong. Please try again.") => {
    if (err?.response?.data?.message && typeof err.response.data.message === "string") {
        return err.response.data.message;
    }
    if (err?.code === "ERR_NETWORK" || err?.message === "Network Error") {
        return "Cannot reach the server. Please check your connection and try again.";
    }
    if (typeof err?.message === "string" && err.message.trim().length > 0) {
        return err.message;
    }
    return fallback;
};

export const formatDuration = (totalSeconds) => {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
};

export const getInitials = (name) => {
    if (typeof name !== "string" || !name.trim()) return "G";
    const parts = name.trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0].toUpperCase()).join("");
};
