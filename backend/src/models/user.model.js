import mongoose, { Schema } from "mongoose";

const userSchema = new Schema(
    {
        name: { type: String, required: true, trim: true },
        username: { type: String, required: true, unique: true, trim: true },
        password: { type: String, required: true },
        tokenVersion: { type: Number, default: 0 }
    },
    { timestamps: true }
);

const User = mongoose.model("User", userSchema);

export { User };
