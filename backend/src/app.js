import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import cors from "cors";
import { connectToSocket } from "./controllers/socketManager.js";
import userRoutes from "./routes/users.routes.js";

const parseAllowedOrigins = () => {
    const raw = process.env.CLIENT_ORIGIN;
    if (typeof raw === "string" && raw.trim().length > 0) {
        return raw.split(",").map((origin) => origin.trim()).filter(Boolean);
    }
    return ["http://localhost:3000", "http://127.0.0.1:3000"];
};

const requiredEnvVars = ["MONGO_URI", "JWT_SECRET"];
const missingEnvVars = requiredEnvVars.filter(
    (key) => typeof process.env[key] !== "string" || process.env[key].trim().length === 0
);

if (missingEnvVars.length > 0) {
    console.error(
        `Missing required environment variable(s): ${missingEnvVars.join(", ")}. ` +
        `Copy backend/.env.example to backend/.env and fill in the values.`
    );
    process.exit(1);
}

const allowedOrigins = parseAllowedOrigins();
const app = express();
const server = createServer(app);
connectToSocket(server, allowedOrigins);

const port = Number(process.env.PORT) || 8000;
app.set("port", port);

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(new Error("Origin not allowed by CORS"));
        },
        credentials: true
    })
);
app.use(express.json({ limit: "40kb" }));
app.use(express.urlencoded({ limit: "40kb", extended: true }));

app.get("/health", (req, res) => {
    res.status(200).json({ status: "ok", uptime: Math.round(process.uptime()) });
});

app.use("/api/v1/users", userRoutes);

app.use((err, req, res, next) => {
    if (err && err.message === "Origin not allowed by CORS") {
        return res.status(403).json({ message: "Origin not allowed" });
    }
    console.error("Unhandled error:", err?.message || err);
    return res.status(500).json({ message: "Internal server error" });
});

const start = async () => {
    try {
        const connectionDb = await mongoose.connect(process.env.MONGO_URI);
        console.log(`MongoDB connected: ${connectionDb.connection.host}`);

        server.listen(app.get("port"), () => {
            console.log(`SyncMeet backend listening on port ${app.get("port")}`);
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
};

const shutdown = async () => {
    console.log("Shutting down SyncMeet backend...");
    server.close(async () => {
        await mongoose.connection.close();
        process.exit(0);
    });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

start();
