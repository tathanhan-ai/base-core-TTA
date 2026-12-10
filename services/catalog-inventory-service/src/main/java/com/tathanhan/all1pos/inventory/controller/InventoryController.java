package com.tathanhan.all1pos.inventory.controller;

import com.tathanhan.all1pos.inventory.config.ServiceAuthFilter;
import com.tathanhan.all1pos.inventory.service.InventoryService;
import com.tathanhan.all1pos.inventory.service.InventoryService.ApiException;
import com.tathanhan.all1pos.inventory.service.InventoryService.ReserveItem;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
public class InventoryController {

    private final InventoryService inventory;
    private final JdbcTemplate jdbc;
    private final String schema;

    public InventoryController(InventoryService inventory, JdbcTemplate jdbc, @Value("${app.schema:inventory}") String schema) {
        this.inventory = inventory;
        this.jdbc = jdbc;
        this.schema = schema;
    }

    @GetMapping({"/health", "/", "/manifest"})
    public Map<String, Object> health() {
        return Map.of(
                "status", "ok",
                "service", "catalog-inventory-service",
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
                    "service", "catalog-inventory-service",
                    "checks", Map.of("postgres", Map.of("status", "connected", "schema", schema)),
                    "timestamp", Instant.now().toString()
            ));
        } catch (Exception ex) {
            return ResponseEntity.status(503).body(Map.of(
                    "status", "not_ready",
                    "service", "catalog-inventory-service",
                    "error", ex.getMessage()
            ));
        }
    }

    @GetMapping("/warehouses")
    public Map<String, Object> listWarehouses(HttpServletRequest req) {
        List<Map<String, Object>> items = inventory.listWarehouses(ws(req));
        return Map.of("count", items.size(), "items", items);
    }

    public record CreateWarehouseReq(String code, String name, String address, Boolean isDefault) {}

    @PostMapping("/warehouses")
    public ResponseEntity<Map<String, Object>> createWarehouse(@RequestBody CreateWarehouseReq body, HttpServletRequest req) {
        return ResponseEntity.status(201).body(
                inventory.createWarehouse(ws(req), body.code(), body.name(), body.address(), Boolean.TRUE.equals(body.isDefault()))
        );
    }

    @GetMapping("/products")
    public Map<String, Object> listProducts(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String warehouseId,
            HttpServletRequest req
    ) {
        List<Map<String, Object>> items = inventory.listProducts(ws(req), q, warehouseId);
        return Map.of("count", items.size(), "items", items);
    }

    public record CreateProductReq(String sku, String barcode, String name, String unit, Long priceVnd, Long costVnd, Integer initialStock, String warehouseId) {}

    @PostMapping("/products")
    public ResponseEntity<Map<String, Object>> createProduct(@RequestBody CreateProductReq body, HttpServletRequest req) {
        return ResponseEntity.status(201).body(inventory.createProduct(
                ws(req), body.sku(), body.barcode(), body.name(), body.unit(),
                body.priceVnd() == null ? 0L : body.priceVnd(),
                body.costVnd() == null ? 0L : body.costVnd(),
                body.initialStock() == null ? 0 : body.initialStock(),
                body.warehouseId(),
                user(req)
        ));
    }

    public record MovementReq(String movementType, String productId, String warehouseId, String toWarehouseId, Integer quantity, String note) {}

    @PostMapping("/inventory/movements")
    public Map<String, Object> recordMovement(@RequestBody MovementReq body, HttpServletRequest req) {
        return inventory.recordMovement(
                ws(req), body.movementType(), body.productId(), body.warehouseId(),
                body.toWarehouseId(), body.quantity() == null ? 0 : body.quantity(), body.note(), user(req)
        );
    }

    @GetMapping("/inventory/movements")
    public Map<String, Object> listMovements(@RequestParam(defaultValue = "30") int limit, HttpServletRequest req) {
        List<Map<String, Object>> items = inventory.listMovements(ws(req), limit);
        return Map.of("count", items.size(), "items", items);
    }

    public record ReserveReq(String idempotencyKey, String orderCode, String warehouseId, List<ReserveItem> items) {}

    @PostMapping("/inventory/reserve")
    public Map<String, Object> reserve(@RequestBody ReserveReq body, HttpServletRequest req) {
        return inventory.reserveStock(ws(req), body.idempotencyKey(), body.orderCode(), body.warehouseId(), body.items());
    }

    public record CommitReq(String idempotencyKey) {}

    @PostMapping("/inventory/commit")
    public Map<String, Object> commit(@RequestBody CommitReq body, HttpServletRequest req) {
        return inventory.commitReservation(ws(req), body.idempotencyKey(), user(req));
    }

    public record ReleaseReq(String idempotencyKey, String reason) {}

    @PostMapping("/inventory/release")
    public Map<String, Object> release(@RequestBody ReleaseReq body, HttpServletRequest req) {
        return inventory.releaseReservation(ws(req), body.idempotencyKey(), body.reason(), user(req));
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> handleApi(ApiException ex, HttpServletRequest req) {
        return ResponseEntity.status(ex.status()).body(Map.of(
                "code", ex.code(),
                "message", ex.getMessage(),
                "requestId", String.valueOf(req.getAttribute(ServiceAuthFilter.ATTR_REQUEST_ID))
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
}
