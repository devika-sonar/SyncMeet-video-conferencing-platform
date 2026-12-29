import jwt from "jsonwebtoken";
import httpStatus from "http-status";
import { User } from "../models/user.model.js";

export const extractBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        return token.length > 0 ? token : null;
    }
    return null;
};

export const requireAuth = async (req, res, next) => {
    const token = extractBearerToken(req);

    if (!token) {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Authentication required" });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Server configuration error" });
    }

    try {
        const decoded = jwt.verify(token, secret);
        if (!decoded || typeof decoded !== "object" || typeof decoded.sub !== "string") {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid authentication token" });
        }

        const user = await User.findById(decoded.sub);
        if (!user || user.tokenVersion !== decoded.tokenVersion) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Session expired. Please sign in again." });
        }

        req.user = user;
        return next();
    } catch {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid or expired token" });
    }
};
