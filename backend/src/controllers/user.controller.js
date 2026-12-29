import httpStatus from "http-status";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { Meeting } from "../models/meeting.model.js";

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{2,40}$/;
const MEETING_CODE_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const TOKEN_TTL = "7d";

const isNonEmptyString = (value, maxLength = 200) => {
    return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
};

const signUserToken = (user) => {
    return jwt.sign(
        {
            sub: user._id.toString(),
            username: user.username,
            name: user.name,
            tokenVersion: user.tokenVersion ?? 0
        },
        process.env.JWT_SECRET,
        { expiresIn: TOKEN_TTL }
    );
};

const login = async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { username, password } = body;

    if (!isNonEmptyString(username, 40) || typeof password !== "string" || password.length === 0 || password.length > 128) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Please provide a valid username and password" });
    }

    const cleanUsername = username.trim();

    try {
        const user = await User.findOne({ username: cleanUsername });
        if (!user) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid username or password" });
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);
        if (!isPasswordCorrect) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid username or password" });
        }

        const token = signUserToken(user);
        return res.status(httpStatus.OK).json({
            token,
            user: {
                name: user.name,
                username: user.username
            }
        });
    } catch (error) {
        console.error("Login error:", error.message);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Unable to sign in right now" });
    }
};

const register = async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { name, username, password } = body;

    if (!isNonEmptyString(name, 80)) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Please provide your full name" });
    }

    if (!isNonEmptyString(username, 40) || !USERNAME_REGEX.test(username.trim())) {
        return res.status(httpStatus.BAD_REQUEST).json({
            message: "Username must be 2–40 characters and contain only letters, numbers, dots, hyphens, or underscores"
        });
    }

    if (typeof password !== "string" || password.length < 6 || password.length > 128) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Password must be at least 6 characters long" });
    }

    const cleanName = name.trim();
    const cleanUsername = username.trim();

    try {
        const existingUser = await User.findOne({ username: cleanUsername });
        if (existingUser) {
            return res.status(httpStatus.CONFLICT).json({ message: "Username is already taken" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = new User({
            name: cleanName,
            username: cleanUsername,
            password: hashedPassword,
            tokenVersion: 0
        });

        await newUser.save();

        return res.status(httpStatus.CREATED).json({ message: "Account created successfully. Please sign in." });
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(httpStatus.CONFLICT).json({ message: "Username is already taken" });
        }
        console.error("Register error:", error.message);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Unable to register right now" });
    }
};

const logout = async (req, res) => {
    try {
        req.user.tokenVersion = (req.user.tokenVersion ?? 0) + 1;
        await req.user.save();
        return res.status(httpStatus.OK).json({ message: "Logged out successfully" });
    } catch (error) {
        console.error("Logout error:", error.message);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Unable to log out right now" });
    }
};

const getMe = async (req, res) => {
    return res.status(httpStatus.OK).json({
        user: {
            name: req.user.name,
            username: req.user.username
        }
    });
};

const getUserHistory = async (req, res) => {
    try {
        const meetings = await Meeting.find({ user_id: req.user.username })
            .sort({ date: -1 })
            .limit(100)
            .lean();
        return res.status(httpStatus.OK).json(meetings);
    } catch (error) {
        console.error("History fetch error:", error.message);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Unable to load meeting history" });
    }
};

const addToHistory = async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { meeting_code } = body;

    if (!isNonEmptyString(meeting_code, 64) || !MEETING_CODE_REGEX.test(meeting_code.trim())) {
        return res.status(httpStatus.BAD_REQUEST).json({
            message: "Meeting code must be 1–64 characters (letters, numbers, hyphens, or underscores)"
        });
    }

    try {
        const newMeeting = new Meeting({
            user_id: req.user.username,
            meetingCode: meeting_code.trim()
        });

        await newMeeting.save();

        return res.status(httpStatus.CREATED).json({
            message: "Added meeting to history",
            meeting: newMeeting
        });
    } catch (error) {
        console.error("Add history error:", error.message);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Unable to save meeting history" });
    }
};

export { login, register, logout, getMe, getUserHistory, addToHistory };
