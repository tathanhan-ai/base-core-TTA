package com.tathanhan.all1pos.orders.service;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import com.tathanhan.all1pos.orders.client.DownstreamClients;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpClientErrorException;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class OrderService {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter CODE_DAY = DateTimeFormatter.ofPattern("yyMMdd").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final JdbcTemplate jdbc;
    private final DownstreamClients clients;

    public OrderService(JdbcTemplate jdbc, DownstreamClients clients) {
        this.jdbc = jdbc;
        this.clients = clients;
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

    public record OrderItemInput(String productId, String sku, String name, int quantity, long unitPriceVnd) {}

    public record CreateOrderInput(
            String channel,
            String warehouseId,
            String shiftId,
            String conversationId,
            String customerName,
            String customerPhone,
            String shippingAddress,
            String paymentMethod,
            Boolean paidNow,
            Long discountVnd,
            Long shippingFeeVnd,
            String carrierCode,
            String trackingCode,
            String bankCode,
            String bankAccountNumber,
            String note,
            List<OrderItemInput> items
    ) {}

    /**
     * Saga Orchestrator:
     * 1) Reserves stock in catalog-inventory-service (when productId present)
     * 2) Persists order + items atomically in schema orders
     * 3) Compensates inventory release if persistence fails
     * 4) Commits stock immediately for paid POS_COUNTER sales + updates shift totals + notifies accounting
     */
    public Map<String, Object> createOrder(String wsId, String userId, String requestId, CreateOrderInput input) {
        if (input == null || input.items() == null || input.items().isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Đơn hàng phải có ít nhất 1 sản phẩm.");
        }

        String channel = norm(input.channel(), "POS_COUNTER").toUpperCase(Locale.ROOT);
        String paymentMethod = norm(input.paymentMethod(), "CASH").toUpperCase(Locale.ROOT);
        String orderCode = "POS-" + CODE_DAY.format(Instant.now()) + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);

        long subtotal = 0;
        List<Map<String, Object>> reserveItems = new ArrayList<>();
        for (OrderItemInput it : input.items()) {
            if (it.quantity() <= 0) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Số lượng sản phẩm phải > 0.");
            subtotal += Math.max(0L, it.unitPriceVnd()) * it.quantity();
            if (it.productId() != null && !it.productId().isBlank()) {
                reserveItems.add(Map.of("productId", it.productId().trim(), "quantity", it.quantity()));
            }
        }
        long discount = Math.max(0L, Math.min(subtotal, input.discountVnd() == null ? 0L : input.discountVnd()));
        long shipFee = Math.max(0L, input.shippingFeeVnd() == null ? 0L : input.shippingFeeVnd());
        long total = Math.max(0L, subtotal - discount + shipFee);
        long codAmount = "COD".equals(paymentMethod) ? total : 0L;
        boolean paidNow = Boolean.TRUE.equals(input.paidNow()) || ("POS_COUNTER".equals(channel) && "CASH".equals(paymentMethod));
        String paymentStatus = paidNow ? "PAID" : "PENDING";
        String packingStatus = "POS_COUNTER".equals(channel) ? "DELIVERED" : "NEW";

        // Step 1: Saga reserve inventory
        boolean reserved = false;
        if (!reserveItems.isEmpty() && clients.hasInventoryClient()) {
            try {
                clients.reserveInventory(wsId, requestId, orderCode, orderCode, input.warehouseId(), reserveItems);
                reserved = true;
            } catch (HttpClientErrorException.Conflict ex) {
                throw new ApiException(HttpStatus.CONFLICT, "OUT_OF_STOCK", "Không đủ tồn kho khả dụng cho đơn hàng.");
            } catch (HttpClientErrorException ex) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVENTORY_ERROR", "Không thể giữ tồn kho: " + ex.getStatusCode());
            }
        }

        // Step 2: Optional VietQR intent from payment-service
        String qrUrl = null;
        if ("VIETQR".equals(paymentMethod) && !paidNow) {
            qrUrl = clients.createVietQrUrl(wsId, requestId, orderCode, total, input.bankCode(), input.bankAccountNumber());
        }

        // Step 3: Persist order in orders schema (compensate on failure)
        String orderId;
        try {
            orderId = persistOrder(wsId, userId, orderCode, channel, input, subtotal, discount, shipFee, total,
                    codAmount, paymentMethod, paymentStatus, packingStatus, qrUrl, reserved ? orderCode : null);
        } catch (RuntimeException ex) {
            if (reserved) {
                clients.releaseInventory(wsId, requestId, orderCode, "ORDER_PERSIST_FAILED");
            }
            throw ex;
        }

        // Step 4: Commit inventory immediately if paid at POS counter & notify accounting ledger
        if (paidNow) {
            if (reserved) {
                clients.commitInventory(wsId, requestId, orderCode);
            }
            clients.notifyAccountingSale(wsId, requestId, Map.of(
                    "orderCode", orderCode,
                    "channel", channel,
                    "paymentMethod", paymentMethod,
                    "totalVnd", total,
                    "paidAt", Instant.now().toString()
            ));
        }

        Map<String, Object> result = getOrderByCode(wsId, orderCode);
        if ("POS_COUNTER".equals(channel)) {
            result.put("receiptK80", Map.of(
                    "brand", "ALL1 POS",
                    "orderCode", orderCode,
                    "printedAt", Instant.now().toString(),
                    "customerName", norm(input.customerName(), "Khách lẻ"),
                    "paymentMethod", paymentMethod,
                    "totalVnd", total,
                    "itemsCount", input.items().size()
            ));
        }
        return result;
    }

    @Transactional
    protected String persistOrder(
            String wsId, String userId, String orderCode, String channel, CreateOrderInput input,
            long subtotal, long discount, long shipFee, long total, long codAmount,
            String paymentMethod, String paymentStatus, String packingStatus, String qrUrl, String reservationKey
    ) {
        String orderId = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO pos_orders (
                    id, workspace_id, order_code, channel, warehouse_id, shift_id, conversation_id,
                    customer_name, customer_phone, shipping_address, payment_method, payment_status,
                    packing_status, order_status, carrier_code, tracking_code,
                    subtotal_vnd, discount_vnd, shipping_fee_vnd, total_vnd, cod_amount_vnd,
                    qr_url, reservation_key, note, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                orderId, wsId, orderCode, channel, input.warehouseId(), input.shiftId(), input.conversationId(),
                norm(input.customerName(), "Khách lẻ"), norm(input.customerPhone(), ""), norm(input.shippingAddress(), ""),
                paymentMethod, paymentStatus, packingStatus,
                input.carrierCode(), input.trackingCode(),
                subtotal, discount, shipFee, total, codAmount,
                qrUrl, reservationKey, norm(input.note(), ""), userId
        );

        for (OrderItemInput it : input.items()) {
            long line = Math.max(0L, it.unitPriceVnd()) * it.quantity();
            jdbc.update("""
                    INSERT INTO pos_order_items (id, order_id, product_id, sku, name, quantity, unit_price_vnd, line_total_vnd)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID().toString(), orderId, it.productId(), it.sku(), norm(it.name(), "Sản phẩm"),
                    it.quantity(), Math.max(0L, it.unitPriceVnd()), line
            );
        }

        if (input.shiftId() != null && !input.shiftId().isBlank() && "PAID".equals(paymentStatus)) {
            if ("CASH".equals(paymentMethod)) {
                jdbc.update("UPDATE pos_shifts SET cash_sales_vnd = cash_sales_vnd + ?, order_count = order_count + 1 WHERE id = ? AND workspace_id = ? AND status = 'OPEN'",
                        total, input.shiftId(), wsId);
            } else {
                jdbc.update("UPDATE pos_shifts SET transfer_sales_vnd = transfer_sales_vnd + ?, order_count = order_count + 1 WHERE id = ? AND workspace_id = ? AND status = 'OPEN'",
                        total, input.shiftId(), wsId);
            }
        }
        return orderId;
    }

    public List<Map<String, Object>> listOrders(String wsId, String channel, String packingStatus, String q, int limit) {
        int safe = Math.min(100, Math.max(1, limit));
        String search = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        return jdbc.queryForList(
                "SELECT * FROM pos_orders WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?", wsId, safe
        ).stream()
                .filter(r -> channel == null || channel.isBlank() || channel.equalsIgnoreCase(str(r.get("channel"))))
                .filter(r -> packingStatus == null || packingStatus.isBlank() || packingStatus.equalsIgnoreCase(str(r.get("packing_status"))))
                .filter(r -> search.isEmpty()
                        || str(r.get("order_code")).toLowerCase(Locale.ROOT).contains(search)
                        || str(r.get("customer_name")).toLowerCase(Locale.ROOT).contains(search)
                        || str(r.get("customer_phone")).toLowerCase(Locale.ROOT).contains(search)
                        || str(r.get("tracking_code")).toLowerCase(Locale.ROOT).contains(search))
                .map(OrderService::mapOrder)
                .toList();
    }

    public Map<String, Object> getOrderByCode(String wsId, String orderCode) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM pos_orders WHERE workspace_id = ? AND order_code = ?", wsId, orderCode
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy đơn " + orderCode);
        Map<String, Object> order = mapOrder(rows.get(0));
        List<Map<String, Object>> items = jdbc.queryForList(
                "SELECT id, product_id AS productId, sku, name, quantity, unit_price_vnd AS unitPriceVnd, line_total_vnd AS lineTotalVnd FROM pos_order_items WHERE order_id = ?",
                order.get("id")
        );
        order.put("items", items);
        return order;
    }

    // ── POS Cashier Shifts ──

    @Transactional
    public Map<String, Object> openShift(String wsId, String userId, String cashierName, long openingCashVnd, String warehouseId) {
        List<Map<String, Object>> active = jdbc.queryForList(
                "SELECT * FROM pos_shifts WHERE workspace_id = ? AND cashier_id = ? AND status = 'OPEN' LIMIT 1",
                wsId, userId
        );
        if (!active.isEmpty()) return mapShift(active.get(0));

        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO pos_shifts (id, workspace_id, warehouse_id, cashier_id, cashier_name, status, opening_cash_vnd)
                VALUES (?, ?, ?, ?, ?, 'OPEN', ?)
                """,
                id, wsId, warehouseId, userId, norm(cashierName, "Thu ngân"), Math.max(0L, openingCashVnd)
        );
        return mapShift(jdbc.queryForMap("SELECT * FROM pos_shifts WHERE id = ?", id));
    }

    public Map<String, Object> getActiveShift(String wsId, String userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM pos_shifts WHERE workspace_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 1",
                wsId
        );
        return rows.isEmpty() ? null : mapShift(rows.get(0));
    }

    @Transactional
    public Map<String, Object> closeShift(String wsId, String shiftId, long actualCashVnd, String note) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM pos_shifts WHERE id = ? AND workspace_id = ?", shiftId, wsId
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy ca thu ngân.");
        Map<String, Object> row = rows.get(0);
        long expected = lng(row.get("opening_cash_vnd")) + lng(row.get("cash_sales_vnd"));
        long variance = actualCashVnd - expected;
        jdbc.update(
                "UPDATE pos_shifts SET status = 'CLOSED', actual_cash_vnd = ?, variance_vnd = ?, note = ?, closed_at = CURRENT_TIMESTAMP WHERE id = ?",
                actualCashVnd, variance, norm(note, ""), shiftId
        );
        return mapShift(jdbc.queryForMap("SELECT * FROM pos_shifts WHERE id = ?", shiftId));
    }

    // ── Bulk Packing Batches ──

    @Transactional
    public Map<String, Object> createPackingBatch(String wsId, String userId, String name, List<String> orderCodes) {
        List<String> cleanCodes = orderCodes == null ? List.of() : orderCodes.stream()
                .filter(c -> c != null && !c.isBlank()).map(String::trim).distinct().toList();
        if (cleanCodes.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Cần chọn ít nhất 1 đơn hàng để tạo đợt đóng gói.");
        }
        String id = UUID.randomUUID().toString();
        String batchCode = "PACK-" + CODE_DAY.format(Instant.now()) + "-" + UUID.randomUUID().toString().substring(0, 4).toUpperCase(Locale.ROOT);
        jdbc.update("""
                INSERT INTO packing_batches (id, workspace_id, batch_code, name, status, order_codes_json, packed_codes_json, total_orders, packed_orders, created_by)
                VALUES (?, ?, ?, ?, 'OPEN', ?, '[]', ?, 0, ?)
                """,
                id, wsId, batchCode, norm(name, "Đợt đóng gói " + batchCode), toJson(cleanCodes), cleanCodes.size(), userId
        );
        for (String code : cleanCodes) {
            jdbc.update("UPDATE pos_orders SET packing_status = 'PACKING', updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND order_code = ? AND packing_status = 'NEW'",
                    wsId, code);
        }
        return mapBatch(jdbc.queryForMap("SELECT * FROM packing_batches WHERE id = ?", id));
    }

    @Transactional
    public Map<String, Object> scanPackingOrder(String wsId, String batchId, String rawCode) {
        String scanned = rawCode == null ? "" : rawCode.trim();
        if (scanned.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Mã quét không được trống.");
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM packing_batches WHERE id = ? AND workspace_id = ?", batchId, wsId
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy đợt đóng gói.");
        Map<String, Object> row = rows.get(0);
        List<String> targetCodes = parseStringList(str(row.get("order_codes_json")));
        List<String> packedCodes = new ArrayList<>(parseStringList(str(row.get("packed_codes_json"))));

        // Allow scanning either orderCode or trackingCode
        String resolvedOrderCode = scanned;
        if (!targetCodes.contains(scanned)) {
            List<Map<String, Object>> byTrack = jdbc.queryForList(
                    "SELECT order_code FROM pos_orders WHERE workspace_id = ? AND tracking_code = ? LIMIT 1", wsId, scanned
            );
            if (!byTrack.isEmpty()) resolvedOrderCode = str(byTrack.get(0).get("order_code"));
        }
        if (!targetCodes.contains(resolvedOrderCode)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NOT_IN_BATCH", "Mã " + scanned + " không nằm trong đợt đóng gói này.");
        }
        if (!packedCodes.contains(resolvedOrderCode)) {
            packedCodes.add(resolvedOrderCode);
        }
        jdbc.update("UPDATE pos_orders SET packing_status = 'PACKED', updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND order_code = ?",
                wsId, resolvedOrderCode);

        boolean done = packedCodes.size() >= targetCodes.size();
        jdbc.update(
                "UPDATE packing_batches SET packed_codes_json = ?, packed_orders = ?, status = ?, completed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE id = ?",
                toJson(packedCodes), packedCodes.size(), done ? "COMPLETED" : "OPEN", done, batchId
        );
        return mapBatch(jdbc.queryForMap("SELECT * FROM packing_batches WHERE id = ?", batchId));
    }

    public List<Map<String, Object>> listPackingBatches(String wsId) {
        return jdbc.queryForList(
                "SELECT * FROM packing_batches WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 30", wsId
        ).stream().map(OrderService::mapBatch).toList();
    }

    // ── COD Reconciliation ──

    public Map<String, Object> getCodSummary(String wsId) {
        List<Map<String, Object>> codOrders = jdbc.queryForList(
                "SELECT * FROM pos_orders WHERE workspace_id = ? AND cod_amount_vnd > 0 AND order_status <> 'CANCELLED' AND order_status <> 'RETURNED' ORDER BY created_at DESC LIMIT 100",
                wsId
        );
        long pendingCod = 0;
        long reconciledCod = 0;
        List<Map<String, Object>> pendingList = new ArrayList<>();
        for (Map<String, Object> r : codOrders) {
            long amt = lng(r.get("cod_amount_vnd"));
            boolean rec = Boolean.TRUE.equals(r.get("cod_reconciled"));
            if (rec) {
                reconciledCod += amt;
            } else {
                pendingCod += amt;
                pendingList.add(mapOrder(r));
            }
        }
        return Map.of(
                "pendingCodVnd", pendingCod,
                "reconciledCodVnd", reconciledCod,
                "totalCodOrders", codOrders.size(),
                "pendingCount", pendingList.size(),
                "pendingOrders", pendingList
        );
    }

    @Transactional
    public Map<String, Object> reconcileCod(String wsId, String requestId, List<String> orderCodes, String carrierCode, String payoutRef) {
        if (orderCodes == null || orderCodes.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Cần chọn ít nhất 1 đơn COD để đối soát.");
        }
        String ref = norm(payoutRef, "COD-" + CODE_DAY.format(Instant.now()));
        int updated = 0;
        long reconciledTotal = 0;
        for (String code : orderCodes) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT cod_amount_vnd, cod_reconciled FROM pos_orders WHERE workspace_id = ? AND order_code = ?", wsId, code
            );
            if (!rows.isEmpty() && !Boolean.TRUE.equals(rows.get(0).get("cod_reconciled"))) {
                long amt = lng(rows.get(0).get("cod_amount_vnd"));
                jdbc.update(
                        "UPDATE pos_orders SET cod_reconciled = TRUE, cod_payout_ref = ?, payment_status = 'PAID', updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND order_code = ?",
                        ref, wsId, code
                );
                updated++;
                reconciledTotal += amt;
            }
        }
        if (reconciledTotal > 0) {
            clients.notifyAccountingSale(wsId, requestId, Map.of(
                    "orderCode", ref,
                    "channel", "COD_PAYOUT",
                    "paymentMethod", "COD",
                    "carrierCode", norm(carrierCode, "MULTI"),
                    "totalVnd", reconciledTotal,
                    "paidAt", Instant.now().toString()
            ));
        }
        return Map.of(
                "payoutRef", ref,
                "reconciledCount", updated,
                "reconciledTotalVnd", reconciledTotal
        );
    }

    // ── Order Returns (with Inventory Restock Saga) ──

    @Transactional
    public Map<String, Object> returnOrder(String wsId, String userId, String requestId, String orderCode, String reason, boolean restock) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM pos_orders WHERE workspace_id = ? AND order_code = ?", wsId, orderCode
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy đơn " + orderCode);
        Map<String, Object> order = rows.get(0);
        if ("RETURNED".equals(str(order.get("order_status")))) {
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_RETURNED", "Đơn " + orderCode + " đã được hoàn trước đó.");
        }

        String returnId = UUID.randomUUID().toString();
        long refundVnd = lng(order.get("total_vnd"));
        jdbc.update("""
                INSERT INTO order_returns (id, workspace_id, order_id, order_code, reason, refund_vnd, restocked, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                returnId, wsId, order.get("id"), orderCode, norm(reason, "Khách hoàn hàng"), refundVnd, restock, userId
        );
        jdbc.update("UPDATE pos_orders SET order_status = 'RETURNED', packing_status = 'RETURNED', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                order.get("id"));

        String resKey = str(order.get("reservation_key"));
        if (restock && !resKey.isEmpty()) {
            clients.releaseInventory(wsId, requestId, resKey, norm(reason, "Hoàn hàng đơn " + orderCode));
        }
        return Map.of(
                "returnId", returnId,
                "orderCode", orderCode,
                "refundVnd", refundVnd,
                "restocked", restock,
                "status", "RETURNED"
        );
    }

    private static Map<String, Object> mapOrder(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("orderCode", r.get("order_code"));
        m.put("channel", r.get("channel"));
        m.put("warehouseId", r.get("warehouse_id"));
        m.put("shiftId", r.get("shift_id"));
        m.put("conversationId", r.get("conversation_id"));
        m.put("customerName", r.get("customer_name"));
        m.put("customerPhone", r.get("customer_phone"));
        m.put("shippingAddress", r.get("shipping_address"));
        m.put("paymentMethod", r.get("payment_method"));
        m.put("paymentStatus", r.get("payment_status"));
        m.put("packingStatus", r.get("packing_status"));
        m.put("orderStatus", r.get("order_status"));
        m.put("carrierCode", r.get("carrier_code"));
        m.put("trackingCode", r.get("tracking_code"));
        m.put("subtotalVnd", lng(r.get("subtotal_vnd")));
        m.put("discountVnd", lng(r.get("discount_vnd")));
        m.put("shippingFeeVnd", lng(r.get("shipping_fee_vnd")));
        m.put("totalVnd", lng(r.get("total_vnd")));
        m.put("codAmountVnd", lng(r.get("cod_amount_vnd")));
        m.put("codReconciled", Boolean.TRUE.equals(r.get("cod_reconciled")));
        m.put("codPayoutRef", r.get("cod_payout_ref"));
        m.put("qrUrl", r.get("qr_url"));
        m.put("note", r.get("note"));
        m.put("createdAt", r.get("created_at"));
        return m;
    }

    private static Map<String, Object> mapShift(Map<String, Object> r) {
        long open = lng(r.get("opening_cash_vnd"));
        long cash = lng(r.get("cash_sales_vnd"));
        long transfer = lng(r.get("transfer_sales_vnd"));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("warehouseId", r.get("warehouse_id"));
        m.put("cashierId", r.get("cashier_id"));
        m.put("cashierName", r.get("cashier_name"));
        m.put("status", r.get("status"));
        m.put("openingCashVnd", open);
        m.put("cashSalesVnd", cash);
        m.put("transferSalesVnd", transfer);
        m.put("expectedCashVnd", open + cash);
        m.put("orderCount", r.get("order_count"));
        m.put("actualCashVnd", r.get("actual_cash_vnd"));
        m.put("varianceVnd", r.get("variance_vnd"));
        m.put("openedAt", r.get("opened_at"));
        m.put("closedAt", r.get("closed_at"));
        return m;
    }

    private static Map<String, Object> mapBatch(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("batchCode", r.get("batch_code"));
        m.put("name", r.get("name"));
        m.put("status", r.get("status"));
        m.put("orderCodes", parseStringList(str(r.get("order_codes_json"))));
        m.put("packedCodes", parseStringList(str(r.get("packed_codes_json"))));
        m.put("totalOrders", r.get("total_orders"));
        m.put("packedOrders", r.get("packed_orders"));
        m.put("createdAt", r.get("created_at"));
        m.put("completedAt", r.get("completed_at"));
        return m;
    }

    private static String norm(String s, String fb) { return s == null || s.isBlank() ? fb : s.trim(); }
    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }
    private static long lng(Object o) { return o instanceof Number n ? n.longValue() : 0L; }
    private static String toJson(Object obj) { try { return JSON.writeValueAsString(obj); } catch (Exception e) { return "[]"; } }
    private static List<String> parseStringList(String json) {
        try { return JSON.readValue(json, new TypeReference<>() {}); } catch (Exception e) { return List.of(); }
    }
}
