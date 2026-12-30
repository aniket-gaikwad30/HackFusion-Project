import User from "../models/User.js";

export const requireAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select("-password");

    if (!user || user.isActive === false || user.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Admin access denied",
      });
    }

    req.user = user;
    next();
  } catch {
    res.status(500).json({ message: "Authorization failed" });
  }
};

export const requireOfficerOrAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select("-password");

    if (
      !user ||
      user.isActive === false ||
      !["ADMIN", "OFFICER"].includes(user.role)
    ) {
      return res.status(403).json({
        success: false,
        message: "Staff access denied",
      });
    }

    req.user = user;
    next();
  } catch {
    res.status(500).json({ message: "Authorization failed" });
  }
};
