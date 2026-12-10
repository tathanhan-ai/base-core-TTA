package com.tathanhan.all1pos.orders.client;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@Component
public class DownstreamClients {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final String inventoryBaseUrl;
    private final String paymentBaseUrl;
    private final String accountingBaseUrl;
    private final String appKey;
    private final RestClient http;

    public DownstreamClients(
            @Value("${app.inventory-service-url:}") String inventoryBaseUrl,
            @Value("${app.payment-service-url:}") String paymentBaseUrl,
            @Value("${app.accounting-service-url:}") String accountingBaseUrl,
            @Value("${app.gateway-app-key:}") String appKey
    ) {
        this.inventoryBaseUrl = normalize(inventoryBaseUrl);
        this.paymentBaseUrl = normalize(paymentBaseUrl);
        this.accountingBaseUrl = normalize(accountingBaseUrl);
        this.appKey = appKey == null ? "" : appKey.trim();

        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofSeconds(6));
        this.http = RestClient.builder().requestFactory(factory).build();
    }

    public boolean hasInventoryClient() {
        return !inventoryBaseUrl.isEmpty();
    }

    public JsonNode reserveInventory(String wsId, String requestId, String idempotencyKey, String orderCode,
                                     String warehouseId, List<Map<String, Object>> items) {
        if (inventoryBaseUrl.isEmpty()) return null;
        return post(inventoryBaseUrl + "/inventory/reserve", wsId, requestId, Map.of(
                "idempotencyKey", idempotencyKey,
                "orderCode", orderCode,
                "warehouseId", warehouseId == null ? "" : warehouseId,
                "items", items
        ));
    }

    public void commitInventory(String wsId, String requestId, String idempotencyKey) {
        if (inventoryBaseUrl.isEmpty()) return;
        postSafe(inventoryBaseUrl + "/inventory/commit", wsId, requestId, Map.of("idempotencyKey", idempotencyKey));
    }

    public void releaseInventory(String wsId, String requestId, String idempotencyKey, String reason) {
        if (inventoryBaseUrl.isEmpty()) return;
        postSafe(inventoryBaseUrl + "/inventory/release", wsId, requestId, Map.of(
                "idempotencyKey", idempotencyKey,
                "reason", reason == null ? "SAGA_COMPENSATION" : reason
        ));
    }

    public String createVietQrUrl(String wsId, String requestId, String orderCode, long amountVnd, String bankCode, String accountNumber) {
        if (paymentBaseUrl.isEmpty() || accountNumber == null || accountNumber.isBlank()) return null;
        try {
            JsonNode res = post(paymentBaseUrl + "/vietqr", wsId, requestId, Map.of(
                    "orderCode", orderCode,
                    "amountVnd", amountVnd,
                    "bankCode", bankCode == null || bankCode.isBlank() ? "MB" : bankCode,
                    "accountNumber", accountNumber,
                    "targetApp", "pos"
            ));
            return res != null && res.has("qrUrl") ? res.get("qrUrl").asText() : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    public void notifyAccountingSale(String wsId, String requestId, Map<String, Object> payload) {
        if (accountingBaseUrl.isEmpty()) return;
        postSafe(accountingBaseUrl + "/ledger/record", wsId, requestId, payload);
    }

    private JsonNode post(String url, String wsId, String requestId, Object body) {
        RestClient.RequestBodySpec spec = http.post().uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Workspace-Id", wsId == null ? "default" : wsId)
                .header("X-Request-Id", requestId == null ? "" : requestId);
        if (!appKey.isEmpty()) spec = spec.header("X-ALL1-App-Key", appKey);
        String raw = spec.body(body).retrieve().body(String.class);
        try {
            return raw == null || raw.isBlank() ? null : JSON.readTree(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private void postSafe(String url, String wsId, String requestId, Object body) {
        try {
            post(url, wsId, requestId, body);
        } catch (HttpClientErrorException ignored) {
            // Best effort for async notification/compensation
        } catch (Exception ignored) {
        }
    }

    private static String normalize(String u) {
        return u == null ? "" : u.trim().replaceAll("/+$", "");
    }
}
