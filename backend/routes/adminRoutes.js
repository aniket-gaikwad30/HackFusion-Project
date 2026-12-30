import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { requireAdmin } from "../middleware/adminMiddleware.js";
import {
  getDashboardStats,
  listGrievances,
  getGrievanceById,
  updateGrievanceStatus,
  updateGrievancePriority,
  assignGrievance,
  addInternalNote,
  escalateGrievance,
  listOfficers,
  createOfficer,
  updateOfficer,
  listDepartments,
  createDepartment,
  updateDepartment,
  getAnalytics,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../controllers/adminController.js";

const router = express.Router();

// Every admin route requires a valid JWT AND verified ADMIN role in MongoDB.
router.use(requireAuth, requireAdmin);

// Dashboard & Analytics
router.get("/dashboard", getDashboardStats);
router.get("/analytics", getAnalytics);

// Grievances
router.get("/grievances", listGrievances);
router.get("/grievances/:id", getGrievanceById);
router.patch("/grievances/:id/status", updateGrievanceStatus);
router.patch("/grievances/:id/priority", updateGrievancePriority);
router.patch("/grievances/:id/assign", assignGrievance);
router.post("/grievances/:id/notes", addInternalNote);
router.post("/grievances/:id/escalate", escalateGrievance);

// Officers
router.get("/officers", listOfficers);
router.post("/officers", createOfficer);
router.patch("/officers/:id", updateOfficer);

// Departments
router.get("/departments", listDepartments);
router.post("/departments", createDepartment);
router.patch("/departments/:id", updateDepartment);

// Notifications
router.get("/notifications", listNotifications);
router.patch("/notifications/read-all", markAllNotificationsRead);
router.patch("/notifications/:id/read", markNotificationRead);

export default router;
