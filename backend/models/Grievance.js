import mongoose from "mongoose";

const internalNoteSchema = new mongoose.Schema(
  {
    note: {
      type: String,
      required: true,
      trim: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    authorName: {
      type: String,
      required: true,
    },
    authorRole: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      required: true,
    },
    newStatus: {
      type: String,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    changedByName: {
      type: String,
      required: true,
    },
    changedByRole: {
      type: String,
      required: true,
    },
    note: {
      type: String,
      default: "",
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const grievanceSchema = new mongoose.Schema(
  {
    referenceNumber: {
      type: String,
      unique: true,
    },

    citizenId: {
      type: String,
      required: true,
      index: true,
    },

    complaint: String,
    category: {
      type: String,
      index: true,
    },
    description: String,
    location: String,
    locationKey: {
      type: String,
      index: true,
    },

    sensitive: {
      type: Boolean,
      default: false,
    },
    needsHumanReview: {
      type: Boolean,
      default: false,
    },

    evidence: {
      type: Array,
      default: [],
    },

    possibleDuplicates: {
      type: [String],
      default: [],
    },

    // Optional AI metadata stored for newly analyzed grievances.
    aiMetadata: {
      confidence: {
        type: Number,
        default: null,
      },
      language: {
        type: String,
        default: null,
      },
    },

    status: {
      type: String,
      default: "DRAFT",
      index: true,
    },

    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      default: "MEDIUM",
      index: true,
    },

    assignedDepartment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
      index: true,
    },

    assignedOfficer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    resolution: {
      summary: {
        type: String,
        default: "",
      },
      resolvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
      resolvedAt: {
        type: Date,
        default: null,
      },
    },

    rejectionReason: {
      type: String,
      default: "",
    },

    escalation: {
      isEscalated: {
        type: Boolean,
        default: false,
      },
      reason: {
        type: String,
        default: "",
      },
      escalatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
      escalatedAt: {
        type: Date,
        default: null,
      },
      level: {
        type: Number,
        default: 0,
      },
    },

    internalNotes: {
      type: [internalNoteSchema],
      default: [],
    },

    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

grievanceSchema.index({ createdAt: -1 });
grievanceSchema.index({ status: 1, category: 1, priority: 1 });

const Grievance = mongoose.model("Grievance", grievanceSchema);

export default Grievance;
