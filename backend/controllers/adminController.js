import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import Grievance from "../models/Grievance.js";
import User from "../models/User.js";
import Department from "../models/Department.js";
import Notification from "../models/Notification.js";

const VALID_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const VALID_CATEGORIES = ["SCHOLARSHIP", "ELECTRICITY", "HARASSMENT", "OTHER"];
const VALID_STATUSES = [
  "SUBMITTED",
  "HUMAN_REVIEW",
  "PENDING",
  "UNDER_REVIEW",
  "IN_PROGRESS",
  "ESCALATED",
  "RESOLVED",
  "REJECTED",
];

const PENDING_STATUSES = ["SUBMITTED", "HUMAN_REVIEW", "PENDING"];
const REVIEW_STATUSES = ["UNDER_REVIEW", "IN_PROGRESS"];

const ALLOWED_TRANSITIONS = {
  SUBMITTED: ["PENDING", "UNDER_REVIEW", "IN_PROGRESS", "ESCALATED", "RESOLVED", "REJECTED"],
  HUMAN_REVIEW: ["PENDING", "UNDER_REVIEW", "IN_PROGRESS", "ESCALATED", "RESOLVED", "REJECTED"],
  PENDING: ["UNDER_REVIEW", "IN_PROGRESS", "ESCALATED", "RESOLVED", "REJECTED"],
  UNDER_REVIEW: ["PENDING", "IN_PROGRESS", "ESCALATED", "RESOLVED", "REJECTED"],
  IN_PROGRESS: ["UNDER_REVIEW", "ESCALATED", "RESOLVED", "REJECTED"],
  ESCALATED: ["UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "REJECTED"],
  RESOLVED: ["UNDER_REVIEW"],
  REJECTED: ["UNDER_REVIEW"],
};

const PRIORITY_WEIGHT = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getEffectiveStatus(status) {
  return status || "SUBMITTED";
}

function getEffectivePriority(priority) {
  return VALID_PRIORITIES.includes(priority) ? priority : "MEDIUM";
}

async function fetchCitizensMap(grievances) {
  const validIds = [
    ...new Set(
      grievances
        .map((g) => g.citizenId)
        .filter((id) => mongoose.isValidObjectId(id))
    ),
  ];

  if (validIds.length === 0) return new Map();

  const users = await User.find({ _id: { $in: validIds } })
    .select("name email role")
    .lean();

  const map = new Map();
  for (const u of users) {
    map.set(String(u._id), {
      id: String(u._id),
      name: u.name,
      email: u.email,
    });
  }
  return map;
}

function serializeGrievance(g, citizensMap) {
  const citizen = citizensMap.get(String(g.citizenId)) || {
    id: g.citizenId,
    name: "Unknown Citizen",
    email: null,
  };

  return {
    _id: g._id,
    referenceNumber: g.referenceNumber,
    citizen,
    category: g.category || "OTHER",
    description: g.description || g.complaint || "",
    location: g.location || "Unspecified",
    sensitive: Boolean(g.sensitive),
    needsHumanReview: Boolean(g.needsHumanReview),
    status: getEffectiveStatus(g.status),
    priority: getEffectivePriority(g.priority),
    assignedDepartment: g.assignedDepartment || null,
    assignedOfficer: g.assignedOfficer || null,
    possibleDuplicates: Array.isArray(g.possibleDuplicates) ? g.possibleDuplicates : [],
    evidenceCount: Array.isArray(g.evidence) ? g.evidence.length : 0,
    escalation: g.escalation || { isEscalated: false, level: 0, reason: "" },
    resolution: g.resolution || null,
    rejectionReason: g.rejectionReason || "",
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  };
}

function buildMonthSeries(rows, monthsBack = 6) {
  const map = new Map();
  for (const row of rows) {
    const key = `${row._id.year}-${String(row._id.month).padStart(2, "0")}`;
    map.set(key, row.count);
  }

  const series = [];
  const now = new Date();
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    series.push({ month: key, label, count: map.get(key) || 0 });
  }
  return series;
}

// ==========================================
// 1. DASHBOARD OVERVIEW
// ==========================================

export const getDashboardStats = async (req, res) => {
  try {
    const baseMatch = { status: { $ne: "DRAFT" } };

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setUTCDate(1);
    sixMonthsAgo.setUTCHours(0, 0, 0, 0);
    sixMonthsAgo.setUTCMonth(sixMonthsAgo.getUTCMonth() - 5);

    const [
      totalsAgg,
      avgResolutionAgg,
      byCategoryAgg,
      byStatusAgg,
      byDistrictAgg,
      monthlyAgg,
      recentDocs,
    ] = await Promise.all([
      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: null,
            totalGrievances: { $sum: 1 },
            pendingGrievances: {
              $sum: { $cond: [{ $in: ["$status", PENDING_STATUSES] }, 1, 0] },
            },
            underReviewGrievances: {
              $sum: { $cond: [{ $in: ["$status", REVIEW_STATUSES] }, 1, 0] },
            },
            resolvedGrievances: {
              $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] },
            },
            rejectedGrievances: {
              $sum: { $cond: [{ $eq: ["$status", "REJECTED"] }, 1, 0] },
            },
            escalatedGrievances: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $eq: ["$status", "ESCALATED"] },
                      { $eq: ["$escalation.isEscalated", true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            highPriorityGrievances: {
              $sum: {
                $cond: [{ $in: ["$priority", ["HIGH", "URGENT"]] }, 1, 0],
              },
            },
            sensitiveGrievances: {
              $sum: { $cond: [{ $eq: ["$sensitive", true] }, 1, 0] },
            },
            humanReviewFlagged: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$needsHumanReview", true] },
                      { $not: [{ $in: ["$status", ["RESOLVED", "REJECTED"]] }] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),

      Grievance.aggregate([
        {
          $match: {
            status: "RESOLVED",
            "resolution.resolvedAt": { $type: "date" },
          },
        },
        {
          $project: {
            diffMs: { $subtract: ["$resolution.resolvedAt", "$createdAt"] },
          },
        },
        {
          $group: {
            _id: null,
            avgMs: { $avg: "$diffMs" },
          },
        },
      ]),

      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: { $ifNull: ["$category", "OTHER"] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),

      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: { $ifNull: ["$status", "SUBMITTED"] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),

      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: { $ifNull: ["$locationKey", "unspecified"] },
            label: { $first: { $ifNull: ["$location", "Unspecified"] } },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),

      Grievance.aggregate([
        {
          $match: {
            ...baseMatch,
            createdAt: { $gte: sixMonthsAgo },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
      ]),

      Grievance.find(baseMatch)
        .populate("assignedDepartment", "name code")
        .populate("assignedOfficer", "name email")
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    const totals = totalsAgg[0] || {
      totalGrievances: 0,
      pendingGrievances: 0,
      underReviewGrievances: 0,
      resolvedGrievances: 0,
      rejectedGrievances: 0,
      escalatedGrievances: 0,
      highPriorityGrievances: 0,
      sensitiveGrievances: 0,
      humanReviewFlagged: 0,
    };

    const averageResolutionHours = avgResolutionAgg[0]?.avgMs != null
      ? Number((avgResolutionAgg[0].avgMs / (1000 * 60 * 60)).toFixed(1))
      : null;

    const citizensMap = await fetchCitizensMap(recentDocs);

    const [officerCount, departmentCount] = await Promise.all([
      User.countDocuments({ role: "OFFICER", isActive: { $ne: false } }),
      Department.countDocuments({ isActive: { $ne: false } }),
    ]);

    return res.json({
      stats: {
        ...totals,
        averageResolutionHours,
        activeOfficers: officerCount,
        activeDepartments: departmentCount,
      },
      charts: {
        byCategory: byCategoryAgg.map((r) => ({ category: r._id, count: r.count })),
        byStatus: byStatusAgg.map((r) => ({ status: r._id, count: r.count })),
        byDistrict: byDistrictAgg.map((r) => ({ location: r.label || r._id, count: r.count })),
        monthlySubmissions: buildMonthSeries(monthlyAgg, 6),
      },
      recentGrievances: recentDocs.map((g) => serializeGrievance(g, citizensMap)),
    });
  } catch (error) {
    console.error("Admin dashboard error:", error);
    return res.status(500).json({ message: "Failed to load dashboard statistics" });
  }
};

// ==========================================
// 2. LIST GRIEVANCES (FILTER + SEARCH + PAGINATION)
// ==========================================

export const listGrievances = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      category = "",
      status = "",
      statusGroup = "",
      priority = "",
      department = "",
      district = "",
      sensitive = "",
      fromDate = "",
      toDate = "",
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { status: { $ne: "DRAFT" }, isDemo: { $ne: true } };

    if (category && VALID_CATEGORIES.includes(category.toUpperCase())) {
      filter.category = category.toUpperCase();
    }

    if (status && VALID_STATUSES.includes(status.toUpperCase())) {
      filter.status = status.toUpperCase();
    } else if (statusGroup === "pending") {
      filter.status = { $in: PENDING_STATUSES };
    } else if (statusGroup === "review") {
      filter.status = { $in: REVIEW_STATUSES };
    } else if (statusGroup === "resolved") {
      filter.status = "RESOLVED";
    } else if (statusGroup === "escalated") {
      filter.$or = [
        { status: "ESCALATED" },
        { "escalation.isEscalated": true },
      ];
    } else if (statusGroup === "rejected") {
      filter.status = "REJECTED";
    }

    if (priority && VALID_PRIORITIES.includes(priority.toUpperCase())) {
      if (priority.toUpperCase() === "MEDIUM") {
        filter.$and = [
          ...(filter.$and || []),
          { $or: [{ priority: "MEDIUM" }, { priority: { $exists: false } }, { priority: null }] },
        ];
      } else {
        filter.priority = priority.toUpperCase();
      }
    }

    if (department) {
      if (department === "unassigned") {
        filter.assignedDepartment = null;
      } else if (mongoose.isValidObjectId(department)) {
        filter.assignedDepartment = new mongoose.Types.ObjectId(department);
      } else {
        return res.status(400).json({ message: "Invalid department filter ID" });
      }
    }

    if (district && typeof district === "string" && district.trim()) {
      const safeDistrict = escapeRegex(district.trim());
      filter.location = { $regex: safeDistrict, $options: "i" };
    }

    if (sensitive === "true") {
      filter.sensitive = true;
    } else if (sensitive === "false") {
      filter.sensitive = false;
    }

    if (fromDate || toDate) {
      const createdAtFilter = {};
      if (fromDate) {
        const parsedFrom = new Date(fromDate);
        if (!Number.isNaN(parsedFrom.getTime())) {
          createdAtFilter.$gte = parsedFrom;
        }
      }
      if (toDate) {
        const parsedTo = new Date(toDate);
        if (!Number.isNaN(parsedTo.getTime())) {
          parsedTo.setUTCHours(23, 59, 59, 999);
          createdAtFilter.$lte = parsedTo;
        }
      }
      if (Object.keys(createdAtFilter).length > 0) {
        filter.createdAt = createdAtFilter;
      }
    }

    if (search && typeof search === "string" && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      const matchingUsers = await User.find({
        $or: [
          { name: { $regex: safeSearch, $options: "i" } },
          { email: { $regex: safeSearch, $options: "i" } },
        ],
      })
        .select("_id")
        .limit(50)
        .lean();

      const matchingCitizenIds = matchingUsers.map((u) => String(u._id));

      const searchConditions = [
        { referenceNumber: { $regex: safeSearch, $options: "i" } },
        { description: { $regex: safeSearch, $options: "i" } },
        { location: { $regex: safeSearch, $options: "i" } },
      ];

      if (matchingCitizenIds.length > 0) {
        searchConditions.push({ citizenId: { $in: matchingCitizenIds } });
      }

      filter.$and = [...(filter.$and || []), { $or: searchConditions }];
    }

    const order = sortOrder === "asc" ? 1 : -1;

    let docs;
    let total;

    if (sortBy === "priority") {
      const [aggResult] = await Grievance.aggregate([
        { $match: filter },
        {
          $addFields: {
            priorityRank: {
              $switch: {
                branches: [
                  { case: { $eq: ["$priority", "URGENT"] }, then: PRIORITY_WEIGHT.URGENT },
                  { case: { $eq: ["$priority", "HIGH"] }, then: PRIORITY_WEIGHT.HIGH },
                  { case: { $eq: ["$priority", "LOW"] }, then: PRIORITY_WEIGHT.LOW },
                ],
                default: PRIORITY_WEIGHT.MEDIUM,
              },
            },
          },
        },
        {
          $facet: {
            metadata: [{ $count: "total" }],
            data: [
              { $sort: { priorityRank: order, createdAt: -1 } },
              { $skip: (pageNum - 1) * limitNum },
              { $limit: limitNum },
            ],
          },
        },
      ]);

      total = aggResult?.metadata?.[0]?.total || 0;
      const rawIds = (aggResult?.data || []).map((d) => d._id);
      const populatedDocs = rawIds.length > 0
        ? await Grievance.find({ _id: { $in: rawIds } })
            .populate("assignedDepartment", "name code")
            .populate("assignedOfficer", "name email")
            .lean()
        : [];
      const docMap = new Map(populatedDocs.map((d) => [String(d._id), d]));
      docs = rawIds.map((id) => docMap.get(String(id))).filter(Boolean);
    } else {
      const allowedSorts = {
        createdAt: { createdAt: order },
        updatedAt: { updatedAt: order },
        referenceNumber: { referenceNumber: order },
      };
      const sortSpec = allowedSorts[sortBy] || { createdAt: order };

      [total, docs] = await Promise.all([
        Grievance.countDocuments(filter),
        Grievance.find(filter)
          .populate("assignedDepartment", "name code")
          .populate("assignedOfficer", "name email")
          .sort(sortSpec)
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum)
          .lean(),
      ]);
    }

    const citizensMap = await fetchCitizensMap(docs);

    const districtsAgg = await Grievance.aggregate([
      { $match: { status: { $ne: "DRAFT" }, location: { $exists: true, $ne: "" } } },
      { $group: { _id: "$locationKey", label: { $first: "$location" } } },
      { $sort: { label: 1 } },
      { $limit: 50 },
    ]);

    return res.json({
      grievances: docs.map((g) => serializeGrievance(g, citizensMap)),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
      districts: districtsAgg.map((d) => d.label).filter(Boolean),
    });
  } catch (error) {
    console.error("List grievances error:", error);
    return res.status(500).json({ message: "Failed to load grievances" });
  }
};

// ==========================================
// 3. GRIEVANCE DETAILS
// ==========================================

export const getGrievanceById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const grievance = await Grievance.findById(req.params.id)
      .populate("assignedDepartment", "name code description")
      .populate("assignedOfficer", "name email role isActive department")
      .populate("resolution.resolvedBy", "name email role")
      .populate("escalation.escalatedBy", "name email role")
      .lean();

    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    const citizensMap = await fetchCitizensMap([grievance]);
    const citizen = citizensMap.get(String(grievance.citizenId)) || {
      id: grievance.citizenId,
      name: "Unknown Citizen",
      email: null,
    };

    let duplicateRecords = [];
    if (Array.isArray(grievance.possibleDuplicates) && grievance.possibleDuplicates.length > 0) {
      duplicateRecords = await Grievance.find({
        referenceNumber: { $in: grievance.possibleDuplicates },
        status: { $ne: "DRAFT" },
      })
        .select("referenceNumber category location status createdAt")
        .lean();
    }

    return res.json({
      grievance: {
        ...grievance,
        citizen,
        status: getEffectiveStatus(grievance.status),
        priority: getEffectivePriority(grievance.priority),
        allowedNextStatuses: ALLOWED_TRANSITIONS[getEffectiveStatus(grievance.status)] || [],
        duplicateRecords,
        evidence: Array.isArray(grievance.evidence) ? grievance.evidence : [],
        internalNotes: Array.isArray(grievance.internalNotes)
          ? [...grievance.internalNotes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          : [],
        statusHistory: Array.isArray(grievance.statusHistory)
          ? [...grievance.statusHistory].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          : [],
      },
    });
  } catch (error) {
    console.error("Get grievance detail error:", error);
    return res.status(500).json({ message: "Failed to load grievance details" });
  }
};

// ==========================================
// 4. UPDATE STATUS
// ==========================================

export const updateGrievanceStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const { status, note = "", reason = "", resolution = "" } = req.body || {};
    const targetStatus = typeof status === "string" ? status.toUpperCase().trim() : "";

    if (!VALID_STATUSES.includes(targetStatus)) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    const grievance = await Grievance.findById(req.params.id);

    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    const previousStatus = getEffectiveStatus(grievance.status);

    if (previousStatus === targetStatus) {
      return res.status(400).json({ message: `Grievance is already ${targetStatus}` });
    }

    const allowed = ALLOWED_TRANSITIONS[previousStatus] || [];
    if (!allowed.includes(targetStatus)) {
      return res.status(400).json({
        message: `Transition from ${previousStatus} to ${targetStatus} is not allowed`,
      });
    }

    const trimmedNote = typeof note === "string" ? note.trim() : "";
    const trimmedReason = typeof reason === "string" ? reason.trim() : "";
    const trimmedResolution = typeof resolution === "string" ? resolution.trim() : "";

    if (targetStatus === "REJECTED") {
      const finalReason = trimmedReason || trimmedNote;
      if (!finalReason) {
        return res.status(400).json({
          message: "A rejection reason is required",
        });
      }
      grievance.rejectionReason = finalReason;
    }

    if (targetStatus === "RESOLVED" || targetStatus === "CLOSED") {
      // Extension 03: Grievance must stay open until all linked tasks are complete
      const incompleteTasks = (grievance.tasks || []).filter(
        (t) => t.status !== "COMPLETED"
      );
      if (incompleteTasks.length > 0) {
        return res.status(400).json({
          message: `Cannot ${targetStatus.toLowerCase()} grievance while ${incompleteTasks.length} linked task(s) remain incomplete: ${incompleteTasks
            .map((t) => `${t.taskId} (${t.status})`)
            .join(", ")}`,
        });
      }
    }

    if (targetStatus === "RESOLVED") {
      const finalResolution = trimmedResolution || trimmedNote;
      if (!finalResolution) {
        return res.status(400).json({
          message: "A resolution description is required",
        });
      }
      const now = new Date();
      grievance.repairedAt = now;
      grievance.resolution = {
        summary: finalResolution,
        resolvedBy: req.user._id,
        resolvedAt: now,
      };
    }

    if (targetStatus === "ESCALATED") {
      const finalReason = trimmedReason || trimmedNote;
      if (!finalReason) {
        return res.status(400).json({
          message: "An escalation reason is required",
        });
      }
      grievance.escalation = {
        isEscalated: true,
        reason: finalReason,
        escalatedBy: req.user._id,
        escalatedAt: new Date(),
        level: (grievance.escalation?.level || 0) + 1,
      };
    }

    if (["RESOLVED", "REJECTED"].includes(previousStatus) && !(trimmedNote || trimmedReason)) {
      return res.status(400).json({
        message: "A reason is required to reopen a closed grievance",
      });
    }

    const historyNote =
      targetStatus === "REJECTED"
        ? grievance.rejectionReason
        : targetStatus === "RESOLVED"
          ? grievance.resolution.summary
          : targetStatus === "ESCALATED"
            ? grievance.escalation.reason
            : trimmedNote || trimmedReason || `Status changed from ${previousStatus} to ${targetStatus}`;

    grievance.status = targetStatus;
    grievance.statusHistory.push({
      previousStatus,
      newStatus: targetStatus,
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedByRole: req.user.role,
      note: historyNote,
      timestamp: new Date(),
    });

    await grievance.save();

    return res.json({
      message: `Status updated to ${targetStatus}`,
      grievance: {
        _id: grievance._id,
        status: grievance.status,
        resolution: grievance.resolution,
        rejectionReason: grievance.rejectionReason,
        escalation: grievance.escalation,
        statusHistory: grievance.statusHistory,
      },
    });
  } catch (error) {
    console.error("Update status error:", error);
    return res.status(500).json({ message: "Failed to update grievance status" });
  }
};

// ==========================================
// 5. UPDATE PRIORITY
// ==========================================

export const updateGrievancePriority = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const { priority, note = "" } = req.body || {};
    const targetPriority = typeof priority === "string" ? priority.toUpperCase().trim() : "";

    if (!VALID_PRIORITIES.includes(targetPriority)) {
      return res.status(400).json({
        message: `Priority must be one of: ${VALID_PRIORITIES.join(", ")}`,
      });
    }

    const grievance = await Grievance.findById(req.params.id);

    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    const previousPriority = getEffectivePriority(grievance.priority);
    if (previousPriority === targetPriority) {
      return res.status(400).json({ message: `Priority is already ${targetPriority}` });
    }

    grievance.priority = targetPriority;
    grievance.statusHistory.push({
      previousStatus: grievance.status,
      newStatus: grievance.status,
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedByRole: req.user.role,
      note: (typeof note === "string" && note.trim())
        ? `Priority changed from ${previousPriority} to ${targetPriority}: ${note.trim()}`
        : `Priority changed from ${previousPriority} to ${targetPriority}`,
      timestamp: new Date(),
    });

    await grievance.save();

    return res.json({
      message: `Priority updated to ${targetPriority}`,
      priority: grievance.priority,
    });
  } catch (error) {
    console.error("Update priority error:", error);
    return res.status(500).json({ message: "Failed to update priority" });
  }
};

// ==========================================
// 6. ASSIGN DEPARTMENT / OFFICER
// ==========================================

export const assignGrievance = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const { departmentId, officerId, note = "" } = req.body || {};

    if (departmentId === undefined && officerId === undefined) {
      return res.status(400).json({
        message: "Provide departmentId or officerId to update assignment",
      });
    }

    const grievance = await Grievance.findById(req.params.id);
    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    const auditParts = [];

    if (departmentId !== undefined) {
      if (departmentId === null || departmentId === "") {
        grievance.assignedDepartment = null;
        auditParts.push("Department cleared");
      } else {
        if (!mongoose.isValidObjectId(departmentId)) {
          return res.status(400).json({ message: "Invalid department ID" });
        }
        const department = await Department.findById(departmentId);
        if (!department || !department.isActive) {
          return res.status(404).json({ message: "Active department not found" });
        }
        grievance.assignedDepartment = department._id;
        auditParts.push(`Assigned to department: ${department.name}`);
      }
    }

    if (officerId !== undefined) {
      if (officerId === null || officerId === "") {
        grievance.assignedOfficer = null;
        auditParts.push("Officer unassigned");
      } else {
        if (!mongoose.isValidObjectId(officerId)) {
          return res.status(400).json({ message: "Invalid officer ID" });
        }
        const officer = await User.findOne({
          _id: officerId,
          role: "OFFICER",
          isActive: { $ne: false },
        }).select("name email department");

        if (!officer) {
          return res.status(404).json({ message: "Active officer not found" });
        }
        grievance.assignedOfficer = officer._id;
        auditParts.push(`Assigned to officer: ${officer.name}`);

        if (departmentId === undefined && !grievance.assignedDepartment && officer.department) {
          grievance.assignedDepartment = officer.department;
        }
      }
    }

    const noteSuffix = typeof note === "string" && note.trim() ? ` (${note.trim()})` : "";
    grievance.statusHistory.push({
      previousStatus: grievance.status,
      newStatus: grievance.status,
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedByRole: req.user.role,
      note: `${auditParts.join("; ")}${noteSuffix}`,
      timestamp: new Date(),
    });

    await grievance.save();

    const updated = await Grievance.findById(grievance._id)
      .populate("assignedDepartment", "name code")
      .populate("assignedOfficer", "name email")
      .lean();

    return res.json({
      message: "Assignment updated successfully",
      assignedDepartment: updated.assignedDepartment,
      assignedOfficer: updated.assignedOfficer,
    });
  } catch (error) {
    console.error("Assign grievance error:", error);
    return res.status(500).json({ message: "Failed to assign grievance" });
  }
};

// ==========================================
// 7. ADD INTERNAL NOTE
// ==========================================

export const addInternalNote = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const { note } = req.body || {};
    if (typeof note !== "string" || !note.trim()) {
      return res.status(400).json({ message: "Note content is required" });
    }

    if (note.trim().length > 2000) {
      return res.status(400).json({ message: "Note cannot exceed 2000 characters" });
    }

    const grievance = await Grievance.findById(req.params.id);
    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    const newNote = {
      note: note.trim(),
      authorId: req.user._id,
      authorName: req.user.name,
      authorRole: req.user.role,
      createdAt: new Date(),
    };

    grievance.internalNotes.push(newNote);
    await grievance.save();

    return res.status(201).json({
      message: "Internal note added",
      note: grievance.internalNotes[grievance.internalNotes.length - 1],
    });
  } catch (error) {
    console.error("Add internal note error:", error);
    return res.status(500).json({ message: "Failed to add internal note" });
  }
};

// ==========================================
// 8. ESCALATE GRIEVANCE
// ==========================================

export const escalateGrievance = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid grievance ID" });
    }

    const { reason, priority } = req.body || {};
    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({ message: "Escalation reason is required" });
    }

    const grievance = await Grievance.findById(req.params.id);
    if (!grievance || grievance.status === "DRAFT") {
      return res.status(404).json({ message: "Grievance not found" });
    }

    if (["RESOLVED", "REJECTED"].includes(grievance.status)) {
      return res.status(400).json({
        message: "Cannot escalate a resolved or rejected grievance",
      });
    }

    const previousStatus = getEffectiveStatus(grievance.status);
    const nextLevel = (grievance.escalation?.level || 0) + 1;

    grievance.status = "ESCALATED";
    grievance.escalation = {
      isEscalated: true,
      reason: reason.trim(),
      escalatedBy: req.user._id,
      escalatedAt: new Date(),
      level: nextLevel,
    };

    if (priority && VALID_PRIORITIES.includes(String(priority).toUpperCase())) {
      grievance.priority = String(priority).toUpperCase();
    } else if (["LOW", "MEDIUM"].includes(getEffectivePriority(grievance.priority))) {
      grievance.priority = "HIGH";
    }

    grievance.statusHistory.push({
      previousStatus,
      newStatus: "ESCALATED",
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedByRole: req.user.role,
      note: `Escalated (Level ${nextLevel}): ${reason.trim()}`,
      timestamp: new Date(),
    });

    await grievance.save();

    return res.json({
      message: `Grievance escalated to Level ${nextLevel}`,
      status: grievance.status,
      priority: grievance.priority,
      escalation: grievance.escalation,
    });
  } catch (error) {
    console.error("Escalate grievance error:", error);
    return res.status(500).json({ message: "Failed to escalate grievance" });
  }
};

// ==========================================
// 9. OFFICER MANAGEMENT
// ==========================================

export const listOfficers = async (req, res) => {
  try {
    const officers = await User.find({ role: "OFFICER" })
      .select("-password")
      .populate("department", "name code")
      .sort({ createdAt: -1 })
      .lean();

    const workloadAgg = await Grievance.aggregate([
      {
        $match: {
          status: { $ne: "DRAFT" },
          assignedOfficer: { $ne: null },
        },
      },
      {
        $group: {
          _id: "$assignedOfficer",
          totalAssigned: { $sum: 1 },
          pendingAssigned: {
            $sum: {
              $cond: [{ $in: ["$status", [...PENDING_STATUSES, ...REVIEW_STATUSES, "ESCALATED"]] }, 1, 0],
            },
          },
          resolvedAssigned: {
            $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] },
          },
        },
      },
    ]);

    const workloadMap = new Map(workloadAgg.map((w) => [String(w._id), w]));

    const result = officers.map((officer) => {
      const counts = workloadMap.get(String(officer._id)) || {
        totalAssigned: 0,
        pendingAssigned: 0,
        resolvedAssigned: 0,
      };
      return {
        _id: officer._id,
        name: officer.name,
        email: officer.email,
        role: officer.role,
        department: officer.department || null,
        isActive: officer.isActive !== false,
        createdAt: officer.createdAt,
        grievanceCounts: {
          total: counts.totalAssigned,
          active: counts.pendingAssigned,
          resolved: counts.resolvedAssigned,
        },
      };
    });

    return res.json({ officers: result });
  } catch (error) {
    console.error("List officers error:", error);
    return res.status(500).json({ message: "Failed to load officers" });
  }
};

export const createOfficer = async (req, res) => {
  try {
    const { name, email, password, departmentId } = req.body || {};

    if (
      typeof name !== "string" ||
      !name.trim() ||
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        message: "Name, email, and password are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({
        message: "A user with this email already exists",
      });
    }

    let validDepartmentId = null;
    if (departmentId) {
      if (!mongoose.isValidObjectId(departmentId)) {
        return res.status(400).json({ message: "Invalid department ID" });
      }
      const dept = await Department.findById(departmentId);
      if (!dept || !dept.isActive) {
        return res.status(404).json({ message: "Active department not found" });
      }
      validDepartmentId = dept._id;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    // Explicitly force role to OFFICER; never accept arbitrary role from client.
    const officer = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "OFFICER",
      department: validDepartmentId,
      isActive: true,
    });

    const populated = await User.findById(officer._id)
      .select("-password")
      .populate("department", "name code")
      .lean();

    return res.status(201).json({
      message: "Officer account created successfully",
      officer: {
        ...populated,
        grievanceCounts: { total: 0, active: 0, resolved: 0 },
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "A user with this email already exists" });
    }
    console.error("Create officer error:", error);
    return res.status(500).json({ message: "Failed to create officer" });
  }
};

export const updateOfficer = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid officer ID" });
    }

    const { name, departmentId, isActive } = req.body || {};

    const officer = await User.findOne({
      _id: req.params.id,
      role: "OFFICER",
    });

    if (!officer) {
      return res.status(404).json({ message: "Officer not found" });
    }

    if (typeof name === "string" && name.trim()) {
      officer.name = name.trim();
    }

    if (departmentId !== undefined) {
      if (departmentId === null || departmentId === "") {
        officer.department = null;
      } else {
        if (!mongoose.isValidObjectId(departmentId)) {
          return res.status(400).json({ message: "Invalid department ID" });
        }
        const dept = await Department.findById(departmentId);
        if (!dept) {
          return res.status(404).json({ message: "Department not found" });
        }
        officer.department = dept._id;
      }
    }

    if (typeof isActive === "boolean") {
      officer.isActive = isActive;
    }

    await officer.save();

    const populated = await User.findById(officer._id)
      .select("-password")
      .populate("department", "name code")
      .lean();

    return res.json({
      message: "Officer updated successfully",
      officer: populated,
    });
  } catch (error) {
    console.error("Update officer error:", error);
    return res.status(500).json({ message: "Failed to update officer" });
  }
};

// ==========================================
// 10. DEPARTMENT MANAGEMENT
// ==========================================

export const listDepartments = async (req, res) => {
  try {
    const departments = await Department.find({}).sort({ name: 1 }).lean();

    const [grievanceCountsAgg, officerCountsAgg] = await Promise.all([
      Grievance.aggregate([
        {
          $match: {
            status: { $ne: "DRAFT" },
            assignedDepartment: { $ne: null },
          },
        },
        {
          $group: {
            _id: "$assignedDepartment",
            total: { $sum: 1 },
            pending: {
              $sum: {
                $cond: [{ $in: ["$status", [...PENDING_STATUSES, ...REVIEW_STATUSES, "ESCALATED"]] }, 1, 0],
              },
            },
            resolved: {
              $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] },
            },
          },
        },
      ]),
      User.aggregate([
        { $match: { role: "OFFICER", department: { $ne: null } } },
        { $group: { _id: "$department", count: { $sum: 1 } } },
      ]),
    ]);

    const grievanceMap = new Map(grievanceCountsAgg.map((g) => [String(g._id), g]));
    const officerMap = new Map(officerCountsAgg.map((o) => [String(o._id), o.count]));

    const result = departments.map((dept) => {
      const gCounts = grievanceMap.get(String(dept._id)) || { total: 0, pending: 0, resolved: 0 };
      return {
        ...dept,
        officerCount: officerMap.get(String(dept._id)) || 0,
        grievanceCounts: {
          total: gCounts.total,
          active: gCounts.pending,
          resolved: gCounts.resolved,
        },
      };
    });

    return res.json({ departments: result });
  } catch (error) {
    console.error("List departments error:", error);
    return res.status(500).json({ message: "Failed to load departments" });
  }
};

export const createDepartment = async (req, res) => {
  try {
    const { name, code, description = "", categories = [] } = req.body || {};

    if (typeof name !== "string" || !name.trim() || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        message: "Department name and code are required",
      });
    }

    const normalizedCode = code.trim().toUpperCase().replace(/\s+/g, "_");
    const sanitizedCategories = Array.isArray(categories)
      ? categories
          .map((c) => String(c).toUpperCase().trim())
          .filter((c) => VALID_CATEGORIES.includes(c))
      : [];

    const existing = await Department.findOne({
      $or: [{ name: name.trim() }, { code: normalizedCode }],
    });

    if (existing) {
      return res.status(409).json({
        message: "A department with this name or code already exists",
      });
    }

    const department = await Department.create({
      name: name.trim(),
      code: normalizedCode,
      description: typeof description === "string" ? description.trim() : "",
      categories: sanitizedCategories,
      isActive: true,
    });

    return res.status(201).json({
      message: "Department created successfully",
      department: {
        ...department.toObject(),
        officerCount: 0,
        grievanceCounts: { total: 0, active: 0, resolved: 0 },
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "A department with this name or code already exists",
      });
    }
    console.error("Create department error:", error);
    return res.status(500).json({ message: "Failed to create department" });
  }
};

export const updateDepartment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid department ID" });
    }

    const { name, description, categories, isActive } = req.body || {};
    const department = await Department.findById(req.params.id);

    if (!department) {
      return res.status(404).json({ message: "Department not found" });
    }

    if (typeof name === "string" && name.trim()) {
      department.name = name.trim();
    }
    if (typeof description === "string") {
      department.description = description.trim();
    }
    if (Array.isArray(categories)) {
      department.categories = categories
        .map((c) => String(c).toUpperCase().trim())
        .filter((c) => VALID_CATEGORIES.includes(c));
    }
    if (typeof isActive === "boolean") {
      department.isActive = isActive;
    }

    await department.save();

    return res.json({
      message: "Department updated successfully",
      department,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Department name already exists" });
    }
    console.error("Update department error:", error);
    return res.status(500).json({ message: "Failed to update department" });
  }
};

// ==========================================
// 11. ANALYTICS
// ==========================================

export const getAnalytics = async (req, res) => {
  try {
    const baseMatch = { status: { $ne: "DRAFT" } };
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setUTCDate(1);
    twelveMonthsAgo.setUTCHours(0, 0, 0, 0);
    twelveMonthsAgo.setUTCMonth(twelveMonthsAgo.getUTCMonth() - 11);

    const [
      byCategoryAgg,
      byStatusAgg,
      byPriorityAgg,
      byDistrictAgg,
      monthlySubmittedAgg,
      monthlyResolvedAgg,
      summaryAgg,
      avgResolutionAgg,
      deptWorkloadAgg,
      officerWorkloadAgg,
    ] = await Promise.all([
      Grievance.aggregate([
        { $match: baseMatch },
        { $group: { _id: { $ifNull: ["$category", "OTHER"] }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Grievance.aggregate([
        { $match: baseMatch },
        { $group: { _id: { $ifNull: ["$status", "SUBMITTED"] }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Grievance.aggregate([
        { $match: baseMatch },
        { $group: { _id: { $ifNull: ["$priority", "MEDIUM"] }, count: { $sum: 1 } } },
      ]),
      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: { $ifNull: ["$locationKey", "unspecified"] },
            label: { $first: { $ifNull: ["$location", "Unspecified"] } },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ]),
      Grievance.aggregate([
        { $match: { ...baseMatch, createdAt: { $gte: twelveMonthsAgo } } },
        {
          $group: {
            _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
      ]),
      Grievance.aggregate([
        {
          $match: {
            status: "RESOLVED",
            "resolution.resolvedAt": { $gte: twelveMonthsAgo },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: "$resolution.resolvedAt" },
              month: { $month: "$resolution.resolvedAt" },
            },
            count: { $sum: 1 },
          },
        },
      ]),
      Grievance.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            resolved: { $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] } },
            escalated: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $eq: ["$status", "ESCALATED"] },
                      { $eq: ["$escalation.isEscalated", true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            sensitive: { $sum: { $cond: [{ $eq: ["$sensitive", true] }, 1, 0] } },
          },
        },
      ]),
      Grievance.aggregate([
        {
          $match: {
            status: "RESOLVED",
            "resolution.resolvedAt": { $type: "date" },
          },
        },
        {
          $project: {
            diffMs: { $subtract: ["$resolution.resolvedAt", "$createdAt"] },
          },
        },
        { $group: { _id: null, avgMs: { $avg: "$diffMs" } } },
      ]),
      Grievance.aggregate([
        { $match: { ...baseMatch, assignedDepartment: { $ne: null } } },
        {
          $group: {
            _id: "$assignedDepartment",
            total: { $sum: 1 },
            resolved: { $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] } },
            pending: {
              $sum: {
                $cond: [{ $in: ["$status", [...PENDING_STATUSES, ...REVIEW_STATUSES, "ESCALATED"]] }, 1, 0],
              },
            },
          },
        },
        {
          $lookup: {
            from: "departments",
            localField: "_id",
            foreignField: "_id",
            as: "dept",
          },
        },
        { $unwind: { path: "$dept", preserveNullAndEmptyArrays: true } },
        { $sort: { total: -1 } },
      ]),
      Grievance.aggregate([
        { $match: { ...baseMatch, assignedOfficer: { $ne: null } } },
        {
          $group: {
            _id: "$assignedOfficer",
            total: { $sum: 1 },
            resolved: { $sum: { $cond: [{ $eq: ["$status", "RESOLVED"] }, 1, 0] } },
            pending: {
              $sum: {
                $cond: [{ $in: ["$status", [...PENDING_STATUSES, ...REVIEW_STATUSES, "ESCALATED"]] }, 1, 0],
              },
            },
          },
        },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "officer",
          },
        },
        { $unwind: { path: "$officer", preserveNullAndEmptyArrays: true } },
        { $sort: { total: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const summary = summaryAgg[0] || { total: 0, resolved: 0, escalated: 0, sensitive: 0 };
    const averageResolutionHours = avgResolutionAgg[0]?.avgMs != null
      ? Number((avgResolutionAgg[0].avgMs / (1000 * 60 * 60)).toFixed(1))
      : null;

    const priorityMap = new Map(byPriorityAgg.map((r) => [r._id, r.count]));

    return res.json({
      resolutionMetrics: {
        totalGrievances: summary.total,
        resolvedCount: summary.resolved,
        resolutionRate: summary.total > 0 ? Number(((summary.resolved / summary.total) * 100).toFixed(1)) : 0,
        escalationRate: summary.total > 0 ? Number(((summary.escalated / summary.total) * 100).toFixed(1)) : 0,
        sensitiveCount: summary.sensitive,
        averageResolutionHours,
      },
      byCategory: byCategoryAgg.map((r) => ({ category: r._id, count: r.count })),
      byStatus: byStatusAgg.map((r) => ({ status: r._id, count: r.count })),
      byPriority: VALID_PRIORITIES.map((p) => ({ priority: p, count: priorityMap.get(p) || 0 })),
      byDistrict: byDistrictAgg.map((r) => ({ location: r.label || r._id, count: r.count })),
      monthlySubmissions: buildMonthSeries(monthlySubmittedAgg, 12),
      monthlyResolved: buildMonthSeries(monthlyResolvedAgg, 12),
      departmentWorkload: deptWorkloadAgg.map((d) => ({
        departmentId: d._id,
        name: d.dept?.name || "Unknown Department",
        code: d.dept?.code || "—",
        total: d.total,
        pending: d.pending,
        resolved: d.resolved,
      })),
      officerWorkload: officerWorkloadAgg.map((o) => ({
        officerId: o._id,
        name: o.officer?.name || "Unknown Officer",
        email: o.officer?.email || null,
        total: o.total,
        pending: o.pending,
        resolved: o.resolved,
      })),
    });
  } catch (error) {
    console.error("Analytics error:", error);
    return res.status(500).json({ message: "Failed to load analytics" });
  }
};

// ==========================================
// 12. ADMIN NOTIFICATIONS
// ==========================================

export const listNotifications = async (req, res) => {
  try {
    const limitNum = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const unreadOnly = req.query.unreadOnly === "true";
    const userId = req.user._id;

    const baseFilter = { targetRoles: "ADMIN" };
    const queryFilter = unreadOnly
      ? { ...baseFilter, readBy: { $ne: userId } }
      : baseFilter;

    const [docs, unreadCount] = await Promise.all([
      Notification.find(queryFilter)
        .sort({ createdAt: -1 })
        .limit(limitNum)
        .lean(),
      Notification.countDocuments({
        ...baseFilter,
        readBy: { $ne: userId },
      }),
    ]);

    const notifications = docs.map((n) => ({
      _id: n._id,
      type: n.type,
      title: n.title,
      message: n.message,
      grievanceId: n.grievanceId,
      referenceNumber: n.referenceNumber,
      category: n.category,
      location: n.location,
      sensitive: Boolean(n.sensitive),
      needsHumanReview: Boolean(n.needsHumanReview),
      isRead: Array.isArray(n.readBy)
        ? n.readBy.some((id) => String(id) === String(userId))
        : false,
      createdAt: n.createdAt,
    }));

    return res.json({
      notifications,
      unreadCount,
    });
  } catch (error) {
    console.error("List notifications error:", error);
    return res.status(500).json({ message: "Failed to load notifications" });
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid notification ID" });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, targetRoles: "ADMIN" },
      { $addToSet: { readBy: req.user._id } },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.status(404).json({ message: "Notification not found" });
    }

    const unreadCount = await Notification.countDocuments({
      targetRoles: "ADMIN",
      readBy: { $ne: req.user._id },
    });

    return res.json({
      message: "Notification marked as read",
      unreadCount,
    });
  } catch (error) {
    console.error("Mark notification read error:", error);
    return res.status(500).json({ message: "Failed to update notification" });
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { targetRoles: "ADMIN", readBy: { $ne: req.user._id } },
      { $addToSet: { readBy: req.user._id } }
    );

    return res.json({
      message: "All notifications marked as read",
      unreadCount: 0,
    });
  } catch (error) {
    console.error("Mark all notifications read error:", error);
    return res.status(500).json({ message: "Failed to update notifications" });
  }
};
