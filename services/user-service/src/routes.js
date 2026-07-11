const { randomUUID } = require("crypto");
const express = require("express");
const { z } = require("zod");
const {
  AppError,
  asyncHandler,
  authenticateJwt,
  escapeRegex,
  getPagination,
  requireRoles,
  toPaginatedResponse,
  validateRequest,
} = require("@internal/backend-core");
const Profile = require("./models/Profile");

const router = express.Router();
const text = (max) => z.string().trim().min(1).max(max);
const idParams = z.object({ addressId: text(80) });
const profileBody = z
  .object({
    name: text(120).optional(),
    phone: text(30).optional(),
    avatar: z.string().trim().url().max(1000).optional(),
    locale: text(20).optional(),
    timezone: text(80).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field is required");
const addressBody = z.object({
  label: text(80).optional(), name: text(120), phone: text(30), address: text(500),
  city: text(120), district: text(120), ward: text(120), isDefault: z.boolean().optional(),
}).strict();
const addressUpdateBody = addressBody.partial().refine((value) => Object.keys(value).length > 0, "At least one field is required");
const favoriteBody = z.object({ productId: text(120) }).strict();
const favoriteParams = z.object({ productId: text(120) });
const paymentBody = z.object({
  type: text(40), label: text(120), provider: text(120).optional(), last4: z.string().regex(/^\d{4}$/).optional(), isDefault: z.boolean().optional(),
}).strict();
const paymentParams = z.object({ paymentMethodId: text(80) });
const paginationQuery = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().trim().max(120).optional(),
});

const serialize = (profile) => {
  const value = profile.toObject ? profile.toObject() : profile;
  return {
    userId: value.userId, email: value.email, name: value.name,
    phone: value.phone, avatar: value.avatar, locale: value.locale, timezone: value.timezone,
    addresses: value.addresses || [], favoriteProductIds: value.favorites || [],
    paymentMethods: value.paymentMethods || [],
    createdAt: value.createdAt, updatedAt: value.updatedAt,
  };
};

const getProfile = async (auth) => Profile.findOneAndUpdate(
  { userId: auth.id },
  { $setOnInsert: { userId: auth.id, email: auth.email, name: auth.name || auth.email || "User", role: auth.role } },
  { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
);

const notFound = (resource) => new AppError(`${resource} not found`, 404, `${resource.toUpperCase().replaceAll(" ", "_")}_NOT_FOUND`);

router.get("/", (_req, res) => res.json({ service: "user-service", owns: ["profiles", "addresses", "favorites", "payment methods"] }));
router.get("/manifest", (_req, res) => res.json({
  service: "user-service",
  endpoints: ["GET /me", "PUT /me", "CRUD /me/addresses", "GET/POST/DELETE /me/favorites", "GET/POST/DELETE /me/payment-methods", "GET /admin/users", "GET /admin/users/:userId"],
}));

router.use(authenticateJwt);
router.get("/me", asyncHandler(async (req, res) => res.json(serialize(await getProfile(req.auth)))));
router.put("/me", validateRequest({ body: profileBody }), asyncHandler(async (req, res) => {
  await getProfile(req.auth);
  const profile = await Profile.findOneAndUpdate({ userId: req.auth.id }, { $set: req.validated.body }, { returnDocument: "after" });
  res.json(serialize(profile));
}));

router.get("/me/addresses", asyncHandler(async (req, res) => res.json({ data: (await getProfile(req.auth)).addresses })));
router.post("/me/addresses", validateRequest({ body: addressBody }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  if (req.validated.body.isDefault) profile.addresses.forEach((item) => { item.isDefault = false; });
  profile.addresses.push({ id: randomUUID(), ...req.validated.body });
  await profile.save();
  res.status(201).json(serialize(profile));
}));
router.put("/me/addresses/:addressId", validateRequest({ params: idParams, body: addressUpdateBody }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  const address = profile.addresses.find((item) => item.id === req.validated.params.addressId);
  if (!address) throw notFound("address");
  if (req.validated.body.isDefault) profile.addresses.forEach((item) => { item.isDefault = false; });
  Object.assign(address, req.validated.body);
  await profile.save();
  res.json(serialize(profile));
}));
router.delete("/me/addresses/:addressId", validateRequest({ params: idParams }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  const index = profile.addresses.findIndex((item) => item.id === req.validated.params.addressId);
  if (index < 0) throw notFound("address");
  profile.addresses.splice(index, 1);
  await profile.save();
  res.json(serialize(profile));
}));

router.get("/me/favorites", asyncHandler(async (req, res) => res.json({ data: (await getProfile(req.auth)).favorites })));
router.post("/me/favorites", validateRequest({ body: favoriteBody }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  if (!profile.favorites.includes(req.validated.body.productId)) { profile.favorites.push(req.validated.body.productId); await profile.save(); }
  res.status(201).json(serialize(profile));
}));
router.delete("/me/favorites/:productId", validateRequest({ params: favoriteParams }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  const index = profile.favorites.indexOf(req.validated.params.productId);
  if (index < 0) throw notFound("favorite");
  profile.favorites.splice(index, 1);
  await profile.save();
  res.json(serialize(profile));
}));

router.get("/me/payment-methods", asyncHandler(async (req, res) => res.json({ data: (await getProfile(req.auth)).paymentMethods })));
router.post("/me/payment-methods", validateRequest({ body: paymentBody }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  if (req.validated.body.isDefault) profile.paymentMethods.forEach((item) => { item.isDefault = false; });
  profile.paymentMethods.push({ id: randomUUID(), ...req.validated.body });
  await profile.save();
  res.status(201).json(serialize(profile));
}));
router.delete("/me/payment-methods/:paymentMethodId", validateRequest({ params: paymentParams }), asyncHandler(async (req, res) => {
  const profile = await getProfile(req.auth);
  const index = profile.paymentMethods.findIndex((item) => item.id === req.validated.params.paymentMethodId);
  if (index < 0) throw notFound("payment method");
  profile.paymentMethods.splice(index, 1);
  await profile.save();
  res.json(serialize(profile));
}));

router.get("/admin/users", requireRoles("admin", "super_admin"), validateRequest({ query: paginationQuery }), asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.validated.query);
  const search = req.validated.query.search ? escapeRegex(req.validated.query.search) : "";
  const filter = search
    ? { $or: [{ name: { $regex: search, $options: "i" } }, { email: { $regex: search, $options: "i" } }] }
    : {};
  const [users, total] = await Promise.all([Profile.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Profile.countDocuments(filter)]);
  res.json(toPaginatedResponse(users.map(serialize), { page, limit }, total));
}));
router.get("/admin/users/:userId", requireRoles("admin", "super_admin"), validateRequest({ params: z.object({ userId: text(120) }) }), asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({ userId: req.validated.params.userId }).lean();
  if (!profile) throw notFound("user");
  res.json(serialize(profile));
}));

module.exports = router;
