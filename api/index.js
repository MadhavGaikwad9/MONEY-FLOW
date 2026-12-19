const app = require("../BACKEND/src/server");
const connectDB = require("../BACKEND/src/config/db");

let dbPromise;

module.exports = async (req, res) => {
    try {
        if (!dbPromise) {
            dbPromise = connectDB().catch((error) => {
                dbPromise = null;
                throw error;
            });
        }

        await dbPromise;

        return app(req, res);
    } catch (error) {
        console.error("Backend error:", error);

        return res.status(500).json({
            message: "Internal Server Error"
        });
    }
};