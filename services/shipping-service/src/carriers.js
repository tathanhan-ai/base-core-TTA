const CARRIERS = [
  {
    code: "GHN",
    name: "Giao Hàng Nhanh (GHN)",
    shortCode: "GHN",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 22000,
    perKgVnd: 5000,
    codRate: 0.005,
    estimatedHours: "24-48h",
  },
  {
    code: "GHTK",
    name: "Giao Hàng Tiết Kiệm (GHTK)",
    shortCode: "GHTK",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 20000,
    perKgVnd: 4500,
    codRate: 0.005,
    estimatedHours: "24-72h",
  },
  {
    code: "VIETTEL_POST",
    name: "Viettel Post",
    shortCode: "VTP",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 23000,
    perKgVnd: 5000,
    codRate: 0.008,
    estimatedHours: "24-72h",
  },
  {
    code: "JT_EXPRESS",
    name: "J&T Express",
    shortCode: "J&T",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: false,
    baseFeeVnd: 19500,
    perKgVnd: 4500,
    codRate: 0.006,
    estimatedHours: "24-72h",
  },
  {
    code: "SPX",
    name: "SPX Express",
    shortCode: "SPX",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: false,
    baseFeeVnd: 18500,
    perKgVnd: 4000,
    codRate: 0.005,
    estimatedHours: "24-48h",
  },
];

const STATUS_ALIASES = {
  NEW: ["ready_to_pick", "created", "new", "1", "100", "pending", "order_created"],
  PACKING: ["picking", "money_collect_picking", "picked", "2", "102", "105", "pickup_done"],
  SHIPPING: [
    "storing",
    "transporting",
    "sorting",
    "delivering",
    "money_collect_delivering",
    "in_transit",
    "3",
    "4",
    "200",
    "201",
    "300",
    "on_delivery",
  ],
  DELIVERED: ["delivered", "completed", "5", "501", "signed", "delivery_success"],
  RETURNED: [
    "delivery_fail",
    "waiting_to_return",
    "return",
    "return_transporting",
    "returning",
    "returned",
    "9",
    "11",
    "502",
    "504",
    "return_signed",
  ],
  CANCELLED: ["cancel", "cancelled", "canceled", "-1", "107", "201_cancel", "lost", "damage"],
};

function normalizeCarrierCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  if (code === "VTP" || code === "VIETTELPOST") return "VIETTEL_POST";
  if (code === "JT" || code === "J&T") return "JT_EXPRESS";
  return code;
}

function getCarrier(rawCode) {
  const code = normalizeCarrierCode(rawCode);
  return CARRIERS.find((c) => c.code === code) || null;
}

function normalizeCarrierStatus(rawStatus) {
  const normalized = String(rawStatus ?? "").trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(STATUS_ALIASES)) {
    if (aliases.includes(normalized)) {
      return canonical;
    }
  }
  if (normalized.includes("deliver") && !normalized.includes("fail")) return "DELIVERED";
  if (normalized.includes("return") || normalized.includes("fail")) return "RETURNED";
  if (normalized.includes("cancel")) return "CANCELLED";
  if (normalized.includes("pick")) return "PACKING";
  if (normalized.includes("transit") || normalized.includes("ship")) return "SHIPPING";
  return "NEW";
}

function estimateShippingFee({ carrierCode, weightGrams = 500, codAmount = 0, express = false }) {
  const targetCarriers = carrierCode
    ? [getCarrier(carrierCode)].filter(Boolean)
    : CARRIERS;

  const weightKg = Math.max(0.5, Number(weightGrams || 500) / 1000);
  const extraKg = Math.max(0, Math.ceil(weightKg - 1));
  const safeCod = Math.max(0, Number(codAmount || 0));

  return targetCarriers.map((carrier) => {
    const base = carrier.baseFeeVnd + extraKg * carrier.perKgVnd;
    const codFee = safeCod > 0 ? Math.round(safeCod * carrier.codRate) : 0;
    const expressSurcharge = express ? 12000 : 0;
    return {
      carrierCode: carrier.code,
      carrierName: carrier.name,
      currency: "VND",
      shippingFeeVnd: base + expressSurcharge,
      codFeeVnd: codFee,
      totalFeeVnd: base + expressSurcharge + codFee,
      estimatedHours: express ? "12-24h" : carrier.estimatedHours,
    };
  });
}

module.exports = {
  CARRIERS,
  normalizeCarrierCode,
  getCarrier,
  normalizeCarrierStatus,
  estimateShippingFee,
};
