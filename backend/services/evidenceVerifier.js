import crypto from "crypto";
import sharp from "sharp";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import Grievance from "../models/Grievance.js";

/**
 * Extension 04: Field verification and anti-spoofing.
 * Compares original complaint, before/after photos, location, and timestamps.
 * Never treats missing metadata as proof of cheating; routes doubtful evidence to human review.
 */

function decodeDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return Buffer.from(dataUrl, "utf-8");
  return Buffer.from(match[2], "base64");
}

function extractImageDimensions(buf) {
  if (!buf || buf.length < 24) return { width: null, height: null };
  // PNG header: 89 50 4E 47 ... IHDR width@16, height@20
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // JPEG SOF0/SOF2 marker scan
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] === 0xff) {
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          };
        }
        const len = buf.readUInt16BE(i + 2);
        i += 2 + len;
      } else {
        i++;
      }
    }
  }
  return { width: null, height: null };
}

async function computePhotoMeta(photo) {
  const buf = decodeDataUrl(photo?.dataUrl);
  const hash = buf
    ? crypto.createHash("sha256").update(buf).digest("hex")
    : crypto.createHash("sha256").update(String(photo?.label || "")).digest("hex");

  let width = photo?.width || null;
  let height = photo?.height || null;
  let dhash = null;

  if (buf && buf.length > 0) {
    try {
      const meta = await sharp(buf).metadata();
      width = width || meta.width || null;
      height = height || meta.height || null;

      // 64-bit difference hash (dHash) on decoded 9x8 grayscale pixels
      const pixels = await sharp(buf)
        .resize(9, 8, { fit: "fill" })
        .grayscale()
        .raw()
        .toBuffer();

      let bits = "";
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const left = pixels[row * 9 + col];
          const right = pixels[row * 9 + col + 1];
          bits += left < right ? "1" : "0";
        }
      }
      dhash = bits;
    } catch {
      const dims = extractImageDimensions(buf);
      width = width || dims.width || null;
      height = height || dims.height || null;
    }
  }

  return {
    label: photo?.label || "Photo",
    dataUrl: photo?.dataUrl || "",
    hash,
    fingerprint: dhash || hash.slice(0, 16),
    dhash,
    byteSize: buf ? buf.length : 0,
    width,
    height,
    lat: typeof photo?.lat === "number" ? photo.lat : null,
    lng: typeof photo?.lng === "number" ? photo.lng : null,
    capturedAt: photo?.capturedAt ? new Date(photo.capturedAt) : null,
  };
}

function hammingDistance(bitsA, bitsB) {
  if (!bitsA || !bitsB || bitsA.length !== bitsB.length) return null;
  let dist = 0;
  for (let i = 0; i < bitsA.length; i++) {
    if (bitsA[i] !== bitsB[i]) dist++;
  }
  return dist;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function runVisionComparison(beforeDataUrl, afterDataUrl, complaintText) {
  if (
    !process.env.GOOGLE_API_KEY ||
    !beforeDataUrl?.startsWith("data:image/") ||
    !afterDataUrl?.startsWith("data:image/")
  ) {
    return null;
  }
  try {
    const visionModel = new ChatGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      temperature: 0,
    });
    const res = await visionModel.invoke([
      [
        "human",
        [
          {
            type: "text",
            text: `Compare the BEFORE and AFTER field photos for this civic grievance: "${complaintText}". In 2 concise sentences, describe what appears to have changed and any uncertainty. Never claim definitive proof of repair or fraud.`,
          },
          { type: "image_url", image_url: beforeDataUrl },
          { type: "image_url", image_url: afterDataUrl },
        ],
      ],
    ]);
    return typeof res.content === "string" ? res.content.trim() : null;
  } catch {
    return null;
  }
}

export async function verifyFieldRepair(
  grievanceId,
  { beforePhoto, afterPhoto, notes = "", submittedBy = "Field Officer" }
) {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  const before = await computePhotoMeta(beforePhoto);
  const after = await computePhotoMeta(afterPhoto);
  const dhashDistance = hammingDistance(before.dhash, after.dhash);

  const matched = [];
  const suspicious = [];
  const uncertain = [];
  let distanceMeters = null;

  // 1. Check identical photo reuse (before == after) or perceptual dHash similarity
  if (before.hash === after.hash) {
    suspicious.push(
      "After photo is an exact byte-for-byte duplicate of the before photo (reused photograph)."
    );
  } else if (dhashDistance !== null && dhashDistance <= 4 && before.width > 8 && after.width > 8) {
    suspicious.push(
      `After photo perceptual hash is visually near-identical to the before photo (dHash Hamming distance ${dhashDistance}/64), indicating a re-saved or minimally altered copy.`
    );
  } else {
    matched.push("Before and after photos are visually distinct image files.");
  }

  // 2. Check if after photo was reused from another grievance in the database
  const otherCases = await Grievance.find({
    _id: { $ne: grievance._id },
    "fieldVerifications.afterPhoto.hash": after.hash,
  })
    .select("referenceNumber")
    .limit(3)
    .lean();

  if (otherCases.length > 0) {
    suspicious.push(
      `After photo hash matches an already-submitted photo from case(s): ${otherCases
        .map((c) => c.referenceNumber)
        .join(", ")} (reused photograph).`
    );
  }

  // 3. Check for cropped copy indicators (same aspect/significant size drop or explicit crop flag)
  if (
    before.width &&
    before.height &&
    after.width &&
    after.height &&
    before.hash !== after.hash
  ) {
    const beforePixels = before.width * before.height;
    const afterPixels = after.width * after.height;
    if (
      afterPixels < beforePixels * 0.65 &&
      (after.width < before.width || after.height < before.height)
    ) {
      suspicious.push(
        `After photo resolution (${after.width}x${after.height}) is significantly smaller than before photo (${before.width}x${before.height}), which may indicate a cropped copy.`
      );
    } else {
      matched.push(
        `Image dimensions consistent (${before.width}x${before.height} -> ${after.width}x${after.height}).`
      );
    }
  }

  // 4. Location comparison
  if (
    before.lat !== null &&
    before.lng !== null &&
    after.lat !== null &&
    after.lng !== null
  ) {
    distanceMeters = haversineMeters(before.lat, before.lng, after.lat, after.lng);
    if (distanceMeters > 250) {
      suspicious.push(
        `Location mismatch: after photo was captured ${distanceMeters}m away from the before photo coordinates.`
      );
    } else {
      matched.push(
        `GPS location matched within ${distanceMeters}m of the original site.`
      );
    }
  } else {
    uncertain.push(
      "GPS location metadata is missing on one or both photos. Missing location alone does not prove misconduct, but reduces verification certainty."
    );
  }

  // 5. Timestamp comparison
  if (!before.capturedAt || !after.capturedAt) {
    uncertain.push(
      "Timestamp metadata is missing on one or both photos. A missing timestamp is a reason to request additional evidence, not proof of spoofing."
    );
  } else if (after.capturedAt.getTime() < before.capturedAt.getTime()) {
    suspicious.push(
      `After photo timestamp (${after.capturedAt.toISOString()}) is earlier than the before photo (${before.capturedAt.toISOString()}).`
    );
  } else {
    matched.push(
      `Chronological order verified (after photo captured after before photo).`
    );
  }

  // 6. Image clarity / minimum payload check
  if (after.byteSize > 0 && after.byteSize < 400) {
    uncertain.push(
      "After photo payload is very small or unclear; requesting a clearer photograph is recommended."
    );
  }

  // Determine verdict
  let verdict = "PLAUSIBLE";
  if (suspicious.length > 0) {
    verdict = "DOUBTFUL_NEEDS_REVIEW";
  } else if (uncertain.length > 0) {
    verdict = "NEEDS_MORE_EVIDENCE";
  }

  const visionSummary = await runVisionComparison(
    before.dataUrl,
    after.dataUrl,
    grievance.description || grievance.complaint || ""
  );

  const baseExplanation =
    verdict === "PLAUSIBLE"
      ? `Plausible repair detected for ${grievance.category || "grievance"} at ${grievance.location || "site"}. Visuals, location, and timeline align, though human reviewer sign-off is still required before final closure.`
      : verdict === "DOUBTFUL_NEEDS_REVIEW"
        ? `Doubtful evidence flagged for human review: ${suspicious.join(" ")} An AI assessment alone cannot prove or disprove a repair.`
        : `Additional evidence requested: ${uncertain.join(" ")} Missing metadata does not prove cheating.`;

  const explanation = visionSummary
    ? `${baseExplanation} AI Vision Note: ${visionSummary}`
    : baseExplanation;

  const verificationId = `VER-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const record = {
    verificationId,
    submittedBy,
    submittedAt: new Date(),
    notes,
    beforePhoto: {
      label: before.label,
      dataUrl: before.dataUrl,
      hash: before.hash,
      fingerprint: before.fingerprint,
      width: before.width,
      height: before.height,
      lat: before.lat,
      lng: before.lng,
      capturedAt: before.capturedAt,
    },
    afterPhoto: {
      label: after.label,
      dataUrl: after.dataUrl,
      hash: after.hash,
      fingerprint: after.fingerprint,
      width: after.width,
      height: after.height,
      lat: after.lat,
      lng: after.lng,
      capturedAt: after.capturedAt,
    },
    comparison: {
      matched,
      suspicious,
      uncertain,
      verdict,
      explanation,
      distanceMeters,
    },
    humanReview: {
      status: verdict === "NEEDS_MORE_EVIDENCE" ? "MORE_EVIDENCE_REQUESTED" : "PENDING",
      reviewedBy: null,
      reviewedAt: null,
      note: "",
    },
  };

  grievance.fieldVerifications.push(record);
  if (verdict !== "PLAUSIBLE") {
    grievance.needsHumanReview = true;
  }

  grievance.statusHistory.push({
    previousStatus: grievance.status,
    newStatus: grievance.status,
    changedBy: null,
    changedByName: submittedBy,
    changedByRole: "OFFICER",
    note: `Field verification ${verificationId} submitted (${verdict}). ${explanation}`,
    timestamp: new Date(),
  });

  await grievance.save();
  return { grievance, verification: record };
}

export async function reviewFieldVerification(
  grievanceId,
  verificationId,
  { decision, note = "", reviewedBy = "Human Reviewer" }
) {
  const grievance = await Grievance.findById(grievanceId);
  if (!grievance) throw new Error("Grievance not found");

  const ver = grievance.fieldVerifications.find(
    (v) => v.verificationId === verificationId
  );
  if (!ver) throw new Error("Verification record not found");

  ver.humanReview.status = decision;
  ver.humanReview.reviewedBy = reviewedBy;
  ver.humanReview.reviewedAt = new Date();
  ver.humanReview.note = note;

  if (decision === "APPROVED") {
    grievance.needsHumanReview = false;
  } else {
    grievance.needsHumanReview = true;
  }

  grievance.statusHistory.push({
    previousStatus: grievance.status,
    newStatus: grievance.status,
    changedBy: null,
    changedByName: reviewedBy,
    changedByRole: "ADMIN",
    note: `Human reviewer decision on ${verificationId}: ${decision}${note ? ` — ${note}` : ""}`,
    timestamp: new Date(),
  });

  await grievance.save();
  return { grievance, verification: ver };
}
