package com.tathanhan.all1pos.orders.controller;

import com.tathanhan.all1pos.orders.config.ServiceAuthFilter;
import com.tathanhan.all1pos.orders.service.OrderService;
import com.tathanhan.all1pos.orders.service.OrderService.ApiException;
import com.tathanhan.all1pos.orders.service.OrderService.CreateOrderInput;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
public class OrderController {

    private final OrderService orders;
    private final JdbcTemplate jdbc;
    private final String schema;

    public OrderController(OrderService orders, JdbcTemplate jdbc, @Value("${app.schema:orders}") String schema) {
        this.orders = orders;
        this.jdbc = jdbc;
        this.schema = schema;
    }

    @GetMapping({"/health", "/", "/manifest"})
    public Map<String, Object> health() {
        return Map.of(
                "status", "ok",
                "service", "order-service",
                "schema", schema,
                "timestamp", Instant.now().toString()
        );
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        try {
            jdbc.queryForObject("SELECT 1", Integer.class);
            return ResponseEntity.ok(Map.of(
                    "status", "ready",
                    "service", "order-service",
                    "checks", Map.of("postgres", Map.of("status", "connected", "schema", schema)),
                    "timestamp", Instant.now().toString()
            ));
        } catch (Exception ex) {
            return ResponseEntity.status(503).body(Map.of("status", "not_ready", "service", "order-service", "error", ex.getMessage()));
        }
    }

    @GetMapping("/orders")
    public Map<String, Object> listOrders(
            @RequestParam(required = false) String channel,
            @RequestParam(required = false) String packingStatus,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "40") int limit,
            HttpServletRequest req
    ) {
        List<Map<String, Object>> items = orders.listOrders(ws(req), channel, packingStatus, q, limit);
        return Map.of("count", items.size(), "items", items);
    }

    @PostMapping({"/orders", "/pos/checkout"})
    public ResponseEntity<Map<String, Object>> createOrder(@RequestBody CreateOrderInput body, HttpServletRequest req) {
        return ResponseEntity.status(201).body(orders.createOrder(ws(req), user(req), reqId(req), body));
    }

    @GetMapping("/orders/{orderCode}")
    public Map<String, Object> getOrder(@PathVariable String orderCode, HttpServletRequest req) {
        return orders.getOrderByCode(ws(req), orderCode);
    }

    public record ReturnReq(String reason, Boolean restock) {}

    @PostMapping("/orders/{orderCode}/return")
    public Map<String, Object> returnOrder(@PathVariable String orderCode, @RequestBody(required = false) ReturnReq body, HttpServletRequest req) {
        String reason = body == null ? null : body.reason();
        boolean restock = body == null || body.restock() == null || body.restock();
        return orders.returnOrder(ws(req), user(req), reqId(req), orderCode, reason, restock);
    }

    // ── POS Shifts ──

    public record OpenShiftReq(String cashierName, Long openingCashVnd, String warehouseId) {}

    @PostMapping("/pos/shifts/open")
    public ResponseEntity<Map<String, Object>> openShift(@RequestBody(required = false) OpenShiftReq body, HttpServletRequest req) {
        return ResponseEntity.status(201).body(orders.openShift(
                ws(req), user(req),
                body == null ? null : body.cashierName(),
                body == null || body.openingCashVnd() == null ? 0L : body.openingCashVnd(),
                body == null ? null : body.warehouseId()
        ));
    }

    @GetMapping("/pos/shifts/active")
    public Map<String, Object> activeShift(HttpServletRequest req) {
        Map<String, Object> active = orders.getActiveShift(ws(req), user(req));
        return active == null ? Map.of("active", false) : Map.of("active", true, "shift", active);
    }

    public record CloseShiftReq(Long actualCashVnd, String note) {}

    @PostMapping("/pos/shifts/{shiftId}/close")
    public Map<String, Object> closeShift(@PathVariable String shiftId, @RequestBody CloseShiftReq body, HttpServletRequest req) {
        return orders.closeShift(ws(req), shiftId, body.actualCashVnd() == null ? 0L : body.actualCashVnd(), body.note());
    }

    // ── Bulk Packing ──

    public record CreateBatchReq(String name, List<String> orderCodes) {}

    @GetMapping("/packing/batches")
    public Map<String, Object> listBatches(HttpServletRequest req) {
        List<Map<String, Object>> items = orders.listPackingBatches(ws(req));
        return Map.of("count", items.size(), "items", items);
    }

    @PostMapping("/packing/batches")
    public ResponseEntity<Map<String, Object>> createBatch(@RequestBody CreateBatchReq body, HttpServletRequest req) {
        return ResponseEntity.status(201).body(orders.createPackingBatch(ws(req), user(req), body.name(), body.orderCodes()));
    }

    public record ScanReq(String code) {}

    @PostMapping("/packing/batches/{batchId}/scan")
    public Map<String, Object> scanBatch(@PathVariable String batchId, @RequestBody ScanReq body, HttpServletRequest req) {
        return orders.scanPackingOrder(ws(req), batchId, body == null ? null : body.code());
    }

    // ── COD Reconciliation ──

    @GetMapping("/cod/summary")
    public Map<String, Object> codSummary(HttpServletRequest req) {
        return orders.getCodSummary(ws(req));
    }

    public record ReconcileCodReq(List<String> orderCodes, String carrierCode, String payoutRef) {}

    @PostMapping("/cod/reconcile")
    public Map<String, Object> reconcileCod(@RequestBody ReconcileCodReq body, HttpServletRequest req) {
        return orders.reconcileCod(ws(req), reqId(req), body.orderCodes(), body.carrierCode(), body.payoutRef());
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> handleApi(ApiException ex, HttpServletRequest req) {
        return ResponseEntity.status(ex.status()).body(Map.of(
                "code", ex.code(),
                "message", ex.getMessage(),
                "requestId", reqId(req)
        ));
    }

    private static String ws(HttpServletRequest req) {
        Object v = req.getAttribute(ServiceAuthFilter.ATTR_WORKSPACE_ID);
        return v == null ? "default" : String.valueOf(v);
    }

    private static String user(HttpServletRequest req) {
        Object v = req.getAttribute(ServiceAuthFilter.ATTR_USER_ID);
        return v == null ? "system" : String.valueOf(v);
    }

    private static String reqId(HttpServletRequest req) {
        Object v = req.getAttribute(ServiceAuthFilter.ATTR_REQUEST_ID);
        return v == null ? "" : String.valueOf(v);
    }
}
