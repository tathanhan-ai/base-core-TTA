package com.tathanhan.all1pos.inventory.service;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class InventoryService {

    private static final ObjectMapper JSON = new ObjectMapper();
    private final JdbcTemplate jdbc;

    public InventoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public static class ApiException extends RuntimeException {
        private final HttpStatus status;
        private final String code;

        public ApiException(HttpStatus status, String code, String message) {
            super(message);
            this.status = status;
            this.code = code;
        }

        public HttpStatus status() { return status; }
        public String code() { return code; }
    }

    public record ReserveItem(String productId, int quantity) {}

    @Transactional
    public Map<String, Object> ensureDefaultWarehouse(String wsId) {
        List<Map<String, Object>> list = jdbc.queryForList(
                "SELECT id, code, name, address, is_default AS isDefault, active, created_at AS createdAt " +
                        "FROM warehouses WHERE workspace_id = ? AND active = TRUE ORDER BY is_default DESC, created_at ASC LIMIT 1",
                wsId
        );
        if (!list.isEmpty()) return normalizeWarehouse(list.get(0));
        return createWarehouse(wsId, "KHO-CHINH", "Kho chính", "", true);
    }

    @Transactional
    public List<Map<String, Object>> listWarehouses(String wsId) {
        ensureDefaultWarehouse(wsId);
        return jdbc.queryForList(
                "SELECT id, code, name, address, is_default, active, created_at FROM warehouses WHERE workspace_id = ? AND active = TRUE ORDER BY is_default DESC, created_at ASC",
                wsId
        ).stream().map(InventoryService::normalizeWarehouse).toList();
    }

    @Transactional
    public Map<String, Object> createWarehouse(String wsId, String rawCode, String rawName, String address, boolean isDefault) {
        String name = rawName == null ? "" : rawName.trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Tên kho không được để trống.");
        String code = (rawCode == null || rawCode.isBlank())
                ? "KHO-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT)
                : rawCode.trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_-]", "");

        if (isDefault) {
            jdbc.update("UPDATE warehouses SET is_default = FALSE WHERE workspace_id = ?", wsId);
        }
        String id = UUID.randomUUID().toString();
        jdbc.update(
                "INSERT INTO warehouses (id, workspace_id, code, name, address, is_default, active) VALUES (?, ?, ?, ?, ?, ?, TRUE)",
                id, wsId, code, name, address == null ? "" : address.trim(), isDefault
        );
        return Map.of(
                "id", id,
                "workspaceId", wsId,
                "code", code,
                "name", name,
                "address", address == null ? "" : address.trim(),
                "isDefault", isDefault,
                "active", true
        );
    }

    @Transactional
    public List<Map<String, Object>> listProducts(String wsId, String q, String warehouseId) {
        String resolvedWh = resolveWarehouseId(wsId, warehouseId);
        String search = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        String sql = """
                SELECT p.id, p.sku, p.barcode, p.name, p.unit, p.price_vnd, p.cost_vnd, p.low_stock_threshold,
                       COALESCE(sl.on_hand, 0) AS on_hand, COALESCE(sl.reserved, 0) AS reserved
                FROM products p
                LEFT JOIN stock_levels sl ON sl.product_id = p.id AND sl.warehouse_id = ?
                WHERE p.workspace_id = ? AND p.active = TRUE
                ORDER BY p.created_at DESC
                """;
        return jdbc.queryForList(sql, resolvedWh, wsId).stream()
                .filter(r -> search.isEmpty()
                        || str(r.get("name")).toLowerCase(Locale.ROOT).contains(search)
                        || str(r.get("sku")).toLowerCase(Locale.ROOT).contains(search)
                        || str(r.get("barcode")).toLowerCase(Locale.ROOT).contains(search))
                .map(r -> {
                    int onHand = num(r.get("on_hand"));
                    int reserved = num(r.get("reserved"));
                    int available = Math.max(0, onHand - reserved);
                    int threshold = num(r.get("low_stock_threshold"));
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", r.get("id"));
                    m.put("sku", r.get("sku"));
                    m.put("barcode", r.get("barcode"));
                    m.put("name", r.get("name"));
                    m.put("unit", r.get("unit"));
                    m.put("priceVnd", ((Number) r.get("price_vnd")).longValue());
                    m.put("costVnd", ((Number) r.get("cost_vnd")).longValue());
                    m.put("lowStockThreshold", threshold);
                    m.put("warehouseId", resolvedWh);
                    m.put("onHand", onHand);
                    m.put("reserved", reserved);
                    m.put("available", available);
                    m.put("lowStock", available <= threshold);
                    return m;
                }).toList();
    }

    @Transactional
    public Map<String, Object> createProduct(
            String wsId, String rawSku, String barcode, String rawName,
            String unit, long priceVnd, long costVnd, int initialStock, String warehouseId, String actorId
    ) {
        String name = rawName == null ? "" : rawName.trim();
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Tên sản phẩm không được để trống.");
        String sku = (rawSku == null || rawSku.isBlank())
                ? "SKU-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT)
                : rawSku.trim().toUpperCase(Locale.ROOT);
        String resolvedWh = resolveWarehouseId(wsId, warehouseId);
        String id = UUID.randomUUID().toString();
        jdbc.update(
                "INSERT INTO products (id, workspace_id, sku, barcode, name, unit, price_vnd, cost_vnd, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)",
                id, wsId, sku,
                (barcode == null || barcode.isBlank()) ? sku : barcode.trim(),
                name,
                (unit == null || unit.isBlank()) ? "Cái" : unit.trim(),
                Math.max(0L, priceVnd),
                Math.max(0L, costVnd)
        );
        int safeInit = Math.max(0, initialStock);
        jdbc.update(
                "INSERT INTO stock_levels (id, workspace_id, warehouse_id, product_id, on_hand, reserved) VALUES (?, ?, ?, ?, ?, 0)",
                UUID.randomUUID().toString(), wsId, resolvedWh, id, safeInit
        );
        if (safeInit > 0) {
            recordMovementRow(wsId, resolvedWh, id, "IN", safeInit, "INIT", "Tồn đầu kỳ", actorId);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("sku", sku);
        out.put("barcode", (barcode == null || barcode.isBlank()) ? sku : barcode.trim());
        out.put("name", name);
        out.put("unit", (unit == null || unit.isBlank()) ? "Cái" : unit.trim());
        out.put("priceVnd", Math.max(0L, priceVnd));
        out.put("costVnd", Math.max(0L, costVnd));
        out.put("warehouseId", resolvedWh);
        out.put("onHand", safeInit);
        out.put("reserved", 0);
        out.put("available", safeInit);
        return out;
    }

    @Transactional
    public Map<String, Object> recordMovement(
            String wsId, String rawType, String productId, String warehouseId,
            String toWarehouseId, int quantity, String note, String actorId
    ) {
        String type = rawType == null ? "" : rawType.trim().toUpperCase(Locale.ROOT);
        if (productId == null || productId.isBlank() || quantity <= 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Cần chọn sản phẩm và số lượng lớn hơn 0.");
        }
        String whId = resolveWarehouseId(wsId, warehouseId);
        ensureStockLevelRow(wsId, whId, productId);

        switch (type) {
            case "IN" -> {
                jdbc.update("UPDATE stock_levels SET on_hand = on_hand + ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        quantity, whId, productId);
                recordMovementRow(wsId, whId, productId, "IN", quantity, null, note, actorId);
            }
            case "OUT" -> {
                int avail = availableForUpdate(whId, productId);
                if (avail < quantity) {
                    throw new ApiException(HttpStatus.CONFLICT, "OUT_OF_STOCK", "Tồn khả dụng chỉ còn " + avail + ", không đủ để xuất " + quantity + ".");
                }
                jdbc.update("UPDATE stock_levels SET on_hand = on_hand - ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        quantity, whId, productId);
                recordMovementRow(wsId, whId, productId, "OUT", -quantity, null, note, actorId);
            }
            case "TRANSFER" -> {
                if (toWarehouseId == null || toWarehouseId.isBlank() || toWarehouseId.equals(whId)) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Cần chọn kho đích khác kho xuất.");
                }
                int avail = availableForUpdate(whId, productId);
                if (avail < quantity) {
                    throw new ApiException(HttpStatus.CONFLICT, "OUT_OF_STOCK", "Kho xuất chỉ còn " + avail + " khả dụng.");
                }
                ensureStockLevelRow(wsId, toWarehouseId, productId);
                jdbc.update("UPDATE stock_levels SET on_hand = on_hand - ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        quantity, whId, productId);
                jdbc.update("UPDATE stock_levels SET on_hand = on_hand + ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        quantity, toWarehouseId, productId);
                String ref = "TRF-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
                recordMovementRow(wsId, whId, productId, "TRANSFER_OUT", -quantity, ref, note, actorId);
                recordMovementRow(wsId, toWarehouseId, productId, "TRANSFER_IN", quantity, ref, note, actorId);
            }
            case "ADJUST" -> {
                jdbc.update("UPDATE stock_levels SET on_hand = ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        quantity, whId, productId);
                recordMovementRow(wsId, whId, productId, "ADJUST", quantity, null, note, actorId);
            }
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Loại phiếu kho không hợp lệ (IN, OUT, TRANSFER, ADJUST).");
        }

        Map<String, Object> level = jdbc.queryForMap(
                "SELECT on_hand, reserved FROM stock_levels WHERE warehouse_id = ? AND product_id = ?", whId, productId);
        int onHand = num(level.get("on_hand"));
        int reserved = num(level.get("reserved"));
        return Map.of(
                "warehouseId", whId,
                "productId", productId,
                "movementType", type,
                "onHand", onHand,
                "reserved", reserved,
                "available", Math.max(0, onHand - reserved)
        );
    }

    public List<Map<String, Object>> listMovements(String wsId, int limit) {
        int safe = Math.min(100, Math.max(1, limit));
        return jdbc.queryForList("""
                SELECT m.id, m.warehouse_id, w.name AS warehouse_name, m.product_id, p.name AS product_name, p.sku,
                       m.movement_type, m.qty_delta, m.reference_code, m.note, m.created_at
                FROM stock_movements m
                LEFT JOIN warehouses w ON w.id = m.warehouse_id
                LEFT JOIN products p ON p.id = m.product_id
                WHERE m.workspace_id = ?
                ORDER BY m.created_at DESC LIMIT ?
                """, wsId, safe);
    }

    /** Saga Step 1: Idempotently reserve stock for an order. Throws 409 OUT_OF_STOCK if any SKU is short. */
    @Transactional
    public Map<String, Object> reserveStock(String wsId, String idempotencyKey, String orderCode, String warehouseId, List<ReserveItem> items) {
        if (idempotencyKey == null || idempotencyKey.isBlank() || items == null || items.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "idempotencyKey and non-empty items are required.");
        }
        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT id, status, warehouse_id, order_code FROM stock_reservations WHERE workspace_id = ? AND idempotency_key = ?",
                wsId, idempotencyKey
        );
        if (!existing.isEmpty()) {
            Map<String, Object> row = existing.get(0);
            return Map.of(
                    "reservationId", row.get("id"),
                    "idempotencyKey", idempotencyKey,
                    "orderCode", row.get("order_code"),
                    "warehouseId", row.get("warehouse_id"),
                    "status", row.get("status"),
                    "duplicate", true
            );
        }

        String whId = resolveWarehouseId(wsId, warehouseId);
        // Check all items first before mutating
        for (ReserveItem item : items) {
            if (item.quantity() <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Số lượng giữ kho phải > 0.");
            ensureStockLevelRow(wsId, whId, item.productId());
            int avail = availableForUpdate(whId, item.productId());
            if (avail < item.quantity()) {
                throw new ApiException(HttpStatus.CONFLICT, "OUT_OF_STOCK",
                        "Sản phẩm " + item.productId() + " chỉ còn " + avail + " khả dụng, không đủ " + item.quantity() + ".");
            }
        }
        for (ReserveItem item : items) {
            jdbc.update(
                    "UPDATE stock_levels SET reserved = reserved + ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                    item.quantity(), whId, item.productId()
            );
        }

        String reservationId = UUID.randomUUID().toString();
        jdbc.update(
                "INSERT INTO stock_reservations (id, workspace_id, idempotency_key, order_code, warehouse_id, items_json, status) VALUES (?, ?, ?, ?, ?, ?, 'RESERVED')",
                reservationId, wsId, idempotencyKey, orderCode == null ? idempotencyKey : orderCode, whId, toJson(items)
        );
        return Map.of(
                "reservationId", reservationId,
                "idempotencyKey", idempotencyKey,
                "orderCode", orderCode == null ? idempotencyKey : orderCode,
                "warehouseId", whId,
                "status", "RESERVED",
                "duplicate", false
        );
    }

    /** Saga Step 2: Commit reservation -> deduct on_hand & release reserved counter. */
    @Transactional
    public Map<String, Object> commitReservation(String wsId, String idempotencyKey, String actorId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, status, warehouse_id, order_code, items_json FROM stock_reservations WHERE workspace_id = ? AND idempotency_key = ?",
                wsId, idempotencyKey
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy phiếu giữ kho.");
        Map<String, Object> row = rows.get(0);
        String status = str(row.get("status"));
        if ("COMMITTED".equals(status)) {
            return Map.of("reservationId", row.get("id"), "status", "COMMITTED", "duplicate", true);
        }
        if (!"RESERVED".equals(status)) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_STATE", "Phiếu giữ kho đang ở trạng thái " + status);
        }

        String whId = str(row.get("warehouse_id"));
        String orderCode = str(row.get("order_code"));
        for (ReserveItem item : parseItems(str(row.get("items_json")))) {
            jdbc.update(
                    "UPDATE stock_levels SET on_hand = GREATEST(0, on_hand - ?), reserved = GREATEST(0, reserved - ?), updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                    item.quantity(), item.quantity(), whId, item.productId()
            );
            recordMovementRow(wsId, whId, item.productId(), "SALE_OUT", -item.quantity(), orderCode, "Xuất bán đơn " + orderCode, actorId);
        }
        jdbc.update("UPDATE stock_reservations SET status = 'COMMITTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?", row.get("id"));
        return Map.of("reservationId", row.get("id"), "orderCode", orderCode, "status", "COMMITTED", "duplicate", false);
    }

    /** Saga Compensation / Order Return: Release reserved stock OR restock committed items. */
    @Transactional
    public Map<String, Object> releaseReservation(String wsId, String idempotencyKey, String reason, String actorId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, status, warehouse_id, order_code, items_json FROM stock_reservations WHERE workspace_id = ? AND idempotency_key = ?",
                wsId, idempotencyKey
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy phiếu giữ kho.");
        Map<String, Object> row = rows.get(0);
        String status = str(row.get("status"));
        if ("RELEASED".equals(status)) {
            return Map.of("reservationId", row.get("id"), "status", "RELEASED", "duplicate", true);
        }

        String whId = str(row.get("warehouse_id"));
        String orderCode = str(row.get("order_code"));
        List<ReserveItem> items = parseItems(str(row.get("items_json")));
        if ("RESERVED".equals(status)) {
            for (ReserveItem item : items) {
                jdbc.update(
                        "UPDATE stock_levels SET reserved = GREATEST(0, reserved - ?), updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        item.quantity(), whId, item.productId()
                );
            }
        } else if ("COMMITTED".equals(status)) {
            for (ReserveItem item : items) {
                jdbc.update(
                        "UPDATE stock_levels SET on_hand = on_hand + ?, updated_at = CURRENT_TIMESTAMP WHERE warehouse_id = ? AND product_id = ?",
                        item.quantity(), whId, item.productId()
                );
                recordMovementRow(wsId, whId, item.productId(), "RETURN_IN", item.quantity(), orderCode,
                        reason == null || reason.isBlank() ? "Hoàn kho đơn " + orderCode : reason, actorId);
            }
        }
        jdbc.update("UPDATE stock_reservations SET status = 'RELEASED', reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                reason == null ? "RELEASED" : reason, row.get("id"));
        return Map.of("reservationId", row.get("id"), "orderCode", orderCode, "status", "RELEASED", "duplicate", false);
    }

    private String resolveWarehouseId(String wsId, String warehouseId) {
        if (warehouseId != null && !warehouseId.isBlank()) return warehouseId.trim();
        return str(ensureDefaultWarehouse(wsId).get("id"));
    }

    private void ensureStockLevelRow(String wsId, String warehouseId, String productId) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM stock_levels WHERE warehouse_id = ? AND product_id = ?",
                Integer.class, warehouseId, productId
        );
        if (count == null || count == 0) {
            jdbc.update(
                    "INSERT INTO stock_levels (id, workspace_id, warehouse_id, product_id, on_hand, reserved) VALUES (?, ?, ?, ?, 0, 0)",
                    UUID.randomUUID().toString(), wsId, warehouseId, productId
            );
        }
    }

    private int availableForUpdate(String warehouseId, String productId) {
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT on_hand, reserved FROM stock_levels WHERE warehouse_id = ? AND product_id = ? FOR UPDATE",
                warehouseId, productId
        );
        return Math.max(0, num(row.get("on_hand")) - num(row.get("reserved")));
    }

    private void recordMovementRow(String wsId, String whId, String prodId, String type, int delta, String ref, String note, String actorId) {
        jdbc.update(
                "INSERT INTO stock_movements (id, workspace_id, warehouse_id, product_id, movement_type, qty_delta, reference_code, note, actor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID().toString(), wsId, whId, prodId, type, delta, ref, note == null ? "" : note, actorId
        );
    }

    private static Map<String, Object> normalizeWarehouse(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("code", r.get("code"));
        m.put("name", r.get("name"));
        m.put("address", r.get("address"));
        m.put("isDefault", r.getOrDefault("is_default", r.get("isDefault")));
        m.put("active", r.get("active"));
        return m;
    }

    private static String toJson(Object obj) {
        try { return JSON.writeValueAsString(obj); } catch (Exception e) { return "[]"; }
    }

    private static List<ReserveItem> parseItems(String json) {
        try { return JSON.readValue(json, new TypeReference<>() {}); } catch (Exception e) { return List.of(); }
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }
    private static int num(Object o) { return o instanceof Number n ? n.intValue() : 0; }
}
