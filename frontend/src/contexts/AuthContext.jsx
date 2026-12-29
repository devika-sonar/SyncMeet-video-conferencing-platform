import axios from "axios";
import httpStatus from "http-status";
import { createContext, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import server from "../environment";

export const AuthContext = createContext({});

const client = axios.create({
    baseURL: `${server}/api/v1/users`
});

client.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export const AuthProvider = ({ children }) => {
    const [userData, setUserData] = useState(null);
    const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem("token")));
    const navigate = useNavigate();

    const clearSession = useCallback(() => {
        localStorage.removeItem("token");
        setUserData(null);
    }, []);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) {
            setAuthLoading(false);
            return;
        }

        let cancelled = false;
        client.get("/me")
            .then((response) => {
                if (!cancelled && response?.data?.user) {
                    setUserData(response.data.user);
                }
            })
            .catch((err) => {
                if (!cancelled && err?.response?.status === httpStatus.UNAUTHORIZED) {
                    clearSession();
                }
            })
            .finally(() => {
                if (!cancelled) setAuthLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [clearSession]);

    const handleRegister = async (name, username, password) => {
        const request = await client.post("/register", {
            name: name.trim(),
            username: username.trim(),
            password
        });

        if (request.status === httpStatus.CREATED) {
            return request.data.message;
        }
        throw new Error(request.data?.message || "Registration failed");
    };

    const handleLogin = async (username, password) => {
        const request = await client.post("/login", {
            username: username.trim(),
            password
        });

        if (request.status === httpStatus.OK && request.data?.token) {
            localStorage.setItem("token", request.data.token);
            setUserData(request.data.user || { username: username.trim() });
            navigate("/home");
            return request.data;
        }
        throw new Error(request.data?.message || "Login failed");
    };

    const handleLogout = async () => {
        try {
            if (localStorage.getItem("token")) {
                await client.post("/logout");
            }
        } catch {
            // Clear local session even if the backend token is already expired or unreachable.
        } finally {
            clearSession();
            navigate("/auth");
        }
    };

    const getHistoryOfUser = useCallback(async () => {
        const request = await client.get("/get_all_activity");
        return Array.isArray(request.data) ? request.data : [];
    }, []);

    const addToUserHistory = async (meetingCode) => {
        const request = await client.post("/add_to_activity", {
            meeting_code: meetingCode.trim()
        });
        return request.data;
    };

    const value = {
        userData,
        setUserData,
        authLoading,
        addToUserHistory,
        getHistoryOfUser,
        handleRegister,
        handleLogin,
        handleLogout
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};
