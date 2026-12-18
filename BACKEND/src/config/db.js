const mongoose = require("mongoose");
const dns =require("node:dns");

dns.setServers(["8.8.8.8", "1.1.1.1"]);
const connectDB = async () => {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not configured. Set it in BACKEND/.env.");
    }

    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB Connected");
    } catch (error) {
        if (error.syscall === "querySrv" || (error.code === "ECONNREFUSED" && error.hostname)) {
            throw new Error(
                `MongoDB DNS lookup failed (${error.code}) for ${error.hostname || "the configured host"}. ` +
                "Check the Atlas hostname in MONGO_URI and your network DNS/internet connection."
            );
        }

        throw new Error(
            `MongoDB connection failed (${error.code || error.name || "unknown error"}). ` +
            "Verify the MongoDB URI, cluster status, credentials, and network access settings."
        );
    }
};

module.exports = connectDB;