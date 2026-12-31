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
      required: false,
      default: null,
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
    coordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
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
      urgencyReason: {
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
      ownerRole: {
        type: String,
        enum: ["DUTY_OFFICER", "SUPERVISOR", "SENIOR_OFFICER"],
        default: "DUTY_OFFICER",
      },
      needsHumanIntervention: {
        type: Boolean,
        default: false,
      },
      processedTriggers: {
        type: [String],
        default: [],
      },
    },

    // Extension 01: Policy & Schema Versioning
    categoryId: {
      type: String,
      default: "",
      index: true,
    },
    subcategory: {
      type: String,
      default: "",
    },
    taluka: {
      type: String,
      default: "Nanded",
      index: true,
    },
    policyVersion: {
      type: String,
      default: "V1",
    },
    assignedDepartmentCode: {
      type: String,
      default: "",
    },
    assignedDepartmentName: {
      type: String,
      default: "",
    },
    slaDays: {
      type: Number,
      default: 5,
    },
    originalSubmittedAt: {
      type: Date,
      default: null,
    },
    dueAt: {
      type: Date,
      default: null,
      index: true,
    },
    customFields: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    missingFields: {
      type: [
        {
          field_id: String,
          prompt: String,
          type: String,
          constraint: String,
        },
      ],
      default: [],
    },
    appliedPolicyMigrations: {
      type: [String],
      default: [],
    },

    // Extension 02: Adversarial Input & Identity Protection
    identityProtected: {
      type: Boolean,
      default: false,
    },
    securityAuditLogs: {
      type: [
        {
          actionAttempted: String,
          blockedReason: String,
          rawSnippet: String,
          source: {
            type: String,
            enum: ["CITIZEN_COMPLAINT", "RETRIEVED_DOCUMENT", "API_REQUEST"],
            default: "CITIZEN_COMPLAINT",
          },
          detectedAt: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },

    // Extension 03: Department Dependencies & Hand-off Loops
    tasks: {
      type: [
        {
          taskId: { type: String, required: true },
          title: { type: String, required: true },
          description: { type: String, default: "" },
          departmentId: { type: String, required: true },
          departmentName: { type: String, required: true },
          ownerName: { type: String, default: "" },
          priority: {
            type: String,
            enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
            default: "MEDIUM",
          },
          deadline: { type: Date, default: null },
          status: {
            type: String,
            enum: ["READY", "IN_PROGRESS", "BLOCKED", "COMPLETED", "ESCALATED"],
            default: "READY",
          },
          dependsOn: { type: [String], default: [] },
          transferHistory: {
            type: [
              {
                fromDepartmentId: String,
                fromDepartmentName: String,
                toDepartmentId: String,
                toDepartmentName: String,
                transferredBy: String,
                note: String,
                progressMade: { type: Boolean, default: false },
                timestamp: { type: Date, default: Date.now },
              },
            ],
            default: [],
          },
          loopDetected: { type: Boolean, default: false },
          loopStoppedAt: { type: Date, default: null },
          escalatedTo: { type: String, default: "" },
          completedAt: { type: Date, default: null },
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },

    // Extension 04: Field Verification & Anti-Spoofing
    fieldVerifications: {
      type: [
        {
          verificationId: String,
          submittedBy: String,
          submittedAt: { type: Date, default: Date.now },
          notes: { type: String, default: "" },
          beforePhoto: {
            label: String,
            dataUrl: String,
            hash: String,
            fingerprint: String,
            width: Number,
            height: Number,
            lat: Number,
            lng: Number,
            capturedAt: Date,
          },
          afterPhoto: {
            label: String,
            dataUrl: String,
            hash: String,
            fingerprint: String,
            width: Number,
            height: Number,
            lat: Number,
            lng: Number,
            capturedAt: Date,
          },
          comparison: {
            matched: { type: [String], default: [] },
            suspicious: { type: [String], default: [] },
            uncertain: { type: [String], default: [] },
            verdict: {
              type: String,
              enum: [
                "PLAUSIBLE",
                "NEEDS_MORE_EVIDENCE",
                "DOUBTFUL_NEEDS_REVIEW",
              ],
              default: "NEEDS_MORE_EVIDENCE",
            },
            explanation: { type: String, default: "" },
            distanceMeters: { type: Number, default: null },
          },
          humanReview: {
            status: {
              type: String,
              enum: ["PENDING", "APPROVED", "MORE_EVIDENCE_REQUESTED", "REJECTED"],
              default: "PENDING",
            },
            reviewedBy: String,
            reviewedAt: Date,
            note: { type: String, default: "" },
          },
        },
      ],
      default: [],
    },

    // Extension 05: Silent Citizens & Poor Connectivity
    clientRequestId: {
      type: String,
      default: null,
    },
    threadId: {
      type: String,
      default: null,
      index: true,
    },
    citizenEngagement: {
      lastPromptedAt: { type: Date, default: null },
      reminderCount: { type: Number, default: 0 },
      reminders: {
        type: [
          {
            sentAt: { type: Date, default: Date.now },
            channel: { type: String, default: "portal" },
            message: String,
          },
        ],
        default: [],
      },
      flaggedForHumanAttention: { type: Boolean, default: false },
      silenceReason: { type: String, default: "" },
    },

    // Extension 06: Hotspot / Repair Tracking
    repairedAt: {
      type: Date,
      default: null,
    },

    // Extension 07: Deadlines & Disputes
    deadlineHistory: {
      type: [
        {
          level: Number,
          ownerRole: String,
          departmentName: String,
          deadline: Date,
          reason: String,
          setAt: { type: Date, default: Date.now },
          missedAt: { type: Date, default: null },
        },
      ],
      default: [],
    },
    disputeHistory: {
      type: [
        {
          disputedBy: String,
          reason: String,
          supportingEvidence: { type: [String], default: [] },
          disputedAt: { type: Date, default: Date.now },
          reopenedFromStatus: String,
        },
      ],
      default: [],
    },
    officerHistory: {
      type: [
        {
          level: Number,
          ownerRole: String,
          officerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
          officerName: { type: String, default: "" },
          reason: { type: String, default: "" },
          assignedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    isDemo: {
      type: Boolean,
      default: false,
      index: true,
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
grievanceSchema.index(
  { citizenId: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } }
);

const Grievance = mongoose.model("Grievance", grievanceSchema);

export default Grievance;
