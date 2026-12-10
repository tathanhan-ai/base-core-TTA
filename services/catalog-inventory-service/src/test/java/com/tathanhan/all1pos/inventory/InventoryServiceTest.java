package com.tathanhan.all1pos.inventory;

import com.tathanhan.all1pos.inventory.service.InventoryService;
import com.tathanhan.all1pos.inventory.service.InventoryService.ApiException;
import com.tathanhan.all1pos.inventory.service.InventoryService.ReserveItem;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:invtest;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.require-auth=false"
})
class InventoryServiceTest {

    @Autowired
    private InventoryService inventory;

    @Test
    void multiWarehouseTransferAndSagaReserveCommitReleaseFlow() {
        String ws = "ws-test-1";
        Map<String, Object> whMain = inventory.ensureDefaultWarehouse(ws);
        Map<String, Object> whBranch = inventory.createWarehouse(ws, "KHO-HCM", "Kho TP.HCM", "Q1", false);

        Map<String, Object> prod = inventory.createProduct(
                ws, "AO-THUN-01", "893000111", "Áo thun ALL1", "Cái", 199000, 90000, 10, (String) whMain.get("id"), "u1"
        );
        String prodId = (String) prod.get("id");

        // Transfer 3 units from Main -> Branch (Main: 7, Branch: 3)
        Map<String, Object> trf = inventory.recordMovement(
                ws, "TRANSFER", prodId, (String) whMain.get("id"), (String) whBranch.get("id"), 3, "Điều chuyển chi nhánh", "u1"
        );
        assertThat(trf.get("available")).isEqualTo(7);

        // Saga Reserve 5 units (idempotent)
        Map<String, Object> r1 = inventory.reserveStock(ws, "ORD-01", "ORD-01", (String) whMain.get("id"), List.of(new ReserveItem(prodId, 5)));
        assertThat(r1.get("status")).isEqualTo("RESERVED");
        assertThat(r1.get("duplicate")).isEqualTo(false);

        Map<String, Object> rDup = inventory.reserveStock(ws, "ORD-01", "ORD-01", (String) whMain.get("id"), List.of(new ReserveItem(prodId, 5)));
        assertThat(rDup.get("duplicate")).isEqualTo(true);

        // Over-reserving 3 more (only 2 available) -> 409 OUT_OF_STOCK
        assertThatThrownBy(() -> inventory.reserveStock(ws, "ORD-02", "ORD-02", (String) whMain.get("id"), List.of(new ReserveItem(prodId, 3))))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).status()).isEqualTo(HttpStatus.CONFLICT));

        // Commit ORD-01 -> onHand becomes 2, reserved becomes 0
        Map<String, Object> committed = inventory.commitReservation(ws, "ORD-01", "u1");
        assertThat(committed.get("status")).isEqualTo("COMMITTED");
        List<Map<String, Object>> afterCommit = inventory.listProducts(ws, "AO-THUN-01", (String) whMain.get("id"));
        assertThat(afterCommit.get(0).get("onHand")).isEqualTo(2);
        assertThat(afterCommit.get(0).get("reserved")).isEqualTo(0);

        // Return / release committed order -> restocks 5 units back to onHand = 7
        Map<String, Object> released = inventory.releaseReservation(ws, "ORD-01", "Khách đổi hàng", "u1");
        assertThat(released.get("status")).isEqualTo("RELEASED");
        List<Map<String, Object>> afterReturn = inventory.listProducts(ws, "AO-THUN-01", (String) whMain.get("id"));
        assertThat(afterReturn.get(0).get("onHand")).isEqualTo(7);
    }
}
