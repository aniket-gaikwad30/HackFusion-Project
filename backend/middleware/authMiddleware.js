import jwt from "jsonwebtoken";

export function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    const token = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;

    if (!token) {
      throw new Error("Token missing");
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);

    req.userId = payload.id || payload.userId || payload._id;

    if (!req.userId) {
      throw new Error("User ID missing");
    }

    next();
  } catch {
    res.status(401).json({
      message: "Please login again",
    });
  }
}
