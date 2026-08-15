const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: String },
    actorName: String,
    action: { type: String, required: true },
    resource: { type: String, required: true },
    resourceId: String,
    metadata: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true },
);

auditLogSchema.set("toJSON", {
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    return ret;
  },
});

module.exports = mongoose.model("AuditLog", auditLogSchema);
