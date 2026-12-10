package com.tathanhan.all1pos.orders;

import com.tathanhan.all1pos.orders.service.OrderService;
import com.tathanhan.all1pos.orders.service.OrderService.CreateOrderInput;
import com.tathanhan.all1pos.orders.service.OrderService.OrderItemInput;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:ordtest;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.require-auth=false",
        "app.inventory-service-url=",
        "app.payment-service-url=",
        "app.accounting-service-url="
})
class OrderServiceTest {

    @Autowired
    private OrderService orders;

    @Test
    void posCounterShiftK80BulkPackingCodReconcileAndReturnFlow() {
        String ws = "ws-pos-1";

        // 1. Open cashier shift with 500k opening cash
        Map<String, Object> shift = orders.openShift(ws, "u-cashier", "Lan Anh", 500_000L, "wh-1");
        String shiftId = (String) shift.get("id");
        assertThat(shift.get("status")).isEqualTo("OPEN");

        // 2. POS Counter checkout (CASH, paid now, returns K80 receipt)
        Map<String, Object> counterOrder = orders.createOrder(ws, "u-cashier", "req-1", new CreateOrderInput(
                "POS_COUNTER", "wh-1", shiftId, null, "Khách quầy", "", "", "CASH", true,
                10_000L, 0L, null, null, null, null, "Bán tại quầy",
                List.of(new OrderItemInput("p1", "SKU-1", "Áo thun", 2, 150_000L))
        ));
        assertThat(counterOrder.get("totalVnd")).isEqualTo(290_000L);
        assertThat(counterOrder.get("paymentStatus")).isEqualTo("PAID");
        assertThat(counterOrder).containsKey("receiptK80");

        // Close shift -> expectedCash = 500k + 290k = 790k
        Map<String, Object> closedShift = orders.closeShift(ws, shiftId, 790_000L, "Đủ tiền");
        assertThat(closedShift.get("expectedCashVnd")).isEqualTo(790_000L);
        assertThat(closedShift.get("varianceVnd")).isEqualTo(0L);

        // 3. Create COD online order -> pack via barcode scan -> reconcile COD
        Map<String, Object> codOrder = orders.createOrder(ws, "u-sale", "req-2", new CreateOrderInput(
                "CHAT", "wh-1", null, "conv-99", "Anh Minh", "0983549821", "Hà Nội", "COD", false,
                0L, 25_000L, "JT_EXPRESS", "JT888999", null, null, "",
                List.of(new OrderItemInput("p1", "SKU-1", "Áo thun", 1, 200_000L))
        ));
        String codCode = (String) codOrder.get("orderCode");
        assertThat(codOrder.get("codAmountVnd")).isEqualTo(225_000L);

        Map<String, Object> batch = orders.createPackingBatch(ws, "u-pack", "Ca sáng", List.of(codCode));
        Map<String, Object> scanned = orders.scanPackingOrder(ws, (String) batch.get("id"), "JT888999");
        assertThat(scanned.get("status")).isEqualTo("COMPLETED");
        assertThat(scanned.get("packedOrders")).isEqualTo(1);

        Map<String, Object> codBefore = orders.getCodSummary(ws);
        assertThat(codBefore.get("pendingCodVnd")).isEqualTo(225_000L);

        Map<String, Object> rec = orders.reconcileCod(ws, "req-3", List.of(codCode), "JT_EXPRESS", "JT-PAYOUT-01");
        assertThat(rec.get("reconciledCount")).isEqualTo(1);
        assertThat(rec.get("reconciledTotalVnd")).isEqualTo(225_000L);

        // 4. Return counter order
        Map<String, Object> ret = orders.returnOrder(ws, "u-cashier", "req-4", (String) counterOrder.get("orderCode"), "Đổi size", true);
        assertThat(ret.get("status")).isEqualTo("RETURNED");
        assertThat(ret.get("refundVnd")).isEqualTo(290_000L);
    }
}
