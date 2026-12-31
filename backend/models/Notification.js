import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        "NEW_GRIEVANCE",
        "SLA_ESCALATION",
        "DISPUTE_REOPENED",
        "HUMAN_INTERVENTION",
      ],
      default: "NEW_GRIEVANCE",
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
    },

    grievanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Grievance",
      required: true,
      index: true,
    },

    referenceNumber: {
      type: String,
      required: true,
    },

    category: {
      type: String,
      default: "OTHER",
    },

    location: {
      type: String,
      default: "",
    },

    sensitive: {
      type: Boolean,
      default: false,
    },

    needsHumanReview: {
      type: Boolean,
      default: false,
    },

    targetRoles: {
      type: [String],
      default: ["ADMIN"],
      index: true,
    },

    readBy: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ targetRoles: 1, createdAt: -1 });
notificationSchema.index({ readBy: 1 });

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
